import { warrantyUntil } from "@devengine/core/sales";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { happened } from "../open-api/emit.js";
import { nextBranchNumber } from "../../db/doc-number.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { loadGoods } from "../sales/goods.js";
import { writeCreditNote } from "../sales/returning.js";
import { findSales } from "../sales/sale-view.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { linesStock, type OrderRow } from "./order-view.js";

/**
 * The invoice of an order: what was priced when the order came in, plus the delivery charge. A COD order is revenue
 * when the parcel is delivered, a prepaid one when it leaves. The goods have left the shelf already, so no stock moves.
 */
export async function writeInvoice(tx: Tx, who: Who, o: OrderRow, parcel: { consignmentId: string | null; byId: string; byName: string }, at: Date): Promise<void> {
  const goods = await loadGoods(tx, o.lines.map((l) => l.productId));
  const until = (productId: string) => { const m = goods.get(productId)?.warrantyMonths; return m ? warrantyUntil(at, m) : null; };
  const link = async (saleId: string) => {
    for (const l of o.lines) if (l.serialIds.length) await tx.serial.updateMany({ where: { id: { in: l.serialIds }, status: "sold" }, data: { saleId, warrantyUntil: until(l.productId) } });
  };
  if (o.sale) return link(o.sale.id); // prepaid and booked once more: it has one
  const settings = await readSettings(tx, who.tenantId);
  const batchIds = o.lines.flatMap((l) => linesStock(l).flatMap((s) => (s.batches ?? []).map((b) => b.batchId)));
  const batchNo = new Map((await tx.stockBatch.findMany({ where: { id: { in: batchIds } }, select: { id: true, batchNo: true } })).map((b) => [b.id, b.batchNo]));
  const named = (bs: { batchId: string; qty: number }[] | undefined) => bs?.map((b) => ({ ...b, batchNo: batchNo.get(b.batchId) ?? "" }));
  const id = newId();
  const invoiceNo = await nextBranchNumber(tx, who.tenantId, "sale", o.branchId, at);
  await tx.sale.create({
    data: {
      id, tenantId: who.tenantId, invoiceNo, branchId: o.branchId, registerId: null, orderId: o.id, sessionId: null, cashierId: o.byId ?? parcel.byId, cashierName: o.byId ? o.byName : parcel.byName, customerId: o.customerId,
      subtotal: o.subtotal, discountTotal: o.discount, sdTotal: o.sdTotal, vatTotal: o.vatTotal, rounding: o.rounding, deliveryCharge: o.deliveryCharge, total: o.total, note: `Online order ${o.orderNo}`,
      receiptVersion: settings.receipts.value.receiptX.version, flags: [], soldAt: at,
    },
  });
  await tx.saleLine.createMany({
    data: o.lines.map((l) => {
      const p = goods.get(l.productId), stock = linesStock(l), own = stock.length === 1 && stock[0].productId === l.productId;
      return {
        tenantId: who.tenantId, saleId: id, pos: l.pos, productId: l.productId, name: l.name, unitId: l.unitId, categoryId: l.categoryId, brandId: l.brandId, priceListId: l.priceListId, qty: l.qty, unitPrice: l.unitPrice, discount: 0n, cartDiscount: l.cartDiscount,
        vatRate: l.vatRate, vatAmount: l.vatAmount, sdAmount: l.sdAmount, total: l.total, cost: stock.length ? (l.cost ?? 0n) : p && p.kind !== "service" ? p.cost : 0n, serialIds: l.serialIds, serialNos: l.serialNos, warrantyUntil: until(l.productId),
        batches: own ? (named(stock[0].batches) as JsonInput | undefined) : undefined, parts: !own && stock.length ? (stock.map((s) => ({ ...s, batches: named(s.batches) })) as JsonInput) : undefined,
      };
    }),
  });
  await link(id);
  await tx.promotionRedemption.updateMany({ where: { orderId: o.id, saleId: null }, data: { saleId: id } });
  const pays = [{ method: o.payMethod ?? "cash", amount: o.advance, trxId: o.trxId }, { method: "cod", amount: o.codAmount, trxId: parcel.consignmentId }].filter((p) => p.amount > 0n);
  await tx.salePayment.createMany({ data: pays.map((p) => ({ id: newId(), tenantId: who.tenantId, saleId: id, sessionId: null, kind: "payment", at, ...p })) });
  await happened(tx, who.tenantId, "sale.created", [{ id }]);
  await auditAs(tx, who, "sale.order_invoice", `sale:${id}`, { invoiceNo, orderNo: o.orderNo, total: Number(o.total) });
}

/**
 * A prepaid order that has an invoice but ends without the customer keeping the goods. `cancelled`: it never left, the
 * whole invoice is void. `returned`: the goods come back, the delivery was done. The shop gives the money back itself.
 */
export async function undoInvoice(tx: Tx, who: Who, o: OrderRow, why: "cancelled" | "returned", at: Date): Promise<void> {
  if (!o.sale) return;
  await tx.$queryRaw`select id from sales where id = ${o.sale.id}::uuid for update`;
  const [sale] = await findSales(tx, { id: o.sale.id });
  if (why === "cancelled") {
    if (sale.status !== "completed") return;
    await tx.salePayment.createMany({ data: sale.payments.filter((p) => p.kind === "payment").map((p) => ({ id: newId(), tenantId: who.tenantId, saleId: sale.id, sessionId: null, kind: "void", method: p.method, amount: -p.amount, at })) });
    await tx.sale.update({ where: { id: sale.id }, data: { status: "void", voidedAt: at, voidReason: `Order ${o.orderNo} cancelled`, approvedBy: who.name, flags: [] } });
    await auditAs(tx, who, "sale.void", `sale:${sale.id}`, { invoiceNo: sale.invoiceNo, orderNo: o.orderNo, total: Number(sale.total) });
    return;
  }
  // The customer may have brought something back at the counter already: only what is left.
  const lines = sale.lines.filter((l) => Number(l.returnedQty) === 0).map((l) => ({ index: l.pos, productId: l.productId, qty: Number(l.qty), amount: Number(l.total), restock: false, serialIds: l.serialIds }));
  if (!lines.length) return;
  const total = lines.reduce((s, l) => s + l.amount, 0);
  const number = await nextBranchNumber(tx, who.tenantId, "return", o.branchId, at);
  await writeCreditNote(tx, who, sale, { id: newId(), number, total, reason: `Order ${o.orderNo} came back`, sessionId: null, approvedBy: null, lines, refunds: [{ method: o.payMethod ?? "cash", amount: total }], pointsReversed: 0, at });
  for (const l of lines) await tx.saleLine.updateMany({ where: { saleId: sale.id, pos: l.index }, data: { returnedQty: l.qty } });
  await tx.sale.update({ where: { id: sale.id }, data: { status: lines.length === sale.lines.length ? "returned" : "partially_returned" } });
  await auditAs(tx, who, "sale.return", `sale:${sale.id}`, { number, orderNo: o.orderNo, total });
}

/** Nothing more to do on an order while its booking is on the way. */
export function notBooking(o: OrderRow, now: Date, ms: number): void {
  const s = o.shipments[0];
  if (s?.status === "booking" && now.getTime() - s.bookedAt.getTime() < ms) throw new AppError("validation_failed", "The courier is being booked right now. Try again in a moment.", { reason: "booking_running" });
}
