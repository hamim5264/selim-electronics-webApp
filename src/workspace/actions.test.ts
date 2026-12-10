// Phase B acceptance rules (docs/phase-B-super-admin.md §8) exercised against the mock store.
import { beforeEach, describe, expect, it } from "vitest";
import { mockStore } from "../data/mock/store";
import * as A from "./actions";
import { announcementMatches, latestVersion } from "./logic";

const db = () => mockStore.get();
const tenant = (id: string) => db().tenants.find(t => t.id === id)!;

describe("phase B actions", () => {
  beforeEach(() => mockStore.reset());

  it("saving a used plan creates v2 and grandfathering keeps shops on v1", () => {
    const before = latestVersion(db().planVersions, "plan_growth")!;
    const onV1 = db().tenants.filter(t => t.planVersionId === before.id).map(t => t.id);
    expect(onV1.length).toBeGreaterThan(0);
    const r = A.savePlan("plan_growth", {}, { ...before, priceMonth: before.priceMonth + 10000 }, "grandfather", []);
    expect(r.version).toBe(before.version + 1);
    onV1.forEach(id => expect(tenant(id).planVersionId).toBe(before.id));
    expect(latestVersion(db().planVersions, "plan_growth")!.priceMonth).toBe(before.priceMonth + 10000);
  });

  it("blocks a downgrade when usage is above the target's limits", () => {
    const t = db().tenants.find(x => (x.usage["limit.products"] ?? 0) > 100)!;
    const lite = latestVersion(db().planVersions, "plan_lite")!;
    const err = A.changePlan(t.id, lite.id, "now");
    expect(err).toMatch(/limits/);
    expect(tenant(t.id).planVersionId).not.toBe(lite.id);
  });

  it("refuses illegal lifecycle transitions and audits legal ones", () => {
    const t = db().tenants.find(x => x.status === "active")!;
    expect(() => A.transitionTenant(t.id, "trialing", "should not be allowed")).toThrow();
    A.transitionTenant(t.id, "suspended", "Fraud report under review");
    expect(tenant(t.id).status).toBe("suspended");
    const entry = db().platform.audit[0];
    expect(entry.category).toBe("lifecycle");
    expect(entry.before).toEqual({ status: "active" });
    expect(entry.after).toEqual({ status: "suspended" });
  });

  it("paying the last open invoice reactivates a past-due shop", () => {
    const t = db().tenants.find(x => x.status === "past_due")!;
    db().platform.invoices.filter(i => i.tenantId === t.id && i.status === "open").forEach(i => A.markInvoicePaid(i.id, "bkash", "TX1"));
    expect(tenant(t.id).status).toBe("active");
  });

  it("support sessions need owner consent and end", () => {
    const id = A.requestSupportAccess("t_selim", "Help with product import");
    expect(A.activeSession(db(), "t_selim")).toBeUndefined();
    A.respondSupportAccess(id, true);
    expect(A.activeSession(db(), "t_selim")?.id).toBe(id);
    A.endSupportSession(id);
    expect(A.activeSession(db(), "t_selim")).toBeUndefined();
  });

  it("announcement targeting: specific shops win, empty filters match all", () => {
    const now = new Date();
    const base = { id: "x", kind: "banner" as const, tone: "info" as const, titleEn: "t", titleBn: "", bodyEn: "b", bodyBn: "", startsAt: new Date(now.getTime() - 1000).toISOString(), endsAt: null, createdAt: "", createdBy: "" };
    const all = { ...base, target: { plans: [], verticals: [], statuses: [], districts: [], tenantIds: [] } };
    const only = { ...base, target: { plans: [], verticals: [], statuses: [], districts: [], tenantIds: ["t_selim"] } };
    expect(db().tenants.every(t => announcementMatches(all, t, db(), now))).toBe(true);
    expect(db().tenants.filter(t => announcementMatches(only, t, db(), now)).map(t => t.id)).toEqual(["t_selim"]);
  });

  it("a public sign-up lands in the queue and approval creates a trialing shop", () => {
    A.submitApplication({ businessName: "Test Mart", slug: "test-mart", ownerName: "Rina", phone: "+8801700000099", email: "rina@test.bd", address: "Agrabad, Chattogram", planId: "plan_scale" });
    const app = db().platform.applications[0];
    expect(app.status).toBe("pending");
    expect(app.district).toBe("Chattogram");
    expect(app.requestedPlanId).toBe("plan_growth"); // unknown legacy plan falls back
    A.decideApplication(app.id, { kind: "approve", planId: "plan_starter", trialDays: 14 });
    const t = db().tenants.find(x => x.slug === "test-mart")!;
    expect(t.status).toBe("trialing");
    expect(db().platform.applications[0].status).toBe("approved");
  });
});
