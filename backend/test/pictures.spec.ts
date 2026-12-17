// Photos of people, a shop's logo and tab icon, and the platform's own name and logos: all public, all redrawn by us.
import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import sharp, { type Metadata } from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dhakaDay } from "@devengine/core/time";
import { brandShort, brandText, setBrandName } from "../src/common/brand.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { clearLimits, client, connect, startApp } from "./setup/helpers.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { tillShop, type Till } from "./setup/till.js";

let app: NestExpressApplication, url: string, admin: pg.Client, owner: Client & { staffId: string }, viewer: Client, s: Till, red: Buffer, wide: Buffer;
const picture = (w: number, h: number, background: string) => sharp({ create: { width: w, height: h, channels: 3, background } }).withExif({ IFD0: { Copyright: "secret place" } }).jpeg().toBuffer();
const send = (c: Client, path: string, bytes: Buffer, type = "image/jpeg") => c.send("PUT", path, bytes, { "content-type": type });
/** Loads a public address the way anybody would. */
const load = async (path: string) => { const r = await fetch(`${url.replace("/api/v1", "")}${path}`); return { status: r.status, type: r.headers.get("content-type"), bytes: Buffer.from(await r.arrayBuffer()) }; };
const dataUrl = (b: Buffer, type = "image/jpeg") => `data:${type};base64,${b.toString("base64")}`;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  owner = await staffClient(url, admin, "owner");
  viewer = await staffClient(url, admin, "viewer");
  s = await tillShop(url, owner, admin);
  red = await picture(900, 600, "#ff0000");
  wide = await picture(1600, 400, "#00aa00");
});
beforeEach(clearLimits);
afterAll(async () => {
  await admin?.end();
  await app?.close();
});

describe("a person's photo", () => {
  it("is drawn again as a square without its hidden data, and anybody can load it", async () => {
    const m = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect((await m.get("/me")).body.user.avatar).toBeNull();
    const { avatar } = (await send(m, "/me/avatar", red)).body;
    const got = await load(avatar);
    expect(got).toMatchObject({ status: 200, type: "image/webp" });
    expect(await sharp(got.bytes).metadata()).toSatisfy((m: Metadata) => m.width === 400 && m.height === 400 && m.format === "webp" && !m.exif);
    expect((await m.get("/me")).body.user.avatar).toBe(avatar);
    expect((await s.get("/staff")).body.members.find((x: { id: string }) => x.id === m.memberId).avatar).toBe(avatar);
    expect((await owner.get(`/platform/tenants/${s.tenantId}/care`)).body.people.find((x: { memberId: string }) => x.memberId === m.memberId).avatar).toBe(avatar);
    // A new one takes its place and the old file is gone; then none.
    const next = (await send(m, "/me/avatar", wide)).body.avatar;
    expect(next).not.toBe(avatar);
    expect((await load(avatar)).status).toBe(404);
    expect((await m.send("DELETE", "/me/avatar")).body).toEqual({ avatar: null });
    expect((await load(next)).status).toBe(404);
  });

  it("refuses what isn't a picture, too much of it, and people who aren't signed in", async () => {
    const m = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect((await send(m, "/me/avatar", Buffer.from("<script>alert(1)</script>"))).status).toBe(400);
    expect((await send(m, "/me/avatar", red, "text/html")).status).toBe(400);
    expect((await send(m, "/me/avatar", Buffer.alloc(6 * 1024 * 1024, 1))).status).toBe(413);
    expect((await send(client(url), "/me/avatar", red)).status).toBe(401);
    expect((await load("/api/v1/media/people/img/..%2f..%2fsecret")).status).toBe(404);
  });

  it("of the platform's team is on the team page and beside its answers", async () => {
    const { avatar } = (await send(owner, "/platform/auth/account/avatar", red)).body;
    expect((await load(avatar)).status).toBe(200);
    expect((await owner.get("/platform/auth/account")).body.avatar).toBe(avatar);
    expect((await viewer.get("/platform/team")).body.find((x: { id: string }) => x.id === owner.staffId).avatar).toBe(avatar);
    const shopPhoto = (await send(s.owner, "/me/avatar", wide)).body.avatar;
    const t = (await s.post("/tickets", { subject: "Printer", category: "technical", body: "It is quiet" })).body;
    expect(t.messages[0].avatar).toBe(shopPhoto);
    const answered = (await owner.post(`/platform/tickets/${t.id}/messages`, { body: "Switch it on" })).body;
    expect(answered.messages.map((m: { avatar: string }) => m.avatar)).toEqual([shopPhoto, avatar]);
    expect((await s.get("/tickets")).body.find((x: { id: string }) => x.id === t.id).messages[1].avatar).toBe(avatar);
    const { rows } = await admin.query("select action from audit_log where actor_id = $1 order by at desc limit 5", [owner.staffId]);
    expect(rows.map((r: { action: string }) => r.action)).toContain("team.picture");
  });

  it("of a website's customer shows on their account and in the shop's customer list", async () => {
    await s.ok(s.post("/storefront/publish", { note: "First" }));
    const web = client(url), phone = "01755500991", at = (p: string) => `/store/${s.slug}${p}`;
    const { devCode } = await s.ok(web.post(at("/otp"), { phone, purpose: "login" }));
    await s.ok(web.post(at("/otp/verify"), { phone, purpose: "login", code: devCode }));
    expect((await send(client(url), at("/account/avatar"), red)).status).toBe(401);
    const { avatar } = (await send(web, at("/account/avatar"), red)).body;
    expect((await load(avatar)).status).toBe(200);
    expect((await web.get(at("/account"))).body.avatar).toBe(avatar);
    const c = await s.ok(s.post("/customers", { nameEn: "Web Buyer", phone, priceListId: null, creditLimit: null, groupId: null, optInSms: false, tags: [] }));
    expect((await s.get("/customers?q=Web")).body.items.find((x: { id: string }) => x.id === c.id).avatar).toBe(avatar);
    expect((await s.get(`/customers/${c.id}`)).body.avatar).toBe(avatar);
    expect((await web.send("DELETE", at("/account/avatar"))).body.avatar).toBeNull();
  });
});

describe("a shop's logo and tab icon", () => {
  const save = async (patch: object) => {
    const { business } = (await s.get("/settings")).body;
    return s.owner.send("PUT", `/t/${s.slug}/settings/business`, { ...business.value, ...patch }, { "if-match": String(business.version) });
  };
  const tenant = async () => (await s.get("/context")).body.tenant;

  it("become public files when the settings are saved, and go when they are taken away", async () => {
    expect(await tenant()).toMatchObject({ logo: null, favicon: null });
    expect((await save({ logo: dataUrl(wide), favicon: dataUrl(red) })).status).toBe(200);
    const t = await tenant(), logo = await load(t.logo), icon = await load(t.favicon);
    expect(await sharp(logo.bytes).metadata()).toSatisfy((m: Metadata) => m.width === 640 && m.height === 160 && m.format === "png" && !m.exif);
    expect(icon.type).toBe("image/png");
    expect(await sharp(icon.bytes).metadata()).toMatchObject({ format: "png", width: 192, height: 192, hasAlpha: true });
    expect((await client(url).get(`/store/${s.slug}/info`)).body).toMatchObject({ logo: t.logo, favicon: t.favicon });
    expect((await s.owner.get("/me")).body.memberships.find((m: { slug: string }) => m.slug === s.slug).logo).toBe(t.logo);
    expect((await owner.get("/platform/state")).body.tenants.find((x: { id: string }) => x.id === s.tenantId)).toMatchObject({ logo: t.logo, favicon: t.favicon });
    await save({ phone: "01711000002" });
    expect((await tenant()).logo).toBe(t.logo); // the same picture keeps its address
    await save({ logo: undefined });
    expect(await tenant()).toMatchObject({ logo: null, favicon: t.favicon });
    expect((await load(t.logo)).status).toBe(404);
  });

  it("refuses a file that only says it is a picture, and the night fills in what is missing", async () => {
    expect((await save({ logo: dataUrl(Buffer.from("no picture"), "image/png") })).status).toBe(400);
    expect((await tenant()).logo).toBeNull();
    await save({ logo: dataUrl(wide) });
    await admin.query("update tenants set logo_key = null where id = $1", [s.tenantId]);
    await app.get(ShopJobs, { strict: false }).sweepFiles();
    expect((await load((await tenant()).logo)).status).toBe(200);
    await admin.query("update tenants set logo_key = null where id = $1", [s.tenantId]); // saved before logos had a public copy
    expect(await app.get(ShopJobs, { strict: false }).publishBrands()).toBe(1);
    expect((await load((await tenant()).logo)).status).toBe(200);
    expect(await app.get(ShopJobs, { strict: false }).publishBrands()).toBe(0);
  });
});

describe("the platform's own name and logos", () => {
  it("are public, changed only by whoever may change settings, and fall back to the ones that came with it", async () => {
    const site = async () => (await client(url).get("/site")).body.brand;
    expect(await site()).toEqual({ name: "DevEngine POS", logo: null, logoDark: null, icon: null });
    expect((await send(viewer, "/platform/branding/logo", wide)).status).toBe(403);
    expect((await send(owner, "/platform/branding/banner", wide)).status).toBe(400);
    const b = (await send(owner, "/platform/branding/logo", wide)).body;
    await send(owner, "/platform/branding/icon", red);
    expect((await load(b.logo)).type).toBe("image/png");
    expect(await site()).toMatchObject({ logo: b.logo, logoDark: null, icon: expect.stringContaining("-icon.png") });
    expect((await owner.send("DELETE", "/platform/branding/logo")).body.logo).toBeNull();
    expect((await load(b.logo)).status).toBe(404);
    await owner.send("DELETE", "/platform/branding/icon");
  });

  it("puts the new name in messages and on shops' websites", async () => {
    const { general } = (await owner.get("/platform/settings")).body;
    expect((await owner.put("/platform/settings/general", { ...general, name: "Dokan POS" })).status).toBe(204);
    expect((await client(url).get("/site")).body.brand.name).toBe("Dokan POS");
    expect((await client(url).get(`/store/${s.slug}/info`)).body.platform).toBe("Dokan POS");
    expect(brandShort()).toBe("Dokan");
    expect(brandText("Your DevEngine plan on DevEngine POS · ডেভইঞ্জিন")).toBe("Your Dokan plan on Dokan POS · Dokan");
    await owner.put("/platform/settings/general", general);
    expect(brandShort()).toBe("DevEngine");
    setBrandName("DevEngine POS");
  });
});

describe("customer apps and adverts of the landing page", () => {
  const day = (n: number) => dhakaDay(new Date(Date.now() + n * 86400_000));
  const site = async () => (await client(url).get("/site")).body;
  const appOf = (o: object = {}) => ({ id: "a1", on: true, name: "Shop app", by: "A shop", text: "", icon: "", shot: "", playUrl: "https://play.google.com/store/apps/details?id=x", appleUrl: "", ...o });
  const ad = (o: object = {}) => ({ id: "d1", on: true, title: "An offer", text: "", image: "", look: "card", button: "", href: "", place: "top", from: "", until: "", ...o });

  it("show what is on and runs today, with pictures only the right role may add", async () => {
    const { content } = (await owner.get("/platform/settings")).body, save = (o: object) => owner.put("/platform/settings/content", { ...content, ...o });
    expect((await send(viewer, "/platform/site-pictures/icon", red)).status).toBe(403);
    expect((await send(owner, "/platform/site-pictures/avatar", red)).status).toBe(400);
    const icon = (await send(owner, "/platform/site-pictures/icon", red)).body, shot = (await send(owner, "/platform/site-pictures/wide", wide)).body, old = (await send(owner, "/platform/site-pictures/wide", red)).body;
    expect(await sharp((await load(shot.url)).bytes).metadata()).toSatisfy((m: Metadata) => m.width === 1600 && m.height === 400 && m.format === "webp" && !m.exif);

    const customerApps = [appOf({ icon: icon.key, shot: shot.key }), appOf({ id: "a2", name: "Hidden", on: false })];
    expect((await save({ customerApps, ads: [ad({ image: old.key, look: "picture", from: day(0), until: day(0), href: "https://example.com" }), ad({ id: "d2", title: "Off", on: false }), ad({ id: "d3", title: "Over", until: day(-1) }), ad({ id: "d4", title: "Later", from: day(1) })] })).status).toBe(204);
    const now = await site();
    expect(now.customerApps).toEqual([{ name: "Shop app", by: "A shop", text: "", playUrl: "https://play.google.com/store/apps/details?id=x", appleUrl: "", icon: icon.url, shot: shot.url }]);
    expect(now.ads).toEqual([{ title: "An offer", text: "", look: "picture", button: "", href: "https://example.com", place: "top", image: old.url }]);
    expect(JSON.stringify(now)).not.toContain("Later");
    expect((await owner.get("/platform/site-pictures")).body).toEqual({ [icon.key]: icon.url, [shot.key]: shot.url, [old.key]: old.url });

    await save({ customerApps, ads: [], show: { ...content.show, customerApps: false } });
    expect(await site()).toMatchObject({ customerApps: [], ads: [] });
    expect((await load(old.url)).status).toBe(404); // nothing uses it any more
    expect((await load(icon.url)).status).toBe(200); // hidden, still used
  });

  it("refuse unsafe links and wrong pictures, and never take the platform's own icon away", async () => {
    const { content } = (await owner.get("/platform/settings")).body, save = (o: object) => owner.put("/platform/settings/content", { ...content, ...o }).then((r: { status: number }) => r.status);
    for (const href of ["javascript:alert(1)", "http://example.com", "example.com"]) expect(await save({ ads: [ad({ href })] })).toBe(400);
    expect(await save({ customerApps: [appOf({ name: " " })] })).toBe(400);
    expect(await save({ ads: [ad({ look: "picture" })] })).toBe(400);
    expect(await save({ ads: [ad({ from: day(2), until: day(1) })] })).toBe(400);
    expect(await save({ ads: [ad({ image: `${s.tenantId}/img/${s.tenantId}-lg.webp` })] })).toBe(400);
    const b = (await send(owner, "/platform/branding/icon", red)).body.icon as string, key = b.replace("/api/v1/media/", "");
    expect(await save({ ads: [], customerApps: [appOf({ icon: key })] })).toBe(204);
    expect(await save({ ads: [], customerApps: [] })).toBe(204);
    expect((await load(b)).status).toBe(200);
    await owner.send("DELETE", "/platform/branding/icon");
  });

  it("content saved before they existed keeps its words", async () => {
    const { content } = (await owner.get("/platform/settings")).body, { customerApps: _a, ads: _b, ...rest } = content, { customerApps: _c, ads: _d, ...show } = content.show;
    await admin.query("update platform_settings set value = $1 where key = 'content'", [JSON.stringify({ ...rest, headlineTop: "From before", show, app: { playUrl: "", appleUrl: "", message: "Soon" } })]);
    expect((await owner.get("/platform/settings")).body.content).toMatchObject({ headlineTop: "From before", customerApps: [], ads: [], app: { message: "Soon" }, show: { customerApps: true, ads: true } });
    await owner.put("/platform/settings/content", content);
  });
});
