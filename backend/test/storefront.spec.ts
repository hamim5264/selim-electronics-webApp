// H6: a shop's public website, from the first page to a paid order, and the shop's own screens for it.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { DomainLookup } from "../src/modules/storefront/dns.js";
import { fakeGateway } from "./setup/gateway.js";
import { client, connect, startApp } from "./setup/helpers.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { tillShop, type Till } from "./setup/till.js";

let app: INestApplication;
let url: string;
let admin: pg.Client;
let staff: Client;
let s: Till;
let gate: Awaited<ReturnType<typeof fakeGateway>>;
/** plays the storefront server: which shops it was told to draw again */
let pages: Server;
const redrawn: { slug: string; key: unknown }[] = [];
/** a visitor of the website */
let web: Client;
const at = (p: string, slug = s.slug) => `/store/${slug}${p}`;
const phone = () => `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const shipTo = (more: object = {}) => ({ name: "Karim Mia", phone: phone(), district: "Dhaka", upazila: "Savar", line: "House 5, Road 3", ...more });
type P = { id: string; price: number; online: { slug: string } };
const online = async (qty: number, more: object = {}): Promise<P> => s.stocked(qty, { nameEn: `Lamp ${newId().slice(-6)}`, online: { published: true, slug: `lamp-${newId().slice(-8)}` }, ...more } as never);
const items = (p: P, qty = 1) => [{ productId: p.id, qty, price: p.price }];
const quote = async (b: object, c = web) => s.ok(c.post(at("/quote"), { pay: "cod", district: "Dhaka", upazila: "Savar", ...b }));
const buy = async (list: object[], more: Record<string, unknown> = {}, c = web) => {
  const total = (more.total as number | undefined) ?? (await quote({ items: list, pay: more.pay ?? "cod", coupon: more.coupon ?? "" }, c)).total;
  return c.send("POST", at("/checkout"), { id: newId(), items: list, shipTo: shipTo(), pay: "cod", ...more, total }, someone());
};
/** every customer has an address of their own */
const someone = () => ({ "x-forwarded-for": `103.${[0, 0, 0].map(() => 1 + Math.floor(Math.random() * 250)).join(".")}` });
const order = async (token: string) => s.ok(web.get(at(`/orders/${token}`)));
const inbox = async (orderNo: string) => (await s.ok(s.get(`/orders?q=${orderNo}`))).items[0];
const reserved = async (id: string) => (await s.level(id)).reserved ?? 0;
const view = async () => s.ok(s.get("/storefront"));
const settings = async (patch: (x: any) => void) => { const v = await view(); patch(v.settings); return s.ok(s.put("/storefront/settings", v.settings)); };
const code = async (n: string, purpose: string, c = web) => { const { devCode } = await s.ok(c.post(at("/otp"), { phone: n, purpose })); return s.ok(c.post(at("/otp/verify"), { phone: n, purpose, code: devCode })); };
const start = async (token: string) => gate.tranOf((await s.ok(web.post(at(`/payments/${token}/start`)))).url);
const ipn = async (tranId: string, valId = "") => fetch(gate.state.pays.get(tranId)!.ipn.replace(/^.*\/api\/v1/, url), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ tran_id: tranId, val_id: valId, status: "VALID" }) });
const back = async (tranId: string, how: string, f: Record<string, string> = {}) => fetch(`${url}${at(`/payments/${tranId}/return/${how}`)}`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(f) });

beforeAll(async () => {
  gate = await fakeGateway();
  pages = createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)).on("end", () => { redrawn.push({ slug: JSON.parse(b).slug, key: req.headers["x-storefront-key"] }); res.writeHead(204).end(); }); });
  await new Promise<void>((done) => pages.listen(0, "127.0.0.1", done));
  ({ app, url } = await startApp({ COURIER_ALLOW_LOCAL: "true", SSLCOMMERZ_URL: gate.base, STORE_DOMAIN: "stores.test", STORE_URL: "http://{slug}.stores.test", STOREFRONT_KEY: "test-storefront-key", STOREFRONT_INTERNAL_URL: `http://127.0.0.1:${(pages.address() as AddressInfo).port}` }));
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await tillShop(url, staff, admin);
  web = client(url);
});
afterAll(async () => {
  await admin.query("delete from design_items"); // the rules count for every shop, also in the next test file
  await admin.end();
  await app.close();
  await gate.close();
  pages.close();
});

describe("opening the store", () => {
  it("is closed to the public until the shop publishes it", async () => {
    expect((await s.ok(web.get(at("/info")))).status).toBe("draft");
    expect((await web.get(at("/products"))).body.error).toMatchObject({ code: "not_found", details: { reason: "not_live" } });
    const v = await view();
    expect(v).toMatchObject({ status: "draft", published: null, gateway: null, domain: null, url: `http://${s.slug}.stores.test` });
    expect(v.pages).toHaveLength(1);
    const live = await s.ok(s.post("/storefront/publish", { note: "First" }));
    expect(live).toMatchObject({ status: "live", published: { themeKey: v.draft.themeKey } });
    expect(redrawn).toEqual([{ slug: s.slug, key: "test-storefront-key" }]); // looking at it changed nothing
    expect((await s.ok(s.get("/context"))).store).toEqual({ url: `http://${s.slug}.stores.test`, live: true, gateway: null, pixelId: "", ga4Id: "" });
    const info = await s.ok(web.get(at("/info")));
    expect(info).toMatchObject({ status: "live", slug: s.slug, canPay: false, captchaKey: null, paused: false });
    expect(JSON.stringify(info)).not.toMatch(/cost|tenantId|password/i);
    expect((await s.ok(web.get(`/store/resolve?host=${s.slug}.stores.test:443`))).slug).toBe(s.slug);
    expect((await web.get("/store/resolve?host=nobody.stores.test")).status).toBe(404);
    expect((await web.get("/store/no-such-shop/info")).status).toBe(404);
  });

  it("themes: drafts, two editors, versions, going back", async () => {
    const v = await view(), doc = { ...v.draft, tokens: { ...v.draft.tokens, primary: "#123456" } };
    const saved = await s.ok(s.put("/storefront/draft", { doc, seen: v.draftVersion }));
    expect(saved.published.tokens.primary).not.toBe("#123456");
    expect((await s.put("/storefront/draft", { doc, seen: v.draftVersion })).body.error.code).toBe("version_conflict");
    const live = await s.ok(s.post("/storefront/publish", {}));
    expect((await s.ok(web.get(at("/info")))).theme.tokens.primary).toBe("#123456");
    const first = live.versions.at(-1);
    const old = await s.ok(s.post(`/storefront/versions/${first.id}/restore`));
    expect(old.published.tokens.primary).not.toBe("#123456");
    expect(old.versions).toHaveLength(3);
    for (const bad of [{ ...doc, tokens: { ...doc.tokens, primary: "red" } }, { ...doc, home: [{ id: "x", type: "image_text", settings: { href: "javascript:alert(1)" } }] }]) expect((await s.put("/storefront/draft", { doc: bad, seen: old.draftVersion })).status).toBe(400);
  });

  it("designs follow the plan: Super Admin's rules decide what can be published", async () => {
    const themeKey = (await view()).draft.themeKey, rule = { status: "active", planIds: [] as string[], tenantIds: [] as string[], badge: "" };
    const save = (r: object) => staff.put("/platform/designs", { items: [{ kind: "theme", key: themeKey, rule: { ...rule, ...r } }] });
    expect((await save({})).status).toBe(204);
    const no = await s.post("/storefront/publish", {});
    expect(no.body.error).toMatchObject({ code: "feature_locked", details: { designs: [{ kind: "theme", key: themeKey }] } });
    expect((await s.ok(web.get(at("/info")))).status).toBe("live"); // what is live stays live
    await save({ tenantIds: [s.tenantId] });
    expect((await s.post("/storefront/publish", {})).status).toBe(200);
    await save({ status: "hidden", planIds: ["plan_enterprise"] });
    expect((await s.post("/storefront/publish", {})).status).toBe(200); // hidden, but in use here
    expect((await save({ planIds: ["nope"] })).status).toBe(400);
    expect((await (await staffClient(url, admin, "support")).put("/platform/designs", { items: [{ kind: "theme", key: themeKey, rule }] })).body.error.code).toBe("forbidden");
    const st = (await s.ok(staff.get("/platform/state"))).designs;
    expect(st.rules.theme[themeKey].status).toBe("hidden");
    expect(st.use.find((u: any) => u.tenantId === s.tenantId)).toMatchObject({ live: true, theme: themeKey });
    await save({ planIds: ["plan_enterprise"] });
  });

  it("pages and menus; only people with the right may change them", async () => {
    const id = newId();
    await s.ok(s.put(`/store-pages/${id}`, { slug: "", title: "Our Story", body: "Since 1990", published: false }));
    expect((await web.get(at("/pages/our-story"))).status).toBe(404);
    await s.ok(s.put(`/store-pages/${id}`, { slug: "our-story", title: "Our Story", body: "Since 1990", published: true }));
    expect(await s.ok(web.get(at("/pages/our-story")))).toMatchObject({ title: "Our Story", body: "Since 1990" });
    expect((await s.put(`/store-pages/${newId()}`, { slug: "our-story", title: "Copy", body: "", published: true })).body.error.code).toBe("already_exists");
    const m = { header: [{ id: "a", label: "Story", href: "p/our-story" }], footer: [] };
    expect((await s.ok(s.put("/storefront/menus", m))).menus.header).toHaveLength(1);
    expect((await s.put("/storefront/menus", { header: [{ id: "a", label: "x", href: "javascript:1" }], footer: [] })).status).toBe(400);
    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier");
    for (const [method, p] of [["PUT", "/storefront/menus"], ["POST", "/storefront/publish"], ["DELETE", "/domains"], ["DELETE", "/storefront/gateway"]]) expect((await cashier.send(method, s.path(p), m)).body.error.code).toBe("forbidden");
    expect((await web.get(s.path("/storefront"))).status).toBe(401);
  });
});

describe("what the website shows", () => {
  it("only published products, without costs or exact stock", async () => {
    const shown = await online(50), hidden = await s.stocked(5);
    const list = await s.ok(web.get(at("/products?sort=new")));
    expect(list.items[0]).toMatchObject({ id: shown.id, slug: shown.online.slug, price: { min: 15_000, max: 15_000 }, stock: { state: "in", left: null } });
    expect(list.items.map((x: any) => x.id)).not.toContain(hidden.id);
    const d = await s.ok(web.get(at(`/products/${shown.online.slug}`)));
    expect(d.maxQty).toBeLessThanOrEqual(99);
    expect(JSON.stringify(d)).not.toMatch(/cost|onHand|avgCost|10000/);
    expect((await web.get(at(`/products/${hidden.online?.slug || "x"}`))).status).toBe(404);
    expect((await s.ok(web.get(at("/sitemap")))).products.map((x: any) => x.slug)).toContain(shown.online.slug);
    await s.ok(web.get(at("/home")));
    // a free search finds it; a wildcard finds nothing special
    expect((await s.ok(web.get(at("/products?q=lamp")))).total).toBeGreaterThan(0);
    expect((await s.ok(web.get(at("/products?q=%25")))).total).toBe(0);
    expect((await s.ok(web.get(at("/products?min=20000")))).total).toBe(0);
  });

  it("says the same about stock as the shop's own stock page", async () => {
    const p = await online(6), low = await online(2, { reorderLevel: 3 });
    const of = async (x: P) => s.ok(web.get(at(`/products/${x.online.slug}`)));
    expect((await of(p)).maxQty).toBe(6);
    expect((await of(low)).stock).toMatchObject({ state: "low", left: 2 });
    const { order: o } = await s.ok(s.post("/orders", { id: newId(), source: "facebook", branchId: s.branch1, shipTo: shipTo(), items: [{ productId: p.id, qty: 4, unitPrice: p.price }], confirm: true }));
    expect((await of(p)).maxQty).toBe(2); // promised goods aren't for sale
    await s.ok(s.post(`/orders/${o.id}/cancel`, { reason: "test" }));
    expect((await of(p)).maxQty).toBe(6);
    expect((await s.ok(web.get(at("/products?stock=1&q=lamp")))).items.map((x: any) => x.id)).toContain(p.id);
    const none = await s.product({ nameEn: "Empty lamp", online: { published: true, slug: `empty-${newId().slice(-6)}` } });
    expect((await of(none)).stock.state).toBe("out");
    expect((await s.ok(web.get(at("/products?stock=1&q=lamp")))).items.map((x: any) => x.id)).not.toContain(none.id);
  });

  it("counts a visitor once a day and no robots", async () => {
    const go = (agent: string) => web.send("POST", at("/visit"), undefined, { "user-agent": agent });
    for (const a of ["Mozilla/5.0 A", "Mozilla/5.0 A", "Mozilla/5.0 B", "Googlebot/2.1"]) expect((await go(a)).status).toBe(204);
    expect((await s.ok(s.get("/storefront/stats"))).visits.at(-1).visits).toBe(2);
  });
});

describe("cart and checkout", () => {
  it("corrects a cart: price, stock, gone", async () => {
    const p = await online(3), q = await online(3);
    const l = await s.ok(web.post(at("/cart"), { items: [{ productId: p.id, qty: 1, price: p.price + 500 }, { productId: q.id, qty: 9, price: q.price }, { productId: newId(), qty: 1, price: 1 }] }));
    expect(l.map((x: any) => x.issue)).toEqual(["price_changed", "reduced", "unavailable"]);
    expect(l[1].qty).toBe(3);
    expect(l[2].product).toBeNull();
  });

  it("a cash-on-delivery order lands in the inbox as new, and a repeat is the same order", async () => {
    const p = await online(5), id = newId(), to = shipTo();
    // A new store checks the number of cash-on-delivery buyers until the shop says otherwise.
    expect(await quote({ items: items(p, 2) })).toMatchObject({ met: false, rule: { reason: "cod_otp" } });
    await settings((x) => { x.checkout.otpRequired = "never"; });
    const q = await quote({ items: items(p, 2) });
    expect(q).toMatchObject({ subtotal: 30_000, deliveryCharge: 10_000, total: 40_000, payNow: 0, cod: 40_000, zone: { name: expect.any(String) } });
    const send = () => web.post(at("/checkout"), { id, items: items(p, 2), shipTo: to, pay: "cod", total: q.total });
    const all = await Promise.all([send(), send(), send()]);
    expect(all.map((r) => r.body.error ?? r.status)).toEqual([201, 201, 201]);
    expect(new Set(all.map((r) => r.body.orderNo)).size).toBe(1);
    const done = all[0].body, o = await inbox(done.orderNo);
    expect(o).toMatchObject({ source: "storefront", status: "new", total: 40_000, payment: { mode: "cod" } });
    const seen = await order(done.token);
    expect(seen).toMatchObject({ orderNo: done.orderNo, firstName: "Karim", total: 40_000, cod: 40_000, payment: null });
    expect(JSON.stringify(seen)).not.toContain(to.phone);
    expect(JSON.stringify(seen)).not.toContain("House 5");
    expect((await web.get(at("/orders/aaaaaaaaaaaaaaaaaaaaaaaa"))).status).toBe(404);
    expect((await s.ok(web.post(at("/track"), { phone: `+88${to.phone}`, orderNo: done.orderNo.toLowerCase() }))).token).toBe(done.token);
    expect((await web.post(at("/track"), { phone: phone(), orderNo: done.orderNo })).status).toBe(404);
    expect((await web.post(at("/track"), { phone: to.phone, orderNo: "%" })).status).toBe(404);
  });

  it("the server decides the price and the stock", async () => {
    const p = await online(2);
    expect((await buy(items(p), { total: 1 })).body.error.code).toBe("price_changed");
    expect((await buy([{ ...items(p)[0], price: 100 }], { total: 11_000 })).body.error.code).toBe("price_changed");
    const hidden = await s.stocked(5);
    expect((await buy([{ productId: hidden.id, qty: 1, price: hidden.price }], { total: 25_000 })).body.error.code).toBe("out_of_stock");
    expect((await buy(items(p, 3), { total: 55_000 })).body.error).toMatchObject({ code: "out_of_stock", details: { max: 2 } });
  });

  it("the shop's rules: closed, smallest order, verified numbers, ways to pay", async () => {
    const p = await online(20);
    await settings((x) => { x.closed = { on: true, message: "Eid holidays" }; });
    expect((await buy(items(p))).body.error.message).toBe("Eid holidays");
    await settings((x) => { x.closed.on = false; x.checkout.minOrder = 20_000; });
    expect((await quote({ items: items(p) })).underMin).toBe(20_000);
    expect((await buy(items(p))).body.error.details.reason).toBe("min_order");
    await settings((x) => { x.checkout.minOrder = null; x.checkout.otpRequired = "cod_only"; });
    const to = shipTo();
    expect((await buy(items(p), { shipTo: to })).body.error.code).toBe("approval_required");
    const { ticket } = await code(to.phone, "checkout");
    expect((await buy(items(p), { ticket })).body.error.code).toBe("approval_required"); // another number's proof
    const done = await s.ok(buy(items(p), { shipTo: to, ticket }));
    expect((await inbox(done.orderNo)).tags).toContain("otp_verified");
    await settings((x) => { x.checkout.otpRequired = "never"; });
    expect((await buy(items(p), { pay: "online" })).body.error.details.reason).toBe("payment"); // no gateway yet
  });

  it("a number with a bad history must be verified, whatever the shop chose", async () => {
    const p = await online(20), to = shipTo();
    await s.ok(s.post("/delivery/blocklist", { phone: to.phone, reason: "Refused 3 parcels" }));
    const q = await quote({ items: items(p), phone: to.phone });
    expect(q).toMatchObject({ met: false, rule: { reason: "risk" } });
    expect((await buy(items(p), { shipTo: to })).body.error.code).toBe("approval_required");
    const { ticket } = await code(to.phone, "checkout");
    expect((await buy(items(p), { shipTo: to, ticket })).status).toBe(201);
  });

  it("offers: an online coupon with one use goes to one of ten", async () => {
    const p = await online(30), codeName = `WEB${newId().slice(-5).toUpperCase()}`;
    await s.ok(s.post("/promotions", promo({ couponCode: codeName, usageLimit: 1 })));
    const q = await quote({ items: items(p), coupon: codeName });
    expect(q).toMatchObject({ coupon: { ok: true }, discount: 1_000, total: 24_000 });
    const all = await Promise.all(Array.from({ length: 10 }, () => buy(items(p), { coupon: codeName, total: q.total })));
    expect(all.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await quote({ items: items(p), coupon: codeName })).coupon.ok).toBe(false);
    // Cancelled: the coupon can be used again.
    const won = await inbox(all.find((r) => r.status === 201)!.body.orderNo);
    await s.ok(s.post(`/orders/${won.id}/cancel`, { reason: "test" }));
    expect((await quote({ items: items(p), coupon: codeName })).coupon.ok).toBe(true);
  });

  it("offers: a coupon for once per customer works for a buyer nobody knows yet, and only once for their number", async () => {
    const p = await online(5), codeName = `ONE${newId().slice(-5).toUpperCase()}`, to = shipTo();
    await s.ok(s.post("/promotions", promo({ couponCode: codeName, perCustomerLimit: 1 })));
    const q = await quote({ items: items(p), coupon: codeName });
    expect(q).toMatchObject({ coupon: { ok: true }, discount: 1_000 });
    expect((await buy(items(p), { coupon: codeName, shipTo: to, total: q.total })).status).toBe(201);
    const again = await buy(items(p), { coupon: codeName, shipTo: to, total: q.total });
    expect(again.status).toBe(400);
    expect(again.body.error.message).toBe("This customer has already used it");
  });
});

const promo = (more: object) => ({ name: "Web coupon", type: "amount_off", applyTo: "order", value: 1_000, scope: { all: true }, channels: ["online"], startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: null, stackable: true, priority: 1, active: true, ...more });

describe("paying online", () => {
  beforeAll(async () => {
    await settings((x) => { x.checkout.online = true; });
    const keys = { storeId: gate.state.store.id, password: "wrong", sandbox: true };
    expect((await s.put("/storefront/gateway", keys)).body.error.message).toContain("doesn't accept");
    const g = await s.ok(s.put("/storefront/gateway", { ...keys, password: gate.state.store.pass }));
    expect(g).toEqual({ storeId: gate.state.store.id, sandbox: true, connectedAt: expect.any(String) });
    expect(JSON.stringify(await view())).not.toContain(gate.state.store.pass);
    expect((await s.ok(web.get(at("/info")))).canPay).toBe(true);
    const raw = await admin.query("select * from tenant_secrets where tenant_id = $1", [s.tenantId]);
    expect(JSON.stringify(raw.rows)).not.toContain(gate.state.store.pass);
  });

  it("the whole way: hold, pay, report, new order", async () => {
    const p = await online(3), done = await s.ok(buy(items(p, 2), { pay: "online" }));
    expect(done).toMatchObject({ status: "pending_payment", payNow: 40_000 });
    expect(await reserved(p.id)).toBe(2);
    const tran = await start(done.token);
    expect(gate.state.pays.get(tran)).toMatchObject({ amount: "400.00" });
    // The customer comes back saying "success", but no money came: still waiting.
    const forged = await back(tran, "success", { val_id: "forged", tran_id: tran });
    expect(forged.status).toBe(303);
    expect(forged.headers.get("location")).toBe(`http://${s.slug}.stores.test/order/${done.token}`);
    expect((await order(done.token)).status).toBe("pending_payment");
    expect((await ipn(tran, "forged")).status).toBe(200);
    expect((await order(done.token)).status).toBe("pending_payment");
    const { valId } = gate.pay(tran);
    const all = await Promise.all([ipn(tran, valId), ipn(tran, valId), back(tran, "success", { val_id: valId! }), ipn(tran)]);
    expect(all.every((r) => r.status < 400)).toBe(true);
    const o = await inbox(done.orderNo);
    expect(o).toMatchObject({ status: "new", payment: { mode: "prepaid", advance: 40_000, codAmount: 0, method: "bkash" } });
    expect(o.events.filter((e: any) => e.note === "Paid online")).toHaveLength(1);
    expect(await reserved(p.id)).toBe(0); // a new order holds nothing until it's confirmed
    expect((await ipn(tran, valId)).status).toBe(200);
    expect((await web.post(at(`/payments/${done.token}/start`))).status).toBe(400);
  });

  it("somebody else's payment, too little, or another currency doesn't count", async () => {
    const p = await online(9), a = await s.ok(buy(items(p), { pay: "online" })), b = await s.ok(buy(items(p), { pay: "online" }));
    const [ta, tb] = [await start(a.token), await start(b.token)];
    const paid = gate.pay(ta);
    await ipn(tb, paid.valId);
    expect((await order(b.token)).status).toBe("pending_payment");
    gate.pay(tb, { paidAmount: "1.00" });
    await ipn(tb);
    expect((await order(b.token)).status).toBe("pending_payment");
    gate.pay(tb, { paidAmount: undefined, currency: "USD" });
    await ipn(tb);
    expect((await order(b.token)).status).toBe("pending_payment");
    gate.pay(tb, { currency: "BDT", risk: "1", card: "VISA-Dutch Bangla" });
    await ipn(tb);
    expect(await inbox(b.orderNo)).toMatchObject({ status: "on_hold", holdFrom: "new", payment: { method: "card" } });
  });

  it("paying only the delivery charge first", async () => {
    const p = await online(3), done = await s.ok(buy(items(p), { pay: "cod_advance" }));
    expect(done.payNow).toBe(10_000);
    const tran = await start(done.token);
    gate.pay(tran);
    await ipn(tran);
    expect((await inbox(done.orderNo)).payment).toMatchObject({ mode: "advance_cod", advance: 10_000, codAmount: 15_000 });
  });

  it("failed, then tried again", async () => {
    const p = await online(3), done = await s.ok(buy(items(p), { pay: "online" })), first = await start(done.token);
    await back(first, "fail");
    expect((await order(done.token)).payment).toMatchObject({ amount: 25_000, attempts: 1, lastFailed: true });
    const second = await start(done.token);
    expect(second).not.toBe(first);
    gate.pay(second);
    await back(second, "success");
    expect((await order(done.token)).status).toBe("new");
    expect((await back(second, "nonsense")).status).toBe(404);
  });

  it("30 minutes: unpaid orders end, a payment nobody reported is found, a late one is told", async () => {
    const p = await online(5), jobs = app.get(ShopJobs, { strict: false }), soon = new Date(Date.now() + 31 * 60_000);
    const lazy = await s.ok(buy(items(p), { pay: "online" })), lost = await s.ok(buy(items(p), { pay: "online" })), late = await s.ok(buy(items(p), { pay: "online" }));
    const tl = await start(lost.token), tt = await start(late.token);
    gate.pay(tl); // its report never came
    expect(await reserved(p.id)).toBe(3);
    gate.state.mode = "down"; // can't be asked: nobody's order is cancelled who may have paid
    await jobs.expirePayments(soon);
    expect((await order(lost.token)).status).toBe("pending_payment");
    gate.state.mode = "ok";
    await jobs.expirePayments(soon);
    expect((await order(lost.token)).status).toBe("new");
    expect((await order(lazy.token)).status).toBe("cancelled");
    expect((await order(late.token)).status).toBe("cancelled");
    expect(await reserved(p.id)).toBe(0);
    gate.pay(tt);
    await ipn(tt);
    const o = await inbox(late.orderNo);
    expect(o.status).toBe("cancelled");
    expect(o.tags).toContain("refund_due");
    expect(o.comments[0].text).toContain("Pay it back");
    const back = () => s.owner.send("POST", s.path(`/orders/${o.id}/refunded`), { text: "bKash, ref 9XY" });
    expect((await s.ok(back())).order.tags).not.toContain("refund_due");
    expect((await back()).status).toBe(400);
    expect((await s.verify()).ok).toBe(true);
  });

  it("20 people paying for the last 3: three pages open", async () => {
    const p = await online(3), all = await Promise.all(Array.from({ length: 20 }, () => buy(items(p), { pay: "online", total: 25_000 })));
    expect(all.filter((r) => r.status === 201)).toHaveLength(3);
    expect(all.filter((r) => r.status !== 201).every((r) => r.body.error.code === "out_of_stock")).toBe(true);
    expect(await reserved(p.id)).toBe(3);
    expect((await s.verify()).ok).toBe(true);
    expect((await s.owner.send("DELETE", s.path("/storefront/gateway"))).body.error.details.reason).toBe("paying");
  });

  it("the gateway says no, or is down", async () => {
    const p = await online(3), done = await s.ok(buy(items(p), { pay: "online" }));
    gate.state.mode = "refuse";
    expect((await web.post(at(`/payments/${done.token}/start`))).body.error.code).toBe("unavailable");
    gate.state.mode = "down";
    expect((await web.post(at(`/payments/${done.token}/start`))).body.error.code).toBe("unavailable");
    gate.state.mode = "ok";
    expect((await fetch(`${url}/hooks/sslcommerz/${"x".repeat(43)}`, { method: "POST" })).status).toBe(404);
  });
});

describe("customers of the website", () => {
  it("sign in with a code, wish, order, see their orders; out again", async () => {
    const c = client(url), n = phone(), p = await online(9);
    expect((await c.get(at("/account"))).status).toBe(401);
    await code(n, "login", c);
    expect(c.jar.has(`de_store_${s.slug}`)).toBe(true);
    await s.ok(c.send("PUT", at(`/wishlist/${p.id}`)));
    const done = await s.ok(buy(items(p), { shipTo: shipTo({ phone: n }) }, c));
    await s.ok(buy(items(p))); // somebody else's
    const me = await s.ok(c.get(at("/account")));
    expect(me).toMatchObject({ phone: n, name: "Karim Mia", wishlist: [{ id: p.id }], addresses: [{ line: "House 5, Road 3" }] });
    expect(me.orders.map((x: any) => x.orderNo)).toEqual([done.orderNo]);
    // another visitor's address can't be touched
    const other = client(url);
    await code(phone(), "login", other);
    await other.send("DELETE", at(`/addresses/${me.addresses[0].id}`));
    expect((await s.ok(c.get(at("/account")))).addresses).toHaveLength(1);
    await s.ok(c.send("DELETE", at(`/addresses/${me.addresses[0].id}`)));
    expect((await s.ok(c.get(at("/account")))).addresses).toHaveLength(0);
    const token = c.jar.get(`de_store_${s.slug}`)!;
    await s.ok(c.post(at("/logout")));
    c.jar.set(`de_store_${s.slug}`, token);
    expect((await c.get(at("/account"))).status).toBe(401); // the old cookie is worth nothing
  });

  it("is no account of another shop, and no way into the admin", async () => {
    const t = await tillShop(url, staff, admin), c = client(url);
    await t.ok(t.post("/storefront/publish", {}));
    await code(phone(), "login", c);
    c.jar.set(`de_store_${t.slug}`, c.jar.get(`de_store_${s.slug}`)!);
    expect((await c.get(at("/account", t.slug))).status).toBe(401);
    expect((await c.get(s.path("/orders"))).status).toBe(401);
    const p = await online(3), done = await s.ok(buy(items(p)));
    expect((await web.get(at(`/orders/${done.token}`, t.slug))).status).toBe(404);
    expect((await t.ok(web.post(at("/cart", t.slug), { items: items(p) })))[0].issue).toBe("unavailable");
  });

  it("codes: wrong, used, for another purpose, too many; they count as the shop's SMS", async () => {
    const n = phone(), sent = await s.ok(web.post(at("/otp"), { phone: n, purpose: "checkout" }));
    expect((await web.post(at("/otp/verify"), { phone: n, purpose: "login", code: sent.devCode })).status).toBeGreaterThanOrEqual(400);
    expect((await web.post(at("/otp/verify"), { phone: n, purpose: "checkout", code: sent.devCode === "000000" ? "111111" : "000000" })).status).toBeGreaterThanOrEqual(400);
    await s.ok(web.post(at("/otp/verify"), { phone: n, purpose: "checkout", code: sent.devCode }));
    expect((await web.post(at("/otp/verify"), { phone: n, purpose: "checkout", code: sent.devCode })).status).toBeGreaterThanOrEqual(400);
    expect((await web.post(at("/otp"), { phone: n, purpose: "checkout" })).body.error.code).toBe("rate_limited");
    const m = (await admin.query("select \"to\", body from messages where tenant_id = $1 and kind = 'otp' order by id desc limit 1", [s.tenantId])).rows[0];
    expect(m.to).toContain("••••");
    expect(JSON.stringify(m)).not.toContain(sent.devCode);
  });

  it("the newsletter needs the number's owner too", async () => {
    const n = phone();
    await code(n, "subscribe");
    const r = (await admin.query("select opt_in_sms from customers where tenant_id = $1 and phone = $2", [s.tenantId, `+88${n}`])).rows;
    expect(r).toEqual([{ opt_in_sms: true }]);
  });

  it("accounts can be switched off", async () => {
    await settings((x) => { x.accounts = false; });
    expect((await web.post(at("/otp"), { phone: phone(), purpose: "login" })).body.error.details.reason).toBe("accounts_off");
    await settings((x) => { x.accounts = true; });
  });
});

describe("a shop's own domain", () => {
  it("needs both records; certificates only for proven names", async () => {
    const dns = app.get(DomainLookup, { strict: false }), jobs = app.get(ShopJobs, { strict: false });
    const host = `shop-${newId().slice(-6)}.com`, see = { txt: [] as string[], points: false, serves: false };
    dns.txt = async () => see.txt;
    dns.pointsTo = async () => see.points;
    dns.serves = async () => see.serves;
    const may = async (d: string) => (await web.get(`/internal/domains/allow?domain=${d}`)).status;
    for (const bad of ["localhost", "x.stores.test", "10.0.0.1", "not a name"]) expect((await s.post("/domains", { hostname: bad })).status).toBe(400);
    const d = await s.ok(s.post("/domains", { hostname: `https://${host.toUpperCase()}/` }));
    expect(d).toMatchObject({ hostname: host, status: "pending_dns", records: [{ type: "CNAME", value: "stores.stores.test" }, { type: "TXT", name: `_devengine.${host}`, value: d.token }] });
    expect(await may(host)).toBe(404);
    const check = async () => (await s.ok(s.post("/domains/check"))).status;
    expect(await check()).toBe("pending_dns");
    see.points = true;
    expect(await check()).toBe("verifying");
    expect(await may(host)).toBe(404); // pointing here proves nothing
    see.txt = ["devengine-verify=somebody-else"];
    expect(await check()).toBe("verifying");
    see.txt = [d.token];
    expect(await check()).toBe("ssl");
    expect(await may(host)).toBe(200);
    see.serves = true;
    await jobs.checkDomains(false);
    expect((await view())).toMatchObject({ domain: { status: "live" }, url: `https://${host}` });
    expect((await s.ok(web.get(`/store/resolve?host=${host}`))).slug).toBe(s.slug);
    const t = await tillShop(url, staff, admin);
    expect((await t.post("/domains", { hostname: host })).body.error.code).toBe("already_exists");
    expect(await may("unknown.example.com")).toBe(404);
    expect(await may(`${s.slug}.stores.test`)).toBe(200);
    expect(await may("nobody.stores.test")).toBe(404);
    // Records gone: a week of patience, then it's off.
    Object.assign(see, { txt: [], points: false });
    for (let i = 0; i < 6; i++) await jobs.checkDomains(true);
    expect((await view()).domain.status).toBe("live");
    await jobs.checkDomains(true);
    expect((await view()).domain.status).toBe("failed");
    expect(await may(host)).toBe(404);
    await s.ok(s.owner.send("DELETE", s.path("/domains")));
    expect((await view()).domain).toBeNull();
  });
});

describe("DevEngine's own pages", () => {
  it("website content: saved by the right role, read by everyone", async () => {
    const st = (await s.ok(staff.get("/platform/state"))), content = { ...st.settings.content, headlineTop: "Sell more", featured: [s.tenantId] };
    expect((await (await staffClient(url, admin, "reviewer")).put("/platform/settings/content", content)).body.error.code).toBe("forbidden");
    expect((await staff.put("/platform/settings/content", { ...content, customerApps: [{ id: "a", on: true, name: "App", by: "", text: "", icon: "", shot: "", playUrl: "javascript:1", appleUrl: "" }] })).status).toBe(400);
    expect((await staff.put("/platform/settings/content", content)).status).toBe(204);
    const site = await s.ok(client(url).get("/site"));
    expect(site).toMatchObject({ content: { headlineTop: "Sell more" }, shops: [{ slug: s.slug, url: `http://${s.slug}.stores.test` }] });
    expect(JSON.stringify(site)).not.toContain(s.tenantId);
    expect(st.couriers.on).toBeGreaterThan(0);
    await s.ok(s.post("/storefront/unpublish"));
    expect((await s.ok(client(url).get("/site"))).shops).toEqual([]);
    expect((await web.get(at("/products"))).status).toBe(404);
    await s.ok(s.post("/storefront/publish", {}));
  });

  it("a suspended shop's website is closed; its customers still see their orders", async () => {
    const p = await online(3), done = await s.ok(buy(items(p)));
    await s.ok(staff.post(`/platform/tenants/${s.tenantId}/status`, { to: "suspended", reason: "unpaid" }));
    expect((await s.ok(web.get(at("/info")))).status).toBe("closed");
    expect((await web.get(at("/products"))).status).toBe(404);
    expect((await buy(items(p), { total: 1 })).status).toBe(404);
    expect((await order(done.token)).orderNo).toBe(done.orderNo);
  });
});
