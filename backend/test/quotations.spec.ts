// Quotations (a price offer that becomes exactly one sale) and delivery challans.
import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { approvedShop, memberClient, staffClient, type Client } from "./setup/shop.js";

const day = (on = 0) => new Date(Date.now() + 6 * 3_600_000 + on * 86_400_000).toISOString().slice(0, 10);
let app: NestExpressApplication, url: string, admin: pg.Client, staff: Client, s: MoneyShop, cashier: Client & { memberId: string };
beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await moneyShop(url, staff, admin);
  cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
});
afterAll(async () => {
  await admin.end();
  await app.close();
});

type P = { id: string; price: number };
const quote = (lines: object[], total: number, more: object = {}, c: Client = s.owner) => s.post("/quotations", { branchId: s.branch1, name: "Rahim Traders", phone: "01711000000", validUntil: day(7), lines, total, ...more }, newId(), c);
const qline = (p: P, qty = 1, more: object = {}) => ({ productId: p.id, qty, unitPrice: p.price, ...more });
const move = (id: string, to: string, c: Client = s.owner) => s.post(`/quotations/${id}/status`, { to }, newId(), c);
const one = (id: string) => s.ok(s.get(`/quotations/${id}`));
const reason = (r: { body: any }) => r.body.error?.details?.reason;

describe("quotations", () => {
  it("draft → sent → accepted → sold at the quoted price, although the price went up", async () => {
    const p = await s.stocked(10, { price: 20_000, vatRate: 15, priceIncludesVat: true });
    const q = await s.ok(quote([qline(p, 3, { unitPrice: 19_500, discount: { kind: "fixed", value: 1_500 } })], 57_000, { terms: "Delivery in 3 days" }));
    expect(q).toMatchObject({ status: "draft", subtotal: 58_500, discountTotal: 1_500, total: 57_000, sale: null });
    expect(q.number).toMatch(/QT/);
    expect(q.vatTotal).toBe(Math.round((57_000 * 15) / 115));
    expect((await s.ok(move(q.id, "sent"))).status).toBe("sent");
    expect((await s.ok(move(q.id, "accepted"))).status).toBe("accepted");
    expect(codeOf(await s.put(`/quotations/${q.id}`, { branchId: s.branch1, name: "X", validUntil: day(7), lines: [qline(p)], total: 20_000 }))).toBe("version_conflict");
    const full = (await s.ok(s.get(`/products/${p.id}`)).catch(() => null))?.product ?? null;
    await admin.query("update products set price = 25000 where id = $1", [p.id]);
    expect(full === null || full.price === 20_000).toBe(true);
    const line = { productId: p.id, qty: 3, unitPrice: 19_500, discount: { kind: "fixed", value: 1_500 } };
    expect(codeOf(await s.sell([line], { total: 57_000 }))).toBe("price_changed");
    expect(reason(await s.sell([{ ...line, qty: 2 }], { total: 37_500, quotationId: q.id }))).toBe("quote_changed");
    const { sale } = await s.ok(s.sell([line], { total: 57_000, quotationId: q.id }));
    expect(sale).toMatchObject({ total: 57_000, vatTotal: q.vatTotal });
    expect(await one(q.id)).toMatchObject({ status: "converted", sale: { id: sale.id, invoiceNo: sale.invoiceNo, void: false } });
    expect((await s.ok(s.get(`/sales/${sale.id}`))).quotation).toEqual({ id: q.id, number: q.number });
    expect((await s.level(p.id)).onHand).toBe(7);
    expect(codeOf(await s.sell([line], { total: 57_000, quotationId: q.id }))).toBe("version_conflict");
    // a cancelled sale gives it back
    await s.ok(s.post(`/sales/${sale.id}/void`, { reason: "Wrong customer", sessionId: s.session1 }));
    expect((await one(q.id)).status).toBe("accepted");
    await s.ok(s.sell([line], { total: 57_000, quotationId: q.id }));
  });

  it("two tills sell it at once: one sale. The stock has to be there", async () => {
    const p = await s.stocked(5, { price: 10_000, vatRate: 0 }), q = await s.ok(quote([qline(p, 2)], 20_000));
    const r = await Promise.all([1, 2, 3].map(() => s.sell([s.line(p, 2)], { quotationId: q.id })));
    expect(r.map((x) => x.status).sort()).toEqual([201, 409, 409]);
    expect((await s.level(p.id)).onHand).toBe(3);
    const big = await s.ok(quote([qline(p, 4)], 40_000));
    expect(codeOf(await s.sell([s.line(p, 4)], { quotationId: big.id }))).toBe("out_of_stock");
    expect((await one(big.id)).status).toBe("draft");
  });

  it("not valid any more, refused, another branch or another customer: no quoted price", async () => {
    const p = await s.stocked(10, { price: 10_000, vatRate: 0 }), c = await s.customer(), q = await s.ok(quote([qline(p)], 10_000, { customerId: c.id }));
    expect(reason(await s.sell([s.line(p)], { quotationId: q.id }))).toBe("quote_customer");
    expect(reason(await s.sell([s.line(p)], { quotationId: q.id, customerId: c.id, branchId: s.branch2, registerId: s.register2, sessionId: s.session2 }))).toBe("quote_branch");
    await admin.query("update quotations set valid_until = current_date - 2 where id = $1", [q.id]);
    expect((await one(q.id)).status).toBe("expired");
    expect((await s.ok(s.get("/quotations?status=expired"))).items.map((x: any) => x.id)).toContain(q.id);
    expect(reason(await s.sell([s.line(p)], { quotationId: q.id, customerId: c.id }))).toBe("quote_expired");
    const no = await s.ok(quote([qline(p)], 10_000));
    await s.ok(move(no.id, "refused"));
    expect(reason(await s.sell([s.line(p)], { quotationId: no.id }))).toBe("quote_refused");
    expect((await quote([qline(p)], 10_000, { validUntil: day(-1) })).status).toBe(400);
    expect(codeOf(await quote([qline(p)], 9_000))).toBe("price_changed");
  });

  it("a free-text line needs its product before it can be sold", async () => {
    const p = await s.stocked(5, { price: 12_000, vatRate: 0 });
    const q = await s.ok(quote([{ name: "Special cable", qty: 2, unitPrice: 11_000 }], 22_000));
    expect(q.lines[0]).toMatchObject({ productId: null, name: "Special cable", total: 22_000 });
    const line = { productId: p.id, qty: 2, unitPrice: 11_000 };
    expect(reason(await s.sell([line], { quotationId: q.id }))).toBe("quote_free_text");
    await s.ok(s.put(`/quotations/${q.id}/lines/0/product`, { productId: p.id }));
    await s.ok(s.sell([line], { quotationId: q.id }));
  });

  it("a cashier quotes within their discount; more needs a manager, and then sells it without asking again", async () => {
    const p = await s.stocked(5, { price: 100_000, vatRate: 0, cost: 10_000 }), deal = { discount: { kind: "pct", value: 40 } };
    expect((await quote([qline(p)], 100_000, {}, cashier)).status).toBe(201);
    expect(codeOf(await quote([qline(p, 1, deal)], 60_000, {}, cashier))).toBe("approval_required");
    const manager = await memberClient(url, admin, s.tenantId, "role_manager");
    await s.ok(manager.send("PUT", s.path("/me/pin"), { pin: "482913", password: "a-strong-pass-1" }).then(async (r) => (r.status < 300 ? r : manager.send("POST", s.path("/me/pin"), { pin: "482913", password: "a-strong-pass-1" }))));
    const ok = await s.ok(s.post("/approvals", { pin: "482913", permission: "sales.discount.above_limit", reason: "Big buyer" }, newId(), cashier));
    const q = await s.ok(quote([qline(p, 1, deal)], 60_000, { approvalIds: [ok.id] }, cashier));
    expect(q.approvedBy).toBeTruthy();
    const { sale } = await s.ok(s.sell([s.line(p, 1, deal)], { total: 60_000, quotationId: q.id }, cashier));
    expect(sale.approvedBy).toBe(q.approvedBy);
    // somebody else's quotation isn't theirs to change
    const mine = await s.ok(quote([qline(p)], 100_000));
    expect((await s.owner.get(s.path(`/quotations/${mine.id}`))).status).toBe(200);
    expect((await cashier.send("PUT", s.path(`/quotations/${mine.id}`), { branchId: s.branch1, name: "X", validUntil: day(3), lines: [qline(p)], total: 100_000 }, { "idempotency-key": newId() })).status).toBe(403);
  });

  it("the same press twice makes one; other shops and small plans get nothing", async () => {
    const p = await s.stocked(5, { vatRate: 0 }), key = newId(), body = { branchId: s.branch1, name: "Once", validUntil: day(2), lines: [qline(p)], total: 15_000 };
    const [a, b] = [await s.post("/quotations", body, key), await s.post("/quotations", body, key)];
    expect(b.body.id).toBe(a.body.id);
    const other = await approvedShop(url, staff, "plan_enterprise");
    expect((await other.owner.get(`/t/${other.slug}/quotations/${a.body.id}`)).status).toBe(404);
    const small = await approvedShop(url, staff, "plan_lite");
    expect(codeOf(await small.owner.send("POST", `/t/${small.slug}/quotations`, body, { "idempotency-key": newId() }))).toBe("feature_locked");
  });
});

describe("challans", () => {
  const send = (body: object, c: Client = s.owner) => s.post("/challans", { name: "Rahim", address: "12 Mirpur Road, Dhaka", ...body }, newId(), c);

  it("part by part, never more than was sold, also from two counters at once", async () => {
    const p = await s.stocked(20, { vatRate: 0 }), { sale } = await s.ok(s.sell([s.line(p, 10)]));
    const c = await s.ok(send({ saleId: sale.id, vehicle: "DM-11", driver: "Kalam", lines: [{ pos: 0, qty: 4 }] }));
    expect(c).toMatchObject({ from: sale.invoiceNo, lines: [{ name: "Bulb", qty: 4 }] });
    expect(JSON.stringify(c)).not.toMatch(/price|total/i);
    const r = await Promise.all([1, 2].map(() => send({ saleId: sale.id, lines: [{ pos: 0, qty: 5 }] })));
    expect(r.map((x) => x.status).sort()).toEqual([201, 400]);
    const src = () => s.ok(s.get(`/challans/source?saleId=${sale.id}`));
    expect((await src()).lines[0]).toMatchObject({ qty: 10, delivered: 9, left: 1 });
    await s.ok(s.post(`/challans/${c.id}/cancel`, { reason: "Truck broke down" }));
    expect((await src()).lines[0].left).toBe(5);
    await s.ok(s.post(`/sales/${sale.id}/returns`, { lines: [{ index: 0, qty: 2, restock: true }], refunds: [{ method: "cash", amount: 30_000 }], reason: "Returned", sessionId: s.session1 }));
    expect((await src()).lines[0].left).toBe(3);
    expect((await s.level(p.id)).onHand).toBe(12); // the paper moves no stock
  });

  it("what went out on an accepted quotation counts for its sale too", async () => {
    const p = await s.stocked(10, { vatRate: 0 }), q = await s.ok(quote([qline(p, 4)], 60_000, { address: "Uttara, Dhaka" }));
    expect(reason(await send({ quotationId: q.id, lines: [{ pos: 0, qty: 1 }] }))).toBe("not_accepted");
    await s.ok(move(q.id, "accepted"));
    await s.ok(send({ quotationId: q.id, lines: [{ pos: 0, qty: 3 }] }));
    const { sale } = await s.ok(s.sell([s.line(p, 4)], { quotationId: q.id }));
    const src = await s.ok(s.get(`/challans/source?saleId=${sale.id}`));
    expect(src).toMatchObject({ name: "Rahim Traders", address: "Uttara, Dhaka", lines: [{ delivered: 3, left: 1 }] });
    expect((await send({ saleId: sale.id, lines: [{ pos: 0, qty: 2 }] })).status).toBe(400);
    expect((await s.ok(send({ quotationId: q.id, lines: [{ pos: 0, qty: 1 }] }))).saleId).toBe(sale.id);
  });

  it("only at the own branch", async () => {
    const p = await s.stocked(5, { vatRate: 0 });
    await s.ok(s.grn(p.id, 5, 10_000, {}, [], s.branch2));
    const { sale } = await s.ok(s.sell([s.line(p)], { branchId: s.branch2, registerId: s.register2, sessionId: s.session2 }));
    expect((await send({ saleId: sale.id, lines: [{ pos: 0, qty: 1 }] }, cashier)).status).toBe(404);
  });
});
