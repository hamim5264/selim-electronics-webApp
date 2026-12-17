import { round3 } from "@devengine/core/stock";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import { AppError } from "../../common/errors/app-error.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { StockBook } from "../stock/stock-book.js";
import type { Who } from "../tenancy/who.js";
import { linesStock, type OrderRow } from "./order-view.js";
import type { LineStock } from "./pricing.js";

/** Stock of an order: promised when it is confirmed, gone when it ships, back when a parcel returns. */
type Held = { productId: string; qty: number }[];
export const heldBy = (lines: { stock: unknown }[]): Held => lines.flatMap(linesStock);
export const openBook = (tx: Tx, who: Who, branchId: string, stock: Held) => StockBook.open(tx, who, stock.map((s) => s.productId), [branchId], { mayGoBelowZero: true });

/** Promises the stock, or says what is missing. Call it with what the order held before already let go. */
export function hold(book: StockBook, branchId: string, stock: Held, settings: ShopSettingsView): void {
  const want = new Map<string, number>();
  for (const s of stock) want.set(s.productId, round3((want.get(s.productId) ?? 0) + s.qty));
  for (const [id, qty] of want) {
    const p = book.product(id), free = book.sellable(id, branchId);
    if (free < qty && (p.tracking !== "none" || !settings.selling.value.allowNegativeStock)) throw new AppError("out_of_stock", free > 0 ? `Only ${free} ${p.nameEn} free at this branch.` : `${p.nameEn} is out of stock.`, { productId: id, onHand: Math.max(0, free) });
    book.reserve(id, branchId, qty);
  }
}
export const letGo = (book: StockBook, branchId: string, stock: Held) => stock.forEach((s) => book.reserve(s.productId, branchId, -s.qty));

const saveLine = (tx: Tx, o: OrderRow, pos: number, data: { stock?: JsonInput; cost?: bigint; returnedGood?: number; returnedDamaged?: number; serialIds?: string[]; serialNos?: string[] }) =>
  tx.orderLine.updateMany({ where: { orderId: o.id, pos }, data });

/** The parcel leaves with the goods: what was promised becomes a sale movement, at the cost of this moment. */
export async function takeOut(tx: Tx, book: StockBook, o: OrderRow): Promise<void> {
  const base = { branchId: o.branchId, reason: "sale" as const, refType: "order" as const, refId: o.id };
  for (const l of o.lines) {
    const stock = linesStock(l);
    let cost = 0;
    const took: LineStock[] = stock.map((s) => {
      cost += book.avgCost(s.productId, o.branchId) * s.qty;
      book.reserve(s.productId, o.branchId, -s.qty);
      if (book.product(s.productId).tracking !== "batch") {
        book.post({ ...base, productId: s.productId, qty: -s.qty, serialIds: l.serialIds });
        return { productId: s.productId, qty: s.qty };
      }
      const { allocations, shortfall } = book.fefo(s.productId, o.branchId, s.qty);
      for (const a of allocations) book.post({ ...base, productId: s.productId, qty: -a.qty, batchId: a.batchId });
      if (shortfall > 0) book.post({ ...base, productId: s.productId, qty: -shortfall }); // expired since it was promised; the parcel is packed
      return { productId: s.productId, qty: s.qty, batches: allocations.map((a) => ({ batchId: a.batchId, qty: a.qty })) };
    });
    if (l.serialIds.length) await book.setSerials(l.productId, l.serialIds, { status: "picked" }, { status: "sold" });
    await saveLine(tx, o, l.pos, { stock: took as JsonInput, cost: BigInt(Math.round(cost / Number(l.qty))) });
  }
}

/** `part` of what each line took, batch by batch; `skip` = what an earlier call put back already. */
function putBack(book: StockBook, o: OrderRow, s: LineStock, qty: number, skip: number, unitCost: number | undefined, note: string, damaged: boolean, serialIds?: string[]): void {
  const base = { productId: s.productId, branchId: o.branchId, refType: "order" as const, refId: o.id, unitCost, serialIds };
  const post = (n: number, batchId?: string) => {
    if (n <= 0) return;
    book.post({ ...base, qty: n, reason: "return", batchId, note });
    if (damaged) book.post({ ...base, qty: -n, reason: "damaged", batchId, note: "Damaged on the way" });
  };
  let left = qty, over = skip;
  for (const b of s.batches ?? []) {
    const free = Math.max(0, round3(b.qty - over));
    over = Math.max(0, round3(over - b.qty));
    const take = Math.min(free, left);
    post(take, b.batchId);
    left = round3(left - take);
  }
  post(left);
}

/** The booking was cancelled before the courier came: the goods are on the shelf again, still promised to this order. */
export async function bringBack(tx: Tx, book: StockBook, o: OrderRow): Promise<void> {
  for (const l of o.lines) {
    const stock = linesStock(l);
    for (const s of stock) {
      putBack(book, o, s, s.qty, 0, s.productId === l.productId && l.cost !== null ? Number(l.cost) : undefined, "Courier booking cancelled", false, l.serialIds);
      book.reserve(s.productId, o.branchId, s.qty);
    }
    if (l.serialIds.length) await book.setSerials(l.productId, l.serialIds, { status: "sold" }, { status: "picked", saleId: null, warrantyUntil: null });
    await saveLine(tx, o, l.pos, { stock: stock.map((s) => ({ productId: s.productId, qty: s.qty })) as JsonInput });
  }
}

/** A returned parcel was opened: good pieces go on the shelf, damaged ones are written off. */
export async function receive(tx: Tx, book: StockBook, o: OrderRow, lines: { good: number; damaged: number; damagedSerialIds?: string[] }[]): Promise<void> {
  if (lines.length !== o.lines.length) throw new AppError("validation_failed", "Say what happened to every item.", [{ path: "lines", message: "missing" }]);
  for (const [i, l] of o.lines.entries()) {
    const r = lines[i], qty = Number(l.qty);
    if (round3(r.good + r.damaged) !== qty) throw new AppError("validation_failed", `${l.name}: good and damaged must add up to ${qty}.`, [{ path: `lines.${i}`, message: "sum" }]);
    const bad = r.damagedSerialIds ?? [];
    if (l.serialIds.length && (bad.length !== r.damaged || new Set(bad).size !== bad.length || bad.some((id) => !l.serialIds.includes(id)))) throw new AppError("validation_failed", `Pick which serials of ${l.name} are damaged.`, [{ path: `lines.${i}`, message: "serials" }]);
    const fine = l.serialIds.filter((id) => !bad.includes(id));
    for (const s of linesStock(l)) {
      const per = s.qty / qty, good = round3(r.good * per), unitCost = s.productId === l.productId && l.cost !== null ? Number(l.cost) : undefined;
      putBack(book, o, s, good, 0, unitCost, "Return received", false, fine);
      putBack(book, o, s, round3(s.qty - good), good, unitCost, "Return received (damaged)", true, bad);
    }
    if (fine.length) await book.setSerials(l.productId, fine, { status: "sold" }, { status: "in_stock", saleId: null, warrantyUntil: null });
    if (bad.length) await book.setSerials(l.productId, bad, { status: "sold" }, { status: "defective" });
    await saveLine(tx, o, l.pos, { returnedGood: r.good, returnedDamaged: r.damaged });
  }
}
