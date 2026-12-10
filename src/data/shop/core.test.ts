// Phase C acceptance rules exercised on the pure transactions and the demo seeds.
import { describe, expect, it } from "vitest";
import { buildSeed } from "../mock/seed";
import type { Tenant } from "../types";
import {
  approveCountTx, completeSaleTx, countedProducts, enterCountTx, exchangeTx, receiveGrnTx, receiveTransferTx, returnSaleTx, saveProductTx,
  savePoTx, saveTransferTx, sendTransferTx, setPoStatusTx, startCountTx, submitCountTx, voidSaleTx, ShopError, type SaleInput,
} from "./core";
import { buildShopSeed } from "./seed";
import { allocateFefo, onHand, sellable, verifyStock } from "./stock";
import type { ShopDb } from "./types";

const NOW = new Date("2026-12-10T10:00:00Z");
const tenants = buildSeed().tenants;
const T = (slug: string) => tenants.find(t => t.slug === slug) as Tenant;
const ctx = { now: NOW, by: "test" };
const shops: Record<string, ShopDb> = {};
const shop = (slug: string) => (shops[slug] ??= buildShopSeed(T(slug), NOW));
const sale = (db: ShopDb, branchId: string, lines: SaleInput["lines"], payments: SaleInput["payments"], extra: Partial<SaleInput> = {}) =>
  completeSaleTx(db, { idempotencyKey: `k${Math.random()}`, branchId, registerId: "r1", cashierId: "s2", lines, payments, ...extra }, ctx);
const line = (productId: string, qty: number, unitPrice: number, serialIds?: string[]) => ({ key: productId, productId, qty, unitPrice, discount: { kind: "fixed" as const, value: 0 }, serialIds });

describe("demo seeds", () => {
  it.each(["selim-electronics", "rang-fashion", "shifa-pharmacy", "sylhet-bazaar", "dhaka-wholesale", "tara-boutique"])("%s: history reconciles with the ledger", slug => {
    const db = shop(slug);
    expect(db.products.length).toBeGreaterThan(5);
    expect(db.sales.length).toBeGreaterThan(10);
    expect(verifyStock(db).ok).toBe(true);
    expect(db.onboarding.done).toBe(true);
  });
  it("a shop that just signed up starts empty, in the wizard", () => {
    const t = { ...T("rang-fashion"), id: "t_new", demo: undefined };
    const db = buildShopSeed(t, NOW);
    expect(db.products).toHaveLength(0);
    expect(db.onboarding.done).toBe(false);
  });
  it("Lite grocery is seeded at 99 products so the 101st is blocked", () => {
    const db = shop("sylhet-bazaar");
    expect(countedProducts(db)).toBe(99);
    const base = db.products[0];
    const add = (d: ShopDb, sku: string) => saveProductTx(d, { ...base, id: undefined, sku, barcode: undefined, nameEn: sku }, ctx, { maxProducts: 100 }).db;
    const d100 = add(db, "NEW-100");
    expect(countedProducts(d100)).toBe(100);
    expect(() => add(d100, "NEW-101")).toThrow(/allows 100/);
  });
});

describe("selling", () => {
  it("split payment cash + bKash needs a TrxID, and an IMEI item needs its serial", () => {
    const db = shop("selim-electronics");
    const br = db.branchIds[0];
    const phone = db.products.find(p => p.tracking === "serial" && sellable(db, p, br, NOW) > 0)!;
    const sn = db.serials.find(s => s.productId === phone.id && s.status === "in_stock" && s.branchId === br)!;
    expect(() => sale(db, br, [line(phone.id, 1, phone.price)], [{ method: "cash", amount: phone.price }])).toThrow(/serial/);
    expect(() => sale(db, br, [line(phone.id, 1, phone.price, [sn.id])], [{ method: "cash", amount: 100000 }, { method: "bkash", amount: phone.price - 100000 }])).toThrow(/TrxID/);
    const r = sale(db, br, [line(phone.id, 1, phone.price, [sn.id])], [{ method: "cash", amount: 100000 }, { method: "bkash", amount: phone.price - 100000, trxId: "BK7Q2" }]);
    expect(r.sale.invoiceNo).toMatch(/^BR1-2026-\d{6}$/);
    expect(r.db.serials.find(s => s.id === sn.id)!.status).toBe("sold");
    expect(verifyStock(r.db).ok).toBe(true);
    // idempotency: the same key returns the same sale and changes nothing
    const again = completeSaleTx(r.db, { idempotencyKey: r.sale.idempotencyKey, branchId: br, registerId: "", cashierId: "", lines: [], payments: [] }, ctx);
    expect(again.sale.id).toBe(r.sale.id);
    expect(again.db).toBe(r.db);
  });

  it("invoice numbers are gap-free per branch", () => {
    let db = shop("selim-electronics");
    const br = db.branchIds[1];
    const p = db.products.find(x => x.tracking === "none" && x.kind === "standard" && onHand(db, x.id, br) > 3)!;
    const a = sale(db, br, [line(p.id, 1, p.price)], [{ method: "cash", amount: p.price }]);
    db = a.db;
    const b = sale(db, br, [line(p.id, 1, p.price)], [{ method: "cash", amount: p.price }]);
    expect(Number(b.sale.invoiceNo.slice(-6)) - Number(a.sale.invoiceNo.slice(-6))).toBe(1);
    expect(a.sale.invoiceNo.startsWith("BR2-")).toBe(true);
  });

  it("blocks overselling, big discounts and below-floor prices without a manager PIN", () => {
    const db = shop("selim-electronics");
    const br = db.branchIds[0];
    const p = db.products.find(x => x.tracking === "none" && x.kind === "standard" && onHand(db, x.id, br) > 0 && (x.minPrice ?? 0) > 0)!;
    expect(() => sale(db, br, [line(p.id, onHand(db, p.id, br) + 1, p.price)], [{ method: "cash", amount: 1e9 }])).toThrow(/in stock/);
    expect(() => sale(db, br, [{ ...line(p.id, 1, p.price), discount: { kind: "pct", value: 15 } }], [{ method: "cash", amount: p.price }])).toThrow(/manager PIN/);
    expect(() => sale(db, br, [line(p.id, 1, Math.round((p.minPrice ?? 0) * 0.9))], [{ method: "cash", amount: p.price }])).toThrow(/minimum/);
    expect(sale(db, br, [{ ...line(p.id, 1, p.price), discount: { kind: "pct", value: 15 } }], [{ method: "cash", amount: p.price }], { approvedBy: "Shirin" }).sale.approvedBy).toBe("Shirin");
  });

  it("batch items sell first-expiry-first-out and never from expired batches", () => {
    const db = shop("shifa-pharmacy");
    const br = db.branchIds[0];
    const napa = db.products.find(p => p.sku === "NAPA-500")!;
    const fefo = allocateFefo(db, napa.id, br, 50, NOW);
    const first = db.batches.find(b => b.id === fefo.allocations[0].batchId)!;
    expect(first.batchNo).toBe("NAP2409X"); // expires in 18 days
    expect(fefo.allocations[0].near).toBe(true);
    const ala = db.products.find(p => p.sku === "ALATROL-10")!;
    const alloc = allocateFefo(db, ala.id, br, 1, NOW);
    expect(db.batches.find(b => b.id === alloc.allocations[0].batchId)!.batchNo).not.toBe("ALA2311E");
    const r = sale(db, br, [line(napa.id, 50, napa.price)], [{ method: "cash", amount: napa.price * 50 }]);
    expect(r.sale.lines[0].batchAllocations!.length).toBeGreaterThan(1);
    expect(verifyStock(r.db).ok).toBe(true);
  });

  it("a bundle takes stock from its parts", () => {
    const db = shop("shifa-pharmacy");
    const br = db.branchIds[0];
    const kit = db.products.find(p => p.kind === "bundle")!;
    const thermo = db.products.find(p => p.sku === "THERM-01")!;
    const before = onHand(db, thermo.id, br);
    const r = sale(db, br, [line(kit.id, 2, kit.price)], [{ method: "cash", amount: kit.price * 2 }]);
    expect(onHand(r.db, thermo.id, br)).toBe(before - 2);
  });
});

describe("returns, exchanges and voids", () => {
  it("partial return refunds cash and restocks; exchange pays only the difference", () => {
    let db = shop("selim-electronics");
    const br = db.branchIds[0];
    const p = db.products.find(x => x.tracking === "none" && x.kind === "standard" && onHand(db, x.id, br) > 5)!;
    const q = db.products.find(x => x.tracking === "none" && x.kind === "standard" && x.id !== p.id && x.price > p.price && onHand(db, x.id, br) > 2)!;
    const s = sale(db, br, [line(p.id, 3, p.price)], [{ method: "cash", amount: p.price * 3 }]);
    db = s.db;
    const stock = onHand(db, p.id, br);
    const r = returnSaleTx(db, { saleId: s.sale.id, lines: [{ index: 0, qty: 1, restock: true }], refunds: [{ method: "cash", amount: p.price }], reason: "Wrong size" }, ctx);
    expect(onHand(r.db, p.id, br)).toBe(stock + 1);
    expect(r.db.sales.find(x => x.id === s.sale.id)!.status).toBe("partially_returned");
    expect(() => returnSaleTx(r.db, { saleId: s.sale.id, lines: [{ index: 0, qty: 3, restock: true }], refunds: [{ method: "cash", amount: p.price * 3 }], reason: "again" }, ctx)).toThrow(/Only 2/);
    const ex = exchangeTx(r.db, { saleId: s.sale.id, lines: [{ index: 0, qty: 1, restock: true }], reason: "Exchange" }, { idempotencyKey: "ex1", branchId: br, registerId: "", cashierId: "", lines: [line(q.id, 1, q.price)], payments: [{ method: "cash", amount: q.price - p.price }] }, "cash", ctx);
    expect(ex.due).toBe(q.price - p.price);
    expect(ex.sale.exchangeOf).toBe(s.sale.id);
    expect(verifyStock(ex.db).ok).toBe(true);
  });

  it("returns outside the window need a PIN; void reverses everything", () => {
    const db = shop("selim-electronics");
    const old = db.sales.find(s => s.status === "completed" && NOW.getTime() - new Date(s.createdAt).getTime() > 10 * 86400000)!;
    expect(() => returnSaleTx(db, { saleId: old.id, lines: [{ index: 0, qty: 1, restock: true, serialIds: old.lines[0].serialIds?.slice(0, 1) }], refunds: [{ method: "cash", amount: Math.round(old.lines[0].total / old.lines[0].qty) }], reason: "late" }, ctx)).toThrow(/manager PIN/);
    const v = voidSaleTx(db, old.id, "Entered twice", "Shirin", ctx);
    expect(v.sales.find(s => s.id === old.id)!.status).toBe("void");
    expect(verifyStock(v).ok).toBe(true);
  });
});

describe("purchases, transfers and counts", () => {
  it("GRN with serials makes them sellable; a transfer hides them until received", () => {
    let db = shop("selim-electronics");
    const [b1, b2] = db.branchIds;
    const phone = db.products.find(p => p.tracking === "serial")!;
    const po = savePoTx(db, { supplierId: db.suppliers[0].id, branchId: b1, lines: [{ productId: phone.id, qty: 2, cost: phone.cost }] }, ctx);
    expect(() => receiveGrnTx(po.db, { poId: po.po.id, supplierId: db.suppliers[0].id, branchId: b1, lines: [{ productId: phone.id, qty: 2, cost: phone.cost, serials: ["111"] }], charges: [] }, ctx)).toThrow(/ordered/);
    db = setPoStatusTx(po.db, po.po.id, "ordered", ctx);
    expect(() => receiveGrnTx(db, { poId: po.po.id, supplierId: db.suppliers[0].id, branchId: b1, lines: [{ productId: phone.id, qty: 2, cost: phone.cost, serials: ["111"] }], charges: [] }, ctx)).toThrow(/serial/);
    const before = sellable(db, phone, b1, NOW);
    const g = receiveGrnTx(db, { poId: po.po.id, supplierId: db.suppliers[0].id, branchId: b1, lines: [{ productId: phone.id, qty: 2, cost: phone.cost, serials: ["IMEI-NEW-1", "IMEI-NEW-2"] }], charges: [{ label: "Courier", amount: 20000 }] }, ctx);
    db = g.db;
    expect(sellable(db, phone, b1, NOW)).toBe(before + 2);
    expect(db.purchaseOrders.find(x => x.id === po.po.id)!.status).toBe("received");
    expect(db.suppliers[0].payable).toBeGreaterThan(0);
    const sid = db.serials.find(s => s.serial === "IMEI-NEW-1")!.id;
    const tr = saveTransferTx(db, { fromBranchId: b1, toBranchId: b2, lines: [{ productId: phone.id, qty: 1, serialIds: [sid] }] }, ctx);
    db = sendTransferTx(tr.db, tr.transfer.id, ctx);
    expect(db.serials.find(s => s.id === sid)!.status).toBe("in_transfer");
    expect(sellable(db, phone, b1, NOW)).toBe(before + 1);
    db = receiveTransferTx(db, tr.transfer.id, [], undefined, ctx);
    expect(db.serials.find(s => s.id === sid)!).toMatchObject({ status: "in_stock", branchId: b2 });
    expect(verifyStock(db).ok).toBe(true);
  });

  it("partial transfer receive needs a reason", () => {
    let db = shop("shifa-pharmacy");
    const [, b2, b1] = db.branchIds; // warehouse → Uttara
    const p = db.products.find(x => x.sku === "SAN-200")!;
    const tr = saveTransferTx(db, { fromBranchId: b1, toBranchId: b2, lines: [{ productId: p.id, qty: 5 }] }, ctx);
    db = sendTransferTx(tr.db, tr.transfer.id, ctx);
    expect(() => receiveTransferTx(db, tr.transfer.id, [{ index: 0, qty: 4 }], "", ctx)).toThrow(ShopError);
    const after = receiveTransferTx(db, tr.transfer.id, [{ index: 0, qty: 4 }], "One bottle broken", ctx);
    expect(after.transfers.find(x => x.id === tr.transfer.id)!.status).toBe("partially_received");
  });

  it("stock count variance posts the right movements", () => {
    let db = shop("rang-fashion");
    const br = db.branchIds[0];
    const c = startCountTx(db, { branchId: br, scope: { kind: "all", label: "All" } }, ctx);
    db = c.db;
    const [a, b] = c.count.lines;
    db = enterCountTx(db, c.count.id, a.productId, a.expected + 2);
    db = enterCountTx(db, c.count.id, b.productId, Math.max(0, b.expected - 1));
    db = submitCountTx(db, c.count.id, ctx);
    db = approveCountTx(db, c.count.id, ctx);
    expect(onHand(db, a.productId, br)).toBe(a.expected + 2);
    expect(onHand(db, b.productId, br)).toBe(Math.max(0, b.expected - 1));
    expect(db.movements.filter(m => m.refId === c.count.id)).toHaveLength(b.expected > 0 ? 2 : 1);
    expect(verifyStock(db).ok).toBe(true);
  });
});
