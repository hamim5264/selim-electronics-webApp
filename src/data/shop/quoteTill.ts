// "Make the sale" on a quotation: the till takes it over when it opens.
import type { QuotationView } from "@devengine/contracts/quotations";
import { notAsQuoted } from "@devengine/core/quotes";
import type { Discount } from "./posMath";
import type { CartLine, ShopDb } from "./types";

let waiting: QuotationView | null = null;
export const sendToTill = (q: QuotationView): void => { waiting = q; };
export const takeForTill = (): QuotationView | null => { const q = waiting; waiting = null; return q; };

export const quoteLines = (q: QuotationView): CartLine[] =>
  q.lines.map(l => ({ key: `quote-${l.pos}`, productId: l.productId!, qty: l.qty, unitPrice: l.unitPrice, listPrice: l.unitPrice, discount: l.discount, priceOverride: true, priceListId: null }));
/** The cart is still exactly what was quoted: only then the server takes the quoted prices. */
export const asQuoted = (q: QuotationView, lines: CartLine[], cartDiscount: Discount, customerId: string | null): boolean =>
  (!q.customerId || q.customerId === customerId) && notAsQuoted(q, { lines, cartDiscount }) === null;
/** The shop with the tax rates of the quotation, to add up the cart the way the server will. */
export function withQuotedTax(db: ShopDb, q: QuotationView): ShopDb {
  const by = new Map(q.lines.map(l => [l.productId, l]));
  return { ...db, products: db.products.map(p => { const l = by.get(p.id); return l ? { ...p, vatRate: l.vatRate, sdRate: l.sdRate, priceIncludesVat: l.inclusive } : p; }) };
}
