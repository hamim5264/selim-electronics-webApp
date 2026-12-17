import type { CustomerView } from "@devengine/contracts/customers";
import type { AppliedPromo } from "@devengine/core/promotions";
import type { ReturnView, SaleView, StockChange } from "@devengine/contracts/sales";
import type { SaleFlag } from "@devengine/core/sales";
import type { Tx } from "../../db/tenant-db.js";
import type { Who } from "../tenancy/who.js";

const WITH = { lines: { orderBy: { pos: "asc" as const } }, payments: { orderBy: { id: "asc" as const } }, customer: { select: { nameEn: true } } };
export const findSales = (tx: Tx, where: object, take = 100) => tx.sale.findMany({ where, include: WITH, orderBy: [{ soldAt: "desc" }, { id: "desc" }], take });
export type SaleRow = Awaited<ReturnType<typeof findSales>>[number];
export type BatchUse = { batchId: string; batchNo: string; qty: number };
/** What left the shelf for one line of a bundle. */
export type PartUse = { productId: string; qty: number; batches?: BatchUse[] };

const opt = (v: bigint | null) => (v === null ? undefined : Number(v));

export function saleView(who: Who, s: SaleRow): SaleView {
  return {
    id: s.id, invoiceNo: s.invoiceNo, receiptNo: s.receiptNo, branchId: s.branchId, registerId: s.registerId ?? "online", orderId: s.orderId, deliveryCharge: Number(s.deliveryCharge) || undefined, cashierId: s.cashierId, cashierName: s.cashierName, customerId: s.customerId,
    lines: s.lines.map((l) => ({
      productId: l.productId, nameSnapshot: l.name, qty: Number(l.qty), unitId: l.unitId, unitPrice: Number(l.unitPrice), discount: Number(l.discount), cartDiscount: Number(l.cartDiscount), promoDiscount: Number(l.promoDiscount) || undefined,
      vatRate: Number(l.vatRate), vatAmount: Number(l.vatAmount), sdAmount: Number(l.sdAmount), total: Number(l.total), costSnapshot: who.seesCost ? Number(l.cost) : null,
      priceListId: l.priceListId, categoryId: l.categoryId, brandId: l.brandId, returnedQty: Number(l.returnedQty) || undefined,
      serialIds: l.serialIds.length ? l.serialIds : undefined, serialNos: l.serialNos.length ? l.serialNos : undefined, warrantyUntil: l.warrantyUntil?.toISOString() ?? null,
      batchAllocations: (l.batches as BatchUse[] | null) ?? undefined,
      pack: l.packUnitId ? { unitId: l.packUnitId, name: l.packName!, nameBn: l.packNameBn ?? undefined, factor: Number(l.packFactor), qty: Number(l.packQty), price: Number(l.packPrice) } : undefined,
    })),
    subtotal: Number(s.subtotal), discountTotal: Number(s.discountTotal), vatTotal: Number(s.vatTotal), sdTotal: Number(s.sdTotal), rounding: Number(s.rounding), total: Number(s.total),
    payments: s.payments.filter((p) => p.kind === "payment").map((p) => ({ method: p.method, amount: Number(p.amount), trxId: p.trxId ?? undefined, tendered: opt(p.tendered), change: opt(p.change), giftCardId: p.giftCardId ?? undefined, points: p.points ?? undefined })),
    status: s.status as SaleView["status"], createdAt: s.soldAt.toISOString(), note: s.note ?? undefined, voidReason: s.voidReason ?? undefined, voidedAt: s.voidedAt?.toISOString() ?? null,
    exchangeOf: s.exchangeOf, approvedBy: s.approvedBy, sessionId: s.sessionId, voidSessionId: s.voidSessionId, receiptVersion: s.receiptVersion, flags: s.flags as SaleFlag[],
    promotions: (s.promotions as AppliedPromo[] | null) ?? undefined, couponCode: s.couponCode, loyalty: s.pointsEarned || s.pointsRedeemed ? { earned: s.pointsEarned, redeemed: s.pointsRedeemed } : undefined,
  };
}

export async function findReturns(tx: Tx, where: object): Promise<ReturnView[]> {
  const rows = await tx.saleReturn.findMany({ where, include: { lines: { orderBy: { pos: "asc" } }, refunds: { orderBy: { id: "asc" } } }, orderBy: { id: "desc" } });
  return rows.map((r) => ({
    id: r.id, number: r.number, saleId: r.saleId, branchId: r.branchId, total: Number(r.total), reason: r.reason, at: r.at.toISOString(), by: r.byName, exchangeSaleId: r.exchangeSaleId, approvedBy: r.approvedBy, sessionId: r.sessionId, pointsReversed: r.pointsReversed || undefined,
    lines: r.lines.map((l) => ({ index: l.saleLine, productId: l.productId, qty: Number(l.qty), amount: Number(l.amount), restock: l.restock, serialIds: l.serialIds.length ? l.serialIds : undefined })),
    refunds: r.refunds.map((p) => ({ method: p.method, amount: -Number(p.amount), trxId: p.trxId ?? undefined })),
  }));
}

/** Levels and batches of these products at the branch after the change, so the till doesn't have to load stock again. */
export async function stockAfter(tx: Tx, who: Who, productIds: string[], branchId: string): Promise<StockChange> {
  if (!productIds.length) return { levels: [], batches: [] };
  const where = { productId: { in: productIds }, branchId };
  const levels = await tx.stockLevel.findMany({ where });
  const batches = await tx.stockBatch.findMany({ where: { ...where, qty: { gt: 0 } }, orderBy: { expiryDate: "asc" } });
  return {
    levels: levels.map((l) => ({ productId: l.productId, branchId: l.branchId, onHand: Number(l.onHand), reserved: Number(l.reserved), avgCost: who.seesCost ? Number(l.avgCost) : null })),
    batches: batches.map((b) => ({ id: b.id, productId: b.productId, branchId: b.branchId, batchNo: b.batchNo, qty: Number(b.qty), mfgDate: b.mfgDate?.toISOString().slice(0, 10) ?? null, expiryDate: b.expiryDate.toISOString().slice(0, 10) })),
  };
}

export type CustomerName = Pick<CustomerView, "nameEn" | "nameBn" | "phone">;
