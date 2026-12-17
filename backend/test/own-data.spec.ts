// A shop's data is its own: the owner's copy in every state of the shop, Excel files, who did what, and all shops of one person.
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopExportService } from "../src/modules/shop-care/shop-export.service.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { sheetsOf, unzipAll } from "./setup/unzip.js";

let app: INestApplication, url: string, admin: pg.Client, staff: Client, s: MoneyShop;
const PASS = { password: "a-strong-pass-1" };
async function until<T>(read: () => Promise<T>, ok: (t: T) => boolean): Promise<T> {
  for (let i = 0; i < 150; i++) { const v = await read(); if (ok(v)) return v; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("took too long");
}
const copyOf = async (shop: { get: MoneyShop["get"] }, id: string) => (await shop.get("/data/copies")).body.items.find((c: { id: string }) => c.id === id);

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await moneyShop(url, staff, admin);
});
afterAll(async () => { await admin.end(); await app.close(); });

describe("the owner's copy", () => {
  let id = "";
  it("holds readable Excel files and every table, and says when it's ready", async () => {
    const p = await s.stocked(10, { nameEn: "=HYPERLINK bulb", price: 15_000 }), c = await s.customer({ nameEn: "Karim & Sons", openingDue: 125_050 });
    await s.ok(s.sell([s.line(p, 2)], { customerId: c.id }));
    const made = await s.post("/data/copies", PASS);
    expect(made.status).toBe(202);
    id = made.body.id;
    await until(() => copyOf(s, id), (x) => x.status === "done");
    expect(await copyOf(s, id)).toMatchObject({ ready: true, by: "Shop Owner" });
    const res = await s.get(`/data/copies/${id}/file`);
    expect(res.res.headers.get("content-type")).toBe("application/zip");
    expect(res.res.headers.get("cache-control")).toContain("no-store");
    const files = unzipAll(res.bytes), names = [...files.keys()];
    for (const n of ["products.xlsx", "stock.xlsx", "customers.xlsx", "khata.xlsx", "sales.xlsx", "purchases.xlsx", "suppliers.xlsx", "expenses.xlsx", "orders.xlsx", "README.txt", "all-tables/customers.csv", "all-tables/people.csv"]) expect(names).toContain(n);
    expect(sheetsOf(files.get("customers.xlsx")!).Customers.find((r) => r[0] === "Karim & Sons")).toMatchObject({ 4: "1250.5" });
    expect(sheetsOf(files.get("products.xlsx")!).Products.find((r) => r[0] === "=HYPERLINK bulb")).toMatchObject({ 8: "150", 12: "8" }); // text, not a formula
    const sales = sheetsOf(files.get("sales.xlsx")!);
    expect(sales.Sales).toHaveLength(2);
    expect(sales["Items sold"][1]).toMatchObject({ 4: "2", 9: "300" });
    expect(sales.Payments[1][4]).toBe("300");
    expect(sheetsOf(files.get("khata.xlsx")!)["Khata ledger"][1]).toMatchObject({ 1: "Karim & Sons", 3: "From before", 4: "1250.5" });
    expect([...files.values()].map((b) => b.toString("utf8")).join("\n")).not.toMatch(/passwordHash|password_hash|key_hash|wrapped_key/);
    const notice = await until(() => s.get("/notices"), (n) => n.body.items.some((x: { kind: string }) => x.kind === "data"));
    expect(notice.body.items.find((x: { kind: string }) => x.kind === "data")).toMatchObject({ link: "settings/data" });
  });

  it("is only for the owner, with the right password or PIN", async () => {
    const manager = await memberClient(url, admin, s.tenantId, "role_manager");
    for (const r of [await manager.get(s.path("/data/copies")), await manager.post(s.path("/data/copies"), PASS), await manager.get(s.path(`/data/copies/${id}/file`)), await manager.get(s.path("/data/khata?format=pdf"))]) expect(codeOf(r)).toBe("forbidden");
    expect(codeOf(await s.post("/data/copies", { password: "not-it" }))).toBe("validation_failed");
    expect((await s.post("/data/copies", {})).status).toBe(400);
    expect(codeOf(await s.post("/data/copies", { pin: "9999" }))).toBe("validation_failed");
    const other = await moneyShop(url, staff, admin);
    expect((await other.get(`/data/copies/${id}/file`)).status).toBe(404);
    expect((await other.get("/data/copies")).body.items).toEqual([]);
  });

  it("works when the shop is suspended, and one at a time", async () => {
    const t = await moneyShop(url, staff, admin);
    await admin.query("update tenants set status = 'suspended' where id = $1", [t.tenantId]);
    expect(codeOf(await t.get("/products"))).toBe("tenant_locked");
    const [a, b] = await Promise.all([t.post("/data/copies", PASS), t.post("/data/copies", PASS)]);
    expect([a.status, b.status].filter((x) => x === 202).length).toBeGreaterThan(0);
    for (const r of [a, b]) expect([202, 409]).toContain(r.status);
    const one = (a.status === 202 ? a : b).body.id as string;
    await until(() => copyOf(t, one), (x) => x.status === "done");
    expect((await t.get(`/data/copies/${one}/file`)).status).toBe(200);
    expect((await t.get("/data/khata?format=xlsx")).status).toBe(200);
    // Super Admin's own list doesn't show it, and can't fetch it.
    expect((await staff.get(`/platform/tenants/${t.tenantId}/care`)).body.exports ?? []).toEqual([]);
    expect((await admin.query("select count(*)::int as n from audit_log where tenant_id = $1 and action in ('data.copy', 'data.copy_download', 'data.khata_download')", [t.tenantId])).rows[0].n).toBeGreaterThanOrEqual(3);
  });

  it("is gone after its days", async () => {
    await admin.query("update shop_exports set expires_at = now() - interval '1 hour' where id = $1", [id]);
    expect((await s.get(`/data/copies/${id}/file`)).status).toBe(404);
    expect(await app.get(ShopExportService, { strict: false }).sweep()).toBeGreaterThan(0);
    expect(await copyOf(s, id)).toMatchObject({ ready: false });
  });

  it("gives the khata alone as PDF and Excel", async () => {
    const x = await s.get("/data/khata?format=xlsx&lang=bn"), sheets = sheetsOf(x.bytes);
    expect(Object.keys(sheets)).toEqual(["বাকির তালিকা", "খাতা"]);
    expect(sheets["বাকির তালিকা"].find((r) => r[0] === "Karim & Sons")?.[2]).toBe("1250.5");
    const pdf = await s.get("/data/khata?format=pdf&lang=bn");
    expect(pdf.bytes.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

it("a report comes as an Excel file with real numbers", async () => {
  const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
  const job = await s.ok(s.post("/exports", { report: "sales-summary", from: today, to: today, branchId: null, format: "xlsx", lang: "en" }));
  expect(job.fileName).toMatch(/\.xlsx$/);
  await until(() => s.get(`/exports/${job.id}`), (r) => r.body.status === "done");
  const f = await s.get(`/exports/${job.id}/file`), [rows] = Object.values(sheetsOf(f.bytes));
  expect(f.res.headers.get("content-type")).toContain("spreadsheetml");
  expect(rows.length).toBeGreaterThan(3);
});

describe("who did what", () => {
  const log = async (q = "", c: Client = s.owner) => (await s.ok(c.get(s.path(`/activity${q}`)))) as { items: any[]; nextCursor: string | null; people: any[] | null };
  it("lists, filters and pages, without what the log keeps to itself", async () => {
    const all = await log("?limit=5");
    expect(all.items).toHaveLength(5);
    expect(all.people!.length).toBeGreaterThan(0);
    const next = await log(`?limit=5&cursor=${encodeURIComponent(all.nextCursor!)}`);
    expect(next.people).toBeNull();
    expect(next.items.map((x) => x.id)).not.toContain(all.items[0].id);
    const sales = await log("?area=sales");
    expect(sales.items.length).toBeGreaterThan(0);
    expect(sales.items.every((x) => x.action.startsWith("sale."))).toBe(true);
    expect(sales.items[0]).toMatchObject({ who: "Shop Owner", kind: "member" });
    expect((await log(`?q=${sales.items[0].facts.invoiceNo}`)).items[0].id).toBe(sales.items[0].id);
    expect((await log("?q=%25%25nothing")).items).toEqual([]);
    expect((await log("?from=2020-01-01&to=2020-01-02")).items).toEqual([]);
    expect((await log(`?who=${s.owner.userId}&limit=3`)).items).toHaveLength(3);
    expect(JSON.stringify(all)).not.toContain("requestId");
  });
  it("somebody of one branch sees that branch's people", async () => {
    const boss = await memberClient(url, admin, s.tenantId, "role_manager", [s.branch1]), seller = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]), far = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch2]);
    for (const c of [boss, seller, far]) await admin.query("insert into audit_log (id, tenant_id, actor_kind, actor_id, action, details) values ($1, $2, 'member', $3, 'customer.create', '{}')", [newId(), s.tenantId, c.userId]);
    const seen = await log("?limit=100", boss);
    expect(new Set(seen.items.map((x) => x.who))).toEqual(new Set(["Test manager", "Test cashier"]));
    expect(seen.items).toHaveLength(2);
    expect(seen.people!.map((p) => p.id).sort()).toEqual([boss.userId, seller.userId].sort());
    expect(codeOf(await seller.get(s.path("/activity")))).toBe("forbidden");
  });
});

it("all my shops: figures only where the person may see reports", async () => {
  const other = await moneyShop(url, staff, admin), p = await other.stocked(5);
  await other.ok(other.sell([other.line(p, 1)]));
  await other.customer({ openingDue: 70_000 });
  const who = await memberClient(url, admin, other.tenantId, "role_manager");
  await admin.query("insert into tenant_members (id, tenant_id, user_id, role_id, branch_ids) values ($1, $2, $3, 'role_cashier', '{}')", [newId(), s.tenantId, who.userId]);
  const { items } = (await who.get("/me/shops")).body;
  expect(items).toHaveLength(2);
  expect(items.find((x: any) => x.slug === other.slug)).toMatchObject({ role: "Manager", today: { count: 1, total: 15_000 }, dues: { get: 70_000, customers: 1 }, alerts: { newOrders: 0 } });
  expect(items.find((x: any) => x.slug === s.slug)).toMatchObject({ today: null, dues: null, alerts: null });
});

it("the menu of the shop is a setting like the others", async () => {
  const v = (await s.ok(s.get("/settings"))).menu;
  expect(v.value).toEqual({ menu: { simple: false, hidden: [] } });
  const done = await s.put("/settings/menu", { menu: { simple: true, hidden: ["khata"] } }, { "if-match": String(v.version) });
  expect(done.status).toBe(200);
  expect((await s.ok(s.get("/settings"))).menu.value).toEqual({ menu: { simple: true, hidden: ["khata"] } });
  expect((await s.get("/customers")).status).toBe(200); // only menus change
});
