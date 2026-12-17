// Moving in: customers with dues, suppliers, products and stock from a list; preview, duplicates, double press and undo.
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MovingView } from "@devengine/contracts/open-data";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { MovingService } from "../src/modules/own-data/moving.service.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";

let app: INestApplication, url: string, admin: pg.Client, staff: Client, s: MoneyShop;
beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await moneyShop(url, staff, admin);
});
afterAll(async () => { await admin.end(); await app.close(); });

const lined = (rows: object[]) => rows.map((r, i) => ({ line: i + 2, ...r }));
const body = (kind: string, rows: object[], more: object = {}) => ({ id: newId(), kind, fileName: "old.xlsx", branchId: s.branch1, rows: lined(rows), ...more });
async function settled(id: string, shop = s): Promise<MovingView> {
  for (let i = 0; i < 200; i++) { const v = (await shop.ok(shop.get(`/moving/${id}`))) as MovingView; if (!["queued", "running", "undoing"].includes(v.status)) return v; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error("took too long");
}
const run = async (b: { id: string }) => { await s.ok(s.post("/moving", b)); return settled(b.id); };
const undo = async (id: string) => { await s.ok(s.post(`/moving/${id}/undo`)); return settled(id); };
const find = async (phone: string) => (await s.ok(s.get(`/customers?q=${encodeURIComponent(phone.replace("+88", ""))}`))).items[0];
const clean = async () => { const r = await app.get(ShopJobs, { strict: false }).verifyLedgers(); expect(r.wrong).toEqual([]); };
let n = 0;
const phone = () => `+88019${String(10_000_000 + ++n)}`;

describe("customers", () => {
  it("brings dues as opening khata entries, skips who is here, and can be taken back", async () => {
    const [a, b, c] = [phone(), phone(), phone()];
    const here = await s.customer({ phone: c, openingDue: 5_000 });
    const list = body("customers", [{ name: "Amina", phone: a, due: 125_000, creditLimit: 500_000, address: "Mirpur 10" }, { name: "Babul", phone: b, due: -30_000 }, { name: "Here", phone: c, due: 99_900 }]);
    const check = await s.ok(s.post("/moving/check", list));
    expect(check.counts).toEqual({ create: 2, update: 0, skip: 1, fail: 0 });
    expect(check.rows[2]).toMatchObject({ line: 4, will: "skip", problem: { code: "exists" } });
    const done = await run(list);
    expect(done).toMatchObject({ status: "done", total: 3, processed: 3, created: 2, skipped: 1, failed: 0, canUndo: true, problems: [{ line: 4, problem: { code: "exists" } }] });
    const amina = await find(a);
    expect(amina).toMatchObject({ nameEn: "Amina", due: 125_000, creditLimit: 500_000 });
    expect((await find(b)).due).toBe(-30_000);
    expect((await s.balance(here.id)).due).toBe(5_000);
    expect((await s.ledger(amina.id))[0]).toMatchObject({ kind: "gave", amount: 125_000, refType: "opening", by: "Shop Owner" });
    expect((await admin.query("select count(*)::int as n from data_import_rows where import_id = $1 and data <> '{}'", [list.id])).rows[0].n).toBe(0); // names and phones don't stay behind

    // the same import once more is the same import
    expect((await s.ok(s.post("/moving", list))).created).toBe(2);
    expect((await s.balance(amina.id)).due).toBe(125_000);

    const back = await undo(list.id);
    expect(back).toMatchObject({ status: "undone", kept: 0, canUndo: false });
    expect((await s.balance(amina.id)).due).toBe(0);
    expect((await s.ok(s.get(`/customers/${amina.id}`))).archivedAt).not.toBeNull();
    expect((await s.balance(here.id)).due).toBe(5_000);
    // and again after that: the same people come back with their dues
    const again = await run({ ...list, id: newId() });
    expect(again).toMatchObject({ created: 2, skipped: 1 });
    expect((await s.balance(amina.id)).due).toBe(125_000);
    await clean();
  });

  it("updating adds a due only to an empty khata", async () => {
    const [a, b] = [phone(), phone()], one = await s.customer({ phone: a, openingDue: 1_000 }), two = await s.customer({ phone: b });
    const done = await run(body("customers", [{ name: "X", phone: a, due: 7_000, email: "a@example.com" }, { name: "Y", phone: b, due: 8_000 }], { onExisting: "update" }));
    expect(done).toMatchObject({ updated: 2, problems: [{ line: 2, state: "updated", problem: { code: "has_khata" } }] });
    expect((await s.balance(one.id)).due).toBe(1_000);
    expect((await s.balance(two.id)).due).toBe(8_000);
    expect((await s.ok(s.get(`/customers/${one.id}`)))).toMatchObject({ email: "a@example.com", nameEn: "Karim" });
    await clean();
  });

  it("can't be taken back once somebody paid", async () => {
    const a = phone(), b = phone(), list = body("customers", [{ name: "Paid", phone: a, due: 10_000 }, { name: "Not", phone: b, due: 10_000 }]);
    await run(list);
    await s.ok(s.khata((await find(a)).id, { kind: "got", amount: 4_000, method: "cash", sessionId: s.session1, branchId: s.branch1 }));
    const no = await s.post(`/moving/${list.id}/undo`);
    expect(no.status).toBe(409);
    expect(no.body.error.details).toMatchObject({ reason: "touched", count: 1, lines: [{ line: 2, problem: { code: "used_since" } }] });
    expect((await s.balance((await find(b)).id)).due).toBe(10_000); // nothing was taken back
  });
});

it("suppliers with what the shop owes them", async () => {
  const a = phone(), list = body("suppliers", [{ name: "Old Traders", phone: a, payable: 450_000, address: "Chawkbazar" }]);
  expect(await run(list)).toMatchObject({ created: 1 });
  const all = async () => (await s.ok(s.get("/suppliers"))) as any[], mine = async () => (((r) => (Array.isArray(r) ? r : (r as any).items))(await all())).find((x: any) => x.phone === a);
  expect(await mine()).toMatchObject({ payable: 450_000 });
  expect(await run({ ...list, id: newId() })).toMatchObject({ created: 0, skipped: 1 });
  await undo(list.id);
  expect(await mine()).toBeUndefined();
  await clean();
});

describe("products and stock", () => {
  it("adds new ones with stock and cost, and updates old ones by SKU", async () => {
    const old = await s.stocked(10, { nameEn: "Old fan", sku: "FAN-1", cost: 100_00, price: 150_00 });
    const rows = [{ name: "New bulb", sku: "BULB-9", barcode: "8941100999999", category: "Lighting", brand: "Zed", price: 18_000, cost: 13_500, qty: 40 }, { sku: "fan-1", price: 17_000, qty: 16, cost: 13_000 }, { name: "No price", sku: "NP-1" }, { name: "Odd unit", sku: "OU-1", unit: "bushel", price: 100 }];
    const list = body("products", rows, { onExisting: "update" });
    expect((await s.ok(s.post("/moving/check", list))).rows.map((r: any) => [r.will, r.problem?.code])).toEqual([["create", undefined], ["update", undefined], ["fail", "price_missing"], ["fail", "unit_unknown"]]);
    const done = await run(list);
    expect(done).toMatchObject({ created: 1, updated: 1, failed: 2 });
    const products = (await s.ok(s.get("/products?q=BULB-9"))).items, bulb = products[0];
    expect(bulb).toMatchObject({ nameEn: "New bulb", price: 18_000, cost: 13_500 });
    expect(await s.level(bulb.id)).toMatchObject({ onHand: 40, avgCost: 13_500 });
    const fan = (await s.ok(s.get(`/products/${old.id}`))).product;
    expect(fan).toMatchObject({ price: 17_000, cost: 13_000, nameEn: "Old fan" });
    expect(await s.level(old.id)).toMatchObject({ onHand: 16, avgCost: 11_125 }); // 10 at 100, 6 at 130
    expect((await s.verify()).ok).toBe(true);

    expect(await undo(list.id)).toMatchObject({ status: "undone", kept: 0 });
    expect(await s.level(old.id)).toMatchObject({ onHand: 10, avgCost: 10_000 });
    expect((await s.ok(s.get(`/products/${old.id}`))).product).toMatchObject({ price: 15_000, cost: 10_000 });
    expect((await s.ok(s.get(`/products/${bulb.id}`))).product.archivedAt).not.toBeNull();
    expect((await s.verify()).ok).toBe(true);
  });

  it("stock: sets or adds, by SKU, barcode or name, and leaves serials alone", async () => {
    const p = await s.stocked(4, { nameEn: "Cable", sku: "CAB-1" }), serial = await s.product({ nameEn: "Phone", sku: "PH-1", tracking: "serial" });
    const set = await run(body("stock", [{ sku: "CAB-1", qty: 3 }, { name: "cable", qty: 3 }, { sku: "PH-1", qty: 2 }, { sku: "NOPE", qty: 1 }]));
    expect(set).toMatchObject({ updated: 1, skipped: 1, failed: 2 });
    expect(set.problems.map((x) => x.problem.code)).toEqual(["same", "tracked", "product_unknown"]);
    expect((await s.level(p.id)).onHand).toBe(3);
    const add = body("stock", [{ sku: "CAB-1", qty: 7, cost: 20_000 }], { stockMode: "add" });
    await run(add);
    expect((await s.level(p.id)).onHand).toBe(10);
    await s.ok(s.sell([s.line(p, 1)]));
    expect(codeOf(await s.post(`/moving/${add.id}/undo`))).toBe("version_conflict");
    expect((await s.level(serial.id)).onHand).toBe(0);
    expect((await s.verify()).ok).toBe(true);
  });
});

it("one press or two, one worker or two: everything once", async () => {
  const list = body("customers", Array.from({ length: 30 }, (_, i) => ({ name: `Person ${i}`, phone: phone(), due: 1_000 + i }))), svc = app.get(MovingService, { strict: false });
  const [a, b] = await Promise.all([s.post("/moving", list), s.post("/moving", list)]);
  expect([a.status, b.status]).toEqual([202, 202]);
  await Promise.all([svc.run(s.tenantId, list.id), svc.run(s.tenantId, list.id)]);
  expect(await settled(list.id)).toMatchObject({ created: 30, failed: 0 });
  expect((await admin.query("select count(*)::int as n from khata_entries k join data_import_rows r on r.entity_id = k.customer_id where r.import_id = $1", [list.id])).rows[0].n).toBe(30);
  await Promise.all([s.post(`/moving/${list.id}/undo`), s.post(`/moving/${list.id}/undo`)]);
  await Promise.all([svc.runUndo(s.tenantId, list.id), svc.runUndo(s.tenantId, list.id)]);
  expect((await settled(list.id)).status).toBe("undone");
  expect((await admin.query("select count(*)::int as n from khata_entries k join data_import_rows r on r.entity_id = k.customer_id where r.import_id = $1", [list.id])).rows[0].n).toBe(60);
  await clean();
});

it("a second import waits for the first", async () => {
  const id = newId();
  await admin.query("insert into data_imports (id, tenant_id, kind, file_name, status, total, created_by, created_by_name) values ($1, $2, 'customers', 'x', 'running', 1, $3, 'Test')", [id, s.tenantId, newId()]);
  const no = await s.post("/moving", body("customers", [{ name: "A", phone: phone() }]));
  expect(no.body.error).toMatchObject({ code: "version_conflict", details: { reason: "import_running" } });
  await admin.query("update data_imports set status = 'failed' where id = $1", [id]);
});

it("needs the right role, and other shops see nothing", async () => {
  const cashier = await memberClient(url, admin, s.tenantId, "role_cashier"), list = body("suppliers", [{ name: "A", phone: phone() }]);
  expect(codeOf(await cashier.post(s.path("/moving"), list))).toBe("forbidden");
  expect(codeOf(await cashier.post(s.path("/moving"), body("stock", [{ sku: "CAB-1", qty: 3 }])))).toBe("forbidden");
  const done = await run(list), other = await moneyShop(url, staff, admin);
  expect((await other.get(`/moving/${done.id}`)).status).toBe(404);
  expect((await other.post(`/moving/${done.id}/undo`)).status).toBe(404);
  expect((await s.post("/moving", { ...body("stock", [{ sku: "X", qty: 1 }]), branchId: null })).status).toBe(400);
  expect((await s.post("/moving", body("customers", [{ name: "A", phone: "12" }]))).status).toBe(400);
});
