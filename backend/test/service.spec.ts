// Warranty claims and repairs: intake, parts, results, the bill, and what happens to stock, money and serials.
import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { stockShop, type Shop } from "./setup/stock.js";

let app: NestExpressApplication, url: string, admin: pg.Client, s: MoneyShop, other: Shop, cashier: Client & { memberId?: string }, accountant: Client, jobs: ShopJobs;
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
let imei = 350_000_000_000_000;
const nextNo = () => String(++imei);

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
  expect((await jobs.verifyLedgers()).wrong).not.toContain(s.tenantId);
  expect((await s.ok(s.get("/stock/verify"))).ok).toBe(true); // levels still equal their movements
  await admin.end();
  await app.close();
});

const open = (more: object = {}, key = newId(), c: Client = s.owner) => s.post("/service/jobs", { kind: "repair", branchId: s.branch1, name: "Karim", phone: "01712345678", device: "Samsung A12", problem: "Broken display", ...more }, key, c);
const job = async (id: string) => s.ok(s.get(`/service/jobs/${id}`));
const act = (id: string, what: string, body: object, key = newId(), c: Client = s.owner) => s.post(`/service/jobs/${id}/${what}`, body, key, c);
const onHand = async (productId: string) => Number((await admin.query("select on_hand from stock_levels where product_id = $1 and branch_id = $2", [productId, s.branch1])).rows[0]?.on_hand ?? 0);
const serial = async (no: string) => (await admin.query("select id, status, sale_id, warranty_until from serials where tenant_id = $1 and serial = $2", [s.tenantId, no])).rows[0];
/** A phone with a serial and a year's warranty, sold to a saved customer. */
async function soldPhone(extra = 1) {
  const c = await s.customer(), nos = Array.from({ length: 1 + extra }, nextNo);
  const p = await s.stocked(nos.length, { tracking: "serial", warrantyMonths: 12, price: 2_000_000, cost: 1_500_000 }, { serials: nos });
  const first = await serial(nos[0]);
  const { sale } = await s.ok(s.sell([s.line(p, 1, { serialIds: [first.id] })], { customerId: c.id }));
  return { c, p, nos, id: first.id as string, sale };
}

describe("taking in and following a job", () => {
  it("a device from outside: number, customer, timeline, photos, filters", async () => {
    expect(await s.ok(cashier.get(s.path("/service/technicians")))).toContainEqual({ id: (await admin.query("select id from tenant_members where tenant_id = $1 and is_owner", [s.tenantId])).rows[0].id, name: expect.any(String) });
    const j = await s.ok(open({ technicianId: (await admin.query("select id from tenant_members where tenant_id = $1 and is_owner", [s.tenantId])).rows[0].id, promisedOn: "2026-01-01", estimate: 150_000 }));
    expect(j).toMatchObject({ number: expect.stringMatching(/^JOB-\d{4}-\d{4}$/), status: "received", phone: "+8801712345678", late: true, technicianName: expect.any(String), warranty: "none", version: 1 });
    expect(await s.ok(act(j.id, "move", { to: "waiting_parts", note: "Display ordered" }))).toMatchObject({ status: "waiting_parts", events: [{ kind: "status", from: "received", to: "waiting_parts", note: "Display ordered" }, { kind: "created" }] });
    expect((await act(j.id, "move", { to: "delivered" })).status).toBe(400);
    const withPhoto = await s.ok(act(j.id, "photos", { photo: PNG }));
    expect((await s.get(`/service/jobs/${j.id}/photos/${withPhoto.photos[0]}`)).status).toBe(200);
    expect((await s.ok(s.get("/service/jobs?late=true"))).items.map((x: any) => x.id)).toContain(j.id);
    for (const q of ["12345678", "samsung a12", j.number]) expect((await s.ok(s.get(`/service/jobs?q=${encodeURIComponent(q)}`))).items.map((x: any) => x.id)).toContain(j.id);
    const change = { name: "Karim", phone: "01712345678", problem: "Display and battery", version: 2 };
    expect(await s.ok(s.put(`/service/jobs/${j.id}`, change))).toMatchObject({ problem: "Display and battery", device: "Samsung A12" });
    expect(codeOf(await s.put(`/service/jobs/${j.id}`, change))).toBe("version_conflict");
  });

  it("a double press makes one job; roles, plans and other shops are kept out", async () => {
    const key = newId(), n = async () => (await admin.query("select count(*)::int as n from service_jobs where tenant_id = $1", [s.tenantId])).rows[0].n, before = await n();
    await Promise.all([open({}, key), open({}, key)]);
    expect(await n()).toBe(before + 1);
    expect((await open({}, newId(), accountant)).status).toBe(403);
    const j = await s.ok(open({}, newId(), cashier));
    expect((await other.get(`/service/jobs/${j.id}`)).status).toBe(404);
    expect(codeOf(await other.post("/service/jobs", { kind: "repair", branchId: other.branch1, name: "A", phone: "01712345678", device: "x", problem: "broken" }))).toBe("feature_locked");
  });
});

describe("parts and the bill", () => {
  it("parts leave stock when they are used, come back when taken off, and are sold with the service charge at hand-over", async () => {
    const c = await s.customer(), lcd = await s.stocked(5, { price: 80_000, cost: 50_000 }), glue = await s.stocked(5, { price: 5_000, cost: 2_000 });
    const j = await s.ok(open({ customerId: c.id, serviceCharge: 40_000, advance: { amount: 50_000, method: "cash", sessionId: s.session1 } }));
    expect(j).toMatchObject({ advance: 50_000, credit: 50_000 });
    const one = await s.ok(act(j.id, "parts", { productId: lcd.id, qty: 2, price: 80_000 }));
    expect(await onHand(lcd.id)).toBe(3);
    await s.ok(act(j.id, `parts/${one.parts[0].id}/remove`, {}));
    expect(await onHand(lcd.id)).toBe(5);
    expect((await act(j.id, `parts/${one.parts[0].id}/remove`, {})).status).toBe(404);
    await s.ok(act(j.id, "parts", { productId: lcd.id, qty: 1, price: 80_000 }));
    await s.ok(act(j.id, "parts", { productId: glue.id, qty: 1, price: 5_000, free: true }));
    expect((await act(j.id, "parts", { productId: lcd.id, qty: 9, price: 80_000 })).body.error.code).toBe("out_of_stock");
    const bill = await s.ok(s.get(`/service/jobs/${j.id}/bill`));
    expect(bill).toMatchObject({ total: 120_000, credit: 50_000, lines: [{ unitPrice: 80_000 }, { name: "Service charge", unitPrice: 40_000 }] });
    await s.ok(act(j.id, "move", { to: "ready" }));

    const cash = (await s.summary()).expected, key = newId(), saleId = newId();
    const pay = { saleId, registerId: s.register1, sessionId: s.session1, total: 120_000, payments: [{ method: "khata", amount: 50_000 }, { method: "cash", amount: 70_000 }] };
    expect(codeOf(await act(j.id, "deliver", { ...pay, total: 110_000 }))).toBe("price_changed");
    expect(await onHand(lcd.id)).toBe(4); // a refused bill changes nothing
    const [r] = await Promise.all([act(j.id, "deliver", pay, key), act(j.id, "deliver", pay, key)]);
    expect([200, 409]).toContain(r.status);
    expect(await job(j.id)).toMatchObject({ status: "delivered", bill: { saleId, total: 120_000 }, credit: 0 });
    expect(await s.balance(c.id)).toMatchObject({ due: 0 });
    expect((await s.summary()).expected - cash).toBe(70_000);
    expect([await onHand(lcd.id), await onHand(glue.id)]).toEqual([4, 4]);
    const sale = await s.ok(s.get(`/sales/${saleId}`));
    expect(sale.sale.lines).toMatchObject([{ productId: lcd.id, costSnapshot: 50_000 }, { nameSnapshot: "Service charge", costSnapshot: 0 }]);
    expect((await admin.query("select reason, sum(qty)::int as n from stock_movements where product_id = $1 group by 1 order by 1", [lcd.id])).rows).toEqual([{ reason: "grn", n: 5 }, { reason: "sale", n: -1 }, { reason: "service", n: 0 }]);
    expect(codeOf(await act(j.id, "deliver", { ...pay, saleId: newId() }))).toBe("version_conflict");
  });

  it("two people handing over at once make one bill; the service product is made once", async () => {
    const js = await Promise.all([s.ok(open({ serviceCharge: 10_000 })), s.ok(open({ serviceCharge: 20_000 }))]);
    const give = (j: any) => act(j.id, "deliver", { saleId: newId(), registerId: s.register1, sessionId: s.session1, total: j.serviceCharge, payments: [{ method: "cash", amount: j.serviceCharge }] });
    const r = await Promise.all([give(js[0]), give(js[0]), give(js[1])]);
    expect(r.slice(0, 2).map((x) => x.status).sort()).toEqual([200, 409]);
    expect(r[2].status).toBe(200);
    expect((await admin.query("select 1 from products where tenant_id = $1 and sku = 'SERVICE-CHARGE'", [s.tenantId])).rowCount).toBe(1);
  });

  it("cancelling puts the parts back; the advance waits in the khata", async () => {
    const p = await s.stocked(3), phone = "01899999999", j = await s.ok(open({ phone, advance: { amount: 10_000, method: "bkash" } }));
    expect(j.customerId).toBeTruthy(); // an advance needs a khata, so the customer is saved
    await s.ok(act(j.id, "parts", { productId: p.id, qty: 2, price: 100 }));
    await s.ok(act(j.id, "cancel", { reason: "Too expensive" }));
    expect(await onHand(p.id)).toBe(3);
    expect(await s.balance(j.customerId)).toMatchObject({ due: -10_000 });
    expect(codeOf(await act(j.id, "cancel", { reason: "Once more" }))).toBe("version_conflict");
  });
});

describe("warranty", () => {
  it("is found by IMEI or invoice, and a claim opens from the piece", async () => {
    const x = await soldPhone();
    const [hit] = await s.ok(s.get(`/service/warranty?q=${x.nos[0]}`));
    expect(hit).toMatchObject({ serialId: x.id, state: "in", invoiceNo: x.sale.invoiceNo, customer: { id: x.c.id }, openJob: null });
    expect((await s.ok(s.get(`/service/warranty?q=${x.sale.invoiceNo}`)))[0]).toMatchObject({ serialId: x.id, saleLine: 0, state: "in" });
    const j = await s.ok(open({ kind: "claim", serialId: x.id, name: "", phone: "", device: "" }));
    expect(j).toMatchObject({ saleId: x.sale.id, customerId: x.c.id, serialNo: x.nos[0], warranty: "in" });
    expect(codeOf(await open({ kind: "claim", serialId: x.id }))).toBe("already_exists");
    expect((await act(j.id, "deliver", { saleId: newId(), total: 0 })).body.error.details).toMatchObject({ reason: "result" });
    expect((await act(j.id, "result", { result: "money_back" })).body.error.details).toMatchObject({ reason: "return_first" });
    await s.ok(act(j.id, "result", { result: "repaired" }));
    expect(await s.ok(act(j.id, "deliver", { saleId: newId(), total: 0 }))).toMatchObject({ status: "delivered", bill: null });
  });

  it("a replacement: the old piece is broken stock, the new one is the customer's on the old invoice", async () => {
    const x = await soldPhone(), spare = await serial(x.nos[1]), until = (await serial(x.nos[0])).warranty_until;
    const j = await s.ok(open({ kind: "claim", serialId: x.id }));
    const r = await Promise.all([act(j.id, "result", { result: "replaced", serialId: spare.id }), act(j.id, "result", { result: "replaced", serialId: spare.id })]);
    expect(r.map((y) => y.status).sort()).toEqual([200, 409]);
    expect(await serial(x.nos[0])).toMatchObject({ status: "defective", sale_id: null });
    expect(await serial(x.nos[1])).toMatchObject({ status: "sold", sale_id: x.sale.id, warranty_until: until });
    expect(await onHand(x.p.id)).toBe(0);
    expect((await act(j.id, "cancel", { reason: "Changed mind" })).status).toBe(400);
    await s.ok(act(j.id, "deliver", { saleId: newId(), total: 0 }));
    expect((await s.post(`/sales/${x.sale.id}/void`, { reason: "Wrong product", sessionId: s.session1 })).body.error.details).toMatchObject({ reason: "serial_moved" });

    const story = async (id: string) => (await s.ok(s.get(`/stock/serials/${id}`))).events.map((e: any) => [e.kind, e.note]);
    expect(await story(x.id)).toEqual([["replaced", x.nos[1]], ["claim", "Broken display"], ["sold", null], ["bought", null]]);
    expect(await story(spare.id)).toEqual([["replacement", x.nos[0]], ["bought", null]]);
    // The new piece can be returned on the old invoice.
    await s.ok(s.post(`/sales/${x.sale.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true, serialIds: [spare.id] }], reason: "Wants money", refunds: [{ method: "cash", amount: 2_000_000 }], sessionId: s.session1 }));
    expect(await serial(x.nos[1])).toMatchObject({ status: "in_stock", sale_id: null });
    expect(await onHand(x.p.id)).toBe(1);
  });

  it("the supplier's own piece never touches stock, and can't be one we know", async () => {
    const x = await soldPhone(), j = await s.ok(open({ kind: "claim", serialId: x.id })), fresh = nextNo();
    expect(codeOf(await act(j.id, "result", { result: "replaced", serialNo: x.nos[1] }))).toBe("already_exists");
    expect((await act(j.id, "result", { result: "replaced" })).status).toBe(400);
    expect(await s.ok(act(j.id, "result", { result: "replaced", serialNo: fresh }))).toMatchObject({ replacement: { serialNo: fresh }, status: "ready" });
    expect(await serial(fresh)).toMatchObject({ status: "sold", sale_id: x.sale.id });
    expect(await onHand(x.p.id)).toBe(1);
  });

  it("tells the customer by SMS only when it is ready", async () => {
    const j = await s.ok(open({ phone: "01712000111" }));
    expect((await act(j.id, "tell", { channel: "sms" })).status).toBe(400);
    await s.ok(act(j.id, "move", { to: "ready" }));
    const told = await s.ok(act(j.id, "tell", { channel: "sms" }));
    expect(told.message).toMatchObject({ to: "+8801712000111", kind: "notice", body: expect.stringContaining(j.number) });
    expect(told.sms.used).toBeGreaterThan(0);
  });

  it("finds a serial in any state, and reports what technicians brought in", async () => {
    const x = await soldPhone();
    const page = await s.ok(s.get(`/stock/serials?q=${x.nos[0]}`));
    expect(page).toMatchObject({ items: [{ status: "sold", invoiceNo: x.sale.invoiceNo }], counts: { sold: 1 } });
    expect((await other.ok(other.get(`/stock/serials?q=${x.nos[0]}`))).items).toEqual([]);
    const e = (await s.ok(s.get(`/stock/serials/${x.id}`))).events;
    expect(e).toMatchObject([{ kind: "sold", number: x.sale.invoiceNo, price: 2_000_000 }, { kind: "bought", cost: 1_500_000 }]);
    expect((await s.ok(cashier.get(s.path(`/stock/serials/${x.id}`)))).events[1].cost).toBeNull();
    const now = new Date(), from = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10), to = new Date(now.getTime() + 86_400_000).toISOString().slice(0, 10);
    const r = await s.ok(s.get(`/reports/service-jobs?from=${from}&to=${to}`));
    const kpi = (en: string) => r.kpis.find((k: any) => k.en === en).value;
    // From the bills above: 40,000 with a part for 80,000 (the free glue isn't billed), 10,000 and 20,000.
    expect([kpi("Service charges"), kpi("Parts billed")]).toEqual([70_000, 80_000]);
    expect(kpi("Jobs taken in")).toBe((await admin.query("select count(*)::int as n from service_jobs where tenant_id = $1", [s.tenantId])).rows[0].n);
    expect(r.totals.slice(3)).toEqual([70_000, 80_000]);
  });
});
