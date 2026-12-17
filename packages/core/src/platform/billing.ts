// DevEngine's own billing (docs/phase-B-super-admin.md §5): proration, coupons, periods, and what the hourly job does next.
// Shared by the web app and the backend. Pure: no I/O, the clock is an argument. Money is whole paisa.
import type { LifecycleStatus } from "../entitlements/resolver.ts";
import { DAY_MS, DHAKA_MS } from "../time.ts";

export type Cycle = "month" | "year";

// ── periods ─────────────────────────────────────────────────────────────────────
/** Day of the month in Dhaka: the day a shop's periods start on. */
export const anchorDay = (d: Date): number => new Date(d.getTime() + DHAKA_MS).getUTCDate();
/** `n` cycles later (or earlier), on the anchor day or the month's last: 31 Jan → 28 Feb → 31 Mar. Keeps the time of day. */
export function addCycle(from: Date, cycle: Cycle, anchor = anchorDay(from), n = 1): Date {
  const d = new Date(from.getTime() + DHAKA_MS);
  const month = d.getUTCMonth() + n * (cycle === "year" ? 12 : 1), last = new Date(Date.UTC(d.getUTCFullYear(), month + 1, 0)).getUTCDate();
  const day = Date.UTC(d.getUTCFullYear(), month, Math.min(anchor, last));
  return new Date(day + (d.getTime() % DAY_MS) - DHAKA_MS);
}
/** Days of the running period: all of them, and those still to come (a day that started counts). */
export function periodLeft(now: Date, end: Date, cycle: Cycle, anchor?: number): { daysLeft: number; daysInPeriod: number } {
  const daysInPeriod = Math.round((end.getTime() - addCycle(end, cycle, anchor, -1).getTime()) / DAY_MS);
  return { daysInPeriod, daysLeft: Math.min(daysInPeriod, Math.max(0, Math.ceil((end.getTime() - now.getTime()) / DAY_MS))) };
}

// ── prices ──────────────────────────────────────────────────────────────────────
export const planPrice = (v: { priceMonth: number; priceYear: number } | undefined, cycle: Cycle): number => (!v ? 0 : cycle === "year" ? v.priceYear : v.priceMonth);
type AddonPrice = { billing: "month" | "year" | "once"; price: number };
/** What one costs in a cycle of the shop's plan. One-time add-ons are paid when bought. */
export const addonPrice = (a: AddonPrice, cycle: Cycle): number =>
  a.billing === "once" ? 0 : a.billing === cycle ? a.price : cycle === "year" ? a.price * 12 : Math.round(a.price / 12);
/** The two SMS packs by add-on key. An SMS that shows the shop's own name costs more, so a shop buys the pack that fits it. */
export const SMS_PACK = { plain: "addon.sms_1000", branded: "addon.sms_1000_brand" } as const;
/** SMS in one pack, or 0: one-time add-ons that give SMS are sold as packs. */
export const smsInPack = (a: { billing: string; limitIncrements: Partial<Record<string, number>> }): number => (a.billing === "once" ? Math.max(0, a.limitIncrements["limit.sms_month"] ?? 0) : 0);

export type Proration = { credit: number; charge: number; dueNow: number; walletCredit: number; daysLeft: number; daysInPeriod: number };
/** A price change in the middle of a period: the unused days of the old price count against the same days of the new one. */
export function prorate(oldPrice: number, newPrice: number, daysLeft: number, daysInPeriod = 30): Proration {
  const d = Math.max(0, Math.min(daysLeft, daysInPeriod));
  const credit = Math.round(oldPrice * (d / daysInPeriod));
  const charge = Math.round(newPrice * (d / daysInPeriod));
  const diff = charge - credit;
  return { credit, charge, dueNow: Math.max(0, diff), walletCredit: Math.max(0, -diff), daysLeft: d, daysInPeriod };
}

export type CouponRule = { kind: "percent" | "fixed"; value: number; planIds: string[]; maxRedemptions: number; redeemed: number; startsAt: string; endsAt?: string | null; active: boolean };
export function couponProblem(c: CouponRule, planId: string, now: Date): string | null {
  if (!c.active) return "Coupon is turned off";
  if (new Date(c.startsAt) > now) return "Coupon has not started yet";
  if (c.endsAt && new Date(c.endsAt) < now) return "Coupon has expired";
  if (c.redeemed >= c.maxRedemptions) return "Redemption limit reached";
  if (c.planIds.length && !c.planIds.includes(planId)) return "Not valid for this plan";
  return null;
}
export const couponDiscount = (c: Pick<CouponRule, "kind" | "value">, amount: number): number => (c.kind === "percent" ? Math.round((amount * c.value) / 100) : Math.min(amount, c.value));

/** VAT is added on top, on what is left after the discount. */
export function billTotals(subtotal: number, discount: number, vatPct: number): { subtotal: number; discount: number; vat: number; total: number } {
  const off = Math.min(discount, subtotal), vat = Math.round(((subtotal - off) * vatPct) / 100);
  return { subtotal, discount: off, vat, total: subtotal - off + vat };
}

// ── the hourly job ──────────────────────────────────────────────────────────────
export type Lifecycle = { graceDays: number; restrictionDays: number; retentionDays: number };
export type MoveInput = {
  status: LifecycleStatus; now: Date;
  /** when the shop got this status */
  since: Date;
  /** end of the paid period or of the trial */
  endsAt: Date | null;
  /** the oldest unpaid bill that counts */
  dueAt: Date | null;
  cancelled: boolean;
  /** the job suspended it, not a person */
  bySystem: boolean;
  /** somebody at DevEngine still has to look at a payment */
  held: boolean;
};
export type MoveReason = "cancelled" | "trial_over" | "overdue" | "grace_over" | "restriction_over" | "retention_over";
export type Move = { to: LifecycleStatus; reason: MoveReason };
/**
 * Where an unpaid shop goes next, one step at a time. Waiting times count from the last step, so nobody loses the
 * grace period because the job was away.
 */
export function nextMove(i: MoveInput, l: Lifecycle): Move | null {
  const waited = (days: number) => i.now.getTime() - i.since.getTime() >= days * DAY_MS, over = !!i.endsAt && i.endsAt <= i.now;
  if (i.cancelled) {
    if (["trialing", "active", "past_due"].includes(i.status)) return over ? { to: "restricted", reason: "cancelled" } : null;
    if (i.status === "restricted") return waited(l.retentionDays) ? { to: "suspended", reason: "cancelled" } : null;
  }
  if (i.status === "suspended") return i.bySystem && !i.held && waited(l.retentionDays) ? { to: "closed", reason: "retention_over" } : null;
  if (i.held) return null;
  if (i.status === "trialing") return over ? { to: "restricted", reason: "trial_over" } : null;
  if (i.status === "active") return i.dueAt && i.dueAt <= i.now ? { to: "past_due", reason: "overdue" } : null;
  if (i.status === "past_due") return waited(l.graceDays) ? { to: "restricted", reason: "grace_over" } : null;
  if (i.status === "restricted") return waited(l.restrictionDays) ? { to: "suspended", reason: "restriction_over" } : null;
  return null;
}

/** Which reminder is due for an open bill: "b3" = 3 days before, "a1" = a day after. Each is sent once. */
export function reminderStep(dueAt: Date, now: Date, s: { reminderDays: number[]; retryDays: number[] }): string | null {
  const ms = dueAt.getTime() - now.getTime();
  if (ms > 0) {
    const left = Math.ceil(ms / DAY_MS), d = Math.min(...s.reminderDays.filter((x) => x >= left));
    return Number.isFinite(d) ? `b${d}` : null;
  }
  const late = Math.floor(-ms / DAY_MS), d = Math.max(...s.retryDays.filter((x) => x <= late));
  return Number.isFinite(d) ? `a${d}` : null;
}
/** DevEngine writes to shops and locks them only while people are awake to do something about it. */
export const billingHours = (now: Date): boolean => {
  const h = new Date(now.getTime() + DHAKA_MS).getUTCHours();
  return h >= 10 && h < 20;
};

// ── messages ────────────────────────────────────────────────────────────────────
export const BILL_TEMPLATES = ["renew", "overdue", "restricted", "suspended", "closed", "paid"] as const;
export type BillTemplateId = (typeof BILL_TEMPLATES)[number];
export type BillTemplate = { id: BillTemplateId; name: string; channel: "sms" | "email"; en: string; bn: string };
export const DEFAULT_BILL_TEMPLATES: BillTemplate[] = [
  { id: "renew", name: "Renewal reminder", channel: "sms", en: "{shop}: your DevEngine plan renews on {date}. Pay {amount}: {link}", bn: "{shop}: আপনার DevEngine প্ল্যান {date} তারিখে নবায়ন হবে। {amount} পরিশোধ করুন: {link}" },
  { id: "overdue", name: "Payment overdue", channel: "sms", en: "{shop}: your payment of {amount} is overdue. Pay before {date} to keep selling: {link}", bn: "{shop}: {amount} বকেয়া আছে। বিক্রি চালু রাখতে {date} তারিখের আগে পরিশোধ করুন: {link}" },
  { id: "restricted", name: "Shop became read-only", channel: "sms", en: "{shop} is read-only now. You can see everything but not sell. Pay {amount} and it works again at once: {link}", bn: "{shop} এখন শুধু দেখা যাবে, বিক্রি করা যাবে না। {amount} পরিশোধ করলেই সাথে সাথে চালু হবে: {link}" },
  { id: "suspended", name: "Shop suspended", channel: "sms", en: "{shop} is suspended and its website is closed. Your data is safe until {date}. Pay {amount} to open it again: {link}", bn: "{shop} স্থগিত এবং ওয়েবসাইট বন্ধ। আপনার তথ্য {date} পর্যন্ত নিরাপদ আছে। আবার চালু করতে {amount} পরিশোধ করুন: {link}" },
  { id: "closed", name: "Shop closed", channel: "sms", en: "{shop} is closed because it wasn't paid for a long time. Write to us if you want it back.", bn: "অনেক দিন পরিশোধ না হওয়ায় {shop} বন্ধ করা হয়েছে। ফেরত চাইলে আমাদের লিখুন।" },
  { id: "paid", name: "Payment received", channel: "sms", en: "{shop}: we received {amount}. Thank you! Paid until {date}.", bn: "{shop}: {amount} পেয়েছি। ধন্যবাদ! {date} পর্যন্ত পরিশোধিত।" },
];
/** Fills {shop}, {owner}, {amount} and {date}. The link goes at the end of the message, so it is taken out here. */
export const fillBill = (text: string, v: { shop: string; owner: string; amount: string; date: string }): string =>
  text.replace(/\s*[:：]?\s*\{link\}/g, "").replace(/\{(shop|owner|amount|date)\}/g, (_, k: keyof typeof v) => v[k]).trim();
