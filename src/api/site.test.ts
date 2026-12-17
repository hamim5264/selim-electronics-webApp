import { describe, expect, it } from "vitest";
import type { CatalogResponse } from "@devengine/contracts/context";
import { DEFAULT_PLANS, DEFAULT_PLAN_VERSIONS } from "@devengine/core/entitlements/plans";
import { sitePlans } from "./site";

const catalog = (over: Partial<CatalogResponse> = {}) => ({
  plans: DEFAULT_PLANS.map(p => ({ ...p, badge: null, archivedAt: null })), versions: DEFAULT_PLAN_VERSIONS, addons: [], features: [], ...over,
}) as unknown as CatalogResponse;

describe("plans on the landing page", () => {
  it("lists public plans only, with real prices, limits and what each adds", () => {
    const plans = sitePlans(catalog());
    expect(plans.map(p => p.id)).not.toContain("enterprise");
    expect(plans[0]).toMatchObject({ price: "Free", period: "", locations: "1 location" });
    const starter = plans.find(p => p.id === "starter")!;
    expect(starter).toMatchObject({ price: "৳ 499", period: "/ month", trialDays: 30 });
    expect(starter.features[0]).toBe("2,000 products · 5 staff accounts");
    expect(starter.features[1]).toBe(`Everything in ${plans[0].name}`);
  });

  it("uses the newest version and leaves out paused or hidden features and archived plans", () => {
    const v = DEFAULT_PLAN_VERSIONS.find(x => x.planId === "plan_starter")!, first = DEFAULT_PLAN_VERSIONS.find(x => x.planId === "plan_lite")!;
    const added = v.features.filter(k => !first.features.includes(k));
    const base = catalog();
    const plans = sitePlans({ ...base, versions: [...base.versions, { ...base.versions.find(x => x.id === v.id)!, id: "v2", version: 2, priceMonth: 59900 }], features: added.map(key => ({ key, labelEn: null, labelBn: null, description: null, beta: null, showOnPricing: false, pausedAt: null, pausedReason: null, pausedBy: null })) as unknown as CatalogResponse["features"] });
    const starter = plans.find(p => p.id === "starter")!;
    expect(starter.price).toBe("৳ 599");
    expect(starter.features).toHaveLength(2);
    expect(sitePlans({ ...base, plans: base.plans.map(p => ({ ...p, archivedAt: "2026-01-01T00:00:00Z" })) })).toEqual([]);
  });
});
