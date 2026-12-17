// Quotations and delivery challans, shared by the web app and the backend. Pure: no I/O.
import { computeCart, type CartResult, type Discount } from "./posMath.ts";
import { round3 } from "./stock.ts";

export const QUOTE_STATUS = ["draft", "sent", "accepted", "refused", "converted", "expired"] as const;
export type QuoteStatus = (typeof QUOTE_STATUS)[number];
/** Saved until somebody decides; past its last day it is expired, without anybody doing anything. */
export function quoteStatus(q: { status: string; validUntil: string }, today: string): QuoteStatus {
  return ["draft", "sent", "accepted"].includes(q.status) && q.validUntil < today ? "expired" : (q.status as QuoteStatus);
}
/** Its lines and prices can change only before the customer said yes or no. */
export const canEditQuote = (s: QuoteStatus): boolean => s === "draft" || s === "sent" || s === "expired";
export const canSellQuote = (s: QuoteStatus): boolean => s === "draft" || s === "sent" || s === "accepted";
/** Which answer may follow which. */
export const quoteCanMove = (from: QuoteStatus, to: "sent" | "accepted" | "refused"): boolean =>
  to === "sent" ? from === "draft" || from === "sent" : to === "accepted" ? ["draft", "sent", "refused"].includes(from) : ["draft", "sent", "accepted"].includes(from);

export type QuoteLine = { qty: number; unitPrice: number; discount: Discount; vatRate: number; sdRate: number; inclusive: boolean };
/** The same sums as a sale at the till, without offers: a quoted price is the price. */
export const priceQuote = (lines: QuoteLine[], cartDiscount: Discount, step: 0 | 1 | 5): CartResult =>
  computeCart(lines.map(l => ({ qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, vatRate: l.vatRate, sdRate: l.sdRate, priceIncludesVat: l.inclusive })), cartDiscount, { rounding: step > 0, step: step === 5 ? 5 : 1 });

type Sold = { productId: string | null; qty: number; unitPrice: number; discount: Discount };
const sameDiscount = (a: Discount, b: Discount) => a.value === b.value && (a.value === 0 || a.kind === b.kind);
/** The sale is exactly what was quoted: only then do the quoted prices count. Returns the first line that differs, or -1 for the whole cart. */
export function notAsQuoted(quote: { lines: Sold[]; cartDiscount: Discount }, sale: { lines: Sold[]; cartDiscount: Discount }): number | null {
  if (quote.lines.length !== sale.lines.length || !sameDiscount(quote.cartDiscount, sale.cartDiscount)) return -1;
  const i = quote.lines.findIndex((q, n) => { const s = sale.lines[n]; return q.productId !== s.productId || q.qty !== s.qty || q.unitPrice !== s.unitPrice || !sameDiscount(q.discount, s.discount); });
  return i < 0 ? null : i;
}

/** What is still to be delivered, line by line: sold, less brought back, less what earlier challans took. */
export function challanLeft(lines: { pos: number; qty: number; returned?: number }[], earlier: { pos: number; qty: number }[]): Map<number, number> {
  const gone = new Map<number, number>();
  for (const e of earlier) gone.set(e.pos, round3((gone.get(e.pos) ?? 0) + e.qty));
  return new Map(lines.map(l => [l.pos, Math.max(0, round3(l.qty - (l.returned ?? 0) - (gone.get(l.pos) ?? 0)))]));
}
