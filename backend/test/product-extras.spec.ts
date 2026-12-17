// Size charts, more photos, medicine details (pack.fashion, catalog.gallery, pack.pharmacy) in the shop and on its website.
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { FilesService } from "../src/modules/files/files.service.js";
import { client, connect, startApp } from "./setup/helpers.js";
import { approvedShop, memberClient, staffClient, type Client } from "./setup/shop.js";
import { tillShop, type Till } from "./setup/till.js";

let app: INestApplication, url: string, admin: pg.Client, staff: Client, s: Till, web: Client, photo: Buffer;
const code = (r: { body: any }) => r.body?.error?.code;
const slug = () => `x-${newId().slice(-10)}`;
async function upload(t: Till = s): Promise<string> {
  const f = await t.ok(t.post("/files", { kind: "product_image", mime: "image/jpeg", size: photo.length }));
  await fetch(`${url.replace("/api/v1", "")}${f.uploadUrl}`, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: new Uint8Array(photo) });
  await t.ok(t.post(`/files/${f.id}/complete`));
  for (let i = 0; i < 100; i++) {
    if ((await t.ok(t.get(`/files/${f.id}`))).status === "ready") return f.id;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("photo not ready");
}
const chart = (more: object = {}) => ({ name: "Shirts", nameBn: "শার্ট", unit: "inch", columns: ["Size", "Chest"], rows: [["M", "38"], ["L", "40"]], note: "Measured flat", ...more });
const save = (p: any, more: object) => s.put(`/products/${p.id}`, { ...s.input({ sku: p.sku, nameEn: p.nameEn, online: p.online } as never), ...more }, { "if-match": String(p.version) });
const now = async (id: string) => (await s.ok(s.get(`/products/${id}`))).product;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await tillShop(url, staff, admin);
  web = client(url);
  photo = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#36c" } }).jpeg().toBuffer();
  await s.ok(s.post("/storefront/publish", { note: "First" }));
});
afterAll(async () => {
  await admin.end();
  await app.close();
});

describe("size charts", () => {
  it("a product shows its own chart, or its category's; removing it leaves the product", async () => {
    const own = await s.ok(s.post("/size-charts", chart())), cats = await s.ok(s.post("/size-charts", chart({ name: "All clothes", rows: [["M", "1"]] })));
    const category = await s.ok(s.post("/categories", { nameEn: `Clothes ${newId()}`, sizeChartId: cats.id }));
    const p = await s.product({ nameEn: "Shirt", categoryId: category.id, sizeChartId: own.id, online: { published: true, slug: slug() } } as never);
    const page = async () => (await s.ok(web.get(`/store/${s.slug}/products/${p.online.slug}`))).sizeChart;
    expect(await page()).toEqual(chart());
    expect((await s.owner.send("DELETE", s.path(`/size-charts/${own.id}`))).status).toBe(204);
    expect((await now(p.id)).sizeChartId).toBeNull();
    expect(await page()).toMatchObject({ name: "All clothes" });
    expect((await s.ok(s.get("/catalogue/setup"))).sizeCharts).toHaveLength(1);
    // a save of the category that says nothing about charts keeps it
    expect(await s.ok(s.put(`/categories/${category.id}`, { nameEn: category.nameEn }))).toMatchObject({ sizeChartId: cats.id });
    expect((await s.post("/size-charts", chart({ rows: [["M"]] }))).status).toBe(400);
  });

  it("needs the plan and the right to edit products", async () => {
    const small = await approvedShop(url, staff, "plan_lite");
    expect(code(await small.owner.post(`/t/${small.slug}/size-charts`, chart()))).toBe("feature_locked");
    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
    expect((await cashier.post(s.path("/size-charts"), chart())).status).toBe(403);
  });
});

describe("more photos", () => {
  it("keeps their order, shows them on the website, and the clean-up knows them", async () => {
    const [cover, a, b, loose] = [await upload(), await upload(), await upload(), await upload()];
    const p = await s.product({ imageId: cover, gallery: [a, b], online: { published: true, slug: slug() } } as never);
    expect(p.gallery.map((g: any) => g.id)).toEqual([a, b]);
    const turned = (await s.ok(save(p, { imageId: cover, gallery: [b, a] }))).product;
    expect(turned.gallery.map((g: any) => g.id)).toEqual([b, a]);
    const shown = await s.ok(web.get(`/store/${s.slug}/products/${p.online.slug}`));
    expect(shown.photos).toHaveLength(3);
    expect(shown.photos[0].lg).toContain(cover);
    expect(shown.photos[1].lg).toContain(b);
    const files = app.get(FilesService, { strict: false }), later = new Date(Date.now() + 25 * 3_600_000);
    expect(await files.sweep(s.tenantId, later)).toBe(1); // only the one nobody uses
    expect((await s.get(`/files/${loose}`)).status).toBe(404);
    // a save that says nothing about them keeps them; taking one off lets it go
    expect((await s.ok(save(await now(p.id), { imageId: cover }))).product.gallery).toHaveLength(2);
    await s.ok(save(await now(p.id), { imageId: cover, gallery: [a] }));
    expect(await files.sweep(s.tenantId, later)).toBe(1);
    expect((await s.get(`/files/${b}`)).status).toBe(404);
  });

  it("takes 8 in all, with a cover first, and only the shop's own", async () => {
    const t = await tillShop(url, staff, admin), foreign = await upload(t), cover = await upload();
    expect((await s.post("/products", s.input({ imageId: cover, gallery: Array.from({ length: 8 }, () => newId()) } as never))).status).toBe(400);
    expect((await s.post("/products", s.input({ gallery: [cover] } as never))).status).toBe(400);
    expect((await s.post("/products", s.input({ imageId: cover, gallery: [foreign] } as never))).status).toBe(400);
  });
});

describe("medicine details", () => {
  const napa = { generic: "Paracetamol", strength: "500 mg", form: "Tablet", manufacturer: "Beximco", prescription: false };
  it("are found by the generic name, for variants too, and reach the website", async () => {
    const p = await s.product({ nameEn: "Napa", medicine: napa, online: { published: true, slug: slug() } } as never);
    const find = async (q: string) => (await s.ok(s.get(`/products?q=${encodeURIComponent(q)}`))).items.map((x: any) => x.id);
    expect(await find("paraceta")).toEqual([p.id]);
    expect((await s.ok(web.get(`/store/${s.slug}/products/${p.online.slug}`))).medicine).toEqual(napa);
    // a save that says nothing keeps them, and the search too
    await s.ok(save(await now(p.id), { nameEn: "Napa Extra" }));
    expect(await find("extra paracetamol")).toEqual([p.id]);
    await s.ok(save(await now(p.id), { medicine: { prescription: false } }));
    expect(await find("paracetamol")).toEqual([]);

    const body = s.input({ kind: "variant_parent", nameEn: "Syrup", medicine: { ...napa, generic: "Cetirizine" }, options: [{ name: "Size", values: ["60 ml"] }], variants: [{ attributes: { Size: "60 ml" }, sku: newId(), price: 5_000, cost: 100 }] } as never);
    const made = await s.ok(s.post("/products", body));
    expect(await find("cetirizine")).toHaveLength(2);
    expect(made.variants[0].medicine).toMatchObject({ generic: "Cetirizine" });
    const next = await s.ok(s.put(`/products/${made.product.id}`, { ...body, variants: [], medicine: { generic: "Loratadine", prescription: true } }, { "if-match": String(made.product.version) }));
    expect(next.variants[0].medicine).toMatchObject({ generic: "Loratadine", prescription: true });
    expect(await find("loratadine")).toHaveLength(2);
  });

  it("the till gets them with the products", async () => {
    const p = await s.product({ nameEn: "Ace", medicine: napa } as never);
    const boot = await s.ok(s.get("/pos/bootstrap"));
    expect(boot.products.find((x: any) => x.id === p.id).medicine).toMatchObject({ generic: "Paracetamol" });
  });

  it("need the plan", async () => {
    const small = await approvedShop(url, staff, "plan_lite"), unitId = (await small.owner.get(`/t/${small.slug}/catalogue/setup`)).body.units[0].id;
    const r = await small.owner.send("POST", `/t/${small.slug}/products`, s.input({ unitId, medicine: napa } as never), { "idempotency-key": newId() });
    expect([code(r), r.body.error.details]).toEqual(["feature_locked", { feature: "pack.pharmacy" }]);
  });
});
