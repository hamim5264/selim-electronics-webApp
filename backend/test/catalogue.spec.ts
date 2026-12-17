// Products and their lists (H2): codes, versions, variants, bundles, plan limit, search, CSV import, photos.
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { FilesService } from "../src/modules/files/files.service.js";
import { connect, startApp } from "./setup/helpers.js";
import { staffClient, type Client } from "./setup/shop.js";
import { stockShop, type Shop } from "./setup/stock.js";

let app: INestApplication;
let url: string;
let admin: pg.Client;
let staff: Client;
let s: Shop;
let other: Shop;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await stockShop(url, staff, admin);
  other = await stockShop(url, staff, admin, "plan_lite");
});
afterAll(async () => {
  await admin?.end();
  await app?.close();
});

/** Asks again until the job behind it is finished. */
async function settled<T extends { status: string }>(get: () => Promise<{ body: T }>): Promise<T> {
  for (let i = 0; i < 200; i++) {
    const { body } = await get();
    if (!["queued", "running", "pending", "processing"].includes(body.status)) return body;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("the job never finished");
}

describe("lists", () => {
  it("a new shop starts with units; one is the default and dozen counts 12", async () => {
    const { units } = (await s.get("/catalogue/setup")).body;
    expect(units.map((u: { name: string }) => u.name).sort()).toEqual(["box", "dozen", "kg", "litre", "metre", "pcs"]);
    const pcs = units.find((u: { base: boolean }) => u.base);
    expect(units.find((u: { name: string }) => u.name === "dozen").conversions).toEqual([{ unitId: pcs.id, factor: 12 }]);
  });

  it("categories: two levels, no duplicates, archive", async () => {
    const top = await s.ok(s.post("/categories", { nameEn: "Lighting" }));
    expect(top).toMatchObject({ nameBn: "Lighting", parentId: null });
    expect((await s.post("/categories", { nameEn: "lighting" })).body.error.code).toBe("already_exists");
    const sub = await s.ok(s.post("/categories", { nameEn: "Bulbs", parentId: top.id }));
    expect((await s.post("/categories", { nameEn: "LED", parentId: sub.id })).status).toBe(400);
    expect((await s.put(`/categories/${top.id}`, { nameEn: "Lighting", parentId: top.id })).status).toBe(400);
    expect((await s.ok(s.post(`/categories/${sub.id}/archive`, { archived: true }))).archivedAt).not.toBeNull();
  });

  it("units in use stay; a new default replaces the old one", async () => {
    const bag = (await s.ok(s.post("/units", { name: "bag", decimals: 0, base: true }))).find((u: { name: string }) => u.name === "bag");
    expect((await s.get("/catalogue/setup")).body.units.filter((u: { base: boolean }) => u.base)).toHaveLength(1);
    await s.ok(s.put(`/units/${s.unitId}`, { name: "pcs", decimals: 0, base: true }));
    await s.product({ unitId: bag.id });
    expect((await s.owner.send("DELETE", s.path(`/units/${bag.id}`))).body.error.message).toMatch(/Products use/);
  });

  it("price lists hold prices per product, also when set from the product", async () => {
    const [a, b] = [await s.product(), await s.product()];
    const list = await s.ok(s.post("/price-lists", { name: "Wholesale", kind: "wholesale", minQty: 10, prices: { [a.id]: 12_000 } }));
    await s.ok(s.put(`/products/${b.id}`, s.input({ sku: b.sku, listPrices: { [list.id]: 11_000 } }), { "if-match": "1" }));
    const prices = async () => (await s.get("/catalogue/setup")).body.priceLists.find((l: { id: string }) => l.id === list.id).prices;
    expect(await prices()).toEqual({ [a.id]: 12_000, [b.id]: 11_000 });
    await s.ok(s.put(`/products/${b.id}`, s.input({ sku: b.sku, listPrices: { [list.id]: null } }), { "if-match": "2" }));
    expect(await prices()).toEqual({ [a.id]: 12_000 });
    expect((await s.post("/price-lists", { name: "X", kind: "custom", prices: { [newId()]: 1 } })).status).toBe(404);
  });
});

describe("products", () => {
  it("SKU and barcode are unique until archived, whatever the letter case", async () => {
    const p = await s.product({ sku: "LED-9W", barcode: "8941100500123" });
    expect((await s.post("/products", s.input({ sku: "led-9w" }))).body.error).toMatchObject({ code: "already_exists", details: [{ path: "sku" }] });
    expect((await s.post("/products", s.input({ barcode: "8941100500123" }))).body.error.details[0].path).toBe("barcode");
    await s.ok(s.post(`/products/${p.id}/archive`, { archived: true }));
    await s.product({ sku: "led-9w" });
    expect((await s.post(`/products/${p.id}/archive`, { archived: false })).body.error.code).toBe("already_exists");
    const race = await Promise.all([1, 2, 3].map(() => s.post("/products", s.input({ sku: "RACE-1" }))));
    expect(race.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it("an edit needs the version it started from", async () => {
    const p = await s.product();
    const save = (v: string | undefined, price: number) => s.put(`/products/${p.id}`, s.input({ sku: p.sku, price }), v ? { "if-match": v } : {});
    expect((await save(undefined, 1)).status).toBe(400);
    expect((await s.ok(save("1", 16_000))).product).toMatchObject({ price: 16_000, version: 2 });
    expect((await save("1", 17_000)).body.error).toMatchObject({ code: "version_conflict", details: { version: 2 } });
    expect((await s.put(`/products/${p.id}`, s.input({ sku: p.sku, minPrice: 99_999 }), { "if-match": "2" })).body.error.details[0].path).toBe("minPrice");
    const log = await admin.query("select details from audit_log where tenant_id = $1 and action = 'product.update' and target = $2", [s.tenantId, `product:${p.id}`]);
    expect(log.rows[0].details).toMatchObject({ from: { price: 15_000 }, to: { price: 16_000 } });
  });

  it("variants are products of their own, count once, and go with their parent", async () => {
    const used = async () => (await s.get("/context")).body.usage["limit.products"];
    const before = await used();
    const variant = (size: string, qty: number) => ({ attributes: { Size: size }, sku: `TS-${size}`, price: 50_000, cost: 30_000, opening: qty ? [{ branchId: s.branch1, qty }] : [] });
    const made = await s.ok(s.post("/products", s.input({ kind: "variant_parent", nameEn: "T-Shirt", sku: "TS", options: [{ name: "Size", values: ["M", "L"] }], variants: [variant("M", 4), variant("L", 0)] as never })));
    expect(made.variants.map((v: { attributes: object; parentId: string; kind: string }) => [v.kind, v.parentId, v.attributes])).toEqual(expect.arrayContaining([["standard", made.product.id, { Size: "M" }]]));
    expect(await used()).toBe(before + 1);
    const m = made.variants.find((v: { sku: string }) => v.sku === "TS-M");
    expect((await s.level(m.id)).onHand).toBe(4);
    const again = s.input({ kind: "variant_parent", nameEn: "T-Shirt", sku: "TS", options: [{ name: "Size", values: ["M", "L"] }], variants: [variant("M", 0)] as never });
    expect((await s.put(`/products/${made.product.id}`, again, { "if-match": "1" })).body.error.code).toBe("already_exists");
    expect((await s.get(`/stock/movements?productId=${made.product.id}&withVariants=true`)).body.items).toHaveLength(1);
    const gone = await s.ok(s.post(`/products/${made.product.id}/archive`, { archived: true }));
    expect(gone.variants.every((v: { archivedAt: string | null }) => v.archivedAt)).toBe(true);
    expect(await used()).toBe(before);
  });

  it("bundles need single products, and stock can't be put on them", async () => {
    const p = await s.product();
    const b = await s.ok(s.post("/products", s.input({ kind: "bundle", bundleItems: [{ productId: p.id, qty: 2 }] })));
    expect(b.product.bundleItems).toEqual([{ productId: p.id, qty: 2 }]);
    expect((await s.post("/products", s.input({ kind: "bundle" }))).status).toBe(400);
    expect((await s.post("/products", s.input({ kind: "bundle", bundleItems: [{ productId: b.product.id, qty: 1 }] }))).status).toBe(400);
    expect((await s.grn(b.product.id, 1, 100)).body.error.message).toMatch(/doesn't keep stock/);
  });

  it("how a product is tracked is fixed once it has history", async () => {
    const p = await s.product({ opening: [{ branchId: s.branch1, qty: 1 }] as never });
    expect((await s.put(`/products/${p.id}`, s.input({ sku: p.sku, tracking: "serial" }), { "if-match": "1" })).body.error.details[0].path).toBe("tracking");
  });

  it("a plan's features and product limit hold, also for parallel requests", async () => {
    expect((await other.post("/products", other.input({ tracking: "serial" }))).body.error).toMatchObject({ code: "feature_locked", details: { feature: "pack.electronics" } });
    expect((await other.post("/products", other.input({ kind: "variant_parent" }))).body.error.code).toBe("feature_locked");
    await admin.query("insert into tenant_usage (tenant_id, key, used) values ($1, 'limit.products', 97) on conflict (tenant_id, key) do update set used = 97", [other.tenantId]);
    const r = await Promise.all(Array.from({ length: 8 }, () => other.post("/products", other.input())));
    expect(r.filter((x) => x.status === 201)).toHaveLength(3);
    expect(r.filter((x) => x.body.error?.code === "limit_reached")).toHaveLength(5);
  });

  it("another shop's products, lists and branches don't exist here", async () => {
    const other = await stockShop(url, staff, admin);
    const mine = await s.product();
    expect((await other.get(`/products/${mine.id}`)).status).toBe(404);
    expect((await other.grn(mine.id, 1, 100)).status).toBe(404);
    expect((await other.post("/stock/adjustments", { branchId: s.branch1, reason: "correction", lines: [{ productId: mine.id, qty: 1 }] })).status).toBe(404);
    expect((await other.post("/products", other.input({ unitId: s.unitId }))).body.error.details[0].path).toBe("unitId");
  });

  it("finds by any word, part of a word, Bangla, code or barcode, page by page", async () => {
    const t = await stockShop(url, staff, admin);
    await t.product({ nameEn: "LED Bulb 12W", nameBn: "এলইডি বাল্ব ১২ ওয়াট", sku: "BLB-12", barcode: "777001" });
    await t.product({ nameEn: "LED Tube 20W", nameBn: "এলইডি টিউব", sku: "TUB-20" });
    await t.product({ nameEn: "Ceiling Fan", sku: "FAN-1" });
    const find = async (q: string) => (await t.get(`/products?q=${encodeURIComponent(q)}`)).body.items.map((p: { sku: string }) => p.sku).sort();
    expect(await find("led")).toEqual(["BLB-12", "TUB-20"]);
    expect(await find("12w led")).toEqual(["BLB-12"]);
    expect(await find("বাল্ব")).toEqual(["BLB-12"]);
    expect(await find("১২")).toEqual(["BLB-12"]);
    expect(await find("tub-2")).toEqual(["TUB-20"]);
    expect(await find("77700")).toEqual(["BLB-12"]);
    expect(await find("100%")).toEqual([]);
    const one = (await t.get("/products?limit=2")).body;
    const two = (await t.get(`/products?limit=2&cursor=${one.nextCursor}`)).body;
    expect([one.items.length, two.items.length, two.nextCursor]).toEqual([2, 1, null]);
    expect((await t.get("/products?cursor=nope")).status).toBe(400);
  });
});

describe("CSV import", () => {
  it("creates good rows with stock, reports bad ones by line, and makes categories once", async () => {
    const t = await stockShop(url, staff, admin);
    await t.product({ sku: "TAKEN" });
    const row = (line: number, x: object) => ({ line, nameEn: `Item ${line}`, sku: `IM-${line}`, price: 9_950, ...x });
    const rows = [
      row(2, { category: "Lights", brand: "Walton", cost: 7_025, qty: 12 }), row(3, { category: "lights", brand: "WALTON", unit: "kg", qty: 1.25 }),
      row(4, { sku: "taken" }), row(5, { price: -1 }), row(6, { unit: "parsec" }), row(7, { nameEn: "" }), row(8, { sku: "IM-2" }),
    ];
    const job = await t.ok(t.post("/products/import", { fileName: "a.csv", branchId: t.branch1, priceIncludesVat: true, rows }));
    const done = await settled(() => t.get(`/products/imports/${job.id}`) as never) as any;
    expect(done).toMatchObject({ status: "done", total: 7, processed: 7, created: 2 });
    expect(done.errors.map((e: { line: number }) => e.line)).toEqual([4, 5, 6, 7, 8]);
    expect(done.errors[2].message).toMatch(/parsec/);
    const setup = (await t.get("/catalogue/setup")).body;
    expect([setup.categories.length, setup.brands.length]).toEqual([1, 1]);
    const p = (await t.get("/products?q=im-2")).body.items[0];
    expect(p).toMatchObject({ price: 9_950, cost: 7_025, categoryId: setup.categories[0].id });
    expect((await t.level(p.id)).onHand).toBe(12);
    expect((await t.verify()).ok).toBe(true);
  });

  it("takes a full-size file", async () => {
    const t = await stockShop(url, staff, admin);
    const rows = Array.from({ length: 5000 }, (_, i) => ({ line: i + 2, nameEn: `${"Long product name ".repeat(10)}${i}`, sku: `BIG-${i}`, price: -1 }));
    expect((await t.post("/products/import", { branchId: t.branch1, priceIncludesVat: true, rows })).status).toBe(201);
    expect((await t.post("/products/import", { branchId: t.branch1, priceIncludesVat: true, rows: rows.slice(0, 1) })).body.error.code).toBe("version_conflict");
  });
});

describe("photos", () => {
  const origin = () => url.replace("/api/v1", "");
  async function upload(bytes: Buffer, mime = "image/jpeg", kind = "product_image", c = s) {
    const f = await c.ok(c.post("/files", { kind, mime, size: bytes.length }));
    const put = await fetch(`${origin()}${f.uploadUrl}`, { method: "PUT", headers: { "content-type": mime }, body: new Uint8Array(bytes) });
    return { ...f, put };
  }

  it("becomes three WebP sizes without the camera's data and shows on the product", async () => {
    const photo = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#e33" } }).withExif({ IFD0: { Copyright: "SECRET-PLACE" } }).jpeg().toBuffer();
    expect(photo.includes("SECRET-PLACE")).toBe(true);
    const f = await upload(photo);
    expect(f.put.status).toBe(204);
    await s.ok(s.post(`/files/${f.id}/complete`));
    const done = await settled(() => s.get(`/files/${f.id}`) as never) as any;
    expect(done.status).toBe("ready");
    const img = await fetch(`${origin()}${done.urls.lg}`);
    expect(img.headers.get("content-type")).toBe("image/webp");
    const bytes = Buffer.from(await img.arrayBuffer());
    expect(await sharp(bytes).metadata()).toMatchObject({ format: "webp", width: 1200, height: 600 });
    expect(bytes.includes("SECRET-PLACE")).toBe(false);
    const p = await s.product({ imageId: f.id });
    expect(p.image).toEqual(done.urls);
    expect((await s.get("/context")).body.usage["limit.storage_mb"]).toBe(1);

    // another shop can't use it; the nightly clean-up keeps it, and removes one no product uses
    expect((await other.get(`/files/${f.id}`)).status).toBe(404);
    const loose = await upload(photo);
    await s.ok(s.post(`/files/${loose.id}/complete`));
    const looseDone = await settled(() => s.get(`/files/${loose.id}`) as never) as any;
    const files = app.get(FilesService, { strict: false });
    expect(await files.sweep(s.tenantId)).toBe(0);
    // A picture of the website: kept while the theme (also an old version) shows it.
    const banner = await upload(photo, "image/jpeg", "store_image");
    await s.ok(s.post(`/files/${banner.id}/complete`));
    const bannerDone = await settled(() => s.get(`/files/${banner.id}`) as never) as any;
    const store = await s.ok(s.get("/storefront"));
    await s.ok(s.put("/storefront/draft", { doc: { ...store.draft, home: [...store.draft.home, { id: "b1", type: "image_text", settings: { image: bannerDone.urls.lg } }] }, seen: store.draftVersion }));
    expect(await files.sweep(s.tenantId, new Date(Date.now() + 25 * 3600_000))).toBe(1);
    expect((await fetch(`${origin()}${bannerDone.urls.lg}`)).status).toBe(200);
    expect((await fetch(`${origin()}${looseDone.urls.sm}`)).status).toBe(404);
    expect((await fetch(`${origin()}${done.urls.sm}`)).status).toBe(200);
  });

  it("refuses what isn't a photo, a wrong size, a forged link and anything outside the media folder", async () => {
    const f = await upload(Buffer.from("<script>alert(1)</script>"), "image/png");
    await s.ok(s.post(`/files/${f.id}/complete`));
    const bad = await settled(() => s.get(`/files/${f.id}`) as never) as any;
    expect(bad).toMatchObject({ status: "failed", urls: null });
    expect((await s.post("/products", s.input({ imageId: f.id }))).body.error.details[0].path).toBe("imageId");
    const short = await s.ok(s.post("/files", { kind: "product_image", mime: "image/png", size: 5 }));
    expect((await fetch(`${origin()}${short.uploadUrl}`, { method: "PUT", headers: { "content-type": "image/png" }, body: "123456" })).status).toBe(400);
    expect((await fetch(`${url}/uploads/abc.def.ghi`, { method: "PUT", headers: { "content-type": "image/png" }, body: "12345" })).status).toBe(403);
    expect((await fetch(`${url}/media/${s.tenantId}/img/..%2Foriginals%2F${f.id}`)).status).toBe(404);
    expect((await s.post("/files", { kind: "product_image", mime: "image/svg+xml", size: 5 })).status).toBe(400);
    expect((await s.post(`/files/${short.id}/complete`)).status).toBe(400);
  });
});
