import { allocateFefo, applyMovement, round3, type BatchStock, type Level } from "@devengine/core/stock";
import type { MovementView } from "@devengine/contracts/stock";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { happened, listeners } from "../open-api/emit.js";
import type { Tx } from "../../db/tenant-db.js";
import type { Who } from "../tenancy/who.js";

type Product = NonNullable<Awaited<ReturnType<Tx["product"]["findFirst"]>>>;
type Batch = NonNullable<Awaited<ReturnType<Tx["stockBatch"]["findFirst"]>>>;
export type Posting = {
  productId: string; branchId: string; qty: number; unitCost?: number;
  reason: MovementView["reason"]; refType: MovementView["refType"]; refId: string;
  batchId?: string; serialIds?: string[]; note?: string;
};
const keyOf = (productId: string, branchId: string) => `${productId}|${branchId}`;
const day = (d: Date) => d.toISOString().slice(0, 10);

/**
 * The only way stock changes. Open it with every product and branch the change touches: their
 * level rows are locked in one fixed order (so two changes can't deadlock or overtake each other),
 * post the movements, then close(): movements, levels and batch quantities are written together,
 * in the caller's transaction. Levels therefore always equal the sum of their movements.
 */
export class StockBook {
  private readonly levels = new Map<string, Level & { reserved: number; changed?: boolean }>();
  private readonly products = new Map<string, Product>();
  private readonly batches = new Map<string, Batch & { left: number; changed?: boolean }>();
  private readonly promised = new Set<string>();
  private readonly movements: (Posting & { id: string; unitCost: number })[] = [];

  private constructor(private readonly tx: Tx, private readonly who: Who, readonly now: Date, private readonly mayGoBelowZero: boolean) {}

  /** `mayGoBelowZero`: the goods have left the shop already (an offline sale), or the shop allows it. */
  static async open(tx: Tx, who: Who, productIds: string[], branchIds: string[], opts: { mayGoBelowZero?: boolean } = {}): Promise<StockBook> {
    const book = new StockBook(tx, who, new Date(), !!opts.mayGoBelowZero);
    const pids = [...new Set(productIds)].sort();
    const bids = [...new Set(branchIds)].sort();
    for (const p of await tx.product.findMany({ where: { id: { in: pids } } })) book.products.set(p.id, p);
    if (book.products.size !== pids.length) throw new AppError("not_found", "Product not found.");

    await tx.$executeRaw`
      insert into stock_levels (tenant_id, product_id, branch_id, avg_cost)
      select p.tenant_id, p.id, b, p.cost from products p cross join unnest(${bids}::uuid[]) b
       where p.id = any(${pids}::uuid[]) and p.track_stock and p.kind = 'standard' order by p.id, b
      on conflict do nothing`;
    const rows = await tx.$queryRaw<{ product_id: string; branch_id: string; on_hand: string; reserved: string; avg_cost: bigint }[]>`
      select product_id, branch_id, on_hand::text as on_hand, reserved::text as reserved, avg_cost from stock_levels
       where product_id = any(${pids}::uuid[]) and branch_id = any(${bids}::uuid[])
       order by product_id, branch_id for update`;
    for (const r of rows) book.levels.set(keyOf(r.product_id, r.branch_id), { onHand: Number(r.on_hand), reserved: Number(r.reserved), avgCost: Number(r.avg_cost) });

    // Read after the locks: nobody else can change these batches until this transaction ends.
    const tracked = [...book.products.values()].filter((p) => p.tracking === "batch").map((p) => p.id);
    if (tracked.length) {
      for (const b of await tx.stockBatch.findMany({ where: { productId: { in: tracked }, branchId: { in: bids } } })) book.batches.set(b.id, { ...b, left: Number(b.qty) });
    }
    return book;
  }

  /** A product that keeps stock of its own. Services, bundles and variant parents don't. */
  product(id: string): Product {
    const p = this.products.get(id);
    if (!p) throw new AppError("not_found", "Product not found.");
    if (!p.trackStock || p.kind !== "standard") throw new AppError("validation_failed", `${p.nameEn} doesn't keep stock.`);
    return p;
  }

  /** Opened for this product, and it keeps stock. */
  has(id: string): boolean {
    const p = this.products.get(id);
    return !!p && p.trackStock && p.kind === "standard";
  }

  onHand(productId: string, branchId: string): number {
    return this.levels.get(keyOf(productId, branchId))!.onHand;
  }

  /** On the shelf and not promised to an online order. */
  free(productId: string, branchId: string): number {
    const l = this.levels.get(keyOf(productId, branchId))!;
    return round3(l.onHand - l.reserved);
  }

  /** What can be sold now: free, and for batches only what hasn't expired. */
  sellable(productId: string, branchId: string): number {
    if (this.product(productId).tracking !== "batch") return this.free(productId, branchId);
    const l = this.levels.get(keyOf(productId, branchId))!;
    const all = this.batchesAt(productId, branchId).reduce((s, b) => s + Math.max(0, b.qty), 0);
    return round3(all - this.fefo(productId, branchId, all).shortfall - l.reserved);
  }

  /** Promises stock to an online order, or lets go of it (a negative qty). Nothing moves. */
  reserve(productId: string, branchId: string, qty: number): void {
    const l = this.levels.get(keyOf(productId, branchId))!;
    l.reserved = Math.max(0, round3(l.reserved + qty));
    l.changed = true;
    this.promised.add(productId);
  }

  /** Average cost at the branch; the product's cost before anything was received there. */
  avgCost(productId: string, branchId: string): number {
    const l = this.levels.get(keyOf(productId, branchId))!;
    return l.avgCost || Number(this.product(productId).cost);
  }

  /** Taking an import back: the average cost is again what it was before it. Only when nothing moved in between. */
  restoreCost(productId: string, branchId: string, avgCost: number): void {
    const l = this.levels.get(keyOf(productId, branchId))!;
    l.avgCost = avgCost;
    l.changed = true;
  }

  /** Batches of a product at a branch, first expiry first. */
  batchesAt(productId: string, branchId: string): (BatchStock & { batchNo: string; mfgDate: Date | null })[] {
    return [...this.batches.values()]
      .filter((b) => b.productId === productId && b.branchId === branchId)
      .map((b) => ({ id: b.id, expiryDate: day(b.expiryDate), qty: b.left, batchNo: b.batchNo, mfgDate: b.mfgDate }))
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }

  batch(id: string) {
    return this.batches.get(id);
  }

  /** Unexpired batches that cover `qty`, first expiry first. */
  fefo(productId: string, branchId: string, qty: number) {
    // Good until the end of the expiry day in Dhaka.
    const usable = this.batchesAt(productId, branchId).map((b) => ({ ...b, expiryDate: `${b.expiryDate}T23:59:59.999+06:00` }));
    return allocateFefo(usable, qty, this.now);
  }

  /** The batch with this number at the branch, created when it's new. */
  async ensureBatch(b: { productId: string; branchId: string; batchNo: string; expiryDate: string; mfgDate?: string | null }): Promise<string> {
    const have = [...this.batches.values()].find((x) => x.productId === b.productId && x.branchId === b.branchId && x.batchNo === b.batchNo);
    if (have) {
      if (day(have.expiryDate) !== b.expiryDate) {
        throw new AppError("validation_failed", `Batch ${b.batchNo} is already in stock with expiry ${day(have.expiryDate)}. Use that date or another batch number.`);
      }
      return have.id;
    }
    const row = await this.tx.stockBatch.create({
      data: { id: newId(), tenantId: this.who.tenantId, productId: b.productId, branchId: b.branchId, batchNo: b.batchNo, expiryDate: new Date(b.expiryDate), mfgDate: b.mfgDate ? new Date(b.mfgDate) : null },
    });
    this.batches.set(row.id, { ...row, left: 0 });
    return row.id;
  }

  /** Adds new serial numbers as in stock; a number already used for the product is refused. */
  async addSerials(productId: string, branchId: string, numbers: string[], grnId?: string): Promise<string[]> {
    const p = this.product(productId);
    if (new Set(numbers).size !== numbers.length) throw new AppError("already_exists", `A serial of ${p.nameEn} is repeated.`);
    const rows = numbers.map((serial) => ({ id: newId(), tenantId: this.who.tenantId, productId, branchId, serial, grnId: grnId ?? null }));
    // skipDuplicates waits for a parallel receipt of the same number, then skips it: then the count is short.
    const { count } = await this.tx.serial.createMany({ data: rows, skipDuplicates: true });
    if (count !== rows.length) {
      const mine = new Set(rows.map((r) => r.id));
      const clash = (await this.tx.serial.findMany({ where: { productId, serial: { in: numbers } }, select: { id: true, serial: true } })).find((s) => !mine.has(s.id));
      throw new AppError("already_exists", `Serial ${clash?.serial ?? ""} already exists for ${p.nameEn}.`);
    }
    return rows.map((r) => r.id);
  }

  /** Moves serials from one status (and branch) to another; all of them must be where we think they are. */
  async setSerials(productId: string, ids: string[], from: { status: string; branchId?: string }, to: { status: string; branchId?: string; saleId?: string | null; warrantyUntil?: Date | null }): Promise<void> {
    if (!ids.length) return;
    const { count } = await this.tx.serial.updateMany({ where: { id: { in: ids }, productId, ...from }, data: to });
    if (count !== new Set(ids).size || count !== ids.length) throw new AppError("validation_failed", `A serial of ${this.product(productId).nameEn} is not available here.`);
  }

  post(m: Posting): void {
    const qty = round3(m.qty);
    if (qty === 0) return;
    const p = this.product(m.productId);
    const key = keyOf(m.productId, m.branchId);
    const level = this.levels.get(key)!;
    const unitCost = m.unitCost ?? this.avgCost(m.productId, m.branchId);
    const next = applyMovement(level, { qty, reason: m.reason, unitCost });
    if (next.onHand < 0 && qty < 0 && !this.mayGoBelowZero) throw new AppError("out_of_stock", `Only ${level.onHand} ${p.nameEn} in stock.`, { productId: p.id, onHand: level.onHand });
    if (m.batchId) {
      const b = this.batches.get(m.batchId);
      if (!b || b.productId !== m.productId || b.branchId !== m.branchId) throw new AppError("validation_failed", `Pick a batch of ${p.nameEn} at this branch.`);
      const left = round3(b.left + qty);
      if (left < 0) throw new AppError("out_of_stock", `Batch ${b.batchNo} has only ${b.left}.`, { productId: p.id, batchId: b.id, onHand: b.left });
      b.left = left;
      b.changed = true;
    }
    this.levels.set(key, { ...next, reserved: level.reserved, changed: true });
    this.movements.push({ ...m, id: newId(), qty, unitCost });
  }

  /** Products this book changed, for the answer to the till. */
  changed(): string[] {
    return [...new Set([...this.movements.map((m) => m.productId), ...this.promised])];
  }

  /** Products whose stock, over all branches, just fell to their reorder level: told once, when it happens. */
  private async ranLow(): Promise<void> {
    const moved = new Map<string, number>();
    for (const m of this.movements) moved.set(m.productId, round3((moved.get(m.productId) ?? 0) + m.qty));
    const fell = [...moved].filter(([id, qty]) => qty < 0 && Number(this.products.get(id)!.reorderLevel ?? 0) > 0);
    if (!fell.length || !(await listeners(this.tx, "stock.low")).length) return;
    const now = new Map((await this.tx.stockLevel.groupBy({ by: ["productId"], where: { productId: { in: fell.map(([id]) => id) } }, _sum: { onHand: true } })).map((l) => [l.productId, Number(l._sum.onHand ?? 0)]));
    await happened(this.tx, this.who.tenantId, "stock.low", fell.flatMap(([id, qty]) => {
      const onHand = now.get(id) ?? 0, reorderLevel = Number(this.products.get(id)!.reorderLevel);
      return onHand <= reorderLevel && round3(onHand - qty) > reorderLevel ? [{ id, meta: { onHand, reorderLevel } }] : [];
    }));
  }

  /** Writes everything posted. Nothing is saved without this call. */
  async close(): Promise<void> {
    const { tx, who } = this;
    if (!this.movements.length && !this.promised.size) return;
    if (this.movements.length) await tx.stockMovement.createMany({
      data: this.movements.map((m) => ({
        id: m.id, tenantId: who.tenantId, productId: m.productId, branchId: m.branchId, qty: m.qty, reason: m.reason, refType: m.refType, refId: m.refId,
        unitCost: BigInt(m.unitCost), batchId: m.batchId ?? null, serialIds: m.serialIds ?? [], note: m.note ?? null, byId: who.userId, byName: who.name, at: this.now,
      })),
    });
    const levels = [...this.levels].filter(([, l]) => l.changed).map(([k, l]) => ({ ids: k.split("|"), ...l }));
    await tx.$executeRaw`
      update stock_levels l set on_hand = v.on_hand, avg_cost = v.avg_cost, reserved = v.reserved, updated_at = now()
        from unnest(${levels.map((l) => l.ids[0])}::uuid[], ${levels.map((l) => l.ids[1])}::uuid[], ${levels.map((l) => String(l.onHand))}::numeric[], ${levels.map((l) => String(l.avgCost))}::bigint[], ${levels.map((l) => String(l.reserved))}::numeric[])
             as v(product_id, branch_id, on_hand, avg_cost, reserved)
       where l.product_id = v.product_id and l.branch_id = v.branch_id`;
    const batches = [...this.batches.values()].filter((b) => b.changed);
    if (batches.length) {
      await tx.$executeRaw`
        update batches b set qty = v.qty, updated_at = now()
          from unnest(${batches.map((b) => b.id)}::uuid[], ${batches.map((b) => String(b.left))}::numeric[]) as v(id, qty) where b.id = v.id`;
    }
    await this.ranLow();
  }
}
