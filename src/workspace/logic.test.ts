import { describe, expect, it } from "vitest";
import { allowedTransitions, couponDiscount, couponProblem, downgradeBlockers, healthBand, healthScore, prorate, roleCan } from "./logic";
import type { Coupon } from "../data/types";

describe("lifecycle", () => {
  it("follows the state machine plus manual suspend/reactivate", () => {
    expect(allowedTransitions("pending_review").sort()).toEqual(["rejected", "suspended", "trialing"]);
    expect(allowedTransitions("active").sort()).toEqual(["past_due", "suspended"]);
    expect(allowedTransitions("suspended").sort()).toEqual(["active", "closed"]);
    expect(allowedTransitions("closed")).toEqual([]);
    expect(allowedTransitions("active")).not.toContain("closed");
  });
});

describe("proration", () => {
  it("charges the difference for the days left", () => {
    const p = prorate(49900, 119900, 15, 30);
    expect(p.credit).toBe(24950);
    expect(p.charge).toBe(59950);
    expect(p.dueNow).toBe(35000);
    expect(p.walletCredit).toBe(0);
  });
  it("turns a negative difference into wallet credit", () => {
    const p = prorate(119900, 49900, 30, 30);
    expect(p.dueNow).toBe(0);
    expect(p.walletCredit).toBe(70000);
  });
});

describe("downgrade", () => {
  it("blocks when usage is above the target limit, ignoring unlimited", () => {
    const b = downgradeBlockers({ "limit.products": 1248, "limit.staff": 2 }, { "limit.products": 1000, "limit.staff": -1 });
    expect(b).toEqual([{ key: "limit.products", used: 1248, limit: 1000 }]);
  });
});

describe("health", () => {
  it("scores 100 for a perfect shop and bands correctly", () => {
    expect(healthScore({ activeDays14: 14, sales7d: 80, setupDone: 8, setupTotal: 8, paymentOk: true, openTickets: 0 })).toBe(100);
    expect(healthBand(70)).toBe("healthy");
    expect(healthBand(55)).toBe("at_risk");
    expect(healthBand(10)).toBe("critical");
  });
});

describe("roles", () => {
  it("only owners edit plans; support cannot", () => {
    expect(roleCan("owner", "catalogue.edit")).toBe(true);
    expect(roleCan("support", "catalogue.edit")).toBe(false);
    expect(roleCan("support", "support.emergency")).toBe(false);
    expect(roleCan("finance", "billing.manage")).toBe(true);
  });
});

describe("coupons", () => {
  const base: Coupon = { id: "c", code: "X", kind: "percent", value: 20, planIds: ["plan_growth"], cycles: 1, maxRedemptions: 2, redeemed: 0, startsAt: "2026-01-01T00:00:00Z", endsAt: "2026-12-31T00:00:00Z", active: true };
  const now = new Date("2026-06-01T00:00:00Z");
  it("validates plan, dates and redemptions", () => {
    expect(couponProblem(base, "plan_growth", now)).toBeNull();
    expect(couponProblem(base, "plan_lite", now)).toMatch(/plan/);
    expect(couponProblem({ ...base, redeemed: 2 }, "plan_growth", now)).toMatch(/limit/);
    expect(couponProblem(base, "plan_growth", new Date("2027-01-02T00:00:00Z"))).toMatch(/expired/);
  });
  it("computes percent and fixed discounts", () => {
    expect(couponDiscount(base, 119900)).toBe(23980);
    expect(couponDiscount({ ...base, kind: "fixed", value: 50000 }, 49900)).toBe(49900);
  });
});
