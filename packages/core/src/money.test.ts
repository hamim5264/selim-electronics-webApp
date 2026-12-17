// Khata ageing and messages, gift cards and points, and pricing a whole cart with offers (phase D rules).
import { describe, expect, it } from "vitest";
import { ageItems, inDnd, khataDelta, nextReminderAt, nextSendTime, smsSegments, supplierDelta } from "./khata.ts";
import { priceItems, promotionProblem, type PromotionDraft } from "./promotions.ts";
import { DEFAULT_LOYALTY, cardCode, cardKey, cardProblem, pointsFor, pointsToEarn, pointsToExpire, pointsToReverse } from "./rewards.ts";
import { entryTime } from "./time.ts";

const at = (s: string) => new Date(s);
const now = at("2026-12-15T06:00:00Z"); // 12:00 in Dhaka

describe("khata", () => {
  it("a payment settles the oldest credit first", () => {
    const b = ageItems([{ at: "2026-08-01T00:00:00Z", amount: 5000 }, { at: "2026-11-01T00:00:00Z", amount: 3000 }, { at: "2026-12-10T00:00:00Z", amount: 1000 }, { at: "2026-12-11T00:00:00Z", amount: -6000 }], now);
    expect(b).toMatchObject({ b0: 1000, b30: 2000, b60: 0, b90: 0, total: 3000, oldestDays: 44 });
  });
  it("entries move a balance one way or the other", () => {
    expect([khataDelta({ kind: "gave", amount: 5 }), khataDelta({ kind: "got", amount: 5 })]).toEqual([5, -5]);
    expect((["opening", "bill", "payment", "return"] as const).map((kind) => supplierDelta({ kind, amount: 5 }))).toEqual([5, 5, -5, -5]);
  });
  it("backdated entries are noon of that day in Dhaka; the future is refused", () => {
    expect(entryTime("2026-12-15", now)).toBe(now);
    expect(entryTime("2026-12-01", now)?.toISOString()).toBe("2026-12-01T06:00:00.000Z");
    expect(entryTime("2026-12-16", now)).toBeNull();
    expect(entryTime("nonsense", now)).toBeNull();
  });
  it("SMS parts, quiet hours and the next reminder", () => {
    expect([smsSegments("a".repeat(160)), smsSegments("a".repeat(161)), smsSegments("ক".repeat(70)), smsSegments("ক".repeat(71))]).toEqual([1, 2, 1, 2]);
    const q = { dndStart: 21, dndEnd: 9 };
    expect(inDnd(at("2026-12-15T16:00:00Z"), q)).toBe(true); // 22:00
    expect(nextSendTime(at("2026-12-15T16:00:00Z"), q).toISOString()).toBe("2026-12-16T03:00:00.000Z");
    expect(nextSendTime(at("2026-12-15T20:00:00Z"), q).toISOString()).toBe("2026-12-16T03:00:00.000Z"); // 02:00 → 09:00 the same day
    expect(nextReminderAt(at("2026-12-15T20:00:00Z"), 3).toISOString()).toBe("2026-12-19T04:00:00.000Z");
  });
});

describe("gift cards and points", () => {
  it("codes are easy to type and say why a card can't pay", () => {
    expect(cardCode("GC", () => 0)).toBe("GC-AAAA-AAAA");
    expect(cardKey(" gc aaaa-aaaa ")).toBe(cardKey("GC-AAAA-AAAA"));
    expect(cardProblem(null, now)).toMatch(/No card/);
    expect(cardProblem({ status: "void", balance: 5 }, now)).toMatch(/cancelled/);
    expect(cardProblem({ status: "active", balance: 5, expiresAt: now }, now)).toMatch(/expired/);
    expect(cardProblem({ status: "active", balance: 0 }, now)).toMatch(/Nothing left/);
    expect(cardProblem({ status: "active", balance: 5 }, now)).toBeNull();
  });
  it("points: earned per full ৳100, not on points spent or (if set) offer items", () => {
    const cfg = { ...DEFAULT_LOYALTY, enabled: true, earnPer100: 2 };
    const sale = { total: 105_000, lines: [{ total: 55_000, promoDiscount: 100 }, { total: 50_000 }], payments: [{ method: "loyalty", amount: 10_000 }, { method: "cash", amount: 95_000 }] };
    expect(pointsToEarn(cfg, sale)).toBe(18);
    expect(pointsToEarn({ ...cfg, excludePromoItems: true }, sale)).toBe(8);
    expect(pointsToEarn(DEFAULT_LOYALTY, sale)).toBe(0);
    expect([pointsFor(10_001, 100), pointsFor(10_000, 100)]).toEqual([101, 100]);
  });
  it("points go back pro rata, never more than are left; the oldest expire", () => {
    expect(pointsToReverse({ earned: 10, total: 1000, returned: 550, reversedBefore: 0, balance: 99 })).toBe(5);
    expect(pointsToReverse({ earned: 10, total: 1000, returned: 1000, reversedBefore: 6, balance: 99 })).toBe(4);
    expect(pointsToReverse({ earned: 10, total: 1000, returned: 1000, reversedBefore: 0, balance: 3 })).toBe(3);
    expect(pointsToExpire({ balance: 50, earnedBefore: 80, used: 60 })).toBe(20);
    expect(pointsToExpire({ balance: 50, earnedBefore: 20, used: 60 })).toBe(0);
  });
});

describe("offers on a cart", () => {
  const offer: PromotionDraft = { name: "Ten", type: "percent_off", scope: { all: true }, value: 10, channels: ["pos"], startsAt: "2026-01-01T00:00:00Z", priority: 0, stackable: true, active: true };
  const promo = { id: "p1", createdAt: "", ...offer };
  const item = { productId: "a", qty: 2, unitPrice: 10_000, vatRate: 0, priceIncludesVat: true };
  const ctx = { promotions: [promo], now, channel: "pos" as const, enabled: { rules: true, coupons: true, groups: true } };

  it("comes before the cart discount and is part of the discount total", () => {
    const r = priceItems([item], { kind: "pct", value: 50 }, {}, ctx);
    expect(r).toMatchObject({ subtotal: 20_000, discountTotal: 11_000, total: 9_000, promos: [{ id: "p1", amount: 2_000 }], coupon: null });
    expect(priceItems([item], undefined, {}, null).total).toBe(20_000);
  });
  it("stops at its limits, counted by the server", () => {
    const used = (total: number, mine: number) => priceItems([item], undefined, {}, { ...ctx, customerId: "c", promotions: [{ ...promo, usageLimit: 5, perCustomerLimit: 2 }], usage: () => ({ total, mine }) }).total;
    expect([used(4, 1), used(5, 1), used(4, 2)]).toEqual([18_000, 20_000, 20_000]);
  });
  it("a coupon code belongs to one running offer", () => {
    const coupon = { ...offer, couponCode: "eid 10" };
    expect(promotionProblem(coupon, [], now)).toBeNull();
    expect(promotionProblem(coupon, [{ id: "x", name: "Eid", couponCode: "EID10" }], now)).toMatch(/already used/);
    expect(promotionProblem(coupon, [{ id: "x", name: "Eid", couponCode: "EID10", endsAt: "2026-01-01T00:00:00Z" }], now)).toBeNull();
  });
});
