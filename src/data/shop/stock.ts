// Stock rules (docs/phase-C §5.4): on-hand is always Σ movements; levels are a maintained cache.
import type { Batch, Order, Product, ShopDb, StockMovement } from "./types";

export const levelKey = (productId: string, branchId: string) => `${productId}|${branchId}`;
export const DAY = 86400000;

export function onHand(db: Pick<ShopDb, "levels">, productId: string, branchId: string | "all", branchIds?: string[]): number {
  if (branchId !== "all") return db.levels[levelKey(productId, branchId)]?.onHand ?? 0;
  return (branchIds ?? []).reduce((s, b) => s + (db.levels[levelKey(productId, b)]?.onHand ?? 0), 0);
}
export const avgCost = (db: Pick<ShopDb, "levels">, productId: string, branchId: string, fallback: number) => db.levels[levelKey(productId, branchId)]?.avgCost ?? fallback;

/** Quantity left in a batch (derived from its movements). */
export function batchQty(movements: StockMovement[], batchId: string): number {
  let q = 0;
  for (const m of movements) if (m.batchId === batchId) q += m.qty;
  return round3(q);
}
export const round3 = (x: number) => Math.round(x * 1000) / 1000;

export type BatchState = "expired" | "near" | "ok";
export function batchState(b: Batch, now: Date, nearDays = 30): BatchState {
  const ms = new Date(b.expiryDate).getTime() - now.getTime();
  return ms < 0 ? "expired" : ms <= nearDays * DAY ? "near" : "ok";
}

/** Batches of a product at a branch with their remaining qty, first expiry first. */
export function batchesFor(db: Pick<ShopDb, "batches" | "movements">, productId: string, branchId: string) {
  return db.batches
    .filter(b => b.productId === productId && b.branchId === branchId)
    .map(b => ({ batch: b, qty: batchQty(db.movements, b.id) }))
    .filter(x => x.qty > 0)
    .sort((a, b) => a.batch.expiryDate.localeCompare(b.batch.expiryDate));
}

/** FEFO allocation. Expired batches are never sold; a shortfall means not enough sellable stock. */
export function allocateFefo(db: Pick<ShopDb, "batches" | "movements">, productId: string, branchId: string, qty: number, now: Date) {
  const allocations: { batchId: string; qty: number; near: boolean }[] = [];
  let left = qty;
  for (const { batch, qty: have } of batchesFor(db, productId, branchId)) {
    if (left <= 0) break;
    const st = batchState(batch, now);
    if (st === "expired") continue;
    const take = Math.min(have, left);
    allocations.push({ batchId: batch.id, qty: round3(take), near: st === "near" });
    left = round3(left - take);
  }
  return { allocations, shortfall: Math.max(0, left) };
}

/** Orders that hold stock (phase E §5.2): confirmed or packed, or on hold from one of those. */
export const holdsStock = (o: Pick<Order, "status" | "holdFrom">) => o.status === "pending_payment" || o.status === "confirmed" || o.status === "packed" || (o.status === "on_hold" && (o.holdFrom === "confirmed" || o.holdFrom === "packed"));
/** Quantity of a product reserved by online orders at a branch (bundles reserve their parts). */
export function reservedQty(db: Pick<ShopDb, "orders" | "products">, productId: string, branchId: string, excludeOrderId?: string): number {
  let q = 0;
  for (const o of db.orders ?? []) {
    if (o.branchId !== branchId || o.id === excludeOrderId || !holdsStock(o)) continue;
    for (const l of o.items) {
      if (l.productId === productId) q += l.qty;
      else {
        const p = db.products.find(x => x.id === l.productId);
        if (p?.kind === "bundle") for (const bi of p.bundleItems ?? []) if (bi.productId === productId) q += bi.qty * l.qty;
      }
    }
  }
  return round3(q);
}

/** Sellable qty: batch items exclude expired batches; serial items count in-stock serials; online reservations are taken off. */
export function sellable(db: ShopDb, p: Product, branchId: string, now: Date, excludeOrderId?: string): number {
  if (!p.trackStock || p.kind === "service") return Infinity;
  if (p.kind === "bundle") {
    const parts = (p.bundleItems ?? []).map(bi => {
      const c = db.products.find(x => x.id === bi.productId);
      return c ? Math.floor(sellable(db, c, branchId, now, excludeOrderId) / bi.qty) : 0;
    });
    return parts.length ? Math.min(...parts) : 0;
  }
  const reserved = reservedQty(db, p.id, branchId, excludeOrderId);
  if (p.tracking === "serial") return Math.max(0, db.serials.filter(s => s.productId === p.id && s.branchId === branchId && s.status === "in_stock").length - reserved);
  if (p.tracking === "batch") return Math.max(0, round3(batchesFor(db, p.id, branchId).filter(x => batchState(x.batch, now) !== "expired").reduce((s, x) => s + x.qty, 0) - reserved));
  return round3(onHand(db, p.id, branchId) - reserved);
}

export type StockMismatch = { productId: string; branchId: string; level: number; movements: number };
/** The "dev check": every cached level must equal the sum of its movements (acceptance §8). */
export function verifyStock(db: Pick<ShopDb, "levels" | "movements">): { ok: boolean; checked: number; mismatches: StockMismatch[] } {
  const sums: Record<string, number> = {};
  for (const m of db.movements) {
    const k = levelKey(m.productId, m.branchId);
    sums[k] = round3((sums[k] ?? 0) + m.qty);
  }
  const keys = new Set([...Object.keys(sums), ...Object.keys(db.levels)]);
  const mismatches: StockMismatch[] = [];
  keys.forEach(k => {
    const level = round3(db.levels[k]?.onHand ?? 0);
    const mv = sums[k] ?? 0;
    if (level !== mv) {
      const [productId, branchId] = k.split("|");
      mismatches.push({ productId, branchId, level, movements: mv });
    }
  });
  return { ok: mismatches.length === 0, checked: keys.size, mismatches };
}

/** Products whose available stock is at or below their reorder level. */
export function lowStock(db: ShopDb, branchIds: string[]) {
  return db.products
    .filter(p => !p.archivedAt && p.trackStock && p.kind !== "variant_parent" && p.kind !== "bundle" && p.kind !== "service" && (p.reorderLevel ?? 0) > 0)
    .map(p => ({ product: p, qty: onHand(db, p.id, "all", branchIds) }))
    .filter(x => x.qty <= (x.product.reorderLevel ?? 0));
}

/** Batches expiring within `days` (or already expired) that still hold stock. */
export function expiring(db: ShopDb, now: Date, days = 60) {
  return db.batches
    .map(b => ({ batch: b, qty: batchQty(db.movements, b.id), state: batchState(b, now) }))
    .filter(x => x.qty > 0 && new Date(x.batch.expiryDate).getTime() - now.getTime() <= days * DAY)
    .sort((a, b) => a.batch.expiryDate.localeCompare(b.batch.expiryDate));
}
