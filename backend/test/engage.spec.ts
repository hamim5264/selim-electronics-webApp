// H1 leftovers: feature flags, announcements, support tickets, personal preferences, and the
// Super Admin network allowlist + session length.
import type { INestApplication } from "@nestjs/common";
import { rolloutBucket } from "@devengine/core/platform/rules";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { badIpEntries, ipAllowed } from "../src/common/ip-allow.js";
import { newId } from "../src/common/ids.js";
import { connect, startApp } from "./setup/helpers.js";
import { approvedShop, memberClient, staffClient, type Client } from "./setup/shop.js";

let app: INestApplication;
let url: string;
let admin: pg.Client;
let staff: Client & { staffId: string };
let helper: Client & { staffId: string };
let viewer: Client;
let a: Awaited<ReturnType<typeof approvedShop>>;
let b: Awaited<ReturnType<typeof approvedShop>>;
const ctx = async (s: typeof a) => (await s.owner.get(`/t/${s.slug}/context`)).body;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  helper = await staffClient(url, admin, "support");
  viewer = await staffClient(url, admin, "viewer");
  a = await approvedShop(url, staff);
  b = await approvedShop(url, staff);
});
afterAll(async () => {
  await admin?.query("delete from platform_settings where key = 'security'");
  await admin?.end();
  await app?.close();
});

describe("feature flags", () => {
  const key = `flag.t_${newId().slice(-8)}`;
  const flag = { label: "New thing", description: "", mode: "tenants", percent: 0, tenantIds: [] as string[] };

  it("reaches only the chosen shops, then a fixed share of shops, then everyone", async () => {
    expect((await staff.put(`/platform/flags/${key}`, { ...flag, tenantIds: [a.tenantId] })).status).toBe(200);
    expect((await ctx(a)).flags).toContain(key);
    expect((await ctx(b)).flags).not.toContain(key);

    const bucket = rolloutBucket(key, b.tenantId);
    await staff.put(`/platform/flags/${key}`, { ...flag, mode: "percent", percent: bucket });
    expect((await ctx(b)).flags).not.toContain(key);
    await staff.put(`/platform/flags/${key}`, { ...flag, mode: "percent", percent: bucket + 1 });
    expect((await ctx(b)).flags).toContain(key);

    await staff.put(`/platform/flags/${key}`, { ...flag, mode: "off" });
    expect((await ctx(a)).flags).not.toContain(key);
    expect((await staff.get("/platform/state")).body.flags.find((f: { key: string }) => f.key === key).mode).toBe("off");
  });

  it("needs the right role and a valid key", async () => {
    expect((await viewer.put(`/platform/flags/${key}`, flag)).status).toBe(403);
    expect((await staff.put("/platform/flags/Bad-Key", flag)).body.error.code).toBe("validation_failed");
  });
});

describe("announcements", () => {
  const target = { plans: [], verticals: [], statuses: [], districts: [], tenantIds: [] as string[] };
  const base = { kind: "banner", tone: "info", titleEn: "Hello shops", titleBn: "", bodyEn: "Something new", bodyBn: "", ctaLabel: null, ctaUrl: null, target, startsAt: "2026-01-01T00:00:00Z", endsAt: null };
  const titles = async (s: typeof a) => (await ctx(s)).announcements.map((x: { titleEn: string }) => x.titleEn);

  it("shows in the shops it targets, while it is live, without saying who else gets it", async () => {
    const titleEn = `Only A ${newId().slice(-6)}`;
    const made = await staff.post("/platform/announcements", { ...base, titleEn, target: { ...target, tenantIds: [a.tenantId] } });
    expect(made.status).toBe(201);
    expect(await titles(a)).toContain(titleEn);
    expect(await titles(b)).not.toContain(titleEn);
    expect((await ctx(a)).announcements[0].target).toBeUndefined();

    await staff.put(`/platform/announcements/${made.body.id}`, { ...base, titleEn, startsAt: "2099-01-01T00:00:00Z" });
    expect(await titles(a)).not.toContain(titleEn);
    await staff.put(`/platform/announcements/${made.body.id}`, { ...base, titleEn, target: { ...target, plans: ["plan_starter"] } });
    expect(await titles(b)).toContain(titleEn);

    expect((await staff.send("DELETE", `/platform/announcements/${made.body.id}`)).status).toBe(204);
    expect(await titles(b)).not.toContain(titleEn);
  });

  it("refuses unsafe links, a bad period and the wrong role", async () => {
    expect((await staff.post("/platform/announcements", { ...base, ctaLabel: "Go", ctaUrl: "javascript:alert(1)" })).status).toBe(400);
    expect((await staff.post("/platform/announcements", { ...base, ctaLabel: "Go", ctaUrl: "//evil.test" })).status).toBe(400);
    expect((await staff.post("/platform/announcements", { ...base, endsAt: "2025-01-01T00:00:00Z" })).status).toBe(400);
    expect((await helper.post("/platform/announcements", base)).status).toBe(403);
  });
});

describe("support tickets", () => {
  const open = (c: Client, slug: string, subject = "Printer prints blank") => c.post(`/t/${slug}/tickets`, { subject, category: "technical", body: "It stopped this morning." });

  it("goes shop → staff → shop, and internal notes never reach the shop", async () => {
    const t = (await open(a.owner, a.slug)).body;
    expect(t.number).toMatch(/^SUP-\d{4,}$/);
    expect(t.status).toBe("open");
    expect(new Date(t.slaDueAt).getTime() - Date.now()).toBeGreaterThan(23 * 3600_000);

    expect((await helper.post(`/platform/tickets/${t.id}/messages`, { body: "secret note", internal: true })).body.status).toBe("open");
    const answered = (await helper.post(`/platform/tickets/${t.id}/messages`, { body: "Please restart it." })).body;
    expect(answered.status).toBe("pending");
    expect(answered.assigneeId).toBe(helper.staffId);
    expect(answered.messages.map((m: { from: string }) => m.from)).toEqual(["shop", "note", "staff"]);

    const mine = (await a.owner.get(`/t/${a.slug}/tickets`)).body.find((x: { id: string }) => x.id === t.id);
    expect(mine.messages.map((m: { from: string }) => m.from)).toEqual(["shop", "staff"]);
    expect(JSON.stringify(mine)).not.toContain("secret note");

    expect((await helper.patch(`/platform/tickets/${t.id}`, { status: "solved" })).body.status).toBe("solved");
    const again = await a.owner.post(`/t/${a.slug}/tickets/${t.id}/messages`, { body: "Still broken." });
    expect(again.body.status).toBe("open");
    expect((await a.owner.post(`/t/${a.slug}/tickets/${t.id}/close`)).body.status).toBe("solved");
  });

  it("the database itself hides notes from a shop and refuses a shop writing as staff", async () => {
    const t = (await open(a.owner, a.slug)).body;
    await helper.post(`/platform/tickets/${t.id}/messages`, { body: "hidden", internal: true });
    const db = await connect("app");
    try {
      await db.query("begin");
      await db.query("select set_config('app.tenant_id', $1, true)", [a.tenantId]);
      expect((await db.query("select kind from support_messages where ticket_id = $1", [t.id])).rows).toEqual([{ kind: "shop" }]);
      await expect(
        db.query("insert into support_messages (id, tenant_id, ticket_id, kind, author_id, author_name, body) values ($1, $2, $3, 'staff', $1, 'Fake', 'x')", [newId(), a.tenantId, t.id]),
      ).rejects.toThrow(/row-level security/);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });

  it("stays inside the shop, and a cashier sees only their own", async () => {
    const t = (await open(a.owner, a.slug)).body;
    expect((await b.owner.post(`/t/${b.slug}/tickets/${t.id}/messages`, { body: "hello" })).status).toBe(404);
    expect((await b.owner.get(`/t/${b.slug}/tickets`)).body).toEqual([]);
    const cashier = await memberClient(url, admin, a.tenantId, "role_cashier");
    expect((await cashier.get(`/t/${a.slug}/tickets`)).body).toEqual([]);
    const own = (await open(cashier, a.slug, "My login")).body;
    expect((await cashier.get(`/t/${a.slug}/tickets`)).body.map((x: { id: string }) => x.id)).toEqual([own.id]);
    expect((await cashier.post(`/t/${a.slug}/tickets/${t.id}/close`)).status).toBe(404);
  });

  it("priority changes the deadline; only people who answer tickets can be assigned", async () => {
    const t = (await open(a.owner, a.slug)).body;
    const urgent = (await helper.patch(`/platform/tickets/${t.id}`, { priority: "urgent" })).body;
    expect(new Date(urgent.slaDueAt).getTime() - Date.now()).toBeLessThanOrEqual(2 * 3600_000);
    expect((await helper.patch(`/platform/tickets/${t.id}`, { assigneeId: newId() })).status).toBe(400);
    expect((await helper.patch(`/platform/tickets/${t.id}`, { assigneeId: staff.staffId })).body.assigneeId).toBe(staff.staffId);
    expect((await viewer.patch(`/platform/tickets/${t.id}`, { status: "solved" })).status).toBe(403);
  });

  it("works while the shop is suspended", async () => {
    await admin.query("update tenants set status = 'suspended' where id = $1", [b.tenantId]);
    try {
      expect((await open(b.owner, b.slug, "Why am I suspended?")).status).toBe(201);
    } finally {
      await admin.query("update tenants set status = 'active' where id = $1", [b.tenantId]);
    }
  });
});

describe("personal preferences", () => {
  it("keeps what was set on every device and merges closed announcements", async () => {
    const [x, y] = [newId(), newId()];
    await a.owner.patch("/me/prefs", { lang: "bn", dismissed: [x] });
    const saved = await a.owner.patch("/me/prefs", { dismissed: [y] });
    expect(saved.body).toEqual({ lang: "bn", dismissed: [x, y] });
    expect((await a.owner.get("/me")).body.user.prefs).toEqual({ lang: "bn", dismissed: [x, y] });
    expect((await a.owner.patch("/me/prefs", { lang: "fr" })).status).toBe(400);
  });
});

describe("Super Admin security settings", () => {
  const security = { require2fa: true, sessionHours: 2, ipAllowlist: "" };

  it("understands addresses and ranges", () => {
    expect(badIpEntries("10.0.0.0/8\n# office\n203.0.113.4, nonsense\n10.0.0.0/99")).toEqual(["nonsense", "10.0.0.0/99"]);
    expect(ipAllowed("", "198.51.100.1")).toBe(true);
    expect(ipAllowed("203.0.113.0/24", "::ffff:203.0.113.9")).toBe(true);
    expect(ipAllowed("203.0.113.0/24", "198.51.100.1")).toBe(false);
    expect(ipAllowed("2001:db8::/32", "2001:db8::1")).toBe(true);
    expect(ipAllowed("203.0.113.0/24", undefined)).toBe(false);
  });

  it("refuses a list that locks the caller out, and enforces a saved one", async () => {
    expect((await staff.put("/platform/settings/security", { ...security, ipAllowlist: "203.0.113.4" })).status).toBe(400);
    expect((await staff.put("/platform/settings/security", { ...security, ipAllowlist: "hello" })).status).toBe(400);
    expect((await staff.put("/platform/settings/security", { ...security, ipAllowlist: "127.0.0.1\n203.0.113.4" })).status).toBe(204);
    const other = { "x-forwarded-for": "198.51.100.7" };
    const refused = await helper.send("POST", "/platform/auth/refresh", {}, other);
    expect(refused.status).toBe(403);
    expect((await staff.post("/platform/auth/refresh")).status).toBe(200);
  });

  it("ends a session after the chosen hours", async () => {
    const c = await staffClient(url, admin, "viewer");
    const { rows } = await admin.query("select extract(epoch from expires_at - now()) s from platform_sessions where platform_user_id = $1", [c.staffId]);
    expect(Number(rows[0].s)).toBeLessThanOrEqual(2 * 3600);
    expect(Number(rows[0].s)).toBeGreaterThan(2 * 3600 - 120);
  });
});
