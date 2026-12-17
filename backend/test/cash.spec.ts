import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { connect, startApp } from "./setup/helpers.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { tillShop, type Till } from "./setup/till.js";

let app: NestExpressApplication, url: string, admin: pg.Client, s: Till, cashier: Client;
beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  s = await tillShop(url, await staffClient(url, admin, "owner"), admin);
  cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
});
afterAll(async () => {
  await admin.end();
  await app.close();
});

describe("register sessions", () => {
  it("open → sale → return → void → cash out → close: the Z-report is the prototype's", async () => {
    const reg = (await s.ok(s.post("/registers", { name: "Z", branchId: s.branch1 }))).id;
    const bad = await s.post("/register-sessions", { registerId: reg, float: 100, floatDenoms: { "1000": 2 } });
    expect(bad.status).toBe(400);
    const opened = await s.ok(s.post("/register-sessions", { registerId: reg, float: 350_000, floatDenoms: { "1000": 2, "500": 2, "100": 5 } }));
    expect(opened.number).toMatch(/^Z1-\d{4}-\d{5}$/);
    const at = { registerId: reg, sessionId: opened.id };
    const p = await s.stocked(20, { price: 10_500 }); // 5% VAT inside: 5.00
    await s.ok(s.sell([s.line(p, 2)], { ...at, total: 21_000, payments: [{ method: "cash", amount: 30_000 }] }));
    await s.ok(s.sell([s.line(p)], { ...at, total: 10_500, payments: [{ method: "cash", amount: 500 }, { method: "bkash", amount: 10_000, trxId: "X1" }] }));
    const third = (await s.ok(s.sell([s.line(p, 1, { discount: { kind: "fixed", value: 500 } })], { ...at, total: 10_000 }))).sale;
    const fourth = (await s.ok(s.sell([s.line(p)], { ...at, total: 10_500 }))).sale;
    await s.ok(s.post(`/sales/${third.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], refunds: [{ method: "cash", amount: 10_000 }], reason: "Returned", sessionId: opened.id }));
    await s.ok(s.post(`/sales/${fourth.id}/void`, { reason: "Entered twice", sessionId: opened.id }));
    const out = (amount: number, more = {}) => s.post(`/register-sessions/${opened.id}/cash`, { kind: "cash_out", reason: "bank_deposit", amount, ...more });
    expect((await out(9_999_999)).body.error.message).toMatch(/should have only/);
    expect((await out(100, { reason: "other" })).status).toBe(400);
    await s.ok(out(100_000));
    await s.ok(s.post(`/register-sessions/${opened.id}/cash`, { kind: "cash_in", reason: "change_float", amount: 5_000 }));
    const expected = 350_000 + 21_000 + 500 + 10_000 + 10_500 - 10_000 - 10_500 - 100_000 + 5_000;
    expect(await s.summary(opened.id)).toMatchObject({
      expected, cashSales: 42_000, cashRefunds: 10_000, voidRefunds: 10_500, salesCount: 3, salesTotal: 41_500, returnsCount: 1, returnsTotal: 10_000, discounts: 500, vat: 1_976, voids: 10_500, voidsCount: 1,
      byTender: { cash: 42_000, bkash: 10_000 }, cashIn: 5_000, cashOut: 100_000,
    });
    const close = (counted: number, note?: string) => s.post(`/register-sessions/${opened.id}/close`, { counted, note });
    expect((await close(expected - 20_000)).body.error.message).toMatch(/reason/);
    const z = await s.ok(close(expected - 20_000, "Gave wrong change"));
    expect(z).toMatchObject({ status: "closed", expected, variance: -20_000, summary: { expected } });
    expect((await s.sell([s.line(p)], { ...at, total: 10_500 })).body.error.details.reason).toBe("session_closed");
    expect((await close(expected, "Again")).body.error.details.reason).toBe("session_closed");
  });

  it("a void of yesterday's sale leaves yesterday's Z-report alone and comes out of today's drawer", async () => {
    const reg = (await s.ok(s.post("/registers", { name: "Days", branchId: s.branch1 }))).id;
    const p = await s.stocked(5);
    const first = await s.open(reg, 0);
    const sale = (await s.ok(s.sell([s.line(p)], { registerId: reg, sessionId: first }))).sale;
    await s.ok(s.post(`/register-sessions/${first}/close`, { counted: 15_000 }));
    const second = await s.open(reg, 20_000);
    await s.ok(s.post(`/sales/${sale.id}/void`, { reason: "Wrong customer", sessionId: second }));
    expect((await s.summary(first))).toMatchObject({ expected: 15_000, voids: 0 });
    expect((await s.summary(second))).toMatchObject({ expected: 5_000, voidRefunds: 15_000, salesCount: 0 });
    expect((await s.post(`/sales/${sale.id}/void`, { reason: "Wrong customer", sessionId: null })).status).toBe(400);
  });

  it("one open session per register, also when two people press Open together", async () => {
    const reg = (await s.ok(s.post("/registers", { name: "Twice", branchId: s.branch1 }))).id;
    const all = await Promise.all(Array.from({ length: 4 }, () => s.post("/register-sessions", { registerId: reg, float: 0 })));
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect((await s.post(`/registers/${reg}/archive`, { archived: true })).body.error.message).toMatch(/Close/);
  });

  it("sales racing with the close are all in the Z-report or refused", async () => {
    const reg = (await s.ok(s.post("/registers", { name: "Race", branchId: s.branch1 }))).id;
    const id = await s.open(reg, 0);
    const p = await s.stocked(30);
    const sales = Array.from({ length: 12 }, () => s.sell([s.line(p)], { registerId: reg, sessionId: id }));
    const [closed, ...rest] = await Promise.all([s.post(`/register-sessions/${id}/close`, { counted: 0, note: "Counting race" }), ...sales]);
    const made = rest.filter((r) => r.status === 201).length;
    expect(closed.body.summary.salesCount).toBe(made);
    expect(closed.body.expected).toBe(made * 15_000);
  });

  it("parallel withdrawals can't take out more than is there", async () => {
    const reg = (await s.ok(s.post("/registers", { name: "Out", branchId: s.branch1 }))).id;
    const id = await s.open(reg, 10_000);
    const all = await Promise.all(Array.from({ length: 4 }, () => s.post(`/register-sessions/${id}/cash`, { kind: "cash_out", reason: "bank_deposit", amount: 6_000 })));
    expect(all.filter((r) => r.status === 201)).toHaveLength(1);
  });

  it("a cashier closes blind and never sees what the drawer should hold", async () => {
    const reg = (await s.ok(s.post("/registers", { name: "Blind", branchId: s.branch1 }))).id;
    const id = await s.open(reg, 50_000, cashier);
    expect((await cashier.get(s.path(`/register-sessions/${id}`))).body).toMatchObject({ expected: null, summary: null });
    const z = await s.post(`/register-sessions/${id}/close`, { counted: 10_000 }, newId(), cashier);
    expect(z.body).toMatchObject({ status: "closed", expected: null, variance: null });
    expect((await s.ok(s.get(`/register-sessions/${id}`)))).toMatchObject({ expected: 50_000, variance: -40_000 });
  });
});

describe("registers, customers and settings", () => {
  it("registers count toward the plan and keep their number", async () => {
    const t = await tillShop(url, await staffClient(url, admin, "owner"), admin, "plan_enterprise");
    await admin.query("insert into tenant_overrides (id, tenant_id, kind, key, value, reason, created_by) values ($1, $2, 'limit', 'limit.registers', '3', 'test', $3)", [newId(), t.tenantId, newId()]);
    const make = (name: string) => t.post("/registers", { name, branchId: t.branch1 });
    const together = await Promise.all([make("A"), make("B"), make("C")]);
    expect(together.map((r) => r.status).sort()).toEqual([201, 403, 403]);
    const third = together.find((r) => r.status === 201)!.body;
    expect(third.no).toBe(3);
    await t.ok(t.post(`/registers/${third.id}/archive`, { archived: true }));
    expect((await t.ok(make("D"))).no).toBe(4);
    expect((await t.ok(t.get("/context"))).registers.map((r: any) => r.no)).toEqual([1, 2, 4]);
  });

  it("customers: one per phone, searchable, with what they bought", async () => {
    const c = await s.ok(s.post("/customers", { nameEn: "Rahim Uddin", nameBn: "রহিম উদ্দিন", phone: "01711-222333", email: "" }, newId(), cashier));
    expect(c.phone).toBe("+8801711222333");
    expect((await s.post("/customers", { nameEn: "Other", phone: "+8801711222333" })).body.error.code).toBe("already_exists");
    expect((await s.post("/customers", { nameEn: "Other", phone: "12345" })).status).toBe(400);
    const p = await s.stocked(5);
    const sale = (await s.ok(s.sell([s.line(p, 2)], { customerId: c.id }))).sale;
    await s.ok(s.post(`/sales/${sale.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], refunds: [{ method: "bkash", amount: 15_000, trxId: "B" }], reason: "Too many" }));
    for (const q of ["০১৭১১২২২", "rahim", "রহিম"]) expect((await s.ok(s.get(`/customers?q=${encodeURIComponent(q)}`))).items[0]).toMatchObject({ id: c.id, stats: { salesCount: 1, spent: 15_000 } });
    expect((await cashier.send("PUT", s.path(`/customers/${c.id}`), { nameEn: "X", phone: "01711222333" })).status).toBe(403);
    await s.ok(s.post(`/customers/${c.id}/archive`, { archived: true }));
    expect((await s.ok(s.get("/customers?q=rahim"))).items).toEqual([]);
    expect((await s.ok(s.post("/customers", { nameEn: "Rahim again", phone: "01711222333" }))).id).toBe(c.id);
    const log = await admin.query("select details::text as d from audit_log where tenant_id = $1 and target = $2", [s.tenantId, `customer:${c.id}`]);
    expect(log.rows.map((r) => r.d).join()).not.toMatch(/Rahim|222333/);
  });

  it("settings: a VAT change needs its date and BIN, and only people who manage settings save", async () => {
    const tax = (await s.ok(s.get("/settings"))).tax.value;
    const { history: _, ...extra } = tax.tax;
    const body = { vat: { status: "vat", bin: "1234567890123", pricesIncludeVat: true, defaultRate: 15 }, tax: extra, buyerInfoThreshold: tax.buyerInfoThreshold };
    const save = (b: object, v = "0") => s.put("/settings/tax", b, { "if-match": v });
    expect((await save({ ...body, vat: { ...body.vat, bin: "1" } })).status).toBe(400);
    expect((await save(body)).body.error.message).toMatch(/date/);
    const done = await s.ok(save({ ...body, effectiveFrom: "2026-12-01T00:00:00.000Z" }));
    expect(done.tax).toMatchObject({ version: 1, value: { tax: { history: [{ status: "none" }, { status: "vat", from: "2026-12-01T00:00:00.000Z" }] } } });
    expect((await cashier.send("PUT", s.path("/settings/tax"), body, { "if-match": "1" })).status).toBe(403);
    expect((await cashier.get(s.path("/settings"))).body.tax.value.vat.status).toBe("vat");
    expect((await s.put("/settings/nothing", {}, { "if-match": "0" })).status).toBe(404);
  });

  it("stock below zero sells only when the shop allows it", async () => {
    const p = await s.stocked(1);
    expect((await s.sell([s.line(p, 2)])).body.error.code).toBe("out_of_stock");
    const v = (await s.ok(s.get("/settings"))).selling;
    await s.ok(s.put("/settings/selling", { ...v.value, allowNegativeStock: true }, { "if-match": String(v.version) }));
    expect((await s.ok(s.sell([s.line(p, 2)]))).sale.flags).toEqual([]);
    expect((await s.level(p.id)).onHand).toBe(-1);
    await s.ok(s.grn(p.id, 5, 10_000));
    expect((await s.level(p.id)).onHand).toBe(4);
  });
});
