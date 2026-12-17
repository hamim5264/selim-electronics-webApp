import { Inject, Injectable } from "@nestjs/common";
import type { AddonChange, AddonQuote, AutoRenewInput, BillQuote, BillResult, BillingView, PlanChange } from "@devengine/contracts/billing";
import { DAY_MS } from "@devengine/core/time";
import { addCycle, couponProblem, planPrice, SMS_PACK, smsInPack, type Cycle } from "@devengine/core/platform/billing";
import type { Blocker } from "@devengine/core/platform/rules";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { Live } from "../live/live.module.js";
import { assertFits, blockersFor, left, logBilling, openAccount, planOf, tellPlan, type Account, type By } from "./account.js";
import { addonDraft, couponRule, renewalDraft, smsDraft, upgradeDraft, type Draft } from "./drafts.js";
import { BillingEngine, assertNotPaying, inTrial, needs, runs } from "./engine.js";
import { claimView, creditView, invoiceView, paymentView, senderView } from "./views.js";
import { brandShort } from "../../common/brand.js";

const bill = (d: Draft) => (d.subtotal > 0 ? { lines: d.lines, subtotal: d.subtotal, discount: d.discount, vat: d.vat, total: d.total } : null);
type Plan = { when: "now" | "renewal"; draft: Draft | null; blockers: Blocker[] };
const stands = (a: Account) => a.status === "restricted" || a.status === "suspended" || a.status === "past_due" || (!runs(a) && !inTrial(a));

/** The shop's own page: what it pays, and every change its owner makes there (design: H8-billing.md). */
@Injectable()
export class BillingService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(BillingEngine) private readonly engine: BillingEngine, @Inject(Live) private readonly live: Live, @Inject(ENV) private readonly env: Env) {}

  async view(tenantId: string, now = new Date()): Promise<BillingView> {
    return this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now, { lock: false }), { lifecycle, dunning, tax, general } = a.settings, where = { tenantId };
      const invoices = await tx.platformInvoice.findMany({ where: { tenantId, OR: [{ closedReason: null }, { closedReason: { not: "replaced" } }] }, orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take: 100 });
      const payments = await tx.platformPayment.findMany({ where: { tenantId, invoiceId: { in: invoices.map((i) => i.id) } }, orderBy: { at: "asc" } });
      const claims = await tx.paymentAttempt.findMany({ where: { tenantId, kind: "claim", OR: [{ status: "open" }, { createdAt: { gt: new Date(now.getTime() - 30 * DAY_MS) } }] }, orderBy: { createdAt: "desc" }, take: 20 });
      const credits = await tx.billingCreditEntry.findMany({ where, orderBy: [{ at: "desc" }, { id: "desc" }], take: 50 }), sender = await tx.smsSenderName.findUnique({ where });
      const plus = (d: Date, days: number) => new Date(d.getTime() + days * DAY_MS), due = a.owed.find((i) => i.dueAt <= now);
      const end = a.endsAt ?? now, comes = !a.sub.cancelledAt && a.current ? (a.renewal ?? null) : null, next = comes ? null : a.sub.cancelledAt || !a.current ? null : renewalDraft(a, end);
      const readOnly = a.sub.cancelledAt || a.status === "trialing" ? (a.renewal || a.sub.cancelledAt || next?.total ? a.endsAt : null) : a.status === "past_due" ? plus(a.since, lifecycle.graceDays) : null;
      return {
        status: a.status, cycle: a.cycle, nextCycle: a.sub.nextCycle as Cycle | null, endsAt: a.endsAt?.toISOString() ?? null, ...left(a), credit: Number(a.sub.credit), credits: credits.map(creditView),
        autoRenew: a.sub.autoRenew ? { at: a.sub.autoRenewAt!.toISOString(), text: a.sub.autoRenewText!, by: a.sub.autoRenewBy! } : null, cancelledAt: a.sub.cancelledAt?.toISOString() ?? null,
        readOnlyAt: a.status === "restricted" || a.status === "suspended" ? null : (readOnly?.toISOString() ?? (due ? plus(now, lifecycle.graceDays).toISOString() : null)),
        lockedAt: a.status === "restricted" ? plus(a.since, a.sub.cancelledAt ? lifecycle.retentionDays : lifecycle.restrictionDays).toISOString() : a.status === "suspended" && a.bySystem ? plus(a.since, lifecycle.retentionDays).toISOString() : null,
        next: comes ? { ...invoiceView(comes) } : next ? { lines: next.lines, subtotal: next.subtotal, discount: next.discount, vat: next.vat, total: next.total, dueAt: end.toISOString() } : null,
        invoices: invoices.map((i) => ({ ...invoiceView(i), payments: payments.filter((p) => p.invoiceId === i.id).map(paymentView) })), claims: claims.map(claimView),
        coupon: a.coupon ? { code: a.coupon.coupon.code, kind: a.coupon.coupon.kind as "percent" | "fixed", value: Number(a.coupon.coupon.value), left: a.coupon.coupon.cycles ? Math.max(0, a.coupon.coupon.cycles - a.coupon.used) : null } : null,
        addonChanges: a.addons.flatMap((x) => (x.nextQty === null ? [] : [{ addonId: x.addonId, nextQty: x.nextQty }])), senderName: sender ? senderView(sender) : null,
        online: this.env.BILLING_SSLCOMMERZ_STORE_ID ? (this.env.BILLING_SSLCOMMERZ_SANDBOX ? "test" : "live") : null, payTo: a.settings.payTo,
        rules: { vatPct: tax.vatPct, ...lifecycle, reminderDays: dunning.reminderDays, supportWhatsapp: general.supportWhatsapp, supportEmail: general.supportEmail },
      };
    });
  }

  // ── plan ──────────────────────────────────────────────────────────────────────────────
  /** When another plan starts and what it costs: dearer at once for the days left, cheaper at the renewal. */
  private planChange(a: Account, planId: string): Plan & { version: NonNullable<Account["current"]> } {
    const now = planOf(a, a.tenant.planVersionId), to = a.catalog.plans.find((p) => p.id === planId), version = a.catalog.versions.filter((v) => v.planId === planId).sort((x, y) => y.version - x.version)[0];
    if (!to || !version || to.archivedAt) throw new AppError("not_found", "Plan not found.");
    if (to.id === now?.id) throw new AppError("validation_failed", "The shop already has this plan.", { reason: "same_plan" });
    if (to.visibility !== "public" && !now?.upgradeTo.includes(to.id)) throw new AppError("not_found", "Plan not found.");
    if (now && !now.upgradeTo.includes(to.id)) throw new AppError("validation_failed", "This change isn't offered here. Please ask support.", { reason: "ask_support" });
    const blockers = blockersFor(a, { versionId: version.id }), dearer = planPrice(version, a.cycle) > planPrice(a.current, a.cycle);
    if (inTrial(a) || stands(a) || !dearer) return { when: inTrial(a) || stands(a) ? "now" : "renewal", draft: null, blockers, version };
    const free = !renewalDraft({ ...a, pending: undefined }, a.now).subtotal;
    return { when: "now", draft: free ? renewalDraft(a, a.now, { plan: version, extend: "payment", kind: "upgrade" }) : upgradeDraft(a, version), blockers, version };
  }
  planQuote(tenantId: string, planId: string, now = new Date()): Promise<BillQuote> {
    return this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now, { lock: false }), c = this.planChange(a, planId);
      // a shop that owes pays for its next period with the new plan
      if (stands(a)) c.draft = renewalDraft(a, now, { plan: c.version });
      return { when: c.when, startsAt: (c.when === "now" ? now : a.endsAt!).toISOString(), bill: c.draft && bill(c.draft), blockers: c.blockers };
    });
  }
  async changePlan(tenantId: string, by: By, i: PlanChange, now = new Date()): Promise<BillResult> {
    return this.change(tenantId, by, now, async (tx, a) => {
      const c = this.planChange(a, i.planId), name = planOf(a, c.version.id)!.nameEn;
      assertFits(c.blockers);
      if (c.draft?.subtotal) return this.sell(tx, a, c.draft, i.total, by, "now");
      if (c.when === "now" && (inTrial(a) || c.draft)) {
        // In a trial nothing was paid yet; on a period's last moments there is nothing left to pay for.
        await tx.tenant.update({ where: { id: tenantId }, data: { planVersionId: c.version.id, pendingPlanVersionId: null } });
        await logBilling(tx, tenantId, by, "billing.plan", `Plan changed to ${name}`, { to: c.version.id });
        await this.engine.remake(tx, tenantId, now, by);
        if (inTrial(a)) await this.endFreeTrial(tx, tenantId, now);
        return { invoiceId: null, when: "now" };
      }
      // Its own period is over or comes to its end: the open bill is made again for the new plan.
      await tx.tenant.update({ where: { id: tenantId }, data: { pendingPlanVersionId: c.version.id } });
      await logBilling(tx, tenantId, by, "billing.plan", `Plan change to ${name} at the renewal`, { to: c.version.id });
      await this.engine.remake(tx, tenantId, now, by);
      const after = await openAccount(tx, tenantId, now);
      return { invoiceId: stands(a) ? (after.renewal?.id ?? null) : null, when: c.when };
    });
  }
  /** A trial of a plan that costs nothing has no end: the shop simply has that plan. */
  private async endFreeTrial(tx: Tx, tenantId: string, now: Date): Promise<void> {
    const a = await openAccount(tx, tenantId, now);
    if (!renewalDraft(a, now).subtotal) await this.engine.apply(tx, a, { extend: "payment" }, { kind: "system", id: null, name: brandShort() });
  }
  keepPlan(tenantId: string, by: By, now = new Date()): Promise<BillResult> {
    return this.change(tenantId, by, now, async (tx, a) => {
      if (!a.tenant.pendingPlanVersionId) throw new AppError("validation_failed", "No plan change is waiting.", { reason: "nothing" });
      await tx.tenant.update({ where: { id: tenantId }, data: { pendingPlanVersionId: null } });
      await logBilling(tx, tenantId, by, "billing.plan", "Kept the current plan");
      await this.engine.remake(tx, tenantId, now, by);
      return { invoiceId: null, when: "now" };
    });
  }
  setCycle(tenantId: string, by: By, cycle: Cycle, now = new Date()): Promise<BillResult> {
    return this.change(tenantId, by, now, async (tx, a) => {
      // nothing is paid for the running days of a trial, so the cycle can change at once
      const free = a.status === "trialing";
      await tx.subscription.update({ where: { tenantId }, data: free ? { cycle, nextCycle: null } : { nextCycle: cycle === a.cycle ? null : cycle } });
      await logBilling(tx, tenantId, by, "billing.cycle", `Pays ${cycle === "year" ? "yearly" : "monthly"} from the next bill on`, { cycle });
      await this.engine.remake(tx, tenantId, now, by);
      return { invoiceId: null, when: "renewal" };
    });
  }

  // ── add-ons and SMS ───────────────────────────────────────────────────────────────────
  private async addonChange(tx: Tx, a: Account, i: AddonQuote): Promise<Plan & { from: number; sms: number }> {
    const def = a.catalog.addons.find((x) => x.id === i.addonId), has = a.addons.find((x) => x.addonId === i.addonId), from = has?.qty ?? 0;
    if (!def) throw new AppError("not_found", "Add-on not found.");
    const sms = smsInPack(def), more = sms > 0 || i.qty > from;
    if (i.qty > def.maxQty) throw new AppError("validation_failed", `At most ${def.maxQty}.`, [{ path: "qty", message: "too_big" }]);
    if (more) {
      if (def.archived) throw new AppError("not_found", "This add-on isn't sold any more.");
      if (def.allowedPlanIds.length && !def.allowedPlanIds.includes(a.current?.planId ?? "")) throw new AppError("validation_failed", "This add-on isn't sold with your plan.", { reason: "not_for_plan" });
      if (a.sub.cancelledAt) throw new AppError("validation_failed", "Your subscription is cancelled. Continue it first.", { reason: "cancelled" });
      if (stands(a)) throw new AppError("validation_failed", "Pay your open bill first.", { reason: "unpaid" });
    }
    if (sms) {
      if (i.qty < 1) throw new AppError("validation_failed", "Choose how many packs.", [{ path: "qty", message: "too_small" }]);
      const branded = (await tx.smsSenderName.findUnique({ where: { tenantId: a.tenant.id }, select: { status: true } }))?.status === "approved";
      if (def.key === (branded ? SMS_PACK.plain : SMS_PACK.branded))
        throw new AppError("validation_failed", branded ? "Your SMS carry your shop's name, so buy the pack with your shop's name." : "Get your shop's SMS name approved first, or buy the pack sent from a number.", { reason: "sms_name" });
      return { when: "now", draft: smsDraft(a, def.id, i.qty), blockers: [], from, sms };
    }
    if (i.qty === from) return { when: "now", draft: null, blockers: [], from, sms };
    if (more) return { when: "now", draft: inTrial(a) && def.billing !== "once" ? null : addonDraft(a, def.id, from, i.qty), blockers: [], from, sms };
    const addons = a.addons.map((x) => ({ addonId: x.addonId, qty: x.addonId === def.id ? i.qty : (x.nextQty ?? x.qty) }));
    return { when: inTrial(a) ? "now" : "renewal", draft: null, blockers: blockersFor(a, { addons }), from, sms };
  }
  addonQuote(tenantId: string, i: AddonQuote, now = new Date()): Promise<BillQuote> {
    return this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now, { lock: false }), c = await this.addonChange(tx, a, i);
      return { when: c.when, startsAt: (c.when === "now" ? now : (a.endsAt ?? now)).toISOString(), bill: c.draft && bill(c.draft), blockers: c.blockers };
    });
  }
  setAddon(tenantId: string, by: By, addonId: string, i: AddonChange, now = new Date()): Promise<BillResult> {
    return this.change(tenantId, by, now, async (tx, a) => {
      const c = await this.addonChange(tx, a, { addonId, qty: i.qty }), name = a.catalog.addons.find((x) => x.id === addonId)!.nameEn;
      assertFits(c.blockers);
      if (c.draft?.subtotal) return this.sell(tx, a, c.draft, i.total, by, "now");
      if (c.when === "now" && i.qty !== c.from) await this.engine.setAddon(tx, a, addonId, i.qty);
      else await tx.tenantAddon.updateMany({ where: { tenantId, addonId, OR: [{ endsAt: null }, { endsAt: { gt: now } }] }, data: { nextQty: i.qty === c.from ? null : i.qty } });
      await logBilling(tx, tenantId, by, "billing.addon", `Add-on ${name} ${c.from} → ${i.qty}${c.when === "renewal" ? " at the renewal" : ""}`, { addonId, from: c.from, to: i.qty });
      await this.engine.remake(tx, tenantId, now, by);
      return { invoiceId: null, when: c.when };
    });
  }

  // ── coupon, auto-renew, cancelling ────────────────────────────────────────────────────
  useCoupon(tenantId: string, by: By, code: string, now = new Date()): Promise<BillResult> {
    return this.change(tenantId, by, now, async (tx, a) => {
      const no = (message: string, reason: string) => new AppError("validation_failed", message, [{ path: "code", message: reason }]);
      const found = await tx.platformCoupon.findUnique({ where: { code } });
      if (!found) throw no("No coupon with this code.", "unknown");
      // Two shops can't both take the last one.
      await tx.$queryRaw`select id from platform_coupons where id = ${found.id} for update`;
      const c = await tx.platformCoupon.findUniqueOrThrow({ where: { id: found.id } });
      if (a.coupon?.couponId === c.id) throw no("This coupon is already in use.", "in_use");
      if (a.coupon) throw no("Coupons can't be combined. Remove the other one first.", "one_only");
      const mine = await tx.couponRedemption.findUnique({ where: { tenantId_couponId: { tenantId, couponId: c.id } } });
      if (mine?.used) throw no("Your shop has already used this coupon.", "used");
      const target = a.pending ?? a.current, redeemed = await tx.couponRedemption.count({ where: { couponId: c.id, OR: [{ endedAt: null }, { used: { gt: 0 } }] } });
      const problem = couponProblem(couponRule(c, redeemed), target?.planId ?? "", now);
      if (problem) throw no(`${problem}.`, "not_usable");
      if (mine) await tx.couponRedemption.update({ where: { id: mine.id }, data: { endedAt: null, at: now, byName: by.name } });
      else await tx.couponRedemption.create({ data: { id: newId(), tenantId, couponId: c.id, byName: by.name, at: now } });
      await logBilling(tx, tenantId, by, "billing.coupon", `Used coupon ${c.code}`, { couponId: c.id });
      await this.engine.remake(tx, tenantId, now, by);
      return { invoiceId: null, when: "renewal" };
    });
  }
  dropCoupon(tenantId: string, by: By, now = new Date()): Promise<BillResult> {
    return this.change(tenantId, by, now, async (tx, a) => {
      if (!a.coupon) throw new AppError("validation_failed", "No coupon is in use.", { reason: "nothing" });
      await tx.couponRedemption.update({ where: { id: a.coupon.id }, data: { endedAt: now } });
      await logBilling(tx, tenantId, by, "billing.coupon", `Removed coupon ${a.coupon.coupon.code}`, { couponId: a.coupon.couponId });
      await this.engine.remake(tx, tenantId, now, by);
      return { invoiceId: null, when: "renewal" };
    });
  }
  /** Off until the owner agrees, with the text and the time kept. It uses the shop's credit; no card or wallet is ever charged. */
  async setAutoRenew(tenantId: string, by: By, i: AutoRenewInput, now = new Date()): Promise<void> {
    await this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now);
      if (i.on && a.sub.cancelledAt) throw new AppError("validation_failed", "Your subscription is cancelled. Continue it first.", { reason: "cancelled" });
      await tx.subscription.update({ where: { tenantId }, data: i.on ? { autoRenew: true, autoRenewAt: now, autoRenewText: i.text, autoRenewBy: by.name } : { autoRenew: false } });
      await logBilling(tx, tenantId, by, "billing.auto_renew", i.on ? "Turned auto-renew on" : "Turned auto-renew off", i.on ? { text: i.text } : {});
    });
  }
  cancel(tenantId: string, by: By, reason: string | null, now = new Date()): Promise<BillResult> {
    return this.change(tenantId, by, now, async (tx, a) => {
      if (!["trialing", "active", "past_due"].includes(a.status)) throw new AppError("validation_failed", "There is nothing to cancel.", { reason: "nothing" });
      if (a.sub.cancelledAt) throw new AppError("validation_failed", "It is cancelled already.", { reason: "cancelled" });
      for (const i of a.open.filter((x) => x.kind !== "change")) await this.engine.close(tx, a, i, "void", "The shop cancelled", by);
      await tx.subscription.update({ where: { tenantId }, data: { cancelledAt: now, cancelReason: reason, autoRenew: false, nextCycle: null } });
      await tx.tenant.update({ where: { id: tenantId }, data: { pendingPlanVersionId: null, ...(a.endsAt ? {} : { currentPeriodEnd: addCycle(now, a.cycle) }) } });
      await logBilling(tx, tenantId, by, "billing.cancel", "Cancelled the subscription", { reason });
      return { invoiceId: null, when: "renewal" };
    });
  }
  /** Goes on with a cancelled subscription, or asks for a bill to open a locked shop again. */
  resume(tenantId: string, by: By, now = new Date()): Promise<BillResult> {
    return this.change(tenantId, by, now, async (tx, a) => {
      if (a.status === "suspended" && !a.bySystem) throw new AppError("forbidden", `${brandShort()} suspended this shop. Please write to us.`, { reason: "by_staff" });
      if (a.status === "closed") throw new AppError("validation_failed", "This shop is closed. Please write to us.", { reason: "closed" });
      if (!a.sub.cancelledAt && a.renewal) return { invoiceId: a.renewal.id, when: "now" };
      await tx.subscription.update({ where: { tenantId }, data: { cancelledAt: null, cancelReason: null } });
      if (a.sub.cancelledAt) await logBilling(tx, tenantId, by, "billing.resume", "Continued the subscription");
      await this.engine.remake(tx, tenantId, now, by);
      const b = await openAccount(tx, tenantId, now);
      return { invoiceId: b.renewal?.id ?? null, when: "now" };
    });
  }

  // ── invoices ──────────────────────────────────────────────────────────────────────────
  async payWithCredit(tenantId: string, by: By, invoiceId: string, now = new Date()): Promise<void> {
    await this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), i = a.open.find((x) => x.id === invoiceId);
      if (!i) throw new AppError("version_conflict", "This bill isn't open any more.", { reason: "closed" });
      await this.engine.payWithCredit(tx, a, i, by);
    });
  }
  /** The shop doesn't want the change after all. A renewal isn't dropped here: that is what cancelling is for. */
  async dropInvoice(tenantId: string, by: By, invoiceId: string, now = new Date()): Promise<void> {
    await this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now), i = a.open.find((x) => x.id === invoiceId);
      if (!i) throw new AppError("version_conflict", "This bill isn't open any more.", { reason: "closed" });
      if (i.kind === "subscription" || i.kind === "change") throw new AppError("validation_failed", "This bill can't be dropped. You can cancel your subscription instead.", { reason: "renewal" });
      await assertNotPaying(tx, { ...a, open: [i] });
      await this.engine.close(tx, a, i, "void", "The shop changed its mind", by);
    });
  }

  async senderName(tenantId: string, by: By, name: string, now = new Date()): Promise<void> {
    await this.db.runBilling(tenantId, async (tx) => {
      const old = await tx.smsSenderName.findUnique({ where: { tenantId } });
      if (old?.status === "approved" && old.name === name) return;
      const data = { name, status: "requested", providerId: null, reason: null, requestedAt: now, decidedAt: null, decidedBy: null };
      await tx.smsSenderName.upsert({ where: { tenantId }, create: { tenantId, ...data }, update: data });
      await logBilling(tx, tenantId, by, "billing.sender_name", `Asked for the SMS sender name ${name}`);
    });
  }

  // ── helpers ───────────────────────────────────────────────────────────────────────────
  /** Every change of the bill: the account is locked, no payment is on its way, and open pages hear of it. */
  private change(tenantId: string, _by: By, now: Date, f: (tx: Tx, a: Account) => Promise<BillResult>): Promise<BillResult> {
    return this.db.runBilling(tenantId, async (tx) => {
      const a = await openAccount(tx, tenantId, now);
      if (a.status === "closed" || a.status === "rejected" || a.status === "pending_review") throw new AppError("validation_failed", "This shop is closed.", { reason: "closed" });
      await assertNotPaying(tx, a);
      const r = await f(tx, a);
      tellPlan(tx, this.live, tenantId);
      return r;
    });
  }
  /** Makes the bill the owner agreed to. Credit that covers all of it is used at once, so nothing more has to be paid. */
  private async sell(tx: Tx, a: Account, d: Draft, seen: number, by: By, when: "now" | "renewal"): Promise<BillResult> {
    if (d.total !== seen) throw new AppError("price_changed", "The price changed. Please look at it again.", { total: d.total });
    const i = await this.engine.issueSide(tx, a, d, by);
    if (needs(a, i)) return { invoiceId: i.id, when };
    await this.engine.payWithCredit(tx, a, i, by);
    return { invoiceId: null, when };
  }
}
