// API keys, the open API other software uses, and webhooks: rights, limits, tenant isolation, signing, retries, and an address that never answers.
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { WebhooksService } from "../src/modules/open-api/webhooks.service.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { stockShop } from "./setup/stock.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";

let app: INestApplication, url: string, admin: pg.Client, staff: Client, s: MoneyShop, hooks: WebhooksService;
let server: Server, base: string, answer = 200;
const seen: { path: string; headers: Record<string, any>; body: string }[] = [];
const ALL = ["products.read", "products.write", "stock.read", "customers.read", "customers.write", "orders.read", "orders.write", "sales.read"];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  ({ app, url } = await startApp({ COURIER_ALLOW_LOCAL: "true" }));
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await moneyShop(url, staff, admin);
  hooks = app.get(WebhooksService, { strict: false });
  server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c)).on("end", () => { seen.push({ path: req.url!, headers: req.headers, body: Buffer.concat(parts).toString("utf8") }); res.writeHead(answer, answer === 302 ? { location: "http://127.0.0.1:1/" } : {}); res.end("{}"); });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { server.close(); await admin.end(); await app.close(); });

const keyOf = async (scopes: string[], shop = s, name = "My website") => (await shop.ok(shop.post("/api/keys", { name, scopes }))) as { item: any; key: string };
/** Calls the open API with a key. */
const call = async (key: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(`${url}/open${path}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json", "idempotency-key": newId() } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: (await res.json()) as any, res };
};
const address = { name: "Rina", phone: "01711223344", district: "Dhaka", upazila: "Savar", line: "House 5, Road 3" };

describe("keys", () => {
  it("are shown once, kept as a hash, and stop at once", async () => {
    const made = await keyOf(["products.read"]);
    expect(made.key).toMatch(/^dek_[\w-]{40,}$/);
    const listed = (await s.ok(s.get("/api"))).keys.find((k: any) => k.id === made.item.id);
    expect(listed).toMatchObject({ name: "My website", scopes: ["products.read"], lastUsedAt: null, revokedAt: null, by: "Shop Owner" });
    expect(JSON.stringify(await s.ok(s.get("/api")))).not.toContain(made.key);
    expect((await admin.query("select count(*)::int as n from api_keys where key_hash = $1 or hint = $1", [made.key])).rows[0].n).toBe(0);
    expect((await call(made.key, "GET", "/products")).status).toBe(200);
    expect((await s.ok(s.get("/api"))).keys.find((k: any) => k.id === made.item.id).lastUsedAt).not.toBeNull();
    const audit = (await admin.query("select details from audit_log where action = 'api.key_create' and tenant_id = $1", [s.tenantId])).rows;
    expect(JSON.stringify(audit)).not.toContain("dek_");
    await s.ok(s.post(`/api/keys/${made.item.id}/revoke`));
    expect((await call(made.key, "GET", "/products")).body.error.code).toBe("unauthenticated");
    for (const bad of ["", "dek_nothing", s.owner.token!]) expect((await call(bad, "GET", "/products")).status).toBe(401);
  });

  it("do only what they may, and need the plan and the role", async () => {
    const made = await keyOf(["products.read"]);
    for (const p of ["/stock", "/customers", "/orders", "/sales"]) expect((await call(made.key, "GET", p)).body.error).toMatchObject({ code: "forbidden" });
    expect((await call(made.key, "POST", "/products", { name: "A", sku: "A", price: 100 })).status).toBe(403);
    // a shop screen's route doesn't take a key
    expect((await fetch(`${url}${s.path("/products")}`, { headers: { authorization: `Bearer ${made.key}` } })).status).toBe(401);
    const manager = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect(codeOf(await manager.post(s.path("/api/keys"), { name: "Mine", scopes: ["sales.read"] }))).toBe("forbidden");
    const small = await stockShop(url, staff, admin, "plan_starter");
    expect(codeOf(await small.post("/api/keys", { name: "Mine", scopes: ["sales.read"] }))).toBe("feature_locked");
    // after a downgrade the key stops too
    const t = await moneyShop(url, staff, admin), k = await keyOf(ALL, t);
    expect((await call(k.key, "GET", "/sales")).status).toBe(200);
    await admin.query("update tenants set status = 'suspended' where id = $1", [t.tenantId]);
    expect((await call(k.key, "GET", "/sales")).body.error.code).toMatch(/tenant_locked|feature_locked/);
  });

  it("have a limit of their own", async () => {
    const made = await keyOf(["products.read"]), other = await keyOf(["products.read"]);
    const all = await Promise.all(Array.from({ length: 125 }, () => call(made.key, "GET", "/products?limit=1")));
    expect(all.filter((r) => r.status === 429)).toHaveLength(5);
    expect((await call(other.key, "GET", "/products?limit=1")).status).toBe(200);
  });
});

describe("the open API", () => {
  let key = "";
  beforeAll(async () => { key = (await keyOf(ALL, s, "Shop site")).key; });

  it("reads products, stock, customers and sales in pages, without what goods cost", async () => {
    const made = [];
    for (let i = 0; i < 3; i++) made.push(await s.stocked(5, { nameEn: `Open ${i}`, sku: `OPEN-${i}` }));
    const one = await call(key, "GET", "/products?limit=2"), two = await call(key, "GET", `/products?limit=2&cursor=${encodeURIComponent(one.body.nextCursor)}`);
    expect(one.body.items.map((p: any) => p.sku)).toEqual(["OPEN-2", "OPEN-1"]);
    expect(two.body.items[0].sku).toBe("OPEN-0");
    expect(one.body.items[0]).toMatchObject({ name: "Open 2", price: 15_000, active: true });
    expect(JSON.stringify(one.body)).not.toMatch(/cost/i);
    expect((await call(key, "GET", "/products?sku=open-1")).body.items).toHaveLength(1);
    const stock = (await call(key, "GET", `/stock?productId=${made[0].id}`)).body.items;
    expect(stock.find((l: any) => l.branchId === s.branch1)).toMatchObject({ sku: "OPEN-0", onHand: 5, reserved: 0, available: 5 });
    const since = new Date().toISOString();
    await wait(5);
    const c = await s.customer({ openingDue: 3_000, notes: "private note" });
    const changed = (await call(key, "GET", `/customers?updatedSince=${encodeURIComponent(since)}`)).body.items;
    expect(changed).toMatchObject([{ id: c.id, due: 3_000 }]);
    expect(JSON.stringify(changed)).not.toContain("private note");
    await s.ok(s.sell([s.line(made[0], 1)], { customerId: c.id }));
    const [sale] = (await call(key, "GET", "/sales?limit=1")).body.items;
    expect(sale).toMatchObject({ customerId: c.id, total: 15_000, lines: [{ name: "Open 0", qty: 1 }], payments: [{ method: "cash", amount: 15_000 }] });
    expect((await call(key, "GET", `/sales/${sale.id}`)).body.invoiceNo).toBe(sale.invoiceNo);
  });

  it("creates an order once, at the shop's own price", async () => {
    const p = await s.stocked(5, { price: 20_000 }), body = { shipTo: address, items: [{ productId: p.id, qty: 2 }], notes: "Ring first", tags: ["site"] }, idem = { "idempotency-key": newId() };
    expect((await fetch(`${url}/open/orders`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) })).status).toBe(400); // no Idempotency-Key
    const [a, b] = await Promise.all([call(key, "POST", "/orders", body, idem), call(key, "POST", "/orders", body, idem)]);
    expect([a.status, b.status].filter((x) => x === 201).length).toBeGreaterThan(0);
    const order = (a.status === 201 ? a : b).body;
    expect(order).toMatchObject({ status: "new", source: "other", subtotal: 40_000, deliveryCharge: 10_000, total: 50_000, cod: 50_000, items: [{ qty: 2, unitPrice: 20_000 }] });
    expect((await call(key, "POST", "/orders", body, idem)).body.id).toBe(order.id);
    expect((await call(key, "POST", "/orders", { ...body, notes: "other" }, idem)).body.error.code).toBe("idempotency_mismatch");
    expect((await call(key, "GET", "/orders?limit=100")).body.items.filter((o: any) => o.notes === "Ring first")).toHaveLength(1);
    expect(JSON.stringify(await s.ok(s.get(`/orders/${order.id}`)))).toContain("API: Shop site");
    expect((await call(key, "POST", "/orders", { ...body, items: [{ productId: newId(), qty: 1 }] })).body.error).toMatchObject({ code: "validation_failed", details: [{ path: "items.0.productId" }] });
    expect((await call(key, "POST", "/orders", { ...body, items: [{ productId: p.id, qty: 1, unitPrice: 18_000 }] })).body.items[0].unitPrice).toBe(18_000);
    expect((await call(key, "POST", "/orders", { ...body, items: [{ productId: p.id, qty: 1, unitPrice: 100 }] })).body.error.code).toBe("forbidden"); // below cost
    const log = await s.ok(s.get("/activity?area=orders&limit=5"));
    expect(log.items[0]).toMatchObject({ kind: "api", who: "Shop site", action: "order.create" });
  });

  it("takes the customer's own price list, still once", async () => {
    const p = await s.stocked(5, { price: 20_000 }), list = newId(), c = await s.customer({ phone: "01799000111" });
    await admin.query("insert into price_lists (id, tenant_id, name, name_bn, kind) values ($1, $2, 'Dealer', 'Dealer', 'wholesale')", [list, s.tenantId]);
    await admin.query("insert into price_list_items (tenant_id, price_list_id, product_id, price) values ($1, $2, $3, 17000)", [s.tenantId, list, p.id]);
    await admin.query("update customers set price_list_id = $1 where id = $2", [list, c.id]);
    const idem = { "idempotency-key": newId() }, body = { shipTo: { ...address, phone: "01799000111" }, items: [{ productId: p.id, qty: 1 }] };
    const r = await call(key, "POST", "/orders", body, idem);
    expect(r.body).toMatchObject({ customerId: c.id, items: [{ unitPrice: 17_000 }] });
    expect((await call(key, "POST", "/orders", body, idem)).body.id).toBe(r.body.id);
  });

  it("adds products and customers", async () => {
    const p = await call(key, "POST", "/products", { name: "From site", sku: "SITE-1", price: 9_900, category: "Site" });
    expect(p.status).toBe(201);
    expect(p.body).toMatchObject({ sku: "SITE-1", category: "Site", price: 9_900 });
    expect((await call(key, "POST", "/products", { name: "Again", sku: "site-1", price: 9_900 })).body.error.code).toBe("already_exists");
    const c = await call(key, "POST", "/customers", { name: "Site buyer", phone: "০১৭৯৯০০০২২২" });
    expect(c.body).toMatchObject({ phone: "+8801799000222", due: 0 });
  });

  it("keeps shops apart", async () => {
    const other = await moneyShop(url, staff, admin), theirs = await keyOf(ALL, other), p = await s.product();
    expect((await call(theirs.key, "GET", `/products/${p.id}`)).status).toBe(404);
    expect((await call(theirs.key, "GET", "/orders")).body.items).toEqual([]);
    expect((await call(theirs.key, "POST", "/orders", { shipTo: address, items: [{ productId: p.id, qty: 1 }] })).status).toBe(400);
  });

  it("is described", async () => {
    const doc = (await (await fetch(`${url}/docs/open`)).json()) as any;
    expect(Object.keys(doc.paths)).toHaveLength(9);
    expect(Object.keys(doc.paths).every((p) => p.startsWith("/api/v1/open/"))).toBe(true);
    expect(doc.paths["/api/v1/open/orders"].post.parameters.some((p: any) => p.name === "Idempotency-Key")).toBe(true);
    expect(doc.paths["/api/v1/open/orders"].get.parameters.map((p: any) => p.name)).toContain("status");
    expect(doc.paths["/api/v1/open/products/{id}"].get.responses["200"].content["application/json"].schema.properties.price).toBeDefined();
    expect(Object.keys(doc.components.securitySchemes)).toEqual(["shopApiKey"]);
  });
});

describe("webhooks", () => {
  let t: MoneyShop, secret = "", id = "";
  const local = (path: string) => admin.query("update webhook_endpoints set url = $1 where id = $2", [`${base}${path}`, id]);
  const got = async (path: string, n = 1) => { for (let i = 0; i < 80 && seen.filter((x) => x.path === path).length < n; i++) await wait(50); return seen.filter((x) => x.path === path); };
  const log = async () => (await t.ok(t.get(`/api/webhooks/${id}/deliveries`))).items as any[];
  beforeAll(async () => {
    t = await moneyShop(url, staff, admin);
    const made = await t.ok(t.post("/api/webhooks", { url: "https://example.com/hook", events: ["order.created", "order.status_changed", "sale.created", "stock.low", "product.updated"] }));
    ({ secret } = made); id = made.item.id;
    await local("/first");
  });

  it("refuses addresses that aren't public https", async () => {
    for (const bad of ["http://example.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://10.0.0.5/x", "https://[::1]/x", "https://169.254.169.254/latest", "https://db.internal/x", "https://user:pw@example.com/", "ftp://example.com"]) expect((await t.post("/api/webhooks", { url: bad, events: ["sale.created"] })).status, bad).toBe(400);
    expect((await t.ok(t.get("/api"))).endpoints[0]).not.toHaveProperty("secret");
    expect((await admin.query("select data from tenant_secrets where name = $1", [`webhook:${id}`])).rows[0].data).not.toContain(secret);
  });

  it("tells a sale, signed so it can be checked", async () => {
    const p = await t.stocked(10, { nameEn: "Hooked", reorderLevel: 8 });
    const sale = await t.ok(t.sell([t.line(p, 3)]));
    const all = await got("/first", 3), by = (e: string) => all.find((x) => x.headers["x-webhook-event"] === e)!;
    const msg = by("sale.created"), body = JSON.parse(msg.body), [, time, sig] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(msg.headers["x-webhook-signature"])!;
    expect(sig).toBe(createHmac("sha256", secret).update(`${time}.${msg.body}`).digest("hex"));
    expect(Math.abs(Date.now() / 1000 - Number(time))).toBeLessThan(60);
    expect(body).toMatchObject({ event: "sale.created", shop: t.slug, data: { id: sale.sale.id, lines: [{ name: "Hooked", qty: 3 }] } });
    expect(msg.headers["x-webhook-id"]).toBe(body.id);
    expect(msg.body).not.toMatch(/"cost"/);
    expect(JSON.parse(by("stock.low").body).data).toMatchObject({ id: p.id, onHand: 7, reorderLevel: 8 });
    expect(JSON.parse(by("product.updated").body).data.name).toBe("Hooked");
    await t.ok(t.sell([t.line(p, 1)]));
    await got("/first", 4);
    expect(seen.filter((x) => x.path === "/first" && x.headers["x-webhook-event"] === "stock.low")).toHaveLength(1); // told once, not at every sale
    expect((await log()).every((d) => d.status === "sent" && d.httpStatus === 200)).toBe(true);
  });

  it("tells an order and each step of it", async () => {
    await local("/orders");
    const p = await t.stocked(5), o = (await t.ok(t.post("/orders", { id: newId(), source: "facebook", branchId: t.branch1, shipTo: address, items: [t.line(p, 1)] }))).order;
    await t.ok(t.post(`/orders/${o.id}/confirm`));
    const all = (await got("/orders", 3)).map((x) => JSON.parse(x.body)).filter((x) => x.event.startsWith("order."));
    expect(all.map((x) => x.event).sort()).toEqual(["order.created", "order.status_changed"]);
    expect(all.find((x) => x.event === "order.status_changed").data).toMatchObject({ orderNo: o.orderNo, status: "confirmed", previousStatus: "new" });
  });

  it("nothing is told when the change is rolled back", async () => {
    await local("/rolled");
    const p = await t.stocked(1);
    await got("/rolled", 1);
    await wait(400);
    const before = (await log()).length;
    expect((await t.sell([t.line(p, 5)])).status).toBe(409);
    expect(await log()).toHaveLength(before);
  });

  it("has a test button, and says what went wrong", async () => {
    await local("/test");
    const test = () => t.ok(t.post(`/api/webhooks/${id}/test`));
    expect(await test()).toMatchObject({ event: "test", status: "sent", httpStatus: 200 });
    answer = 500;
    expect(await test()).toMatchObject({ status: "failed", httpStatus: 500, error: "It answered with 500." });
    answer = 302;
    expect(await test()).toMatchObject({ status: "failed", httpStatus: 302 });
    answer = 200;
    // A name that leads inside is refused at the moment of sending, whatever was checked when it was saved.
    await admin.query("update webhook_endpoints set url = 'https://localhost:8443/x' where id = $1", [id]);
    expect(await test()).toMatchObject({ status: "failed", error: "This address isn't on the public internet." });
    expect((await t.ok(t.get("/api"))).endpoints[0].failures).toBe(0); // tests don't count
  });

  it("tries again later, and switches a dead address off with a notice", async () => {
    await local("/dead");
    answer = 503;
    const p = await t.stocked(50);
    for (let i = 0; i < 5; i++) await t.ok(t.sell([t.line(p, 1)]));
    await got("/dead", 6);
    await wait(300);
    const waiting = (await log()).filter((d) => d.status === "waiting");
    expect(waiting.length).toBeGreaterThanOrEqual(5);
    expect(waiting[0]).toMatchObject({ tries: 1, httpStatus: 503 });
    const first = seen.find((x) => x.path === "/dead")!, hour = 3600_000;
    let now = Date.now();
    for (let i = 0; i < 9; i++) { now += 25 * hour; await hooks.send(t.tenantId, new Date(now)); }
    const tries = seen.filter((x) => x.path === "/dead" && x.headers["x-webhook-id"] === first.headers["x-webhook-id"]);
    expect(tries).toHaveLength(8);
    expect(new Set(tries.map((x) => x.body)).size).toBe(1); // every try sends the same
    expect((await t.ok(t.get("/api"))).endpoints[0]).toMatchObject({ active: false, offAt: expect.any(String) });
    expect((await t.ok(t.get("/notices"))).items.filter((n: any) => n.kind === "data")).toHaveLength(1);
    expect((await admin.query("select count(*)::int as n from audit_log where tenant_id = $1 and action = 'webhook.off'", [t.tenantId])).rows[0].n).toBe(1);
    const sent = seen.length;
    await t.ok(t.sell([t.line(p, 1)]));
    await wait(500);
    expect(seen).toHaveLength(sent); // off is off
    // Repaired: on again, and what failed is sent once more by hand.
    answer = 200;
    await t.ok(t.put(`/api/webhooks/${id}`, { url: "https://example.com/hook", events: ["sale.created"], active: true }));
    await local("/alive");
    const failed = (await log()).find((d) => d.status === "failed" && d.event === "sale.created")!;
    await t.ok(t.post(`/api/deliveries/${failed.id}/again`));
    expect(await got("/alive")).toHaveLength(1);
  });

  it("two workers send each thing once", async () => {
    await local("/twice");
    await admin.query("insert into webhook_deliveries (id, tenant_id, endpoint_id, event, meta) select gen_random_uuid(), $1, $2, 'test', '{}' from generate_series(1, 25)", [t.tenantId, id]);
    await Promise.all([hooks.send(t.tenantId), hooks.send(t.tenantId), hooks.sweep()]);
    await wait(300);
    const ids = seen.filter((x) => x.path === "/twice").map((x) => x.headers["x-webhook-id"]);
    expect(ids).toHaveLength(25);
    expect(new Set(ids).size).toBe(25);
  });

  it("a new secret replaces the old, removing takes everything along, other shops see nothing", async () => {
    const other = await moneyShop(url, staff, admin);
    for (const r of [await other.get(`/api/webhooks/${id}/deliveries`), await other.post(`/api/webhooks/${id}/test`), await other.post(`/api/webhooks/${id}/secret`)]) expect(r.status).toBe(404);
    expect((await t.ok(t.post(`/api/webhooks/${id}/secret`))).secret).not.toBe(secret);
    expect((await t.owner.send("DELETE", t.path(`/api/webhooks/${id}`))).status).toBe(204);
    expect((await t.ok(t.get("/api"))).endpoints).toEqual([]);
    expect((await admin.query("select count(*)::int as n from tenant_secrets where name = $1", [`webhook:${id}`])).rows[0].n).toBe(0);
  });
});
