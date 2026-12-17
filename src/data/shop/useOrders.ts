// Reading online orders and deliveries for a screen. In the demo they are all in the shop db; in connected mode the
// server sends a page at a time, and live messages (./live.ts) say when to look again.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CodPage, CodRowView, DisputeView, PayoutView, PerformanceRow } from "@devengine/contracts/delivery";
import type { OrderPage, OrderView } from "@devengine/contracts/orders";
import { ApiError } from "../../api/client";
import { mockNow } from "../mock/store";
import type { Tenant } from "../types";
import { toAsciiDigits } from "../../i18n/format";
import { errorText } from "./actions";
import { patchShop, shopApi, shopConnected, useShopStatus } from "./connected";
import { codRows, codTotals, courierPerformance } from "./delivery";
import { useLive } from "./live";
import { ordersThisMonth } from "./orders";
import { riskFor } from "./risk";
import { mergeById, toOrder } from "./serverViews";
import { normalizePhone } from "./smartPaste";
import { useShop, useShopTenant } from "./store";
import type { CodState } from "@devengine/core/delivery";
import type { CourierKey, Order, OrderSource, OrderStatus, RiskLevel, RiskSnapshot, ShopDb } from "./types";

const query = (o: Record<string, string | number | undefined>) => new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (v === undefined || v === "" ? [] : [[k, String(v)]]))).toString();
type State<R, S> = { rows: R[]; summary: S | null; next: string | null; loading: boolean; error: string };

/** A list that comes in pages. `path` null: nothing to load. Reading again keeps as many rows as were on screen. */
function usePages<R, S>(path: string | null, read: (page: never) => { rows: R[]; summary: S | null; next: string | null }, changed?: unknown) {
  const t = useShopTenant();
  const { loadedAt } = useShopStatus(t);
  const [state, setState] = useState<State<R, S>>({ rows: [], summary: null, next: null, loading: true, error: "" });
  const turn = useRef(0), shown = useRef(0), tenant = useRef(t), reader = useRef(read);
  tenant.current = t;
  reader.current = read;
  const get = useCallback(async (cursor: string | null) => {
    if (!path) return;
    const mine = ++turn.current;
    setState(s => ({ ...s, loading: true, error: "" }));
    try {
      const got: R[] = [];
      let at = cursor, summary: S | null = null;
      do {
        const p = reader.current(await shopApi(tenant.current, "GET", `${path}${at ? `&cursor=${encodeURIComponent(at)}` : ""}`));
        if (mine !== turn.current) return;
        got.push(...p.rows);
        summary ??= p.summary;
        at = p.next;
      } while (!cursor && at && got.length < Math.min(shown.current, 300));
      setState(s => {
        const rows = cursor ? [...s.rows, ...got] : got;
        shown.current = rows.length;
        return { rows, summary: cursor ? s.summary : summary, next: at, loading: false, error: "" };
      });
    } catch (e) {
      if (mine === turn.current) setState(s => ({ ...s, loading: false, error: errorText(e) }));
    }
  }, [path]);
  const before = useRef(path);
  useEffect(() => {
    if (before.current !== path) { before.current = path; shown.current = 0; } // another filter starts at the top
    const id = setTimeout(() => void get(null), 250); // typing in the search box is one request
    return () => { clearTimeout(id); turn.current++; };
  }, [get, path, changed, loadedAt]);
  const { next } = state;
  return { ...state, more: next ? () => void get(next) : null, reload: () => void get(null) };
}

/** Something else changed an order: several messages at once are one reload. */
function useLiveReload(on: boolean, reload: () => void, match: (id: string) => boolean = () => true) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLive(e => {
    if (!on || (e.type !== "resync" && (!e.type.startsWith("order.") || !match(e.id)))) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(reload, 600);
  });
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
}

// ── the inbox ────────────────────────────────────────────────────────────────────
export type OrdersFilter = { status?: OrderStatus; source?: OrderSource; risk?: RiskLevel; q?: string; limit?: number };
export type OrdersSummary = { counts: Record<string, number>; newToday: number; onRoadCod: number; month: number };
export type OrdersList = { rows: Order[]; summary: OrdersSummary; loading: boolean; error: string; more: (() => void) | null; reload: () => void };
const NONE: OrdersSummary = { counts: {}, newToday: 0, onRoadCod: 0, month: 0 };

function localOrders(db: ShopDb, f: OrdersFilter, now: Date): Order[] {
  const s = toAsciiDigits(f.q ?? "").trim().toLowerCase();
  return db.orders
    .filter(o => (!f.status || o.status === f.status) && (!f.source || o.source === f.source) && (!f.risk || o.risk?.level === f.risk))
    .filter(o => !s || `${o.orderNo} ${o.shipTo.name} ${o.shipTo.phone} ${o.shipTo.district} ${o.shipment?.consignmentId ?? ""}`.toLowerCase().includes(s))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, f.limit && now ? f.limit : undefined);
}
function localSummary(db: ShopDb, now: Date): OrdersSummary {
  const counts: Record<string, number> = {};
  db.orders.forEach(o => { counts[o.status] = (counts[o.status] ?? 0) + 1; });
  return {
    counts, newToday: db.orders.filter(o => now.getTime() - new Date(o.createdAt).getTime() < 86_400_000).length,
    onRoadCod: db.orders.filter(o => o.status === "shipped").reduce((t, o) => t + o.payment.codAmount, 0), month: ordersThisMonth(db, now),
  };
}

/** `null`: nothing to load (somebody who may not see orders). */
export function useOrders(f: OrdersFilter | null): OrdersList {
  const t = useShopTenant();
  const db = useShop(d => d);
  const server = usePages<Order, OrdersSummary>(shopConnected && f ? `/orders?${query({ limit: 50, ...f, q: f.q ? toAsciiDigits(f.q).trim() : undefined })}` : null, (p: OrderPage) => {
    const rows = p.items.map(toOrder);
    patchShop(t, d => ({ orders: mergeById(d.orders, rows) })); // its page opens at once
    return { rows, summary: p.summary as OrdersSummary | null, next: p.nextCursor };
  });
  useLiveReload(shopConnected && !!f, server.reload);
  // a change made here shows before the list is read again; an order that left this tab goes with the next reading
  const rows = useMemo(() => {
    if (!shopConnected) return [];
    const now = new Map(db.orders.map(o => [o.id, o]));
    return server.rows.map(o => { const x = now.get(o.id); return x && x.updatedAt >= o.updatedAt ? x : o; });
  }, [server.rows, db.orders]);
  if (!f) return { rows: [], summary: NONE, loading: false, error: "", more: null, reload: () => undefined };
  if (!shopConnected) return { rows: localOrders(db, f, mockNow()), summary: localSummary(db, mockNow()), loading: false, error: "", more: null, reload: () => undefined };
  return { ...server, rows, summary: server.summary ?? NONE };
}

/** One order, read when its page opens and again whenever somebody or a courier changes it. */
export function useOrder(id: string | undefined): { order?: Order; /** read since the page opened */ fresh: boolean; loading: boolean; error: string } {
  const t = useShopTenant();
  const order = useShop(d => d.orders.find(o => o.id === id));
  const [tried, setTried] = useState<{ id?: string; error: string }>({ error: "" });
  const read = useCallback(() => {
    if (!shopConnected || !id) return;
    void readOrder(t, id).then(() => setTried({ id, error: "" })).catch(e => setTried({ id, error: e instanceof ApiError && (e.status === 404 || e.status === 400) ? "" : errorText(e) }));
  }, [t, id]);
  useEffect(read, [read]);
  useLiveReload(shopConnected && !!id, read, x => x === id);
  return { order, fresh: !shopConnected || tried.id === id, loading: shopConnected && !!id && !order && tried.id !== id, error: tried.id === id ? tried.error : "" };
}
export async function readOrder(t: Tenant, id: string): Promise<Order> {
  const o = toOrder(await shopApi<OrderView>(t, "GET", `/orders/${encodeURIComponent(id)}`));
  patchShop(t, d => ({ orders: mergeById(d.orders, [o]) }));
  return o;
}

/** Live risk for a phone as it is typed. On the server it counts every shop that shares; without the plan feature there is none. */
export function useRisk(phone: string, opts: { except?: string; on?: boolean } = {}): RiskSnapshot | null {
  const t = useShopTenant();
  const db = useShop(d => d);
  const p = normalizePhone(phone), { except, on = true } = opts;
  const blocked = db.blocklist.some(b => b.phone === p);
  const key = shopConnected && on && p ? `${p}|${except ?? ""}` : null;
  const [got, setGot] = useState<{ key: string; risk: RiskSnapshot } | null>(null);
  const [rev, setRev] = useState(0); // a delivery or a return changes it
  useLive(e => { if (e.type === "resync" || e.type.startsWith("order.")) setRev(n => n + 1); });
  useEffect(() => {
    if (!key) return;
    let live = true;
    const [num, ex] = key.split("|");
    const id = setTimeout(() => void shopApi<RiskSnapshot>(t, "GET", `/orders/risk?${query({ phone: num, except: ex })}`).then(risk => { if (live) setGot({ key, risk }); }).catch(() => undefined), 300);
    return () => { live = false; clearTimeout(id); };
  }, [t, key, blocked, rev]);
  if (!shopConnected) return p ? riskFor(db, p, mockNow(), { excludeOrderId: except }) : null;
  return key && got?.key === key ? got.risk : null;
}

// ── delivery ─────────────────────────────────────────────────────────────────────
export type CodFilter = { state?: CodState; courier?: CourierKey; limit?: number };
export type CodTotals = NonNullable<CodPage["totals"]>;
const NO_COD: CodTotals = { inTransit: 0, awaiting: 0, awaitingCount: 0, overdue: 0, paid: 0, returnedCount: 0 };
export function useCod(f: CodFilter | null): { rows: CodRowView[]; totals: CodTotals; loading: boolean; error: string; more: (() => void) | null } {
  const db = useShop(d => d);
  const changed = useShop(d => d.payouts);
  const server = usePages<CodRowView, CodTotals>(shopConnected && f ? `/delivery/cod?${query({ limit: 100, ...f })}` : null, (p: CodPage) => ({ rows: p.items, summary: p.totals, next: p.nextCursor }), changed);
  useLiveReload(shopConnected && !!f, server.reload);
  if (!f) return { rows: [], totals: NO_COD, loading: false, error: "", more: null };
  if (shopConnected) return { ...server, totals: server.summary ?? NO_COD };
  const all = codRows(db, mockNow());
  const rows = all.filter(r => (!f.state || r.state === f.state) && (!f.courier || r.order.shipment!.courier === f.courier)).sort((a, b) => b.ageDays - a.ageDays);
  return {
    rows: rows.map(r => ({ orderId: r.order.id, orderNo: r.order.orderNo, name: r.order.shipTo.name, courier: r.order.shipment!.courier, consignmentId: r.order.shipment!.consignmentId, state: r.state, expected: r.expected, paid: r.paid, codAmount: r.order.shipment!.codAmount, ageDays: r.ageDays, payoutId: r.payoutId, bookedAt: r.order.shipment!.bookedAt })),
    totals: { ...codTotals(all), returnedCount: all.filter(r => r.state === "returned").length }, loading: false, error: "", more: null,
  };
}

/** Short lists that are read whole when their page opens. */
function useList(name: string | null, read: (t: Tenant) => Promise<void>): { ready: boolean; error: string; reload: () => void } {
  const t = useShopTenant();
  const { loadedAt } = useShopStatus(t);
  const [state, setState] = useState<{ name: string | null; error: string }>({ name: null, error: "" });
  const reader = useRef(read);
  reader.current = read;
  const run = useCallback(() => {
    if (name) void reader.current(t).then(() => setState({ name, error: "" })).catch(e => setState({ name, error: errorText(e) }));
  }, [t, name]);
  useEffect(run, [run, loadedAt]);
  return { ready: !name || (state.name === name && !state.error), error: state.name === name ? state.error : "", reload: run };
}
export const usePayouts = (on = true) => useList(shopConnected && on ? "payouts" : null, async t => { const payouts = await shopApi<PayoutView[]>(t, "GET", "/delivery/payouts"); patchShop(t, () => ({ payouts })); });
export const useDisputes = (on = true) => useList(shopConnected && on ? "disputes" : null, async t => { const disputes = await shopApi<DisputeView[]>(t, "GET", "/delivery/disputes"); patchShop(t, () => ({ disputes })); });
export function useCourierScores(days: number): { rows: PerformanceRow[]; ready: boolean } {
  const db = useShop(d => d);
  const [rows, setRows] = useState<PerformanceRow[]>([]);
  const l = useList(shopConnected ? `scores:${days}` : null, async t => setRows(await shopApi<PerformanceRow[]>(t, "GET", `/delivery/performance?days=${days}`)));
  const now = mockNow();
  return shopConnected ? { rows, ready: l.ready } : { rows: courierPerformance(db, new Date(now.getTime() - days * 86_400_000), now), ready: true };
}
