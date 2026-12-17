// Promotions engine (docs/phase-D §5.2). Pure and integer-paisa, shared by the web app and the backend: the till shows
// its result and the server runs the same code when the sale arrives.
//
//   1. filter: active window, day/hour (Asia/Dhaka), channel, customer group, coupon, usage limits
//   2. sort by priority (high first)
//   3. each promo discounts its eligible lines; a line that already has a non-stackable discount is skipped
//   4. bxgy: the cheapest eligible units are the "get" units
//   5. never below 0, never below the product's minimum price unless the promo allows it
import { computeCart, discountAmount, lineGross, roundHalfUp, spreadLargestRemainder, type CartResult, type Discount, type PackQty } from "./posMath.ts";
import { dhakaParts } from "./time.ts";

export type AppliedPromo = { id: string; name: string; amount: number };
export type CustomerGroup = { id: string; name: string; nameBn: string; priceListId?: string | null; discountPct?: number };
export const PROMO_TYPES = ["percent_off", "amount_off", "bxgy", "bundle_price", "tiered"] as const;
export type PromoType = (typeof PROMO_TYPES)[number];
export type Promotion = {
  id: string; name: string; nameBn?: string; type: PromoType;
  scope: { all?: boolean; productIds?: string[]; categoryIds?: string[]; brandIds?: string[] };
  /** percent_off: %. amount_off: paisa off each eligible unit (or off the order). bundle_price: paisa for `bundleQty` units. */
  value: number;
  /** amount_off only: "each" eligible unit (default) or once for the whole "order" */
  applyTo?: "each" | "order";
  minQty?: number; minAmount?: number;
  /** bxgy: buy `buyQty`, get `getQty` at `getPercentOff` % off (100 = free); the cheapest eligible units are the "get" items */
  buyQty?: number; getQty?: number; getPercentOff?: number;
  bundleQty?: number;
  /** tiered: spend ≥ minAmount on eligible items → pct off them (highest tier reached wins) */
  tiers?: { minAmount: number; pct: number }[];
  channels: ("pos" | "online")[]; customerGroupIds?: string[];
  startsAt: string; endsAt?: string | null; daysOfWeek?: number[]; hours?: [number, number] | null;
  priority: number; stackable: boolean; allowBelowMin?: boolean;
  couponCode?: string | null; usageLimit?: number | null; perCustomerLimit?: number | null;
  active: boolean; createdAt: string; archivedAt?: string | null;
};
/** How often an offer was used, by everybody and by the customer at the counter. */
export type PromoUsage = { total: number; mine: number };

export type PromoLine = {
  productId: string; parentId?: string | null; categoryId?: string | null; brandId?: string | null;
  qty: number; unitPrice: number;
  /** line value after the cashier's manual line discount */
  net: number;
  minPrice?: number;
};
export type PromoInput = {
  lines: PromoLine[];
  promotions: Promotion[];
  /** either the uses themselves, or how many there were */
  redemptions?: { promotionId: string; customerId?: string | null }[];
  usage?: (promotionId: string) => PromoUsage;
  now: Date;
  channel: "pos" | "online";
  customerId?: string | null;
  group?: CustomerGroup | null;
  coupon?: string | null;
  /** entitlements: promo.discount_rules, promo.coupons, customers.groups */
  enabled: { rules: boolean; coupons: boolean; groups: boolean };
};
export type CouponState = { code: string; valid: boolean; reason?: string; promotionId?: string };
export type PromoResult = { perLine: number[]; applied: AppliedPromo[]; coupon: CouponState | null };

export const normCode = (c: string) => c.trim().toUpperCase().replace(/\s+/g, "");

export function inScope(p: Promotion, l: Pick<PromoLine, "productId" | "parentId" | "categoryId" | "brandId">) {
  const s = p.scope;
  if (s.all) return true;
  return !!(s.productIds?.includes(l.productId) || (l.parentId && s.productIds?.includes(l.parentId)) || (l.categoryId && s.categoryIds?.includes(l.categoryId)) || (l.brandId && s.brandIds?.includes(l.brandId)));
}

function usageOf(id: string, i: Pick<PromoInput, "customerId" | "redemptions" | "usage">): PromoUsage {
  if (i.usage) return i.usage(id);
  const all = (i.redemptions ?? []).filter(r => r.promotionId === id);
  return { total: all.length, mine: all.filter(r => r.customerId && r.customerId === i.customerId).length };
}

/** Why a promotion can't run right now (null = it can). */
export function promoBlocked(p: Promotion, input: Pick<PromoInput, "now" | "channel" | "customerId" | "group" | "redemptions" | "usage">): string | null {
  if (!p.active || p.archivedAt) return "This offer is switched off";
  const t = input.now.getTime();
  if (new Date(p.startsAt).getTime() > t) return "This offer hasn't started yet";
  if (p.endsAt && new Date(p.endsAt).getTime() <= t) return "This offer has ended";
  const { day, hour } = dhakaParts(input.now);
  if (p.daysOfWeek?.length && !p.daysOfWeek.includes(day)) return "Not valid today";
  if (p.hours && !(hour >= p.hours[0] && hour < p.hours[1])) return "Not valid at this hour";
  if (!p.channels.includes(input.channel)) return input.channel === "pos" ? "Online only" : "In-store only";
  if (p.customerGroupIds?.length && !(input.group && p.customerGroupIds.includes(input.group.id))) return "For a customer group only";
  const used = usageOf(p.id, input);
  if (p.usageLimit && used.total >= p.usageLimit) return "Usage limit reached";
  if (p.perCustomerLimit) {
    // On the website nobody is known until they order: the checkout counts again, for the buyer's own number.
    if (!input.customerId && input.channel === "pos") return "Choose the customer first";
    if (used.mine >= p.perCustomerLimit) return "This customer has already used it";
  }
  return null;
}

type Unit = { line: number; value: number };

export function evaluatePromotions(input: PromoInput): PromoResult {
  const n = input.lines.length;
  const perLine = new Array<number>(n).fill(0);
  /** promo ids per line and whether any of them is non-stackable */
  const lockedBy: (boolean | undefined)[] = new Array(n).fill(undefined);
  const applied: AppliedPromo[] = [];
  const code = input.coupon ? normCode(input.coupon) : "";
  let coupon: CouponState | null = code ? { code, valid: false, reason: "No offer uses this code" } : null;

  const candidates: Promotion[] = [];
  for (const p of input.promotions) {
    if (p.couponCode) {
      if (!code || normCode(p.couponCode) !== code) continue;
      if (!input.enabled.coupons) { coupon = { code, valid: false, reason: "Coupons aren't on your plan" }; continue; }
      const why = promoBlocked(p, input);
      if (why) { coupon = { code, valid: false, reason: why, promotionId: p.id }; continue; }
      candidates.push(p);
    } else {
      if (!input.enabled.rules || promoBlocked(p, input)) continue;
      candidates.push(p);
    }
  }
  const g = input.group;
  if (input.enabled.groups && g?.discountPct && g.discountPct > 0) {
    candidates.push({
      id: `group:${g.id}`, name: `${g.name} discount`, type: "percent_off", scope: { all: true }, value: g.discountPct,
      channels: ["pos", "online"], startsAt: new Date(0).toISOString(), priority: -1000, stackable: true, active: true, createdAt: new Date(0).toISOString(),
    });
  }
  candidates.sort((a, b) => b.priority - a.priority);

  for (const p of candidates) {
    const remaining = (i: number) => input.lines[i].net - perLine[i];
    const floorRoom = (i: number) => {
      const l = input.lines[i];
      const floor = p.allowBelowMin ? 0 : roundHalfUp((l.minPrice ?? 0) * l.qty);
      return Math.max(0, remaining(i) - floor);
    };
    const eligible = input.lines.map((l, i) => i).filter(i => {
      if (!inScope(p, input.lines[i]) || remaining(i) <= 0 || input.lines[i].qty <= 0) return false;
      if (lockedBy[i] !== undefined && (!p.stackable || lockedBy[i])) return false;
      return true;
    });
    const isCoupon = !!p.couponCode;
    const miss = (reason: string) => { if (isCoupon) coupon = { code, valid: false, reason, promotionId: p.id }; };
    if (!eligible.length) { miss("Nothing in the cart qualifies"); continue; }
    const qty = eligible.reduce((s, i) => s + input.lines[i].qty, 0);
    const amount = eligible.reduce((s, i) => s + remaining(i), 0);
    if (p.minQty && qty < p.minQty) { miss(`Needs at least ${p.minQty} qualifying items`); continue; }
    if (p.minAmount && amount < p.minAmount) { miss(`Needs ৳${(p.minAmount / 100).toLocaleString("en-IN")} of qualifying items`); continue; }

    const give = new Array<number>(n).fill(0);
    if (p.type === "percent_off" || p.type === "tiered") {
      let pct = p.type === "percent_off" ? p.value : 0;
      if (p.type === "tiered") pct = [...(p.tiers ?? [])].sort((a, b) => b.minAmount - a.minAmount).find(t => amount >= t.minAmount)?.pct ?? 0;
      pct = Math.min(100, Math.max(0, pct));
      if (!pct) { miss("Spend more to reach the first tier"); continue; }
      eligible.forEach(i => { give[i] = roundHalfUp((remaining(i) * pct) / 100); });
    } else if (p.type === "amount_off") {
      if (p.applyTo === "order") {
        // once per order, shared over the eligible lines by value (exact to the paisa)
        const off = Math.min(p.value, eligible.reduce((s, i) => s + floorRoom(i), 0));
        spreadLargestRemainder(off, eligible.map(i => floorRoom(i))).forEach((x, k) => { give[eligible[k]] = x; });
      } else eligible.forEach(i => { give[i] = roundHalfUp(p.value * input.lines[i].qty); });
    } else if (p.type === "bxgy") {
      const buy = Math.max(1, p.buyQty ?? 1), get = Math.max(1, p.getQty ?? 1), off = Math.min(100, Math.max(0, p.getPercentOff ?? 100));
      const units = unitsOf(input.lines, eligible, remaining).sort((a, b) => b.value - a.value || a.line - b.line);
      const free = Math.floor(units.length / (buy + get)) * get;
      if (!free) { miss(`Buy ${buy + get} qualifying items`); continue; }
      units.slice(units.length - free).forEach(u => { give[u.line] += roundHalfUp((u.value * off) / 100); });
    } else if (p.type === "bundle_price") {
      const size = Math.max(2, p.bundleQty ?? 2);
      const units = unitsOf(input.lines, eligible, remaining).sort((a, b) => b.value - a.value || a.line - b.line);
      const bundles = Math.floor(units.length / size);
      if (!bundles) { miss(`Add ${size} qualifying items`); continue; }
      for (let b = 0; b < bundles; b++) {
        const group = units.slice(b * size, b * size + size);
        const save = group.reduce((s, u) => s + u.value, 0) - p.value;
        if (save <= 0) continue;
        spreadLargestRemainder(save, group.map(u => u.value)).forEach((x, k) => { give[group[k].line] += x; });
      }
    }
    let total = 0;
    eligible.forEach(i => {
      const x = Math.max(0, Math.min(give[i], floorRoom(i)));
      if (x > 0) {
        perLine[i] += x;
        total += x;
        lockedBy[i] = (lockedBy[i] ?? false) || !p.stackable;
      }
    });
    if (total > 0) {
      applied.push({ id: p.id, name: p.name, amount: total });
      if (isCoupon) coupon = { code, valid: true, promotionId: p.id };
    } else miss("The discount would take the price below the minimum");
  }
  return { perLine, applied, coupon };
}

/** Whole units of the eligible lines, each valued at its share of the line's remaining value. Weighed items count once. */
function unitsOf(lines: PromoLine[], idx: number[], remaining: (i: number) => number): Unit[] {
  const out: Unit[] = [];
  for (const i of idx) {
    const l = lines[i];
    const whole = Number.isInteger(l.qty) ? l.qty : 1;
    const each = spreadLargestRemainder(remaining(i), new Array(whole).fill(1));
    each.forEach(v => out.push({ line: i, value: v }));
  }
  return out;
}

/** A short human description: "10% off Fans", "Buy 2 get 1 free". */
export function describePromo(p: Promotion, label: (id: string, kind: "product" | "category" | "brand") => string, money: (paisa: number) => string): string {
  const scope = p.scope.all ? "everything"
    : [...(p.scope.categoryIds ?? []).map(id => label(id, "category")), ...(p.scope.brandIds ?? []).map(id => label(id, "brand")), ...(p.scope.productIds ?? []).map(id => label(id, "product"))].slice(0, 3).join(", ") || "selected items";
  switch (p.type) {
    case "percent_off": return `${p.value}% off ${scope}`;
    case "amount_off": return p.applyTo === "order" ? `${money(p.value)} off ${scope}${p.minAmount ? ` over ${money(p.minAmount)}` : ""}` : `${money(p.value)} off each of ${scope}`;
    case "bxgy": return `Buy ${p.buyQty ?? 1} get ${p.getQty ?? 1} ${(p.getPercentOff ?? 100) >= 100 ? "free" : `${p.getPercentOff}% off`} on ${scope}`;
    case "bundle_price": return `Any ${p.bundleQty ?? 2} of ${scope} for ${money(p.value)}`;
    case "tiered": return (p.tiers ?? []).map(t => `${t.pct}% off ${scope} over ${money(t.minAmount)}`).join(" · ");
  }
}

// ── a whole cart ─────────────────────────────────────────────────────────────────
export type CartItem = {
  productId: string; parentId?: string | null; categoryId?: string | null; brandId?: string | null; qty: number; unitPrice: number; discount?: Discount; minPrice?: number; pack?: PackQty;
  vatRate: number; sdRate?: number; priceIncludesVat: boolean;
};
export type PricedCart = CartResult & { promos: AppliedPromo[]; coupon: CouponState | null };
/** Offers first, then the cart discount, VAT and rounding: what the till shows and what the server charges. */
export function priceItems(items: CartItem[], cartDiscount: Discount | undefined, opts: { rounding?: boolean; step?: 1 | 5 }, promo: Omit<PromoInput, "lines"> | null): PricedCart {
  const on = promo && (promo.enabled.rules || promo.enabled.coupons || promo.enabled.groups);
  const pr = on ? evaluatePromotions({ ...promo, lines: items.map(l => {
    const gross = lineGross(l);
    return { productId: l.productId, parentId: l.parentId, categoryId: l.categoryId, brandId: l.brandId, qty: l.qty, unitPrice: l.unitPrice, net: gross - discountAmount(l.discount, gross), minPrice: l.minPrice };
  }) }) : null;
  return { ...computeCart(items.map((l, i) => ({ ...l, promoDiscount: pr?.perLine[i] ?? 0 })), cartDiscount, opts), promos: pr?.applied ?? [], coupon: pr?.coupon ?? null };
}

// ── is an offer set up right ─────────────────────────────────────────────────────
export type PromotionDraft = Omit<Promotion, "id" | "createdAt" | "archivedAt"> & { id?: string };
/** What is wrong with a promotion, or null. `others`: the shop's offers, to find a coupon code already in use. */
export function promotionProblem(p: PromotionDraft, others: Pick<Promotion, "id" | "name" | "couponCode" | "endsAt" | "archivedAt">[], now: Date): string | null {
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
    const clash = others.find(x => x.id !== p.id && !x.archivedAt && x.couponCode && normCode(x.couponCode) === code && (!x.endsAt || new Date(x.endsAt) > now));
    if (clash) return `${code} is already used by "${clash.name}"`;
  }
  if (p.usageLimit != null && p.usageLimit < 1) return "The usage limit must be at least 1";
  if (p.perCustomerLimit != null && p.perCustomerLimit < 1) return "The per-customer limit must be at least 1";
  return null;
}
