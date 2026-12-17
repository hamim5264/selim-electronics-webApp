// What H4 adds to a sale: credit, gift cards, points, offers and coupons, and giving them back (H4).
import type { NestExpressApplication } from "@nestjs/platform-express";
import { priceItems, type Promotion } from "@devengine/core/promotions";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { connect, startApp } from "./setup/helpers.js";
import { codeOf, moneyShop, type MoneyShop } from "./setup/money.js";
import { stockShop } from "./setup/stock.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";

let app: NestExpressApplication, url: string, admin: pg.Client, staff: Client, s: MoneyShop, cashier: Client & { userId: string }, jobs: ShopJobs;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  s = await moneyShop(url, staff, admin);
  cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
  const manager = await memberClient(url, admin, s.tenantId, "role_manager");
  await manager.send("PUT", s.path("/me/pin"), { pin: "4821" });
  jobs = app.get(ShopJobs, { strict: false });
});
afterAll(async () => {
  expect((await jobs.verifyLedgers()).wrong).not.toContain(s.tenantId);
  await admin.end();
  await app.close();
});
const pay = (method: string, amount: number, more: object = {}) => ({ method, amount, ...more });

describe("selling on credit", () => {
  it("writes the khata with the sale; the void and the return take it back", async () => {
    const p = await s.stocked(10), c = await s.customer();
    const r = await s.ok(s.sell([s.line(p, 2)], { customerId: c.id, payments: [pay("cash", 10_000), pay("khata", 20_000)] }));
    expect(r.customer).toMatchObject({ id: c.id, due: 20_000 });
    expect((await s.ledger(c.id))[0]).toMatchObject({ kind: "gave", amount: 20_000, refType: "sale", refId: r.sale.id });
    expect((await s.post(`/khata/${(await s.ledger(c.id))[0].id}/reverse`, { reason: "By hand" })).body.error.message).toMatch(/void or return/);
    const back = await s.ok(s.post(`/sales/${r.sale.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "Broken", refunds: [pay("khata", 15_000)] }));
    expect(back.customer.due).toBe(5_000);
    const b = await s.ok(s.sell([s.line(p)], { customerId: c.id, payments: [pay("khata", 15_000)] }));
    const v = await s.ok(s.post(`/sales/${b.sale.id}/void`, { reason: "Wrong item" }));
    expect(v.customer.due).toBe(5_000);
    expect((await s.sell([s.line(p)], { payments: [pay("khata", 15_000)] })).body.error.message).toMatch(/needs a customer/);
  });

  it("over the limit needs a manager's PIN, also when ten tills try at once", async () => {
    const p = await s.stocked(30), c = await s.customer({ creditLimit: 40_000 });
    const credit = (more: object = {}) => s.sell([s.line(p)], { customerId: c.id, payments: [pay("khata", 15_000)], ...more }, cashier);
    const all = await Promise.all(Array.from({ length: 10 }, () => credit()));
    expect(all.filter((r) => r.status === 201)).toHaveLength(2);
    const no = all.find((r) => r.status !== 201)!;
    expect([no.status, codeOf(no), no.body.error.details]).toEqual([409, "credit_limit", { permission: "sales.credit.above_limit", due: 30_000, limit: 40_000 }]);
    const ok = await s.ok(s.post("/approvals", { permission: "sales.credit.above_limit", pin: "4821" }, newId(), cashier));
    const done = await s.ok(credit({ approvalIds: [ok.id] }));
    expect(done).toMatchObject({ sale: { approvedBy: "Test manager" }, customer: { due: 45_000 } });
    expect((await credit({ approvalIds: [ok.id] })).status).toBe(409); // once
  });

  it("a sale without a connection is kept and flagged when it goes over; cards and points are refused", async () => {
    const p = await s.stocked(5), c = await s.customer({ creditLimit: 10_000 });
    const offline = { receiptNo: "R1-0001", soldAt: new Date(Date.now() - 60_000).toISOString(), cashierId: cashier.userId, rounding: 1 };
    const r = await s.ok(s.sell([s.line(p)], { customerId: c.id, payments: [pay("khata", 15_000)], offline }));
    expect(r).toMatchObject({ sale: { flags: ["credit_limit"] }, customer: { due: 15_000 } });
    const g = await s.card(20_000);
    expect((await s.sell([s.line(p)], { payments: [pay("gift_card", 15_000, { giftCardId: g.id })], offline: { ...offline, receiptNo: "R1-0002" } })).body.error.message).toMatch(/connection/);
  });
});

describe("gift cards", () => {
  it("20 parallel sales on one card never take it below zero", async () => {
    const p = await s.stocked(40), g = await s.card(50_000);
    const r = await Promise.all(Array.from({ length: 20 }, () => s.sell([s.line(p)], { payments: [pay("gift_card", 15_000, { giftCardId: g.id })] })));
    expect(r.filter((x) => x.status === 201)).toHaveLength(3);
    expect((await s.cardNow(g.code)).balance).toBe(5_000);
    expect((await s.level(p.id)).onHand).toBe(37);
  });

  it("selling a card is cash in the drawer, not a sale; refunds go back to the card, never more than it paid", async () => {
    const before = await s.summary(), cards = async () => (await s.ok(s.get("/gift-cards"))).totals, was = await cards();
    const p = await s.stocked(5), g = await s.card(20_000);
    expect((await s.summary()).expected - before.expected).toBe(20_000);
    const r = await s.ok(s.sell([s.line(p, 2)], { payments: [pay("cash", 12_000), pay("gift_card", 18_000, { giftCardId: g.id })] }));
    expect(r.sale.payments).toContainEqual({ method: "gift_card", amount: 18_000, giftCardId: g.id });
    expect(await cards()).toEqual({ active: was.active + 1, sold: was.sold + 20_000, spent: was.spent + 18_000 });
    const give = (refunds: object[], qty = 2) => s.post(`/sales/${r.sale.id}/returns`, { lines: [{ index: 0, qty, restock: true }], reason: "Broken", refunds, sessionId: s.session1 });
    expect((await give([pay("gift_card", 30_000)])).body.error.message).toMatch(/more than the gift card paid/);
    await s.ok(give([pay("gift_card", 15_000)], 1));
    expect((await give([pay("gift_card", 15_000)], 1)).status).toBe(400); // only 3 000 of it is left
    await s.ok(give([pay("gift_card", 3_000), pay("cash", 12_000)], 1));
    expect((await s.cardNow(g.code)).balance).toBe(20_000);
  });

  it("the cashier can look a card up but not issue one; top-ups, voids and wrong codes", async () => {
    const g = await s.card(10_000);
    const look = (code: string) => cashier.send("POST", s.path("/gift-cards/lookup"), { code });
    expect((await look(g.code.toLowerCase().replaceAll("-", " "))).body).toMatchObject({ id: g.id, balance: 10_000 });
    expect((await look("GC-AAAA-AAAA")).status).toBe(404);
    expect((await cashier.send("POST", s.path("/gift-cards"), {}, { "idempotency-key": newId() })).status).toBe(403);
    expect((await s.ok(s.post(`/gift-cards/${g.id}/topup`, { amount: 10_000, method: "bkash", trxId: "T1", branchId: s.branch1 }))).card.balance).toBe(20_000);
    expect((await s.ok(s.post(`/gift-cards/${g.id}/void`, { reason: "Lost card" }))).card).toMatchObject({ status: "void", balance: 0 });
    const p = await s.stocked(1);
    expect((await s.sell([s.line(p)], { payments: [pay("gift_card", 15_000, { giftCardId: g.id })] })).body.error.message).toMatch(/cancelled/);
  });

  it("store credit: one card per customer, made by a return, spent like any card", async () => {
    const p = await s.stocked(6), c = await s.customer();
    const sale = async () => (await s.ok(s.sell([s.line(p)], { customerId: c.id }))).sale;
    const [a, b] = [await sale(), await sale()];
    const give = (id: string) => s.post(`/sales/${id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "Too big", refunds: [pay("store_credit", 15_000)] });
    const [x, y] = await Promise.all([give(a.id), give(b.id)]);
    expect([x.status, y.status]).toEqual([201, 201]);
    expect(x.body.storeCredit.id).toBe(y.body.storeCredit.id);
    const card = (await s.ok(s.get(`/customers/${c.id}`))).cards;
    expect(card).toMatchObject([{ kind: "store_credit", balance: 30_000 }]);
    await s.ok(s.sell([s.line(p, 2)], { customerId: c.id, payments: [pay("gift_card", 30_000, { giftCardId: card[0].id })] }));
    expect((await s.cardNow(card[0].code)).balance).toBe(0);
    const walkIn = (await s.ok(s.sell([s.line(p)]))).sale;
    expect((await give(walkIn.id)).body.error.message).toMatch(/needs the sale's customer/);
  });

  it("a card past its date expires at night, and no longer counts as owed", async () => {
    const g = await s.card(10_000, { expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
    await admin.query("update gift_cards set expires_at = now() - interval '1 hour' where id = $1", [g.id]);
    await jobs.expireRewards();
    const d = await s.ok(s.get(`/gift-cards/${g.code}`));
    expect(d).toMatchObject({ card: { balance: 0 }, txns: [{ kind: "expire", amount: -10_000 }, { kind: "issue" }] });
  });
});

describe("points", () => {
  it("are earned, spent, given back and taken back, and never go below zero", async () => {
    await s.loyalty({ earnPer100: 2 });
    const p = await s.stocked(60, { price: 100_000, cost: 50_000 }), c = await s.customer();
    const a = await s.ok(s.sell([s.line(p, 2)], { customerId: c.id }));
    expect(a).toMatchObject({ sale: { loyalty: { earned: 40, redeemed: 0 } }, customer: { points: 40 } });
    expect((await s.sell([s.line(p)], { customerId: c.id, payments: [pay("loyalty", 500), pay("cash", 99_500)] })).body.error.message).toMatch(/at least 10/);
    const r = await Promise.all(Array.from({ length: 6 }, () => s.sell([s.line(p)], { customerId: c.id, payments: [pay("loyalty", 3_000), pay("cash", 97_000)] })));
    const won = r.filter((x) => x.status === 201); // each spends 30 and earns 18 back
    expect(won.length).toBeGreaterThanOrEqual(1);
    expect((await s.balance(c.id)).points).toBe(40 - won.length * 12);
    expect(await s.ok(s.get("/loyalty"))).toMatchObject({ month: { earned: 40 + won.length * 18, redeemed: won.length * 30 } });
    const b = won[0].body.sale;
    const before = (await s.balance(c.id)).points;
    const back = await s.ok(s.post(`/sales/${b.id}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "Broken", refunds: [pay("loyalty", 3_000), pay("cash", 97_000)], sessionId: s.session1 }));
    expect([back.ret.pointsReversed, back.customer.points]).toEqual([18, before + 30 - 18]);
    const n = (await s.balance(c.id)).points;
    const v = await s.ok(s.post(`/sales/${a.sale.id}/void`, { reason: "Wrong customer", sessionId: s.session1 }));
    expect(v.customer.points).toBe(Math.max(0, n - 40));
    const adj = (points: number) => s.post("/loyalty/adjust", { customerId: c.id, points, note: "Sorry" });
    expect((await adj(-100_000)).status).toBe(400);
    expect((await s.ok(adj(15))).points).toBe(v.customer.points + 15);
    await s.loyalty({ enabled: false });
  });

  it("expire oldest first", async () => {
    await s.loyalty({ expiryMonths: 6 });
    const c = await s.customer();
    const give = (points: number) => s.ok(s.post("/loyalty/adjust", { customerId: c.id, points, note: "Test points" }));
    await give(100);
    await admin.query("update loyalty_txns set at = now() - interval '7 months' where customer_id = $1", [c.id]);
    await give(-30);
    await give(50);
    await jobs.expireRewards();
    expect((await s.balance(c.id)).points).toBe(50);
    await jobs.expireRewards();
    expect((await s.balance(c.id)).points).toBe(50);
    await s.loyalty({ enabled: false });
  });
});

describe("offers and coupons", () => {
  let t: MoneyShop;
  beforeAll(async () => {
    t = await moneyShop(url, staff, admin);
  });
  const off = async () => {
    for (const p of await t.ok(t.get("/promotions"))) if (p.active) await t.ok(t.post(`/promotions/${p.id}/state`, { active: false }));
  };

  it("the server gives what the engine in packages/core gives, for every kind of offer, and the preview says the same", async () => {
    const a = await t.stocked(50, { price: 20_000 }), b = await t.stocked(50, { price: 9_900, vatRate: 15 });
    const cart = [t.line(a, 3), t.line(b, 2)];
    const kinds: Partial<Promotion>[] = [
      { type: "percent_off", value: 10 }, { type: "amount_off", value: 1_500, scope: { productIds: [a.id] } }, { type: "amount_off", applyTo: "order", value: 7_777 },
      { type: "bxgy", value: 0, buyQty: 2, getQty: 1, getPercentOff: 100 }, { type: "bundle_price", value: 25_000, bundleQty: 2 }, { type: "tiered", value: 0, tiers: [{ minAmount: 10_000, pct: 5 }, { minAmount: 50_000, pct: 12 }] },
    ];
    for (const k of kinds) {
      const offer = await t.offer({ ...k, allowBelowMin: true });
      const items = cart.map((l) => { const p = l.productId === a.id ? a : b; return { productId: p.id, qty: l.qty, unitPrice: l.unitPrice, vatRate: p.vatRate, sdRate: 0, priceIncludesVat: true }; });
      const want = priceItems(items, undefined, { rounding: true, step: 1 }, { promotions: [offer], redemptions: [], now: new Date(), channel: "pos", enabled: { rules: true, coupons: true, groups: true } });
      expect(want.promos, k.type).toHaveLength(1);
      const preview = await t.ok(t.post("/promotions/preview", { lines: cart.map(({ productId, qty, unitPrice }) => ({ productId, qty, unitPrice })) }));
      expect(preview, k.type).toMatchObject({ total: want.total, promotions: want.promos, perLine: want.lines.map((l) => l.promoDiscount) });
      expect((await t.sell(cart)).body.error, k.type).toMatchObject({ code: "price_changed", details: { total: want.total } });
      const r = await t.ok(t.sell(cart, { total: want.total }));
      expect(r.sale, k.type).toMatchObject({ total: want.total, promotions: want.promos, discountTotal: want.discountTotal });
      expect((await t.ok(t.get("/promotions"))).find((x: any) => x.id === offer.id)).toMatchObject({ used: 1, given: want.promos[0].amount, month: { used: 1, given: want.promos[0].amount } });
      await off();
    }
  });

  it("a coupon's last uses go to as many sales as there are, and a void gives one back", async () => {
    const p = await t.stocked(40);
    const offer = await t.offer({ couponCode: "save 10", usageLimit: 3 });
    expect(offer.couponCode).toBe("SAVE10");
    const total = 13_500;
    const buy = (more: object = {}) => t.sell([t.line(p)], { couponCode: "save10", total, ...more });
    const r = await Promise.all(Array.from({ length: 12 }, () => buy()));
    const ok = r.filter((x) => x.status === 201);
    expect(ok).toHaveLength(3);
    expect(r.find((x) => x.status !== 201)!.body.error.message).toMatch(/Usage limit/);
    await t.ok(t.post(`/sales/${ok[0].body.sale.id}/void`, { reason: "Wrong item", sessionId: t.session1 }));
    expect((await buy()).status).toBe(201);
    expect((await t.sell([t.line(p)], { couponCode: "NOPE" })).body.error.message).toMatch(/No offer uses this code/);
    expect((await t.post("/promotions", { name: "Copy", type: "percent_off", value: 5, scope: { all: true }, channels: ["pos"], startsAt: new Date().toISOString(), stackable: false, active: true, couponCode: "SAVE10" })).body.error.message).toMatch(/already/);
    await off();
  });

  it("once per customer, only for a group, and the group's own price list and discount", async () => {
    const p = await t.stocked(40);
    const list = await t.ok(t.post("/price-lists", { name: "Trade", kind: "custom", prices: { [p.id]: 14_000 } }));
    const group = await t.ok(t.post("/customer-groups", { name: "Dealers", priceListId: list.id, discountPct: 10 }));
    const c = await t.customer({ groupId: group.id }), plain = await t.customer();
    const r = await t.ok(t.sell([{ ...t.line(p), unitPrice: 14_000 }], { customerId: c.id, total: 12_600 }));
    expect(r.sale).toMatchObject({ total: 12_600, promotions: [{ id: `group:${group.id}`, amount: 1_400 }] });
    const offer = await t.offer({ perCustomerLimit: 1, customerGroupIds: [group.id], value: 20, stackable: true, allowBelowMin: true });
    expect((await t.sell([t.line(p)], { customerId: plain.id })).status).toBe(201);
    const once = () => t.sell([{ ...t.line(p), unitPrice: 14_000 }], { customerId: c.id, total: 10_100 }); // −20%, then −10%: 100.80 → ৳101
    const both = await Promise.all([once(), once()]);
    expect(both.map((x) => x.status).sort()).toEqual([201, 409]);
    const till = (await t.ok(t.get("/pos/bootstrap"))).promotions.find((x: any) => x.id === offer.id);
    expect(till.usedBy).toEqual({ [c.id]: 1 });
    await t.ok(t.owner.send("DELETE", t.path(`/customer-groups/${group.id}`)));
    expect((await t.ok(t.get(`/customers/${c.id}`))).groupId).toBeNull();
    await off();
  });

  it("an offline sale keeps the offers its receipt printed, and is flagged when they no longer fit", async () => {
    const p = await t.stocked(5);
    const offer = await t.offer({ value: 10 });
    const offline = (n: number, promoDiscount: number) => t.sell([t.line(p, 1, { promoDiscount })], {
      total: 15_000 - promoDiscount, offline: { receiptNo: `R1-000${n}`, soldAt: new Date().toISOString(), cashierId: t.owner.userId, rounding: 1, promotions: [{ id: offer.id, name: "Offer", amount: promoDiscount }] },
    });
    expect((await t.ok(offline(1, 1_500))).sale).toMatchObject({ flags: [], total: 13_500, promotions: [{ amount: 1_500 }] });
    expect((await t.ok(offline(2, 3_000))).sale).toMatchObject({ flags: ["price"], total: 12_000 });
    await off();
  });

  it("an exchange on credit: the difference goes on the khata, or comes back to the card", async () => {
    const a = await t.stocked(5), b = await t.stocked(5, { price: 25_000 }), c = await t.customer();
    const first = (await t.ok(t.sell([t.line(a)], { customerId: c.id }))).sale;
    const x = await t.ok(t.post(`/sales/${first.id}/exchange`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "Bigger one", sessionId: t.session1, sale: { ...t.body([t.line(b)], { customerId: c.id, payments: [pay("khata", 10_000)] }), sessionId: undefined } }));
    expect(x).toMatchObject({ sale: { total: 25_000 }, customer: { due: 10_000 }, storeCredit: null });
    const y = await t.ok(t.post(`/sales/${x.sale.id}/exchange`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "Smaller one", sessionId: t.session1, refundMethod: "store_credit", sale: { ...t.body([t.line(a)], { customerId: c.id, payments: [] }), sessionId: undefined } }));
    expect(y).toMatchObject({ sale: { total: 15_000 }, storeCredit: { balance: 10_000 } });
  });

  it("a cashier can't make offers, and sees the running ones at the till", async () => {
    const till = await memberClient(url, admin, t.tenantId, "role_cashier", [t.branch1]);
    expect((await till.send("POST", t.path("/promotions"), {})).status).toBe(403);
    expect((await till.get(t.path("/promotions"))).status).toBe(403);
    await t.offer({ name: "Running" });
    expect((await till.get(t.path("/pos/bootstrap"))).body.promotions.map((x: any) => x.name)).toEqual(["Running"]);
    await off();
  });
});

describe("everything at once", () => {
  it("parallel sales, returns and voids on shared customers, cards and points don't deadlock, and the ledgers add up", async () => {
    await s.loyalty();
    const p = await s.stocked(300), people = [await s.customer(), await s.customer()], cards = [await s.card(200_000), await s.card(200_000)];
    const sold: string[] = [];
    const tally = [0, 0, 0]; // sold, voided, returned
    let seed = 5;
    const rnd = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    for (let round = 0; round < 6; round++) {
      const r = await Promise.all(Array.from({ length: 14 }, () => {
        const c = people[rnd(2)].id, [g, h] = rnd(2) ? cards : [...cards].reverse();
        const old = sold.splice(rnd(sold.length || 1), 1)[0];
        switch (old ? rnd(4) : 0) {
          case 1: return s.post(`/sales/${old}/void`, { reason: "Random void", sessionId: s.session1 });
          case 2: return s.post(`/sales/${old}/returns`, { lines: [{ index: 0, qty: 1, restock: true }], reason: "Random", refunds: [pay("store_credit", 15_000)] });
          default: return s.sell([s.line(p)], { customerId: c, payments: [pay("khata", 5_000), pay("gift_card", 5_000, { giftCardId: g.id }), pay("gift_card", 5_000, { giftCardId: h.id })] });
        }
      }));
      for (const x of r) {
        expect([200, 201, 400, 409], JSON.stringify(x.body)).toContain(x.status);
        if (x.status >= 300) continue;
        tally[x.body.ret ? 2 : x.body.sale.status === "void" ? 1 : 0]++;
        if (x.body.sale.status === "completed") sold.push(x.body.sale.id);
      }
    }
    expect(Math.min(...tally)).toBeGreaterThan(3);
    expect((await jobs.verifyLedgers()).wrong).not.toContain(s.tenantId);
    await s.loyalty({ enabled: false });
  }, 60_000);

  it("a Starter shop: what its plan doesn't have is refused by name", async () => {
    const t = await stockShop(url, staff, admin, "plan_starter");
    expect(codeOf(await t.post("/gift-cards", { amount: 10_000, method: "cash", branchId: t.branch1 }))).toBe("feature_locked");
    expect(codeOf(await t.post("/promotions", { name: "Offer", type: "percent_off", value: 10, scope: { all: true }, channels: ["pos"], startsAt: new Date().toISOString(), stackable: false, active: true, couponCode: "X10" }))).toBe("feature_locked");
  });
});
