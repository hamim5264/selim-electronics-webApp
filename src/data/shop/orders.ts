// Online orders (docs/phase-E §5): every non-counter order, from creation to delivery or return.
// Status machine: new → confirmed (reserves stock) → packed (serials picked) → shipped (stock leaves, courier booked)
// → delivered (online invoice, COD receivable) | returned (RTO, then received back after inspection). Cancel before
// shipping releases the reservation; on_hold parks any pre-shipped order. Every write is a pure transaction.
import { audit, fail, nextNo, sum, uid, branchCode, type Ctx } from "./base";
import { ADAPTERS, chargeFor, codFee, nextEvents, zoneFor } from "./couriers";
import { move, priceCart, type PromoCtx } from "./core";
import { riskFor } from "./risk";
import { normalizePhone } from "./smartPaste";
import { allocateFefo, avgCost, holdsStock, round3, sellable } from "./stock";
import type {
  AdvanceMethod, CartLine, CourierKey, Customer, Order, OrderLine, OrderSource, OrderStatus, Sale, SaleLine, SalePayment, ShipTo, Shipment, ShipmentStatus, ShopDb,
} from "./types";

const iso = (d: Date) => d.toISOString();
const draft = (db: ShopDb): ShopDb => ({ ...db, levels: { ...db.levels }, movements: [...db.movements], serials: [...db.serials], batches: [...db.batches], seq: { ...db.seq }, orders: [...db.orders] });
const getOrder = (d: ShopDb, id: string) => d.orders.find(o => o.id === id) ?? fail("not_found", "Order not found");
const put = (d: ShopDb, o: Order) => { d.orders = d.orders.map(x => (x.id === o.id ? o : x)); return o; };
function setStatus(o: Order, to: OrderStatus, ctx: Ctx, note?: string): Order {
  return { ...o, status: to, updatedAt: iso(ctx.now), events: [...o.events, { from: o.status, to, at: iso(ctx.now), by: ctx.by, note }] };
}
export const PRE_SHIP: OrderStatus[] = ["pending_payment", "new", "confirmed", "packed", "on_hold"];
export const dhakaMonthKey = (d: Date | string) => new Date(new Date(d).getTime() + 6 * 3600000).toISOString().slice(0, 7);
export const ordersThisMonth = (db: Pick<ShopDb, "orders">, now: Date) => db.orders.filter(o => dhakaMonthKey(o.createdAt) === dhakaMonthKey(now)).length;
export const fulfilmentBranch = (db: ShopDb) => (db.settings.orders.branchId && db.branchIds.includes(db.settings.orders.branchId) ? db.settings.orders.branchId : db.branchIds[0]);

// ── pricing ──────────────────────────────────────────────────────────────────────
export type ItemInput = { productId: string; qty: number; unitPrice: number };
/** Price order items exactly as the POS would (VAT, rounding), with the order discount as a fixed cart discount. */
export function priceOrder(db: ShopDb, items: ItemInput[], discount: number, promo?: PromoCtx) {
  const cart: CartLine[] = items.map((l, i) => ({ key: `o${i}`, productId: l.productId, qty: l.qty, unitPrice: l.unitPrice, discount: { kind: "fixed", value: 0 } }));
  const priced = priceCart(db, cart, discount > 0 ? { kind: "fixed", value: discount } : undefined, promo);
  const lines: OrderLine[] = items.map((l, i) => {
    const p = db.products.find(x => x.id === l.productId) ?? fail("not_found", "Product not found");
    const parent = p.parentId ? db.products.find(x => x.id === p.parentId) : undefined;
    return { productId: p.id, nameSnapshot: parent && p.attributes ? `${parent.nameEn} (${Object.values(p.attributes).join(" / ")})` : p.nameEn, qty: l.qty, unitPrice: l.unitPrice, total: priced.lines[i].total };
  });
  return { lines, subtotal: priced.subtotal, discount: priced.discountTotal, goods: priced.total, priced };
}

function paymentFor(total: number, advance: number, method?: AdvanceMethod | null, trxId?: string) {
  const adv = Math.max(0, Math.round(advance));
  if (adv > total) fail("invalid", "The advance is more than the order total");
  if (adv > 0 && !method) fail("payment", "How was the advance paid?");
  if (adv > 0 && method !== "cash" && !trxId?.trim()) fail("trx", "Enter the TrxID of the advance");
  return { mode: adv === 0 ? "cod" as const : adv === total ? "prepaid" as const : "advance_cod" as const, advance: adv, codAmount: total - adv, method: adv ? method ?? null : null, trxId: adv ? trxId?.trim() : undefined };
}

/** Every line can be taken from the branch, counting what other orders already hold. */
function checkAvailable(d: ShopDb, o: Pick<Order, "id" | "items" | "branchId">, now: Date) {
  if (d.settings.allowNegativeStock) return;
  const need = new Map<string, number>();
  o.items.forEach(l => need.set(l.productId, round3((need.get(l.productId) ?? 0) + l.qty)));
  need.forEach((q, id) => {
    const p = d.products.find(x => x.id === id) ?? fail("not_found", "Product not found");
    const free = sellable(d, p, o.branchId, now, o.id);
    if (free < q) fail("stock", `Only ${free === Infinity ? q : Math.max(0, free)} ${p.nameEn} free at this branch`);
  });
}

// ── create, edit ─────────────────────────────────────────────────────────────────
export type OrderInput = {
  idempotencyKey: string; source: OrderSource; customerId?: string | null; shipTo: ShipTo; items: ItemInput[];
  discount?: number; /** null/undefined = from the delivery zone */ deliveryCharge?: number | null; weightKg?: number;
  advance?: number; method?: AdvanceMethod | null; trxId?: string; notes?: string; tags?: string[];
  /** save as Confirmed (reserves stock) instead of New */ confirm?: boolean; branchId?: string;
  /** storefront: promotions and coupons for the online channel */ promo?: PromoCtx;
  /** storefront: the customer pays this online before the order goes to the inbox (status pending_payment) */ awaitingPayment?: { amount: number; method: AdvanceMethod };
  trackToken?: string; /** override the auto-hold for high risk (storefront: OTP verified) */ verified?: boolean;
};
export type OrderLimit = { max: number; unlimited: boolean; overage: boolean };

function findOrAddCustomer(d: ShopDb, to: ShipTo, ctx: Ctx, customerId?: string | null): string {
  if (customerId) { if (!d.customers.some(c => c.id === customerId)) fail("customer", "Customer not found"); return customerId; }
  const local = normalizePhone(to.phone)!;
  const ex = d.customers.find(c => normalizePhone(c.phone) === local);
  if (ex) return ex.id;
  const c: Customer = {
    id: uid("cus"), nameEn: to.name.trim() || local, phone: `+88${local}`, due: 0, loyaltyPoints: 0, optInSms: true, createdAt: iso(ctx.now),
    addresses: [{ id: uid("ad"), label: "Delivery", line: to.line, area: to.upazila, district: to.district }],
  };
  d.customers = [c, ...d.customers];
  return c.id;
}

export function createOrderTx(db: ShopDb, input: OrderInput, ctx: Ctx, limit?: OrderLimit): { db: ShopDb; order: Order } {
  const existing = db.orders.find(o => o.idempotencyKey === input.idempotencyKey);
  if (existing) return { db, order: existing }; // a retried save returns the same order
  if (limit && !limit.unlimited && ordersThisMonth(db, ctx.now) >= limit.max && !limit.overage) fail("limit_reached", `This month's ${limit.max} online orders are used: upgrade to take more`);
  const items = input.items.filter(l => l.qty > 0);
  if (!items.length) fail("empty", "Add at least one item");
  const phone = normalizePhone(input.shipTo.phone) ?? fail("invalid", "Enter a valid mobile number (01XXXXXXXXX)");
  if (!input.shipTo.name.trim()) fail("invalid", "Enter the customer's name");
  if (!input.shipTo.district) fail("invalid", "Pick the district");
  if (input.shipTo.line.trim().length < 3) fail("invalid", "Enter the address");
  const d = draft(db);
  d.customers = [...d.customers];
  const shipTo: ShipTo = { ...input.shipTo, phone, name: input.shipTo.name.trim(), line: input.shipTo.line.trim() };
  const customerId = findOrAddCustomer(d, shipTo, ctx, input.customerId);
  const branchId = input.branchId && d.branchIds.includes(input.branchId) ? input.branchId : fulfilmentBranch(d);
  const weightKg = Math.max(0.1, input.weightKg ?? 1);
  const pr = priceOrder(d, items, Math.max(0, input.discount ?? 0), input.promo);
  const deliveryCharge = Math.max(0, Math.round(input.deliveryCharge ?? chargeFor(d, shipTo, weightKg, pr.subtotal).charge));
  const total = pr.goods + deliveryCharge;
  const payment = paymentFor(total, input.advance ?? 0, input.method, input.trxId);
  const awaiting = input.awaitingPayment && input.awaitingPayment.amount > 0 ? input.awaitingPayment : null;
  if (awaiting && (awaiting.amount > total || awaiting.method === "cash")) fail("payment", "Invalid online payment");
  const risk = riskFor(d, phone, ctx.now);
  const s = d.settings.orders;
  const tags = [...(input.tags ?? [])];
  if (s.advanceAbove != null && payment.codAmount > s.advanceAbove && payment.advance === 0) tags.push("needs_advance");
  let order: Order = {
    id: uid("ord"), orderNo: nextNo(d, branchId, "order", ctx.now, `ORD${branchCode(d, branchId, d.branchIds).slice(2)}`, 5), source: input.source, customerId, shipTo,
    items: pr.lines, subtotal: pr.subtotal, discount: pr.discount, deliveryCharge, total, weightKg, payment, status: "new", risk, branchId,
    notes: input.notes?.trim() || undefined, comments: [], tags, events: [{ from: null, to: "new", at: iso(ctx.now), by: ctx.by }],
    idempotencyKey: input.idempotencyKey, createdAt: iso(ctx.now), updatedAt: iso(ctx.now), trackToken: input.trackToken,
  };
  d.orders = [order, ...d.orders];
  if (pr.priced.promos.length) {
    d.promoRedemptions = [...d.promoRedemptions, ...pr.priced.promos.filter(x => !x.id.startsWith("group:")).map(x => ({ promotionId: x.id, saleId: order.id, customerId, amount: x.amount, at: iso(ctx.now) }))];
  }
  if (awaiting) {
    checkAvailable(d, order, ctx.now);
    order = put(d, { ...order, status: "pending_payment", events: [{ from: null, to: "pending_payment", at: iso(ctx.now), by: ctx.by, note: `Waiting for ${awaiting.method} payment` }], pendingPayment: { amount: Math.round(awaiting.amount), method: awaiting.method, expiresAt: new Date(ctx.now.getTime() + PAYMENT_MINUTES * 60000).toISOString(), attempts: 0 } });
  } else if (s.autoHoldHigh && risk.level === "high" && !input.verified) {
    order = put(d, { ...setStatus(order, "on_hold", ctx, "Held automatically: high COD risk"), holdFrom: "new" });
  } else if (input.confirm) {
    checkAvailable(d, order, ctx.now);
    order = put(d, setStatus(order, "confirmed", ctx));
  }
  audit(d, ctx, "order.create", order.orderNo, { detail: `${input.source} · ${shipTo.name} · ৳${(total / 100).toFixed(2)} · ${risk.level}`, customerId });
  return { db: d, order };
}

export type OrderEdit = { items?: ItemInput[]; shipTo?: ShipTo; discount?: number; deliveryCharge?: number | null; weightKg?: number; advance?: number; method?: AdvanceMethod | null; trxId?: string; notes?: string };
/** Items, address and money can change until the order is packed. */
export function editOrderTx(db: ShopDb, id: string, e: OrderEdit, ctx: Ctx): ShopDb {
  const d = draft(db);
  const o = getOrder(d, id);
  const from = o.status === "on_hold" ? o.holdFrom ?? "new" : o.status;
  if (from !== "new" && from !== "confirmed") fail("state", "Items can't change once the order is packed");
  const shipTo = e.shipTo ? { ...e.shipTo, phone: normalizePhone(e.shipTo.phone) ?? fail("invalid", "Enter a valid mobile number") } : o.shipTo;
  const items = e.items ?? o.items.map(l => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice }));
  if (!items.filter(l => l.qty > 0).length) fail("empty", "An order needs at least one item");
  const weightKg = e.weightKg ?? o.weightKg;
  const discount = e.discount ?? o.discount;
  const pr = priceOrder(d, items.filter(l => l.qty > 0), discount);
  const deliveryCharge = e.deliveryCharge === null ? chargeFor(d, shipTo, weightKg, pr.subtotal).charge : Math.round(e.deliveryCharge ?? o.deliveryCharge);
  const total = pr.goods + deliveryCharge;
  const payment = paymentFor(total, e.advance ?? o.payment.advance, e.method !== undefined ? e.method : o.payment.method, e.trxId ?? o.payment.trxId);
  const next: Order = { ...o, shipTo, items: pr.lines, subtotal: pr.subtotal, discount: pr.discount, deliveryCharge, total, weightKg, payment, notes: e.notes ?? o.notes, updatedAt: iso(ctx.now) };
  if (holdsStock(next)) checkAvailable(d, next, ctx.now);
  put(d, next);
  audit(d, ctx, "order.edit", o.orderNo, { customerId: o.customerId });
  return d;
}

// ── storefront payments ──────────────────────────────────────────────────────────
export const PAYMENT_MINUTES = 30;
/** The gateway answered (the IPN in phase H). Success records the advance and sends the order to the inbox as New. */
export function paymentResultTx(db: ShopDb, id: string, r: { ok: boolean; trxId?: string; reason?: string }, ctx: Ctx): ShopDb {
  const d = draft(db);
  const o = getOrder(d, id);
  const pp = (o.status === "pending_payment" ? o.pendingPayment : null) ?? fail("state", "This order isn't waiting for a payment");
  if (new Date(pp.expiresAt) <= ctx.now) fail("state", "The payment window has closed: place the order again");
  if (!r.ok) {
    put(d, { ...o, pendingPayment: { ...pp, attempts: pp.attempts + 1 }, updatedAt: iso(ctx.now), events: [...o.events, { from: o.status, to: o.status, at: iso(ctx.now), by: ctx.by, note: `Payment ${r.reason ?? "failed"}` }] });
    return d;
  }
  const payment = paymentFor(o.total, pp.amount, pp.method, r.trxId ?? `GW${Date.now().toString(36).toUpperCase()}`);
  let next: Order = { ...setStatus({ ...o, payment }, "new", ctx, `Paid ${pp.method} ৳${(pp.amount / 100).toFixed(2)}`), pendingPayment: null };
  if (d.settings.orders.autoHoldHigh && o.risk?.level === "high" && payment.mode !== "prepaid") next = { ...setStatus(next, "on_hold", ctx, "Held automatically: high COD risk"), holdFrom: "new" };
  put(d, next);
  audit(d, ctx, "order.paid", o.orderNo, { detail: `${pp.method} ${payment.trxId}`, customerId: o.customerId });
  return d;
}
/** Job: unpaid storefront orders expire after 30 minutes and release their reservation. */
export function expirePendingTx(db: ShopDb, ctx: Ctx): { db: ShopDb; expired: number } {
  const stale = db.orders.filter(o => o.status === "pending_payment" && o.pendingPayment && new Date(o.pendingPayment.expiresAt) <= ctx.now);
  let d = db;
  for (const o of stale) d = cancelOrderTx(d, o.id, "Online payment not completed in time", ctx);
  return { db: d, expired: stale.length };
}

// ── workflow ─────────────────────────────────────────────────────────────────────
export function confirmOrderTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const d = draft(db);
  const o = getOrder(d, id);
  if (o.status !== "new") fail("state", o.status === "on_hold" ? "Release the hold first" : "Only a new order can be confirmed");
  checkAvailable(d, o, ctx.now);
  put(d, setStatus(o, "confirmed", ctx));
  audit(d, ctx, "order.confirm", o.orderNo, { customerId: o.customerId });
  return d;
}

/** Pack: serial items need their serials picked (in stock at the branch and not picked for another order). */
export function packOrderTx(db: ShopDb, id: string, serials: Record<number, string[]>, ctx: Ctx): ShopDb {
  const d = draft(db);
  const o = getOrder(d, id);
  if (o.status !== "confirmed") fail("state", "Confirm the order before packing");
  const pickedElsewhere = new Set(d.orders.filter(x => x.id !== id && holdsStock(x)).flatMap(x => x.items.flatMap(l => l.serialIds ?? [])));
  const items = o.items.map((l, i) => {
    const p = d.products.find(x => x.id === l.productId);
    if (p?.tracking !== "serial") return l;
    const ids = serials[i] ?? l.serialIds ?? [];
    if (ids.length !== l.qty) fail("serial", `Pick ${l.qty} serial number${l.qty === 1 ? "" : "s"} for ${l.nameSnapshot}`);
    for (const sid of ids) {
      const s = d.serials.find(x => x.id === sid);
      if (!s || s.productId !== p.id || s.branchId !== o.branchId || s.status !== "in_stock" || pickedElsewhere.has(sid)) fail("serial", `Serial ${s?.serial ?? sid} isn't free at this branch`);
    }
    return { ...l, serialIds: ids };
  });
  put(d, setStatus({ ...o, items }, "packed", ctx));
  audit(d, ctx, "order.pack", o.orderNo, { customerId: o.customerId });
  return d;
}

export function holdOrderTx(db: ShopDb, id: string, note: string, ctx: Ctx): ShopDb {
  const d = draft(db);
  const o = getOrder(d, id);
  if (!["new", "confirmed", "packed"].includes(o.status)) fail("state", "Only an order that hasn't shipped can be held");
  put(d, { ...setStatus(o, "on_hold", ctx, note.trim() || undefined), holdFrom: o.status });
  audit(d, ctx, "order.hold", o.orderNo, { detail: note, customerId: o.customerId });
  return d;
}
export function releaseHoldTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const d = draft(db);
  const o = getOrder(d, id);
  if (o.status !== "on_hold") fail("state", "This order isn't on hold");
  const back = o.holdFrom ?? "new";
  const next: Order = { ...setStatus(o, back, ctx, "Hold released"), holdFrom: null };
  if (holdsStock(next)) checkAvailable(d, next, ctx.now);
  put(d, next);
  audit(d, ctx, "order.release", o.orderNo, { customerId: o.customerId });
  return d;
}

export function cancelOrderTx(db: ShopDb, id: string, reason: string, ctx: Ctx): ShopDb {
  const d = draft(db);
  const o = getOrder(d, id);
  if (!PRE_SHIP.includes(o.status)) fail("state", "A shipped order can't be cancelled: cancel the courier booking or wait for the return");
  if (reason.trim().length < 3) fail("invalid", "Give a reason");
  d.promoRedemptions = d.promoRedemptions.filter(r => r.saleId !== o.id);
  put(d, { ...setStatus(o, "cancelled", ctx, reason.trim()), cancelReason: reason.trim(), holdFrom: null, pendingPayment: null, items: o.items.map(l => ({ ...l, serialIds: undefined })) });
  audit(d, ctx, "order.cancel", o.orderNo, { detail: reason, customerId: o.customerId });
  return d;
}

export function addCommentTx(db: ShopDb, id: string, text: string, ctx: Ctx): ShopDb {
  if (!text.trim()) fail("invalid", "Write a comment");
  const d = draft(db);
  const o = getOrder(d, id);
  put(d, { ...o, comments: [...o.comments, { text: text.trim(), at: iso(ctx.now), by: ctx.by }] });
  return d;
}

// ── booking and shipping ─────────────────────────────────────────────────────────
export type BookInput = { courier: CourierKey; weightKg: number; /** hand-picked area when the adapter can't map it */ areaRef?: string; trackingCode?: string; weightPhoto?: string };

/** Stock leaves the branch (the reservation becomes a sale movement). */
function shipStock(d: ShopDb, o: Order, ctx: Ctx): OrderLine[] {
  const base = { branchId: o.branchId, reason: "sale" as const, refType: "order" as const, refId: o.id, at: iso(ctx.now), by: ctx.by };
  return o.items.map(l => {
    const p = d.products.find(x => x.id === l.productId) ?? fail("not_found", "Product not found");
    const line: OrderLine = { ...l, costSnapshot: p.kind === "service" ? 0 : avgCost(d, p.id, o.branchId, p.cost) };
    if (p.kind === "bundle") {
      for (const bi of p.bundleItems ?? []) {
        const c = d.products.find(x => x.id === bi.productId);
        if (!c?.trackStock) continue;
        if (c.tracking === "batch") allocateFefo(d, c.id, o.branchId, bi.qty * l.qty, ctx.now).allocations.forEach(a => move(d, { ...base, productId: c.id, qty: -a.qty, batchId: a.batchId, unitCost: avgCost(d, c.id, o.branchId, c.cost) }));
        else move(d, { ...base, productId: c.id, qty: -bi.qty * l.qty, unitCost: avgCost(d, c.id, o.branchId, c.cost) });
      }
    } else if (p.tracking === "batch") {
      const { allocations, shortfall } = allocateFefo(d, p.id, o.branchId, l.qty, ctx.now);
      if (shortfall > 0 && !d.settings.allowNegativeStock) fail("batch", `Not enough unexpired ${p.nameEn}`);
      line.batchAllocations = allocations.map(a => ({ batchId: a.batchId, qty: a.qty }));
      allocations.forEach(a => move(d, { ...base, productId: p.id, qty: -a.qty, batchId: a.batchId, unitCost: line.costSnapshot! }));
    } else if (p.trackStock && p.kind !== "service") {
      move(d, { ...base, productId: p.id, qty: -l.qty, unitCost: line.costSnapshot!, serialIds: l.serialIds });
      if (l.serialIds?.length) d.serials = d.serials.map(s => (l.serialIds!.includes(s.id) ? { ...s, status: "sold" } : s));
    }
    return line;
  });
}

export function bookShipmentTx(db: ShopDb, id: string, b: BookInput, ctx: Ctx): { db: ShopDb; shipment: Shipment } {
  const d = draft(db);
  const o = getOrder(d, id);
  if (o.status === "shipped" && o.shipment) return { db, shipment: o.shipment }; // a retried booking returns the same parcel
  const key = `${o.id}:${o.events.filter(e => e.to === "shipped").length + 1}`;
  if (o.status !== "packed") fail("state", "Pack the order before booking a courier");
  if (!(b.weightKg > 0)) fail("invalid", "Enter the parcel weight");
  const ad = ADAPTERS[b.courier];
  const areaRef = b.areaRef?.trim() || ad.mapArea(o.shipTo) || fail("invalid", `${b.courier} doesn't know ${o.shipTo.district} yet: pick the area by hand`);
  if (b.courier === "manual" && !b.trackingCode?.trim()) fail("invalid", "Enter the tracking number from the courier's slip");
  const zone = zoneFor(d.zones, o.shipTo);
  const quote = ad.quote(d, { to: o.shipTo, weightKg: b.weightKg, codAmount: o.payment.codAmount, subtotal: o.subtotal });
  d.seq.consignment = (d.seq.consignment ?? 0) + 1;
  const booked = ad.book({ orderId: o.id, orderNo: o.orderNo, to: o.shipTo, weightKg: b.weightKg, codAmount: o.payment.codAmount, areaRef, seq: d.seq.consignment });
  const shipment: Shipment = {
    courier: b.courier, consignmentId: b.courier === "manual" ? b.trackingCode!.trim() : booked.consignmentId, trackingCode: b.courier === "manual" ? b.trackingCode!.trim() : booked.trackingCode,
    areaRef, weightKg: b.weightKg, weightPhoto: b.weightPhoto, charge: quote.charge, codFee: codFee(zone, o.payment.codAmount), codAmount: o.payment.codAmount,
    status: "booked", events: [{ status: "booked", at: iso(ctx.now), note: `${zone.name} · ${quote.eta}` }], collected: null, payoutId: null, bookedAt: iso(ctx.now), idempotencyKey: key,
  };
  const items = shipStock(d, o, ctx);
  let next: Order = { ...setStatus({ ...o, items }, "shipped", ctx, `${b.courier} ${shipment.consignmentId}`), shipment };
  if (o.payment.mode === "prepaid") next = { ...next, saleId: postOrderSale(d, next, ctx) }; // prepaid is revenue when it leaves
  put(d, next);
  audit(d, ctx, "order.ship", o.orderNo, { detail: `${b.courier} ${shipment.consignmentId} · ${b.weightKg} kg · COD ৳${(o.payment.codAmount / 100).toFixed(2)}`, customerId: o.customerId });
  return { db: d, shipment };
}

/** A courier status update (webhook in phase H; the simulator in the prototype). */
export function courierEventTx(db: ShopDb, id: string, status: ShipmentStatus, ctx: Ctx, note?: string): ShopDb {
  const d = draft(db);
  const o = getOrder(d, id);
  const sh = o.shipment ?? fail("state", "This order has no shipment");
  if (o.status !== "shipped") fail("state", "The parcel is no longer moving");
  if (!nextEvents(sh.status).includes(status)) fail("state", `A parcel that is ${sh.status.replace(/_/g, " ")} can't become ${status.replace(/_/g, " ")}`);
  const shipment: Shipment = { ...sh, status, events: [...sh.events, { status, at: iso(ctx.now), note }] };
  let next: Order = { ...o, shipment, updatedAt: iso(ctx.now) };
  if (status === "delivered") {
    next = setStatus({ ...next, shipment: { ...shipment, collected: sh.codAmount } }, "delivered", ctx);
    if (!next.saleId) next = { ...next, saleId: postOrderSale(d, next, ctx) }; // COD is revenue at delivery
  } else if (status === "returned") {
    next = setStatus(next, "returned", ctx, "Returned to origin");
  } else if (status === "cancelled") {
    // booking cancelled before pickup: the goods never left, back to packed (and reserved again)
    for (const l of o.items) {
      const p = d.products.find(x => x.id === l.productId);
      if (!p?.trackStock || p.kind === "service") continue;
      if (l.batchAllocations?.length) l.batchAllocations.forEach(a => move(d, { productId: p.id, branchId: o.branchId, qty: a.qty, reason: "return", refType: "order", refId: o.id, batchId: a.batchId, unitCost: l.costSnapshot ?? p.cost, at: iso(ctx.now), by: ctx.by }));
      else if (p.kind === "bundle") (p.bundleItems ?? []).forEach(bi => move(d, { productId: bi.productId, branchId: o.branchId, qty: bi.qty * l.qty, reason: "return", refType: "order", refId: o.id, unitCost: avgCost(d, bi.productId, o.branchId, 0), at: iso(ctx.now), by: ctx.by }));
      else move(d, { productId: p.id, branchId: o.branchId, qty: l.qty, reason: "return", refType: "order", refId: o.id, unitCost: l.costSnapshot ?? p.cost, serialIds: l.serialIds, at: iso(ctx.now), by: ctx.by });
      if (l.serialIds?.length) d.serials = d.serials.map(s => (l.serialIds!.includes(s.id) ? { ...s, status: "in_stock" } : s));
    }
    next = setStatus({ ...next, items: next.items.map(l => ({ ...l, batchAllocations: undefined })) }, "packed", ctx, "Courier booking cancelled");
  }
  put(d, next);
  audit(d, ctx, `order.courier_${status}`, o.orderNo, { detail: `${sh.courier} ${sh.consignmentId}${note ? ` · ${note}` : ""}`, customerId: o.customerId });
  return d;
}

/** RTO received: per line, good units go back to stock; damaged units come back and are written off as damaged. */
export function receiveRtoTx(db: ShopDb, id: string, lines: { good: number; damaged: number }[], ctx: Ctx): ShopDb {
  const d = draft(db);
  const o = getOrder(d, id);
  if (o.status !== "returned") fail("state", "Only a returned order can be received");
  if (o.shipment?.rtoReceivedAt) fail("state", "This return was already received");
  const items = o.items.map((l, i) => {
    const r = lines[i] ?? { good: l.qty, damaged: 0 };
    if (r.good < 0 || r.damaged < 0 || round3(r.good + r.damaged) !== l.qty) fail("invalid", `${l.nameSnapshot}: good + damaged must equal ${l.qty}`);
    const p = d.products.find(x => x.id === l.productId);
    if (!p?.trackStock || p.kind === "service") return { ...l, returnedGood: r.good, returnedDamaged: r.damaged };
    const base = { branchId: o.branchId, refType: "order" as const, refId: o.id, at: iso(ctx.now), by: ctx.by };
    const back = (productId: string, qty: number, unitCost: number, batchId?: string, serialIds?: string[]) => {
      if (qty <= 0) return;
      move(d, { ...base, productId, qty, reason: "return", unitCost, batchId, serialIds, note: "RTO received" });
    };
    const damage = (productId: string, qty: number, unitCost: number, batchId?: string, serialIds?: string[]) => {
      if (qty <= 0) return;
      move(d, { ...base, productId, qty, reason: "return", unitCost, batchId, serialIds, note: "RTO received (damaged)" });
      move(d, { ...base, productId, qty: -qty, reason: "damaged", unitCost, batchId, serialIds, note: "Damaged in transit" });
    };
    const cost = l.costSnapshot ?? p.cost;
    if (p.kind === "bundle") {
      (p.bundleItems ?? []).forEach(bi => { const c = avgCost(d, bi.productId, o.branchId, 0); back(bi.productId, bi.qty * r.good, c); damage(bi.productId, bi.qty * r.damaged, c); });
    } else if (l.batchAllocations?.length) {
      let good = r.good, bad = r.damaged;
      for (const a of l.batchAllocations) {
        const g = Math.min(a.qty, good); good = round3(good - g);
        const x = Math.min(round3(a.qty - g), bad); bad = round3(bad - x);
        back(p.id, g, cost, a.batchId); damage(p.id, x, cost, a.batchId);
      }
    } else if (l.serialIds?.length) {
      const good = l.serialIds.slice(0, r.good), bad = l.serialIds.slice(r.good);
      back(p.id, good.length, cost, undefined, good); damage(p.id, bad.length, cost, undefined, bad);
      d.serials = d.serials.map(s => (good.includes(s.id) ? { ...s, status: "in_stock" } : bad.includes(s.id) ? { ...s, status: "defective" } : s));
    } else {
      back(p.id, r.good, cost); damage(p.id, r.damaged, cost);
    }
    return { ...l, returnedGood: r.good, returnedDamaged: r.damaged };
  });
  put(d, { ...o, items, shipment: { ...o.shipment!, rtoReceivedAt: iso(ctx.now) }, updatedAt: iso(ctx.now), events: [...o.events, { from: "returned", to: "returned", at: iso(ctx.now), by: ctx.by, note: `Received: ${sum(lines, x => x.good)} good, ${sum(lines, x => x.damaged)} damaged` }] });
  audit(d, ctx, "order.rto_receive", o.orderNo, { customerId: o.customerId });
  return d;
}

// ── the online invoice ───────────────────────────────────────────────────────────
/** The order's invoice: same numbering and VAT as the POS; the delivery charge is its own line. Returns the sale id. */
function postOrderSale(d: ShopDb, o: Order, ctx: Ctx): string {
  const pr = priceOrder(d, o.items.map(l => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice })), o.discount);
  const lines: SaleLine[] = o.items.map((l, i) => {
    const p = d.products.find(x => x.id === l.productId);
    const parent = p?.parentId ? d.products.find(x => x.id === p.parentId) : undefined;
    const r = pr.priced.lines[i];
    return {
      productId: l.productId, nameSnapshot: l.nameSnapshot, qty: l.qty, unitId: p?.unitId ?? "u_pc", unitPrice: l.unitPrice, discount: r.lineDiscount, cartDiscount: r.cartDiscount,
      vatRate: p?.vatRate ?? 0, vatAmount: r.vat, sdAmount: r.sd, total: r.total, costSnapshot: l.costSnapshot ?? p?.cost ?? 0, serialIds: l.serialIds, batchAllocations: l.batchAllocations,
      categoryId: p?.categoryId ?? parent?.categoryId ?? null, brandId: p?.brandId ?? parent?.brandId ?? null,
    };
  });
  if (o.deliveryCharge) lines.push({ productId: "delivery", nameSnapshot: "Delivery charge", qty: 1, unitId: "u_pc", unitPrice: o.deliveryCharge, discount: 0, cartDiscount: 0, vatRate: 0, vatAmount: 0, sdAmount: 0, total: o.deliveryCharge, costSnapshot: 0 });
  const payments: SalePayment[] = [];
  if (o.payment.advance) payments.push({ method: o.payment.method ?? "bkash", amount: o.payment.advance, trxId: o.payment.trxId });
  if (o.payment.codAmount) payments.push({ method: "cod", amount: o.payment.codAmount, trxId: o.shipment?.consignmentId });
  const sale: Sale = {
    id: uid("sale"), invoiceNo: nextNo(d, o.branchId, "sale", ctx.now, branchCode(d, o.branchId, d.branchIds)), branchId: o.branchId, registerId: "online", cashierId: "online",
    customerId: o.customerId, lines, subtotal: pr.subtotal + o.deliveryCharge, discountTotal: pr.discount, vatTotal: pr.priced.vatTotal, sdTotal: pr.priced.sdTotal, rounding: pr.priced.rounding,
    total: o.total, payments, status: "completed", createdAt: iso(ctx.now), idempotencyKey: `order:${o.id}`, note: `Online order ${o.orderNo}`, orderId: o.id,
  };
  d.sales = [sale, ...d.sales];
  return sale.id;
}

// ── bulk ─────────────────────────────────────────────────────────────────────────
export type BulkResult = { id: string; orderNo: string; ok: boolean; error?: string; detail?: string };
/** Run one transaction per order; a failure leaves that order untouched and the rest carry on. */
export function bulkTx(db: ShopDb, ids: string[], f: (d: ShopDb, id: string) => ShopDb | { db: ShopDb; detail?: string }): { db: ShopDb; results: BulkResult[] } {
  let d = db;
  const results: BulkResult[] = [];
  for (const id of ids) {
    const no = d.orders.find(o => o.id === id)?.orderNo ?? id;
    try {
      const r = f(d, id);
      if ("orders" in r) d = r; else { d = r.db; results.push({ id, orderNo: no, ok: true, detail: r.detail }); continue; }
      results.push({ id, orderNo: no, ok: true });
    } catch (e) { results.push({ id, orderNo: no, ok: false, error: e instanceof Error ? e.message : "Failed" }); }
  }
  return { db: d, results };
}

/** Daily job: cancel orders still New after N days. */
export function autoCancelTx(db: ShopDb, ctx: Ctx): { db: ShopDb; cancelled: number } {
  const days = db.settings.orders.autoCancelDays;
  if (!(days > 0)) return { db, cancelled: 0 };
  const stale = db.orders.filter(o => o.status === "new" && ctx.now.getTime() - new Date(o.createdAt).getTime() > days * 86400000);
  let d = db;
  for (const o of stale) d = cancelOrderTx(d, o.id, `Not confirmed within ${days} days`, ctx);
  return { db: d, cancelled: stale.length };
}
