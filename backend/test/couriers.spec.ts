// H5: couriers as data. A courier DevEngine has no code for is added through the Super Admin API, then used by a shop:
// connect, book, track, cancel, webhooks, payouts. Everything talks to a small fake courier server.
import { createHmac } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { BUILTIN_COURIERS } from "@devengine/core/couriers/builtin";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { isInside } from "../src/modules/couriers/http.js";
import { sameName } from "../src/modules/couriers/couriers.service.js";
import { addCourier, fakeCourier, orderTools, zoomDefinition, type FakeCourier } from "./setup/courier.js";
import { client, connect, startApp } from "./setup/helpers.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { stockShop } from "./setup/stock.js";
import { tillShop, type Till } from "./setup/till.js";
import { parseEnv } from "../src/config/env.js";
import { TenantDb } from "../src/db/tenant-db.js";
import { TenantVault } from "../src/modules/couriers/vault.js";

let app: INestApplication;
let url: string;
let admin: pg.Client;
let staff: Client;
let s: Till;
let o: ReturnType<typeof orderTools>;
let zoom: FakeCourier;
const KEY = `zoom${newId().slice(-6)}`;
const AREA = { city: { id: "1", name: "Dhaka" }, zone: { id: "11", name: "Savar" } };
const keys = () => ({ user: zoom.state.keys.user, pass: zoom.state.keys.pass, hub: "7" });
const connectZoom = (c = s) => c.put(`/couriers/${KEY}`, { sandbox: true, fields: keys(), storeName: "Uttara hub" });
const book = (id: string, more: object = {}, c?: Client, key?: string) => o.act(id, "shipments", { courier: KEY, weightKg: 1.5, area: AREA, ...more }, c, key);
const packed = async (qty = 1, more: Record<string, unknown> = {}) => o.packed([s.line(await s.stocked(qty + 2), qty)], more);
const booked = async (more: Record<string, unknown> = {}) => (await s.ok(book((await packed(1, more)).id))).order;

/** The courier calling us. */
async function hook(shop: Till, body: object, opts: { secret?: string; raw?: string } = {}) {
  const h = await shop.ok(shop.get(`/couriers/${KEY}/webhook`));
  const text = opts.raw ?? JSON.stringify(body), path = new URL(h.url).pathname.replace(/^.*\/hooks/, "/hooks");
  const sign = createHmac("sha256", opts.secret ?? h.secret).update(text).digest("hex");
  const r = await fetch(`${url}${path}`, { method: "POST", headers: { "content-type": "application/json", "x-zoom-sign": sign }, body: text });
  return { status: r.status, body: await r.json() };
}

beforeAll(async () => {
  zoom = await fakeCourier();
  ({ app, url } = await startApp({ COURIER_ALLOW_LOCAL: "true", API_ORIGIN: "https://api.shop.test" }));
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await tillShop(url, staff, admin);
  o = orderTools(s);
});
afterAll(async () => {
  await admin.end();
  await app.close();
  await zoom.close();
});
beforeEach(() => Object.assign(zoom.state, { mode: "ok", cancelOk: true, onBook: undefined, slowMs: 0 }));

describe("Super Admin adds a courier without code", () => {
  it("shows what is wrong, tries requests with real keys, and never shows or stores them", async () => {
    const d = zoomDefinition(zoom.base, KEY), attempt = (action: string, more: object = {}) => staff.post("/platform/couriers/try", { definition: d, action, ...more });
    const bad = await staff.put(`/platform/couriers/${KEY}`, { version: 0, active: true, definition: { ...d, book: { ...d.book, path: "/x/{{order.nope}}" } } });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toContain("order.nope");

    const shown = (await attempt("book", { fields: keys(), area: { city: "1", zone: "11" } })).body;
    expect(shown).toMatchObject({ problems: [], response: null, request: { method: "POST", url: `${zoom.base}/api/parcels`, headers: { "X-Zoom-Token": "••••" } } });
    expect(JSON.parse(shown.request.body)).toMatchObject({ hub: 7, city: 1, collect: 1250, grams: 1500, to: { phone: "8801712345678" } });
    expect(zoom.state.seen).toHaveLength(0); // looking sends nothing

    const login = (await attempt("login", { send: true, fields: keys() })).body;
    expect(login).toMatchObject({ ok: true, read: { Token: "••••" } });
    expect(JSON.stringify(login)).not.toMatch(/tok-|zoom-password/);
    expect((await attempt("login", { send: true, fields: { ...keys(), pass: "wrong-pass" } })).body).toMatchObject({ ok: false, message: "Wrong login" });
    expect((await attempt("stores", { send: true, fields: keys() })).body.items).toEqual([{ id: "7", name: "Uttara hub" }, { id: "8", name: "Mirpur hub" }]);
    expect((await attempt("areas", { send: true, level: "zone", area: { city: "1" }, fields: keys() })).body.items).toHaveLength(2);
    const made = (await attempt("book", { send: true, fields: keys(), area: { city: "1", zone: "11" } })).body;
    expect(made.read).toMatchObject({ "Consignment number": expect.stringMatching(/^ZM/), "Delivery fee (Tk)": "65.5" });
    expect((await attempt("status", { send: true, fields: keys(), consignmentId: made.read["Consignment number"] })).body).toMatchObject({ ok: true, read: { Status: "Waiting", Meaning: "ignore" } });

    const heard = await staff.post("/platform/couriers/try-webhook", { definition: d, body: JSON.stringify({ parcel: "ZM1", state: "Done", money: 500 }) });
    expect(heard.body).toMatchObject({ ok: true, read: { Meaning: "delivered", "Collected (Tk)": "500" } });
    expect((await staff.post("/platform/couriers/try-webhook", { definition: d, body: '{"parcel":"ZM1","state":"Flying"}' })).body.ok).toBe(false);
    for (const t of ["couriers", "courier_versions", "audit_log"]) expect(JSON.stringify((await admin.query(`select * from ${t}`)).rows)).not.toContain("zoom-password");
  });

  it("saves it, keeps every version, refuses a stale save and a changed key", async () => {
    const d = zoomDefinition(zoom.base, KEY);
    await addCourier(staff, d);
    expect((await staff.put(`/platform/couriers/${KEY}`, { version: 0, active: true, definition: d })).status).toBe(409);
    const next = await staff.put(`/platform/couriers/${KEY}`, { version: 1, active: true, definition: { ...d, nameBn: "জুম" }, note: "Bangla name" });
    expect(next.body.find((c: any) => c.key === KEY)).toMatchObject({ version: 2, active: true, builtIn: false, shops: 0 });
    expect((await staff.put(`/platform/couriers/${KEY}`, { version: 1, active: true, definition: d })).status).toBe(409);
    expect((await staff.put(`/platform/couriers/${KEY}`, { version: 2, active: true, definition: { ...d, key: "other" } })).status).toBe(400);
    expect((await staff.get(`/platform/couriers/${KEY}/versions`)).body.map((v: any) => [v.version, v.note])).toEqual([[2, "Bangla name"], [1, "new"]]);
  });

  it("half-finished ones can be saved while they are off; only editors may change anything", async () => {
    const key = `half${newId().slice(-5)}`, d = { ...zoomDefinition(zoom.base, key), book: undefined };
    expect((await staff.put(`/platform/couriers/${key}`, { version: 0, active: false, definition: d })).status).toBe(200);
    expect((await staff.patch(`/platform/couriers/${key}`, { active: true })).status).toBe(400);
    expect((await s.ok(s.get("/couriers"))).some((c: any) => c.key === key)).toBe(false);
    const viewer = await staffClient(url, admin, "viewer");
    expect((await viewer.get("/platform/couriers")).status).toBe(200);
    expect((await viewer.patch(`/platform/couriers/${KEY}`, { active: false })).status).toBe(403);
    expect((await viewer.post("/platform/couriers/try", { definition: d, action: "login" })).status).toBe(403);
    expect((await s.owner.get("/platform/couriers")).status).toBeGreaterThanOrEqual(401);
  });

  it("the couriers DevEngine comes with are complete and go through the same door", async () => {
    const all = (await staff.get("/platform/couriers")).body;
    for (const b of BUILTIN_COURIERS) expect(all.find((c: any) => c.key === b.key), b.key).toMatchObject({ builtIn: true, active: true });
  });

  it("never calls addresses inside our own network", async () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.1.1", "169.254.169.254", "100.64.0.1", "::1", "::ffff:127.0.0.1", "fd00::1", "fe80::1", "0.0.0.0"]) expect(isInside(ip), ip).toBe(true);
    for (const ip of ["1.1.1.1", "103.4.145.1", "2606:4700::1111"]) expect(isInside(ip), ip).toBe(false);
    const d = zoomDefinition(zoom.base, KEY, { baseUrl: { live: "https://localtest.me/api" } });
    const r = (await staff.post("/platform/couriers/try", { definition: d, action: "login", send: true, sandbox: false, fields: keys() })).body;
    expect(r.ok).toBe(false);
    expect((await staff.post("/platform/couriers/try", { definition: { ...d, baseUrl: { live: "https://169.254.169.254/" } }, action: "login", send: true, sandbox: false, fields: keys() })).body.ok).toBe(false);
  });
});

describe("a shop connects it", () => {
  it("wrong keys are refused, good keys are stored encrypted and never come back", async () => {
    expect((await s.put(`/couriers/${KEY}`, { sandbox: true, fields: { ...keys(), pass: "nope-nope-nope" } })).body.error).toMatchObject({ message: "Wrong login", details: { reason: "courier_keys" } });
    expect((await s.ok(s.post(`/couriers/${KEY}/stores`, { sandbox: true, fields: { user: keys().user, pass: keys().pass } }))).items).toHaveLength(2);
    expect((await s.put(`/couriers/${KEY}`, { sandbox: true, fields: { user: keys().user } })).status).toBe(400);
    const list = await s.ok(connectZoom());
    const mine = list.find((c: any) => c.key === KEY);
    expect(mine).toMatchObject({ name: "Zoom Express", api: true, hasStores: true, canCancel: true, hasWebhook: true, account: { isDefault: true, status: "connected", values: { user: "shop@zoom.test", pass: "••••-123", hub: "7" } } });
    expect(JSON.stringify(list)).not.toMatch(/zoom-password|session\.key|\/parcels/); // neither keys nor how it is called
    const rows = (await admin.query("select * from tenant_secrets where tenant_id = $1", [s.tenantId])).rows;
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(/zoom-password|shop@zoom/);
    // Changing one thing doesn't need the password again.
    await s.ok(s.put(`/couriers/${KEY}`, { sandbox: true, fields: { user: keys().user, hub: "8" } }));
    await s.ok(connectZoom());
  });

  it("keys survive a new server key, and don't open in another shop", async () => {
    const db = app.get(TenantDb), old = parseEnv(), key2 = Buffer.alloc(32, 9).toString("base64");
    const next = new TenantVault({ ...old, APP_ENCRYPTION_KEY: key2, APP_ENCRYPTION_KEY_VERSION: 2, APP_ENCRYPTION_OLD_KEYS: [`1:${old.APP_ENCRYPTION_KEY}`] });
    const lost = new TenantVault({ ...old, APP_ENCRYPTION_KEY: key2, APP_ENCRYPTION_KEY_VERSION: 3, APP_ENCRYPTION_OLD_KEYS: [] });
    const other = await stockShop(url, staff, admin), now = new TenantVault(old);
    const read = (v: TenantVault, t: string) => db.runAs(t, (tx) => v.get<{ k: string }>(tx, t, "test"));
    await db.runAs(other.tenantId, (tx) => now.put(tx, other.tenantId, "test", { k: "secret-1" }));
    await expect(read(lost, other.tenantId)).rejects.toThrow(/key version 1/);
    expect(await read(next, other.tenantId)).toEqual({ k: "secret-1" });
    expect((await admin.query("select key_version from tenant_secrets where tenant_id = $1", [other.tenantId])).rows[0].key_version).toBe(2);
    expect(await read(next, other.tenantId)).toEqual({ k: "secret-1" });
    const third = await stockShop(url, staff, admin);
    await admin.query("update tenant_secrets set tenant_id = $2 where tenant_id = $1", [other.tenantId, third.tenantId]);
    await expect(read(next, third.tenantId)).rejects.toThrow();
    await admin.query("delete from tenant_secrets where tenant_id = $1", [third.tenantId]);
  });

  it("finds the courier's areas for an address, and remembers the shop's choice", async () => {
    const areas = (q: string) => s.ok(s.get(`/couriers/${KEY}/areas?${q}`));
    expect(await areas("level=city&district=Dhaka")).toMatchObject({ pick: "1" });
    expect(await areas("level=zone&city=1&district=Dhaka&upazila=Savar")).toMatchObject({ pick: "11", items: [{ id: "12", name: "Mirpur" }, { id: "11", name: "Savar" }] });
    expect(sameName([{ id: "1", name: "Cumilla (Comilla)" }, { id: "2", name: "Feni" }], "cumilla")).toBe("1");
    const order = await packed(1, { shipTo: o.shipTo({ upazila: "Dhamrai" }) });
    await s.ok(book(order.id, { area: { ...AREA, zone: { id: "12", name: "Mirpur" } } }));
    expect((await areas("level=zone&city=1&district=Dhaka&upazila=Dhamrai")).pick).toBe("12");
  });

  it("another shop can't use it without keys of its own, and a plan without the feature can't connect", async () => {
    const other = await stockShop(url, staff, admin, "plan_starter"), t = orderTools(other);
    expect((await other.put(`/couriers/${KEY}`, { sandbox: true, fields: keys() })).body.error.code).toBe("feature_locked");
    // By hand it can still ship with any courier.
    const p = await other.product({ trackStock: false }), order = await t.packed([{ productId: p.id, qty: 1, unitPrice: p.price }]);
    expect((await t.act(order.id, "shipments", { courier: KEY, weightKg: 1 })).body.error.code).toBe("feature_locked");
    expect((await other.ok(t.act(order.id, "shipments", { courier: KEY, weightKg: 1, trackingCode: "BY-HAND-1" }))).order.shipment).toMatchObject({ live: false, consignmentId: "BY-HAND-1" });
    const growth = await tillShop(url, staff, admin, "plan_growth"), g = orderTools(growth);
    const mine = await g.packed([growth.line(await growth.stocked(1))]);
    expect((await g.act(mine.id, "shipments", { courier: KEY, weightKg: 1, area: AREA })).body.error.details.reason).toBe("courier_not_connected");
  });
});

describe("booking", () => {
  it("books once, however often it is pressed", async () => {
    const order = await packed(2), before = zoom.state.parcels.size, key = newId();
    zoom.state.slowMs = 150;
    const all = await Promise.all([book(order.id, {}, undefined, key), book(order.id, {}, undefined, key), book(order.id), book(order.id)]);
    expect(zoom.state.parcels.size).toBe(before + 1);
    expect(all.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    const now = await o.get(order.id), [ref, p] = [...zoom.state.parcels].at(-1)!;
    expect(now).toMatchObject({ status: "shipped", shipment: { courier: KEY, consignmentId: ref, trackingCode: `T-${ref}`, trackingUrl: `https://zoom.example.com/t/T-${ref}`, live: true, canCancel: true, areaRef: "Dhaka, Savar" } });
    expect(p.body).toMatchObject({ hub: 7, ref: order.orderNo, collect: order.total / 100, grams: 1500, city: 1, zone: 11, to: { name: "Rahim Uddin", phone: `88${order.shipTo.phone}` } });
    expect(await book(order.id)).toMatchObject({ status: 200 }); // pressed again later: the same parcel
    expect(zoom.state.parcels.size).toBe(before + 1);
  });

  it("a refusal says why and nothing leaves the shop", async () => {
    const p = await s.stocked(3), order = await o.packed([s.line(p)]);
    zoom.state.mode = "refuse";
    const r = (await s.ok(book(order.id))).order;
    expect(r).toMatchObject({ status: "packed", shipment: null, booking: { state: "failed", courier: KEY, message: "Phone number is not valid" } });
    expect(await s.level(p.id)).toMatchObject({ onHand: 3, reserved: 1 });
    zoom.state.mode = "ok";
    expect((await s.ok(book(order.id))).order).toMatchObject({ status: "shipped", booking: null });
  });

  it.each(["hang_up", "error", "strange"] as const)("no clear answer (%s): the parcel may exist, so nobody books again by accident", async (mode) => {
    const order = await packed();
    zoom.state.mode = mode;
    expect((await s.ok(book(order.id))).order).toMatchObject({ status: "packed", booking: { state: "unsure" } });
    zoom.state.mode = "ok";
    const n = zoom.state.parcels.size;
    expect((await book(order.id)).body.error.details.reason).toBe("booking_unsure");
    expect(zoom.state.parcels.size).toBe(n);
    if (mode === "hang_up") {
      const real = [...zoom.state.parcels.keys()].at(-1)!;
      expect((await s.ok(book(order.id, { trackingCode: real }))).order).toMatchObject({ status: "shipped", shipment: { consignmentId: real, live: true } });
    } else expect((await s.ok(book(order.id, { again: true }))).order.status).toBe("shipped");
  });

  it("a token that ran out is renewed; wrong keys show on the couriers page", async () => {
    zoom.state.tokens.clear();
    expect((await booked()).status).toBe("shipped");
    zoom.state.tokens.clear();
    zoom.state.keys.pass = "changed-at-courier";
    const order = await packed();
    expect((await s.ok(book(order.id))).order.booking).toMatchObject({ state: "failed", message: "Wrong login" });
    expect((await s.ok(s.get("/couriers"))).find((c: any) => c.key === KEY).account).toMatchObject({ status: "error", problem: "Wrong login" });
    zoom.state.keys.pass = "zoom-password-123";
    expect((await s.ok(book(order.id))).order.status).toBe("shipped");
    expect((await s.ok(s.get("/couriers"))).find((c: any) => c.key === KEY).account.status).toBe("connected");
  });

  it("cancelling asks the courier first; a new booking gets a new invoice number", async () => {
    const order = await booked(), ref = order.shipment.consignmentId;
    zoom.state.cancelOk = false;
    expect((await o.status(order.id, "cancelled")).body.error).toMatchObject({ message: "The courier didn't cancel it: Already on the van" });
    expect((await o.get(order.id)).status).toBe("shipped");
    zoom.state.cancelOk = true;
    expect((await s.ok(o.status(order.id, "cancelled"))).order).toMatchObject({ status: "packed", shipment: null });
    expect(zoom.state.parcels.get(ref)!.status).toBe("Dropped");
    await s.ok(book(order.id));
    expect([...zoom.state.parcels.values()].at(-1)!.body.ref).toBe(`${order.orderNo}-2`);
  });

  it("who may ship, and a courier that is switched off", async () => {
    const order = await packed(), cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]), rider = await memberClient(url, admin, s.tenantId, "role_delivery", [s.branch1]);
    expect((await book(order.id, {}, cashier)).status).toBe(403);
    await staff.patch(`/platform/couriers/${KEY}`, { active: false });
    expect((await book(order.id, {}, rider)).body.error.details.reason).toBe("courier_off");
    await staff.patch(`/platform/couriers/${KEY}`, { active: true });
    expect((await book(order.id, {}, rider)).status).toBe(200);
  });
});

describe("the courier reports", () => {
  const say = (ref: string, state: string, more: object = {}) => ({ event: newId(), parcel: ref, state, ...more });

  it("moves the parcel, once per event, never backwards, and writes the invoice", async () => {
    const order = await booked(), ref = order.shipment.consignmentId, moving = say(ref, "Moving");
    expect(await hook(s, moving)).toEqual({ status: 202, body: { got: true } });
    for (let i = 0; i < 4; i++) await hook(s, moving);
    expect((await o.get(order.id)).shipment).toMatchObject({ status: "in_transit", events: [{ status: "booked" }, { status: "in_transit" }] });
    await hook(s, say(ref, "Collected")); // an old one that comes late
    expect((await o.get(order.id)).shipment.status).toBe("in_transit");
    const done = say(ref, "Done", { money: order.total / 100 });
    await Promise.all([hook(s, done), hook(s, done), hook(s, say(ref, "Done"))]);
    const end = await o.get(order.id);
    expect(end).toMatchObject({ status: "delivered", invoiceNo: expect.any(String), shipment: { status: "delivered", collected: order.total } });
    expect((await admin.query("select count(*)::int as n from sales where order_id = $1", [order.id])).rows[0].n).toBe(1);
    await hook(s, say(ref, "Back"));
    expect((await o.get(order.id)).status).toBe("delivered");
    expect(JSON.stringify((await admin.query("select * from audit_log where target = $1", [`order:${order.id}`])).rows)).not.toContain(order.shipTo.phone);
  });

  it("a wrong signature, a wrong address and somebody else's parcel do nothing", async () => {
    const order = await booked(), ref = order.shipment.consignmentId;
    expect((await hook(s, say(ref, "Done"), { secret: "guess" })).status).toBe(401);
    expect((await client(url).post(`/hooks/${KEY}/${"a".repeat(43)}`, say(ref, "Done"))).status).toBe(404);
    const other = await tillShop(url, staff, admin);
    await other.ok(connectZoom(other));
    expect((await hook(other, say(ref, "Done"))).status).toBe(202);
    expect((await o.get(order.id)).status).toBe("shipped");
    expect((await hook(s, {}, { raw: "{not json" })).status).toBe(400);
    expect((await hook(s, { hello: "test call" })).status).toBe(202);
  });

  it("a report that overtakes the booking's answer isn't lost", async () => {
    const order = await packed(), jobs = app.get(ShopJobs);
    zoom.state.onBook = async (id) => void (await hook(s, say(id, "Collected")));
    expect((await s.ok(book(order.id))).order.shipment.status).toBe("booked");
    expect(await jobs.sweepHooks(new Date(Date.now() + 60_000))).toBeGreaterThanOrEqual(1);
    expect((await o.get(order.id)).shipment.status).toBe("picked_up");
  });

  it("words nobody knows are collected for Super Admin, and work once they have a meaning", async () => {
    const order = await booked(), ref = order.shipment.consignmentId;
    await hook(s, say(ref, "At sky hub"));
    await hook(s, say(ref, "At sky hub"));
    const mine = async () => (await staff.get("/platform/couriers")).body.find((c: any) => c.key === KEY);
    const c = await mine();
    expect(c.unknownWords).toMatchObject([{ word: "At sky hub", times: 2 }]);
    await staff.put(`/platform/couriers/${KEY}`, { version: c.version, active: true, definition: { ...c.definition, statuses: { ...c.definition.statuses, "At sky hub": "in_transit" } } });
    expect((await mine()).unknownWords).toEqual([]);
    await hook(s, say(ref, "At sky hub"));
    expect((await o.get(order.id)).shipment.status).toBe("in_transit");
    await hook(s, say(ref, "Half", { why: "Took one of two" }));
    expect((await o.get(order.id)).tags).toContain("check_delivery");
  });

  it("couriers that stay silent are asked", async () => {
    const order = await booked(), ref = order.shipment.consignmentId;
    zoom.state.parcels.get(ref)!.status = "With rider";
    await admin.query("update courier_accounts set last_hook_at = null where tenant_id = $1", [s.tenantId]);
    expect(await app.get(ShopJobs).pollCouriers()).toBeGreaterThanOrEqual(1);
    expect((await o.get(order.id)).shipment.status).toBe("out_for_delivery");
    zoom.state.parcels.get(ref)!.status = "Going back";
    expect((await s.ok(o.act(order.id, "shipment/refresh"))).order.shipment.status).toBe("returning");
  });
});

describe("the courier pays", () => {
  it("matches a statement: one short, one unknown; fees become one expense; nothing is paid twice", async () => {
    const all = [await booked(), await booked(), await booked()];
    for (const x of all.slice(0, 2)) await hook(s, { event: newId(), parcel: x.shipment.consignmentId, state: "Done" });
    const taka = all[0].total / 100;
    const text = `Zoom Ref,Cash,Delivery Fee,COD Fee\n${all[0].shipment.consignmentId},${taka},65,2\n${all[1].shipment.consignmentId},${taka - 50},65,2\nNOPE1,100,0,0`;
    const preview = await s.ok(s.post("/delivery/payouts/preview", { courier: KEY, text }));
    expect(preview.lines.map((l: any) => l.status)).toEqual(["matched", "mismatch", "unknown"]);
    expect(preview).toMatchObject({ fees: 13_400, due: (taka * 2 - 50 + 100) * 100 - 13_400 });
    const body = { courier: KEY, text, ref: "PAY-1", amount: preview.due, branchId: s.branch1, method: "bank" };
    const both = await Promise.all([s.post("/delivery/payouts", body), s.post("/delivery/payouts", body)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const pay = both.find((r) => r.status === 201)!.body;
    expect(pay).toMatchObject({ difference: 0, expenseId: expect.any(String) });
    expect((await admin.query("select amount::int from expenses where id = $1", [pay.expenseId])).rows[0].amount).toBe(13_400);
    const again = await s.ok(s.post("/delivery/payouts/preview", { courier: KEY, text }));
    expect(again.lines[0].status).not.toBe("matched");
    const cod = await s.ok(s.get(`/delivery/cod?courier=${KEY}`));
    expect(cod.items.find((r: any) => r.orderId === all[0].id)).toMatchObject({ state: "paid", paid: all[0].total });
    expect(cod.items.find((r: any) => r.orderId === all[2].id)).toMatchObject({ state: "in_transit" });

    const dispute = await s.ok(s.post("/delivery/disputes", { orderId: all[1].id, kind: "cod", claimed: all[1].total, charged: all[1].total - 5_000, note: "50 taka short" }));
    expect(dispute).toMatchObject({ status: "open", courier: KEY });
    expect((await s.post("/delivery/disputes", { orderId: all[1].id, kind: "cod", claimed: 1, charged: 2, note: "once more" })).status).toBe(409);
    const closed = await s.owner.patch(s.path(`/delivery/disputes/${dispute.id}`), { status: "resolved" });
    expect(closed.body).toMatchObject({ status: "resolved", credit: 5_000 });
    expect((await s.ok(s.get("/delivery/performance"))).find((r: any) => r.courier === KEY).shipped).toBeGreaterThan(5);
  });

  it("zones: one for everywhere else, no place in two", async () => {
    const { zones } = await s.ok(s.get("/delivery"));
    expect(zones).toHaveLength(3);
    const z = { name: "Khulna", districts: ["Khulna"], baseCharge: 9_000, baseKg: 1, perExtraKg: 1_000, codFeePct: 1 };
    expect((await s.post("/delivery/zones", z)).status).toBe(201);
    expect((await s.post("/delivery/zones", { ...z, name: "Again" })).status).toBe(409);
    expect((await s.post("/delivery/zones", { ...z, name: "Rest", districts: [] })).status).toBe(409);
    const p = await s.stocked(1);
    expect((await s.ok(o.take([s.line(p)], { shipTo: o.shipTo({ district: "Khulna", upazila: "" }) }))).order.deliveryCharge).toBe(9_000);
    expect((await s.owner.send("DELETE", s.path(`/delivery/zones/${zones[2].id}`))).status).toBe(400);
  });

  it("disconnecting deletes the keys", async () => {
    await s.ok(s.owner.send("DELETE", s.path(`/couriers/${KEY}`)));
    expect((await admin.query("select 1 from tenant_secrets where tenant_id = $1", [s.tenantId])).rowCount).toBe(0);
    expect((await book((await packed()).id)).body.error.details.reason).toBe("courier_not_connected");
    expect((await s.verify()).ok).toBe(true);
    expect((await app.get(ShopJobs).verifyLedgers()).wrong).not.toContain(s.tenantId);
  });
});
