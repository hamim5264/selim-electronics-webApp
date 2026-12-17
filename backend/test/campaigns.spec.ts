// SMS campaigns: who gets one, what it costs, when it goes, stopping it, and "no more offers".
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { CampaignsService } from "../src/modules/growth/campaigns.service.js";
import { clearLimits, client, connect, startApp } from "./setup/helpers.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { stockShop, type Shop } from "./setup/stock.js";
import { tillShop, type Till } from "./setup/till.js";

let app: INestApplication, url: string, admin: pg.Client, staff: Client, s: Till, other: Till, poor: Shop, web: Client;
const phone = () => `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const person = async (more: object = {}, t: Shop = s) => t.ok(t.post("/customers", { nameEn: "Rahim Uddin", phone: phone(), ...more }));
const tagged = async (n: number, more: object = {}) => { const tag = `t${newId().slice(-8)}`, people = []; for (let i = 0; i < n; i++) people.push(await person({ tags: [tag], ...more })); return { tag, people }; };
const draft = (tag: string, more: object = {}) => ({ audience: { tag }, body: "{shop}: 10% off today, {name}. No offers: {stop}", ...more });
const preview = (b: object) => s.ok(s.post("/campaigns/preview", b));
/** Agrees to what the preview says. */
const create = async (b: object, more: object = {}, key = newId()) => { const p = await preview(b); return s.post("/campaigns", { id: newId(), name: "Friday offer", ...b, people: p.people, parts: p.parts, ...more }, key); };
/** tomorrow at this hour in Dhaka */
const at = (hour: number) => { const d = new Date(Date.now() + 6 * 3600_000 + 86_400_000); d.setUTCHours(hour, 5, 0, 0); return new Date(d.getTime() - 6 * 3600_000); };
const run = (now = at(12)) => app.get(CampaignsService).run(s.tenantId, now);
const one = async (id: string) => (await s.ok(s.get("/campaigns"))).items.find((c: any) => c.id === id);
const sent = async (id: string) => (await admin.query("select m.to, m.body, m.status, m.segments, m.credits from messages m where campaign_id = $1 order by m.id", [id])).rows;
/** Starts tomorrow, so the job that runs beside these tests leaves it alone. */
const later = { sendAt: at(11).toISOString() };

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await tillShop(url, staff, admin);
  other = await tillShop(url, staff, admin);
  poor = await stockShop(url, staff, admin, "plan_starter");
  web = client(url);
});
afterAll(async () => {
  await admin.end();
  await app.close();
});
beforeEach(clearLimits);

describe("who and how much", () => {
  it("finds people by tag, group, buying and address; who said no is left out", async () => {
    const { tag, people } = await tagged(3);
    await person({ tags: [tag], noOffers: true });
    await person({ tags: [tag], optInSms: false });
    await person({ tags: [tag] }, other);
    const p = await preview(draft(tag));
    expect(p).toMatchObject({ people: 3, optedOut: 2, enough: true });
    expect(p.parts).toBe(3 * p.each.max);
    expect(p.sample).toMatch(/^Test Shop: 10% off today, Rahim Uddin\. No offers: http/);
    const product = await s.stocked(5);
    await s.ok(s.sell([s.line(product, 2)], { customerId: people[0].id }));
    const count = async (audience: object) => (await preview(draft(tag, { audience: { tag, ...audience } }))).people;
    expect(await count({ boughtDays: 7 })).toBe(1);
    expect(await count({ quietDays: 7 })).toBe(2);
    expect(await count({ spentOver: 30_000 })).toBe(1);
    expect(await count({ spentOver: 30_001 })).toBe(0);
    await s.ok(s.post(`/customers/${people[1].id}/addresses`, { label: "Home", line: "Road 1", area: "Savar", district: "Dhaka" }));
    expect(await count({ district: "dhaka", area: "Savar" })).toBe(1);
    expect(await count({ district: "Dh%" })).toBe(0);
    expect(await count({ hasDue: true })).toBe(0);
    // Bangla counts in smaller parts.
    expect((await preview(draft(tag, { body: "আজ সব পণ্যে দশ শতাংশ ছাড়! আজই দোকানে আসুন, {name}। অফার আর না চাইলে এখানে চাপুন: {stop}" }))).each.min).toBeGreaterThan(1);
  });
  it("needs the plan and the right", async () => {
    const { tag } = await tagged(1);
    expect((await poor.post("/campaigns/preview", draft(tag))).body.error.code).toBe("feature_locked");
    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect((await s.post("/campaigns/preview", draft(tag), newId(), cashier)).body.error.code).toBe("forbidden");
    expect((await s.post("/campaigns/preview", draft(tag, { body: "Use {coupon} today" }))).body.error.code).toBe("validation_failed");
  });
});

describe("sending", () => {
  it("only what was agreed, once, between 10 and 20", async () => {
    const { tag } = await tagged(3);
    expect((await create(draft(tag), { people: 2 })).body.error).toMatchObject({ code: "price_changed", details: { people: 3 } });
    const key = newId(), c = (await create(draft(tag), later, key)).body;
    expect(c).toMatchObject({ status: "scheduled", people: 3 });
    const p = await preview(draft(tag));
    expect((await s.ok(s.post("/campaigns", { id: c.id, name: "Friday offer", ...draft(tag), people: p.people, parts: p.parts, ...later }))).id).toBe(c.id); // the same page sent it again
    expect(await run(at(9))).toBe(false);
    await run(at(21));
    expect(await sent(c.id)).toEqual([]);
    await Promise.all([run(), run(), run()]);
    await run();
    const list = await sent(c.id);
    expect(list).toHaveLength(3);
    expect(new Set(list.map((m) => m.to)).size).toBe(3);
    expect(list.every((m) => m.status === "sent")).toBe(true);
    expect(await one(c.id)).toMatchObject({ status: "done", result: { waiting: 0, sent: 3, failed: 0, parts: c.parts } });
    expect((await other.ok(other.get("/campaigns"))).items).toEqual([]);
    expect((await other.post(`/campaigns/${c.id}/act`, { action: "cancel" })).status).toBe(404);
  });
  it("asked for at night, it waits for the morning", async () => {
    const { tag } = await tagged(1), c = await s.ok(create(draft(tag), { sendAt: at(22).toISOString() }));
    expect(new Date(new Date(c.sendAt).getTime() + 6 * 3600_000).getUTCHours()).toBe(10);
    await s.ok(s.post(`/campaigns/${c.id}/act`, { action: "cancel" }));
  });
  it("pause, go on, cancel; who said no meanwhile gets nothing", async () => {
    const { tag, people } = await tagged(3), c = await s.ok(create(draft(tag), later));
    await s.ok(s.post(`/campaigns/${c.id}/act`, { action: "pause" }));
    await run();
    expect(await sent(c.id)).toEqual([]);
    const { code } = (await admin.query("select stop_code as code from customers where id = $1", [people[0].id])).rows[0];
    expect((await web.get(`/store/${s.slug}/offers/${code}`)).body).toEqual({ shop: "Test Shop", shopBn: "Test Shop", stopped: false });
    expect((await web.get(`/store/${other.slug}/offers/${code}`)).status).toBe(404);
    expect((await web.post(`/store/${s.slug}/offers/${code}`, { stop: true })).body.stopped).toBe(true);
    expect((await s.ok(s.get(`/customers/${people[0].id}`))).noOffers).toBe(true);
    await s.ok(s.post(`/campaigns/${c.id}/act`, { action: "resume" }));
    await run();
    expect((await sent(c.id)).map((m) => m.to)).not.toContain(people[0].phone);
    expect(await one(c.id)).toMatchObject({ status: "done", result: { sent: 2, skipped: 1 } });
    expect((await s.post(`/campaigns/${c.id}/act`, { action: "cancel" })).body.error.code).toBe("validation_failed");
    const d = await s.ok(create(draft((await tagged(2)).tag), later));
    await s.ok(s.post(`/campaigns/${d.id}/act`, { action: "cancel" }));
    await run();
    expect(await one(d.id)).toMatchObject({ status: "cancelled", result: { sent: 0, skipped: 2, waiting: 0 } });
  });
  it("without credit it isn't taken; when credit runs out on the way it stops and goes on later", async () => {
    const { tag } = await tagged(3), c = await s.ok(create(draft(tag, { body: "Big sale today, {name}!" }), later));
    expect(c.parts).toBe(3);
    const used = (await s.ok(s.get("/campaigns"))).sms.used;
    const limit = (n: number) => admin.query("insert into tenant_overrides (id, tenant_id, kind, key, value, reason, created_by) values ($1, $2, 'limit', 'limit.sms_month', $3, 'test', 'test')", [newId(), s.tenantId, n]);
    await limit(used + 2);
    expect((await create(draft(tag), later)).body.error?.code).toBe("limit_reached");
    await run();
    expect(await one(c.id)).toMatchObject({ status: "paused", reason: "credits", result: { sent: 2, waiting: 1 } });
    await admin.query("delete from tenant_overrides where tenant_id = $1 and key = 'limit.sms_month'", [s.tenantId]);
    await limit(10_000);
  });
});

describe("what it brought", () => {
  it("sales with its coupon by people who got it", async () => {
    const now = new Date().toISOString();
    const offer = await s.ok(s.post("/promotions", { name: "Friday", type: "percent_off", value: 10, scope: { all: true }, couponCode: `FRI${newId().slice(-4).toUpperCase()}`, startsAt: now, active: true, channels: ["pos"], stackable: false }));
    const { tag, people } = await tagged(2), stranger = await person();
    const c = await s.ok(create(draft(tag, { body: "Code {coupon} gives 10% off", promotionId: offer.id }), later));
    expect(c.coupon).toBe(offer.couponCode);
    await run();
    expect((await sent(c.id))[0]?.body).toBe(`Code ${offer.couponCode} gives 10% off`);
    await admin.query("update sms_campaigns set started_at = now() - interval '1 minute' where id = $1", [c.id]);
    const product = await s.stocked(5, { vatRate: 0 } as never);
    const redeem = (customerId: string) => admin.query("insert into promotion_redemptions (tenant_id, promotion_id, sale_id, customer_id, amount) select $1, $2, id, $3, 1500 from sales where customer_id = $3 order by id desc limit 1", [s.tenantId, offer.id, customerId]);
    for (const id of [people[0].id, stranger.id]) {
      await s.ok(s.sell([s.line(product)], { customerId: id }));
      await redeem(id);
    }
    expect((await one(c.id)).sales).toEqual({ count: 1, amount: 15_000, discount: 1500 });
  });
});
