import { Inject, Injectable } from "@nestjs/common";
import { DAY_MS } from "@devengine/core/time";
import { addCycle, anchorDay, billingHours, fillBill, nextMove, reminderStep, type BillTemplateId, type Cycle } from "@devengine/core/platform/billing";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { dhakaYear } from "../../db/doc-number.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { lockSms } from "../khata/sms-credit.js";
import { Live } from "../live/live.module.js";
import { Notices } from "../notices/notices.service.js";
import { SYSTEM, blockersFor, inTrial, logBilling, moveStatus, openAccount, planOf, runs, tellPlan, type Account, type By, type Invoice } from "./account.js";
import { renewalDraft, type Draft, type Effect } from "./drafts.js";
import { brandText } from "../../common/brand.js";

/** A bill for a change in the middle of a period waits this long, then it is dropped and nothing changes. */
const SIDE_DUE_MS = 3 * DAY_MS;
/** A shop that says it has paid isn't locked while DevEngine looks, for this long. */
const CLAIM_HOLDS_MS = 3 * DAY_MS;
/** A payment page that is open may still bring money: its bill isn't replaced so soon. */
export const PAGE_OPEN_MS = 30 * 60_000;
export type Money = { method: string; ref: string; amount: number; note?: string | null; id?: string };
export type Received = { booked: "invoice" | "credit"; invoice: Invoice | null };
const taka = (paisa: number) => `৳${(paisa / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const day = (d: Date, lang: "en" | "bn") => d.toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" });
export const needs = (a: Account, i: Invoice): number => Math.max(0, Number(i.total) - Number(a.sub.credit));

/**
 * The money and time of one shop's subscription. Every method runs inside TenantDb.runBilling with the account locked
 * (openAccount), and works on the account it is given; after a change callers open it again.
 */
@Injectable()
export class BillingEngine {
  constructor(@Inject(Live) private readonly live: Live, @Inject(Notices) private readonly notices: Notices) {}

  // ── invoices ──────────────────────────────────────────────────────────────────────────
  async issue(tx: Tx, a: Account, d: Draft, dueAt: Date, by: By = SYSTEM): Promise<Invoice> {
    const { general, tax } = a.settings, t = a.tenant, year = dhakaYear(a.now), key = "platform_invoice";
    const data = {
      id: newId(), tenantId: t.id, kind: d.kind, cycle: d.cycle, planVersionId: d.planVersionId, periodStart: d.start, periodEnd: d.end, lines: d.lines as JsonInput, subtotal: BigInt(d.subtotal), discount: BigInt(d.discount), vatPct: tax.vatPct, vat: BigInt(d.vat), total: BigInt(d.total),
      couponCode: d.couponCode, redemptionId: d.redemptionId, effect: d.effect as JsonInput, issuedAt: a.now, dueAt,
      issuer: { name: tax.legalName || general.name, bin: tax.bin, email: general.supportEmail, address: tax.address }, billedTo: { name: t.nameEn, owner: t.ownerName ?? "", phone: t.ownerPhone ?? "", district: t.district ?? "" },
    };
    // The number last: every other invoice of DevEngine waits for it until this transaction ends.
    const [{ no }] = await tx.$queryRaw<{ no: number }[]>`insert into platform_counters (key, year, next) values (${key}, ${year}, 2) on conflict (key, year) do update set next = platform_counters.next + 1 returning next - 1 as no`;
    const i = await tx.platformInvoice.create({ data: { ...data, number: `${tax.invoicePrefix}-${year}-${String(no).padStart(5, "0")}` } });
    await logBilling(tx, t.id, by, "billing.invoice", `Invoice ${i.number} for ${taka(d.total)}`, { invoiceId: i.id, kind: d.kind, total: d.total });
    return i;
  }

  async close(tx: Tx, a: Account, i: Invoice, status: "void" | "uncollectible" | "refunded", reason: string, by: By): Promise<void> {
    await tx.platformInvoice.update({ where: { id: i.id }, data: { status, closedAt: a.now, closedReason: reason } });
    await logBilling(tx, a.tenant.id, by, `billing.${status}`, `Invoice ${i.number}: ${status === "void" ? "voided" : status === "refunded" ? "refunded" : "written off"}`, { invoiceId: i.id, reason });
  }

  /** A bill for a change the shop asked for. An older one for the same thing is dropped. */
  async issueSide(tx: Tx, a: Account, d: Draft, by: By): Promise<Invoice> {
    const same = (i: Invoice) => i.kind === d.kind && (d.kind !== "addon" || ((i.effect as Effect).addons ?? [])[0]?.addonId === d.effect.addons?.[0]?.addonId);
    for (const i of a.open.filter(same)) await this.close(tx, a, i, "void", "replaced", by);
    const soon = new Date(a.now.getTime() + SIDE_DUE_MS);
    return this.issue(tx, a, d, d.kind !== "sms" && a.endsAt && a.endsAt > a.now && a.endsAt < soon ? a.endsAt : soon, by);
  }

  // ── renewals ──────────────────────────────────────────────────────────────────────────
  /**
   * The bill of the next period, once it is time for it. A plan that costs nothing just goes on. A waiting plan the
   * shop has grown out of is dropped, and the owner told.
   */
  async ensureRenewal(tx: Tx, a: Account, o: { force?: boolean; dueAt?: Date } = {}): Promise<Invoice | null> {
    const endsAt = a.endsAt;
    if (a.renewal || !a.current || !endsAt) return a.renewal;
    const over = endsAt <= a.now, down = a.status === "restricted" || a.status === "suspended";
    const early = endsAt.getTime() - Math.max(...a.settings.dunning.reminderDays) * DAY_MS;
    if (!o.force && a.now.getTime() < early) return null;
    if (a.pending && blockersFor(a, { versionId: a.pending.id }).length) {
      const name = planOf(a, a.pending.id);
      await tx.tenant.update({ where: { id: a.tenant.id }, data: { pendingPlanVersionId: null } });
      await logBilling(tx, a.tenant.id, SYSTEM, "billing.plan_dropped", "A waiting plan change was dropped: usage is above its limits", { versionId: a.pending.id });
      await this.say(tx, a, `plan-dropped:${a.pending.id}:${endsAt.toISOString()}`, { title: "Your plan stays as it is", titleBn: "আপনার প্ল্যান আগের মতোই থাকছে", body: `You use more than ${name?.nameEn} allows, so the change wasn't made.`, bodyBn: `আপনার ব্যবহার ${name?.nameBn} প্ল্যানের সীমার বেশি, তাই বদল করা হয়নি।` });
      a = { ...a, tenant: { ...a.tenant, pendingPlanVersionId: null }, pending: undefined };
    }
    const d = renewalDraft(a, endsAt);
    if (!d.subtotal) {
      if (over || down) await this.apply(tx, a, { ...d.effect, extend: down || a.now.getTime() - endsAt.getTime() > 2 * DAY_MS ? "payment" : "end" }, SYSTEM);
      return null;
    }
    const i = await this.issue(tx, a, d, o.dueAt ?? (over ? a.now : endsAt));
    if (d.total > 0) return i;
    await this.settle(tx, a, i, SYSTEM); // a coupon pays all of it
    return null;
  }

  /** The plan, an add-on, the cycle or the coupon changed: the open bill is made again with the same due date. */
  async remake(tx: Tx, tenantId: string, now: Date, by: By): Promise<void> {
    const a = await openAccount(tx, tenantId, now), old = a.renewal;
    if (old) await this.close(tx, a, old, "void", "replaced", by);
    if (a.sub.cancelledAt) return;
    const down = a.status === "restricted" || a.status === "suspended";
    await this.ensureRenewal(tx, { ...a, renewal: null, open: a.open.filter((i) => i !== old), owed: a.owed.filter((i) => i !== old) }, { force: !!old || down, dueAt: old?.dueAt ?? (down ? now : undefined) });
  }

  // ── what a payment does ───────────────────────────────────────────────────────────────
  /** Carries out what was bought and opens the shop again if nothing else is owed. Returns the new period, if one started. */
  async apply(tx: Tx, a: Account, e: Effect, by: By, i?: Invoice): Promise<{ start: Date; end: Date } | null> {
    const tenantId = a.tenant.id, cycle = e.cycle ?? a.cycle;
    let period: { start: Date; end: Date } | null = null;
    if (e.extend) {
      // Somebody whose shop stood still pays from today, not for the days it was locked.
      const fresh = e.extend === "payment" || a.status === "restricted" || a.status === "suspended" || !a.endsAt;
      const start = fresh ? a.now : (i?.periodStart ?? a.endsAt!), anchor = fresh ? anchorDay(a.now) : a.anchor;
      period = { start, end: addCycle(start, cycle, anchor) };
      await tx.subscription.update({ where: { tenantId }, data: { cycle, anchorDay: anchor, cancelledAt: null, cancelReason: null, ...(a.sub.nextCycle === cycle || cycle !== a.cycle ? { nextCycle: null } : {}) } });
    }
    const done = !!e.plan && e.plan === a.tenant.pendingPlanVersionId;
    await tx.tenant.update({ where: { id: tenantId }, data: { ...(period ? { currentPeriodEnd: period.end } : {}), ...(e.plan ? { planVersionId: e.plan } : {}), ...(done ? { pendingPlanVersionId: null } : {}) } });
    for (const x of e.addons ?? []) await this.setAddon(tx, a, x.addonId, x.qty);
    if (e.sms) {
      await lockSms(tx, tenantId);
      await tx.smsCreditEntry.create({ data: { id: newId(), tenantId, reason: "purchase", delta: e.sms, invoiceId: i?.id ?? null, note: i?.number ?? null, byName: by.name } });
    }
    const unpaid = a.owed.filter((x) => x.id !== i?.id && x.dueAt <= a.now).length, end = period?.end ?? a.endsAt;
    const back = a.status === "trialing" ? !!period : a.status === "past_due" || a.status === "restricted" || (a.status === "suspended" && a.bySystem);
    if (back && !unpaid && end && end > a.now) await moveStatus(tx, a, "active", i ? `Invoice ${i.number} paid` : "Nothing to pay", by);
    tellPlan(tx, this.live, tenantId);
    return period;
  }

  async setAddon(tx: Tx, a: Account, addonId: string, qty: number): Promise<void> {
    const now = a.addons.find((x) => x.addonId === addonId);
    if (now) await tx.tenantAddon.update({ where: { id: now.id }, data: qty > 0 ? { qty, nextQty: null } : { endsAt: a.now, nextQty: null } });
    else if (qty > 0) await tx.tenantAddon.create({ data: { id: newId(), tenantId: a.tenant.id, addonId, qty, startsAt: a.now } });
  }

  private async settle(tx: Tx, a: Account, i: Invoice, by: By): Promise<Invoice> {
    const e = i.effect as Effect, period = await this.apply(tx, a, e, by, i);
    const paid = await tx.platformInvoice.update({ where: { id: i.id }, data: { status: "paid", paidAt: a.now, ...(period ? { periodStart: period.start, periodEnd: period.end } : {}) } });
    if (i.redemptionId) {
      const r = await tx.couponRedemption.update({ where: { id: i.redemptionId }, data: { used: { increment: 1 } }, include: { coupon: true } });
      if (r.coupon.cycles > 0 && r.used >= r.coupon.cycles && !r.endedAt) await tx.couponRedemption.update({ where: { id: r.id }, data: { endedAt: a.now } });
    }
    if (i.kind !== "subscription" && a.renewal) await this.remake(tx, a.tenant.id, a.now, by);
    return paid;
  }

  // ── money ─────────────────────────────────────────────────────────────────────────────
  async credit(tx: Tx, a: Account, delta: number, reason: "payment" | "used" | "unused_days" | "refund" | "adjust", by: By, o: { invoiceId?: string | null; note?: string | null; id?: string } = {}): Promise<void> {
    if (!delta) return;
    const left = Number(a.sub.credit) + delta;
    if (left < 0) throw new AppError("validation_failed", `The shop's credit is only ${taka(Number(a.sub.credit))}.`, [{ path: "amount", message: "too_big" }]);
    await tx.billingCreditEntry.create({ data: { id: o.id ?? newId(), tenantId: a.tenant.id, reason, delta: BigInt(delta), invoiceId: o.invoiceId ?? null, note: o.note ?? null, byName: by.name, at: a.now } });
    await tx.subscription.update({ where: { tenantId: a.tenant.id }, data: { credit: { increment: BigInt(delta) } } });
    a.sub.credit = BigInt(left);
  }

  /**
   * Money came in. It pays the invoice, together with credit the shop has; what is too much becomes credit. Money for an
   * invoice that is closed or costs more now becomes credit too, and pays the open renewal if it can: nobody's payment
   * is lost because a bill was made again in the meantime.
   */
  async receive(tx: Tx, a: Account, i: Invoice | null, m: Money, by: By, o: { exact?: boolean } = {}): Promise<Received> {
    const tenantId = a.tenant.id, open = i?.status === "open" ? i : null, total = open ? Number(open.total) : 0, fits = !!open && m.amount + Number(a.sub.credit) >= total;
    if (open && !fits && o.exact) throw new AppError("validation_failed", `${taka(needs(a, open) - m.amount)} is missing: ${open.number} needs ${taka(needs(a, open))}.`, [{ path: "amount", message: "too_small" }]);
    const extra = fits ? Math.max(0, m.amount - total) : m.amount;
    await this.book(tx, a, { ...m, invoiceId: i?.id ?? null, toCredit: extra }, by);
    await logBilling(tx, tenantId, by, "billing.payment", `Received ${taka(m.amount)} (${m.method})${i ? ` for ${i.number}` : ""}`, { invoiceId: i?.id ?? null, amount: m.amount, method: m.method, toCredit: extra });
    await this.credit(tx, a, extra, "payment", by, { invoiceId: i?.id, note: m.ref });
    let done: Invoice | null = null;
    if (fits) done = await this.finish(tx, a, open, total - m.amount, by);
    else if (a.renewal && a.renewal.id !== i?.id && (i?.kind === "subscription" || a.renewal.dueAt <= a.now) && needs(a, a.renewal) === 0) done = await this.finish(tx, a, a.renewal, Number(a.renewal.total), by);
    await this.thank(tx, tenantId, m.amount, m.id ?? m.ref, a.now);
    return { booked: done ? "invoice" : "credit", invoice: done };
  }

  /** Pays an invoice from the shop's credit alone. */
  async payWithCredit(tx: Tx, a: Account, i: Invoice, by: By): Promise<void> {
    if (needs(a, i)) throw new AppError("validation_failed", `The credit is ${taka(Number(a.sub.credit))}; ${i.number} costs ${taka(Number(i.total))}.`, { reason: "credit_short" });
    await this.finish(tx, a, i, Number(i.total), by);
  }

  private async finish(tx: Tx, a: Account, i: Invoice, fromCredit: number, by: By): Promise<Invoice> {
    if (fromCredit > 0) {
      await this.credit(tx, a, -fromCredit, "used", by, { invoiceId: i.id, note: i.number });
      await this.book(tx, a, { method: "credit", ref: i.number, amount: fromCredit, invoiceId: i.id, toCredit: 0 }, by);
    }
    await logBilling(tx, a.tenant.id, by, "billing.paid", `Invoice ${i.number} paid`, { invoiceId: i.id, fromCredit });
    return this.settle(tx, a, i, by);
  }

  private async book(tx: Tx, a: Account, m: Money & { invoiceId: string | null; toCredit: number }, by: By): Promise<void> {
    if (m.method !== "credit" && m.method !== "cash") {
      const twin = await tx.$queryRaw<{ id: string }[]>`select id from platform_payments where method = ${m.method} and upper(ref) = upper(${m.ref}) and amount > 0 limit 1`;
      if (twin.length) throw new AppError("already_exists", "This transaction number was already booked.", [{ path: "ref", message: "taken" }]);
    }
    await tx.platformPayment.create({ data: { id: m.id ?? newId(), tenantId: a.tenant.id, invoiceId: m.invoiceId, method: m.method, ref: m.ref, amount: BigInt(m.amount), toCredit: BigInt(m.toCredit), note: m.note ?? null, byName: by.name, at: a.now } });
  }

  // ── the hourly job ────────────────────────────────────────────────────────────────────
  /** What time does to one shop: new bills, waiting changes, reminders, and the next step of a shop that doesn't pay. */
  async tick(tx: Tx, tenantId: string, now: Date): Promise<{ issued: number; moved: { name: string; from: string; to: string } | null; reminded: number }> {
    const out = { issued: 0, moved: null as { name: string; from: string; to: string } | null, reminded: 0 };
    let a = await openAccount(tx, tenantId, now);
    if (!["trialing", "active", "past_due", "restricted", "suspended"].includes(a.status)) return out;
    const claim = await tx.paymentAttempt.findFirst({ where: { tenantId, kind: "claim", status: "open", createdAt: { gt: new Date(now.getTime() - CLAIM_HOLDS_MS) } } });
    const page = await tx.paymentAttempt.findFirst({ where: { tenantId, kind: "gateway", status: "open", createdAt: { gt: new Date(now.getTime() - PAGE_OPEN_MS) } } });
    for (const i of a.open) {
      if (i.kind === "subscription" || i.kind === "change" || i.dueAt > now || i.id === claim?.invoiceId || i.id === page?.invoiceId) continue;
      await this.close(tx, a, i, "void", "not paid in time", SYSTEM);
    }
    const down = a.status === "restricted" || a.status === "suspended", before = a.renewal?.id;
    if (!a.sub.cancelledAt && !down) {
      const i = await this.ensureRenewal(tx, a);
      if (i && i.id !== before) out.issued++;
      a = await openAccount(tx, tenantId, now);
    }
    const bill = a.renewal;
    if (bill && a.sub.autoRenew && bill.dueAt <= now && !down && !needs(a, bill)) {
      await this.payWithCredit(tx, a, bill, { ...SYSTEM, name: "Auto-renew" });
      await this.thank(tx, tenantId, Number(bill.total), bill.id, now);
      return out;
    }
    if (!billingHours(now)) return out;
    const due = a.owed.find((i) => i.dueAt <= now)?.dueAt ?? null;
    const m = nextMove({ status: a.status, now, since: a.since, endsAt: a.endsAt, dueAt: due, cancelled: !!a.sub.cancelledAt, bySystem: a.bySystem, held: !!claim || !!page }, a.settings.lifecycle);
    if (m) {
      const why = { cancelled: "The shop cancelled", trial_over: "The trial ended", overdue: "Payment overdue", grace_over: `Not paid within ${a.settings.lifecycle.graceDays} days`, restriction_over: `Not paid within ${a.settings.lifecycle.restrictionDays} days of becoming read-only`, retention_over: `Not paid within ${a.settings.lifecycle.retentionDays} days of the suspension` }[m.reason];
      await moveStatus(tx, a, m.to, why, SYSTEM);
      if (m.to === "closed") for (const i of a.open) await this.close(tx, a, i, "uncollectible", "The shop was closed", SYSTEM);
      tellPlan(tx, this.live, tenantId);
      out.moved = { name: a.tenant.nameEn, from: a.status, to: m.to };
      if (m.reason === "cancelled" && m.to === "restricted") await this.say(tx, a, `bill:cancelled:${now.toISOString()}`, { title: "Your subscription ended", titleBn: "আপনার সাবস্ক্রিপশন শেষ", body: `You can still see and export everything in ${a.tenant.nameEn}. Start again any time:`, bodyBn: `${a.tenant.nameBn || a.tenant.nameEn}-এর সবকিছু এখনো দেখতে ও এক্সপোর্ট করতে পারবেন। যেকোনো সময় আবার শুরু করুন:` });
      else if (m.to !== "past_due") await this.remind(tx, a, m.to as "restricted" | "suspended" | "closed", `bill:${m.to}:${now.toISOString()}`, a.owed[0] ?? null, new Date(now.getTime() + a.settings.lifecycle.retentionDays * DAY_MS));
      else out.reminded += await this.nudge(tx, { ...a, status: "past_due", since: now });
      return out;
    }
    out.reminded += await this.nudge(tx, a);
    return out;
  }

  private async nudge(tx: Tx, a: Account): Promise<number> {
    let n = 0;
    if (a.sub.cancelledAt || !["trialing", "active", "past_due"].includes(a.status)) return 0;
    for (const i of a.owed) {
      const step = reminderStep(i.dueAt, a.now, a.settings.dunning), late = i.dueAt <= a.now;
      if (!step) continue;
      const stops = new Date(a.since.getTime() + a.settings.lifecycle.graceDays * DAY_MS);
      if (await this.remind(tx, a, late ? "overdue" : "renew", `bill:${i.id}:${step}`, i, late ? stops : i.dueAt)) n++;
    }
    return n;
  }

  // ── telling the owner ─────────────────────────────────────────────────────────────────
  private static readonly TITLES: Record<BillTemplateId, [string, string]> = {
    renew: ["Your plan renews soon", "আপনার প্ল্যান শিগগিরই নবায়ন হবে"], overdue: ["Your payment is overdue", "আপনার পেমেন্ট বাকি আছে"], restricted: ["Your shop is read-only", "আপনার দোকান এখন শুধু দেখা যাবে"],
    suspended: ["Your shop is suspended", "আপনার দোকান স্থগিত"], closed: ["Your shop is closed", "আপনার দোকান বন্ধ"], paid: ["Payment received", "পেমেন্ট পেয়েছি"],
  };
  private remind(tx: Tx, a: Account, id: BillTemplateId, key: string, i: Invoice | null, date: Date, amount?: number): Promise<boolean> {
    const t = a.settings.templates.find((x) => x.id === id)!, [title, titleBn] = BillingEngine.TITLES[id], owner = a.tenant.ownerName ?? "", sum = taka(amount ?? (i ? needs(a, i) : 0));
    return this.say(tx, a, key, { title, titleBn, body: fillBill(brandText(t.en), { shop: a.tenant.nameEn, owner, amount: sum, date: day(date, "en") }), bodyBn: fillBill(brandText(t.bn), { shop: a.tenant.nameBn || a.tenant.nameEn, owner, amount: sum, date: day(date, "bn") }) });
  }
  say(tx: Tx, a: Account, key: string, t: { title: string; titleBn: string; body: string; bodyBn: string }): Promise<boolean> {
    return this.notices.raise(tx, a.tenant.id, { kind: "billing", key, link: "billing", ...t }, { now: a.now });
  }
  private async thank(tx: Tx, tenantId: string, amount: number, key: string, now: Date): Promise<void> {
    const a = await openAccount(tx, tenantId, now);
    await this.remind(tx, a, "paid", `paid:${key}`, null, a.endsAt ?? now, amount);
  }
}

/** Nobody changes what a bill is for while its payment is on the way. */
export async function assertNotPaying(tx: Tx, a: Account): Promise<void> {
  const ids = a.open.map((i) => i.id);
  const n = await tx.paymentAttempt.count({ where: { tenantId: a.tenant.id, invoiceId: { in: ids }, status: "open", OR: [{ kind: "claim" }, { createdAt: { gt: new Date(a.now.getTime() - PAGE_OPEN_MS) } }] } });
  if (n) throw new AppError("version_conflict", "A payment is on its way. Wait until it is confirmed, or cancel it first.", { reason: "paying" });
}
export { inTrial, runs };
