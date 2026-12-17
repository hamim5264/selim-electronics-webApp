import type { SaleInput } from "@devengine/contracts/sales";
import type { Discount } from "@devengine/core/posMath";
import { canSellQuote, notAsQuoted } from "@devengine/core/quotes";
import { AppError } from "../../common/errors/app-error.js";
import type { Tx } from "../../db/tenant-db.js";
import type { Who } from "../tenancy/who.js";
import { findQuotes, statusOf } from "./quote-view.js";

/** What the till may charge because it was quoted: the prices and tax rates of the quotation, line by line. */
export type Quoted = { id: string; number: string; approvedBy: string | null; lines: { vatRate: number; sdRate: number; inclusive: boolean }[] };

/**
 * The quotation a sale is made from. Its prices and discounts were checked against the role (or approved) when it was
 * written, so the till doesn't ask again, but only for exactly what was quoted, while it is valid, and once: the row
 * stays locked until the sale is written. Anything else is an ordinary sale at today's prices.
 */
export async function takeQuote(tx: Tx, who: Who, i: SaleInput): Promise<Quoted | null> {
  if (!i.quotationId) return null;
  if (!who.has("sales.quotations")) throw new AppError("feature_locked", "Your plan doesn't include quotations.", { feature: "sales.quotations" });
  if (!who.can("quotations.view")) throw new AppError("forbidden", "Your role doesn't include quotations.", { permission: "quotations.view" });
  if (i.offline) throw new AppError("validation_failed", "A quotation can only be sold with a connection.", [{ path: "quotationId", message: "offline" }]);
  if (i.couponCode) throw new AppError("validation_failed", "A quoted price can't be used with a coupon.", [{ path: "couponCode", message: "quoted" }]);
  await tx.$queryRaw`select id from quotations where id = ${i.quotationId}::uuid for update`;
  const [q] = await findQuotes(tx, { id: i.quotationId }, 1);
  if (!q) throw new AppError("not_found", "Quotation not found.");
  const status = statusOf(q), no = (message: string, reason: string) => new AppError("validation_failed", message, { reason });
  if (status === "converted") throw new AppError("version_conflict", `${q.number} was sold already, as ${q.sale?.invoiceNo}.`, { saleId: q.sale?.id });
  if (status === "expired") throw no(`${q.number} is no longer valid. Give it a new date first, or sell at today's prices.`, "quote_expired");
  if (!canSellQuote(status)) throw no(`The customer said no to ${q.number}.`, "quote_refused");
  if (q.branchId !== i.branchId) throw no("Sell a quotation at the branch that made it.", "quote_branch");
  if (q.customerId && q.customerId !== i.customerId) throw no(`${q.number} is for another customer.`, "quote_customer");
  const free = q.lines.find((l) => !l.productId);
  if (free) throw no(`Pick the product for "${free.name}" on the quotation first.`, "quote_free_text");
  const lines = q.lines.map((l) => ({ productId: l.productId, qty: Number(l.qty), unitPrice: Number(l.unitPrice), discount: l.discount as Discount }));
  const differs = notAsQuoted({ lines, cartDiscount: q.cartDiscount as Discount }, i);
  if (differs !== null) throw no("The cart isn't what was quoted any more. Take the quotation again, or sell at today's prices.", "quote_changed");
  return { id: q.id, number: q.number, approvedBy: q.approvedBy, lines: q.lines.map((l) => ({ vatRate: Number(l.vatRate), sdRate: Number(l.sdRate), inclusive: l.inclusive })) };
}

export const closeQuote = async (tx: Tx, id: string, saleId: string): Promise<void> => void (await tx.quotation.update({ where: { id }, data: { status: "converted", saleId, decidedAt: new Date() } }));
