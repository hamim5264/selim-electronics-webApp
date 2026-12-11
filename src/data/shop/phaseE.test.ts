// Phase E acceptance rules (docs/phase-E §8) on the pure transactions and the demo seeds.
import { describe, expect, it } from "vitest";
import { buildSeed } from "../mock/seed";
import type { Tenant } from "../types";
import { completeSaleTx } from "./core";
import { chargeFor, defaultZones } from "./couriers";
import { codRows, importPayoutTx, matchPayout, openDisputeTx, parsePayoutCsv } from "./delivery";
import { verifyLedgers } from "./ledger";
import { migrateShop } from "./migrate";
import {
  autoCancelTx, bookShipmentTx, cancelOrderTx, confirmOrderTx, courierEventTx, createOrderTx, editOrderTx, packOrderTx, receiveRtoTx, type OrderInput,
} from "./orders";
import { RISK_TEST_NUMBERS, riskFor } from "./risk";
import { buildShopSeed } from "./seed";
import { normalizePhone, parseOrderMessage } from "./smartPaste";
import { onHand, reservedQty, sellable, verifyStock } from "./stock";
import type { ShopDb } from "./types";

const NOW = new Date("2026-12-10T10:00:00Z");
const tenants = buildSeed().tenants;
const T = (slug: string) => tenants.find(t => t.slug === slug) as Tenant;
const ctx = { now: NOW, by: "test" };
const shops: Record<string, ShopDb> = {};
const shop = (slug: string) => (shops[slug] ??= buildShopSeed(T(slug), NOW));
const plain = (db: ShopDb, br: string, min = 3) => db.products.find(p => p.tracking === "none" && p.kind === "standard" && p.trackStock && !p.archivedAt && sellable(db, p, br, NOW) >= min)!;
let n = 0;
const order = (db: ShopDb, extra: Partial<OrderInput> = {}) => {
  const br = db.settings.orders.branchId ?? db.branchIds[0];
  const p = plain(db, br);
  return createOrderTx(db, {
    idempotencyKey: `t${n++}`, source: "facebook", shipTo: { name: "Test Buyer", phone: "01712349999", division: "Dhaka", district: "Dhaka", upazila: "Mirpur", line: "House 1, Road 2" },
    items: [{ productId: p.id, qty: 2, unitPrice: p.price }], weightKg: 1, ...extra,
  }, ctx);
};

describe("smart paste", () => {
  const db = shop("selim-electronics");
  const prod = db.products.find(p => p.kind === "standard" && !p.archivedAt && p.price > 0)!;
  it("reads an English message", () => {
    const r = parseOrderMessage(`Name: Rakib Hasan\nPhone: 01711-223344\nAddress: House 5, Road 3, Mirpur, Dhaka\n${prod.nameEn} x2`, db.products);
    expect(r.name).toBe("Rakib Hasan");
    expect(r.phone).toBe("01711223344");
    expect(r.district).toBe("Dhaka");
    expect(r.upazila).toBe("Mirpur");
    expect(r.items[0]).toMatchObject({ productId: prod.id, qty: 2 });
  });
  it("reads a Bangla message with Bangla digits", () => {
    const r = parseOrderMessage("নাম: সুমাইয়া আক্তার\nফোন: ০১৮১২৩৪৫৬০৩\nঠিকানা: চেরাগ আলী, টঙ্গী, গাজীপুর", db.products);
    expect(r.name).toBe("সুমাইয়া আক্তার");
    expect(r.phone).toBe("01812345603");
    expect(r.district).toBe("Gazipur");
  });
  it("reads a mixed message with +880 and a district alias", () => {
    const r = parseOrderMessage("Assalamu alaikum vai\nMahmud\n+880 1912-345604\nProbartak more, Panchlaish, Chittagong", db.products);
    expect(r.phone).toBe("01912345604");
    expect(r.district).toBe("Chattogram");
    expect(r.upazila).toBe("Panchlaish");
  });
  it("reads a one-line message", () => {
    const r = parseOrderMessage("Tanvir 01612345606 Sector 7, Uttara, Dhaka", db.products);
    expect(r.phone).toBe("01612345606");
    expect(r.district).toBe("Dhaka");
  });
  it("keeps what it can't place", () => {
    const r = parseOrderMessage("hello\nsomething unknown here\n01512345678", db.products);
    expect(r.phone).toBe("01512345678");
    expect(r.district).toBeUndefined();
  });
  it("normalises phone numbers", () => {
    expect(normalizePhone("+8801711000001")).toBe("01711000001");
    expect(normalizePhone("8801711000001")).toBe("01711000001");
    expect(normalizePhone("01211000001")).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
  });
});

describe("COD risk", () => {
  const db = { ...shop("selim-electronics"), orders: [], blocklist: [] };
  it.each([[0, "trusted"], [1, "watch"], [2, "high"], [3, "new"], [4, "trusted"]] as const)("test number %i is %s", (i, level) => {
    expect(riskFor(db, RISK_TEST_NUMBERS[i], NOW).level).toBe(level);
  });
  it("network sharing off reads only this shop's history", () => {
    const off = { ...db, settings: { ...db.settings, orders: { ...db.settings.orders, networkSharing: false } } };
    expect(riskFor(off, RISK_TEST_NUMBERS[4], NOW).level).toBe("new");
  });
  it("a blocked number is high", () => {
    expect(riskFor({ ...db, blocklist: [{ phone: RISK_TEST_NUMBERS[0], reason: "fraud", at: NOW.toISOString(), by: "t" }] }, RISK_TEST_NUMBERS[0], NOW).level).toBe("high");
  });
  it("high risk is held automatically when the setting is on", () => {
    const on = { ...shop("selim-electronics"), settings: { ...shop("selim-electronics").settings, orders: { ...shop("selim-electronics").settings.orders, autoHoldHigh: true } } };
    expect(order(on, { shipTo: { name: "X", phone: RISK_TEST_NUMBERS[2], division: "Dhaka", district: "Dhaka", upazila: "Mirpur", line: "Road 1" } }).order.status).toBe("on_hold");
  });
});

describe("delivery charges", () => {
  const z = { zones: defaultZones() };
  it("Dhaka ৳70, Gazipur ৳100, Rajshahi ৳130 for 1 kg", () => {
    expect(chargeFor(z, { district: "Dhaka", upazila: "Mirpur" }, 1, 100000).charge).toBe(7000);
    expect(chargeFor(z, { district: "Gazipur", upazila: "Tongi" }, 1, 100000).charge).toBe(10000);
    expect(chargeFor(z, { district: "Rajshahi", upazila: "Boalia" }, 1, 100000).charge).toBe(13000);
  });
  it("Savar is sub-Dhaka even though it is in Dhaka district; extra weight costs more", () => {
    expect(chargeFor(z, { district: "Dhaka", upazila: "Savar" }, 1, 100000).charge).toBe(10000);
    expect(chargeFor(z, { district: "Dhaka", upazila: "Mirpur" }, 2.2, 100000).charge).toBeGreaterThan(7000);
  });
});

describe("order lifecycle", () => {
  it("confirm reserves stock and cancel releases it", () => {
    const db = shop("selim-electronics");
    const br = db.settings.orders.branchId ?? db.branchIds[0];
    const { db: d1, order: o } = order(db);
    const pid = o.items[0].productId;
    const p = d1.products.find(x => x.id === pid)!;
    const before = sellable(d1, p, br, NOW);
    const d2 = confirmOrderTx(d1, o.id, ctx);
    expect(reservedQty(d2, pid, br) - reservedQty(d1, pid, br)).toBe(2);
    expect(sellable(d2, p, br, NOW)).toBe(before - 2);
    const d3 = cancelOrderTx(d2, o.id, "Customer changed mind", ctx);
    expect(sellable(d3, p, br, NOW)).toBe(before);
  });
  it("the POS can't sell stock reserved for an order", () => {
    const db = shop("selim-electronics");
    const br = db.settings.orders.branchId ?? db.branchIds[0];
    const p = plain(db, br);
    const free = sellable(db, p, br, NOW);
    const { db: d1, order: o } = createOrderTx(db, { idempotencyKey: "res-all", source: "phone", shipTo: { name: "A", phone: "01712340000", division: "Dhaka", district: "Dhaka", upazila: "Mirpur", line: "Road 1" }, items: [{ productId: p.id, qty: free, unitPrice: p.price }] }, ctx);
    const d2 = confirmOrderTx(d1, o.id, ctx);
    expect(() => completeSaleTx(d2, { idempotencyKey: "pos-1", branchId: br, registerId: "r1", cashierId: "s2", lines: [{ key: "a", productId: p.id, qty: 1, unitPrice: p.price, discount: { kind: "fixed", value: 0 } }], payments: [{ method: "cash", amount: p.price }] }, ctx)).toThrow(/reserved/);
  });
  it("a retried save returns the same order", () => {
    const db = shop("selim-electronics");
    const a = order(db, { idempotencyKey: "same" });
    const b = order(a.db, { idempotencyKey: "same" });
    expect(b.order.id).toBe(a.order.id);
    expect(b.db.orders.length).toBe(a.db.orders.length);
  });
  it("the monthly order limit blocks without overage", () => {
    const db = shop("selim-electronics");
    expect(() => createOrderTx(db, { idempotencyKey: "lim", source: "phone", shipTo: { name: "A", phone: "01712340001", division: "Dhaka", district: "Dhaka", upazila: "Mirpur", line: "Road 1" }, items: [{ productId: plain(db, db.branchIds[0]).id, qty: 1, unitPrice: 100 }] }, ctx, { max: 1, unlimited: false, overage: false })).toThrow(/upgrade/);
  });
  it("edits are allowed until packed", () => {
    const db = shop("selim-electronics");
    const { db: d1, order: o } = order(db);
    const d2 = editOrderTx(d1, o.id, { items: [{ productId: o.items[0].productId, qty: 1, unitPrice: o.items[0].unitPrice }] }, ctx);
    expect(d2.orders.find(x => x.id === o.id)!.total).toBeLessThan(o.total);
    const d3 = packOrderTx(confirmOrderTx(d2, o.id, ctx), o.id, {}, ctx);
    expect(() => editOrderTx(d3, o.id, { notes: "x", items: [{ productId: o.items[0].productId, qty: 2, unitPrice: 1 }] }, ctx)).toThrow(/packed/);
  });
  it("ship → delivered posts one online invoice with COD; stock leaves once", () => {
    const db = shop("selim-electronics");
    const br = db.settings.orders.branchId ?? db.branchIds[0];
    const { db: d0, order: o } = order(db, { advance: 10000, method: "bkash", trxId: "8XK2P" });
    const pid = o.items[0].productId;
    const stock0 = onHand(d0, pid, br);
    let d = packOrderTx(confirmOrderTx(d0, o.id, ctx), o.id, {}, ctx);
    const booked = bookShipmentTx(d, o.id, { courier: "steadfast", weightKg: 1 }, ctx);
    d = booked.db;
    expect(booked.shipment.consignmentId).toMatch(/^SF/);
    expect(bookShipmentTx(d, o.id, { courier: "steadfast", weightKg: 1 }, ctx).db).toBe(d); // idempotent re-book
    expect(onHand(d, pid, br)).toBe(stock0 - 2);
    for (const s of ["picked_up", "in_transit", "out_for_delivery", "delivered"] as const) d = courierEventTx(d, o.id, s, ctx);
    const done = d.orders.find(x => x.id === o.id)!;
    expect(done.status).toBe("delivered");
    const sale = d.sales.find(s => s.id === done.saleId)!;
    expect(sale.total).toBe(o.total);
    expect(sale.payments).toEqual(expect.arrayContaining([expect.objectContaining({ method: "bkash", amount: 10000 }), expect.objectContaining({ method: "cod", amount: o.total - 10000 })]));
    expect(sale.lines.some(l => l.nameSnapshot === "Delivery charge")).toBe(true);
    expect(onHand(d, pid, br)).toBe(stock0 - 2);
    expect(verifyStock(d).ok).toBe(true);
  });
  it("returned → RTO received: good back in stock, damaged written off", () => {
    const db = shop("selim-electronics");
    const br = db.settings.orders.branchId ?? db.branchIds[0];
    const { db: d0, order: o } = order(db);
    const pid = o.items[0].productId;
    const stock0 = onHand(d0, pid, br);
    let d = bookShipmentTx(packOrderTx(confirmOrderTx(d0, o.id, ctx), o.id, {}, ctx), o.id, { courier: "pathao", weightKg: 1 }, ctx).db;
    for (const s of ["picked_up", "in_transit", "out_for_delivery", "failed_attempt", "returning", "returned"] as const) d = courierEventTx(d, o.id, s, ctx);
    expect(d.orders.find(x => x.id === o.id)!.status).toBe("returned");
    expect(d.sales.some(s => s.orderId === o.id)).toBe(false);
    d = receiveRtoTx(d, o.id, [{ good: 1, damaged: 1 }], ctx);
    expect(onHand(d, pid, br)).toBe(stock0 - 1);
    expect(d.movements.some(m => m.refId === o.id && m.reason === "damaged")).toBe(true);
    expect(() => receiveRtoTx(d, o.id, [{ good: 2, damaged: 0 }], ctx)).toThrow(/already/);
    expect(verifyStock(d).ok).toBe(true);
  });
  it("a cancelled booking puts the goods back and the order back to packed", () => {
    const db = shop("selim-electronics");
    const br = db.settings.orders.branchId ?? db.branchIds[0];
    const { db: d0, order: o } = order(db);
    const stock0 = onHand(d0, o.items[0].productId, br);
    let d = bookShipmentTx(packOrderTx(confirmOrderTx(d0, o.id, ctx), o.id, {}, ctx), o.id, { courier: "steadfast", weightKg: 1 }, ctx).db;
    d = courierEventTx(d, o.id, "cancelled", ctx);
    expect(d.orders.find(x => x.id === o.id)!.status).toBe("packed");
    expect(onHand(d, o.items[0].productId, br)).toBe(stock0);
  });
  it("an unmapped area needs a hand-picked area; manual courier needs a tracking number", () => {
    const db = shop("selim-electronics");
    const { db: d0, order: o } = order(db, { shipTo: { name: "B", phone: "01812340002", division: "Chattogram", district: "Bandarban", upazila: "", line: "Hill Road" } });
    const d = packOrderTx(confirmOrderTx(d0, o.id, ctx), o.id, {}, ctx);
    expect(() => bookShipmentTx(d, o.id, { courier: "pathao", weightKg: 1 }, ctx)).toThrow(/by hand/);
    expect(bookShipmentTx(d, o.id, { courier: "pathao", weightKg: 1, areaRef: "pathao:Bandarban-Sadar" }, ctx).shipment.areaRef).toBe("pathao:Bandarban-Sadar");
    expect(() => bookShipmentTx(d, o.id, { courier: "manual", weightKg: 1 }, ctx)).toThrow(/tracking/);
  });
  it("auto-cancel clears stale new orders", () => {
    const db = shop("selim-electronics");
    const { db: d0 } = createOrderTx(db, { idempotencyKey: "old", source: "phone", shipTo: { name: "C", phone: "01912340003", division: "Dhaka", district: "Dhaka", upazila: "Mirpur", line: "Road 9" }, items: [{ productId: plain(db, db.branchIds[0]).id, qty: 1, unitPrice: 100 }] }, { now: new Date(NOW.getTime() - 20 * 86400000), by: "t" });
    const r = autoCancelTx(d0, ctx);
    expect(r.cancelled).toBeGreaterThan(0);
    expect(r.db.orders.find(o => o.idempotencyKey === "old")!.status).toBe("cancelled");
  });
});

describe("COD reconciliation", () => {
  it("parses a payout CSV in taka", () => {
    const r = parsePayoutCsv("Consignment ID,Collected Amount,Delivery Fee,COD Fee\nSF1,1250.50,70,12.5\nSF2,৳ 900,70,9");
    expect(r.errors).toEqual([]);
    expect(r.lines[0]).toMatchObject({ consignmentId: "SF1", collected: 125050, deliveryFee: 7000, codFee: 1250 });
    expect(r.lines[1].collected).toBe(90000);
  });
  it("a short payout line is a mismatch, and a dispute can be opened from it", () => {
    const db = shop("selim-electronics");
    let d = db;
    const { db: d0, order: o } = order(d);
    d = bookShipmentTx(packOrderTx(confirmOrderTx(d0, o.id, ctx), o.id, {}, ctx), o.id, { courier: "redx", weightKg: 1 }, ctx).db;
    for (const s of ["picked_up", "in_transit", "out_for_delivery", "delivered"] as const) d = courierEventTx(d, o.id, s, ctx);
    const sh = d.orders.find(x => x.id === o.id)!.shipment!;
    const lines = [{ consignmentId: sh.consignmentId, collected: sh.codAmount - 5000, deliveryFee: 7000, codFee: 0, returnFee: 0 }, { consignmentId: "RXNOPE", collected: 1000, deliveryFee: 0, codFee: 0, returnFee: 0 }];
    expect(matchPayout(d, "redx", lines).map(l => l.status)).toEqual(["mismatch", "unknown"]);
    const r = importPayoutTx(d, { courier: "redx", ref: "RX-1", amount: sh.codAmount - 5000 + 1000 - 7000, lines, branchId: d.branchIds[0] }, ctx);
    expect(r.payout.difference).toBe(0);
    expect(r.db.expenses.find(e => e.id === r.payout.expenseId)!.amount).toBe(7000);
    expect(codRows(r.db, NOW).find(x => x.order.id === o.id)!.state).toBe("paid");
    expect(() => importPayoutTx(r.db, { courier: "redx", ref: "rx-1", amount: 1, lines, branchId: d.branchIds[0] }, ctx)).toThrow(/already/);
    const dsp = openDisputeTx(r.db, { orderId: o.id, kind: "cod", claimed: sh.codAmount, charged: sh.codAmount - 5000, note: "Short by 50", branchId: d.branchIds[0] }, ctx);
    expect(dsp.dispute.status).toBe("open");
  });
});

describe("demo seeds and migration", () => {
  it.each(["selim-electronics", "rang-fashion", "shifa-pharmacy"])("%s: orders at every stage, stock and ledgers reconcile", slug => {
    const db = shop(slug);
    expect(db.schema).toBe(6);
    expect(db.orders.length).toBeGreaterThan(12);
    const st = new Set(db.orders.map(o => o.status));
    for (const s of ["new", "confirmed", "packed", "shipped", "delivered", "returned", "cancelled", "on_hold"]) expect(st.has(s as never)).toBe(true);
    expect(db.payouts.length).toBe(1);
    expect(db.payouts[0].lines.some(l => l.status === "mismatch")).toBe(true);
    expect(db.disputes.length).toBeGreaterThan(0);
    expect(verifyStock(db).ok).toBe(true);
    expect(verifyLedgers(db).problems).toEqual([]);
    expect(db.sales.filter(s => s.orderId).length).toBe(db.orders.filter(o => o.status === "delivered").length);
  });
  it("a schema 2 shop upgrades to the latest schema with default zones, order settings and a draft store", () => {
    const db = shop("selim-electronics");
    const { orders: _o, courierAccounts: _c, zones: _z, payouts: _p, disputes: _d, blocklist: _b, ...rest } = db;
    void _o; void _c; void _z; void _p; void _d; void _b;
    const { orders: _so, ...settings } = db.settings;
    void _so;
    const up = migrateShop({ ...rest, schema: 2, settings })!;
    expect(up.schema).toBe(6);
    expect(up.store.status).toBe("draft");
    expect(up.zones.length).toBe(3);
    expect(up.orders).toEqual([]);
    expect(up.settings.orders.advanceAbove).toBe(500000);
  });
});
