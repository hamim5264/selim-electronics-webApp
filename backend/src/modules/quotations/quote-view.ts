import type { QuotationView } from "@devengine/contracts/quotations";
import type { Discount } from "@devengine/core/posMath";
import { quoteStatus, type QuoteStatus } from "@devengine/core/quotes";
import { dhakaDay } from "@devengine/core/time";
import type { Tx } from "../../db/tenant-db.js";

const WITH = { lines: { orderBy: { pos: "asc" as const } }, sale: { select: { id: true, invoiceNo: true, status: true } } };
export const findQuotes = (tx: Tx, where: object, take = 50) => tx.quotation.findMany({ where, include: WITH, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take });
export type QuoteRow = Awaited<ReturnType<typeof findQuotes>>[number];

const day = (d: Date) => d.toISOString().slice(0, 10);
/** A sale that was cancelled gives the quotation back: the customer still said yes. */
export const statusOf = (q: Pick<QuoteRow, "status" | "validUntil" | "sale">, now = new Date()): QuoteStatus =>
  quoteStatus({ status: q.status === "converted" && q.sale?.status === "void" ? "accepted" : q.status, validUntil: day(q.validUntil) }, dhakaDay(now));

export const quoteView = (q: QuoteRow): QuotationView => ({
  id: q.id, number: q.number, branchId: q.branchId, customerId: q.customerId, name: q.name, phone: q.phone, address: q.address, status: statusOf(q), validUntil: day(q.validUntil), terms: q.terms, note: q.note, cartDiscount: q.cartDiscount as Discount,
  subtotal: Number(q.subtotal), discountTotal: Number(q.discountTotal), sdTotal: Number(q.sdTotal), vatTotal: Number(q.vatTotal), rounding: Number(q.rounding), total: Number(q.total), approvedBy: q.approvedBy,
  sale: q.sale && { id: q.sale.id, invoiceNo: q.sale.invoiceNo, void: q.sale.status === "void" }, by: q.byName, createdAt: q.createdAt.toISOString(),
  lines: q.lines.map((l) => ({
    pos: l.pos, productId: l.productId, name: l.name, qty: Number(l.qty), unitPrice: Number(l.unitPrice), discount: l.discount as Discount, lineDiscount: Number(l.lineDiscount), vatRate: Number(l.vatRate), sdRate: Number(l.sdRate), inclusive: l.inclusive, total: Number(l.total),
  })),
});
