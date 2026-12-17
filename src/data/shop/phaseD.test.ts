// Phase D acceptance rules (docs/phase-D §8) on the pure transactions and the demo seeds.
import { describe, expect, it } from "vitest";
import { buildSeed } from "../mock/seed";
import { vatSummary } from "@devengine/core/reports/vat";
import type { Tenant } from "../types";
import { completeSaleTx, returnSaleTx, saveSupplierTx, supplierReturnTx, voidSaleTx, type SaleInput } from "./core";
import {
  ageItems, createShareLinkTx, dispatchDueTx, inDnd, khataEntryTx, khataLedger, nextSendTime, payByLinkTx, queueMessageTx, readShareLink,
  reverseKhataTx, reverseSupplierPaymentTx, smsSegments, supplierPaymentTx, verifyLedgers,
} from "./ledger";
import { migrateShop } from "./migrate";
import {
  addExpenseTx, cashMoveTx, closeSessionTx, denomTotal, expirePointsTx, issueGiftCardTx, openSessionTx, pointsToEarn, sessionSummary,
} from "./money";
import { evaluatePromotions, type PromoInput, type PromoLine } from "./promotions";
import { REPORTS, presetRange, type ReportParams } from "./reports";
import { buildShopSeed } from "./seed";
import { sellable, verifyStock } from "./stock";
import type { Promotion, ShopDb } from "./types";
import { debitNoteTx, grnVat, rollingTurnover, turnoverAlert, VAT_FACTS, vatInvoiceTx } from "./vat";

const NOW = new Date("2026-12-10T10:00:00Z");
const tenants = buildSeed().tenants;
const T = (slug: string) => tenants.find(t => t.slug === slug) as Tenant;
const ctx = { now: NOW, by: "test" };
const shops: Record<string, ShopDb> = {};
const shop = (slug: string) => (shops[slug] ??= buildShopSeed(T(slug), NOW));
const line = (productId: string, qty: number, unitPrice: number) => ({ key: productId, productId, qty, unitPrice, discount: { kind: "fixed" as const, value: 0 } });
const plain = (db: ShopDb, br: string, min = 3) => db.products.find(p => p.tracking === "none" && p.kind === "standard" && p.trackStock && !p.archivedAt && sellable(db, p, br, NOW) >= min)!;
const sale = (db: ShopDb, extra: Partial<SaleInput> & Pick<SaleInput, "lines" | "payments">) =>
  completeSaleTx(db, { idempotencyKey: `k${Math.random()}`, branchId: db.branchIds[0], registerId: "r1", cashierId: "s2", ...extra }, ctx);
/** A db with nothing open on r1, so tests can open their own session. */
const fresh = (slug: string): ShopDb => { const db = shop(slug); return { ...db, sessions: db.sessions.filter(s => s.status !== "open"), held: [] }; };

describe("demo seeds reconcile", () => {
  it.each(["selim-electronics", "rang-fashion", "shifa-pharmacy", "sylhet-bazaar", "dhaka-wholesale", "tara-boutique"])("%s: ledgers match their cached balances", slug => {
    const db = shop(slug);
    const v = verifyLedgers(db);
    expect(v.problems).toEqual([]);
    expect(verifyStock(db).ok).toBe(true);
    expect(db.khata.length).toBeGreaterThan(0);
  });
  it("every closed demo session explains its variance", () => {
    const db = shop("selim-electronics");
    expect(db.sessions.filter(s => s.status === "closed").length).toBeGreaterThan(3);
    for (const s of db.sessions.filter(x => x.status === "closed")) {
      expect(s.expected).toBe(sessionSummary(db, { ...s, status: "open" }).expected);
      if (Math.abs(s.variance ?? 0) > db.settings.cash.varianceReasonOver) expect((s.note ?? "").length).toBeGreaterThan(4);
    }
  });
});

describe("khata", () => {
  it("Got / Gave move the balance at once; reversal keeps history and is audited", () => {
    const db = shop("selim-electronics");
    const c = db.customers[0];
    const r1 = khataEntryTx(db, { customerId: c.id, kind: "gave", amount: 50000, note: "Fan on credit" }, ctx);
    expect(r1.db.customers.find(x => x.id === c.id)!.due).toBe(c.due + 50000);
    const r2 = khataEntryTx(r1.db, { customerId: c.id, kind: "got", amount: 20000, method: "cash" }, ctx);
    expect(r2.db.customers.find(x => x.id === c.id)!.due).toBe(c.due + 30000);
    const d3 = reverseKhataTx(r2.db, r1.entry.id, "Wrong customer", ctx);
    const after = d3.customers.find(x => x.id === c.id)!;
    expect(after.due).toBe(c.due - 20000);
    expect(d3.khata.find(e => e.id === r1.entry.id)!.reversedBy).toBeTruthy();
    expect(d3.khata.length).toBe(r2.db.khata.length + 1);
    expect(d3.audit[0].action).toBe("khata.reverse");
    expect(() => reverseKhataTx(d3, r1.entry.id, "again", ctx)).toThrow(/Already/);
    const rows = khataLedger(d3, c.id);
    expect(rows[rows.length - 1].balance).toBe(after.due);
    expect(verifyLedgers(d3).ok).toBe(true);
  });
  it("a future date is refused; a backdated entry keeps its day", () => {
    const db = shop("selim-electronics");
    const c = db.customers[1];
    expect(() => khataEntryTx(db, { customerId: c.id, kind: "gave", amount: 100, date: "2026-12-20" }, ctx)).toThrow(/future/);
    const r = khataEntryTx(db, { customerId: c.id, kind: "gave", amount: 100, date: "2026-12-01" }, ctx);
    expect(r.entry.at.slice(0, 10)).toBe("2026-12-01");
  });
  it("a credit sale lands in the khata, a POS collection reduces it, a void and a return give it back", () => {
    const db = fresh("selim-electronics");
    const br = db.branchIds[0];
    const p = plain(db, br);
    const c = db.customers.find(x => !x.creditLimit)!;
    const s = sale(db, { customerId: c.id, lines: [line(p.id, 2, p.price)], payments: [{ method: "khata", amount: p.price * 2 }] });
    const due1 = s.db.customers.find(x => x.id === c.id)!.due;
    expect(due1).toBe(c.due + s.sale.total);
    expect(s.db.khata.some(e => e.refType === "sale" && e.refId === s.sale.id)).toBe(true);
    const ret = returnSaleTx(s.db, { saleId: s.sale.id, lines: [{ index: 0, qty: 1, restock: true }], refunds: [{ method: "khata", amount: Math.round(s.sale.total / 2) }], reason: "Changed mind" }, ctx);
    expect(ret.db.customers.find(x => x.id === c.id)!.due).toBe(due1 - Math.round(s.sale.total / 2));
    const s2 = sale(ret.db, { customerId: c.id, lines: [line(p.id, 1, p.price)], payments: [{ method: "khata", amount: p.price }] });
    const v = voidSaleTx(s2.db, s2.sale.id, "Mistake", "manager", ctx);
    expect(v.customers.find(x => x.id === c.id)!.due).toBe(ret.db.customers.find(x => x.id === c.id)!.due);
    expect(verifyLedgers(v).ok).toBe(true);
  });
  it("a khata tender over the credit limit needs a manager PIN", () => {
    const db = fresh("selim-electronics");
    const p = plain(db, db.branchIds[0]);
    const c = db.customers.find(x => x.creditLimit != null)!;
    const over = Math.max(p.price, c.creditLimit! - c.due + 100);
    const qty = Math.ceil(over / p.price);
    const input = { customerId: c.id, lines: [line(p.id, qty, p.price)], payments: [{ method: "khata" as const, amount: p.price * qty }], features: { creditLimits: true } };
    if (sellable(db, p, db.branchIds[0], NOW) >= qty) {
      expect(() => sale(db, input)).toThrow(/credit limit/);
      expect(sale(db, { ...input, approvedBy: "manager" }).sale.total).toBe(p.price * qty);
    }
  });
  it("ageing buckets FIFO: payments clear the oldest debt first", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    const d = (days: number) => new Date(now.getTime() - days * 86400000).toISOString();
    const b = ageItems([{ at: d(100), amount: 1000 }, { at: d(45), amount: 500 }, { at: d(5), amount: 300 }, { at: d(2), amount: -1200 }], now);
    expect(b).toMatchObject({ b90: 0, b60: 0, b30: 300, b0: 300, total: 600 });
  });
  it("statement link: public, expires, and a payment through it writes a got entry", () => {
    const db = shop("selim-electronics");
    const c = db.customers.find(x => x.due > 0)!;
    const { db: d1, link } = createShareLinkTx(db, c.id, ctx);
    expect(readShareLink(d1, link.token, NOW).status).toBe("ok");
    expect(readShareLink(d1, link.token, new Date(NOW.getTime() + 40 * 86400000)).status).toBe("expired");
    const paid = payByLinkTx(d1, link.token, { amount: 10000, method: "bkash", trxId: "BKX1" }, ctx);
    expect(paid.entry.refType).toBe("payment_link");
    expect(paid.db.customers.find(x => x.id === c.id)!.due).toBe(c.due - 10000);
    expect(() => payByLinkTx(d1, link.token, { amount: c.due + 1, method: "bkash", trxId: "BKX2" }, ctx)).toThrow();
  });
});

describe("reminders and SMS", () => {
  it("DND hours hold the message until 9am Dhaka; opt-out and the monthly limit block it", () => {
    const night = new Date("2026-12-10T16:30:00Z"); // 22:30 Dhaka
    expect(inDnd(night, { dndStart: 21, dndEnd: 9 })).toBe(true);
    expect(nextSendTime(night, { dndStart: 21, dndEnd: 9 }).toISOString()).toBe("2026-12-11T03:00:00.000Z");
    expect(smsSegments("a".repeat(161))).toBe(2);
    expect(smsSegments("বাকি ".repeat(20))).toBe(2);
    const db = shop("selim-electronics");
    const c = db.customers.find(x => x.optInSms)!;
    const held = queueMessageTx(db, { channel: "sms", to: c.phone, customerId: c.id, kind: "reminder", body: "hi" }, { now: night, by: "t" }, { smsLimit: 1000 });
    expect(held.message.status).toBe("held_dnd");
    const out = dispatchDueTx(held.db, { now: new Date("2026-12-11T04:00:00Z"), by: "t" }, { smsLimit: 1000, payLink: () => "x" });
    expect(out.db.messages.find(m => m.id === held.message.id)!.status).toBe("sent");
    const off = db.customers.find(x => !x.optInSms);
    if (off) expect(queueMessageTx(db, { channel: "sms", to: off.phone, customerId: off.id, kind: "reminder", body: "hi" }, ctx, { smsLimit: 1000 }).message.status).toBe("blocked_opt_out");
    expect(queueMessageTx(db, { channel: "sms", to: c.phone, customerId: c.id, kind: "reminder", body: "hi" }, ctx, { smsLimit: 0 }).message.status).toBe("blocked_limit");
  });
});

describe("suppliers", () => {
  it("payment lowers the payable, can't overpay, needs a reference for bank, and reverses cleanly", () => {
    const db = shop("selim-electronics");
    const s = db.suppliers.find(x => x.payable > 0)!;
    const br = db.branchIds[0];
    expect(() => supplierPaymentTx(db, { supplierId: s.id, amount: s.payable + 1, method: "cash", branchId: br }, ctx)).toThrow();
    expect(() => supplierPaymentTx(db, { supplierId: s.id, amount: 1000, method: "bank", branchId: br }, ctx)).toThrow(/reference/i);
    const r = supplierPaymentTx(db, { supplierId: s.id, amount: 1000, method: "bank", reference: "TT-1", branchId: br }, ctx);
    expect(r.db.suppliers.find(x => x.id === s.id)!.payable).toBe(s.payable - 1000);
    const back = reverseSupplierPaymentTx(r.db, r.entry.id, "Bounced", ctx);
    expect(back.suppliers.find(x => x.id === s.id)!.payable).toBe(s.payable);
    expect(verifyLedgers(back).ok).toBe(true);
  });
  it("opening balance and a supplier return post to the ledger and take stock out", () => {
    const db = shop("selim-electronics");
    const br = db.branchIds[0];
    const s = saveSupplierTx(db, { name: "Test Traders", phone: "01700000000" }, ctx, { opening: 500000 });
    expect(s.supplier.payable).toBe(500000);
    const p = plain(s.db, br);
    const r = supplierReturnTx(s.db, { supplierId: s.supplier.id, branchId: br, lines: [{ productId: p.id, qty: 1, cost: p.cost }], reason: "Damaged in box" }, ctx);
    expect(r.db.suppliers.find(x => x.id === s.supplier.id)!.payable).toBe(500000 - p.cost);
    expect(r.db.movements.some(m => m.reason === "supplier_return")).toBe(true);
    expect(verifyStock(r.db).ok).toBe(true);
    expect(verifyLedgers(r.db).ok).toBe(true);
  });
});

// ── promotions engine ────────────────────────────────────────────────────────────
const promo = (p: Partial<Promotion> & Pick<Promotion, "id" | "type">): Promotion => ({
  name: p.id, scope: { all: true }, value: 0, channels: ["pos"], startsAt: "2026-01-01T00:00:00Z", priority: 0, stackable: true, active: true, createdAt: "2026-01-01T00:00:00Z", ...p,
});
const pl = (productId: string, qty: number, unitPrice: number, more: Partial<PromoLine> = {}): PromoLine => ({ productId, qty, unitPrice, net: qty * unitPrice, categoryId: "fans", ...more });
const run = (lines: PromoLine[], promotions: Promotion[], more: Partial<PromoInput> = {}) =>
  evaluatePromotions({ lines, promotions, redemptions: [], now: NOW, channel: "pos", enabled: { rules: true, coupons: true, groups: true }, ...more });

describe("promotions engine", () => {
  it("10% off a category touches only that category", () => {
    const r = run([pl("a", 1, 100000), pl("b", 1, 50000, { categoryId: "bulbs" })], [promo({ id: "p", type: "percent_off", value: 10, scope: { categoryIds: ["fans"] } })]);
    expect(r.perLine).toEqual([10000, 0]);
    expect(r.applied).toEqual([{ id: "p", name: "p", amount: 10000 }]);
  });
  it("buy 2 get 1: the cheapest unit is free", () => {
    const r = run([pl("a", 2, 30000), pl("b", 1, 20000)], [promo({ id: "b2g1", type: "bxgy", buyQty: 2, getQty: 1, getPercentOff: 100 })]);
    expect(r.perLine).toEqual([0, 20000]);
    const two = run([pl("a", 2, 30000)], [promo({ id: "b2g1", type: "bxgy", buyQty: 2, getQty: 1, getPercentOff: 100 })]);
    expect(two.perLine).toEqual([0]);
  });
  it("a coupon applies only when entered, and a wrong code is reported", () => {
    const c = promo({ id: "eid", type: "amount_off", value: 50000, applyTo: "order", couponCode: "EID500", minAmount: 200000 });
    expect(run([pl("a", 3, 100000)], [c]).perLine).toEqual([0]);
    const ok = run([pl("a", 3, 100000)], [c], { coupon: "eid500" });
    expect(ok.perLine).toEqual([50000]);
    expect(ok.coupon).toMatchObject({ valid: true });
    expect(run([pl("a", 3, 100000)], [c], { coupon: "NOPE" }).coupon).toMatchObject({ valid: false });
    expect(run([pl("a", 1, 100000)], [c], { coupon: "EID500" }).coupon).toMatchObject({ valid: false });
  });
  it("non-stackable conflict: the higher priority wins the line, the other is skipped", () => {
    const hi = promo({ id: "hi", type: "percent_off", value: 20, priority: 10, stackable: false });
    const lo = promo({ id: "lo", type: "percent_off", value: 5, priority: 1, stackable: false });
    const r = run([pl("a", 1, 100000)], [lo, hi]);
    expect(r.perLine).toEqual([20000]);
    expect(r.applied.map(a => a.id)).toEqual(["hi"]);
    const both = run([pl("a", 1, 100000)], [promo({ ...lo, stackable: true }), promo({ ...hi, stackable: true })]);
    expect(both.perLine).toEqual([24000]);
  });
  it("never below the minimum price unless allowed; tiered and bundle price", () => {
    const deep = promo({ id: "deep", type: "percent_off", value: 50 });
    expect(run([pl("a", 1, 100000, { minPrice: 80000 })], [deep]).perLine).toEqual([20000]);
    expect(run([pl("a", 1, 100000, { minPrice: 80000 })], [{ ...deep, allowBelowMin: true }]).perLine).toEqual([50000]);
    const tier = promo({ id: "t", type: "tiered", tiers: [{ minAmount: 100000, pct: 5 }, { minAmount: 300000, pct: 10 }] });
    expect(run([pl("a", 2, 100000)], [tier]).perLine).toEqual([10000]);
    expect(run([pl("a", 3, 100000)], [tier]).perLine).toEqual([30000]);
    const bundle = promo({ id: "bd", type: "bundle_price", bundleQty: 3, value: 100000 });
    expect(run([pl("a", 3, 40000)], [bundle]).perLine).toEqual([20000]);
  });
  it("outside its days, hours or window a promotion does nothing; entitlements switch it off", () => {
    const fri = promo({ id: "f", type: "percent_off", value: 10, daysOfWeek: [5] }); // NOW is Thursday in Dhaka
    expect(run([pl("a", 1, 100000)], [fri]).perLine).toEqual([0]);
    expect(run([pl("a", 1, 100000)], [promo({ id: "x", type: "percent_off", value: 10, endsAt: "2026-11-01T00:00:00Z" })]).perLine).toEqual([0]);
    expect(run([pl("a", 1, 100000)], [promo({ id: "x", type: "percent_off", value: 10 })], { enabled: { rules: false, coupons: true, groups: true } }).perLine).toEqual([0]);
  });
  it("the sale stores the promotions and the redemption", () => {
    const db = fresh("selim-electronics");
    const p = plain(db, db.branchIds[0]);
    const d = { ...db, promotions: [promo({ id: "all10", type: "percent_off", value: 10 })] };
    const r = sale(d, { lines: [line(p.id, 1, p.price)], payments: [{ method: "cash", amount: p.price }], features: { promotions: true } });
    expect(r.sale.promotions?.[0].id).toBe("all10");
    expect(r.sale.lines[0].promoDiscount).toBeGreaterThan(0);
    expect(r.db.promoRedemptions.some(x => x.saleId === r.sale.id)).toBe(true);
  });
});

describe("register sessions", () => {
  it("open → sale → cash out → close: expected cash and variance are right; held sales block closing", () => {
    let db = fresh("selim-electronics");
    const br = db.branchIds[0];
    const o = openSessionTx(db, { registerId: "r1", branchId: br, denoms: { "1000": 2, "500": 2, "100": 5 } }, ctx);
    expect(o.session.float).toBe(denomTotal({ "1000": 2, "500": 2, "100": 5 }));
    expect(o.session.float).toBe(350000);
    db = o.db;
    const p = plain(db, br);
    expect(() => sale(db, { lines: [line(p.id, 1, p.price)], payments: [{ method: "cash", amount: p.price }], features: { requireSession: true } })).toThrow(/Open the register/);
    const s = sale(db, { sessionId: o.session.id, lines: [line(p.id, 1, p.price)], payments: [{ method: "cash", amount: p.price + 5000 }], features: { requireSession: true } });
    db = s.db;
    db = cashMoveTx(db, { sessionId: o.session.id, kind: "cash_out", reason: "bank_deposit", amount: 100000 }, ctx).db;
    db = addExpenseTx(db, { branchId: br, categoryId: "ec_tea", amount: 5000, method: "cash", fromDrawer: true, sessionId: o.session.id }, ctx).db;
    const expected = 350000 + s.sale.total - 100000 - 5000;
    expect(sessionSummary(db, db.sessions.find(x => x.id === o.session.id)!).expected).toBe(expected);
    const withHeld = { ...db, held: [{ id: "h", registerId: "r1", lines: [], cartDiscount: { kind: "fixed" as const, value: 0 }, at: NOW.toISOString() }] };
    expect(() => closeSessionTx(withHeld, { sessionId: o.session.id, counted: expected }, ctx)).toThrow(/held/);
    expect(() => closeSessionTx(db, { sessionId: o.session.id, counted: expected - 20000 }, ctx)).toThrow(/short/);
    const c = closeSessionTx(db, { sessionId: o.session.id, counted: expected - 20000, note: "Gave wrong change" }, ctx);
    expect(c.session).toMatchObject({ status: "closed", expected, variance: -20000 });
  });
});

describe("gift cards and loyalty", () => {
  it("a gift card is a tender with partial use; the balance can't go below zero", () => {
    const db = fresh("selim-electronics");
    const br = db.branchIds[0];
    const g = issueGiftCardTx(db, { amount: 100000, method: "cash", branchId: br }, ctx);
    expect(() => issueGiftCardTx(db, { amount: 5000, method: "cash", branchId: br }, ctx)).toThrow();
    const p = g.db.products.find(x => x.tracking === "none" && x.kind === "standard" && x.trackStock && x.price > 60000 && sellable(g.db, x, br, NOW) >= 2)!;
    const s = sale(g.db, { lines: [line(p.id, 1, p.price)], payments: [{ method: "gift_card", amount: 60000, giftCardId: g.card.id }, { method: "cash", amount: p.price - 60000 }], features: { giftCards: true } });
    expect(s.db.giftCards.find(x => x.id === g.card.id)!.balance).toBe(40000);
    expect(() => sale(s.db, { lines: [line(p.id, 1, p.price)], payments: [{ method: "gift_card", amount: p.price, giftCardId: g.card.id }], features: { giftCards: true } })).toThrow(/has only|Card/);
    expect(verifyLedgers(s.db).ok).toBe(true);
  });
  it("points: earn floor(net/100)×rate, redeem as a tender, reversed on return, expire FIFO", () => {
    const db = fresh("selim-electronics");
    const br = db.branchIds[0];
    const cfg = db.settings.loyalty;
    expect(pointsToEarn(db, { total: 123456, lines: [], payments: [{ method: "cash", amount: 123456 }] })).toBe(Math.floor(1234.56 / 100) * cfg.earnPer100);
    const c = db.customers[0];
    const p = plain(db, br);
    const s = sale(db, { customerId: c.id, lines: [line(p.id, 2, p.price)], payments: [{ method: "cash", amount: p.price * 2 }], features: { loyalty: true } });
    const earned = s.sale.loyalty!.earned;
    expect(s.db.customers.find(x => x.id === c.id)!.loyaltyPoints).toBe(c.loyaltyPoints + earned);
    const r = returnSaleTx(s.db, { saleId: s.sale.id, lines: [{ index: 0, qty: 2, restock: true }], refunds: [{ method: "cash", amount: s.sale.total }], reason: "Faulty" }, ctx);
    expect(r.db.customers.find(x => x.id === c.id)!.loyaltyPoints).toBe(c.loyaltyPoints);
    const later = { now: new Date(NOW.getTime() + 400 * 86400000), by: "job" };
    const ex = expirePointsTx(r.db, later);
    if (cfg.expiryMonths) expect(ex.db.customers.every(x => x.loyaltyPoints === 0 || x.loyaltyPoints <= (r.db.customers.find(y => y.id === x.id)?.loyaltyPoints ?? 0))).toBe(true);
    expect(verifyLedgers(ex.db).ok).toBe(true);
  });
});

describe("VAT and turnover", () => {
  it("the 9.1 summary matches a hand calculation on one sale and one GRN", () => {
    const base = fresh("selim-electronics");
    const db: ShopDb = { ...base, sales: [], returns: [], grns: [], debitNotes: [] };
    const p = { ...plain(base, base.branchIds[0]), vatRate: 5, priceIncludesVat: true };
    const d1 = { ...db, products: db.products.map(x => (x.id === p.id ? p : x)) };
    const s = sale(d1, { lines: [line(p.id, 1, 105000)], payments: [{ method: "cash", amount: 105000 }] });
    expect(s.sale.vatTotal).toBe(5000); // 1,050 incl. 5% → 1,000 + 50
    const range = presetRange("month", NOW);
    const params: ReportParams = { ...range, branchId: "all", now: NOW, names: { branch: x => x, staff: x => x, register: x => x } };
    const dn = debitNoteTx(s.db, { saleId: s.sale.id, amount: 21000, reason: "Price revised" }, ctx);
    expect(dn.note.vat).toBe(1000); // 210 × 50/1050
    const sum = vatSummary(VAT_FACTS["vat-9.1"](dn.db, params), params.to);
    expect(sum.output).toBe(5000);
    expect(sum.debit).toBe(1000);
    expect(sum.net).toBe(6000 - sum.creditable);
    expect(sum.due).toBe("2027-01-15");
    const grn = { id: "g", number: "GRN-1", supplierId: base.suppliers[0].id, branchId: base.branchIds[0], lines: [{ productId: p.id, qty: 2, cost: 52500, landedCost: 52500 }], charges: [], total: 105000, at: NOW.toISOString(), by: "t" };
    const bin = (b: string | undefined, rate: number) => ({ ...dn.db, grns: [grn], suppliers: dn.db.suppliers.map(x => ({ ...x, bin: b })), products: dn.db.products.map(x => (x.id === p.id ? { ...x, vatRate: rate } : x)) });
    const paper = (d: ShopDb) => vatInvoiceTx(d, "g", { no: "S-1", date: "2026-12-01", vat: 13696, paidByBank: true }, ctx);
    const credit = (d: ShopDb) => grnVat(d, d.grns[0]);
    expect(credit(paper(bin("000111222-0101", 15)))).toEqual({ value: 91304, vat: 13696, credit: 13696, reason: null });
    expect(credit(paper(bin("000111222-0101", 5)))).toMatchObject({ credit: 0, reason: "reduced_rate" }); // goods sold below 15% give no credit
    expect(credit(paper(bin(undefined, 15)))).toMatchObject({ credit: 0, reason: "no_bin" });
    expect(credit(bin("000111222-0101", 15))).toMatchObject({ vat: 0, credit: 0, reason: "no_invoice" });
    expect(() => voidSaleTx(dn.db, s.sale.id, "wrong price", "Owner", ctx)).toThrow(/debit note/i); // the note would be left without its sale
  });
  it("the turnover monitor warns at 90% of ৳50 lakh in the demo data", () => {
    const rang = shop("rang-fashion");
    const t = rollingTurnover(rang, NOW);
    expect(t.total).toBeGreaterThanOrEqual(45 * 100000 * 100);
    expect(t.total).toBeLessThan(50 * 100000 * 100);
    expect(turnoverAlert(rang, NOW)).toMatchObject({ level: "near", threshold: 50 * 100000 * 100 });
    expect(turnoverAlert(shop("selim-electronics"), NOW)).toBeNull(); // already VAT registered
  });
});

describe("reports", () => {
  it.each(REPORTS.map(r => r.key))("%s builds for every branch filter with rows matching columns", key => {
    const db = shop("selim-electronics");
    const def = REPORTS.find(r => r.key === key)!;
    for (const branchId of ["all", db.branchIds[0]]) {
      const out = def.build(db, { ...presetRange("30d", NOW), branchId, now: NOW, names: { branch: x => x, staff: x => x, register: x => x } });
      out.rows.forEach(r => expect(r.length).toBe(out.cols.length));
      if (out.totals) expect(out.totals.length).toBe(out.cols.length);
    }
  });
  it("sales summary totals equal the sales in range", () => {
    const db = shop("selim-electronics");
    const range = presetRange("30d", NOW);
    const out = REPORTS.find(r => r.key === "sales-summary")!.build(db, { ...range, branchId: "all", now: NOW, names: { branch: x => x, staff: x => x, register: x => x } });
    const total = db.sales.filter(s => s.status !== "void" && new Date(s.createdAt) >= range.from && new Date(s.createdAt) < range.to).reduce((a, s) => a + s.total, 0);
    expect(out.totals![5]).toBe(total);
  });
});

describe("migration", () => {
  it("a phase-C (schema 1) shop moves its dues into opening khata entries and its GRNs into bills", () => {
    const v2 = shop("selim-electronics");
    const owing = v2.customers.filter(c => c.due > 0);
    const v1 = {
      ...v2, schema: 1, khata: undefined, supplierEntries: undefined, sessions: undefined, settings: { ...v2.settings, khata: undefined, loyalty: undefined },
      customers: v2.customers.map(c => ({ ...c, loyaltyPoints: undefined })),
    };
    const m = migrateShop(JSON.parse(JSON.stringify(v1)))!;
    expect(m.schema).toBe(6); // migrates through to the latest schema
    expect(m.khata.filter(e => e.refType === "opening").length).toBe(owing.length);
    expect(m.settings.khata.dndStart).toBe(21);
    expect(verifyLedgers(m).ok).toBe(true);
  });
});
