// Buying used phones from people: stock, money and the record of the seller in one go.
import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { stockShop, type Shop } from "./setup/stock.js";

let app: NestExpressApplication, url: string, admin: pg.Client, s: MoneyShop, other: Shop, cashier: Client, accountant: Client, jobs: ShopJobs, phone: { id: string; price: number };
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const buy = (more: object = {}, key = newId(), c: Client = s.owner) => s.post("/used-goods", {
  branchId: s.branch1, productId: phone.id, serial: "490154203237518", grade: "B", price: 100_000, seller: { name: "Jamal Uddin", phone: "01711222333", nid: "1234567890" }, method: "cash", sessionId: s.session1, statement: true, ...more,
}, key, c);
const serial = async (no: string) => (await admin.query("select id, status, sale_id, grn_id from serials where tenant_id = $1 and serial = $2", [s.tenantId, no])).rows;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  const staff = await staffClient(url, admin, "owner");
  s = await moneyShop(url, staff, admin, "plan_growth");
  other = await stockShop(url, staff, admin, "plan_starter");
  cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
  accountant = await memberClient(url, admin, s.tenantId, "role_accountant");
  jobs = app.get(ShopJobs, { strict: false });
  phone = await s.product({ tracking: "serial", price: 150_000, cost: 0, nameEn: "Used Samsung A12" }) as typeof phone;
});
afterAll(async () => {
  expect((await jobs.verifyLedgers()).wrong).not.toContain(s.tenantId);
  expect((await s.ok(s.get("/stock/verify"))).ok).toBe(true);
  await admin.end();
  await app.close();
});

describe("used goods", () => {
  it("puts the piece in stock, takes the cash from the drawer and keeps who sold it", async () => {
    const cash = (await s.summary()).expected;
    const u = await s.ok(buy({ nidPhoto: PNG, itemPhoto: PNG }));
    expect(u).toMatchObject({ number: expect.stringMatching(/^UG-/), price: 100_000, serialStatus: "in_stock", fromDrawer: true, seller: { nid: "1234567890", phone: "+8801711222333" }, hasNidPhoto: true });
    expect((await s.summary()).expected - cash).toBe(-100_000);
    const { rows } = await admin.query("select l.on_hand::int as n, l.avg_cost::int as cost from stock_levels l where product_id = $1 and branch_id = $2", [phone.id, s.branch1]);
    expect(rows).toEqual([{ n: 1, cost: 100_000 }]);
    const ledger = await admin.query("select e.kind, e.amount::int as amount, b.payable::int as payable from supplier_entries e join supplier_balances b using (tenant_id, supplier_id) where e.tenant_id = $1 and e.ref_id = (select grn_id from used_purchases where id = $2) order by e.kind", [s.tenantId, u.id]);
    expect(ledger.rows).toEqual([{ kind: "bill", amount: 100_000, payable: 0 }, { kind: "payment", amount: 100_000, payable: 0 }]);
    const story = await s.ok(s.get(`/stock/serials/${u.serialId}`));
    expect(story.events).toMatchObject([{ kind: "bought_used", number: u.number, party: "Jamal Uddin", cost: 100_000, open: { what: "used", id: u.id } }]);
  });

  it("refuses a number that is in stock, also when two buy it at the same moment", async () => {
    expect(codeOf(await buy())).toBe("already_exists");
    const no = "356938035643809", r = await Promise.all(Array.from({ length: 4 }, () => buy({ serial: no })));
    expect(r.filter((x) => x.status === 201)).toHaveLength(1);
    expect(r.filter((x) => codeOf(x) === "already_exists")).toHaveLength(3);
    const key = newId(), other1 = "356938035643817";
    await Promise.all([buy({ serial: other1 }, key), buy({ serial: other1 }, key)]);
    expect((await admin.query("select 1 from used_purchases where serial_no = $1", [other1])).rowCount).toBe(1);
  });

  it("buys back a phone sold here: the same piece, with its whole story; it warns about a wrong IMEI", async () => {
    const no = "352099001761481", c = await s.customer();
    const p = await s.stocked(1, { tracking: "serial", warrantyMonths: 12, price: 200_000 }, { serials: [no] }), [first] = await serial(no);
    const { sale } = await s.ok(s.sell([s.line(p, 1, { serialIds: [first.id] })], { customerId: c.id }));
    const seen = await s.ok(s.get(`/used-goods/check?serial=${no}`));
    expect(seen).toMatchObject({ imei: null, inStock: null, known: [{ invoiceNo: sale.invoiceNo, status: "sold" }], boughtBefore: [] });
    expect((await s.ok(s.get("/used-goods/check?serial=352099001761482"))).imei).toBe("check");
    await s.ok(buy({ productId: p.id, serial: no, price: 90_000 }));
    expect(await serial(no)).toMatchObject([{ id: first.id, status: "in_stock", sale_id: null }]);
    expect((await s.ok(s.get(`/stock/serials/${first.id}`))).events.map((e: any) => e.kind)).toEqual(["bought_used", "sold", "bought"]);
    // The old invoice can't put it on the shelf a second time.
    expect((await s.post(`/sales/${sale.id}/void`, { reason: "Wrong product", sessionId: s.session1 })).body.error.details).toMatchObject({ reason: "serial_moved" });
    expect((await s.post(`/sales/${sale.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true, serialIds: [first.id] }], reason: "Came back", refunds: [{ method: "cash", amount: 200_000 }], sessionId: s.session1 })).status).toBe(400);
  });

  it("keeps the ID to people who buy, and writes down who opened its photo", async () => {
    const list = await s.ok(s.get("/used-goods?q=jamal")), u = list.items.find((x: any) => x.hasNidPhoto);
    expect(list.total.count).toBeGreaterThan(0);
    const seen = await s.ok(accountant.get(s.path(`/used-goods/${u.id}`)));
    expect(seen.seller).toMatchObject({ name: "Jamal Uddin", nid: null, address: null });
    expect((await accountant.get(s.path(`/used-goods/${u.id}/photo/nid`))).status).toBe(403);
    expect((await s.get(`/used-goods/${u.id}/photo/nid`)).status).toBe(200);
    expect((await admin.query("select 1 from audit_log where action = 'used.nid_open' and target = $1", [`used:${u.id}`])).rowCount).toBe(1);
  });

  it("needs the statement, the role and the plan; another shop sees nothing", async () => {
    expect((await buy({ serial: "X1", statement: false })).status).toBe(400);
    expect((await buy({ serial: "X1", price: 900_000_000 })).status).toBe(400); // more than the drawer has
    expect((await serial("X1"))).toEqual([]);
    expect((await buy({ serial: "X1" }, newId(), cashier)).status).toBe(403);
    expect((await other.ok(other.get("/used-goods"))).items).toEqual([]);
    expect(codeOf(await other.post("/used-goods", { branchId: other.branch1, productId: phone.id, grade: "A", price: 100, seller: { name: "Someone", phone: "01711222333", nid: "1234567890" }, method: "cash", statement: true }))).toBe("feature_locked");
  });
});
