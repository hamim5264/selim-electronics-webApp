// Rules of a sale, a return and a void (docs/phase-C §5.2–5.3), shared by the web app and the backend. Pure: no I/O.
import { discountAmount, lineGross, roundHalfUp, settle, type Discount, type PackQty } from "./posMath.ts";
import { round3 } from "./stock.ts";

/** What the customer pays with. */
export const TENDERS = ["cash", "bkash", "nagad", "rocket", "upay", "card", "bangla_qr", "khata", "gift_card", "loyalty", "exchange", "cod"] as const;
export type Tender = (typeof TENDERS)[number];
/** Tenders that need the TrxID, or the last 4 digits. */
export const NEEDS_TRX: readonly Tender[] = ["bkash", "nagad", "rocket", "upay", "card", "bangla_qr"];

// ── prices ───────────────────────────────────────────────────────────────────────
export type PriceListRule = { id: string; kind: string; minQty?: number; prices: Record<string, number> };
/** Retail by default; the customer's own list, or a wholesale list once its minimum quantity is reached and it is cheaper. */
export function resolvePrice(p: { id: string; price: number }, qty: number, customerListId: string | null | undefined, lists: PriceListRule[]): { price: number; priceListId: string | null } {
  let best = { price: p.price, priceListId: null as string | null };
  const own = customerListId ? lists.find((l) => l.id === customerListId) : undefined;
  if (own && own.prices[p.id] !== undefined && (!own.minQty || qty >= own.minQty)) best = { price: own.prices[p.id], priceListId: own.id };
  for (const l of lists) {
    if (l.kind !== "wholesale" || !l.minQty || qty < l.minQty || l.prices[p.id] === undefined) continue;
    if (l.prices[p.id] < best.price) best = { price: l.prices[p.id], priceListId: l.id };
  }
  return best;
}

// ── what a cashier may not decide alone ──────────────────────────────────────────
/** `listPrice`: what the product sells for; typing a lower price counts as a discount like any other. */
export type PricedLine = { qty: number; unitPrice: number; discount: Discount; listPrice?: number; pack?: PackQty & { listPrice?: number } };
const listGross = (l: PricedLine) => (l.pack ? roundHalfUp((l.pack.listPrice ?? l.pack.price) * l.pack.qty) : roundHalfUp((l.listPrice ?? l.unitPrice) * l.qty));
/** Discount % over the cart's gross: compared with the role's limit. */
export function effectiveDiscountPct(lines: PricedLine[], cartDiscount?: Discount): number {
  const gross = lines.reduce((s, l) => s + lineGross(l), 0);
  const cut = lines.reduce((s, l) => s + Math.max(0, listGross(l) - lineGross(l)), 0);
  if (!(gross + cut)) return 0;
  const lineD = lines.reduce((s, l) => s + discountAmount(l.discount, lineGross(l)), 0);
  const cartD = discountAmount(cartDiscount, gross - lineD);
  return ((cut + lineD + cartD) / (gross + cut)) * 100;
}
export const overDiscountCap = (pct: number, cap: number) => pct > cap + 1e-9;

/** Under the product's floor: its minimum price or its cost, whichever is higher. A service has no cost. */
export function isBelowFloor(l: PricedLine, p: { kind: string; minPrice?: number | null; avgCost: number }): boolean {
  const gross = lineGross(l), off = discountAmount(l.discount, gross), qty = Math.max(l.qty, 0.001);
  const unitNet = l.pack ? (gross - off) / qty : l.unitPrice - off / qty;
  return unitNet < Math.max(p.minPrice ?? 0, p.kind === "service" ? 0 : p.avgCost);
}

// ── payments ─────────────────────────────────────────────────────────────────────
export type PaymentIn = { method: Tender; amount: number; trxId?: string };
/** Why these payments can't settle the total, or null. */
export function paymentProblem(total: number, payments: PaymentIn[]): { code: "payment" | "trx"; message: string } | null {
  if (payments.some((p) => p.amount <= 0)) return { code: "payment", message: "Each payment needs an amount" };
  const s = settle(total, payments);
  if (s.remaining > 0) return { code: "payment", message: "The payments don't cover the total" };
  if (!s.valid) return { code: "payment", message: "Only cash can be more than the amount due" };
  const bare = payments.find((p) => NEEDS_TRX.includes(p.method) && !p.trxId?.trim());
  return bare ? { code: "trx", message: `Enter the TrxID or last 4 digits for ${bare.method}` } : null;
}

/** Change goes back from the cash: what stays in the drawer is the amount, what was handed over is `tendered`. */
export function giveChange<P extends { method: string; amount: number }>(total: number, payments: P[]): (P & { tendered?: number; change?: number })[] {
  let change = Math.max(0, payments.reduce((s, p) => s + p.amount, 0) - total);
  return payments
    .map((p) => {
      if (p.method !== "cash" || change <= 0) return p;
      const back = Math.min(change, p.amount);
      change -= back;
      return { ...p, tendered: p.amount, change: back, amount: p.amount - back };
    })
    .filter((p) => p.amount > 0 || p.method === "cash");
}

// ── returns ──────────────────────────────────────────────────────────────────────
export const DEFAULT_RETURN_WINDOW_DAYS = 7;
/** Days a held sale waits for somebody to take it, unless the shop says otherwise. */
export const DEFAULT_HELD_DAYS = 7;
export const returnableQty = (l: { qty: number; returnedQty?: number }) => round3(l.qty - (l.returnedQty ?? 0));
/**
 * Refund value of the next `qty` units of a line: its paid total pro rata. Each return takes the difference to
 * what the earlier ones refunded, so the parts always add up to exactly what the line cost.
 */
export function refundFor(l: { total: number; qty: number; returnedQty?: number }, qty: number): number {
  const upTo = (q: number) => roundHalfUp((l.total * q) / l.qty);
  const before = l.returnedQty ?? 0;
  return upTo(round3(before + qty)) - upTo(before);
}
export const outOfWindow = (soldAt: string | Date, now: Date, days: number) => (now.getTime() - new Date(soldAt).getTime()) / 86_400_000 > days;

const DHAKA_MS = 6 * 3_600_000;
/** Warranty runs to the same day of the month in Dhaka, `months` later. */
export function warrantyUntil(now: Date, months: number): Date {
  const d = new Date(now.getTime() + DHAKA_MS);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, d.getUTCDate()) - DHAKA_MS);
}

// ── selling without a connection ─────────────────────────────────────────────────
/** After this long without reaching the server the till stops selling until it is back online. */
export const OFFLINE_LIMIT_MS = 72 * 3_600_000;
export const offlineReceiptNo = (register: number, seq: number) => `R${register}-${String(seq).padStart(4, "0")}`;
/** Why a sale made offline needs a look by the owner. The sale itself always counts. */
export const SALE_FLAGS = ["stock", "price", "approval", "serial", "session", "credit_limit"] as const;
export type SaleFlag = (typeof SALE_FLAGS)[number];
