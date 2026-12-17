// Kisti: a schedule over the khata. Money, returns, voids, reminders, who may do what.
import type { NestExpressApplication } from "@nestjs/platform-express";
import { addDays, addMonths } from "@devengine/core/kisti";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { Notices } from "../src/modules/notices/notices.service.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { stockShop, type Shop } from "./setup/stock.js";

let app: NestExpressApplication, url: string, admin: pg.Client, s: MoneyShop, other: Shop, cashier: Client, accountant: Client, jobs: ShopJobs;
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(Date.now());

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  const staff = await staffClient(url, admin, "owner");
  s = await moneyShop(url, staff, admin, "plan_growth");
  other = await stockShop(url, staff, admin, "plan_starter");
  cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
  accountant = await memberClient(url, admin, s.tenantId, "role_accountant");
  jobs = app.get(ShopJobs, { strict: false });
});
afterAll(async () => {
  expect((await jobs.verifyLedgers()).wrong).not.toContain(s.tenantId); // plans, balances and their ledgers agree
  await admin.end();
  await app.close();
});

/** A sale of ৳10,000 with ৳1,000 down and the rest on khata. */
async function onCredit(down = 100_000, qty = 1) {
  const c = await s.customer(), p = await s.stocked(5, { price: 1_000_000, cost: 700_000 }), total = 1_000_000 * qty;
  const sale = await s.ok(s.sell([s.line(p, qty)], { customerId: c.id, total, payments: [{ method: "cash", amount: down }, { method: "khata", amount: total - down }].filter((x) => x.amount) }));
  return { c, p, sale: sale.sale };
}
const make = (saleId: string, more: object = {}, key = newId(), c: Client = s.owner) => s.post("/kisti", { saleId, count: 3, every: "month", first: addMonths(today(), 1), ...more }, key, c);
const plan = async (id: string) => s.ok(s.get(`/kisti/${id}`));
const pay = (id: string, amount: number, more: object = {}, key = newId(), c: Client = s.owner) => s.post(`/kisti/${id}/pay`, { amount, method: "cash", sessionId: s.session1, ...more }, key, c);

describe("making a plan", () => {
  it("splits what the sale left in the khata; a charge is its own khata entry", async () => {
    const { c, sale } = await onCredit();
    expect(await s.ok(s.get(`/kisti/for-sale/${sale.id}`))).toEqual({ planId: null, customerId: c.id, amount: 900_000, down: 100_000 });
    const k = await s.ok(make(sale.id, { charge: 30_000, guarantor: { name: "Rahim", phone: "01711000000", nid: "1234567890" }, guarantorPhoto: PNG }));
    expect(k).toMatchObject({ number: expect.stringMatching(/^KS-\d{4}-\d{4}$/), status: "running", principal: 900_000, charge: 30_000, total: 930_000, left: 930_000, down: 100_000, due: 930_000, guarantor: { nid: "1234567890", phone: "+8801711000000", hasPhoto: true } });
    expect(k.dues.map((d: any) => [d.dueOn, d.amount])).toEqual([1, 2, 3].map((n) => [addMonths(today(), n), 310_000]));
    expect((await s.ledger(c.id)).map((e) => [e.kind, e.amount, e.refType])).toEqual([["gave", 30_000, "manual"], ["gave", 900_000, "sale"]]);
    expect(await s.balance(c.id)).toMatchObject({ due: 930_000 });
    // The NID is for people who make plans; the accountant only looks. Opening the photo is written down.
    expect((await s.ok(accountant.get(s.path(`/kisti/${k.id}`)))).guarantor.nid).toBeNull();
    expect((await accountant.get(s.path(`/kisti/${k.id}/photo`))).status).toBe(403);
    expect((await s.get(`/kisti/${k.id}/photo`)).status).toBe(200);
    expect((await admin.query("select 1 from audit_log where action = 'kisti.photo_open' and target = $1", [`kisti:${k.id}`])).rowCount).toBe(1);
  });

  it("one plan per sale, however many times it is pressed, and only over money that is owed", async () => {
    const { sale, c } = await onCredit(), key = newId();
    const same = await Promise.all([make(sale.id, {}, key), make(sale.id, {}, key)]);
    expect(same.some((r) => r.status === 201)).toBe(true);
    const more = await Promise.all(Array.from({ length: 4 }, () => make(sale.id)));
    expect(more.every((r) => codeOf(r) === "already_exists")).toBe(true);
    expect((await admin.query("select 1 from kisti_plans where sale_id = $1", [sale.id])).rowCount).toBe(1);
    expect(await s.balance(c.id)).toMatchObject({ due: 900_000 });

    const two = await onCredit();
    await s.ok(s.khata(two.c.id, { kind: "got", amount: 500_000, method: "bkash" }));
    expect((await s.ok(make(two.sale.id))).principal).toBe(400_000); // they paid some of it already
    const p = await s.stocked(1), cash = await s.ok(s.sell([s.line(p)], { customerId: c.id }));
    expect((await make(cash.sale.id)).body.error.details).toMatchObject({ reason: "no_credit" });
    const three = await onCredit();
    expect((await make(three.sale.id, { first: addDays(today(), -1) })).status).toBe(400);
  });

  it("two at once make one plan", async () => {
    const { sale } = await onCredit();
    const r = await Promise.all(Array.from({ length: 5 }, () => make(sale.id)));
    expect(r.filter((x) => x.status === 201)).toHaveLength(1);
    expect(r.filter((x) => codeOf(x) === "already_exists")).toHaveLength(4);
  });

  it("needs the plan's feature and the role's permission; another shop sees nothing", async () => {
    const { sale } = await onCredit();
    expect((await make(sale.id, {}, newId(), accountant)).status).toBe(403);
    const k = await s.ok(make(sale.id, {}, newId(), cashier));
    expect((await other.get(`/kisti/${k.id}`)).status).toBe(404);
    expect((await other.ok(other.get("/kisti"))).items).toEqual([]);
    expect(codeOf(await other.post("/kisti", { saleId: sale.id, count: 3, every: "month", first: addMonths(today(), 1) }))).toBe("feature_locked");
    expect((await s.post(`/kisti/${k.id}/close`, { reason: "Not mine" }, newId(), cashier)).status).toBe(403);
  });

  it("the charge can be switched off", async () => {
    const v = (await s.ok(s.get("/settings"))).kisti;
    await s.ok(s.put("/settings/kisti", { kisti: { ...v.value.kisti, charge: false } }, { "if-match": String(v.version) }));
    const { sale } = await onCredit();
    expect((await make(sale.id, { charge: 100 })).status).toBe(400);
    const now = (await s.ok(s.get("/settings"))).kisti;
    await s.ok(s.put("/settings/kisti", { kisti: v.value.kisti }, { "if-match": String(now.version) }));
  });
});

describe("taking instalments", () => {
  it("partly, early and to the end: the khata, the drawer and the plan move together", async () => {
    const { c, sale } = await onCredit(), k = await s.ok(make(sale.id)), before = (await s.summary()).expected;
    expect(await s.ok(pay(k.id, 100_000, {}, newId(), cashier))).toMatchObject({ paid: 100_000, left: 800_000, nextAmount: 200_000, nextDue: addMonths(today(), 1), due: 800_000 });
    expect(await s.ok(pay(k.id, 300_000, { method: "bkash", trxId: "TRX1", sessionId: null }))).toMatchObject({ left: 500_000, nextDue: addMonths(today(), 2), nextAmount: 200_000 });
    expect((await s.summary()).expected - before).toBe(100_000);
    expect((await pay(k.id, 500_001)).status).toBe(400);
    expect(await s.ok(pay(k.id, 500_000))).toMatchObject({ status: "finished", left: 0, nextDue: null, due: 0 });
    expect(codeOf(await pay(k.id, 100))).toBe("version_conflict");
    expect(await s.balance(c.id)).toMatchObject({ due: 0 });
  });

  it("a double press takes the money once; two people at once never take more than is left", async () => {
    const { sale, c } = await onCredit(), k = await s.ok(make(sale.id)), key = newId();
    await Promise.all([pay(k.id, 100_000, {}, key), pay(k.id, 100_000, {}, key)]);
    expect(await plan(k.id)).toMatchObject({ paid: 100_000 });
    const r = await Promise.all(Array.from({ length: 4 }, () => pay(k.id, 500_000)));
    expect(r.filter((x) => x.status === 201)).toHaveLength(1);
    expect(await plan(k.id)).toMatchObject({ paid: 600_000, left: 300_000 });
    expect(await s.balance(c.id)).toMatchObject({ due: 300_000 });
  });

  it("follows the khata: a reversal undoes an instalment, and money taken in the khata counts once nothing else is owed", async () => {
    const { sale, c } = await onCredit(), k = await s.ok(make(sale.id));
    await s.ok(pay(k.id, 900_000));
    const entry = (await plan(k.id)).payments[0].entryId;
    await s.ok(s.post(`/khata/${entry}/reverse`, { reason: "Wrong customer", sessionId: s.session1 }));
    expect(await plan(k.id)).toMatchObject({ status: "running", paid: 0, left: 900_000, nextDue: addMonths(today(), 1), closedAt: null });
    await s.ok(s.khata(c.id, { kind: "gave", amount: 50_000 })); // something else they owe
    await s.ok(s.khata(c.id, { kind: "got", amount: 80_000, method: "cash", sessionId: s.session1 }));
    expect(await plan(k.id)).toMatchObject({ paid: 30_000, left: 870_000 });
    expect(await s.balance(c.id)).toMatchObject({ due: 870_000 });
  });
});

describe("when the goods come back", () => {
  it("a part makes the plan shorter; all of it takes the charge off too", async () => {
    const { sale, c } = await onCredit(0, 2), k = await s.ok(make(sale.id, { charge: 100_000, count: 4 }));
    expect(k).toMatchObject({ total: 2_100_000 });
    await s.ok(s.post(`/sales/${sale.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "Changed mind", refunds: [{ method: "khata", amount: 1_000_000 }] }));
    const half = await plan(k.id);
    expect(half).toMatchObject({ returned: 1_000_000, left: 1_100_000, status: "running", due: 1_100_000 });
    expect(half.dues.map((d: any) => d.left)).toEqual([525_000, 525_000, 50_000, 0]);
    await s.ok(s.post(`/sales/${sale.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "The other one too", refunds: [{ method: "khata", amount: 1_000_000 }] }));
    expect(await plan(k.id)).toMatchObject({ status: "finished", left: 0, due: 0 });
    expect(await s.balance(c.id)).toMatchObject({ due: 0 });
  });

  it("a void ends the plan; what was paid stays with the customer", async () => {
    const { sale, c } = await onCredit(0), k = await s.ok(make(sale.id, { charge: 60_000 }));
    await s.ok(pay(k.id, 200_000));
    await s.ok(s.post(`/sales/${sale.id}/void`, { reason: "Wrong product", sessionId: s.session1 }));
    expect(await plan(k.id)).toMatchObject({ status: "cancelled", closeReason: "The sale was voided", left: 0, nextDue: null });
    expect(await s.balance(c.id)).toMatchObject({ due: -200_000 });
  });

  it("closing a plan leaves the debt in the khata, with or without the charge", async () => {
    const { sale, c } = await onCredit(), k = await s.ok(make(sale.id, { charge: 60_000 })), key = newId();
    const r = await Promise.all([s.post(`/kisti/${k.id}/close`, { reason: "Pays at once", chargeOff: true }, key), s.post(`/kisti/${k.id}/close`, { reason: "Pays at once", chargeOff: true })]);
    expect(r.filter((x) => x.status === 200)).toHaveLength(1);
    expect(await s.balance(c.id)).toMatchObject({ due: 900_000 });
    expect((await s.ok(make(sale.id, { count: 2 }))).principal).toBe(900_000); // and a new plan is possible
  });
});

describe("what is due", () => {
  it("lists today, late, running and finished with their amounts, reminds by SMS and tells the owner", async () => {
    const start = await s.ok(s.get("/kisti?tab=late"));
    const a = await onCredit(), k = await s.ok(make(a.sale.id)), b = await onCredit(), t = await s.ok(make(b.sale.id, { every: "week", first: today() }));
    await admin.query("update kisti_dues set due_on = due_on - interval '40 days' where plan_id = $1", [k.id]);
    await admin.query("update kisti_plans set next_due = (select min(due_on) from kisti_dues where plan_id = $1) where id = $1", [k.id]);
    const late = await s.ok(s.get("/kisti?tab=late"));
    expect(late.items.map((x: any) => x.id)).toEqual([k.id]);
    expect(late.items[0]).toMatchObject({ late: 300_000, daysLate: expect.any(Number) });
    expect(late.summary.late).toEqual({ plans: start.summary.late.plans + 1, amount: start.summary.late.amount + 300_000 });
    expect(late.summary.today.amount - start.summary.today.amount).toBe(300_000);
    expect((await s.ok(s.get("/kisti?tab=today"))).items.map((x: any) => x.id)).toContain(t.id);
    expect((await s.ok(s.get("/kisti?tab=finished"))).items.every((x: any) => x.status !== "running")).toBe(true);
    expect((await s.ok(s.get(`/kisti?tab=running&q=${encodeURIComponent(k.number)}`))).items).toHaveLength(1);
    const p1 = await s.ok(s.get("/kisti?tab=running&limit=2")), p2 = await s.ok(s.get(`/kisti?tab=running&limit=2&cursor=${encodeURIComponent(p1.nextCursor)}`));
    expect(p2.items.some((x: any) => p1.items.some((y: any) => y.id === x.id))).toBe(false);

    const ten = new Date(`${today()}T10:00:00+06:00`);
    await jobs.remind(ten);
    const sms = async (id: string) => (await admin.query("select body from messages where customer_id = $1 and kind = 'reminder' order by id", [id])).rows.map((r) => r.body as string);
    expect(await sms(a.c.id)).toEqual([expect.stringMatching(/৳3,000 was due/)]);
    expect(await sms(b.c.id)).toEqual([expect.stringMatching(/৳3,000 is due/)]);
    await jobs.remind(ten); // the same morning again: nobody hears twice
    expect(await sms(a.c.id)).toHaveLength(1);
    await s.ok(s.post(`/kisti/${t.id}/remind`, { channel: "whatsapp" }));
    expect(await sms(b.c.id)).toHaveLength(2);

    await app.get(Notices, { strict: false }).scan(s.tenantId);
    expect((await admin.query("select title from notices where tenant_id = $1 and key like 'kisti:%'", [s.tenantId])).rows).toEqual([{ title: "1 kisti is late" }]);
  });
});
