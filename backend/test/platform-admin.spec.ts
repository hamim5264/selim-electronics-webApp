// H1 part 2: Super Admin plans, add-ons, catalogue (pause/resume), shops and audit on real data.
// Each change must reach the shop's /context at once and leave an audit line.
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashSecret } from "../src/common/crypto/passwords.js";
import { totpAt } from "../src/common/crypto/totp.js";
import { newId } from "../src/common/ids.js";
import { client, connect, startApp } from "./setup/helpers.js";

type Client = ReturnType<typeof client>;
let app: INestApplication;
let url: string;
let admin: pg.Client;
let owner: Client;
let staff: Client;
let viewer: Client;
let tenantId: string;
const slug = `pa-${newId().slice(-8)}`;

async function staffClient(role: string): Promise<Client> {
  const email = `${role}-${newId().slice(-6)}@devengine.test`;
  await admin.query("insert into platform_users (id, email, name, password_hash, role) values ($1, $2, $3, $4, $5)", [newId(), email, `${role} person`, await hashSecret("platform-pass-123"), role]);
  const c = client(url);
  const login = await c.post("/platform/auth/login", { email, password: "platform-pass-123" });
  const done = await c.post("/platform/auth/totp", { ticket: login.body.ticket, code: totpAt(login.body.secret, Date.now()) });
  expect(done.status).toBe(200);
  return c;
}

const ctx = async () => (await owner.get(`/t/${slug}/context`)).body;
const lastAudit = async (action: string) => (await staff.get("/platform/state")).body.audit.find((a: { action: string }) => a.action === action);

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient("owner");
  viewer = await staffClient("viewer");

  // a real shop through the normal path: sign-up → application → approval (Haat plan)
  owner = client(url);
  const phone = `018${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const otp = await owner.post("/auth/otp/send", { phone, purpose: "signup" });
  await owner.post("/auth/signup", { phone, code: otp.body.devCode, name: "Plan Owner", password: "a-strong-pass-1" });
  const appRes = await owner.post("/applications", { businessName: "Plan Shop", slug, ownerName: "Plan Owner", requestedPlanId: "plan_starter" });
  const approved = await staff.post(`/platform/applications/${appRes.body.id}/approve`, { planId: "plan_starter", trialDays: 0 });
  tenantId = approved.body.approvedTenantId;
  await owner.post("/auth/refresh");
});

afterAll(async () => {
  await admin?.end();
  await app?.close();
});

describe("Super Admin state", () => {
  it("lists plans (with upgrade rules), shops, events and audit", async () => {
    const res = await staff.get("/platform/state");
    expect(res.status).toBe(200);
    const growth = res.body.catalog.plans.find((p: { id: string }) => p.id === "plan_growth");
    expect(growth.upgradeTo).toContain("plan_business");
    const shop = res.body.tenants.find((t: { id: string }) => t.id === tenantId);
    expect(shop).toMatchObject({ slug, status: "active", branchCount: 1, addons: [], overrides: [] });
    expect(res.body.events.some((e: { tenantId: string }) => e.tenantId === tenantId)).toBe(true);
    expect(res.body.audit[0]).toHaveProperty("actor");
  });

  it("is for DevEngine staff only", async () => {
    expect((await owner.get("/platform/state")).status).toBe(401);
  });
});

describe("feature catalogue", () => {
  it("edits labels; a viewer can't", async () => {
    expect((await viewer.put("/platform/features/pos.core", { labelEn: "Nope" })).status).toBe(403);
    expect((await staff.put("/platform/features/pos.core", { labelEn: "Point of sale", beta: true })).status).toBe(204);
    const f = (await staff.get("/platform/state")).body.catalog.features.find((x: { key: string }) => x.key === "pos.core");
    expect(f).toMatchObject({ labelEn: "Point of sale", beta: true });
    expect((await staff.put("/platform/features/not.a.feature", { beta: true })).status).toBe(404);
  });

  it("pause turns a feature off for the shop at once; resume gives it back", async () => {
    expect((await ctx()).effective.features).toContain("pos.core");
    expect((await staff.post("/platform/features/pos.core/pause", { reason: "abc" })).status).toBe(400);
    expect((await staff.post("/platform/features/pos.core/pause", { reason: "Fixing a receipt bug" })).status).toBe(204);
    const paused = await ctx();
    expect(paused.effective.features).not.toContain("pos.core");
    expect(paused.effective.paused).toContain("pos.core");
    expect(paused.catalog.features.find((x: { key: string }) => x.key === "pos.core").pausedBy).toMatch(/owner person/);
    expect((await lastAudit("feature.pause")).details).toMatchObject({ reason: "Fixing a receipt bug" });

    expect((await staff.post("/platform/features/pos.core/resume")).status).toBe(204);
    expect((await ctx()).effective.features).toContain("pos.core");
    expect((await staff.post("/platform/features/pos.core/resume")).status).toBe(409);
  });
});

describe("plans", () => {
  it("creates and duplicates plans; slugs stay unique", async () => {
    const a = await staff.post("/platform/plans", { fromPlanId: "plan_starter" });
    const b = await staff.post("/platform/plans", { fromPlanId: "plan_starter" });
    expect(a.status).toBe(201);
    const plans = (await staff.get("/platform/state")).body.catalog.plans;
    const [pa, pb] = [a.body.id, b.body.id].map((id) => plans.find((p: { id: string }) => p.id === id));
    expect(pa.nameEn).toBe("Haat copy");
    expect(pa.slug).not.toBe(pb.slug);
    expect((await viewer.post("/platform/plans", {})).status).toBe(403);
  });

  it("a changed plan becomes a new version; 'migrate now' moves the shop and its entitlements", async () => {
    const state = (await staff.get("/platform/state")).body;
    const plan = state.catalog.plans.find((p: { id: string }) => p.id === "plan_starter");
    const v = state.catalog.versions.filter((x: { planId: string }) => x.planId === "plan_starter").sort((x: { version: number }, y: { version: number }) => y.version - x.version)[0];
    expect((await ctx()).effective.features).not.toContain("branding.remove_devengine");

    const meta = { slug: plan.slug, nameEn: plan.nameEn, nameBn: plan.nameBn, visibility: plan.visibility, sort: plan.sort, badge: plan.badge };
    const draft = { priceMonth: v.priceMonth, priceYear: v.priceYear, setupFee: v.setupFee, trialDays: v.trialDays, overageAllowed: v.overageAllowed, limits: v.limits };

    // grandfather: new version, the shop stays on the old one
    const g = await staff.put("/platform/plans/plan_starter", { meta, draft: { ...draft, features: [...v.features, "branding.remove_devengine"] }, mode: "grandfather", upgradeTo: plan.upgradeTo });
    expect(g.status).toBe(200);
    expect(g.body).toEqual({ version: v.version + 1, moved: 0, skipped: 0 });
    expect((await ctx()).tenant.planVersionId).toBe(v.id);

    // saving the same draft again makes no new version; migrate now moves the shop
    const m = await staff.put("/platform/plans/plan_starter", { meta, draft: { ...draft, features: [...v.features, "branding.remove_devengine"] }, mode: "migrate_now", upgradeTo: plan.upgradeTo });
    // other test files share the database and may have Haat shops too
    expect(m.body).toMatchObject({ version: v.version + 1 });
    expect(m.body.moved).toBeGreaterThanOrEqual(1);
    const after = await ctx();
    expect(after.tenant.planVersionId).not.toBe(v.id);
    expect(after.effective.features).toContain("branding.remove_devengine");
    expect((await lastAudit("plan.save")).details.summary).toMatch(/moved now/);
  });

  it("rejects bad input and unknown upgrade targets", async () => {
    const bad = await staff.put("/platform/plans/plan_starter", { meta: { slug: "X Y" }, draft: {}, mode: "grandfather", upgradeTo: [] });
    expect(bad.status).toBe(400);
    expect((await staff.put("/platform/plans/plan_nope", { meta: { slug: "nope", nameEn: "N", nameBn: "N", visibility: "public", sort: 1, badge: null }, draft: { priceMonth: 0, priceYear: 0, setupFee: 0, trialDays: 0, overageAllowed: false, features: [], limits: {} }, mode: "grandfather", upgradeTo: [] })).status).toBe(404);
  });

  it("archives and restores a plan", async () => {
    expect((await staff.post("/platform/plans/plan_enterprise/archive", { archived: true })).status).toBe(204);
    expect((await staff.get("/catalog")).body.plans.find((p: { id: string }) => p.id === "plan_enterprise").archivedAt).not.toBeNull();
    await staff.post("/platform/plans/plan_enterprise/archive", { archived: false });
  });
});

describe("add-ons", () => {
  const id = `addon_test_${newId().slice(-6)}`;
  const body = { id, key: `test.${newId().slice(-6)}`, nameEn: "Extra reports", nameBn: "রিপোর্ট", description: null, billing: "month", price: 20000, grantsFeatures: ["branding.remove_devengine"], limitIncrements: { "limit.products": 100 }, maxQty: 3, allowedPlanIds: [], archived: false };

  it("creates and updates an add-on", async () => {
    expect((await staff.put(`/platform/addons/${id}`, body)).status).toBe(204);
    expect((await staff.put(`/platform/addons/${id}`, { ...body, price: 25000 })).status).toBe(204);
    expect((await staff.get("/platform/state")).body.catalog.addons.find((a: { id: string }) => a.id === id).price).toBe(25000);
    expect((await staff.put(`/platform/addons/other`, body)).status).toBe(400);
  });

  it("adds it to a shop (limit goes up), changes the quantity, then removes it", async () => {
    const base = (await ctx()).effective.limits["limit.products"];
    expect((await staff.put(`/platform/tenants/${tenantId}/addons/${id}`, { qty: 2 })).status).toBe(204);
    expect((await ctx()).effective.limits["limit.products"]).toBe(base + 200);
    expect((await staff.put(`/platform/tenants/${tenantId}/addons/${id}`, { qty: 9 })).status).toBe(400);
    expect((await staff.put(`/platform/tenants/${tenantId}/addons/${id}`, { qty: 0 })).status).toBe(204);
    const c = await ctx();
    expect(c.effective.limits["limit.products"]).toBe(base);
    // the row is ended, never deleted
    const rows = await admin.query("select ends_at from tenant_addons where tenant_id = $1 and addon_id = $2", [tenantId, id]);
    expect(rows.rows[0].ends_at).not.toBeNull();
  });
});

describe("shops", () => {
  it("adds a feature override that reaches /context, then revokes it", async () => {
    expect((await ctx()).effective.features).not.toContain("delivery.courier_api");
    const res = await staff.post(`/platform/tenants/${tenantId}/overrides`, { kind: "feature", key: "delivery.courier_api", value: true, reason: "Pilot with Pathao" });
    expect(res.status).toBe(204);
    const c = await ctx();
    expect(c.effective.features).toContain("delivery.courier_api");
    const ov = c.overrides.find((o: { key: string }) => o.key === "delivery.courier_api");
    expect((await staff.post(`/platform/tenants/${tenantId}/overrides/${ov.id}/revoke`)).status).toBe(204);
    expect((await ctx()).effective.features).not.toContain("delivery.courier_api");
    expect((await staff.post(`/platform/tenants/${tenantId}/overrides/${ov.id}/revoke`)).status).toBe(409);
    expect((await staff.post(`/platform/tenants/${tenantId}/overrides`, { kind: "limit", key: "limit.staff", value: 5, reason: "ok", expiresAt: "2000-01-01T00:00:00.000Z" })).status).toBe(400);
  });

  it("moves the shop through the lifecycle; disallowed moves are refused", async () => {
    expect((await staff.post(`/platform/tenants/${tenantId}/status`, { to: "closed", reason: "Not allowed from active" })).status).toBe(409);
    expect((await staff.post(`/platform/tenants/${tenantId}/status`, { to: "suspended", reason: "Fraud check" })).status).toBe(204);
    expect((await ctx()).effective.mode).toBe("locked");
    expect((await staff.post(`/platform/tenants/${tenantId}/status`, { to: "active", reason: "Cleared" })).status).toBe(204);
    expect((await ctx()).effective.mode).toBe("full");
    const events = (await staff.get("/platform/state")).body.events.filter((e: { tenantId: string }) => e.tenantId === tenantId);
    expect(events[0]).toMatchObject({ from: "suspended", to: "active", reason: "Cleared" });
    expect(events[0].actor).toMatch(/owner person/);
    expect((await viewer.post(`/platform/tenants/${tenantId}/status`, { to: "suspended", reason: "nope nope" })).status).toBe(403);
  });

  it("changes the plan now or at renewal; a downgrade over the limits is blocked", async () => {
    const versions = (await staff.get("/platform/state")).body.catalog.versions;
    const growth = versions.filter((v: { planId: string }) => v.planId === "plan_growth").sort((a: { version: number }, b: { version: number }) => b.version - a.version)[0];
    const lite = versions.find((v: { planId: string }) => v.planId === "plan_lite");

    expect((await staff.post(`/platform/tenants/${tenantId}/plan`, { versionId: growth.id, timing: "renewal" })).status).toBe(204);
    expect((await ctx()).tenant.pendingPlanVersionId).toBe(growth.id);
    expect((await staff.post(`/platform/tenants/${tenantId}/plan`, { versionId: growth.id, timing: "now" })).status).toBe(204);
    const c = await ctx();
    expect(c.tenant.planVersionId).toBe(growth.id);
    expect(c.tenant.pendingPlanVersionId).toBeNull();

    await admin.query("insert into tenant_usage (tenant_id, key, used) values ($1, 'limit.products', 100000) on conflict (tenant_id, key) do update set used = 100000", [tenantId]);
    const blocked = await staff.post(`/platform/tenants/${tenantId}/plan`, { versionId: lite.id, timing: "now" });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("limit_reached");
  });

  it("every change above is in the audit log with the staff member's name", async () => {
    const audit = (await staff.get("/platform/state")).body.audit.filter((a: { tenantId: string | null }) => a.tenantId === tenantId);
    const actions = new Set(audit.map((a: { action: string }) => a.action));
    for (const a of ["tenant.override.add", "tenant.override.revoke", "tenant.status", "tenant.plan", "tenant.addon"]) expect(actions).toContain(a);
    expect(audit.every((a: { actor: string }) => a.actor.length > 0)).toBe(true);
  });
});
