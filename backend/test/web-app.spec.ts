// The installable app: a manifest with the shop's own name and picture, and the platform's for everybody else.
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, expect, it } from "vitest";
import { connect, startApp } from "./setup/helpers.js";
import { moneyShop, type MoneyShop } from "./setup/money.js";
import { staffClient, type Client } from "./setup/shop.js";

let app: INestApplication, url: string, admin: pg.Client, staff: Client, s: MoneyShop;
const read = (path: string) => fetch(`${url}${path}`, { redirect: "manual" });

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await moneyShop(url, staff, admin);
});
afterAll(async () => { await admin.end(); await app.close(); });

it("gives the shop's name, start page, icons and shortcuts", async () => {
  const res = await read(`/shops/${s.slug}/app.webmanifest?base=/shop/`), m = (await res.json()) as any;
  expect(res.headers.get("content-type")).toContain("application/manifest+json");
  const [row] = (await admin.query("select name_en, name_bn, default_lang from tenants where id = $1", [s.tenantId])).rows;
  expect(m).toMatchObject({ name: row.default_lang === "bn" ? row.name_bn ?? row.name_en : row.name_en, start_url: `/shop/${s.slug}/admin/dashboard`, scope: "/shop/", display: "standalone", id: `/shop/${s.slug}/` });
  expect(m.shortcuts.map((x: any) => x.url)).toEqual(["pos", "khata", "orders"].map((p) => `/shop/${s.slug}/admin/${p}`));
  expect(m.icons.map((i: any) => i.purpose)).toEqual(["any", "maskable", "any", "maskable"]);
  expect(m.icons[0].src).toBe("/shop/icons/app-192.png"); // no picture of its own yet
});

it("ignores a page address that isn't a folder", async () => {
  for (const base of ["https://bad.example/", "//bad.example/", "/a/../b/", "/a"]) {
    const m = (await (await read(`/shops/${s.slug}/app.webmanifest?base=${encodeURIComponent(base)}`)).json()) as any;
    expect(m.scope).toBe("/");
  }
});

it("draws the shop's own picture in every size, with room around the one a phone may cut", async () => {
  const red = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#ff0000" } }).png().toBuffer();
  const v = (await s.ok(s.get("/settings"))).business, put = await s.put("/settings/business", { ...v.value, logo: v.value.logo, favicon: `data:image/png;base64,${red.toString("base64")}` }, { "if-match": String(v.version) });
  expect(put.status).toBe(200);
  const m = (await (await read(`/shops/${s.slug}/app.webmanifest`)).json()) as any;
  expect(m.icons[3].src).toContain(`/api/v1/shops/${s.slug}/app-icon/512-full?v=`);
  const res = await fetch(new URL(m.icons[3].src, url)), bytes = Buffer.from(await res.arrayBuffer());
  expect(res.headers.get("content-type")).toBe("image/png");
  expect(await sharp(bytes).metadata()).toMatchObject({ width: 512, height: 512, hasAlpha: false });
  const at = async (x: number, y: number) => [...(await sharp(bytes).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer())];
  expect(await at(5, 5)).toEqual([255, 255, 255]);
  expect((await at(256, 256))[1]).toBeLessThan(10);
  expect((await read(`/shops/${s.slug}/app-icon/9999`)).status).toBe(404);
});

it("has one for the platform, and none for a shop that doesn't exist", async () => {
  expect(((await (await read("/app.webmanifest")).json()) as any)).toMatchObject({ start_url: "/signin?app=1", display: "standalone" });
  const icon = await read("/app-icon/192?base=/x/");
  expect([icon.status, icon.headers.get("location")]).toEqual([302, "/x/icons/app-192.png"]);
  expect((await read("/shops/no-such-shop/app.webmanifest")).status).toBe(404);
});
