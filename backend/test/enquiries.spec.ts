// Websites by kind of business: messages from the website reach the shop and nobody else, and every design can go live
// on the plans that have it.
import type { INestApplication } from "@nestjs/common";
import { TEMPLATES, THEMES, applyDesign } from "@devengine/core/themes";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { client, connect, startApp } from "./setup/helpers.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { stockShop } from "./setup/stock.js";

type Shop = Awaited<ReturnType<typeof stockShop>>;
let app: INestApplication, url: string, admin: pg.Client, staff: Client, s: Shop, other: Shop, small: Shop, web: Client;
const from = (ip = `103.${[0, 0, 0].map(() => 1 + Math.floor(Math.random() * 250)).join(".")}`) => ({ "x-forwarded-for": ip });
const ask = (more: object = {}, ip = from(), slug = s.slug) => web.send("POST", `/store/${slug}/enquiries`, { id: newId(), name: "Karim Mia", phone: "01712345678", ...more }, ip);
const list = async (status = "new", t = s) => t.ok(t.get(`/enquiries?status=${status}`));

beforeAll(async () => {
  ({ app, url } = await startApp({}));
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await stockShop(url, staff, admin);
  other = await stockShop(url, staff, admin);
  small = await stockShop(url, staff, admin, "plan_starter");
  web = client(url);
  for (const t of [s, other]) await t.ok(t.post("/storefront/publish", { note: "First" }));
});
afterAll(async () => { await admin.query("delete from design_items"); await admin.end(); await app.close(); });

describe("messages from the website", () => {
  it("arrive once, with a notice, and only at the shop they were sent to", async () => {
    const id = newId(), body = { id, about: "Flat 5B", topic: "Visit a flat", date: "2026-12-24", message: "After 4 pm please" };
    expect((await ask(body)).status).toBe(204);
    expect((await ask(body)).status).toBe(204);
    const got = await list();
    expect(got.counts).toEqual({ new: 1, contacted: 0, closed: 0 });
    expect(got.items[0]).toMatchObject({ ...body, name: "Karim Mia", phone: "01712345678", status: "new", note: "", by: null });
    expect((await list("new", other)).items).toEqual([]);
    const notices = (await s.owner.get(`/t/${s.slug}/notices`)).body.items.filter((n: { link?: string }) => n.link === "online-store/enquiries");
    expect(notices).toHaveLength(1);
    expect((await other.owner.put(`/t/${other.slug}/enquiries/${id}`, { status: "closed", note: "" })).status).toBe(404);
  });

  it("a program that fills in the hidden field is told the same as a person, and nothing is kept", async () => {
    const before = (await list()).counts.new;
    expect((await ask({ site: "https://spam.example" })).status).toBe(204);
    expect((await list()).counts.new).toBe(before);
  });

  it("need a name and a Bangladeshi number, and one visitor can't flood the shop", async () => {
    for (const bad of [{ name: " " }, { phone: "12345" }, { date: "tomorrow" }, { message: "x".repeat(1001) }]) expect((await ask(bad)).status).toBe(400);
    const ip = from();
    for (let i = 0; i < 20; i++) expect((await ask({}, ip)).status).toBe(204);
    expect((await ask({}, ip)).body.error.code).toBe("rate_limited");
    expect((await ask()).status).toBe(204);
  });

  it("the shop moves them on and writes a note; a person without the website permission can't", async () => {
    const e = (await list()).items.at(-1);
    expect((await s.put(`/enquiries/${e.id}`, { status: "contacted", note: "Comes on Friday" })).status).toBe(204);
    expect((await list("contacted")).items[0]).toMatchObject({ id: e.id, note: "Comes on Friday", by: expect.any(String) });
    expect((await admin.query("select count(*)::int as n from audit_log where tenant_id = $1 and action = 'enquiry.contacted'", [s.tenantId])).rows[0].n).toBe(1);
    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect((await cashier.put(`/t/${s.slug}/enquiries/${e.id}`, { status: "closed", note: "" })).status).toBe(403);
    expect((await cashier.get(`/t/${s.slug}/enquiries`)).status).toBe(403);
  });
});

describe("designs by kind of business", () => {
  const put = async (t: Shop, key: string) => {
    const v = await t.ok(t.get("/storefront"));
    await t.ok(t.put("/storefront/draft", { doc: applyDesign(v.draft, key, "Shop"), seen: v.draftVersion }));
    return t.post("/storefront/publish", {});
  };
  it("every one can be saved, put live and read by a visitor", async () => {
    for (const x of TEMPLATES) {
      expect((await put(s, x.key)).status, x.key).toBeLessThan(300);
      const store = await s.ok(web.get(`/store/${s.slug}/info`));
      expect(JSON.stringify(store), x.key).toContain(`"themeKey":"${x.theme ?? "gadget"}"`);
      expect((await web.get(`/store/${s.slug}/home`)).status, x.key).toBe(200);
    }
  });
  it("a shop without the store builder changes words and pictures of its design, but not which sections there are", async () => {
    expect((await put(small, "general")).status).toBeLessThan(300);
    const save = async (f: (home: any[]) => any[]) => { const v = await small.ok(small.get("/storefront")); return small.put("/storefront/draft", { doc: { ...v.draft, home: f(v.draft.home) }, seen: v.draftVersion }); };
    expect((await save((h) => h.map((x, i) => (i ? x : { ...x, settings: { ...x.settings, text: "Our own words" }, hidden: true })))).status).toBeLessThan(300);
    for (const f of [(h: any[]) => h.slice(1), (h: any[]) => [...h].reverse(), (h: any[]) => [...h, { ...h[0], id: "more" }]]) expect((await save(f)).body.error.details.feature).toBe("storefront.builder");
  });
  it("the plan decides: the cheapest has the basic ones, and Super Admin can give it one more", async () => {
    const basic = (k: string) => THEMES.find((t) => t.key === k)?.tier === "basic";
    for (const x of TEMPLATES.filter((t) => t.tier === "basic" && t.theme && basic(t.theme))) expect((await put(small, x.key)).status, x.key).toBeLessThan(300);
    const no = await put(small, "estate_project");
    expect(no.status).toBeGreaterThanOrEqual(400);
    const rule = { status: "active", badge: "", planIds: ["plan_enterprise"], tenantIds: [small.tenantId] };
    const given = await staff.put("/platform/designs", { items: [{ kind: "theme", key: "mohol", rule }, { kind: "template", key: "estate_project", rule }, { kind: "palette", key: THEMES.find((t) => t.key === "mohol")!.palette, rule }] });
    expect(given.status, JSON.stringify(given.body)).toBeLessThan(300);
    expect((await put(small, "estate_project")).status).toBeLessThan(300);
  });
});
