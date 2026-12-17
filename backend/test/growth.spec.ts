// The website's growth tools: order messages, unfinished orders, ad tracking, the shop's own wallet number, WhatsApp,
// sales pages, reviews, product feeds and couriers' history of a phone number.
import { createHash, createHmac } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { emptySalesPage } from "@devengine/contracts/sales-pages";
import { MOMENT_TEXT, ORDER_MOMENTS } from "@devengine/core/growth";
import { newId } from "../src/common/ids.js";
import { GrowthRunner } from "../src/modules/growth/growth-services.module.js";
import { addCourier, orderTools } from "./setup/courier.js";
import { clearLimits, client, connect, startApp } from "./setup/helpers.js";
import { fakeNetworks } from "./setup/networks.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { stockShop, type Shop } from "./setup/stock.js";
import { tillShop, type Till } from "./setup/till.js";

let app: INestApplication, url: string, admin: pg.Client, staff: Client, s: Till, other: Till, poor: Shop, web: Client;
let net: Awaited<ReturnType<typeof fakeNetworks>>;
let o: ReturnType<typeof orderTools>;
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const at = (p: string, slug = s.slug) => `/store/${slug}${p}`;
const phone = () => `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const someone = (more: object = {}) => ({ "x-forwarded-for": `103.${[0, 0, 0].map(() => 1 + Math.floor(Math.random() * 250)).join(".")}`, "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/140", ...more });
type P = { id: string; price: number; online: { slug: string } };
const online = async (qty = 50, more: object = {}): Promise<P> => s.stocked(qty, { nameEn: `Lamp ${newId().slice(-6)}`, online: { published: true, slug: `lamp-${newId().slice(-8)}` }, ...more } as never);
const line = (p: P, qty = 1) => ({ productId: p.id, qty, price: p.price });
const buy = async (p: P, more: Record<string, any> = {}) => {
  const { shipTo, ...rest } = more, pay = more.pay ?? "cod";
  const q = await s.ok(web.post(at("/quote"), { items: [line(p)], pay, district: "Dhaka", upazila: "Savar" }));
  return web.send("POST", at("/checkout"), { id: newId(), items: [line(p)], shipTo: { name: "Karim Mia", phone: phone(), district: "Dhaka", upazila: "Savar", line: "House 5", ...shipTo }, pay, total: q.total, ...rest }, someone());
};
const growth = async (t: Shop = s) => t.ok(t.get("/growth"));
const save = async (part: string, value: object, t: Shop = s, c?: Client) => (c ?? t.owner).put(t.path(`/growth/${part}`), { seen: (await growth(t)).version, value });
const moments = (on: string[], lang = "en") => ({ lang, moments: Object.fromEntries(ORDER_MOMENTS.map((m) => [m, { on: on.includes(m), ...MOMENT_TEXT[m] }])) });
const run = (t = s, now?: Date) => app.get(GrowthRunner).run(t.tenantId, now);
const round = (t = s, now?: Date) => app.get(GrowthRunner).round(t.tenantId, now);
const rows = async (sql: string, ...v: unknown[]) => (await admin.query(sql, v)).rows;
const texts = (to: string, kind = "order") => rows("select body, status, channel, via, segments, fallback from messages where tenant_id = $1 and messages.to = $2 and kind = $3 order by id", s.tenantId, `+88${to}`, kind);
const orderOf = async (orderNo: string) => (await s.ok(s.get(`/orders?q=${orderNo}`))).items[0];
const inMinutes = (n: number) => new Date(Date.now() + n * 60_000);

beforeAll(async () => {
  net = await fakeNetworks();
  ({ app, url } = await startApp({ COURIER_ALLOW_LOCAL: "true", META_GRAPH_URL: net.base, TIKTOK_API_URL: net.base, STORE_DOMAIN: "stores.test", STORE_URL: "http://{slug}.stores.test" }));
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await tillShop(url, staff, admin);
  other = await tillShop(url, staff, admin);
  poor = await stockShop(url, staff, admin, "plan_starter");
  web = client(url);
  o = orderTools(s);
  for (const t of [s, other]) await t.ok(t.post("/storefront/publish", {}));
  const store = (await s.ok(s.get("/storefront"))).settings;
  await s.ok(s.put("/storefront/settings", { ...store, checkout: { ...store.checkout, otpRequired: "never" } }));
  // no quiet hours, so a message goes whatever time these tests run
  const all = await s.ok(s.get("/settings")), k = all.khata, p = all.payments;
  await s.ok(s.put("/settings/khata", { ...k.value, khata: { ...k.value.khata, dndStart: 0, dndEnd: 0 } }, { "if-match": `"${k.version}"` }));
  p.value.pay.wallets.bkash.number = "01711000000";
  await s.ok(s.put("/settings/payments", p.value, { "if-match": `"${p.version}"` }));
});
afterAll(async () => {
  await admin.end();
  await app.close();
  await net.close();
});
beforeEach(clearLimits);

describe("settings", () => {
  it("everything that sends is off; a part is saved by who may, with the version that was opened", async () => {
    const g = await growth();
    expect(g).toMatchObject({ version: 0, tokens: { facebook: false, tiktok: false }, whatsapp: null, wallets: [{ method: "bkash", number: "01711000000" }], feeds: { google: `http://${s.slug}.stores.test/feed/google.xml` } });
    expect(Object.values(g.settings.orders.moments).some((m: any) => m.on)).toBe(false);
    expect(g.settings.unfinished.sms.on).toBe(false);
    expect((await save("orders", moments(["confirmed"]))).status).toBe(200);
    expect((await s.put("/growth/orders", { seen: 0, value: moments([]) })).body.error.code).toBe("version_conflict");
    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect((await save("orders", moments([]), s, cashier)).body.error.code).toBe("forbidden");
    expect((await save("orders", moments(["confirmed"]), poor)).body.error.code).toBe("feature_locked");
    expect((await save("nonsense", {})).status).toBe(404);
    expect((await other.ok(other.get("/growth"))).version).toBe(0);
    await s.ok(save("orders", moments([])));
  });
});

describe("messages about an order", () => {
  it("one per moment, only what is on, never for orders from before", async () => {
    const p = await online(), old = phone(), before = (await s.ok(o.take([{ productId: p.id, qty: 1, unitPrice: p.price }], { shipTo: o.shipTo({ phone: old }) }))).order;
    await s.ok(save("orders", moments(["received", "confirmed", "shipped", "cancelled"])));
    await s.ok(o.act(before.id, "confirm"));
    await run();
    expect(await texts(old)).toEqual([]);

    const n = phone(), done = await s.ok(buy(p, { shipTo: { phone: n } }));
    await expect.poll(async () => (await texts(n)).length).toBe(1); // sent by the job, right after the order
    const [first] = await texts(n);
    expect(first).toMatchObject({ status: "sent", channel: "sms", via: null });
    expect(first.body).toContain(done.orderNo);
    expect(first.body).toMatch(/Tk 2\d\d/);
    const order = await orderOf(done.orderNo);
    await s.ok(o.act(order.id, "confirm"));
    await s.ok(o.act(order.id, "hold", { note: "wait" }));
    await s.ok(o.act(order.id, "release")); // confirmed a second time: no second SMS
    await Promise.all([run(), run(), run()]);
    expect((await texts(n)).map((m) => m.body)).toEqual([first.body, MOMENT_TEXT.confirmed.en.replace("{shop}", "Test Shop").replace("{order}", done.orderNo)]);
    await s.ok(o.act(order.id, "pack"));
    await s.ok(o.act(order.id, "shipments", { courier: "manual", weightKg: 1, trackingCode: `M-${newId().slice(-8)}` }));
    await run();
    const shipped = (await texts(n)).at(-1)!;
    expect(shipped.body).toContain(`http://${s.slug}.stores.test/order/${done.token}`);
    await s.ok(o.status(order.id, "delivered")); // off
    await run();
    expect(await texts(n)).toHaveLength(3);
  });
  it("two steps at once: the customer hears the last one", async () => {
    const p = await online(), n = phone();
    await s.ok(o.take([{ productId: p.id, qty: 1, unitPrice: p.price }], { confirm: true, shipTo: o.shipTo({ phone: n }) }));
    await run();
    await expect.poll(async () => (await texts(n)).map((m) => /confirmed/.test(m.body))).toEqual([true]);
  });
});

describe("unfinished orders", () => {
  const typed = (p: P, more: object = {}) => ({ visitor: newId(), phone: phone(), name: "Salma", district: "Dhaka", upazila: "Savar", line: "House 1", items: [{ productId: p.id, qty: 2 }], ...more });
  const keep = (b: object, slug = s.slug, h = someone()) => web.send("POST", at("/checkout/draft", slug), b, h);

  it("is kept once per cart, priced by the shop, and gone when the order comes", async () => {
    const p = await online(), d = typed(p);
    expect((await keep({ ...d, phone: "0171" })).status).toBe(400);
    expect((await keep({ ...d, name: "" })).status).toBe(204);
    expect((await keep(d)).status).toBe(204);
    const page = await s.ok(s.get("/unfinished"));
    expect(page.items[0]).toMatchObject({ name: "Salma", phone: d.phone, value: p.price * 2, status: "new", items: [{ qty: 2, price: p.price }] });
    expect(page.items.filter((x: any) => x.phone === d.phone)).toHaveLength(1);
    expect((await other.ok(other.get("/unfinished"))).items).toEqual([]);
    expect((await other.get(`/unfinished/${page.items[0].id}`)).status).toBe(404);
    expect((await poor.get("/unfinished")).body.error.code).toBe("feature_locked");
    await s.ok(buy(p, { shipTo: { phone: d.phone }, visitor: d.visitor }));
    expect((await s.ok(s.get("/unfinished"))).items.filter((x: any) => x.phone === d.phone)).toEqual([]);
  });
  it("called back and won: the order is linked and the value counts", async () => {
    const p = await online(), d = typed(p);
    await keep(d);
    const row = (await s.ok(s.get(`/unfinished?q=${d.phone}`))).items[0];
    expect((await s.ok(s.put(`/unfinished/${row.id}`, { status: "called", note: "Calls back at 5" })))).toMatchObject({ status: "called", note: "Calls back at 5" });
    const done = await s.ok(buy(p, { shipTo: { phone: d.phone } }));
    const now = await s.ok(s.get("/unfinished?status=won"));
    expect(now.items.find((x: any) => x.id === row.id)).toMatchObject({ orderNo: done.orderNo });
    expect(now.summary.won).toBeGreaterThanOrEqual(p.price * 2);
    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect((await cashier.put(s.path(`/unfinished/${row.id}`), { status: "lost" })).body.error.code).toBe("forbidden");
  });
  it("one address can't fill the list with made-up numbers", async () => {
    const p = await online(), from = someone(), answers = [];
    for (let i = 0; i < 14; i++) answers.push((await keep(typed(p), s.slug, from)).status);
    expect(answers.slice(0, 12).every((x) => x === 204)).toBe(true);
    expect(answers.at(-1)).toBe(429);
  });
  it("one automatic SMS, only when it is on, and old ones are deleted", async () => {
    const p = await online(), before = typed(p), d = typed(p);
    await keep(before);
    const set = { on: true, keepDays: 30, sms: { on: true, afterMinutes: 30, text: "{shop}: finish your order {link}" } };
    await s.ok(save("unfinished", set));
    await keep(d);
    await round(s, inMinutes(10));
    expect(await texts(d.phone, "unfinished")).toEqual([]);
    await Promise.all([round(s, inMinutes(40)), round(s, inMinutes(41))]);
    await round(s, inMinutes(60));
    expect((await texts(d.phone, "unfinished")).map((m) => m.body)).toEqual([`Test Shop: finish your order http://${s.slug}.stores.test/checkout`]);
    expect(await texts(before.phone, "unfinished")).toEqual([]);
    await app.get(GrowthRunner).sweep(s.tenantId, inMinutes(31 * 24 * 60));
    expect((await rows("select count(*)::int as n from store_checkout_drafts where tenant_id = $1", s.tenantId))[0].n).toBe(0);
    await s.ok(save("unfinished", { ...set, on: false }));
    await keep(d);
    expect((await s.ok(s.get("/unfinished"))).items).toEqual([]);
  });
});

describe("what ad networks are told from the server", () => {
  const FB = "EAA-facebook-token-123456789", TT = "tiktok-token-123456789";
  const on = { tiktokPixelId: "C4ABCDEF", purchase: "placed", facebook: { on: true, testCode: "TEST1" }, tiktok: { on: true, testCode: "" }, facebookToken: FB, tiktokToken: TT };
  const told = (path: string, eventId: string) => net.state.seen.filter((c) => c.path.includes(path)).flatMap((c) => c.body.data.map((d: any) => ({ ...d, call: c }))).filter((d: any) => d.event_id === eventId);

  it("needs the keys, which never come back", async () => {
    expect((await save("tracking", { ...on, facebookToken: undefined, tiktokToken: undefined })).body.error.code).toBe("validation_failed");
    const v = await s.ok(s.get("/storefront"));
    await s.ok(s.put("/storefront/settings", { ...v.settings, pixelId: "1234567890" }));
    const g = await s.ok(save("tracking", on));
    expect(g.tokens).toEqual({ facebook: true, tiktok: true });
    expect(JSON.stringify(g)).not.toContain(FB);
    expect(JSON.stringify(await s.ok(web.get(at("/info"))))).not.toMatch(/EAA-|tiktok-token|TEST1/);
    expect((await save("tracking", on, poor)).body.error.code).toBe("feature_locked");
  });
  it("a purchase: the browser's event id, hashed phone and name, sent once to both", async () => {
    const p = await online(), n = phone(), done = await s.ok(buy(p, { shipTo: { phone: n }, ad: { fbp: "fb.1.1.2", fbc: "fb.1.1.abc", ttp: "ttp1", ttclid: "clk", url: "http://x.test/checkout" } }));
    await expect.poll(() => told("/events", done.orderNo).length).toBe(1);
    const [e] = told("/v27.0/1234567890/events", done.orderNo);
    expect(e).toMatchObject({ event_name: "Purchase", action_source: "website", user_data: { ph: [sha(`88${n}`)], fn: [sha("karim")], ln: [sha("mia")], fbp: "fb.1.1.2", fbc: "fb.1.1.abc" }, custom_data: { currency: "BDT", content_ids: [p.id] } });
    expect(e.user_data.client_user_agent).toContain("Android");
    expect(e.call.body).toMatchObject({ access_token: FB, test_event_code: "TEST1" });
    expect(JSON.stringify(e)).not.toContain(n);
    await expect.poll(() => told("/event/track/", done.orderNo).length).toBe(1);
    const [t] = told("/event/track/", done.orderNo);
    expect(t).toMatchObject({ event: "Purchase", user: { phone: sha(`+88${n}`), ttp: "ttp1", ttclid: "clk" }, properties: { currency: "BDT", contents: [{ content_id: p.id, quantity: 1 }] } });
    expect(t.call.headers["access-token"]).toBe(TT);
    expect(t.call.body).toMatchObject({ event_source: "web", event_source_id: "C4ABCDEF" });
    await Promise.all([run(), run()]);
    expect(told("/events", done.orderNo)).toHaveLength(1);
    const log = await s.ok(s.get("/growth/tracking-events"));
    expect(log.items.filter((x: any) => x.orderNo === done.orderNo).map((x: any) => x.status)).toEqual(["sent", "sent"]);
    expect((await rows("select payload from store_tracking_events where status = 'sent' and tenant_id = $1 and payload is not null", s.tenantId))).toEqual([]);
    expect((await other.ok(other.get("/growth/tracking-events"))).items).toEqual([]);
  });
  it("only when confirmed, if the shop wants that; a cancelled order is never told", async () => {
    await s.ok(save("tracking", { ...on, purchase: "confirmed", facebookToken: undefined, tiktokToken: undefined }));
    const p = await online(), a = await s.ok(buy(p)), b = await s.ok(buy(p));
    await run();
    expect([...told("/events", a.orderNo), ...told("/events", b.orderNo)]).toEqual([]);
    await s.ok(o.act((await orderOf(a.orderNo)).id, "confirm"));
    await s.ok(o.act((await orderOf(b.orderNo)).id, "cancel", { reason: "Wrong number" }));
    await expect.poll(() => told("/events", a.orderNo).length).toBe(1);
    await run();
    expect(told("/events", b.orderNo)).toEqual([]);
    await s.ok(save("tracking", { ...on, facebookToken: undefined, tiktokToken: undefined }));
  });
  it("looking and adding: from people, not robots; a purchase can't be claimed", async () => {
    const p = await online(), say = (b: object, h = someone()) => web.send("POST", at("/events"), b, h), id = `view-${newId()}`;
    expect((await say({ name: "ViewContent", eventId: id, productId: p.id })).status).toBe(204);
    expect((await say({ name: "ViewContent", eventId: `bot-${id}`, productId: p.id }, someone({ "user-agent": "Googlebot/2.1" }))).status).toBe(204);
    expect((await say({ name: "Purchase", eventId: newId(), value: 5 })).status).toBe(400);
    await expect.poll(() => told("/events", id).length).toBe(1);
    expect(told("/events", id)[0].custom_data).toMatchObject({ value: p.price / 100, content_ids: [p.id] });
    expect(told("/events", `bot-${id}`)).toEqual([]);
  });
  it("one refused event doesn't hold the others; a network that is down is asked again later", async () => {
    const p = await online(), good = `cart-${newId()}`, bad = `cart-${newId()}`;
    net.state.metaError = { status: 503, code: 2, message: "Service temporarily unavailable" };
    net.state.badEvent = bad;
    for (const eventId of [good, bad]) await web.send("POST", at("/events"), { name: "AddToCart", eventId, productId: p.id }, someone());
    const of = async (id: string) => (await rows("select status, attempts, error from store_tracking_events where event_id = $1 and provider = 'facebook'", id))[0];
    await expect.poll(async () => (await of(bad)).error).toMatch(/unavailable/);
    expect((await of(good)).status).toBe("waiting");
    net.state.metaError = null;
    await run(s, inMinutes(10));
    expect(await of(good)).toMatchObject({ status: "sent", error: null });
    expect(await of(bad)).toMatchObject({ status: "failed", error: "Invalid parameter" });
    net.state.badEvent = "";
  });
});

describe("money sent to the shop's own number", () => {
  const trx = () => `BK${newId().slice(-8)}`.toUpperCase().replace(/-/g, "0") + "7";
  const paid = (p: P, trxId: string, more: object = {}) => buy(p, { pay: "wallet", wallet: { method: "bkash", trxId, sender: "4321" }, ...more });

  it("is off until the shop switches it on", async () => {
    const p = await online();
    expect((await paid(p, trx())).body.error.code).toBe("validation_failed");
    expect((await save("wallet", { full: true, delivery: true }, other)).body.error.details).toMatchObject({ reason: "no_wallet" });
    await s.ok(save("wallet", { full: true, delivery: true }));
    expect((await s.ok(web.get(at("/info")))).growth).toMatchObject({ walletFull: true, wallets: [{ method: "bkash", number: "01711000000" }] });
  });
  it("waits, is confirmed once, and the number can't be used again", async () => {
    const p = await online(), t = trx(), done = await s.ok(paid(p, ` ${t.toLowerCase()} `));
    expect(done).toMatchObject({ status: "on_hold", payNow: 0 });
    const order = await orderOf(done.orderNo);
    expect(order).toMatchObject({ status: "on_hold", payment: { advance: 0 } });
    expect(order.tags).toContain("check_payment");
    expect((await s.ok(web.get(at(`/orders/${done.token}`)))).wallet).toMatchObject({ state: "waiting", trxId: t });
    expect((await paid(p, t)).body.error.code).toBe("already_exists");
    expect((await o.act(order.id, "release")).status).toBe(400);
    const [pay] = await s.ok(s.get(`/wallet-payments?orderId=${order.id}`));
    expect(pay).toMatchObject({ status: "waiting", trxId: t, sender: "4321", amount: order.total });
    expect(await other.ok(other.get("/wallet-payments"))).toEqual([]);
    expect((await other.post(`/wallet-payments/${pay.id}/confirm`)).status).toBe(404);
    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect((await s.post(`/wallet-payments/${pay.id}/confirm`, {}, newId(), cashier)).body.error.code).toBe("forbidden");
    const key = newId(), twice = await Promise.all([s.post(`/wallet-payments/${pay.id}/confirm`, {}, key), s.post(`/wallet-payments/${pay.id}/confirm`, {}, newId())]);
    expect(twice.map((r) => r.status).filter((x) => x === 200).length).toBeGreaterThanOrEqual(1);
    const now = await orderOf(done.orderNo);
    expect(now).toMatchObject({ status: "new", payment: { advance: order.total, codAmount: 0, trxId: t } });
    expect(now.tags).not.toContain("check_payment");
    expect((await s.post(`/wallet-payments/${pay.id}/refuse`, {})).body.error.code).toBe("version_conflict");
  });
  it("one TrxID for two orders at the same moment: one gets in", async () => {
    const p = await online(), t = trx(), both = await Promise.all([paid(p, t), paid(p, t), paid(p, t)]);
    expect(both.filter((r) => r.status === 201)).toHaveLength(1);
    expect(both.filter((r) => r.body.error?.code === "already_exists")).toHaveLength(2);
  });
  it("refused: cash on delivery on hold, and the number is free for the right order", async () => {
    const p = await online(), t = trx(), done = await s.ok(paid(p, t, { pay: "wallet_advance" })), order = await orderOf(done.orderNo);
    const [pay] = await s.ok(s.get(`/wallet-payments?orderId=${order.id}`));
    expect(pay.amount).toBe(order.deliveryCharge);
    await s.ok(s.post(`/wallet-payments/${pay.id}/refuse`, { reason: "Not in our bKash" }));
    const now = await orderOf(done.orderNo);
    expect(now).toMatchObject({ status: "on_hold", payment: { advance: 0, codAmount: order.total } });
    expect(now.tags).toContain("needs_advance");
    expect((await s.ok(web.get(at(`/orders/${done.token}`)))).wallet.state).toBe("refused");
    expect((await paid(p, t)).status).toBe(201);
    await s.ok(o.act(order.id, "release"));
  });
  it("cancelled before anybody looked: money that did come has to go back", async () => {
    const p = await online(), done = await s.ok(paid(p, trx())), order = await orderOf(done.orderNo);
    await s.ok(o.act(order.id, "cancel", { reason: "Changed their mind" }));
    const [pay] = await s.ok(s.get(`/wallet-payments?orderId=${order.id}`));
    await s.ok(s.post(`/wallet-payments/${pay.id}/confirm`));
    expect(await orderOf(done.orderNo)).toMatchObject({ status: "cancelled", tags: expect.arrayContaining(["refund_due"]) });
  });
});

describe("the shop's own WhatsApp number", () => {
  const keys = { phoneNumberId: "123456789", businessId: "987654321", accessToken: "EAA-whatsapp-token-123456", appSecret: "a".repeat(32) };
  const templates = { order: { name: "order_update", lang: "en", params: ["customer", "order", "message"] } };
  const hook = (raw: string, secret = keys.appSecret, to = hookUrl) => fetch(to, { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}` }, body: raw });
  const report = (id: string, status: string, number = keys.phoneNumberId) => JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: number }, statuses: [{ id, status, timestamp: "1", ...(status === "failed" ? { errors: [{ code: 131026, title: "Message undeliverable" }] } : {}) }] } }] }] });
  let hookUrl = "", word = "";

  it("is connected only when Meta knows the keys; they never come back", async () => {
    net.state.metaError = { status: 401, code: 190, message: "Invalid OAuth access token" };
    expect((await s.put("/growth/whatsapp", keys)).body.error).toMatchObject({ code: "validation_failed", message: "Invalid OAuth access token" });
    net.state.metaError = null;
    expect((await poor.put("/growth/whatsapp", keys)).body.error.code).toBe("feature_locked");
    const g = await s.ok(s.put("/growth/whatsapp", keys));
    expect(g.whatsapp).toMatchObject({ number: "+880 1711-000000", problem: null });
    word = g.whatsapp.verifyToken;
    hookUrl = g.whatsapp.webhookUrl.replace(/^.*\/api\/v1/, url);
    const again = await s.ok(s.get("/growth"));
    expect(again.whatsapp.verifyToken).toBeUndefined();
    for (const v of [keys.accessToken, keys.appSecret]) expect(JSON.stringify([g, again])).not.toContain(v);
    expect((await save("channels", { channels: { receipt: "sms", reminder: "sms", order: "whatsapp" }, smsFallback: true })).body.error.code).toBe("validation_failed");
    expect((await s.put("/growth/whatsapp/templates", { templates: { order: { ...templates.order, params: ["password"] } } })).status).toBe(400);
    await s.ok(s.put("/growth/whatsapp/templates", { templates }));
    await s.ok(save("channels", { channels: { receipt: "sms", reminder: "sms", order: "whatsapp" }, smsFallback: true }));
  });
  it("Meta's question is answered only with the right word", async () => {
    const ask = (w: string) => fetch(`${hookUrl}?hub.mode=subscribe&hub.challenge=4242&hub.verify_token=${encodeURIComponent(w)}`);
    const yes = await ask(word);
    expect([yes.status, await yes.text()]).toEqual([200, "4242"]);
    expect((await ask("wrong")).status).toBe(403);
    expect((await fetch(`${url}/hooks/whatsapp/${"x".repeat(32)}?hub.mode=subscribe`)).status).toBe(404);
  });
  it("order messages go as the template, cost no SMS, and reports move them forward", async () => {
    const p = await online(), n = phone(), done = await s.ok(buy(p, { shipTo: { phone: n } }));
    await expect.poll(async () => (await texts(n)).length).toBe(1);
    const row = async () => (await rows("select id, status, via, segments, provider_id, credits from messages where tenant_id = $1 and messages.to = $2 order by id", s.tenantId, `+88${n}`));
    await expect.poll(async () => (await row())[0].provider_id).toMatch(/^wamid/);
    const [m] = await row(), sent = net.state.seen.filter((c) => c.path === "/v27.0/123456789/messages").at(-1)!;
    expect(m).toMatchObject({ status: "sent", via: "cloud", segments: 0, credits: 0 });
    expect(sent.headers.authorization).toBe(`Bearer ${keys.accessToken}`);
    expect(sent.body).toMatchObject({ messaging_product: "whatsapp", to: `88${n}`, type: "template", template: { name: "order_update", language: { code: "en" } } });
    expect(sent.body.template.components[0].parameters.slice(0, 2)).toEqual([{ type: "text", text: "Karim" }, { type: "text", text: done.orderNo }]);

    expect((await hook(report(m.provider_id, "delivered"), "b".repeat(32))).status).toBe(401);
    expect((await hook(report(m.provider_id, "delivered", "555")))).toMatchObject({ status: 200 }); // another number: not ours
    expect((await row())[0].status).toBe("sent");
    await hook(report(m.provider_id, "delivered"));
    expect((await row())[0].status).toBe("delivered");
  });
  it("what WhatsApp can't deliver goes by SMS, once", async () => {
    const p = await online(), n = phone();
    await s.ok(buy(p, { shipTo: { phone: n } }));
    const all = () => rows("select channel, status, provider_id from messages where tenant_id = $1 and messages.to = $2 order by id", s.tenantId, `+88${n}`);
    await expect.poll(async () => (await all())[0]?.provider_id).toMatch(/^wamid/);
    const id = (await all())[0].provider_id;
    await Promise.all([hook(report(id, "failed")), hook(report(id, "failed")), hook(report(id, "failed"))]);
    expect((await all()).map((m) => [m.channel, m.status])).toEqual([["whatsapp", "failed"], ["sms", "sent"]]);
    expect((await growth()).whatsapp.problem).toBe("Message undeliverable");
    net.state.metaError = { status: 400, code: 132001, message: "Template name does not exist" };
    const n2 = phone();
    await s.ok(buy(p, { shipTo: { phone: n2 } }));
    await expect.poll(async () => (await texts(n2)).map((m) => [m.channel, m.status])).toEqual([["whatsapp", "failed"], ["sms", "sent"]]);
    expect((await s.post("/growth/whatsapp/test", { use: "order", to: n2 })).body.error.message).toBe("Template name does not exist");
    net.state.metaError = null;
    expect((await s.post("/growth/whatsapp/test", { use: "order", to: n2 })).status).toBe(200);
  });
  it("disconnected: the keys are gone and SMS takes over", async () => {
    const g = await s.ok(s.owner.send("DELETE", s.path("/growth/whatsapp")));
    expect(g).toMatchObject({ whatsapp: null, settings: { channels: { order: "sms" } } });
    expect(await rows("select 1 from tenant_secrets where tenant_id = $1 and name = 'whatsapp'", s.tenantId)).toEqual([]);
    const p = await online(), n = phone();
    await s.ok(buy(p, { shipTo: { phone: n } }));
    await expect.poll(async () => (await texts(n)).map((m) => m.channel)).toEqual(["sms"]);
  });
});

describe("sales pages, reviews and feeds", () => {
  const page = (p: P, more: object = {}) => ({ title: "Best Lamp Offer", slug: "", productId: p.id, published: true, seen: 0, doc: { ...emptySalesPage(), headline: "Light for less", video: "https://youtu.be/dQw4w9WgXcQ", benefits: ["Bright"], offer: { text: "Ends soon", endsAt: new Date(Date.now() + 86_400_000).toISOString() } }, ...more });

  it("a page for one product, with its own address", async () => {
    const p = await online(), id = newId(), saved = await s.ok(s.put(`/sales-pages/${id}`, page(p)));
    expect(saved).toMatchObject({ slug: "best-lamp-offer", version: 1, url: `http://${s.slug}.stores.test/l/best-lamp-offer` });
    expect(await s.ok(web.get(at("/sales-pages/best-lamp-offer")))).toMatchObject({ doc: { headline: "Light for less" }, product: { id: p.id, price: { min: p.price }, maxQty: expect.any(Number) } });
    expect((await s.put(`/sales-pages/${id}`, page(p))).body.error.code).toBe("version_conflict");
    expect((await s.put(`/sales-pages/${newId()}`, page(p))).body.error.code).toBe("already_exists");
    expect((await s.put(`/sales-pages/${newId()}`, page(p, { doc: { ...emptySalesPage(), video: "https://evil.test/x" } }))).status).toBe(400);
    expect((await other.get(`/sales-pages/${id}`)).status).toBe(404);
    expect((await web.get(at("/sales-pages/best-lamp-offer", other.slug))).status).toBe(404);
    expect((await poor.put(`/sales-pages/${newId()}`, page(p))).body.error.code).toBe("feature_locked");
    await s.ok(s.put(`/sales-pages/${id}`, page(p, { published: false, seen: 1 })));
    expect((await web.get(at("/sales-pages/best-lamp-offer"))).status).toBe(404);
  });
  it("reviews: only after delivery, once, and shown after the shop approved", async () => {
    const p = await online(), done = await s.ok(buy(p)), order = await orderOf(done.orderNo);
    const write = (b: object) => web.send("POST", at(`/orders/${done.token}/reviews`), b, someone());
    expect((await write({ productId: p.id, stars: 5 })).status).toBe(400);
    await s.ok(o.act(order.id, "confirm"));
    await s.ok(o.act(order.id, "pack"));
    await s.ok(o.act(order.id, "shipments", { courier: "manual", weightKg: 1, trackingCode: `R-${newId().slice(-8)}` }));
    await s.ok(o.status(order.id, "delivered"));
    expect((await s.ok(web.get(at(`/orders/${done.token}`)))).reviews).toEqual([{ productId: p.id, name: expect.any(String), done: false }]);
    expect((await write({ productId: newId(), stars: 5 })).status).toBe(400);
    expect((await write({ productId: p.id, stars: 4, text: "Good light" })).status).toBe(204);
    expect((await write({ productId: p.id, stars: 1 })).status).not.toBe(204);
    const product = () => web.get(at(`/products/${p.online.slug}`)).then((r) => r.body.reviews);
    expect(await product()).toEqual({ count: 0, stars: null, items: [] });
    const [r] = await s.ok(s.get("/reviews"));
    expect(r).toMatchObject({ orderNo: done.orderNo, stars: 4, name: "Karim" });
    expect(await other.ok(other.get("/reviews"))).toEqual([]);
    expect((await other.post(`/reviews/${r.id}`, { approve: true })).status).toBe(404);
    await s.ok(s.post(`/reviews/${r.id}`, { approve: true }));
    expect(await product()).toMatchObject({ count: 1, stars: 4, items: [{ name: "Karim", text: "Good light" }] });
  });
  it("feeds leave out what has no picture", async () => {
    await online();
    const x = await web.get(at("/feed.xml")), c = await web.get(at("/feed.csv"));
    expect([x.status, x.res.headers.get("content-type"), c.status]).toEqual([200, "application/xml; charset=utf-8", 200]);
    expect(x.text).toContain("http://base.google.com/ns/1.0");
    expect(x.text).not.toContain("<item>");
    expect(c.text.split("\r\n")[0]).toContain("image_link");
const p = await online(5, { mrp: 20_000 }), file = newId();
    await admin.query(`insert into files (id, tenant_id, kind, key, mime, size, created_by, variants) values ($1, $2, 'product_image', $3, 'image/webp', 10, $2, $4::jsonb)`, [file, s.tenantId, `k/${file}`, JSON.stringify({ sm: "pics/sm.webp", md: "pics/md.webp", lg: "pics/lg.webp" })]);
    await admin.query("update products set image_id = $1 where id = $2", [file, p.id]);
    const full = (await web.get(at("/feed.xml"))).text;
    for (const part of [`<g:id>${p.id}</g:id>`, "<g:price>200.00 BDT</g:price>", "<g:sale_price>150.00 BDT</g:sale_price>", "<g:availability>in_stock</g:availability>", `stores.test/p/${p.online.slug}`]) expect(full).toContain(part);
  });
});

describe("what couriers know about a number", () => {
  it("asks connected couriers that can tell, keeps the answer a day, and says when one is silent", async () => {
    const key = `past_${newId().slice(-6)}`, n = phone();
    await addCourier(staff, { key, name: "Past Express", nameBn: "", api: true, baseUrl: { live: net.base }, fields: [{ key: "api_key", label: "Key", secret: true }], test: { method: "GET", path: "/me" }, book: { method: "POST", path: "/parcels", body: {}, consignmentPath: "id" }, history: { method: "GET", path: "/history/{{phone}}", headers: { "X-Key": "{{fields.api_key}}" }, deliveredPath: "done", returnedPath: "back" }, statuses: {} });
    expect(await s.ok(s.get(`/couriers/history?phone=${n}`))).toEqual({ asked: 0, rows: [] });
    await s.ok(s.put(`/couriers/${key}`, { fields: { api_key: "shop-key-12345" }, sandbox: false }));
    expect(await s.ok(s.get(`/couriers/history?phone=${n}`))).toMatchObject({ asked: 1, rows: [{ courier: key, name: "Past Express", delivered: 8, returned: 2, error: null }] });
    await s.ok(s.get(`/couriers/history?phone=${n}`));
    const asked = net.state.seen.filter((c) => c.path === `/history/${n}`);
    expect(asked).toHaveLength(1);
    expect(asked[0].headers["x-key"]).toBe("shop-key-12345");
    expect(await other.ok(other.get(`/couriers/history?phone=${n}`))).toEqual({ asked: 0, rows: [] });
    expect((await poor.get(`/couriers/history?phone=${n}`)).body.error.code).toBe("feature_locked");
    net.state.history = { nothing: 1 };
    expect((await s.ok(s.get(`/couriers/history?phone=${phone()}`))).rows[0].error).toBeTruthy();
  });
});
