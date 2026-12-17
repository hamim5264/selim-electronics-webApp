import { refundFor, returnableQty } from "@devengine/core/sales";
import { round3 } from "@devengine/core/stock";
import type { ExchangeInput } from "@devengine/contracts/sales";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import type { Tx } from "../../db/tenant-db.js";
import type { StockBook } from "../stock/stock-book.js";
import type { Who } from "../tenancy/who.js";
import type { BatchUse, PartUse, SaleRow } from "./sale-view.js";

type Lines = ExchangeInput["lines"];
export type Refund = { method: string; amount: number; trxId?: string; giftCardId?: string; points?: number };
export type ReturnedLine = { index: number; productId: string; qty: number; amount: number; restock: boolean; serialIds: string[] };

/** Checks what comes back against the sale, and what it is worth. Changes nothing. */
export function priceReturn(sale: SaleRow, lines: Lines): { lines: ReturnedLine[]; total: number } {
  if (sale.status === "void" || sale.status === "returned") throw new AppError("validation_failed", "Nothing is left to return on this sale.", { reason: "sale_closed" });
  const seen = new Set<number>();
  const out = lines.map((l) => {
    const sl = sale.lines[l.index];
    if (!sl || seen.has(l.index)) throw new AppError("validation_failed", "Pick each item of this sale once.", [{ path: "lines", message: "unknown line" }]);
    seen.add(l.index);
    const sold = { qty: Number(sl.qty), returnedQty: Number(sl.returnedQty), total: Number(sl.total) };
    const left = returnableQty(sold);
    if (l.qty > left) throw new AppError("validation_failed", `Only ${left} of ${sl.name} can be returned.`, [{ path: `lines.${l.index}`, message: "too many" }]);
    const ids = l.serialIds ?? [];
    // When an offline sale named a serial that wasn't there, fewer are known than were sold: name the ones that are.
    const named = new Set(ids).size, allKnown = sl.serialIds.length === sold.qty;
    if (sl.serialIds.length && (named !== ids.length || (allKnown ? named !== l.qty : named > l.qty) || ids.some((id) => !sl.serialIds.includes(id)))) throw new AppError("validation_failed", `Pick which serial${l.qty === 1 ? "" : "s"} of ${sl.name} came back.`, [{ path: `lines.${l.index}`, message: "serials" }]);
    return { index: l.index, productId: sl.productId, qty: l.qty, amount: refundFor(sold, l.qty), restock: l.restock, serialIds: sl.serialIds.length ? ids : [] };
  });
  return { lines: out, total: out.reduce((s, l) => s + l.amount, 0) };
}

/**
 * Takes the goods back: stock (to the batches they came from, the latest expiry first), serials, and how much of each
 * line is returned. The caller closes the book and writes the credit note.
 */
export async function takeBack(tx: Tx, book: StockBook, sale: SaleRow, returnId: string, lines: ReturnedLine[]): Promise<void> {
  const earlier = await tx.returnLine.findMany({ where: { ret: { saleId: sale.id }, restock: true }, select: { saleLine: true, qty: true } });
  for (const l of lines) {
    const sl = sale.lines[l.index];
    const base = { branchId: sale.branchId, reason: "return" as const, refType: "return" as const, refId: returnId };
    const before = earlier.filter((e) => e.saleLine === l.index).reduce((s, e) => s + Number(e.qty), 0);
    const put = (productId: string, qty: number, done: number, unitCost: number | undefined, batches: BatchUse[] | null | undefined) => {
      let skip = done, left = qty;
      for (const b of [...(batches ?? [])].reverse()) {
        const free = Math.max(0, round3(b.qty - skip));
        skip = Math.max(0, round3(skip - b.qty));
        const take = Math.min(free, left);
        if (take > 0) book.post({ ...base, productId, qty: take, batchId: b.batchId, unitCost });
        left = round3(left - take);
      }
      if (left > 0) book.post({ ...base, productId, qty: left, unitCost });
    };
    if (l.restock) {
      const parts = sl.parts as PartUse[] | null;
      if (parts) for (const p of parts) put(p.productId, round3((p.qty * l.qty) / Number(sl.qty)), round3((p.qty * before) / Number(sl.qty)), undefined, p.batches);
      else if (book.has(sl.productId)) {
        if (l.serialIds.length) book.post({ ...base, productId: sl.productId, qty: l.qty, unitCost: Number(sl.cost), serialIds: l.serialIds });
        else put(sl.productId, l.qty, before, Number(sl.cost), sl.batches as BatchUse[] | null);
      }
    }
    if (l.serialIds.length) {
      const { count } = await tx.serial.updateMany({
        where: { id: { in: l.serialIds }, saleId: sale.id, status: "sold" },
        data: l.restock ? { status: "in_stock", saleId: null, warrantyUntil: null } : { status: "defective" },
      });
      if (count !== l.serialIds.length) throw new AppError("validation_failed", `A serial of ${sl.name} already came back.`);
    }
    const { count } = await tx.saleLine.updateMany({ where: { saleId: sale.id, pos: l.index }, data: { returnedQty: { increment: l.qty } } });
    if (count !== 1) throw new Error("sale line vanished");
  }
  const all = sale.lines.every((l) => Number(l.returnedQty) + (lines.find((x) => x.index === l.pos)?.qty ?? 0) >= Number(l.qty));
  await tx.sale.update({ where: { id: sale.id }, data: { status: all ? "returned" : "partially_returned" } });
}

export type CreditNote = { id: string; number: string; total: number; reason: string; sessionId: string | null; approvedBy: string | null; exchangeSaleId?: string; lines: ReturnedLine[]; refunds: Refund[]; pointsReversed: number; at: Date };
export async function writeCreditNote(tx: Tx, who: Who, sale: SaleRow, r: CreditNote): Promise<void> {
  await tx.saleReturn.create({
    data: {
      id: r.id, tenantId: who.tenantId, number: r.number, saleId: sale.id, branchId: sale.branchId, sessionId: r.sessionId, exchangeSaleId: r.exchangeSaleId ?? null, total: BigInt(r.total), reason: r.reason,
      approvedBy: r.approvedBy, pointsReversed: r.pointsReversed, byId: who.userId, byName: who.name, at: r.at,
    },
  });
  await tx.returnLine.createMany({
    data: r.lines.map((l, pos) => ({ tenantId: who.tenantId, returnId: r.id, pos, saleLine: l.index, productId: l.productId, qty: l.qty, amount: BigInt(l.amount), restock: l.restock, serialIds: l.serialIds })),
  });
  await tx.salePayment.createMany({
    data: r.refunds.filter((x) => x.amount > 0).map((x) => ({ id: newId(), tenantId: who.tenantId, saleId: sale.id, returnId: r.id, sessionId: r.sessionId, kind: "refund", method: x.method, amount: BigInt(-x.amount), trxId: x.trxId || null, giftCardId: x.giftCardId ?? null, points: x.points ?? null, at: r.at })),
  });
}
