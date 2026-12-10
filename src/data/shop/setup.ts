// Phase D setup transactions: promotions and coupons, customer groups, loyalty programme and khata settings.
// Every change is validated here (the phase-H API runs the same checks) and audited.
import { audit, fail, uid, type Ctx } from "./base";
import { normCode } from "./promotions";
import type { CustomerGroup, LoyaltyConfig, Promotion, ShopDb, ShopSettings } from "./types";

export type PromotionInput = Omit<Promotion, "id" | "createdAt" | "archivedAt"> & { id?: string };

/** What is wrong with a promotion, or null. */
export function promotionProblem(db: Pick<ShopDb, "promotions">, p: PromotionInput, now: Date): string | null {
  if (p.name.trim().length < 2) return "Give the offer a name";
  if (!p.channels.length) return "Pick at least one channel";
  const s = p.scope;
  if (!s.all && !(s.productIds?.length || s.categoryIds?.length || s.brandIds?.length)) return "Pick what the offer applies to";
  switch (p.type) {
    case "percent_off": if (!(p.value > 0 && p.value <= 100)) return "The discount must be 1–100%"; break;
    case "amount_off": if (!(p.value > 0)) return "Enter the amount off"; break;
    case "bxgy":
      if (!((p.buyQty ?? 0) >= 1 && (p.getQty ?? 0) >= 1)) return "Buy and get quantities must be at least 1";
      if (!((p.getPercentOff ?? 100) > 0 && (p.getPercentOff ?? 100) <= 100)) return "The 'get' discount must be 1–100%";
      break;
    case "bundle_price": if (!((p.bundleQty ?? 0) >= 2) || !(p.value > 0)) return "A bundle needs 2+ items and a price"; break;
    case "tiered": {
      const t = p.tiers ?? [];
      if (!t.length) return "Add at least one tier";
      if (t.some(x => !(x.minAmount > 0) || !(x.pct > 0 && x.pct <= 100))) return "Each tier needs an amount and a 1–100% discount";
      break;
    }
  }
  if (p.endsAt && new Date(p.endsAt).getTime() <= new Date(p.startsAt).getTime()) return "The end must be after the start";
  if (p.hours && !(p.hours[0] >= 0 && p.hours[1] <= 24 && p.hours[0] < p.hours[1])) return "Pick a valid time window";
  if (p.couponCode != null && p.couponCode !== "") {
    const code = normCode(p.couponCode);
    if (!/^[A-Z0-9-]{3,20}$/.test(code)) return "Coupon codes are 3–20 letters or digits";
    const clash = db.promotions.find(x => x.id !== p.id && !x.archivedAt && x.couponCode && normCode(x.couponCode) === code && (!x.endsAt || new Date(x.endsAt) > now));
    if (clash) return `${code} is already used by "${clash.name}"`;
  }
  if (p.usageLimit != null && p.usageLimit < 1) return "The usage limit must be at least 1";
  if (p.perCustomerLimit != null && p.perCustomerLimit < 1) return "The per-customer limit must be at least 1";
  return null;
}

export function savePromotionTx(db: ShopDb, p: PromotionInput, ctx: Ctx): { db: ShopDb; promotion: Promotion } {
  const why = promotionProblem(db, p, ctx.now);
  if (why) fail("invalid", why);
  const existing = p.id ? db.promotions.find(x => x.id === p.id) : undefined;
  const promotion: Promotion = {
    ...p, id: existing?.id ?? uid("promo"), name: p.name.trim(), nameBn: p.nameBn?.trim() || undefined,
    couponCode: p.couponCode ? normCode(p.couponCode) : null, createdAt: existing?.createdAt ?? ctx.now.toISOString(), archivedAt: existing?.archivedAt ?? null,
  };
  const d = { ...db, promotions: existing ? db.promotions.map(x => (x.id === promotion.id ? promotion : x)) : [promotion, ...db.promotions] };
  audit(d, ctx, existing ? "promo.edit" : "promo.create", promotion.name, { detail: `${promotion.type}${promotion.couponCode ? ` · ${promotion.couponCode}` : ""}${promotion.active ? "" : " · paused"}` });
  return { db: d, promotion };
}
export function setPromotionStateTx(db: ShopDb, id: string, to: { active?: boolean; archived?: boolean }, ctx: Ctx): ShopDb {
  const p = db.promotions.find(x => x.id === id) ?? fail("not_found", "Offer not found");
  const next: Promotion = { ...p, active: to.active ?? p.active, archivedAt: to.archived === undefined ? p.archivedAt ?? null : to.archived ? ctx.now.toISOString() : null };
  const d = { ...db, promotions: db.promotions.map(x => (x.id === id ? next : x)) };
  audit(d, ctx, to.archived ? "promo.archive" : to.archived === false ? "promo.restore" : next.active ? "promo.resume" : "promo.pause", p.name);
  return d;
}

export function saveCustomerGroupTx(db: ShopDb, g: Omit<CustomerGroup, "id"> & { id?: string }, ctx: Ctx): { db: ShopDb; group: CustomerGroup } {
  if (g.name.trim().length < 2) fail("invalid", "Give the group a name");
  if (g.discountPct != null && !(g.discountPct >= 0 && g.discountPct <= 50)) fail("invalid", "A group discount is 0–50%");
  if (g.priceListId && !db.priceLists.some(p => p.id === g.priceListId)) fail("invalid", "Unknown price list");
  if (db.customerGroups.some(x => x.id !== g.id && x.name.trim().toLowerCase() === g.name.trim().toLowerCase())) fail("duplicate", "That group exists");
  const existing = g.id ? db.customerGroups.find(x => x.id === g.id) : undefined;
  const group: CustomerGroup = { id: existing?.id ?? uid("cg"), name: g.name.trim(), nameBn: g.nameBn?.trim() || g.name.trim(), priceListId: g.priceListId || null, discountPct: g.discountPct || undefined };
  const d = { ...db, customerGroups: existing ? db.customerGroups.map(x => (x.id === group.id ? group : x)) : [...db.customerGroups, group] };
  audit(d, ctx, existing ? "customer_group.edit" : "customer_group.create", group.name, { detail: `${group.discountPct ?? 0}%${group.priceListId ? " · price list" : ""}` });
  return { db: d, group };
}
export function deleteCustomerGroupTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const g = db.customerGroups.find(x => x.id === id) ?? fail("not_found", "Group not found");
  const d = { ...db, customerGroups: db.customerGroups.filter(x => x.id !== id), customers: db.customers.map(c => (c.groupId === id ? { ...c, groupId: null } : c)) };
  audit(d, ctx, "customer_group.delete", g.name);
  return d;
}

export function saveLoyaltyTx(db: ShopDb, cfg: LoyaltyConfig, ctx: Ctx): ShopDb {
  if (!(cfg.earnPer100 >= 0 && cfg.earnPer100 <= 100)) fail("invalid", "Points per ৳100 must be 0–100");
  if (!(cfg.redeemValuePerPoint >= 1)) fail("invalid", "A point must be worth at least 1 paisa");
  if (!(cfg.minRedeem >= 0) || !Number.isInteger(cfg.minRedeem)) fail("invalid", "The minimum must be whole points");
  if (cfg.expiryMonths != null && !(cfg.expiryMonths >= 1 && cfg.expiryMonths <= 60)) fail("invalid", "Expiry is 1–60 months");
  const d = { ...db, settings: { ...db.settings, loyalty: { ...cfg } } };
  audit(d, ctx, "loyalty.settings", cfg.enabled ? "on" : "off", { detail: `${cfg.earnPer100} pt/৳100 · ৳${cfg.redeemValuePerPoint / 100}/pt · min ${cfg.minRedeem}${cfg.expiryMonths ? ` · ${cfg.expiryMonths}m expiry` : ""}` });
  return d;
}

export function saveKhataSettingsTx(db: ShopDb, k: ShopSettings["khata"], ctx: Ctx): ShopDb {
  if (k.reminderTemplate.trim().length < 10) fail("invalid", "The reminder message is too short");
  if (!k.reminderTemplate.includes("{amount}")) fail("invalid", "Keep {amount} in the message");
  if (![k.dndStart, k.dndEnd].every(h => Number.isInteger(h) && h >= 0 && h <= 23)) fail("invalid", "Quiet hours are 0–23");
  if (!(k.statementDays >= 1 && k.statementDays <= 90)) fail("invalid", "Statement links last 1–90 days");
  if (!(k.overdueDays >= 1 && k.overdueDays <= 365)) fail("invalid", "Overdue is 1–365 days");
  const d = { ...db, settings: { ...db.settings, khata: { ...k, reminderTemplate: k.reminderTemplate.trim() } } };
  audit(d, ctx, "khata.settings", "khata");
  return d;
}
export function saveCashSettingsTx(db: ShopDb, c: ShopSettings["cash"], ctx: Ctx): ShopDb {
  if (!(c.varianceReasonOver >= 0)) fail("invalid", "Enter an amount");
  const d = { ...db, settings: { ...db.settings, cash: { ...c } } };
  audit(d, ctx, "cash.settings", "cash", { detail: `variance reason over ৳${c.varianceReasonOver / 100}` });
  return d;
}
