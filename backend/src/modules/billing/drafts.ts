import type { BillLine } from "@devengine/contracts/billing";
import type { PlanVersionView } from "@devengine/contracts/context";
import { addCycle, addonPrice, billTotals, couponDiscount, couponProblem, planPrice, prorate, smsInPack, type Cycle } from "@devengine/core/platform/billing";
import { left, planOf, type Account } from "./account.js";

/** What paying an invoice does. Stored with it, so a later change of prices or plans can't change what was sold. */
export type Effect = {
  /** the next period starts: from the end of the last one, or from the day of the payment */
  extend?: "end" | "payment";
  plan?: string;
  cycle?: Cycle;
  /** add-ons that get this many (0 = ends) */
  addons?: { addonId: string; qty: number }[];
  /** SMS that go to the shop's credit */
  sms?: number;
};
export type Draft = {
  kind: "subscription" | "upgrade" | "addon" | "sms" | "change"; cycle: Cycle; planVersionId: string | null; start: Date; end: Date;
  lines: BillLine[]; subtotal: number; discount: number; vat: number; total: number; couponCode: string | null; redemptionId: string | null; effect: Effect;
};

const bnDigits = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
const CYCLE_BN = { month: "মাসিক", year: "বার্ষিক" }, CYCLE_EN = { month: "monthly", year: "yearly" };
const names = (a: Account, v: PlanVersionView | undefined) => {
  const p = v && planOf(a, v.id);
  return { en: p?.nameEn ?? "Plan", bn: p?.nameBn ?? "প্ল্যান" };
};
const sum = (lines: BillLine[]) => lines.reduce((s, l) => s + l.amount, 0);
const finish = (a: Account, d: Omit<Draft, "subtotal" | "discount" | "vat" | "total" | "couponCode" | "redemptionId">, off = 0): Draft => {
  const t = billTotals(sum(d.lines), off, a.settings.tax.vatPct);
  return { ...d, ...t, couponCode: t.discount ? a.coupon!.coupon.code : null, redemptionId: t.discount ? a.coupon!.id : null };
};

/** The coupon the shop uses, when it still comes off this plan's price. Codes that ended for new shops stay good for those who have them. */
export function couponOff(a: Account, v: PlanVersionView | undefined, price: number): number {
  const c = a.coupon;
  if (!c || !v || (c.coupon.cycles > 0 && c.used >= c.coupon.cycles)) return 0;
  const rule = { ...couponRule(c.coupon), active: true, startsAt: new Date(0).toISOString(), endsAt: null, redeemed: 0, maxRedemptions: 1 };
  return couponProblem(rule, v.planId, a.now) ? 0 : couponDiscount(rule, price);
}
type CouponRow = NonNullable<Account["coupon"]>["coupon"];
export const couponRule = (c: CouponRow, redeemed = 0) => ({ kind: c.kind as "percent" | "fixed", value: Number(c.value), planIds: c.planIds, maxRedemptions: c.maxRedemptions, redeemed, startsAt: c.startsAt.toISOString(), endsAt: c.endsAt?.toISOString() ?? null, active: c.active });

/** The bill for the next period: plan (the new one, if a change is waiting), setup fee the first time, recurring add-ons, coupon, VAT. */
export function renewalDraft(a: Account, start: Date, over: { plan?: PlanVersionView; extend?: "payment"; kind?: "upgrade" } = {}): Draft {
  const target = over.plan ?? a.pending, v = target ?? a.current, cycle = over.kind ? a.cycle : ((a.sub.nextCycle as Cycle | null) ?? a.cycle), n = names(a, v), price = planPrice(v, cycle);
  const lines: BillLine[] = [{ label: `${n.en} plan, ${CYCLE_EN[cycle]}`, labelBn: `${n.bn} প্ল্যান, ${CYCLE_BN[cycle]}`, amount: price }];
  if (v?.setupFee && !a.paidBefore && price > 0) lines.push({ label: "Setup, once", labelBn: "সেটআপ, একবার", amount: v.setupFee });
  const changes: { addonId: string; qty: number }[] = [];
  for (const x of a.addons) {
    const def = a.catalog.addons.find((d) => d.id === x.addonId), qty = over.kind ? x.qty : (x.nextQty ?? x.qty);
    if (!over.kind && x.nextQty !== null) changes.push({ addonId: x.addonId, qty });
    const amount = def ? addonPrice(def, cycle) * qty : 0;
    if (def && qty && def.billing !== "once") lines.push({ label: qty > 1 ? `${def.nameEn} × ${qty}` : def.nameEn, labelBn: qty > 1 ? `${def.nameBn} × ${bnDigits(qty)}` : def.nameBn, amount });
  }
  return finish(a, {
    kind: over.kind ?? "subscription", cycle, planVersionId: v?.id ?? null, start, end: addCycle(start, cycle, over.extend ? undefined : a.anchor), lines: lines.filter((l) => l.amount > 0),
    effect: { extend: over.extend ?? "end", ...(target ? { plan: target.id } : {}), cycle, ...(changes.length ? { addons: changes } : {}) },
  }, couponOff(a, v, price));
}

const days = (a: Account) => {
  const p = left(a);
  return { ...p, en: `${p.daysLeft} of ${p.daysInPeriod} days`, bn: `${bnDigits(p.daysInPeriod)} দিনের ${bnDigits(p.daysLeft)} দিন` };
};

/** A dearer plan for the rest of the period. */
export function upgradeDraft(a: Account, to: PlanVersionView, kind: "upgrade" | "change" = "upgrade"): Draft {
  const d = days(a), pr = prorate(planPrice(a.current, a.cycle), planPrice(to, a.cycle), d.daysLeft, d.daysInPeriod), n = names(a, to), o = names(a, a.current);
  const lines = [{ label: `${n.en} plan, ${d.en}`, labelBn: `${n.bn} প্ল্যান, ${d.bn}`, amount: pr.charge }, { label: `Unused days of ${o.en}`, labelBn: `${o.bn} প্ল্যানের বাকি দিন`, amount: -pr.credit }];
  return finish(a, { kind, cycle: a.cycle, planVersionId: to.id, start: a.now, end: a.endsAt ?? a.now, lines: pr.charge > pr.credit ? lines.filter((l) => l.amount) : [], effect: kind === "change" ? {} : { plan: to.id } });
}

/** More of an add-on for the rest of the period, or a one-time one for good. */
export function addonDraft(a: Account, addonId: string, from: number, to: number): Draft {
  const def = a.catalog.addons.find((x) => x.id === addonId)!, n = to - from, d = days(a), once = def.billing === "once";
  const amount = once ? def.price * n : Math.round((addonPrice(def, a.cycle) * n * d.daysLeft) / d.daysInPeriod), many = n > 1 ? [` × ${n}`, ` × ${bnDigits(n)}`] : ["", ""];
  return finish(a, {
    kind: "addon", cycle: a.cycle, planVersionId: a.tenant.planVersionId, start: a.now, end: once ? a.now : (a.endsAt ?? a.now),
    lines: amount > 0 ? [{ label: `${def.nameEn}${many[0]}${once ? "" : `, ${d.en}`}`, labelBn: `${def.nameBn}${many[1]}${once ? "" : `, ${d.bn}`}`, amount }] : [], effect: { addons: [{ addonId, qty: to }] },
  });
}
export function smsDraft(a: Account, addonId: string, packs: number): Draft {
  const def = a.catalog.addons.find((x) => x.id === addonId)!;
  return finish(a, {
    kind: "sms", cycle: a.cycle, planVersionId: a.tenant.planVersionId, start: a.now, end: a.now, effect: { sms: smsInPack(def) * packs },
    lines: [{ label: packs > 1 ? `${def.nameEn} × ${packs}` : def.nameEn, labelBn: packs > 1 ? `${def.nameBn} × ${bnDigits(packs)}` : def.nameBn, amount: def.price * packs }],
  });
}
