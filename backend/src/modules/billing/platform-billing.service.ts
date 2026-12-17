import { noteProblem } from "../../common/errors/problems.js";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { BillingRun, ClaimDecision, CouponInput, CreditInput, InvoiceStatusInput, PaymentInput, SenderDecision, SubscriptionView } from "@devengine/contracts/billing";
import type { PlatformState, TenantPlanInput, TenantStatusInput } from "@devengine/contracts/platform";
import { addCycle, anchorDay, planPrice, prorate, smsInPack } from "@devengine/core/platform/billing";
import { allowedTransitions, platformRoleCan, type PlatformPermission } from "@devengine/core/platform/rules";
import { DAY_MS } from "@devengine/core/time";
import * as Sentry from "@sentry/nestjs";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { audit } from "../../db/audit.js";
import { PlatformDb } from "../../db/platform-db.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { lockSms, smsCredits } from "../khata/sms-credit.js";
import { Live } from "../live/live.module.js";
import { assertFits, blockersFor, left, logBilling, moveStatus, openAccount, planOf, tellPlan, type By } from "./account.js";
import { upgradeDraft } from "./drafts.js";
import { BillingEngine, inTrial, runs } from "./engine.js";
import { BillingPayService, gatewayMode } from "./pay.service.js";
import { claimView, couponView, invoiceView, paymentView, senderView } from "./views.js";
import { brandShort } from "../../common/brand.js";

/** Newest rows sent to Super Admin's screens; their reports are made from these. */
const ROWS = 5_000;

/** DevEngine's side of billing: money by hand, invoices, coupons, plan and status of a shop, and the hourly job. */
@Injectable()
export class PlatformBillingService {
  private readonly log = new Logger("Billing");
  constructor(
    @Inject(PlatformDb) private readonly platform: PlatformDb, @Inject(TenantDb) private readonly db: TenantDb, @Inject(BillingEngine) private readonly engine: BillingEngine, @Inject(BillingPayService) private readonly pay: BillingPayService,
    @Inject(Live) private readonly live: Live, @Inject(ClsService) private readonly cls: ClsService<RequestContext>, @Inject(ENV) private readonly env: Env,
  ) {}

  // ── reading ───────────────────────────────────────────────────────────────────────────
  async state(tx: Tx): Promise<{ billing: PlatformState["billing"]; subscriptions: Map<string, SubscriptionView> }> {
    const invoices = await tx.platformInvoice.findMany({ orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take: ROWS }), payments = await tx.platformPayment.findMany({ orderBy: [{ at: "desc" }, { id: "desc" }], take: ROWS });
    const coupons = await tx.platformCoupon.findMany({ orderBy: { createdAt: "desc" } }), used = await tx.couponRedemption.groupBy({ by: ["couponId"], where: { OR: [{ endedAt: null }, { used: { gt: 0 } }] }, _count: { _all: true } });
    const claims = await tx.paymentAttempt.findMany({ where: { kind: "claim" }, orderBy: { createdAt: "desc" }, take: 300 }), senders = await tx.smsSenderName.findMany({ orderBy: { requestedAt: "desc" } });
    const subs = await tx.subscription.findMany(), active = new Map((await tx.couponRedemption.findMany({ where: { endedAt: null }, include: { coupon: { select: { code: true } } } })).map((r) => [r.tenantId, r.coupon.code])), count = new Map(used.map((u) => [u.couponId, u._count._all]));
    return {
      billing: {
        invoices: invoices.map(invoiceView), payments: payments.map(paymentView), coupons: coupons.map((c) => couponView(c, count.get(c.id) ?? 0)), claims: claims.map(claimView), senders: senders.map(senderView),
        truncated: invoices.length === ROWS || payments.length === ROWS, gateway: gatewayMode(this.env), sms: { provider: { console: "None", sslwireless: "SSL Wireless", smsnetbd: "Alpha SMS" }[this.env.SMS_PROVIDER], live: this.env.SMS_PROVIDER !== "console" }, mail: !!this.env.RESEND_API_KEY,
      },
      subscriptions: new Map(subs.map((s) => [s.tenantId, { cycle: s.cycle as "month" | "year", nextCycle: s.nextCycle as "month" | "year" | null, credit: Number(s.credit), autoRenew: s.autoRenew, cancelledAt: s.cancelledAt?.toISOString() ?? null, couponCode: active.get(s.tenantId) ?? null }])),
    };
  }

  // ── money ─────────────────────────────────────────────────────────────────────────────
  /** A payment somebody at DevEngine saw arrive. Without an invoice it becomes the shop's credit. */
  async payment(by: { invoiceId: string } | { tenantId: string }, i: PaymentInput, now = new Date()): Promise<{ booked: "invoice" | "credit" }> {
    this.assert("billing.manage");
    const tenantId = "tenantId" in by ? by.tenantId : await this.shopOf(by.invoiceId), me = await this.me();
    return this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), invoice = "invoiceId" in by ? await tx.platformInvoice.findFirstOrThrow({ where: { tenantId, id: by.invoiceId } }) : null;
      const twin = await tx.platformPayment.findFirst({ where: { tenantId, id: i.key } });
      if (twin) return { booked: twin.invoiceId && twin.toCredit < twin.amount ? "invoice" : "credit" }; // the same form, sent twice
      if (invoice && invoice.status !== "open") throw new AppError("version_conflict", "This invoice isn't open any more. Write the money down as credit of the shop.", { reason: "closed" });
      const r = await this.engine.receive(tx, a, invoice, { id: i.key, method: i.method, ref: i.ref, amount: i.amount, note: i.note || null }, me, { exact: true });
      // the shop's own report of this payment is answered with it
      if (invoice) await tx.paymentAttempt.updateMany({ where: { tenantId, invoiceId: invoice.id, kind: "claim", status: "open" }, data: { status: "paid", endedAt: now, endedBy: me.name } });
      return { booked: r.booked };
    });
  }
  async credit(tenantId: string, i: CreditInput, now = new Date()): Promise<void> {
    this.assert("billing.manage");
    const me = await this.me();
    await this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now);
      if (await tx.billingCreditEntry.count({ where: { tenantId, id: i.key } })) return;
      await this.engine.credit(tx, a, i.amount, "adjust", me, { id: i.key, note: i.reason });
      await logBilling(tx, tenantId, me, "billing.credit", `${i.amount > 0 ? "Gave" : "Took back"} credit`, { amount: i.amount, reason: i.reason });
    });
  }
  async decideClaim(id: string, d: ClaimDecision, now = new Date()): Promise<void> {
    this.assert("billing.manage");
    const row = await this.platform.run("billing.claim", (tx) => tx.paymentAttempt.findUnique({ where: { id }, select: { tenantId: true } })), me = await this.me();
    if (!row) throw new AppError("not_found", "Payment report not found.");
    await this.db.runBilling(row.tenantId, (tx) => this.pay.decide(tx, row.tenantId, id, d, me, now));
  }

  // ── invoices ──────────────────────────────────────────────────────────────────────────
  async setInvoice(invoiceId: string, i: InvoiceStatusInput, now = new Date()): Promise<void> {
    this.assert("billing.manage");
    const tenantId = await this.shopOf(invoiceId), me = await this.me();
    await this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), inv = await tx.platformInvoice.findFirstOrThrow({ where: { tenantId, id: invoiceId } });
      if (inv.status !== (i.to === "refunded" ? "paid" : "open")) throw new AppError("version_conflict", `This invoice is ${inv.status}.`, { reason: "status" });
      if (i.to === "refunded") return this.refund(tx, a, inv, i.reason, i.give, me);
      if (i.to === "uncollectible" && inv.kind === "subscription" && !["restricted", "suspended", "closed"].includes(a.status)) throw new AppError("validation_failed", "A bill can be written off once the shop is read-only or suspended. Until then the next reminder would ask for it again.", { reason: "too_early" });
      await this.engine.close(tx, a, inv, i.to, i.reason, me);
      // A running shop needs a bill for its next period: a voided one is made again from today's plan, prices and VAT.
      if (i.to === "void" && inv.kind === "subscription") await this.engine.remake(tx, tenantId, now, me);
      tellPlan(tx, this.live, tenantId);
    });
  }
  /** Gives back what was paid. What the shop bought stays until somebody changes its plan or status; bought SMS go back if they are still there. */
  private async refund(tx: Tx, a: Awaited<ReturnType<typeof openAccount>>, inv: NonNullable<Awaited<ReturnType<Tx["platformInvoice"]["findFirst"]>>>, reason: string, give: "money" | "credit", me: By): Promise<void> {
    const tenantId = a.tenant.id, sms = (inv.effect as { sms?: number }).sms;
    if (sms) {
      await lockSms(tx, tenantId);
      if ((await smsCredits(tx)) < sms) throw new AppError("validation_failed", "The shop has already used some of these SMS.", { reason: "sms_used" });
      await tx.smsCreditEntry.create({ data: { id: newId(), tenantId, reason: "refund", delta: -sms, invoiceId: inv.id, note: inv.number, byName: me.name } });
    }
    for (const p of await tx.platformPayment.findMany({ where: { tenantId, invoiceId: inv.id, amount: { gt: 0 } } })) {
      const part = Number(p.amount - p.toCredit), back = p.method === "credit" || give === "credit";
      if (part <= 0) continue;
      if (back) await this.engine.credit(tx, a, part, "refund", me, { invoiceId: inv.id, note: inv.number });
      if (p.method === "credit" || give === "money") await tx.platformPayment.create({ data: { id: newId(), tenantId, invoiceId: inv.id, method: p.method, ref: p.ref, amount: BigInt(-part), reverses: p.id, note: reason, byName: me.name, at: a.now } });
    }
    await this.engine.close(tx, a, inv, "refunded", reason, me);
    tellPlan(tx, this.live, tenantId);
  }

  // ── coupons and sender names ──────────────────────────────────────────────────────────
  saveCoupon(id: string, i: CouponInput): Promise<void> {
    this.assert("billing.manage");
    return this.platform.run("billing.coupon", async (tx) => {
      const before = await tx.platformCoupon.findUnique({ where: { id } }), clash = await tx.platformCoupon.findUnique({ where: { code: i.code }, select: { id: true } });
      if (clash && clash.id !== id) throw new AppError("already_exists", "Another coupon uses this code.", [{ path: "code", message: "taken" }]);
      const taken = before ? await tx.couponRedemption.count({ where: { couponId: id } }) : 0;
      if (before && taken && (before.code !== i.code || before.kind !== i.kind || Number(before.value) !== i.value || before.cycles !== i.cycles)) throw new AppError("validation_failed", "Shops use this coupon already: its code, discount and duration can't change. Turn it off and make a new one.", { reason: "in_use" });
      const data = { ...i, value: BigInt(i.value), startsAt: new Date(i.startsAt), endsAt: i.endsAt ? new Date(i.endsAt) : null };
      await tx.platformCoupon.upsert({ where: { id }, create: { id, ...data }, update: data });
      await audit(tx, { actorKind: "platform", actorId: this.cls.get("userId") ?? null, action: before ? "coupon.update" : "coupon.create", target: `coupon:${id}`, details: { summary: `${before ? "Updated" : "Created"} coupon ${i.code}`, active: i.active }, requestId: this.cls.getId() });
    });
  }
  async decideSender(tenantId: string, d: SenderDecision, now = new Date()): Promise<void> {
    this.assert("billing.manage");
    const me = await this.me();
    await this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), s = await tx.smsSenderName.findUnique({ where: { tenantId } });
      if (!s) throw new AppError("not_found", "This shop hasn't asked for a sender name.");
      await tx.smsSenderName.update({ where: { tenantId }, data: { status: d.ok ? "approved" : "rejected", providerId: d.ok ? d.providerId : null, reason: d.ok ? null : d.reason, decidedAt: now, decidedBy: me.name } });
      await logBilling(tx, tenantId, me, "billing.sender_name", `${d.ok ? "Approved" : "Rejected"} the SMS sender name ${s.name}`, d.ok ? {} : { reason: d.reason });
      await this.engine.say(tx, a, `sender:${s.name}:${now.toISOString()}`, d.ok
        ? { title: "Your SMS sender name is ready", titleBn: "আপনার এসএমএস নাম চালু হয়েছে", body: `Your messages now come from ${s.name}.`, bodyBn: `আপনার মেসেজ এখন ${s.name} নামে যাবে।` }
        : { title: "Your SMS sender name wasn't approved", titleBn: "আপনার এসএমএস নাম অনুমোদিত হয়নি", body: `${s.name}: ${d.reason}`, bodyBn: `${s.name}: ${d.reason}` });
    });
  }

  // ── a shop's status, plan and add-ons ─────────────────────────────────────────────────
  async setStatus(tenantId: string, i: TenantStatusInput, now = new Date()): Promise<void> {
    this.assert("tenants.control");
    const me = await this.me();
    await this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), { to } = i;
      if (!allowedTransitions(a.status).includes(to)) throw new AppError("version_conflict", `A shop can't move from ${a.status} to ${to}.`);
      const end = (at: Date) => ({ currentPeriodEnd: at });
      if (to === "trialing") await tx.tenant.update({ where: { id: tenantId }, data: { trialEndsAt: new Date(now.getTime() + (a.current?.trialDays || a.settings.lifecycle.trialDays || 14) * DAY_MS) } });
      if (to === "active" && a.status !== "past_due") {
        // Opened by hand although a bill is open: it gets the grace period to pay. Without one, a period starts today.
        const until = new Date(now.getTime() + Math.max(1, a.settings.lifecycle.graceDays) * DAY_MS), runs = !!a.endsAt && a.endsAt > now;
        if (a.owed.length) await tx.tenant.update({ where: { id: tenantId }, data: runs ? {} : end(until) });
        else if (!runs || a.status === "trialing") await tx.tenant.update({ where: { id: tenantId }, data: end(addCycle(now, "month")) });
        if (!a.owed.length && (!runs || a.status === "trialing")) await tx.subscription.update({ where: { tenantId }, data: { anchorDay: anchorDay(now) } });
        await tx.platformInvoice.updateMany({ where: { tenantId, status: "open", kind: { in: ["subscription", "change"] }, dueAt: { lt: until } }, data: { dueAt: until } });
        await tx.subscription.update({ where: { tenantId }, data: { cancelledAt: null, cancelReason: null } });
      }
      if (to === "active" && a.status === "past_due") await tx.platformInvoice.updateMany({ where: { tenantId, status: "open", dueAt: { lte: now } }, data: { dueAt: new Date(now.getTime() + Math.max(1, a.settings.lifecycle.graceDays) * DAY_MS) } });
      if (to === "closed") for (const x of a.open) await this.engine.close(tx, a, x, "uncollectible", "The shop was closed", me);
      await moveStatus(tx, a, to, i.reason, me);
      tellPlan(tx, this.live, tenantId);
    });
  }

  /**
   * "renewal": the next bill is for the new plan. "now": it starts at once, and (unless `bill` is off) the difference for
   * the days left is billed, or given back as credit.
   */
  async changePlan(tenantId: string, i: TenantPlanInput, now = new Date()): Promise<void> {
    this.assert("tenants.control");
    const me = await this.me();
    await this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), to = a.version(i.versionId);
      if (!to) throw new AppError("not_found", "Plan version not found.");
      assertFits(blockersFor(a, { versionId: to.id }));
      if (i.timing === "now") {
        if (i.bill && runs(a) && !inTrial(a)) {
          const d = left(a), pr = prorate(planPrice(a.current, a.cycle), planPrice(to, a.cycle), d.daysLeft, d.daysInPeriod), draft = upgradeDraft(a, to, "change");
          if (draft.subtotal) await this.engine.issueSide(tx, a, draft, me);
          else await this.engine.credit(tx, a, pr.walletCredit, "unused_days", me, { note: `${planOf(a, a.current?.id)?.nameEn ?? "Plan"} → ${planOf(a, to.id)?.nameEn ?? "plan"}` });
        }
        await tx.tenant.update({ where: { id: tenantId }, data: { planVersionId: to.id, pendingPlanVersionId: null } });
      } else await tx.tenant.update({ where: { id: tenantId }, data: { pendingPlanVersionId: to.id === a.tenant.planVersionId ? null : to.id } });
      await logBilling(tx, tenantId, me, "tenant.plan", `Plan change ${i.timing === "now" ? "applied now" : "scheduled at renewal"} → ${planOf(a, to.id)?.nameEn ?? to.planId} v${to.version}`, { from: a.tenant.planVersionId, to: to.id, timing: i.timing });
      await this.engine.remake(tx, tenantId, now, me);
      tellPlan(tx, this.live, tenantId);
    });
  }

  /** An add-on given by DevEngine works at once and is on the next bill. */
  async setAddon(tenantId: string, addonId: string, qty: number, now = new Date()): Promise<void> {
    this.assert("tenants.control");
    const me = await this.me();
    await this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), def = a.catalog.addons.find((x) => x.id === addonId), has = a.addons.find((x) => x.addonId === addonId);
      if (!def) throw new AppError("not_found", "Add-on not found.");
      if (smsInPack(def) && qty > (has?.qty ?? 0)) throw new AppError("validation_failed", "SMS packs are bought on the shop's billing page. To give SMS, raise its SMS limit with an override.", { reason: "sms_pack" });
      if (qty > def.maxQty) throw new AppError("validation_failed", `At most ${def.maxQty} of this add-on.`, [{ path: "qty", message: "too_big" }]);
      if (qty > 0 && !has) {
        if (def.archived) throw new AppError("validation_failed", "This add-on is retired.");
        if (def.allowedPlanIds.length && !def.allowedPlanIds.includes(a.current?.planId ?? "")) throw new AppError("validation_failed", "This add-on isn't sold with the shop's plan.");
      }
      await this.engine.setAddon(tx, a, addonId, qty);
      await logBilling(tx, tenantId, me, "tenant.addon", `Add-on ${def.nameEn} qty ${has?.qty ?? 0} → ${qty}`, { addonId, from: has?.qty ?? 0, to: qty });
      await this.engine.remake(tx, tenantId, now, me);
      tellPlan(tx, this.live, tenantId);
    });
  }

  // ── the job ───────────────────────────────────────────────────────────────────────────
  runNow(): Promise<BillingRun> {
    this.assert("billing.manage");
    return this.runAll();
  }
  runOne(tenantId: string, now = new Date()) {
    return this.db.runBilling(tenantId, (tx) => this.engine.tick(tx, tenantId, now), { timeout: 30_000 });
  }
  /** billing.run (hourly): every shop in a transaction of its own, so one shop's trouble stops nobody else's bill. */
  async runAll(now = new Date()): Promise<BillingRun> {
    const shops = await this.platform.run("jobs.billing_run", (tx) => tx.tenant.findMany({ where: { status: { in: ["trialing", "active", "past_due", "restricted", "suspended"] } }, select: { id: true }, orderBy: { id: "asc" } }));
    const out: BillingRun = { shops: shops.length, issued: 0, moved: [], reminded: 0, failed: 0 };
    for (const { id } of shops) {
      try {
        const r = await this.runOne(id, now);
        out.issued += r.issued;
        out.reminded += r.reminded;
        if (r.moved) out.moved.push(r.moved);
      } catch (err) {
        out.failed++;
        this.log.error({ err, tenantId: id }, "billing failed for a shop");
        noteProblem({ source: "job", place: "billing.run", err, tenantId: id });
        Sentry.captureException(err, { tags: { tenantId: id, job: "billing.run" } });
      }
    }
    return out;
  }

  // ── helpers ───────────────────────────────────────────────────────────────────────────
  private assert(perm: PlatformPermission): void {
    if (!platformRoleCan(this.cls.get("platformRole") ?? "", perm)) throw new AppError("forbidden", "Your role can't do this.");
  }
  private async me(): Promise<By> {
    const id = this.cls.get("userId") ?? "", u = await this.platform.run("billing.me", (tx) => tx.platformUser.findUnique({ where: { id }, select: { name: true } }));
    return { kind: "platform", id, name: `${u?.name ?? brandShort()} (${brandShort()})`, requestId: this.cls.getId() };
  }
  private async shopOf(invoiceId: string): Promise<string> {
    const i = await this.platform.run("billing.invoice", (tx) => tx.platformInvoice.findUnique({ where: { id: invoiceId }, select: { tenantId: true } }));
    if (!i) throw new AppError("not_found", "Invoice not found.");
    return i.tenantId;
  }
}
