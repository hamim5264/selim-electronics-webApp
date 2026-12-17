// Super Admin → Database (ADR-012): who may open it, what stays hidden, and what can and can't be changed.
import type { NestExpressApplication } from "@nestjs/platform-express";
import { inflateRawSync } from "node:zlib";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DatabaseOverview, RowsPage, RowView, TableView } from "@devengine/contracts/database";
import { newId } from "../src/common/ids.js";
import { DataDb } from "../src/db/data-db.js";
import { TenantDb } from "../src/db/tenant-db.js";
import { ruledTables } from "../src/modules/database/table-rules.js";
import { clearLimits, connect, startApp } from "./setup/helpers.js";
import { approvedShop, staffClient, type Client } from "./setup/shop.js";

const D = "/platform/database", WHY = "Checking a report of the shop";
let app: NestExpressApplication, url: string, admin: pg.Client, owner: Client & { staffId: string }, viewer: Client, shop: Awaited<ReturnType<typeof approvedShop>>, other: Awaited<ReturnType<typeof approvedShop>>, key: string, unit: string;
const post = (p: string, b: unknown = {}, k: string | undefined = key, c: Client = owner) => c.send("POST", `${D}${p}`, b, k ? { "x-database-key": k } : {});
const product = async (tenantId: string, name: string, sku = `S-${newId().slice(-8)}`) => {
  const id = newId();
  const u = (await admin.query("select id from units where tenant_id = $1 limit 1", [tenantId])).rows[0].id;
  await admin.query("insert into products (id, tenant_id, kind, name_en, sku, unit_id, price, cost, online_slug, search_text, track_stock, tracking, vat_rate, sd_rate, price_includes_vat, updated_at) values ($1, $2, 'simple', $3, $4, $5, 12500, 100, $6, 'old', true, 'none', 0, 0, true, now())", [id, tenantId, name, sku, u, `p-${id}`]);
  return id;
};
const logs = async (action: string, tenantId: string | null = shop.tenantId) => (await admin.query("select * from audit_log where action = $1 and tenant_id is not distinct from $2 order by at desc, id desc", [action, tenantId])).rows;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  owner = await staffClient(url, admin, "owner");
  viewer = await staffClient(url, admin, "viewer");
  shop = await approvedShop(url, owner);
  other = await approvedShop(url, owner);
  unit = (await admin.query("select id from units where tenant_id = $1 limit 1", [shop.tenantId])).rows[0].id;
  key = (await post("/unlock", { password: "platform-pass-123", reason: WHY }, undefined)).body.key;
});
beforeEach(clearLimits);
afterAll(async () => {
  await app.close();
  await admin.end();
});

describe("who may open it", () => {
  it("only an owner, and rows only after the password", async () => {
    expect((await viewer.get(D)).status).toBe(403);
    expect((await viewer.get(`${D}/tables/products`)).status).toBe(403);
    expect((await post("/tables/plans/rows", {}, key, viewer)).status).toBe(403);
    expect((await owner.get(D)).status).toBe(200);
    const shut = await post("/tables/plans/rows", {}, "");
    expect([shut.status, shut.body.error.details.reason]).toEqual([403, "database_locked"]);
    expect((await post("/tables/plans/rows", {}, `${key.slice(0, -4)}AAAA`)).status).toBe(403);
    expect((await post("/tables/plans/rows")).status).toBe(200);
  });

  it("asks for the right password and a reason, and writes the opening down", async () => {
    expect((await post("/unlock", { password: "wrong-pass", reason: WHY }, "")).body.error.details[0].path).toBe("current");
    expect((await post("/unlock", { password: "platform-pass-123", reason: "x" }, "")).status).toBe(400);
    expect((await logs("database.unlocked", null))[0]).toMatchObject({ actor_id: owner.staffId, details: { summary: `Opened the database for 30 minutes: ${WHY}` } });
  });

  it("an opening belongs to the person who made it", async () => {
    const second = await staffClient(url, admin, "owner");
    expect((await post("/tables/plans/rows", {}, key, second)).status).toBe(403);
  });
});

describe("sizes and shape", () => {
  it("lists every table with its size, and keeps one line a day", async () => {
    await owner.get(D);
    const o = (await owner.get(D)).body as DatabaseOverview;
    const all = (await admin.query("select count(*)::int as n from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname <> '_prisma_migrations'")).rows[0].n;
    expect(o.tables).toHaveLength(all);
    expect(o.bytes).toBeGreaterThan(1_000_000);
    expect(o.days).toHaveLength(1);
    const by = new Map(o.tables.map((t) => [t.name, t]));
    expect(by.get("products")).toMatchObject({ scope: "shop", locked: null, changes: "all", group: "Products and stock" });
    expect(by.get("tenant_secrets")?.scope).toBe("closed");
    expect([by.get("sales")?.changes, by.get("tenants")?.changes]).toEqual(["none", "some"]);
    expect(by.get("sales")?.locked).toContain("books");
    expect(by.get("khata_entries")?.locked).toContain("history");
    expect(o.links).toContainEqual({ from: "sale_lines", to: "products" });
  });

  it("every rule is about a table that exists", async () => {
    const names = new Set(((await owner.get(D)).body as DatabaseOverview).tables.map((t) => t.name));
    expect(ruledTables.filter((t) => !names.has(t))).toEqual([]);
  });

  it("shows a table's columns, links and rules", async () => {
    const t = (await owner.get(`${D}/tables/gift_cards`)).body as TableView, p = (await owner.get(`${D}/tables/products`)).body as TableView;
    expect(t.columns.find((c) => c.name === "status")?.choices).toContain("active");
    expect(t.can).toEqual({ add: false, edit: false, delete: false });
    expect(p.columns.find((c) => c.name === "price")).toMatchObject({ kind: "money", edit: true });
    expect(p.columns.find((c) => c.name === "category_id")?.ref).toEqual({ table: "categories", column: "id" });
    expect(p.columns.filter((c) => ["id", "tenant_id", "search_text", "version", "updated_at"].includes(c.name)).every((c) => !c.edit)).toBe(true);
    expect(p.usedBy).toContainEqual({ table: "sale_lines", column: "product_id", onDelete: "refuse" });
    expect(p.indexes.length).toBeGreaterThan(1);
    expect((await owner.get(`${D}/tables/tenant_secrets`)).status).toBe(404);
    expect((await owner.get(`${D}/tables/pg_class`)).status).toBe(404);
    expect((await owner.get(`${D}/tables/a"b`)).status).toBe(400);
  });
});

describe("reading", () => {
  it("every table opens, sorts and downloads", async () => {
    const o = (await owner.get(D)).body as DatabaseOverview;
    const failed: string[] = [];
    for (const t of o.tables.filter((x) => x.scope !== "closed")) {
      await clearLimits();
      const view = (await owner.get(`${D}/tables/${t.name}`)).body as TableView, col = view.columns.find((c) => !c.secret)!.name;
      for (const [p, b] of [["rows", {}], ["rows", { q: "a1b2c3d4", sort: col, desc: false }], ["rows", { q: "7", filters: [{ column: col, op: "filled" }] }], ["export", { format: "json" }]] as const) {
        const r = await post(`/tables/${t.name}/${p}`, { shop: shop.tenantId, ...b });
        if (r.status !== 200) failed.push(`${t.name} ${p} ${JSON.stringify(r.body)}`);
      }
    }
    expect(failed).toEqual([]);
  }, 120_000);

  it("a shop's private rows need the shop, and only its own come", async () => {
    const mine = await product(shop.tenantId, "Mine lamp"), theirs = await product(other.tenantId, "Theirs lamp");
    expect((await post("/tables/products/rows")).body.error.details[0].path).toBe("shop");
    const page = (await post("/tables/products/rows", { shop: shop.tenantId, q: "lamp" })).body as RowsPage;
    expect(page.rows.map((r) => r.key![0])).toEqual([mine]);
    expect((await post("/tables/products/row", { shop: shop.tenantId, key: [theirs] })).status).toBe(404);
    expect((await post("/tables/products/save", { shop: shop.tenantId, key: [theirs], values: { name_en: "x" } })).status).toBe(404);
    expect((await post("/tables/products/delete", { shop: shop.tenantId, keys: [[theirs]] })).status).toBe(404);
    expect((await post("/tables/products/rows", { shop: newId() })).status).toBe(404);
  });

  it("is written down once for each table and shop, in the log of that shop", async () => {
    const before = (await logs("database.viewed")).filter((l) => l.target === "table:brands").length;
    await post("/tables/brands/rows", { shop: shop.tenantId });
    await post("/tables/brands/rows", { shop: shop.tenantId, q: "x" });
    const seen = (await logs("database.viewed")).filter((l) => l.target === "table:brands");
    expect(seen).toHaveLength(before + 1);
    expect(seen[0].details.summary).toBe(`Looked at "brands" in the database (Test Shop): ${WHY}`);
  });

  it("filters by any column, and treats what is typed as a value", async () => {
    const id = await product(shop.tenantId, "100% cotton_x'); drop table products; --", "ODD-1");
    const find = async (b: object) => ((await post("/tables/products/rows", { shop: shop.tenantId, ...b })).body as RowsPage).rows.map((r) => r.key![0]);
    expect(await find({ q: "100% cotton_x'); drop" })).toEqual([id]);
    expect(await find({ filters: [{ column: "sku", op: "is", value: "ODD-1" }, { column: "price", op: "more", value: "12499" }, { column: "archived_at", op: "empty" }] })).toEqual([id]);
    expect(await find({ filters: [{ column: "sku", op: "is", value: "ODD-1" }, { column: "price", op: "less", value: "12500" }] })).toEqual([]);
    expect((await post("/tables/products/rows", { shop: shop.tenantId, filters: [{ column: "price", op: "is", value: "abc" }] })).body.error.code).toBe("validation_failed");
    expect((await post("/tables/products/rows", { shop: shop.tenantId, sort: 'sku" desc' })).status).toBe(400);
    expect((await post("/tables/products/rows", { shop: shop.tenantId, sort: "nothing" })).status).toBe(400);
  });

  it("shows what a row is linked to", async () => {
    const id = await product(shop.tenantId, "Linked");
    const row = (await post("/tables/products/row", { shop: shop.tenantId, key: [id] })).body as RowView, u = (await post("/tables/units/row", { shop: shop.tenantId, key: [unit] })).body as RowView;
    expect(row.values).toMatchObject({ name_en: "Linked", price: "12500", track_stock: expect.stringMatching(/true|false/) });
    expect(row.names.unit_id).toBeTruthy();
    expect(u.usedBy.find((x) => x.table === "products")).toMatchObject({ column: "unit_id", value: unit, onDelete: "refuse" });
    const t = (await post("/tables/tenants/row", { shop: shop.tenantId, key: [shop.tenantId] })).body as RowView;
    expect(t.usedBy.some((x) => x.table === "branches")).toBe(true);
  });

  it("never sends a secret", async () => {
    const page = (await post("/tables/platform_users/rows")).body as RowsPage, hash = (await admin.query("select password_hash, totp_secret_enc from platform_users where id = $1", [owner.staffId])).rows[0];
    expect(JSON.stringify(page)).not.toContain(hash.password_hash.slice(10, 40));
    expect(page.rows[0].cells[page.columns.indexOf("password_hash")]).toBe("");
    for (const b of [{ q: hash.password_hash.slice(10, 40) }, {}]) expect(JSON.stringify((await post("/tables/platform_users/rows", b)).body)).not.toContain(hash.totp_secret_enc);
    expect((await post("/tables/platform_users/rows", { filters: [{ column: "password_hash", op: "contains", value: "$" }] })).status).toBe(400);
    expect((await post("/tables/platform_users/rows", { sort: "password_hash" })).status).toBe(400);
    const sessions = (await post("/tables/auth_sessions/row", { key: [((await post("/tables/auth_sessions/rows")).body as RowsPage).rows[0].key![0]] })).body as RowView;
    expect(sessions.values.token_hash).toBe("");
  });
});

describe("changing", () => {
  it("changes a product the way the app would: search words and version too", async () => {
    const id = await product(shop.tenantId, "Old name", "CH-1");
    const save = (values: object, before: object = {}) => post("/tables/products/save", { shop: shop.tenantId, key: [id], values, before });
    expect((await save({ name_en: "New Name", price: "20000", mrp: null }, { name_en: "Old name", price: "12500" })).body).toEqual({ key: [id], changed: ["name_en", "price"] });
    const r = (await admin.query("select name_en, price, version, search_text from products where id = $1", [id])).rows[0];
    expect(r).toMatchObject({ name_en: "New Name", price: "20000", version: 2 });
    expect(r.search_text).toContain("new name");
    const [log] = await logs("database.changed");
    expect(log.details).toMatchObject({ row: [id], values: { name_en: "changed", price: { from: "12500", to: "20000" } } });
    expect(JSON.stringify(log.details)).not.toContain("New Name");
    // somebody else was faster
    expect((await save({ price: "1" }, { price: "12500" })).body.error.code).toBe("version_conflict");
    expect((await save({ price: "-5" })).body.error.message).toContain("rule");
    expect((await save({ price: "12.5" })).body.error.details[0].path).toBe("price");
    expect((await save({ name_en: null })).body.error.details[0].path).toBe("name_en");
    expect((await save({ category_id: newId() })).body.error.message).toContain("isn't there");
    expect((await save({ category_id: "nonsense" })).body.error.code).toBe("validation_failed");
    for (const c of ["id", "tenant_id", "version", "search_text", "nothing"]) expect((await save({ [c]: "1" })).status).toBe(400);
    expect((await post("/tables/products/save", { key: [id], values: { price: "1" } })).body.error.details[0].path).toBe("shop");
  });

  it("adds and deletes a row", async () => {
    const add = (values: object) => post("/tables/customers/save", { shop: shop.tenantId, key: null, values });
    const made = await add({ name_en: "Karim", phone: "+8801712345678", tags: '["vip","old, friend"]' });
    expect(made.status).toBe(200);
    const id = made.body.key[0], r = (await admin.query("select tenant_id, tags, search_text from customers where id = $1", [id])).rows[0];
    expect(r).toMatchObject({ tenant_id: shop.tenantId, tags: ["vip", "old, friend"] });
    expect(r.search_text).toContain("karim");
    expect((await add({ name_en: "No phone" })).body.error.details[0].path).toBe("phone");
    expect((await add({ name_en: "Twin", phone: "+8801712345678" })).body.error.code).toBe("already_exists");
    expect((await add({ name_en: "X", phone: "+8801712345679", tags: "vip" })).body.error.details[0].path).toBe("tags");
    expect((await post("/tables/customers/delete", { shop: shop.tenantId, keys: [[id]] })).body).toEqual({ deleted: 1 });
    expect((await admin.query("select 1 from customers where id = $1", [id])).rowCount).toBe(0);
    expect((await logs("database.deleted"))[0].details).toMatchObject({ rows: [[id]] });
    expect((await post("/tables/customers/delete", { shop: shop.tenantId, keys: [[id]] })).status).toBe(404);
  });

  it("keeps a row that others still use, and deletes all or none", async () => {
    const free = await product(shop.tenantId, "Free");
    const no = await post("/tables/units/delete", { shop: shop.tenantId, keys: [[unit]] });
    expect(no.body.error.message).toContain('still used in "products"');
    expect((await post("/tables/products/delete", { shop: shop.tenantId, keys: [[free], [newId()]] })).status).toBe(404);
    expect((await admin.query("select 1 from products where id = $1", [free])).rowCount).toBe(1);
  });

  it("leaves the books, the history and the sign-in rules alone", async () => {
    const any = [newId()];
    for (const t of ["sales", "khata_entries", "audit_log", "stock_levels", "platform_users", "platform_invoices", "subscriptions", "support_sessions"]) {
      expect([t, (await post(`/tables/${t}/save`, { shop: shop.tenantId, key: any, values: {} })).status]).toEqual([t, 403]);
      expect([t, (await post(`/tables/${t}/delete`, { shop: shop.tenantId, keys: [any] })).status]).toEqual([t, 403]);
      expect([t, (await post(`/tables/${t}/save`, { shop: shop.tenantId, key: null, values: {} })).status]).toEqual([t, 403]);
    }
    const t = await post("/tables/tenants/save", { shop: shop.tenantId, key: [shop.tenantId], values: { status: "closed" } });
    expect(t.status).toBe(400);
    expect((await post("/tables/tenants/save", { shop: shop.tenantId, key: [shop.tenantId], values: { district: "Sylhet" } })).status).toBe(200);
  });

  it("the database refuses on its own too", async () => {
    const id = await product(shop.tenantId, "Safe"), shops = app.get(TenantDb), data = app.get(DataDb);
    await expect(shops.runAs(shop.tenantId, (tx) => tx.$queryRaw`select delete_row('products', ${[id]}::text[])`)).rejects.toThrow(/database manager/);
    await expect(data.run(shop.tenantId, (tx) => tx.$queryRaw`select delete_row('audit_log', ${[id]}::text[])`)).rejects.toThrow(/history/);
    const rows = await data.run(other.tenantId, (tx) => tx.$queryRaw<{ n: bigint }[]>`select delete_row('products', ${[id]}::text[]) as n`);
    expect(rows[0].n).toBe(0n);
    await expect(data.run(shop.tenantId, (tx) => tx.$executeRaw`update brands set name = name`, { readOnly: true })).rejects.toThrow(/read-only/);
  });
});

describe("files", () => {
  it("downloads what is filtered, safe for Excel", async () => {
    await product(shop.tenantId, "=1+1", "XL-1");
    const r = await post("/tables/products/export", { shop: shop.tenantId, format: "csv", filters: [{ column: "sku", op: "is", value: "XL-1" }] });
    const [head, row, end] = r.text.split("\r\n");
    expect(head.startsWith("\ufeffid,tenant_id,kind,name_en")).toBe(true);
    expect(row).toContain(",'=1+1,");
    expect(end).toBe("");
    expect((await logs("database.exported"))[0].details.summary).toContain("Downloaded 1 row of");
    const json = JSON.parse((await post("/tables/users/export", { format: "json" })).text) as Record<string, unknown>[];
    expect(json.length).toBeGreaterThan(1);
    expect(json[0]).not.toHaveProperty("password_hash");
  });

  it("downloads the whole database without secrets, every shop's rows in one file", async () => {
    await product(shop.tenantId, "Whole one");
    await product(other.tenantId, "Whole two");
    const r = await post("/export"), files = unzip(r.bytes);
    expect(r.status).toBe(200);
    const of = (n: string) => files.get([...files.keys()].find((k) => k.endsWith(`/${n}.csv`))!)!;
    expect(of("products")).toContain("Whole one");
    expect(of("products")).toContain("Whole two");
    expect(of("products").match(/tenant_id,kind/g)).toHaveLength(1);
    expect([...files.keys()].some((k) => k.includes("tenant_secrets"))).toBe(false);
    const hashes = (await admin.query("select password_hash as h from users union select token_hash from auth_sessions union select password_hash from platform_users")).rows.map((x) => x.h as string), whole = [...files.values()].join("");
    // Rows of the isolation suite have "x" for a hash; real ones are long.
    expect(hashes.filter((h) => h.length > 20 && whole.includes(h))).toEqual([]);
    expect((await logs("database.exported"))[0].details.summary).toContain("whole database");
  }, 60_000);
});

function unzip(b: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  for (let at = 0; b.readUInt32LE(at) === 0x04034b50; ) {
    const size = b.readUInt32LE(at + 18), n = b.readUInt16LE(at + 26), start = at + 30 + n;
    out.set(b.toString("utf8", at + 30, start), inflateRawSync(b.subarray(start, start + size)).toString("utf8"));
    at = start + size;
  }
  return out;
}
