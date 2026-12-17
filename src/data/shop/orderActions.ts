// Every write of the orders and delivery screens, in one place (like ./tillActions.ts): the prototype's transactions in
// this browser, or the API. Answers of the API bring the order, the stock it touched and its invoice.
import { useMemo } from "react";
import type { CourierConnectInput, CourierView, DisputeView, HookView, PayoutView, StatementPreview, StoreList, ZoneView, BlockView, AreaList } from "@devengine/contracts/delivery";
import type { BookInput, OrderDone, ParsedOrder } from "@devengine/contracts/orders";
import type { PasteResult } from "@devengine/core/smartPaste";
import type { Tenant } from "../types";
import { actorName, errorText, runShop } from "./actions";
import { applyCustomer, applyStock, patchShop, refreshAfter, reloadContext, shopApi, shopConnected } from "./connected";
import type { Ctx } from "./base";
import { knowCouriers } from "./couriers";
import { blockPhoneTx, connectCourierTx, deleteZoneTx, disconnectCourierTx, importPayoutTx, matchPayout, openDisputeTx, parsePayoutCsv, saveOrderSettingsTx, saveZoneTx, setDefaultCourierTx, setDisputeTx, unblockPhoneTx } from "./delivery";
import { postOnce } from "./once";
import { addCommentTx, bookShipmentTx, cancelOrderTx, confirmOrderTx, courierEventTx, createOrderTx, editOrderTx, holdOrderTx, packOrderTx, receiveRtoTx, releaseHoldTx, type ItemInput } from "./orders";
import { mergeById, toAccounts, toOrder, toSale } from "./serverViews";
import { parseOrderMessage } from "./smartPaste";
import { shopStore, useShopTenant } from "./store";
import { saveSection } from "./tillActions";
import type { AdvanceMethod, CourierKey, CourierPayout, DeliveryZone, Dispute, DisputeStatus, Order, OrderSettings, OrderSource, ShipTo, ShipmentStatus, ShopDb } from "./types";

export type OrderForm = {
  shipTo: ShipTo; items: ItemInput[]; discount: number; /** null = from the zone */ deliveryCharge: number | null; weightKg: number; advance: number; method: AdvanceMethod | null; trxId?: string; notes?: string;
  /** what the form shows */ total: number;
};
export type NewOrder = OrderForm & { /** made once per form: saving twice is one order */ id: string; source: OrderSource; customerId?: string | null; branchId: string; confirm: boolean };
export type Booking = { courier: CourierKey; weightKg: number; trackingCode?: string; area?: BookInput["area"]; /** demo only */ areaRef?: string; again?: boolean; weightPhoto?: string };
export type PayoutForm = { courier: CourierKey; ref: string; amount: number; text: string; branchId: string };

export interface OrderActions {
  parse(text: string): Promise<PasteResult>;
  create(o: NewOrder, limit: { max: number; unlimited: boolean; overage: boolean }): Promise<Order>;
  edit(o: Order, f: OrderForm): Promise<Order>;
  confirm(id: string): Promise<Order>;
  pack(id: string, serials?: Record<number, string[]>): Promise<Order>;
  hold(id: string, note: string): Promise<Order>;
  release(id: string): Promise<Order>;
  cancel(id: string, reason: string): Promise<Order>;
  comment(id: string, text: string): Promise<Order>;
  /** a late or double online payment was sent back; only orders on the server get that tag */
  refunded(id: string, text: string): Promise<Order>;
  /** Money sent to the shop's own number: it arrived, or it didn't. Only on the server. */
  walletPaid(paymentId: string): Promise<Order>;
  walletRefused(paymentId: string, reason: string): Promise<Order>;
  /** A booking that failed isn't an error on the server: the order says what happened (`booking`). */
  book(id: string, b: Booking): Promise<Order>;
  setStatus(id: string, status: ShipmentStatus, note?: string, anyway?: boolean): Promise<Order>;
  refresh(id: string): Promise<Order>;
  receiveReturn(id: string, lines: { good: number; damaged: number; damagedSerialIds?: string[] }[]): Promise<Order>;

  block(phone: string, reason: string): Promise<void>;
  unblock(phone: string): Promise<void>;
  saveSettings(s: OrderSettings): Promise<void>;
  saveZone(z: Omit<DeliveryZone, "id"> & { id?: string }): Promise<void>;
  removeZone(id: string): Promise<void>;

  connect(courier: CourierKey, i: CourierConnectInput): Promise<void>;
  stores(courier: CourierKey, i: CourierConnectInput): Promise<StoreList["items"]>;
  disconnect(courier: CourierKey): Promise<void>;
  makeDefault(courier: CourierKey): Promise<void>;
  webhook(courier: CourierKey): Promise<HookView>;
  areas(courier: CourierKey, q: Record<string, string>): Promise<AreaList>;

  previewPayout(courier: CourierKey, text: string): Promise<StatementPreview>;
  importPayout(p: PayoutForm): Promise<CourierPayout>;
  openDispute(d: { orderId: string; kind: Dispute["kind"]; claimed: number; charged: number; note: string; branchId: string }): Promise<Dispute>;
  setDispute(id: string, status: Exclude<DisputeStatus, "open">, credit?: number): Promise<void>;
}

// ── in this browser (the prototype) ──────────────────────────────────────────────
function localActions(t: Tenant): OrderActions {
  const run = <T extends ShopDb | { db: ShopDb }>(fn: (d: ShopDb, ctx: Ctx) => T) => runShop(t, actorName(t), fn);
  const on = (id: string) => shopStore.get(t).orders.find(o => o.id === id)!;
  const act = async (id: string, fn: (d: ShopDb, ctx: Ctx) => ShopDb | { db: ShopDb }) => { run(fn); return on(id); };
  const server = async (): Promise<never> => { throw new Error("This needs the server."); };
  return {
    async parse(text) { return parseOrderMessage(text, shopStore.get(t).products); },
    async create({ id, total: _, trxId, ...o }, limit) { return run((d, c) => createOrderTx(d, { ...o, trxId: trxId ?? "", idempotencyKey: id }, c, limit)).order; },
    async edit(o, { total: _, ...f }) { return act(o.id, (d, c) => editOrderTx(d, o.id, f, c)); },
    async confirm(id) { return act(id, (d, c) => confirmOrderTx(d, id, c)); },
    async pack(id, serials = {}) { return act(id, (d, c) => packOrderTx(d, id, serials, c)); },
    async hold(id, note) { return act(id, (d, c) => holdOrderTx(d, id, note, c)); },
    async release(id) { return act(id, (d, c) => releaseHoldTx(d, id, c)); },
    async cancel(id, reason) { return act(id, (d, c) => cancelOrderTx(d, id, reason, c)); },
    async comment(id, text) { return act(id, (d, c) => addCommentTx(d, id, text, c)); },
    refunded: server,
    walletPaid: server, walletRefused: server,
    async book(id, b) { return act(id, (d, c) => bookShipmentTx(d, id, { courier: b.courier, weightKg: b.weightKg, areaRef: b.areaRef, trackingCode: b.trackingCode }, c)); },
    async setStatus(id, status, note) { return act(id, (d, c) => courierEventTx(d, id, status, c, note)); },
    async refresh(id) { return on(id); },
    async receiveReturn(id, lines) { return act(id, (d, c) => receiveRtoTx(d, id, lines, c)); },
    async block(phone, reason) { run((d, c) => blockPhoneTx(d, phone, reason, c)); },
    async unblock(phone) { run((d, c) => unblockPhoneTx(d, phone, c)); },
    async saveSettings(s) { run((d, c) => saveOrderSettingsTx(d, s, c)); },
    async saveZone(z) { run((d, c) => saveZoneTx(d, z, c)); },
    async removeZone(id) { run((d, c) => deleteZoneTx(d, id, c)); },
    async connect(courier, i) { run((d, c) => connectCourierTx(d, { courier, apiKey: i.fields.key ?? "", pickupStore: i.storeName ?? "" }, c)); },
    stores: server, webhook: server, areas: server,
    async disconnect(courier) { run((d, c) => disconnectCourierTx(d, courier, c)); },
    async makeDefault(courier) { run((d, c) => setDefaultCourierTx(d, courier, c)); },
    async previewPayout(courier, text) {
      const { lines, errors } = parsePayoutCsv(text), matched = matchPayout(shopStore.get(t), courier, lines);
      const fees = matched.reduce((n, l) => n + l.deliveryFee + l.codFee + l.returnFee, 0);
      return { lines: matched as StatementPreview["lines"], errors, fees, due: matched.reduce((n, l) => n + l.collected, 0) - fees };
    },
    async importPayout({ text, ...p }) { return run((d, c) => importPayoutTx(d, { ...p, lines: parsePayoutCsv(text).lines }, c)).payout; },
    async openDispute(i) { return run((d, c) => openDisputeTx(d, i, c)).dispute; },
    async setDispute(id, status, credit) { run((d, c) => setDisputeTx(d, id, status, c, credit)); },
  };
}

// ── on the server ────────────────────────────────────────────────────────────────
/** A courier may need 20 seconds to answer. */
const BOOK_TIMEOUT_MS = 60_000;

function serverActions(t: Tenant): OrderActions {
  const show = (d: OrderDone): Order => {
    const order = toOrder(d.order), before = shopStore.get(t).orders.find(o => o.id === order.id);
    patchShop(t, db => ({ orders: mergeById(db.orders, [order]), ...(d.sale ? { sales: mergeById(db.sales, [toSale({ ...d.sale, customerName: order.shipTo.name })]) } : {}) }));
    if (d.stock.levels.length || d.stock.batches.length) applyStock(t, d.stock);
    applyCustomer(t, d.customer ?? null);
    // numbers that were packed, sent or came back: the list is read again
    if ([order, before].some(o => o?.items.some(l => l.serialIds?.length))) void refreshAfter(t, ["stock"]);
    return order;
  };
  const post = async (id: string, what: string, body: unknown = {}, ms?: number) => show(await postOnce<OrderDone>(t, `/orders/${id}/${what}`, body, ms));
  const shipTo = ({ division: _, ...s }: ShipTo) => s; // the server works the division out
  const body = (f: OrderForm) => ({ shipTo: shipTo(f.shipTo), items: f.items, discount: f.discount, deliveryCharge: f.deliveryCharge, weightKg: f.weightKg, advance: f.advance, method: f.advance ? f.method : null, trxId: f.trxId || undefined, notes: f.notes || undefined, total: f.total });
  const couriers = (list: CourierView[]) => { knowCouriers(list); patchShop(t, () => ({ couriers: list, courierAccounts: toAccounts(list) })); };
  const enc = encodeURIComponent;
  return {
    parse: text => shopApi<ParsedOrder>(t, "POST", "/orders/parse", { text }),
    async create({ id, source, customerId, branchId, confirm, ...f }) {
      const o = show(await postOnce<OrderDone>(t, "/orders", { ...body(f), id, source, customerId: customerId ?? null, branchId, confirm }));
      reloadContext(); // this month's count
      return o;
    },
    async edit(o, f) { return show(await shopApi<OrderDone>(t, "PUT", `/orders/${o.id}`, { ...body(f), seen: o.updatedAt })); },
    confirm: id => post(id, "confirm"),
    pack: (id, serials = {}) => post(id, "pack", { serials }),
    hold: (id, note) => post(id, "hold", { note }),
    release: id => post(id, "release"),
    cancel: (id, reason) => post(id, "cancel", { reason }),
    comment: (id, text) => post(id, "comments", { text }),
    refunded: (id, text) => post(id, "refunded", { text }),
    walletPaid: async id => show(await postOnce<OrderDone>(t, `/wallet-payments/${id}/confirm`, {})),
    walletRefused: async (id, reason) => show(await postOnce<OrderDone>(t, `/wallet-payments/${id}/refuse`, { reason: reason || undefined })),
    book: (id, { areaRef: _, ...b }) => post(id, "shipments", { ...b, trackingCode: b.trackingCode?.trim() || undefined }, BOOK_TIMEOUT_MS),
    setStatus: (id, status, note, anyway) => post(id, "shipment/status", { status, note, anyway }, BOOK_TIMEOUT_MS),
    refresh: id => post(id, "shipment/refresh", {}, BOOK_TIMEOUT_MS),
    receiveReturn: (id, lines) => post(id, "return", { lines }),
    async block(phone, reason) { const blocklist = await shopApi<BlockView[]>(t, "POST", "/delivery/blocklist", { phone, reason }); patchShop(t, () => ({ blocklist })); },
    async unblock(phone) { const blocklist = await shopApi<BlockView[]>(t, "DELETE", `/delivery/blocklist/${enc(phone)}`); patchShop(t, () => ({ blocklist })); },
    async saveSettings({ defaultCourier: _, ...s }) { await saveSection(t, "orders", { orders: s }, shopStore.get(t).settings.versions?.orders ?? 0); },
    async saveZone({ id, ...z }) {
      const b = { ...z, freeAbove: z.freeAbove || null, upazilas: z.upazilas ?? [] };
      const zones = id ? await shopApi<ZoneView[]>(t, "PUT", `/delivery/zones/${id}`, b) : await shopApi<ZoneView[]>(t, "POST", "/delivery/zones", b);
      patchShop(t, () => ({ zones }));
    },
    async removeZone(id) { const zones = await shopApi<ZoneView[]>(t, "DELETE", `/delivery/zones/${id}`); patchShop(t, () => ({ zones })); },
    async connect(courier, i) { couriers(await shopApi<CourierView[]>(t, "PUT", `/couriers/${enc(courier)}`, i, undefined, BOOK_TIMEOUT_MS)); },
    async stores(courier, i) { return (await shopApi<StoreList>(t, "POST", `/couriers/${enc(courier)}/stores`, i, undefined, BOOK_TIMEOUT_MS)).items; },
    async disconnect(courier) { couriers(await shopApi<CourierView[]>(t, "DELETE", `/couriers/${enc(courier)}`)); },
    async makeDefault(courier) { couriers(await shopApi<CourierView[]>(t, "POST", `/couriers/${enc(courier)}/default`, {})); },
    webhook: courier => shopApi<HookView>(t, "GET", `/couriers/${enc(courier)}/webhook`),
    areas: (courier, q) => shopApi<AreaList>(t, "GET", `/couriers/${enc(courier)}/areas?${new URLSearchParams(q)}`, undefined, undefined, BOOK_TIMEOUT_MS),
    previewPayout: (courier, text) => shopApi<StatementPreview>(t, "POST", "/delivery/payouts/preview", { courier, text }),
    async importPayout(p) { const v = await postOnce<PayoutView>(t, "/delivery/payouts", p); patchShop(t, d => ({ payouts: mergeById(d.payouts, [v]) })); return v; },
    async openDispute({ branchId: _, ...i }) { const v = await postOnce<DisputeView>(t, "/delivery/disputes", i); patchShop(t, d => ({ disputes: mergeById(d.disputes, [v]) })); return v; },
    async setDispute(id, status, credit) { const v = await shopApi<DisputeView>(t, "PATCH", `/delivery/disputes/${id}`, { status, credit }); patchShop(t, d => ({ disputes: mergeById(d.disputes, [v]) })); },
  };
}

export function useOrderActions(): OrderActions {
  const t = useShopTenant();
  return useMemo(() => (shopConnected ? serverActions(t) : localActions(t)), [t]);
}

export type EachResult = { id: string; orderNo: string; ok: boolean; error?: string; order?: Order };
/** Many orders, each on its own: one that fails doesn't stop the rest. A few at a time, so 50 bookings don't take minutes. */
export async function forEachOrder(orders: Order[], f: (o: Order) => Promise<Order>, onDone?: (r: EachResult) => void): Promise<EachResult[]> {
  const out: EachResult[] = new Array(orders.length);
  let next = 0;
  const worker = async () => {
    while (next < orders.length) {
      const i = next++, o = orders[i];
      try {
        const order = await f(o), bad = order.status === "packed" ? order.booking : null;
        out[i] = { id: o.id, orderNo: o.orderNo, ok: !bad, error: bad?.message, order };
      } catch (e) { out[i] = { id: o.id, orderNo: o.orderNo, ok: false, error: errorText(e) }; }
      onDone?.(out[i]);
    }
  };
  await Promise.all(Array.from({ length: shopConnected ? 4 : 1 }, worker));
  return out;
}
