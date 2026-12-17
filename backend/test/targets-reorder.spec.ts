// Sales targets, commission in the payroll, and what to buy next.
import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { approvedShop, memberClient, staffClient, type Client } from "./setup/shop.js";

const month = (back = 0) => { const d = new Date(Date.now() + 6 * 3_600_000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7); };
let app: NestExpressApplication, url: string, admin: pg.Client, staff: Client, s: MoneyShop, seller: Client & { memberId: string };
beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await moneyShop(url, staff, admin);
  seller = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
});
afterAll(async () => {
  await admin.end();
  await app.close();
});
const as = (c: Client, method: string, path: string, body?: unknown) => c.send(method, s.path(path), body, { "idempotency-key": newId() });
const rule = (more: object = {}) => ({ memberId: seller.memberId, month: month(), target: 50_000, base: "sales", rate: 5, aboveOnly: false, inPayroll: true, ...more });
const row = async (m = month(), c: Client = s.owner) => (await s.ok(c.get(s.path(`/staff-targets?month=${m}`)))).rows.find((r: any) => r.memberId === seller.memberId);

describe("targets and commission", () => {
  it("live from sales less returns, without VAT; a return counts against who sold it", async () => {
    const p = await s.stocked(20, { price: 11_500, vatRate: 15, priceIncludesVat: true, cost: 6_000 });
    const { sale } = await s.ok(s.sell([s.line(p, 4)], {}, seller));
    await s.ok(as(s.owner, "PUT", "/staff-targets", rule()));
    expect(await row()).toMatchObject({ sales: 40_000, profit: 16_000, invoices: 1, commission: 2_000, pct: 80, rule: { target: 50_000, rate: 5, since: month() } });
    await s.ok(s.post(`/sales/${sale.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], refunds: [{ method: "cash", amount: 11_500 }], reason: "Returned", sessionId: s.session1 }));
    const gone = (await s.ok(s.sell([s.line(p)], {}, seller))).sale;
    await s.ok(s.post(`/sales/${gone.id}/void`, { reason: "Entered twice", sessionId: s.session1 }));
    expect(await row()).toMatchObject({ sales: 30_000, returned: 10_000, profit: 12_000, commission: 1_500, pct: 60 });
    await s.ok(as(s.owner, "PUT", "/staff-targets", rule({ target: 20_000, base: "profit", rate: 10, aboveOnly: true })));
    expect((await row()).commission).toBe(400); // a third of the sales went over the target: 10% of a third of 120.00
    const mine = await s.ok(seller.get(s.path("/me/target")));
    expect(mine.row).toMatchObject({ memberId: seller.memberId, sales: 30_000, commission: 400, profit: null });
  });

  it("who may: not the seller, not one's own, not in a small plan, not another shop's people", async () => {
    expect((await as(seller, "PUT", "/staff-targets", rule())).status).toBe(403);
    expect((await seller.get(s.path("/staff-targets"))).status).toBe(403);
    const manager = await memberClient(url, admin, s.tenantId, "role_manager");
    expect((await as(manager, "PUT", "/staff-targets", rule({ memberId: manager.memberId }))).status).toBe(403);
    const other = await approvedShop(url, staff, "plan_enterprise");
    expect((await other.owner.send("PUT", `/t/${other.slug}/staff-targets`, rule(), {})).status).toBe(404);
    const small = await approvedShop(url, staff, "plan_lite");
    expect(codeOf(await small.owner.send("PUT", `/t/${small.slug}/staff-targets`, rule(), {}))).toBe("feature_locked");
  });

  it("payroll pays last month's commission once, and the rule is closed with it", async () => {
    const p = await s.stocked(20, { price: 100_000, vatRate: 0 }), last = month(1), at = `${last}-10T10:00:00+06:00`;
    const { sale } = await s.ok(s.sell([s.line(p, 3)], {}, seller));
    await admin.query("update sales set sold_at = $2 where id = $1", [sale.id, at]);
    await s.ok(as(s.owner, "PUT", "/staff-targets", rule({ month: last, target: 100_000, rate: 2 })));
    const run = await s.ok(as(s.owner, "POST", "/hr/payroll", { month: last })); // nobody has a salary: the commission alone makes a line
    const line = run.lines.find((l: any) => l.memberId === seller.memberId);
    expect(line).toMatchObject({ base: 0, gross: 6_000, net: 6_000 });
    expect(line.earnings).toContainEqual({ label: `Sales commission (${last})`, amount: 6_000, kind: "commission", n: Number(last.replace("-", "")) });
    await s.ok(as(s.owner, "POST", `/hr/payroll/${run.id}/final`, {}).then((r) => (r.status === 404 ? as(s.owner, "POST", `/hr/payroll/${run.id}/finalise`, {}) : r)));
    expect((await as(s.owner, "PUT", "/staff-targets", rule({ month: last, rate: 50 }))).body.error.details.reason).toBe("month_closed");
    // a sale of last month that came in late: the next payroll pays only the difference
    const late = (await s.ok(s.sell([s.line(p)], {}, seller))).sale;
    await admin.query("update sales set sold_at = $2 where id = $1", [late.id, at]);
    const next = await s.ok(as(s.owner, "POST", "/hr/payroll", { month: month() }));
    const items = next.lines.find((l: any) => l.memberId === seller.memberId).earnings.filter((e: any) => e.kind === "commission");
    expect(items).toEqual([{ label: `Sales commission (${last})`, amount: 2_000, kind: "commission", n: Number(last.replace("-", "")) }]);
  });
});

describe("what to buy", () => {
  const list = async (q = "") => (await s.ok(s.get(`/reorder?branchId=${s.branch1}&window=30&days=30${q}`))).items as any[];
  it("speed over the days there was stock, less what is here and on its way", async () => {
    const p = await s.stocked(10, { nameEn: "Fan", vatRate: 0 }), base = new Date(Date.now() - 9 * 86_400_000).toISOString();
    await admin.query("update products set created_at = $2 where id = $1", [p.id, base]);
    await admin.query("update stock_movements set at = $2 where product_id = $1", [p.id, base]);
    await s.ok(s.sell([s.line(p, 5)]));
    const x = (await list()).find((i) => i.productId === p.id);
    expect(x).toMatchObject({ name: "Fan", supplierId: s.supplier, cost: 10_000, onHand: 5, onOrder: 0, sold: 5, daysOut: 0, perDay: 0.5, daysLeft: 10, suggested: 10 });
    const other = (await s.ok(s.post("/suppliers", { name: "RFL", phone: "01711000001" }))).id, q = await s.stocked(1, { nameEn: "Lamp", vatRate: 0 });
    const body = { branchId: s.branch1, orders: [{ supplierId: s.supplier, lines: [{ productId: p.id, qty: 10, cost: 10_000 }] }, { supplierId: other, lines: [{ productId: q.id, qty: 3, cost: 9_000 }] }] };
    const key = newId(), [a, b] = [await s.post("/reorder/orders", body, key), await s.post("/reorder/orders", body, key)];
    expect(a.status).toBe(201);
    expect(b.body).toEqual(a.body);
    expect(a.body.orders.map((o: any) => [o.supplierId, o.status, o.lines.length])).toEqual([[s.supplier, "draft", 1], [other, "draft", 1]]);
    expect((await list()).find((i) => i.productId === p.id)).toMatchObject({ onOrder: 10, suggested: 0 });
    // one wrong order: none of them
    const before = (await admin.query("select count(*)::int as n from purchase_orders where tenant_id = $1", [s.tenantId])).rows[0].n;
    expect((await s.post("/reorder/orders", { branchId: s.branch1, orders: [body.orders[0], { supplierId: newId(), lines: body.orders[1].lines }] })).status).toBeGreaterThanOrEqual(400);
    expect((await admin.query("select count(*)::int as n from purchase_orders where tenant_id = $1", [s.tenantId])).rows[0].n).toBe(before);
  });
  it("plan and permission", async () => {
    expect((await seller.get(s.path(`/reorder?branchId=${s.branch1}`))).status).toBe(403);
    const small = await approvedShop(url, staff, "plan_lite");
    expect(codeOf(await small.owner.get(`/t/${small.slug}/reorder?branchId=${newId()}`))).toBe("feature_locked");
  });
});
