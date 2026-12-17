import { Inject, Injectable } from "@nestjs/common";
import type { AdjustInput, AdjustmentView, MovementPage, MovementQuery, MovementView, StockCheck, StockView } from "@devengine/contracts/stock";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";
import { StockBook } from "./stock-book.js";

type MovementRow = Awaited<ReturnType<Tx["stockMovement"]["findMany"]>>[number];
const cost = (who: Who, v: bigint) => (who.seesCost ? Number(v) : null);

export const movementView = (who: Who) => (m: MovementRow): MovementView => ({
  id: m.id, productId: m.productId, branchId: m.branchId, qty: Number(m.qty), reason: m.reason as MovementView["reason"], refType: m.refType as MovementView["refType"], refId: m.refId,
  unitCost: cost(who, m.unitCost), serialIds: m.serialIds.length ? m.serialIds : undefined, batchId: m.batchId ?? undefined, at: m.at.toISOString(), by: m.byName, note: m.note ?? undefined,
});

/** Compares every level and batch with the sum of its movements. Runs in the caller's tenant transaction. */
export async function checkStock(tx: Tx): Promise<StockCheck> {
  const rows = await tx.$queryRaw<{ product_id: string; branch_id: string; level: string; moved: string }[]>`
    select coalesce(l.product_id, m.product_id) as product_id, coalesce(l.branch_id, m.branch_id) as branch_id,
           coalesce(l.on_hand, 0)::text as level, coalesce(m.qty, 0)::text as moved
      from stock_levels l
      full join (select product_id, branch_id, sum(qty) as qty from stock_movements group by 1, 2) m
        on m.product_id = l.product_id and m.branch_id = l.branch_id`;
  const batches = await tx.$queryRaw<{ product_id: string; branch_id: string; level: string; moved: string }[]>`
    select b.product_id, b.branch_id, b.qty::text as level, coalesce(m.qty, 0)::text as moved
      from batches b left join (select batch_id, sum(qty) as qty from stock_movements where batch_id is not null group by 1) m on m.batch_id = b.id
     where b.qty <> coalesce(m.qty, 0)`;
  const wrong = [...rows.filter((r) => Number(r.level) !== Number(r.moved)), ...batches];
  return { ok: !wrong.length, checked: rows.length, mismatches: wrong.slice(0, 200).map((r) => ({ productId: r.product_id, branchId: r.branch_id, level: Number(r.level), movements: Number(r.moved) })) };
}

/** Stock promised to orders that differs from what the orders hold: always empty, or there is a bug. */
export async function checkReserved(tx: Tx): Promise<{ productId: string; branchId: string; level: number; orders: number }[]> {
  const rows = await tx.$queryRaw<{ product_id: string; branch_id: string; level: string; held: string }[]>`
    with h as (
      select (s->>'productId')::uuid as product_id, o.branch_id, sum((s->>'qty')::numeric) as qty
        from orders o join order_lines l on l.order_id = o.id and l.tenant_id = o.tenant_id cross join lateral jsonb_array_elements(l.stock) s
       where (o.status in ('pending_payment', 'confirmed', 'packed') or (o.status = 'on_hold' and o.hold_from in ('confirmed', 'packed'))) and jsonb_typeof(l.stock) = 'array'
       group by 1, 2)
    select coalesce(l.product_id, h.product_id) as product_id, coalesce(l.branch_id, h.branch_id) as branch_id, coalesce(l.reserved, 0)::text as level, coalesce(h.qty, 0)::text as held
      from stock_levels l full join h on h.product_id = l.product_id and h.branch_id = l.branch_id where coalesce(l.reserved, 0) <> coalesce(h.qty, 0)`;
  return rows.map((r) => ({ productId: r.product_id, branchId: r.branch_id, level: Number(r.level), orders: Number(r.held) }));
}

/** Stock on the shelves, its history, and adjustments. */
@Injectable()
export class StockService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  /** With `since`: what changed after it, also batches that ran out and serials that were sold. */
  overview(who: Who, since?: Date): Promise<StockView> {
    const where = { ...inScope(who), ...(since ? { updatedAt: { gte: since } } : {}) };
    return this.db.run(async (tx) => {
      const levels = await tx.stockLevel.findMany({ where });
      const batches = await tx.stockBatch.findMany({ where: since ? where : { ...where, qty: { gt: 0 } }, orderBy: { expiryDate: "asc" } });
      const serials = await tx.serial.findMany({ where: since ? where : { ...where, status: { in: ["in_stock", "in_transfer"] } } });
      return {
        levels: levels.map((l) => ({ productId: l.productId, branchId: l.branchId, onHand: Number(l.onHand), reserved: Number(l.reserved), avgCost: cost(who, l.avgCost) })),
        batches: batches.map((b) => ({
          id: b.id, productId: b.productId, branchId: b.branchId, batchNo: b.batchNo, qty: Number(b.qty),
          mfgDate: b.mfgDate?.toISOString().slice(0, 10) ?? null, expiryDate: b.expiryDate.toISOString().slice(0, 10),
        })),
        serials: serials.map((s) => ({ id: s.id, productId: s.productId, serial: s.serial, status: s.status as StockView["serials"][number]["status"], branchId: s.branchId, grnId: s.grnId ?? undefined })),
      };
    });
  }

  movements(who: Who, q: MovementQuery): Promise<MovementPage> {
    if (q.branchId && who.branchIds && !who.branchIds.includes(q.branchId)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    return this.db.run(async (tx) => {
      const products = q.productId && q.withVariants ? { product: { OR: [{ id: q.productId }, { parentId: q.productId }] } } : q.productId ? { productId: q.productId } : {};
      const rows = await tx.stockMovement.findMany({
        where: { ...inScope(who), ...products, ...(q.branchId ? { branchId: q.branchId } : {}), ...(q.reason ? { reason: q.reason } : {}), ...(q.cursor ? { id: { lt: cursorId(q.cursor) } } : {}) },
        orderBy: { id: "desc" }, take: q.limit + 1,
      });
      return { items: rows.slice(0, q.limit).map(movementView(who)), nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null };
    });
  }

  verify(): Promise<StockCheck> {
    return this.db.run(checkStock);
  }

  adjustments(who: Who): Promise<AdjustmentView[]> {
    return this.db.run((tx) => listAdjustments(tx, inScope(who)));
  }

  adjust(who: Who, input: AdjustInput): Promise<AdjustmentView> {
    if (input.reason !== "correction" && !who.has("inventory.adjust_reasons")) {
      throw new AppError("feature_locked", "Your plan doesn't include adjustment reasons.", { feature: "inventory.adjust_reasons" });
    }
    const lines = input.lines.filter((l) => l.qty !== 0);
    if (!lines.length) throw new AppError("validation_failed", "Add at least one product.");
    return this.db.run(async (tx) => {
      await assertBranches(tx, who, [input.branchId]);
      const book = await StockBook.open(tx, who, lines.map((l) => l.productId), [input.branchId]);
      const id = newId();
      for (const l of lines) {
        const p = book.product(l.productId);
        const base = { productId: p.id, branchId: input.branchId, qty: l.qty, reason: input.reason, refType: "adjustment" as const, refId: id, note: input.note };
        if (p.tracking === "serial") {
          if (l.qty > 0) throw new AppError("validation_failed", `Add ${p.nameEn} serials through a purchase receipt.`);
          const ids = l.serialIds ?? [];
          if (ids.length !== -l.qty) throw new AppError("validation_failed", `Pick ${-l.qty} serial number(s) of ${p.nameEn}.`);
          await book.setSerials(p.id, ids, { status: "in_stock", branchId: input.branchId }, { status: "defective" });
          book.post({ ...base, serialIds: ids });
        } else if (p.tracking === "batch") {
          if (!l.batchId) throw new AppError("validation_failed", `Pick the batch of ${p.nameEn}.`);
          book.post({ ...base, batchId: l.batchId });
        } else book.post(base);
      }
      const number = await nextDocNumber(tx, who.tenantId, "adjustment", book.now);
      await tx.stockAdjustment.create({ data: { id, tenantId: who.tenantId, number, branchId: input.branchId, reason: input.reason, note: input.note ?? null, byId: who.userId, byName: who.name, at: book.now } });
      await book.close();
      await auditAs(tx, who, "stock.adjust", `adjustment:${id}`, { number, reason: input.reason, lines: lines.length });
      return (await listAdjustments(tx, { id }))[0];
    });
  }
}

/** Cursors are the last row's id; anything else is a bad request, not a database error. */
export function cursorId(cursor: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(cursor)) throw new AppError("validation_failed", "Bad cursor.", [{ path: "cursor", message: "invalid" }]);
  return cursor;
}

async function listAdjustments(tx: Tx, where: object): Promise<AdjustmentView[]> {
  const rows = await tx.stockAdjustment.findMany({ where, orderBy: { id: "desc" }, take: 500 });
  const lines = await tx.stockMovement.findMany({ where: { refId: { in: rows.map((r) => r.id) }, refType: "adjustment" }, orderBy: { id: "asc" } });
  return rows.map((a) => ({
    id: a.id, number: a.number, branchId: a.branchId, reason: a.reason as AdjustmentView["reason"], note: a.note ?? undefined, at: a.at.toISOString(), by: a.byName,
    lines: lines.filter((l) => l.refId === a.id).map((l) => ({ productId: l.productId, qty: Number(l.qty), batchId: l.batchId ?? undefined, serialIds: l.serialIds.length ? l.serialIds : undefined })),
  }));
}
