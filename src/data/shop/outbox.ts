// Selling without a connection (docs/phase-H §9.3). The sale is worked out here with the same rules as on the
// server, gets its own receipt number (R1-0001) and waits on this device. It is sent in the order of selling, always
// with the same id and key, so however often it goes out it is one sale. The server keeps it even when the stock or
// the price turns out different, and flags it for the owner.
import { useEffect, useSyncExternalStore } from "react";
import { OFFLINE_LIMIT_MS, offlineReceiptNo } from "@devengine/core/sales";
import type { SaleDone, SaleInput } from "@devengine/contracts/sales";
import { ApiError } from "../../api/client";
import { isOnline, onOnlineChange } from "../../api/online";
import type { Tenant } from "../types";
import { applyCustomer, applyStock, countUses, patchShop, refreshAfter, shopApi, shopStatus } from "./connected";
import { completeSaleTx, fail, type SaleFeatures } from "./core";
import { nextReceipt, onOutboxChange, outboxOf, readOutbox, setOutbox, takeOff, tillDb, type Outbox, type OutboxRow, type StockTaken } from "./localDb";
import type { Discount } from "./posMath";
import { mergeById, toSale } from "./serverViews";
import { levelKey } from "./stock";
import { shopStore } from "./store";
import type { CartLine, Permission, Sale, SalePayment, ShopDb } from "./types";

/** Somebody's PIN allowed something once. `id`: the approval as the server knows it. */
export type Approved = { permission: Permission; by: string; id?: string };
export type NewSale = {
  id: string; branchId: string; registerId: string; sessionId: string | null; customerId: string | null; lines: CartLine[]; cartDiscount: Discount; payments: SalePayment[];
  /** what the till shows */ total: number; note?: string; approvals: Approved[]; /** whoever allowed it: an approver, or the seller with the right to */ approvedBy: string | null; capPct: number;
  couponCode?: string | null; /** sold exactly as this quotation says */ quotationId?: string | null; features: SaleFeatures; cashier: { id: string; userId?: string; name: string };
};

const clean = (d: Discount): Discount => ({ kind: d.kind, value: d.value });
export const paymentBody = (ps: SalePayment[]) => ps.map(p => ({ method: p.method as SaleInput["payments"][number]["method"], amount: p.amount, trxId: p.trxId || undefined, giftCardId: p.giftCardId }));
export const lineBody = (ls: CartLine[]): SaleInput["lines"] => ls.map(l => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice, discount: clean(l.discount), priceOverride: !!l.priceOverride, serialIds: l.serialIds?.length ? l.serialIds : undefined, pack: l.pack && { unitId: l.pack.unitId, name: l.pack.name, nameBn: l.pack.nameBn, factor: l.pack.factor, qty: l.pack.qty, price: l.pack.price } }));
export const saleBody = (s: NewSale): SaleInput => ({
  id: s.id, branchId: s.branchId, registerId: s.registerId, sessionId: s.sessionId, customerId: s.customerId, lines: lineBody(s.lines), cartDiscount: clean(s.cartDiscount),
  payments: paymentBody(s.payments), total: s.total, note: s.note, approvalIds: s.approvals.flatMap(a => a.id ?? []), couponCode: s.couponCode || undefined, quotationId: s.quotationId || undefined,
});

/** Stock this sale took, read from the movements it made. */
function takenBy(after: ShopDb, saleId: string, sale: Sale): StockTaken {
  const out: StockTaken = { levels: {}, batches: {}, serials: sale.lines.flatMap(l => l.serialIds ?? []) };
  const add = (m: Record<string, number>, k: string, n: number) => { m[k] = Math.round(((m[k] ?? 0) + n) * 1000) / 1000; };
  for (const m of after.movements) {
    if (m.refType !== "sale" || m.refId !== saleId) continue;
    add(out.levels, levelKey(m.productId, m.branchId), -m.qty);
    if (m.batchId) add(out.batches, m.batchId, -m.qty);
  }
  return out;
}

/** Why this till can't sell offline any more, or null. */
export function offlineLimit(t: Tenant, now = Date.now()): string | null {
  const last = shopStatus(t).syncedAt;
  const first = outboxOf(t.id).rows[0];
  const since = Math.min(last || 0, first ? Date.parse(first.at) : Infinity);
  return now - since > OFFLINE_LIMIT_MS ? "This till hasn't reached the server for 3 days. Connect it to the internet before selling more." : null;
}

/** Completes a sale on this device. */
export async function queueSale(t: Tenant, s: NewSale, now = new Date()): Promise<Sale> {
  const waiting = outboxOf(t.id).rows.find(r => r.id === s.id);
  if (waiting) return waiting.sale;
  const limit = offlineLimit(t, now.getTime());
  if (limit) fail("offline", limit);
  const register = t.registers.find(r => r.id === s.registerId);
  if (!register?.no || !s.cashier.userId) return fail("offline", "This register can't sell without a connection. Connect once and try again.");
  if (s.payments.some(p => p.amount > 0 && (p.method === "gift_card" || p.method === "loyalty"))) fail("offline", "Gift cards and points need a connection. Take another payment.");
  const db = shopStore.get(t);
  const done = completeSaleTx(db, {
    idempotencyKey: s.id, branchId: s.branchId, registerId: s.registerId, cashierId: s.cashier.userId, customerId: s.customerId, lines: s.lines, cartDiscount: s.cartDiscount, payments: s.payments,
    approvedBy: s.approvedBy, discountCapPct: s.capPct, note: s.note, sessionId: s.sessionId, couponCode: s.couponCode || null,
    // the server has the last word on a credit limit: it keeps the sale and flags it
    features: { promotions: s.features.promotions, coupons: s.features.coupons, groups: s.features.groups },
  }, { now, by: s.cashier.name });
  const khata = s.payments.filter(p => p.method === "khata").reduce((x, p) => x + p.amount, 0);
  const taken: StockTaken = { ...takenBy(done.db, done.sale.id, done.sale), ...(khata && s.customerId ? { due: { customerId: s.customerId, amount: khata } } : {}) };
  const product = (id: string) => db.products.find(p => p.id === id)!;
  const version = db.settings.receiptX.version;
  const customer = db.customers.find(c => c.id === s.customerId);
  const base: Sale = {
    ...done.sale, id: s.id, pending: true, cashierName: s.cashier.name, customerName: customer?.nameEn ?? null, receiptVersion: version, flags: [],
    lines: done.sale.lines.map(l => ({
      ...l, serialNos: l.serialIds?.map(id => db.serials.find(x => x.id === id)?.serial ?? ""),
      batchAllocations: l.batchAllocations?.map(a => ({ ...a, batchNo: db.batches.find(b => b.id === a.batchId)?.batchNo ?? "" })),
    })),
  };
  const body = (receiptNo: string): SaleInput => ({
    ...saleBody(s), total: done.sale.total,
    lines: lineBody(s.lines).map((l, i) => ({ ...l, promoDiscount: done.sale.lines[i].promoDiscount, tax: { vatRate: product(l.productId).vatRate, sdRate: product(l.productId).sdRate, inclusive: product(l.productId).priceIncludesVat } })),
    offline: { receiptNo, soldAt: now.toISOString(), cashierId: s.cashier.userId!, rounding: db.settings.rounding ? ((db.settings.roundingStep ?? 1) as 1 | 5) : 0, receiptVersion: version, promotions: done.sale.promotions ?? [] },
  });
  const local = tillDb();
  let row!: OutboxRow;
  try {
    // the number and the sale are saved together: a crash in between can't use a number twice
    await local.transaction("rw", local.outbox, local.counters, async () => {
      const receiptNo = offlineReceiptNo(register.no!, await nextReceipt(t.id, register.id));
      row = { id: s.id, tenantId: t.id, key: crypto.randomUUID(), at: now.toISOString(), body: body(receiptNo), sale: { ...base, invoiceNo: receiptNo, receiptNo }, taken, error: null };
      row.seq = await local.outbox.add(row);
    });
  } catch {
    return fail("offline", "This browser can't keep the sale without a connection (private window, or no space left).");
  }
  setOutbox(t.id, { rows: [...outboxOf(t.id).rows, row] });
  patchShop(t, d => takeOff(d, taken));
  countUses(t, done.sale);
  return row.sale;
}

const sending = new Set<string>();
/** One tab sends at a time, so the sales arrive in the order they were made. */
async function alone(tenantId: string, fn: () => Promise<void>): Promise<void> {
  if (sending.has(tenantId)) return;
  sending.add(tenantId);
  try {
    if (typeof navigator !== "undefined" && navigator.locks) await navigator.locks.request(`devengine_outbox_${tenantId}`, { ifAvailable: true }, lock => (lock ? fn() : undefined));
    else await fn();
  } finally {
    sending.delete(tenantId);
  }
}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
async function send(t: Tenant, row: OutboxRow): Promise<SaleDone> {
  for (let i = 0; ; i++) {
    try {
      return await shopApi<SaleDone>(t, "POST", "/sales", row.body, { "idempotency-key": row.key });
    } catch (e) {
      if (!(e instanceof ApiError && e.code === "idempotency_in_progress") || i >= 4) throw e;
      await pause(1000 * (i + 1));
    }
  }
}
/** Trouble on the way, not with the sale: stop and come back later. */
const later = (e: unknown) => !(e instanceof ApiError) || e.unreachable || e.status === 401 || e.status === 429 || e.status >= 500 || e.code === "idempotency_in_progress";

/** Sends what waits. `retry`: also the sales the server refused before. */
export function syncOutbox(t: Tenant, retry = false): Promise<void> {
  return alone(t.id, async () => {
    const rows = (await readOutbox(t.id)).filter(r => retry || !r.error); // another tab may have sold or sent some
    if (!rows.length) return;
    setOutbox(t.id, { sending: true });
    let sent = 0;
    try {
      for (const row of rows) {
        try {
          const done = await send(t, row);
          await tillDb().outbox.delete(row.seq!);
          setOutbox(t.id, { rows: outboxOf(t.id).rows.filter(r => r.id !== row.id) });
          applyStock(t, done.stock);
          applyCustomer(t, done.customer);
          patchShop(t, d => ({ sales: mergeById(d.sales, [toSale(done.sale)]) }));
          sent++;
        } catch (e) {
          if (later(e)) break;
          const error = (e as ApiError).message;
          await tillDb().outbox.update(row.seq!, { error });
          setOutbox(t.id, { rows: outboxOf(t.id).rows.map(r => (r.id === row.id ? { ...r, error } : r)) });
        }
      }
    } finally {
      setOutbox(t.id, { sending: false });
    }
    if (sent) await Promise.all([refreshAfter(t, ["stock"]), refreshAfter(t, ["sessions", "customers"])]); // a load that ran meanwhile may have counted them twice
  });
}

/** Takes a sale the server refuses out of the outbox. It never reached the books: only for someone who may void sales. */
export async function dropFromOutbox(t: Tenant, id: string): Promise<void> {
  const row = outboxOf(t.id).rows.find(r => r.id === id);
  if (!row?.error) return;
  await tillDb().outbox.delete(row.seq!);
  setOutbox(t.id, { rows: outboxOf(t.id).rows.filter(r => r.id !== id) });
  await Promise.all([refreshAfter(t, ["stock"]), refreshAfter(t, ["customers", "promotions"])]); // apart: the stock comes back even when the rest can't load
}

export const useOutbox = (t: Tenant): Outbox => useSyncExternalStore(onOutboxChange, () => outboxOf(t.id));

const EVERY_MS = 60_000;
/** Keeps the outbox moving while the shop is open. */
export function useOutboxSync(t: Tenant, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const go = (retry = false) => { if (isOnline() && outboxOf(t.id).rows.length) void syncOutbox(t, retry).catch(() => undefined); };
    void readOutbox(t.id).then(() => go(true));
    const id = setInterval(() => go(), EVERY_MS);
    const stop = onOnlineChange(() => go());
    return () => { clearInterval(id); stop(); };
  }, [t, on]);
}
