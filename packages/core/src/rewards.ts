// Gift cards, store credit and loyalty points (docs/phase-D §5.3), shared by the web app and the backend. Pure: no I/O.
export const GIFT_CARD_MIN = 10_000;
export const GIFT_CARD_MAX = 10_000_000;
/** No 0/O or 1/I: codes are read out loud and typed. */
export const CARD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** `pick(n)` gives a random whole number below n. GC = sold gift card, SC = store credit. */
export const cardCode = (prefix: "GC" | "SC", pick: (n: number) => number) => {
  const part = () => Array.from({ length: 4 }, () => CARD_ALPHABET[pick(CARD_ALPHABET.length)]).join("");
  return `${prefix}-${part()}-${part()}`;
};
/** However it was typed: "gc abcd1234" is GC-ABCD-1234. */
export const cardKey = (code: string) => code.toUpperCase().replace(/[\s-]/g, "");
/** Why a card can't pay right now (null = it can). */
export function cardProblem(g: { status: string; expiresAt?: string | Date | null; balance: number } | null | undefined, now: Date): string | null {
  if (!g) return "No card with this code";
  if (g.status === "void") return "This card was cancelled";
  if (g.expiresAt && new Date(g.expiresAt).getTime() <= now.getTime()) return "This card has expired";
  if (g.balance <= 0) return "Nothing left on this card";
  return null;
}

export type LoyaltyConfig = { enabled: boolean; earnPer100: number; redeemValuePerPoint: number; minRedeem: number; expiryMonths?: number | null; excludePromoItems: boolean };
export const DEFAULT_LOYALTY: LoyaltyConfig = { enabled: false, earnPer100: 1, redeemValuePerPoint: 100, minRedeem: 50, expiryMonths: null, excludePromoItems: false };

type Earning = { total: number; lines: { total: number; promoDiscount?: number }[]; payments: { method: string; amount: number }[] };
/** floor(net / ৳100) × earnPer100. Net is after points spent; promo items are left out if the programme says so. */
export function pointsToEarn(cfg: LoyaltyConfig, sale: Earning): number {
  if (!cfg.enabled || cfg.earnPer100 <= 0) return 0;
  const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  const redeemed = sum(sale.payments.filter((p) => p.method === "loyalty").map((p) => p.amount));
  const promoItems = cfg.excludePromoItems ? sum(sale.lines.filter((l) => (l.promoDiscount ?? 0) > 0).map((l) => l.total)) : 0;
  return Math.floor(Math.floor(Math.max(0, sale.total - redeemed - promoItems) / 10_000) * cfg.earnPer100);
}
/** Points needed to pay `amount` (rounded up), and the most a balance can pay. */
export const pointsFor = (amount: number, valuePerPoint: number) => (valuePerPoint > 0 ? Math.ceil(amount / valuePerPoint) : Infinity);
export const pointsValue = (points: number, valuePerPoint: number) => Math.max(0, points) * valuePerPoint;
/** Earned points that go back with returned goods: pro rata, never more than is left of them or than the customer has. */
export const pointsToReverse = (s: { earned: number; total: number; returned: number; reversedBefore: number; balance: number }) =>
  Math.max(0, Math.min(s.total > 0 ? Math.floor((s.earned * s.returned) / s.total) : 0, s.earned - s.reversedBefore, Math.max(0, s.balance)));
/** Points are used oldest first: what was earned before the cutoff and not used since expires. */
export const pointsToExpire = (s: { balance: number; earnedBefore: number; used: number }) => Math.max(0, Math.min(s.balance, s.earnedBefore - s.used));
export function expiryCutoff(now: Date, months: number): Date {
  const d = new Date(now);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d;
}
