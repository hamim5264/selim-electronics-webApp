import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { connect, startApp } from "./setup/helpers.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { tillShop, type Till } from "./setup/till.js";

let app: NestExpressApplication, url: string, admin: pg.Client, s: Till, cashier: Awaited<ReturnType<typeof memberClient>>, manager: Client;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  const staff = await staffClient(url, admin, "owner");
  s = await tillShop(url, staff, admin);
  cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
  manager = await memberClient(url, admin, s.tenantId, "role_manager");
  expect((await manager.send("PUT", s.path("/me/pin"), { pin: "4821" })).status).toBe(204);
});
afterAll(async () => {
  expect(await s.verify()).toMatchObject({ ok: true }); // after everything below, stock still equals its movements
  await admin.end();
  await app.close();
});
const no = (invoice: string) => Number(invoice.slice(-6));
const code = (r: { body: any }) => r.body?.error?.code;

describe("the last units", () => {
  it("50 parallel sales for the last 10: 10 sell, 40 are out of stock, nothing is left, numbers have no gaps", async () => {
    const p = await s.stocked(10);
    const results = await Promise.all(Array.from({ length: 50 }, () => s.sell([s.line(p)])));
    const sold = results.filter((r) => r.status === 201);
    const refused = results.filter((r) => r.status !== 201);
    expect(sold).toHaveLength(10);
    expect(refused.map((r) => `${r.status} ${code(r)}`)).toEqual(Array(40).fill("409 out_of_stock"));
    expect((await s.level(p.id)).onHand).toBe(0);
    const nos = sold.map((r) => no(r.body.sale.invoiceNo)).sort((a, b) => a - b);
    expect(nos).toEqual(nos.map((_, i) => nos[0] + i));
  });

  it("parallel sales of the same two products in opposite order don't deadlock", async () => {
    const [a, b] = [await s.stocked(40), await s.stocked(40)];
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => s.sell(i % 2 ? [s.line(a), s.line(b)] : [s.line(b), s.line(a)])));
    expect(results.map((r) => r.status)).toEqual(Array(30).fill(201));
    expect((await s.level(a.id)).onHand).toBe(10);
  });

  it("one serial can be sold once, however many tills try", async () => {
    const phone = await s.stocked(1, { tracking: "serial", warrantyMonths: 12 }, { serials: ["IMEI-LAST"] });
    const id = (await s.stock()).serials.find((x: any) => x.productId === phone.id).id;
    const results = await Promise.all(Array.from({ length: 6 }, () => s.sell([s.line(phone, 1, { serialIds: [id] })])));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
  });
});

describe("selling", () => {
  it("the same sale sent again is the same sale, with the same key or a new one", async () => {
    const p = await s.stocked(5);
    const b = s.body([s.line(p)]);
    const key = newId();
    const first = await s.post("/sales", b, key);
    expect(first.status).toBe(201);
    const again = await s.post("/sales", b, key);
    expect(again.body).toEqual(first.body);
    expect((await s.post("/sales", b)).body.sale.invoiceNo).toBe(first.body.sale.invoiceNo);
    const together = await Promise.all([s.post("/sales", { ...b, id: "0199aaaa-0000-7000-8000-000000000001" }), s.post("/sales", { ...b, id: "0199aaaa-0000-7000-8000-000000000001" })]);
    expect(new Set(together.map((r) => r.body.sale.id)).size).toBe(1);
    expect((await s.level(p.id)).onHand).toBe(3);
  });

  it("works out VAT, rounding and change itself and refuses another total or price", async () => {
    const p = await s.stocked(10, { price: 10_050, vatRate: 5, priceIncludesVat: false });
    const r = await s.sell([s.line(p)], { total: 10_600, payments: [{ method: "cash", amount: 20_000 }] }); // 100.50 + 5% = 105.53 → ৳106
    expect(r.status).toBe(201);
    expect(r.body.sale).toMatchObject({ subtotal: 10_050, vatTotal: 503, rounding: 47, total: 10_600, payments: [{ method: "cash", amount: 10_600, tendered: 20_000, change: 9_400 }] });
    expect(r.body.stock.levels[0]).toMatchObject({ productId: p.id, onHand: 9 });
    const wrong = await s.sell([s.line(p)], { total: 10_500 });
    expect([wrong.status, code(wrong), wrong.body.error.details.total]).toEqual([409, "price_changed", 10_600]);
    const cheap = await s.sell([s.line(p, 1, { unitPrice: 9_000 })], { total: 9_500 });
    expect(cheap.body.error.details).toEqual({ lines: [{ index: 0, productId: p.id, price: 10_050 }] });
  });

  it("supplementary duty comes before VAT, also when the price includes both", async () => {
    const p = await s.stocked(3, { price: 13_800, vatRate: 15, sdRate: 20, priceIncludesVat: true });
    const r = await s.sell([s.line(p)]);
    expect(r.body.sale).toMatchObject({ sdTotal: 2_000, vatTotal: 1_800, total: 13_800 }); // 100 + 20% SD = 120, + 15% VAT = 138
  });

  it("split payment needs a TrxID; only cash can be more than the total; a method that is off is refused", async () => {
    const p = await s.stocked(10);
    const pay = (payments: object[]) => s.sell([s.line(p)], { total: 15_000, payments });
    expect((await pay([{ method: "cash", amount: 5_000 }, { method: "bkash", amount: 10_000 }])).body.error.message).toMatch(/TrxID/);
    expect((await pay([{ method: "bkash", amount: 20_000, trxId: "BK1" }])).body.error.message).toMatch(/Only cash/);
    expect((await pay([{ method: "cash", amount: 5_000 }])).body.error.message).toMatch(/cover/);
    expect((await pay([{ method: "rocket", amount: 15_000, trxId: "RK1" }])).body.error.message).toMatch(/doesn't take rocket/);
    expect((await pay([{ method: "cash", amount: 5_000 }, { method: "bkash", amount: 10_000, trxId: "BK7Q2" }])).status).toBe(201);
    expect((await s.ok(s.get("/sales?q=BK7Q2"))).items).toHaveLength(1);
  });

  it("an IMEI item needs its own serials, gets its warranty, and leaves the shelf", async () => {
    const phone = await s.stocked(2, { tracking: "serial", warrantyMonths: 12 }, { serials: ["IMEI-A", "IMEI-B"] });
    const other = await s.stocked(1, { tracking: "serial" }, { serials: ["IMEI-C"] });
    const serials = (await s.stock()).serials;
    const id = (n: string) => serials.find((x: any) => x.serial === n).id;
    expect((await s.sell([s.line(phone)])).body.error.message).toMatch(/serial/);
    expect((await s.sell([s.line(phone, 1, { serialIds: [id("IMEI-C")] })])).body.error.message).toMatch(/not in stock/);
    expect((await s.sell([s.line(phone, 2, { serialIds: [id("IMEI-A"), id("IMEI-A")] })])).body.error.message).toMatch(/twice/);
    const r = await s.sell([s.line(phone, 1, { serialIds: [id("IMEI-A")] })]);
    expect(r.body.sale.lines[0]).toMatchObject({ serialNos: ["IMEI-A"] });
    expect(Date.parse(r.body.sale.lines[0].warrantyUntil) - Date.now()).toBeGreaterThan(363 * 86_400_000);
    expect((await s.stock()).serials.map((x: any) => x.serial)).not.toContain("IMEI-A");
    expect((await s.ok(s.get("/sales/lookup?q=IMEI-A")))[0].id).toBe(r.body.sale.id);
    expect(other.id).not.toBe(phone.id);
  });

  it("batches leave first expiry first, never an expired one", async () => {
    const p = await s.stocked(5, { tracking: "batch", price: 12_000 }, { batchNo: "OLD", expiryDate: "2025-01-31" });
    await s.ok(s.grn(p.id, 3, 10_000, { batchNo: "SOON", expiryDate: "2027-02-01" }));
    await s.ok(s.grn(p.id, 9, 10_000, { batchNo: "LATER", expiryDate: "2028-02-01" }));
    const r = await s.sell([s.line(p, 5)]);
    expect(r.body.sale.lines[0].batchAllocations.map((b: any) => [b.batchNo, b.qty])).toEqual([["SOON", 3], ["LATER", 2]]);
    expect((await s.sell([s.line(p, 8)])).body.error).toMatchObject({ code: "out_of_stock", details: { onHand: 7 } });
  });

  it("a bundle takes its parts from the shelf and a service takes nothing", async () => {
    const [bulb, holder] = [await s.stocked(10), await s.stocked(10, { cost: 2_000, price: 3_000 })];
    const kit = await s.product({ kind: "bundle", price: 32_000, bundleItems: [{ productId: bulb.id, qty: 2 }, { productId: holder.id, qty: 1 }] });
    const fitting = await s.product({ kind: "service", price: 10_000, trackStock: false });
    const r = await s.sell([s.line(kit, 2), s.line(fitting)]);
    expect(r.status).toBe(201);
    expect([(await s.level(bulb.id)).onHand, (await s.level(holder.id)).onHand]).toEqual([6, 8]);
    expect(r.body.sale.lines[0].costSnapshot).toBe(22_000);
    expect((await s.sell([s.line(kit, 4)])).body.error.code).toBe("out_of_stock");
    const back = await s.post(`/sales/${r.body.sale.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], refunds: [{ method: "cash", amount: 32_000 }], reason: "Unused", sessionId: s.session1 });
    expect(back.status).toBe(201);
    expect([(await s.level(bulb.id)).onHand, (await s.level(holder.id)).onHand]).toEqual([8, 9]);
  });

  it("the customer's price list and wholesale quantities decide the price", async () => {
    const p = await s.stocked(100);
    const dealer = await s.ok(s.post("/price-lists", { name: `Dealer ${newId()}`, kind: "dealer", prices: { [p.id]: 14_000 } }));
    await s.ok(s.post("/price-lists", { name: `Bulk ${newId()}`, kind: "wholesale", minQty: 10, prices: { [p.id]: 12_000 } }));
    const c = await s.ok(s.post("/customers", { nameEn: "Dealer", phone: "01811000001", priceListId: dealer.id }));
    expect((await s.sell([s.line(p, 1, { unitPrice: 14_000 })], { customerId: c.id })).body.sale.lines[0].priceListId).toBe(dealer.id);
    expect((await s.sell([s.line(p)], { customerId: c.id })).body.error.code).toBe("price_changed");
    expect((await s.sell([s.line(p, 10, { unitPrice: 12_000 })])).status).toBe(201);
  });

  it("the register must be open, in use and at this branch", async () => {
    const p = await s.stocked(5);
    expect((await s.sell([s.line(p)], { registerId: s.register2 })).body.error.code).toBe("not_found");
    const extra = await s.ok(s.post("/registers", { name: "Third", branchId: s.branch1 }));
    const r = await s.sell([s.line(p)], { registerId: extra.id, sessionId: null });
    expect(r.body.error).toMatchObject({ code: "validation_failed", details: { reason: "session_closed" } });
    const without = await s.sell([s.line(p)], { sessionId: null }); // finds the open session itself
    expect(without.body.sale.sessionId).toBe(s.session1);
  });
});

describe("what a cashier may not decide alone", () => {
  const ask = (permission: string, pin = "4821", c: Client = cashier) => c.send("POST", s.path("/approvals"), { permission, pin, reason: "test" });

  it("a discount over the role's limit needs a PIN, and the approval works once", async () => {
    const p = await s.stocked(20);
    const lines = [s.line(p, 1, { discount: { kind: "pct", value: 10 } })];
    const more = { total: 13_500 };
    const refused = await s.sell(lines, more, cashier);
    expect([refused.status, code(refused), refused.body.error.details]).toEqual([409, "approval_required", { permission: "sales.discount.above_limit" }]);
    expect((await s.sell([s.line(p, 1, { discount: { kind: "pct", value: 5 } })], { total: 14_300 }, cashier)).status).toBe(201); // 142.50 → ৳143
    expect((await ask("sales.discount.above_limit", "0000")).status).toBe(400);
    const a = await ask("sales.discount.above_limit");
    expect(a.body.approver).toBe("Test manager");
    const other = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
    expect(code(await s.sell(lines, { ...more, approvalIds: [a.body.id] }, other))).toBe("approval_required"); // it was given to somebody else
    const done = await s.sell(lines, { ...more, approvalIds: [a.body.id] }, cashier);
    expect(done.body.sale.approvedBy).toBe("Test manager");
    expect(code(await s.sell(lines, { ...more, approvalIds: [a.body.id] }, cashier))).toBe("approval_required");
  });

  it("typing a lower price is a discount too, and below cost needs its own approval", async () => {
    const p = await s.stocked(20, { minPrice: 12_000 });
    const at = (unitPrice: number, approvalIds: string[] = []) => s.sell([s.line(p, 1, { unitPrice, priceOverride: true })], { approvalIds }, cashier);
    expect((await at(14_500)).status).toBe(201);
    expect((await at(13_000)).body.error.details.permission).toBe("sales.discount.above_limit");
    const d = (await ask("sales.discount.above_limit")).body.id, m = (await ask("sales.price.below_min")).body.id;
    expect((await at(11_000, [d])).body.error.details.permission).toBe("sales.price.below_min");
    expect((await at(11_000, [d, m])).status).toBe(201); // the refused try gave the first approval back
  });

  it("five wrong PINs and the asker waits", async () => {
    const c = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
    for (let i = 0; i < 5; i++) expect((await ask("sales.void", "9999", c)).status).toBe(400);
    expect((await ask("sales.void", "4821", c)).status).toBe(429);
  });

  it("a cashier sees only their own sales, no costs, and no other branch", async () => {
    const mine = await s.sell([s.line(await s.stocked(3))], {}, cashier);
    expect(mine.body.sale.lines[0].costSnapshot).toBeNull();
    const list = (await cashier.get(s.path("/sales?limit=200"))).body;
    expect(new Set(list.items.map((x: any) => x.cashierName))).toEqual(new Set(["Test cashier"]));
    expect(list.summary.count).toBe(list.items.filter((x: any) => x.status !== "void").length);
    const p2 = await s.product();
    await s.ok(s.grn(p2.id, 3, 10_000, {}, [], s.branch2));
    const there = await s.sell([s.line(p2)], { branchId: s.branch2, registerId: s.register2, sessionId: s.session2 });
    expect(there.body.sale.invoiceNo).toMatch(/^BR2-\d{4}-000001$/);
    expect((await cashier.get(s.path(`/sales/${there.body.sale.id}`))).status).toBe(404);
    expect((await s.sell([s.line(p2)], { branchId: s.branch2, registerId: s.register2, sessionId: s.session2 }, cashier)).status).toBe(403);
  });
});

describe("returns, exchanges and voids", () => {
  const giveBack = (id: string, qty: number, amount: number, more: object = {}, c: Client = s.owner) =>
    s.post(`/sales/${id}/returns`, { lines: [{ index: 0, qty, restock: true }], refunds: [{ method: "cash", amount }], reason: "Wrong size", sessionId: s.session1, ...more }, newId(), c);

  it("a part return refunds and restocks; more than was bought is refused; the parts add up to the whole", async () => {
    const p = await s.stocked(5, { price: 10_000, cost: 5_000 });
    const sale = (await s.sell([s.line(p, 3, { discount: { kind: "fixed", value: 100 } })], { total: 29_900 })).body.sale; // a third of 299.00 isn't whole paisa
    const refunds = [];
    for (let i = 0; i < 3; i++) {
      const want = [9_967, 9_966, 9_967][i];
      const r = await giveBack(sale.id, 1, want);
      expect(r.status).toBe(201);
      refunds.push(r.body.ret.total);
      expect(r.body.sale.status).toBe(i < 2 ? "partially_returned" : "returned");
      expect(r.body.ret.number).toMatch(/^CN1-\d{4}-\d{6}$/);
    }
    expect(refunds.reduce((a, b) => a + b)).toBe(29_900);
    expect((await s.level(p.id)).onHand).toBe(5);
    expect((await giveBack(sale.id, 1, 9_967)).body.error.details.reason).toBe("sale_closed");
  });

  it("parallel returns of the same item can't give the money back twice", async () => {
    const p = await s.stocked(5);
    const sale = (await s.sell([s.line(p, 1)])).body.sale;
    const all = await Promise.all(Array.from({ length: 5 }, () => giveBack(sale.id, 1, 15_000)));
    expect(all.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await s.level(p.id)).onHand).toBe(5);
  });

  it("damaged goods don't go back on the shelf; a serial is named and becomes defective", async () => {
    const phone = await s.stocked(1, { tracking: "serial" }, { serials: ["IMEI-R"] });
    const id = (await s.stock()).serials.find((x: any) => x.serial === "IMEI-R").id;
    const sale = (await s.sell([s.line(phone, 1, { serialIds: [id] })])).body.sale;
    expect((await giveBack(sale.id, 1, 15_000)).body.error.message).toMatch(/Pick which serial/);
    expect((await giveBack(sale.id, 1, 15_000, { lines: [{ index: 0, qty: 1, restock: false, serialIds: [id] }] })).status).toBe(201);
    expect((await s.level(phone.id)).onHand).toBe(0);
    expect((await admin.query("select status from serials where id = $1", [id])).rows[0].status).toBe("defective");
  });

  it("batches go back where they came from, once", async () => {
    const p = await s.stocked(2, { tracking: "batch" }, { batchNo: "A", expiryDate: "2027-01-01" });
    await s.ok(s.grn(p.id, 5, 10_000, { batchNo: "B", expiryDate: "2028-01-01" }));
    const sale = (await s.sell([s.line(p, 4)])).body.sale; // A 2, B 2
    for (let i = 0; i < 4; i++) expect((await giveBack(sale.id, 1, 15_000)).status).toBe(201);
    const left = Object.fromEntries((await s.stock()).batches.filter((b: any) => b.productId === p.id).map((b: any) => [b.batchNo, b.qty]));
    expect(left).toEqual({ A: 2, B: 5 });
  });

  it("after the return window it needs an approval", async () => {
    const p = await s.stocked(5);
    const sale = (await s.sell([s.line(p)], {}, cashier)).body.sale;
    await admin.query("update sales set sold_at = now() - interval '10 days' where id = $1", [sale.id]);
    const refused = await giveBack(sale.id, 1, 15_000, {}, cashier);
    expect([code(refused), refused.body.error.details.permission]).toEqual(["approval_required", "sales.return.after_window"]);
    const a = (await cashier.send("POST", s.path("/approvals"), { permission: "sales.return.after_window", pin: "4821" })).body.id;
    expect((await giveBack(sale.id, 1, 15_000, { approvalIds: [a] }, cashier)).body.ret.approvedBy).toBe("Test manager");
  });

  it("an exchange costs only the difference, in one step", async () => {
    const [p, q] = [await s.stocked(5), await s.stocked(5, { price: 20_000 })];
    const sale = (await s.sell([s.line(p)])).body.sale;
    const swap = (more: object = {}, line = s.line(q), pay = 5_000) => s.post(`/sales/${sale.id}/exchange`, {
      lines: [{ index: 0, qty: 1, restock: true }], reason: "Bigger one", sessionId: s.session1,
      sale: { id: newId(), branchId: s.branch1, registerId: s.register1, lines: [line], payments: pay ? [{ method: "cash", amount: pay }] : [], total: line.unitPrice * line.qty, ...more },
    });
    const short = await swap({}, s.line(q, 9), 165_000);
    expect(code(short)).toBe("out_of_stock");
    expect((await s.level(p.id)).onHand).toBe(4); // nothing of the failed exchange stayed
    const r = await swap();
    expect(r.status).toBe(201);
    expect(r.body.sale).toMatchObject({ exchangeOf: sale.id, total: 20_000, payments: [{ method: "exchange", amount: 15_000 }, { method: "cash", amount: 5_000 }] });
    expect(r.body.ret).toMatchObject({ exchangeSaleId: r.body.sale.id, refunds: [{ method: "exchange", amount: 15_000 }] });
    expect([(await s.level(p.id)).onHand, (await s.level(q.id)).onHand]).toEqual([5, 4]);
    expect((await s.post(`/sales/${r.body.sale.id}/void`, { reason: "Made a mistake", sessionId: s.session1 })).body.error.message).toMatch(/exchange/);
    expect((await s.ok(s.get(`/sales/${r.body.sale.id}`))).exchangeFrom).toEqual({ id: sale.id, invoiceNo: sale.invoiceNo });
    expect((await s.ok(s.get(`/sales/${sale.id}`))).exchangeSales).toEqual([{ id: r.body.sale.id, invoiceNo: r.body.sale.invoiceNo }]);
  });

  it("the last one can be swapped for itself, and money left over is given back", async () => {
    const [p, q] = [await s.stocked(1), await s.stocked(3, { price: 12_000 })];
    const sale = (await s.sell([s.line(p)])).body.sale;
    const r = await s.post(`/sales/${sale.id}/exchange`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "Same again", sessionId: s.session1, sale: { id: newId(), branchId: s.branch1, registerId: s.register1, lines: [s.line(p)], payments: [], total: 15_000 } });
    expect(r.status).toBe(201);
    const down = await s.post(`/sales/${r.body.sale.id}/exchange`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "Cheaper", sessionId: s.session1, refundMethod: "cash", sale: { id: newId(), branchId: s.branch1, registerId: s.register1, lines: [s.line(q)], payments: [], total: 12_000 } });
    expect(down.body.ret.refunds).toEqual([{ method: "exchange", amount: 12_000 }, { method: "cash", amount: 3_000 }]);
  });

  it("a void undoes stock, serials and money, once, and needs the permission", async () => {
    const phone = await s.stocked(2, { tracking: "serial" }, { serials: ["IMEI-V1", "IMEI-V2"] });
    const id = (await s.stock()).serials.find((x: any) => x.serial === "IMEI-V1").id;
    const sale = (await s.sell([s.line(phone, 1, { serialIds: [id] })], {}, cashier)).body.sale;
    const undo = (c: Client, approvalIds: string[] = []) => s.post(`/sales/${sale.id}/void`, { reason: "Entered twice", sessionId: s.session1, approvalIds }, newId(), c);
    expect(code(await undo(cashier))).toBe("approval_required");
    const all = await Promise.all([undo(manager), undo(manager), undo(s.owner)]);
    expect(all.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await s.level(phone.id)).onHand).toBe(2);
    expect((await s.stock()).serials.map((x: any) => x.serial)).toContain("IMEI-V1");
    const d = await s.ok(s.get(`/sales/${sale.id}`));
    expect(d.sale).toMatchObject({ status: "void", voidReason: "Entered twice", voidSessionId: s.session1 });
  });
});

describe("offline sales", () => {
  const offline = (p: any, seq: number, more: Record<string, unknown> = {}) => s.body([s.line(p, 1, { tax: { vatRate: p.vatRate, sdRate: p.sdRate, inclusive: p.priceIncludesVat }, ...(more.line as object) })], {
    offline: { receiptNo: `R1-${String(seq).padStart(4, "0")}`, soldAt: new Date(Date.now() - 3_600_000).toISOString(), cashierId: cashier.userId, rounding: 1, ...(more.offline as object) }, ...(more.body as object),
  });

  it("sent three times at once it is one sale, with the receipt number and time of the till", async () => {
    const p = await s.stocked(5);
    const b = offline(p, 1);
    const key = newId();
    const sent = await Promise.all([s.post("/sales", b, key), s.post("/sales", b, key), s.post("/sales", b, key)]);
    for (const r of sent) expect([201, 409]).toContain(r.status); // 409 = still being processed; the outbox tries again
    const again = await s.post("/sales", b, key);
    expect(again.body.sale).toMatchObject({ receiptNo: "R1-0001", cashierName: "Test cashier", flags: [], createdAt: b.offline && (b.offline as any).soldAt });
    expect((await s.level(p.id)).onHand).toBe(4);
    expect((await s.ok(s.get("/sales?q=R1-0001"))).items).toHaveLength(1);
  });

  it("gets the receipt number when the till never saw the answer to an ordinary sale", async () => {
    const p = await s.stocked(5);
    const b = offline(p, 11);
    const { offline: info, ...plain } = b;
    const first = await s.ok(s.post("/sales", { ...plain, lines: [s.line(p)] }, newId()));
    expect(first.sale.receiptNo).toBeNull();
    const late = await s.ok(s.post("/sales", { ...plain, offline: info }, newId()));
    expect(late.sale).toMatchObject({ id: first.sale.id, invoiceNo: first.sale.invoiceNo, receiptNo: "R1-0011", flags: [] });
    expect((await s.level(p.id)).onHand).toBe(4);
  });

  it("is kept when the stock ran out, the price changed or the serial is gone, and flagged for a look", async () => {
    const p = await s.stocked(1);
    await s.ok(s.sell([s.line(p)]));
    const low = await s.post("/sales", offline(p, 2));
    expect([low.status, low.body.sale.flags]).toEqual([201, ["stock"]]);
    expect((await s.level(p.id)).onHand).toBe(-1);
    const q = await s.stocked(5);
    await s.ok(s.put(`/products/${q.id}`, { ...s.input({ sku: q.sku, price: 18_000, vatRate: 15 }), online: { published: false, slug: q.online.slug } }, { "if-match": String(q.version) }));
    const old = await s.post("/sales", offline(q, 3));
    expect(old.body.sale).toMatchObject({ flags: ["price"], total: 15_000, vatTotal: 714 }); // 5% inside ৳150, as the receipt said
    const phone = await s.stocked(1, { tracking: "serial" }, { serials: ["IMEI-O"] });
    const id = (await s.stock()).serials.find((x: any) => x.serial === "IMEI-O").id;
    await s.ok(s.sell([s.line(phone, 1, { serialIds: [id] })]));
    const gone = await s.post("/sales", offline(phone, 4, { line: { serialIds: [id] } }));
    expect(gone.body.sale.flags).toEqual(["stock", "serial"]);
    const flagged = await s.ok(s.get("/sales?flagged=true"));
    expect(flagged.items.map((x: any) => x.receiptNo)).toEqual(expect.arrayContaining(["R1-0002", "R1-0003", "R1-0004"]));
    expect((await s.ok(s.post(`/sales/${gone.body.sale.id}/review`))).flags).toEqual([]);
    expect((await cashier.send("POST", s.path(`/sales/${old.body.sale.id}/review`), {})).status).toBe(403);
    for (const x of [p, phone]) await s.ok(s.post("/stock/adjustments", { branchId: s.branch1, reason: "found", lines: [{ productId: x.id, qty: 1 }] })).catch(() => undefined);
  });

  it("a batch item sold past its stock keeps the batches right", async () => {
    const p = await s.stocked(2, { tracking: "batch" }, { batchNo: "Z", expiryDate: "2027-01-01" });
    const b = offline(p, 5);
    (b.lines as any)[0].qty = 5;
    const r = await s.post("/sales", { ...b, total: 75_000, payments: [{ method: "cash", amount: 75_000 }] });
    expect(r.body.sale.lines[0].batchAllocations).toMatchObject([{ batchNo: "Z", qty: 2 }]);
    expect((await s.level(p.id)).onHand).toBe(-3);
    expect((await s.verify()).ok).toBe(true);
  });

  it("goes into the open drawer when its own session was closed meanwhile", async () => {
    const p = await s.stocked(5);
    const reg = (await s.ok(s.post("/registers", { name: "Offline counter", branchId: s.branch1 }))).id;
    const first = await s.open(reg, 0);
    await s.ok(s.post(`/register-sessions/${first}/close`, { counted: 0 }));
    const nobody = await s.post("/sales", offline(p, 6, { body: { registerId: reg, sessionId: first } }));
    expect(nobody.body.sale).toMatchObject({ flags: ["session"], sessionId: null });
    const second = await s.open(reg, 0);
    const r = await s.post("/sales", offline(p, 7, { body: { registerId: reg, sessionId: first } }));
    expect(r.body.sale).toMatchObject({ flags: ["session"], sessionId: second });
    expect((await s.summary(first)).salesCount).toBe(0);
  });
});

describe("the list, the receipt and the till's data", () => {
  it("pages through every sale once and adds up what matches", async () => {
    const seen: string[] = [];
    let cursor: string | null = null, summary: any;
    do {
      const page: any = await s.ok(s.get(`/sales?limit=7${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`));
      summary ??= page.summary;
      seen.push(...page.items.map((x: any) => x.id));
      cursor = page.nextCursor;
    } while (cursor);
    const { rows } = await admin.query("select count(*)::int as n, count(*) filter (where status <> 'void')::int as live, sum(total) filter (where status <> 'void')::int as total from sales where tenant_id = $1", [s.tenantId]);
    expect([new Set(seen).size, seen.length]).toEqual([rows[0].n, rows[0].n]);
    expect(summary).toMatchObject({ count: rows[0].live, total: rows[0].total });
    expect((await s.get("/sales?cursor=nonsense")).status).toBe(400);
  });

  it("the receipt keeps the template the sale was made with", async () => {
    const set = await s.ok(s.get("/settings"));
    const { version: _, ...x } = set.receipts.value.receiptX;
    await s.ok(s.put("/settings/receipts", { receipt: { ...set.receipts.value.receipt, footer: "First" }, receiptX: x }, { "if-match": "0" }));
    const sale = (await s.sell([s.line(await s.stocked(1))])).body.sale;
    await s.ok(s.put("/settings/receipts", { receipt: { ...set.receipts.value.receipt, footer: "Second" }, receiptX: x }, { "if-match": "1" }));
    expect((await s.put("/settings/receipts", { receipt: set.receipts.value.receipt, receiptX: x }, { "if-match": "1" })).body.error.code).toBe("version_conflict");
    const r = await s.ok(s.get(`/sales/${sale.id}/receipt`));
    expect([r.template.receipt.footer, r.registerName, r.business.nameEn]).toEqual(["First", "Counter 1", "Test Shop"]);
  });

  it("bootstrap sends everything once, then only changes", async () => {
    const all = (await cashier.get(s.path("/pos/bootstrap"))).body;
    expect(all).toMatchObject({ full: true, settings: { selling: { value: { returnWindowDays: 7 } } } });
    expect(all.products.length).toBeGreaterThan(10);
    expect(all.sessions.map((x: any) => x.id)).toContain(s.session1);
    expect(all.sessions[0].expected).toBeNull(); // a cashier closes blind
    expect(all.products[0].cost).toBeNull();
    expect(all.receipts[s.register1]).toBeGreaterThan(0); // sold offline above
    await admin.query("update products set updated_at = now() - interval '1 day' where tenant_id = $1", [s.tenantId]);
    await admin.query("update stock_levels set updated_at = now() - interval '1 day' where tenant_id = $1", [s.tenantId]);
    const p = await s.stocked(2);
    await s.ok(s.sell([s.line(p)]));
    const next = (await cashier.get(s.path(`/pos/bootstrap?since=${all.at}`))).body;
    expect(next.full).toBe(false);
    expect(next.products.map((x: any) => x.id)).toEqual([p.id]);
    expect(next.stock.levels).toMatchObject([{ productId: p.id, onHand: 1 }]);
  });
});
