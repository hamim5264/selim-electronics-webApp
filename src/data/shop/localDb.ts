// What a till keeps on this device (IndexedDB): the last server data, so it opens without a connection, and the
// outbox of sales made meanwhile. The cache goes when the person signs out; the outbox only when the server has it.
import Dexie, { type Table } from "dexie";
import type { SaleInput } from "@devengine/contracts/sales";
import type { Sale, ShopDb } from "./types";

/** What a waiting sale already took off this device's stock: taken off again whenever fresh stock arrives. */
export type StockTaken = { levels: Record<string, number>; batches: Record<string, number>; serials: string[]; /** sold on credit: the customer owes this more */ due?: { customerId: string; amount: number } };
export type OutboxRow = {
  /** order of selling, also the order of sending */ seq?: number;
  id: string; tenantId: string; key: string; at: string; body: SaleInput; sale: Sale; taken: StockTaken;
  /** why the server didn't take it, until it does */ error?: string | null;
};

class TillDb extends Dexie {
  cache!: Table<{ key: string; at: number; value: unknown }, string>;
  outbox!: Table<OutboxRow, number>;
  counters!: Table<{ key: string; n: number }, string>;
  constructor() {
    super("devengine_till");
    this.version(1).stores({ cache: "key", outbox: "++seq, &id, tenantId", counters: "key" });
  }
}
let open: TillDb | null = null;
export const tillDb = () => (open ??= new TillDb());

/** A browser that refuses storage (private mode) still works online: the cache is a help, never a condition. */
export async function readCache<T>(key: string): Promise<{ at: number; value: T } | null> {
  try {
    return ((await tillDb().cache.get(key)) as { at: number; value: T } | undefined) ?? null;
  } catch {
    return null;
  }
}
export async function writeCache(key: string, value: unknown, at = Date.now()): Promise<void> {
  try {
    await tillDb().cache.put({ key, at, value });
  } catch { /* no storage: nothing to fall back on later */ }
}
export async function clearCache(): Promise<void> {
  try {
    await tillDb().cache.clear();
  } catch { /* nothing was kept */ }
}

const counterKey = (tenantId: string, registerId: string) => `receipt:${tenantId}:${registerId}`;
/** Another browser, or this one before its data was cleared, sold offline on these registers: go on after its numbers. */
export async function raiseReceipts(tenantId: string, last: Record<string, number>): Promise<void> {
  const { counters } = tillDb();
  try {
    await tillDb().transaction("rw", counters, async () => {
      for (const [registerId, n] of Object.entries(last)) {
        const key = counterKey(tenantId, registerId);
        if (n > ((await counters.get(key))?.n ?? 0)) await counters.put({ key, n });
      }
    });
  } catch { /* no storage: no offline sales here either */ }
}
/** The next receipt number of a register. Call it inside the transaction that saves the sale. */
export async function nextReceipt(tenantId: string, registerId: string): Promise<number> {
  const { counters } = tillDb();
  const key = counterKey(tenantId, registerId);
  const n = ((await counters.get(key))?.n ?? 0) + 1;
  await counters.put({ key, n });
  return n;
}

// ── the outbox in memory, for the screens ──────────────────────────────────────────
export type Outbox = { rows: OutboxRow[]; sending: boolean };
const NONE: Outbox = { rows: [], sending: false };
const boxes = new Map<string, Outbox>();
const listeners = new Set<() => void>();
export const outboxOf = (tenantId: string): Outbox => boxes.get(tenantId) ?? NONE;
export const onOutboxChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export function setOutbox(tenantId: string, next: Partial<Outbox>) {
  boxes.set(tenantId, { ...outboxOf(tenantId), ...next });
  listeners.forEach(l => l());
}
export async function readOutbox(tenantId: string): Promise<OutboxRow[]> {
  let rows: OutboxRow[] = [];
  try {
    rows = await tillDb().outbox.where("tenantId").equals(tenantId).sortBy("seq");
  } catch { /* no storage: nothing could be put in either */ }
  setOutbox(tenantId, { rows });
  return rows;
}

// ── stock the server doesn't know about yet ────────────────────────────────────────
const taken = (tenantId: string, pick: (x: StockTaken) => number) => outboxOf(tenantId).rows.reduce((s, r) => s + pick(r.taken), 0);
const round3 = (n: number) => Math.round(n * 1000) / 1000;
export const lessWaiting = {
  level: (tenantId: string, key: string, qty: number) => round3(qty - taken(tenantId, x => x.levels[key] ?? 0)),
  batch: (tenantId: string, id: string, qty: number) => round3(qty - taken(tenantId, x => x.batches[id] ?? 0)),
  due: (tenantId: string, customerId: string, due: number) => due + taken(tenantId, x => (x.due?.customerId === customerId ? x.due.amount : 0)),
  serialSold: (tenantId: string, id: string) => outboxOf(tenantId).rows.some(r => r.taken.serials.includes(id)),
};

/** The same on data that is already on screen. */
export function takeOff(d: Partial<ShopDb>, x: StockTaken): Partial<ShopDb> {
  const levels = { ...d.levels };
  for (const [key, qty] of Object.entries(x.levels)) levels[key] = { avgCost: levels[key]?.avgCost ?? 0, onHand: round3((levels[key]?.onHand ?? 0) - qty) };
  return {
    ...d, levels,
    batches: d.batches?.map(b => (x.batches[b.id] ? { ...b, qty: round3((b.qty ?? 0) - x.batches[b.id]) } : b)),
    serials: d.serials?.filter(s => !x.serials.includes(s.id)),
    ...(x.due && d.customers ? { customers: d.customers.map(c => (c.id === x.due!.customerId ? { ...c, due: c.due + x.due!.amount } : c)) } : {}),
  };
}
