import { describe, expect, it } from "vitest";
import { can, resolveEntitlements, usageState, within } from "./resolver.ts";

const plan = {
  features: ["pos.core", "khata.core"] as const,
  limits: { "limit.products": 100, "limit.branches": 1, "limit.staff": 1 },
};
const now = new Date("2026-12-10T00:00:00Z");

describe("resolveEntitlements", () => {
  it("starts from the plan version", () => {
    const e = resolveEntitlements({ planVersion: plan, status: "active", now });
    expect(e.features.has("pos.core")).toBe(true);
    expect(e.features.has("promo.coupons")).toBe(false);
    expect(e.limits["limit.products"]).toBe(100);
    expect(e.limits["limit.orders_month"]).toBe(0); // missing limit → 0
    expect(e.mode).toBe("full");
  });

  it("stacks add-ons by quantity and ignores ended add-ons", () => {
    const e = resolveEntitlements({
      planVersion: plan,
      status: "active",
      now,
      addons: [
        { grantsFeatures: ["branches.multi"], limitIncrements: { "limit.branches": 1 }, qty: 3 },
        { grantsFeatures: ["promo.coupons"], limitIncrements: {}, qty: 1, endsAt: "2026-12-01T00:00:00Z" },
      ],
    });
    expect(e.limits["limit.branches"]).toBe(4);
    expect(e.features.has("branches.multi")).toBe(true);
    expect(e.features.has("promo.coupons")).toBe(false);
  });

  it("does not add to unlimited limits", () => {
    const e = resolveEntitlements({
      planVersion: { features: [], limits: { "limit.products": -1 } },
      status: "active",
      now,
      addons: [{ grantsFeatures: [], limitIncrements: { "limit.products": 50 }, qty: 2 }],
    });
    expect(e.limits["limit.products"]).toBe(-1);
  });

  it("applies live overrides, skips expired and revoked ones", () => {
    const e = resolveEntitlements({
      planVersion: plan,
      status: "active",
      now,
      overrides: [
        { kind: "feature", key: "storefront.custom_domain", value: true, expiresAt: "2027-03-31T00:00:00Z" },
        { kind: "feature", key: "khata.core", value: false },
        { kind: "limit", key: "limit.products", value: 5000 },
        { kind: "feature", key: "promo.loyalty", value: true, expiresAt: "2026-12-09T00:00:00Z" },
        { kind: "limit", key: "limit.staff", value: 99, revokedAt: "2026-12-05T00:00:00Z" },
      ],
    });
    expect(e.features.has("storefront.custom_domain")).toBe(true);
    expect(e.features.has("khata.core")).toBe(false);
    expect(e.limits["limit.products"]).toBe(5000);
    expect(e.features.has("promo.loyalty")).toBe(false);
    expect(e.limits["limit.staff"]).toBe(1);
  });

  it("maps lifecycle status to access mode", () => {
    const mode = (status: Parameters<typeof resolveEntitlements>[0]["status"]) => resolveEntitlements({ planVersion: plan, status, now }).mode;
    expect(mode("trialing")).toBe("full");
    expect(mode("past_due")).toBe("full");
    expect(mode("restricted")).toBe("read_only");
    expect(mode("suspended")).toBe("locked");
    expect(mode("closed")).toBe("locked");
  });
});

describe("can / within / usageState", () => {
  it("blocks writes in read-only mode but allows reads", () => {
    const e = resolveEntitlements({ planVersion: plan, status: "restricted", now });
    expect(can(e, "pos.core")).toBe(true);
    expect(can(e, "pos.core", { write: true })).toBe(false);
  });
  it("locks everything when suspended", () => {
    const e = resolveEntitlements({ planVersion: plan, status: "suspended", now });
    expect(can(e, "pos.core")).toBe(false);
  });
  it("checks limits", () => {
    const e = resolveEntitlements({ planVersion: plan, status: "active", now });
    expect(within(e, "limit.products", 99)).toBe(true);
    expect(within(e, "limit.products", 100)).toBe(false);
    expect(within(e, "limit.products", 90, 11)).toBe(false);
  });
  it("reports usage bands", () => {
    expect(usageState(79, 100)).toBe("ok");
    expect(usageState(80, 100)).toBe("warn");
    expect(usageState(100, 100)).toBe("full");
    expect(usageState(10_000, -1)).toBe("ok");
    expect(usageState(0, 0)).toBe("ok");
  });
});

describe("global pause", () => {
  it("turns a feature off even when the plan, an add-on and an override give it", () => {
    const e = resolveEntitlements({
      planVersion: plan,
      addons: [{ grantsFeatures: ["khata.core"], limitIncrements: {}, qty: 1 }],
      overrides: [{ kind: "feature", key: "khata.core", value: true }],
      paused: ["khata.core"],
      status: "active",
      now,
    });
    expect(can(e, "khata.core")).toBe(false);
    expect(e.paused.has("khata.core")).toBe(true);
    expect(can(e, "pos.core")).toBe(true);
  });
  it("lists only paused features the shop would otherwise have", () => {
    const e = resolveEntitlements({ planVersion: plan, paused: ["promo.gift_cards"], status: "active", now });
    expect(e.paused.size).toBe(0);
  });
  it("gives the feature back once resumed", () => {
    const e = resolveEntitlements({ planVersion: plan, paused: [], status: "active", now });
    expect(can(e, "khata.core")).toBe(true);
  });
});
