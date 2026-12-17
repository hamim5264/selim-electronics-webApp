// H5: online orders from the first message to the invoice, and the stock they hold.
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { orderTools } from "./setup/courier.js";
import { connect, startApp } from "./setup/helpers.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { stockShop } from "./setup/stock.js";
import { tillShop, type Till } from "./setup/till.js";

let app: INestApplication;
let url: string;
let admin: pg.Client;
let staff: Client;
let s: Till;
let o: ReturnType<typeof orderTools>;
const reserved = async (productId: string, branchId = s.branch1) => (await s.level(productId, branchId)).reserved ?? 0;
const sale = async (id: string) => (await s.ok(s.get(`/sales/${id}`))).sale;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await tillShop(url, staff, admin);
  o = orderTools(s);
});
afterAll(async () => {
  await admin.end();
  await app.close();
});

describe("taking an order", () => {
  it("prices it on the server: zone charge, COD, customer, number", async () => {
    const p = await s.stocked(10);
    const { order, customer, stock } = await s.ok(o.take([s.line(p, 2)]));
    expect(order).toMatchObject({ status: "new", subtotal: 30_000, deliveryCharge: 10_000, total: 40_000, payment: { mode: "cod", codAmount: 40_000 }, shipment: null, booking: null, saleId: null });
    expect(order.orderNo).toMatch(/^ORD/);
    expect(customer.phone).toBe(`+88${order.shipTo.phone}`);
    expect(stock).toBeDefined();
    expect(await reserved(p.id)).toBe(0); // only a confirmed order holds stock
    expect((await o.take([{ productId: p.id, qty: 1, unitPrice: 14_000 }])).body.error.code).toBe("price_changed");
    expect((await o.take([s.line(p)], { total: 1 })).body.error.code).toBe("price_changed");
    expect((await o.take([s.line(p)], { advance: 5_000, method: "bkash" })).status).toBe(400); // an advance needs its TrxID
    const prepaid = (await s.ok(o.take([s.line(p)], { advance: 25_000, method: "bkash", trxId: "TRX1" }))).order;
    expect(prepaid.payment).toMatchObject({ mode: "prepaid", codAmount: 0, advance: 25_000 });
  });

  it("the same order sent again is the same order", async () => {
    const p = await s.stocked(5), b = o.body([s.line(p)], { confirm: true });
    const all = await Promise.all([1, 2, 3].map(() => s.post("/orders", b)));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(new Set(all.map((r) => r.body.order.orderNo)).size).toBe(1);
    expect(await reserved(p.id)).toBe(1);
  });

  it("reads a pasted message", async () => {
    const p = await s.product({ nameEn: "Rechargeable Fan Zeta" });
    const r = await s.ok(s.post("/orders/parse", { text: "Name: Karim\n01812345678\nMirpur, Dhaka\nRechargeable Fan Zeta 2 pcs" }));
    expect(JSON.stringify(r)).toContain("01812345678");
    expect(JSON.stringify(r)).toContain(p.id);
  });

  it("finds orders by number, phone, status and page", async () => {
    const p = await s.stocked(5);
    const { order } = await s.ok(o.take([s.line(p)]));
    for (const q of [order.orderNo, order.shipTo.phone]) expect((await s.ok(s.get(`/orders?q=${encodeURIComponent(q)}`))).items.map((x: any) => x.id)).toEqual([order.id]);
    const first = await s.ok(s.get("/orders?limit=2&status=new"));
    expect(first.items).toHaveLength(2);
    expect(first.summary.counts.new).toBeGreaterThan(2);
    const next = await s.ok(s.get(`/orders?limit=2&status=new&cursor=${first.nextCursor}`));
    expect(next.summary).toBeNull();
    expect(next.items[0].id).not.toBe(first.items[1].id);
  });

  it("is newest first whatever the ids are (the browser makes them), across pages", async () => {
    const p = await s.stocked(5), source = "whatsapp", made: string[] = [];
    for (const start of ["ffffffff", "00000000", "88888888"]) made.unshift((await s.ok(o.take([s.line(p)], { id: start + newId().slice(8), source }))).order.id);
    const got: string[] = [];
    for (let cursor = "", n = 0; n < 5; n++) {
      const page = await s.ok(s.get(`/orders?limit=1&source=${source}${cursor}`));
      got.push(...page.items.map((x: any) => x.id));
      if (!page.nextCursor) break;
      cursor = `&cursor=${encodeURIComponent(page.nextCursor)}`;
    }
    expect(got).toEqual(made);
  });
});

describe("reserved stock", () => {
  it("20 people confirming the last 5 at once: 5 get them", async () => {
    const p = await s.stocked(5);
    const ids = await Promise.all(Array.from({ length: 20 }, async () => (await s.ok(o.take([s.line(p)]))).order.id as string));
    const done = await Promise.all(ids.map((id) => o.act(id, "confirm")));
    expect(done.filter((r) => r.status === 200)).toHaveLength(5);
    expect(done.filter((r) => r.status !== 200).every((r) => r.body.error.code === "out_of_stock")).toBe(true);
    expect(await reserved(p.id)).toBe(5);
    // The counter and transfers can't take what is promised.
    expect((await s.sell([s.line(p)])).body.error.code).toBe("out_of_stock");
    const t = await s.ok(s.post("/transfers", { fromBranchId: s.branch1, toBranchId: s.branch2, lines: [{ productId: p.id, qty: 1 }] }));
    expect((await s.post(`/transfers/${t.id ?? t.transfer?.id}/send`)).status).toBeGreaterThanOrEqual(400);
    // Cancelling one frees one.
    const won = ids[done.findIndex((r) => r.status === 200)];
    await s.ok(o.act(won, "cancel", { reason: "Changed their mind" }));
    expect((await s.sell([s.line(p)])).status).toBe(201);
  });

  it("the counter and online orders racing for the same goods never oversell", async () => {
    const p = await s.stocked(6);
    const all = await Promise.all(Array.from({ length: 16 }, (_, i) => (i % 2 ? s.sell([s.line(p)]) : o.take([s.line(p)], { confirm: true }))));
    expect(all.filter((r) => r.status === 201)).toHaveLength(6);
    const l = await s.level(p.id);
    expect(l.onHand - l.reserved).toBe(0);
  });

  it("editing moves the promise; hold keeps it; another window's edit is refused", async () => {
    const p = await s.stocked(10), q = await s.stocked(10);
    const { order } = await s.ok(o.take([s.line(p, 4)], { confirm: true }));
    const edit = (seen: string, items: unknown[], more: object = {}) => s.put(`/orders/${order.id}`, { shipTo: order.shipTo, items, seen, ...more });
    const r = await s.ok(edit(order.updatedAt, [s.line(p, 1), s.line(q, 3)]));
    expect(r.order.total).toBe(15_000 * 4 + 10_000);
    expect([await reserved(p.id), await reserved(q.id)]).toEqual([1, 3]);
    expect((await edit(order.updatedAt, [s.line(p, 1)])).body.error.code).toBe("version_conflict");
    const held = (await s.ok(o.act(order.id, "hold", { note: "Waiting for a call" }))).order;
    expect(held).toMatchObject({ status: "on_hold", holdFrom: "confirmed" });
    expect(await reserved(q.id)).toBe(3);
    expect((await s.ok(o.act(order.id, "release"))).order.status).toBe("confirmed");
    await s.ok(o.act(order.id, "pack"));
    expect((await edit((await o.get(order.id)).updatedAt, [s.line(p, 1)])).status).toBe(400);
    expect((await s.ok(s.get("/stock/verify"))).ok).toBe(true);
  });

  it("serial numbers picked for an order can't be sold at the counter", async () => {
    const p = await s.stocked(2, { tracking: "serial", warrantyMonths: 12 }, { serials: [`A-${newId().slice(-6)}`, `B-${newId().slice(-6)}`] });
    const [x, y] = (await s.stock()).serials.filter((z: any) => z.productId === p.id).map((z: any) => z.id);
    const { order } = await s.ok(o.take([s.line(p)], { confirm: true }));
    expect((await o.act(order.id, "pack")).status).toBe(400);
    await s.ok(o.act(order.id, "pack", { serials: { 0: [x] } }));
    expect((await s.sell([s.line(p, 1, { serialIds: [x] })])).status).toBeGreaterThanOrEqual(400);
    expect((await s.sell([s.line(p, 1, { serialIds: [y] })])).status).toBe(201);
    const shipped = (await s.ok(o.act(order.id, "shipments", { courier: "manual", weightKg: 1, trackingCode: `S-${newId().slice(-8)}` }))).order;
    const done = await s.ok(o.status(shipped.id, "delivered"));
    expect(done.sale.lines[0].serialNos).toHaveLength(1);
    expect((await admin.query("select status, sale_id, warranty_until from serials where id = $1", [x])).rows[0]).toMatchObject({ status: "sold", sale_id: done.sale.id, warranty_until: expect.any(Date) });
  });
});

describe("delivery and its invoice", () => {
  it("COD: goods leave at shipping, the invoice comes at delivery, the courier owes the money", async () => {
    const p = await s.stocked(10);
    const order = await o.shipped([s.line(p, 2)]);
    expect(order).toMatchObject({ status: "shipped", saleId: null, shipment: { status: "booked", live: false, codAmount: 40_000 } });
    expect(await s.level(p.id)).toMatchObject({ onHand: 8, reserved: 0 });
    const { order: end, sale: inv } = await s.ok(o.status(order.id, "delivered"));
    expect(end).toMatchObject({ status: "delivered", invoiceNo: inv.invoiceNo, shipment: { collected: 40_000 } });
    expect(inv).toMatchObject({ total: 40_000, deliveryCharge: 10_000, orderId: order.id, registerId: "online", payments: [{ method: "cod", amount: 40_000 }] });
    expect((await o.status(order.id, "returning")).status).toBe(400);
    expect((await s.post(`/sales/${inv.id}/void`, { reason: "wrong" })).status).toBeGreaterThanOrEqual(400);
    expect((await s.verify()).ok).toBe(true);
  });

  it("prepaid: invoice at shipping; cancelling the booking brings the goods back and shipping again keeps the invoice", async () => {
    const p = await s.stocked(5);
    const order = await o.shipped([s.line(p)], { advance: 25_000, method: "bkash", trxId: "T9" });
    expect(order.saleId).toBeTruthy();
    const back = (await s.ok(o.status(order.id, "cancelled"))).order;
    expect(back).toMatchObject({ status: "packed", shipment: null });
    expect(await s.level(p.id)).toMatchObject({ onHand: 5, reserved: 1 });
    const again = (await s.ok(o.act(order.id, "shipments", { courier: "manual", weightKg: 1, trackingCode: `P-${newId().slice(-8)}` }))).order;
    expect(again.saleId).toBe(order.saleId);
    await s.ok(o.status(order.id, "cancelled"));
    const gone = (await s.ok(o.act(order.id, "cancel", { reason: "Customer cancelled" }))).order;
    expect(gone.status).toBe("cancelled");
    expect((await sale(order.saleId)).status).toBe("void");
    expect(await s.level(p.id)).toMatchObject({ onHand: 5, reserved: 0 });
  });

  it("a returned parcel: what is good goes back on the shelf, damaged goods are written down", async () => {
    const p = await s.stocked(10);
    const order = await o.shipped([s.line(p, 3)], { advance: 55_000, method: "nagad", trxId: "T10" });
    await s.ok(o.status(order.id, "returning"));
    await s.ok(o.status(order.id, "returned"));
    expect(await s.level(p.id)).toMatchObject({ onHand: 7 });
    expect((await o.act(order.id, "return", { lines: [{ good: 3, damaged: 1 }] })).status).toBe(400);
    await s.ok(o.act(order.id, "return", { lines: [{ good: 2, damaged: 1 }] }));
    expect((await s.level(p.id)).onHand).toBe(9);
    expect((await o.act(order.id, "return", { lines: [{ good: 2, damaged: 1 }] })).status).toBe(400);
    expect(await sale(order.saleId)).toMatchObject({ status: "returned" });
    expect((await s.verify()).ok).toBe(true);
  });
});

describe("limits, roles, tracking and jobs", () => {
  it("who may do what", async () => {
    const p = await s.stocked(5), { order } = await s.ok(o.take([s.line(p)]));
    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]), delivery = await memberClient(url, admin, s.tenantId, "role_delivery", [s.branch1]), far = await memberClient(url, admin, s.tenantId, "role_delivery", [s.branch2]);
    expect((await cashier.get(s.path(`/orders/${order.id}`))).status).toBe(200);
    expect((await o.act(order.id, "confirm", {}, cashier)).status).toBe(403);
    expect((await o.act(order.id, "confirm", {}, far)).status).toBe(404);
    expect((await o.act(order.id, "confirm", {}, delivery)).status).toBe(200);
    expect((await delivery.send("PUT", s.path("/couriers/steadfast"), { fields: {} })).status).toBe(403);
    // A lower price needs the right to give it.
    expect((await o.take([{ ...s.line(p), unitPrice: 5_000, priceOverride: true } as never], {}, delivery)).status).toBe(403);
  });

  it("counts this month's orders against the plan, and another shop can't see them", async () => {
    const small = await stockShop(url, staff, admin, "plan_starter"), t = orderTools(small), p = await small.product({ trackStock: false });
    const max = 2;
    expect((await staff.post(`/platform/tenants/${small.tenantId}/overrides`, { kind: "limit", key: "limit.orders_month", value: max, reason: "test" })).status).toBe(204);
    const all = await Promise.all([1, 2, 3, 4].map(() => t.take([{ productId: p.id, qty: 1, unitPrice: p.price }])));
    expect(all.filter((r) => r.status === 201)).toHaveLength(max);
    expect(all.filter((r) => r.status !== 201).every((r) => r.body.error.code === "limit_reached")).toBe(true);
    const id = all.find((r) => r.status === 201)!.body.order.id;
    expect((await s.get(`/orders/${id}`)).status).toBe(404);
  });

  it("tells open screens about a new order, with ids only", async () => {
    const p = await s.stocked(5), stop = new AbortController();
    const res = await fetch(`${url}/t/${s.slug}/live`, { headers: { authorization: `Bearer ${s.owner.token}` }, signal: stop.signal });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body!.getReader(), made = s.ok(o.take([s.line(p)]));
    let text = "";
    while (!text.includes("order.created")) text += new TextDecoder().decode((await reader.read()).value);
    const { order } = await made;
    expect(text).toContain(order.id);
    expect(text).not.toContain(order.shipTo.phone);
    stop.abort();
    expect((await fetch(`${url}/t/${s.slug}/live`)).status).toBe(401);
  });

  it("cancels what nobody confirmed, and the reserved stock always matches the orders", async () => {
    const p = await s.stocked(5);
    const { order } = await s.ok(o.take([s.line(p)])), { order: kept } = await s.ok(o.take([s.line(p)], { confirm: true }));
    await admin.query("update orders set created_at = now() - interval '8 days' where id = any($1)", [[order.id, kept.id]]);
    const jobs = app.get(ShopJobs);
    expect(await jobs.autoCancel()).toBe(1);
    expect(await o.get(order.id)).toMatchObject({ status: "cancelled", cancelReason: "Not confirmed within 7 days" });
    expect((await o.get(kept.id)).status).toBe("confirmed");
    expect((await jobs.verifyLedgers()).wrong).not.toContain(s.tenantId);
    await admin.query("update stock_levels set reserved = reserved + 1 where product_id = $1", [p.id]);
    expect((await jobs.verifyLedgers()).wrong).toContain(s.tenantId);
    await admin.query("update stock_levels set reserved = reserved - 1 where product_id = $1", [p.id]);
  });

  it("COD risk: own returns, the blocklist, and other shops' counts without their names", async () => {
    const p = await s.stocked(10), phone = o.phone(), to = { shipTo: o.shipTo({ phone }) };
    const order = await o.shipped([s.line(p)], to);
    await s.ok(o.status(order.id, "returning"));
    await s.ok(o.status(order.id, "returned"));
    const risk = async (c: Till) => c.ok(c.get(`/orders/risk?phone=${phone}`));
    expect(await risk(s)).toMatchObject({ returned: 1, level: "high", source: "shop" });
    const other = await tillShop(url, staff, admin);
    expect(await risk(other)).toMatchObject({ returned: 1, source: "network" });
    const raw = JSON.stringify((await admin.query("select * from risk_phone_stats")).rows);
    expect(raw).not.toContain(phone.slice(1));
    const clean = o.phone();
    await s.ok(s.post("/delivery/blocklist", { phone: clean, reason: "Refuses parcels" }));
    expect((await s.ok(s.get(`/orders/risk?phone=${clean}`)))).toMatchObject({ blocked: true, level: "high" });
  });
});
