import { describe, expect, it } from "vitest";
import { DAY_MS } from "../time.ts";
import { addCycle, addonPrice, anchorDay, billTotals, billingHours, couponDiscount, couponProblem, fillBill, nextMove, periodLeft, prorate, reminderStep, smsInPack, type CouponRule, type MoveInput } from "./billing.ts";

const at = (s: string) => new Date(`${s}:00+06:00`);
describe("periods", () => {
  it("keep the day and the time in Dhaka, and fall back to the month's last day", () => {
    const jan = at("2027-01-31T01:30"), a = anchorDay(jan);
    const feb = addCycle(jan, "month", a), mar = addCycle(feb, "month", a);
    expect(a).toBe(31);
    expect(feb).toEqual(at("2027-02-28T01:30"));
    expect(mar).toEqual(at("2027-03-31T01:30"));
    expect(addCycle(mar, "month", a, -1)).toEqual(feb);
    expect(addCycle(at("2028-02-29T12:00"), "year")).toEqual(at("2029-02-28T12:00"));
    expect(addCycle(at("2026-12-15T23:00"), "month")).toEqual(at("2027-01-15T23:00"));
  });
  it("count the days left, today included", () => {
    expect(periodLeft(at("2027-01-16T12:00"), at("2027-01-31T12:00"), "month", 31)).toEqual({ daysLeft: 15, daysInPeriod: 31 });
    expect(periodLeft(at("2027-01-16T13:00"), at("2027-01-31T12:00"), "month", 31).daysLeft).toBe(15);
    expect(periodLeft(at("2027-02-02T12:00"), at("2027-01-31T12:00"), "month", 31).daysLeft).toBe(0);
    expect(periodLeft(at("2027-01-01T12:00"), at("2027-01-31T12:00"), "year").daysInPeriod).toBe(365);
  });
});

describe("prices", () => {
  it("prorates both ways", () => {
    expect(prorate(49900, 119900, 15)).toMatchObject({ credit: 24950, charge: 59950, dueNow: 35000, walletCredit: 0 });
    expect(prorate(119900, 49900, 10)).toMatchObject({ dueNow: 0, walletCredit: 23334 });
    expect(prorate(100, 200, 99, 30).daysLeft).toBe(30);
  });
  it("puts VAT on what is left after the discount", () => {
    expect(billTotals(119900, 19900, 15)).toEqual({ subtotal: 119900, discount: 19900, vat: 15000, total: 115000 });
    expect(billTotals(1000, 5000, 15)).toEqual({ subtotal: 1000, discount: 1000, vat: 0, total: 0 });
  });
  it("turns an add-on's price into the plan's cycle", () => {
    expect(addonPrice({ billing: "month", price: 100 }, "year")).toBe(1200);
    expect(addonPrice({ billing: "year", price: 1200 }, "month")).toBe(100);
    expect(addonPrice({ billing: "once", price: 500 }, "month")).toBe(0);
    expect(smsInPack({ billing: "once", limitIncrements: { "limit.sms_month": 1000 } })).toBe(1000);
    expect(smsInPack({ billing: "month", limitIncrements: { "limit.sms_month": 1000 } })).toBe(0);
  });
  it("checks coupons", () => {
    const c: CouponRule = { kind: "percent", value: 20, planIds: ["p1"], maxRedemptions: 2, redeemed: 0, startsAt: "2027-01-01T00:00:00Z", endsAt: "2027-02-01T00:00:00Z", active: true }, now = new Date("2027-01-10T00:00:00Z");
    expect(couponProblem(c, "p1", now)).toBeNull();
    expect(couponProblem(c, "p2", now)).toMatch(/plan/);
    expect(couponProblem({ ...c, redeemed: 2 }, "p1", now)).toMatch(/limit/);
    expect(couponProblem({ ...c, active: false }, "p1", now)).toMatch(/off/);
    expect(couponProblem(c, "p1", new Date("2027-03-01T00:00:00Z"))).toMatch(/expired/);
    expect(couponProblem(c, "p1", new Date("2026-03-01T00:00:00Z"))).toMatch(/started/);
    expect(couponDiscount(c, 119900)).toBe(23980);
    expect(couponDiscount({ kind: "fixed", value: 500 }, 300)).toBe(300);
  });
});

describe("the hourly job", () => {
  const l = { graceDays: 7, restrictionDays: 14, retentionDays: 90 }, now = new Date("2027-01-20T06:00:00Z"), ago = (d: number) => new Date(now.getTime() - d * DAY_MS);
  const i = (x: Partial<MoveInput>): MoveInput => ({ status: "active", now, since: ago(100), endsAt: ago(0), dueAt: null, cancelled: false, bySystem: true, held: false, ...x });
  it("goes one step at a time", () => {
    expect(nextMove(i({ dueAt: ago(0) }), l)).toEqual({ to: "past_due", reason: "overdue" });
    expect(nextMove(i({ dueAt: ago(-1) }), l)).toBeNull();
    expect(nextMove(i({ status: "past_due", since: ago(6.9) }), l)).toBeNull();
    expect(nextMove(i({ status: "past_due", since: ago(7) }), l)?.to).toBe("restricted");
    expect(nextMove(i({ status: "restricted", since: ago(13) }), l)).toBeNull();
    expect(nextMove(i({ status: "restricted", since: ago(14) }), l)?.to).toBe("suspended");
    expect(nextMove(i({ status: "suspended", since: ago(90) }), l)?.to).toBe("closed");
    expect(nextMove(i({ status: "trialing" }), l)).toEqual({ to: "restricted", reason: "trial_over" });
    expect(nextMove(i({ status: "trialing", endsAt: ago(-2) }), l)).toBeNull();
    expect(nextMove(i({ status: "closed" }), l)).toBeNull();
  });
  it("leaves a shop alone that a person suspended, or whose payment is being checked", () => {
    expect(nextMove(i({ status: "suspended", since: ago(900), bySystem: false }), l)).toBeNull();
    expect(nextMove(i({ status: "past_due", since: ago(9), held: true }), l)).toBeNull();
  });
  it("keeps a cancelled shop readable as long as promised", () => {
    expect(nextMove(i({ cancelled: true, endsAt: ago(-3) }), l)).toBeNull();
    expect(nextMove(i({ cancelled: true }), l)).toEqual({ to: "restricted", reason: "cancelled" });
    expect(nextMove(i({ cancelled: true, status: "restricted", since: ago(60) }), l)).toBeNull();
    expect(nextMove(i({ cancelled: true, status: "restricted", since: ago(90) }), l)?.to).toBe("suspended");
  });
  it("picks one reminder for the day", () => {
    const s = { reminderDays: [7, 3, 1], retryDays: [1, 3, 5] };
    const on = (days: number) => reminderStep(new Date(now.getTime() + days * DAY_MS), now, s);
    expect([9, 7, 6, 3, 2, 1, 0.2, 0, -0.5, -1, -2, -3, -10].map(on)).toEqual([null, "b7", "b7", "b3", "b3", "b1", "b1", null, null, "a1", "a1", "a3", "a5"]);
  });
  it("works while people are awake", () => {
    expect([9, 10, 19, 20, 2].map((h) => billingHours(at(`2027-01-10T${String(h).padStart(2, "0")}:30`)))).toEqual([false, true, true, false, false]);
  });
  it("fills in messages", () => {
    expect(fillBill("{shop}: pay {amount} by {date}: {link}", { shop: "Rahim Store", owner: "Rahim", amount: "৳574", date: "5 Jan" })).toBe("Rahim Store: pay ৳574 by 5 Jan");
  });
});
