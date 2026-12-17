// Selling and buying by the carton (catalog.units): stock in pieces, the money of a carton, returns in either unit, offline.
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { connect, startApp } from "./setup/helpers.js";
import { approvedShop, memberClient, staffClient } from "./setup/shop.js";
import { tillShop, type Till } from "./setup/till.js";

let app: INestApplication, url: string, admin: pg.Client, s: Till, carton: string;
const code = (r: { body: any }) => r.body?.error?.code;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  s = await tillShop(url, await staffClient(url, admin, "owner"), admin);
  const units = await s.ok(s.post("/units", { name: "Carton", nameBn: "কার্টন", decimals: 0 }));
  carton = units.find((u: any) => u.name === "Carton").id;
});
afterAll(async () => {
  expect(await s.verify()).toMatchObject({ ok: true });
  await admin.end();
  await app.close();
});

const juice = (qty: number, pack: object = {}, more: object = {}) => s.stocked(qty, { nameEn: "Juice", price: 5_000, cost: 3_000, vatRate: 0, packs: [{ unitId: carton, factor: 24, price: 110_000, buyDefault: true, ...pack }], ...more } as never);
/** `n` cartons at `price` each */
const cartons = (p: { id: string }, n: number, price = 110_000, factor = 24, more: object = {}) => ({ productId: p.id, qty: n * factor, unitPrice: Math.round(price / factor), pack: { unitId: carton, name: "Carton", factor, qty: n, price }, ...more });
const sell = (lines: any[], total: number, more: object = {}, c = s.owner) => s.sell(lines, { total, payments: [{ method: "cash", amount: total }], ...more }, c);

describe("the units of a product", () => {
  it("are saved with their price and barcode, and refused when they can't be right", async () => {
    const p = await s.product({ packs: [{ unitId: carton, factor: 24, price: 110_000, barcode: `C${newId().slice(-9)}`, buyDefault: true }] } as never);
    expect(p.packs).toEqual([{ unitId: carton, factor: 24, price: 110_000, barcode: p.packs[0].barcode, buyDefault: true }]);
    const tryPacks = async (packs: object[], more: object = {}) => (await s.post("/products", s.input({ packs, ...more } as never))).body.error;
    expect(await tryPacks([{ unitId: s.unitId, factor: 24 }])).toMatchObject({ code: "validation_failed" });
    expect(await tryPacks([{ unitId: carton, factor: 1 }])).toMatchObject({ code: "validation_failed" });
    expect(await tryPacks([{ unitId: carton, factor: 2.5 }])).toMatchObject({ code: "validation_failed" });
    expect(await tryPacks([{ unitId: newId(), factor: 24 }])).toMatchObject({ code: "validation_failed" });
    // one list of barcodes: products' and cartons'
    expect(await tryPacks([{ unitId: carton, factor: 24, barcode: p.packs[0].barcode }])).toMatchObject({ code: "already_exists" });
    expect(await tryPacks([], { barcode: p.packs[0].barcode })).toMatchObject({ code: "already_exists" });
    expect((await s.owner.send("DELETE", s.path(`/units/${carton}`))).status).toBe(400);
    // a save that says nothing about units leaves them
    const same = await s.ok(s.put(`/products/${p.id}`, s.input({ sku: p.sku }), { "if-match": String(p.version) }));
    expect(same.product.packs).toEqual(p.packs);
  });

  it("one of two people who give the same barcode at the same moment gets it", async () => {
    const barcode = `R${newId().slice(-9)}`;
    const both = await Promise.all([s.post("/products", s.input({ packs: [{ unitId: carton, factor: 24, barcode }] } as never)), s.post("/products", s.input({ barcode }))]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    // many different ones at once all get through: nobody waits for somebody who waits for them
    const many = await Promise.all(Array.from({ length: 12 }, (_, i) => s.post("/products", s.input(i % 2 ? { barcode: `M${newId().slice(-9)}` } : { packs: [{ unitId: carton, factor: 24, barcode: `M${newId().slice(-9)}` }] } as never))));
    expect(many.map((r) => r.status)).toEqual(Array(12).fill(201));
  });

  it("variants get the units of the main product, without its barcode, and follow its changes", async () => {
    const body = s.input({ kind: "variant_parent", options: [{ name: "Size", values: ["M", "L"] }], packs: [{ unitId: carton, factor: 12, price: 60_000, barcode: `V${newId().slice(-9)}` }], variants: ["M", "L"].map((v) => ({ attributes: { Size: v }, sku: `V-${v}-${newId().slice(-6)}`, price: 6_000, cost: 1_000 })) } as never);
    const made = await s.ok(s.post("/products", body));
    expect(made.variants.map((v: any) => v.packs)).toEqual(Array(2).fill([{ unitId: carton, factor: 12, price: 60_000, buyDefault: false }]));
    const saved = await s.ok(s.put(`/products/${made.product.id}`, { ...body, variants: [], packs: [{ unitId: carton, factor: 12, price: 55_000 }] }, { "if-match": String(made.product.version) }));
    expect(saved.variants.map((v: any) => v.packs[0].price)).toEqual([55_000, 55_000]);
  });

  it("need the feature", async () => {
    const staff = await staffClient(url, admin, "owner");
    const t = await approvedShop(url, staff, "plan_lite"), at = (p: string) => `/t/${t.slug}${p}`, send = (p: string, b: object) => t.owner.send("POST", at(p), b, { "idempotency-key": newId() });
    const units = (await t.owner.get(at("/catalogue/setup"))).body.units, own = units.find((u: any) => u.base).id, other = units.find((u: any) => u.id !== own).id;
    const r = await send("/products", s.input({ unitId: own, packs: [{ unitId: other, factor: 12 }] } as never));
    expect([code(r), r.body.error.details]).toEqual(["feature_locked", { feature: "catalog.units" }]);
    const p = (await send("/products", s.input({ unitId: own, trackStock: false }))).body.product;
    const register = (await t.owner.get(at("/registers"))).body[0];
    const sale = await send("/sales", { id: newId(), branchId: register.branchId, registerId: register.id, total: 180_000, payments: [{ method: "cash", amount: 180_000 }], lines: [{ productId: p.id, qty: 12, unitPrice: 15_000, pack: { unitId: other, name: "Box", factor: 12, qty: 1, price: 180_000 } }] });
    expect([code(sale), sale.body.error.details]).toEqual(["feature_locked", { feature: "catalog.units" }]);
  });
});

describe("selling", () => {
  it("2 cartons: 48 pieces leave, the carton's price counts, and the line says both", async () => {
    const p = await juice(100);
    const r = await sell([cartons(p, 2), s.line(p, 3)], 235_000);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.sale.lines[0]).toMatchObject({ qty: 48, unitPrice: 4_583, total: 220_000, pack: { unitId: carton, name: "Carton", nameBn: "কার্টন", factor: 24, qty: 2, price: 110_000 } });
    expect(r.body.sale.lines[1].pack).toBeUndefined();
    expect((await s.level(p.id)).onHand).toBe(49);
    const shown = await s.ok(s.get(`/sales/${r.body.sale.id}/receipt`));
    expect(shown.sale.lines[0].pack).toMatchObject({ qty: 2 });
  });

  it("without a price of its own a carton is 24 pieces, and discounts, offers and VAT work on it", async () => {
    const p = await juice(100, { price: undefined }, { vatRate: 15, priceIncludesVat: false });
    const r = await sell([cartons(p, 1, 120_000, 24, { discount: { kind: "pct", value: 10 } })], 124_200);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.sale).toMatchObject({ subtotal: 120_000, discountTotal: 12_000, vatTotal: 16_200, total: 124_200 });
  });

  it("refuses an old price, an old carton, half a carton and pieces that don't add up", async () => {
    const p = await juice(500);
    const price = await sell([cartons(p, 1, 100_000)], 100_000);
    expect([code(price), price.body.error.details.lines]).toEqual(["price_changed", [{ index: 0, productId: p.id, price: 110_000, pack: { factor: 24 } }]]);
    expect((await sell([cartons(p, 1, 110_000, 12)], 110_000)).body.error.details.lines[0]).toMatchObject({ pack: { factor: 24 } });
    expect(code(await sell([{ ...cartons(p, 1), qty: 23 }], 110_000))).toBe("validation_failed");
    expect(code(await sell([{ ...cartons(p, 1), qty: 12, pack: { unitId: carton, name: "Carton", factor: 24, qty: 0.5, price: 110_000 } }], 55_000))).toBe("validation_failed");
    expect(code(await sell([{ ...cartons(p, 1), pack: { unitId: s.unitId, name: "x", factor: 24, qty: 1, price: 110_000 } }], 110_000))).toBe("price_changed");
    expect(code(await sell([cartons(p, 21)], 2_310_000))).toBe("out_of_stock");
    expect((await s.level(p.id)).onHand).toBe(500);
  });

  it("wholesale prices count pieces, and the cheaper of the list and the carton wins", async () => {
    const p = await juice(500);
    await s.ok(s.post("/price-lists", { name: `W ${newId()}`, kind: "wholesale", minQty: 48, prices: { [p.id]: 4_500 } }));
    expect((await sell([cartons(p, 1)], 110_000)).status).toBe(201);
    const r = await sell([cartons(p, 2, 108_000)], 216_000);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.sale.lines[0].priceListId).toBeTruthy();
  });

  it("a typed carton price under the minimum of a piece needs a manager", async () => {
    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
    const p = await juice(100, {}, { minPrice: 4_000 });
    const r = await sell([cartons(p, 1, 95_900, 24, { priceOverride: true })], 95_900, {}, cashier);
    expect(r.body.error).toMatchObject({ code: "approval_required" });
    expect((await sell([cartons(p, 1, 95_900, 24, { priceOverride: true })], 95_900)).status).toBe(201);
  });

  it("parallel sales of the last cartons: no more than there are", async () => {
    const p = await juice(120);
    const all = await Promise.all(Array.from({ length: 12 }, () => sell([cartons(p, 1)], 110_000)));
    expect(all.filter((r) => r.status === 201)).toHaveLength(5);
    expect((await s.level(p.id)).onHand).toBe(0);
  });

  it("an offline carton counts as it was sold, also when the carton changed or is gone", async () => {
    const p = await juice(100);
    const { product } = await s.ok(s.get(`/products/${p.id}`));
    await s.ok(s.put(`/products/${p.id}`, s.input({ sku: p.sku, nameEn: "Juice", price: 5_000, cost: 3_000, vatRate: 0, packs: [] } as never), { "if-match": String(product.version) }));
    const offline = { receiptNo: "R1-0001", soldAt: new Date().toISOString(), cashierId: s.owner.userId, rounding: 1, promotions: [] };
    const body = s.body([{ ...cartons(p, 1), tax: { vatRate: 0, sdRate: 0, inclusive: true }, promoDiscount: 0 }], { total: 110_000, payments: [{ method: "cash", amount: 110_000 }], offline });
    const r = await s.post("/sales", body);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.sale).toMatchObject({ total: 110_000, flags: ["price"] });
    expect(r.body.sale.lines[0].pack).toMatchObject({ name: "Carton", factor: 24, qty: 1 });
    expect((await s.post("/sales", body)).body.sale.invoiceNo).toBe(r.body.sale.invoiceNo); // sent twice, sold once
    expect((await s.level(p.id)).onHand).toBe(76);
  });

  it("comes back in pieces or cartons, and the parts add up to what was paid", async () => {
    const p = await juice(100, { price: 110_100 }); // ৳1101 a carton: 45.875 a piece
    const sale = (await s.ok(sell([cartons(p, 2, 110_100)], 220_200))).sale;
    const back = async (qty: number) => {
      const r = await s.post(`/sales/${sale.id}/returns`, { lines: [{ index: 0, qty, restock: true }], reason: "not needed", sessionId: s.session1, refunds: [{ method: "cash", amount: await worth(qty) }] });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.ret.total as number;
    };
    let given = 0, gone = 0;
    const worth = async (qty: number) => Math.round((220_200 * (gone + qty)) / 48) - Math.round((220_200 * gone) / 48);
    for (const q of [1, 24, 5, 18]) { given += await back(q); gone += q; }
    expect(given).toBe(220_200);
    expect((await s.level(p.id)).onHand).toBe(100);
  });

  it("pieces can be exchanged for a carton", async () => {
    const p = await juice(100), sale = (await s.ok(s.sell([s.line(p, 4)]))).sale;
    const r = await s.post(`/sales/${sale.id}/exchange`, {
      lines: [{ index: 0, qty: 4, restock: true }], reason: "wants a carton", sessionId: s.session1,
      sale: { id: newId(), branchId: s.branch1, registerId: s.register1, lines: [cartons(p, 1)], payments: [{ method: "cash", amount: 90_000 }], total: 110_000 },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect((await s.level(p.id)).onHand).toBe(76);
  });
});

describe("buying", () => {
  const buy = (p: { id: string }, n: number, cost: number, more: object = {}) => ({ productId: p.id, qty: n * 24, cost: Math.round(cost / 24), pack: { unitId: carton, qty: n, cost }, ...more });
  it("the bill is cartons × the carton's price; a piece's cost is rounded once", async () => {
    const p = await s.product({ packs: [{ unitId: carton, factor: 24 }] } as never);
    const g = await s.ok(s.post("/grns", { supplierId: s.supplier, branchId: s.branch1, lines: [buy(p, 1, 10_000)], charges: [] }));
    expect(g).toMatchObject({ total: 10_000, lines: [{ qty: 24, cost: 417, landedCost: 417, pack: { name: "Carton", factor: 24, qty: 1, cost: 10_000 } }] });
    const due = (await s.ok(s.get("/purchases"))).suppliers.find((x: any) => x.id === s.supplier).payable;
    const g2 = await s.ok(s.post("/grns", { supplierId: s.supplier, branchId: s.branch1, lines: [buy(p, 3, 10_000)], charges: [{ label: "Van", amount: 2_000 }] }));
    expect(g2).toMatchObject({ total: 32_000, lines: [{ landedCost: 444 }] }); // 32 000 / 72 = 444.4
    expect((await s.ok(s.get("/purchases"))).suppliers.find((x: any) => x.id === s.supplier).payable - due).toBe(32_000);
    // what was bought on the VAT return is the bill too, not 72 × a rounded piece
    await s.ok(s.put(`/grns/${g2.id}/vat-invoice`, { vatInvoice: { no: newId(), date: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), vat: 29_999, paidByBank: true } }));
    expect((await s.put(`/grns/${g2.id}/vat-invoice`, { vatInvoice: { no: newId(), date: "2026-01-01", vat: 30_000, paidByBank: true } })).status).toBe(400);
  });

  it("an order in cartons is received with the carton it was ordered in", async () => {
    const p = await s.product({ packs: [{ unitId: carton, factor: 24 }] } as never);
    const po = await s.ok(s.post("/purchases", { supplierId: s.supplier, branchId: s.branch1, lines: [buy(p, 2, 10_000)] }));
    expect(po.lines[0]).toMatchObject({ qty: 48, cost: 417, pack: { qty: 2, cost: 10_000, factor: 24 } });
    await s.ok(s.post(`/purchases/${po.id}/status`, { to: "ordered" }));
    const now = (await s.ok(s.get(`/products/${p.id}`))).product;
    await s.ok(s.put(`/products/${p.id}`, s.input({ sku: p.sku, packs: [{ unitId: carton, factor: 12 }] } as never), { "if-match": String(now.version) }));
    const wrong = await s.post("/grns", { supplierId: s.supplier, branchId: s.branch1, lines: [buy(p, 2, 10_000)], charges: [] });
    expect(code(wrong)).toBe("validation_failed"); // without the order a carton holds 12 now
    const g = await s.ok(s.post("/grns", { poId: po.id, supplierId: s.supplier, branchId: s.branch1, lines: [buy(p, 2, 10_000)], charges: [] }));
    expect(g).toMatchObject({ total: 20_000 });
    expect((await s.level(p.id)).onHand).toBe(48);
  });
});

it("an import brings cartons and medicine details", async () => {
  const t = await tillShop(url, await staffClient(url, admin, "owner"), admin);
  const rows = [{ line: 2, nameEn: "Napa", sku: `N-${newId().slice(-6)}`, price: 200, packUnit: "Strip", packQty: 10, packPrice: 1_900, packBarcode: "88001", generic: "Paracetamol", strength: "500 mg", form: "Tablet", manufacturer: "Beximco", prescription: false },
    { line: 3, nameEn: "Bad", sku: `B-${newId().slice(-6)}`, price: 200, packUnit: "Strip" }];
  const job = await t.ok(t.post("/products/import", { fileName: "m.csv", branchId: t.branch1, priceIncludesVat: true, rows }));
  let done: any;
  for (let i = 0; i < 100 && done?.status !== "done"; i++) { done = (await t.get(`/products/imports/${job.id}`)).body; await new Promise((r) => setTimeout(r, 50)); }
  expect(done).toMatchObject({ created: 1, errors: [{ line: 3 }] });
  const p = (await t.ok(t.get("/products?q=paracetamol"))).items[0];
  expect(p).toMatchObject({ nameEn: "Napa", medicine: { generic: "Paracetamol", strength: "500 mg", form: "Tablet", manufacturer: "Beximco", prescription: false }, packs: [{ factor: 10, price: 1_900, barcode: "88001" }] });
});
