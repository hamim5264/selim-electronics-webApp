// H1 part 3: idempotency keys, registered tills + PIN switching, support sessions with owner
// consent, platform settings, team invites, the global throttle and the OpenAPI document.
import type { INestApplication } from "@nestjs/common";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ENV } from "../src/config/env.js";
import { TokenService } from "../src/common/auth/token.service.js";
import { hashSecret } from "../src/common/crypto/passwords.js";
import { totpAt } from "../src/common/crypto/totp.js";
import { newId } from "../src/common/ids.js";
import { PlatformDb } from "../src/db/platform-db.js";
import { TenantDb } from "../src/db/tenant-db.js";
import { SystemJobs } from "../src/jobs/system.jobs.js";
import { client, connect, startApp } from "./setup/helpers.js";

type Client = ReturnType<typeof client>;
let app: INestApplication;
let url: string;
let admin: pg.Client;
let owner: Client;
let staff: Client;
let viewer: Client;
let tenantId: string;
const slug = `ac-${newId().slice(-8)}`;
const key = () => `key-${newId()}`;

async function staffClient(role: string): Promise<Client> {
  const email = `${role}-${newId().slice(-6)}@devengine.test`;
  await admin.query("insert into platform_users (id, email, name, password_hash, role) values ($1, $2, $3, $4, $5)", [newId(), email, `${role} person`, await hashSecret("platform-pass-123"), role]);
  const c = client(url);
  const login = await c.post("/platform/auth/login", { email, password: "platform-pass-123" });
  const done = await c.post("/platform/auth/totp", { ticket: login.body.ticket, code: totpAt(login.body.secret, Date.now()) });
  expect(done.status).toBe(200);
  return c;
}

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  staff = await staffClient("owner");
  viewer = await staffClient("viewer");

  owner = client(url);
  const phone = `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const otp = await owner.post("/auth/otp/send", { phone, purpose: "signup" });
  await owner.post("/auth/signup", { phone, code: otp.body.devCode, name: "Access Owner", password: "a-strong-pass-1" });
  const appRes = await owner.post("/applications", { businessName: "Access Shop", slug, ownerName: "Access Owner", requestedPlanId: "plan_starter" });
  const approved = await staff.post(`/platform/applications/${appRes.body.id}/approve`, { planId: "plan_starter", trialDays: 0 });
  tenantId = approved.body.approvedTenantId;
  await owner.post("/auth/refresh");
});

afterAll(async () => {
  await admin?.end();
  await app?.close();
});

describe("approval", () => {
  it("starts the usage counters for staff and branches", async () => {
    const ctx = (await owner.get(`/t/${slug}/context`)).body;
    expect(ctx.usage["limit.staff"]).toBe(1);
    expect(ctx.usage["limit.branches"]).toBe(1);
    expect(ctx.support).toBeNull();
    expect(ctx.viaSupport).toBe(false);
  });
});

describe("Idempotency-Key", () => {
  it("is required on an idempotent POST", async () => {
    const res = await owner.post(`/t/${slug}/devices`, { name: "Counter 1" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_failed");
  });

  it("replays the first response for the same key and body, and refuses a different body", async () => {
    const k = key();
    const first = await owner.send("POST", `/t/${slug}/devices`, { name: "Counter 1" }, { "idempotency-key": k });
    expect(first.status).toBe(201);
    const again = await owner.send("POST", `/t/${slug}/devices`, { name: "Counter 1" }, { "idempotency-key": k });
    expect(again.status).toBe(201);
    expect(again.res.headers.get("idempotent-replayed")).toBe("true");
    expect(again.body.device.id).toBe(first.body.device.id);
    const other = await owner.send("POST", `/t/${slug}/devices`, { name: "Counter 2" }, { "idempotency-key": k });
    expect(other.status).toBe(422);
    expect(other.body.error.code).toBe("idempotency_mismatch");
  });

  it("runs once when the same key arrives in parallel", async () => {
    const k = key();
    const before = (await owner.get(`/t/${slug}/devices`)).body.length;
    const results = await Promise.all(
      Array.from({ length: 6 }, () => owner.send("POST", `/t/${slug}/devices`, { name: "Parallel till" }, { "idempotency-key": k })),
    );
    for (const r of results) expect([201, 409]).toContain(r.status);
    const ids = new Set(results.filter((r) => r.status === 201).map((r) => r.body.device.id));
    expect(ids.size).toBe(1);
    expect((await owner.get(`/t/${slug}/devices`)).body.length).toBe(before + 1);
  });

  it("is kept per shop: the purge job deletes only expired keys", async () => {
    const expired = newId();
    await admin.query(
      "insert into idempotency_keys (id, tenant_id, key, method, path, request_hash, expires_at) values ($1, $2, $3, 'POST', '/x', 'h', now() - interval '1 day')",
      [expired, tenantId, key()],
    );
    const live = (await admin.query("select count(*)::int n from idempotency_keys where tenant_id = $1 and expires_at > now()", [tenantId])).rows[0].n;
    const jobs = new SystemJobs(app.get(ENV), app.get(PlatformDb), app.get(TenantDb));
    expect(await jobs.purgeIdempotencyKeys()).toBeGreaterThanOrEqual(1);
    expect((await admin.query("select 1 from idempotency_keys where id = $1", [expired])).rowCount).toBe(0);
    expect((await admin.query("select count(*)::int n from idempotency_keys where tenant_id = $1", [tenantId])).rows[0].n).toBe(live);
  });
});

describe("tills and PIN switching", () => {
  let deviceToken: string;
  let memberId: string;
  const till = () => client(url);

  beforeAll(async () => {
    const created = await owner.send("POST", `/t/${slug}/devices`, { name: "Front till" }, { "idempotency-key": key() });
    deviceToken = created.body.deviceToken;
    memberId = (await owner.get(`/t/${slug}/context`)).body.member.id;
    expect((await owner.put(`/t/${slug}/me/pin`, { pin: "4821" })).status).toBe(204);
  });

  it("refuses an unknown till", async () => {
    const res = await till().send("GET", `/t/${slug}/till/members`, undefined, { "x-device-token": "not-a-real-token" });
    expect(res.status).toBe(401);
  });

  it("lists staff with a PIN and switches with the right PIN", async () => {
    const t = till();
    const members = await t.send("GET", `/t/${slug}/till/members`, undefined, { "x-device-token": deviceToken });
    expect(members.status).toBe(200);
    expect(members.body).toEqual([expect.objectContaining({ id: memberId, name: "Access Owner", locked: false })]);

    const ok = await t.send("POST", `/t/${slug}/till/switch`, { memberId, pin: "4821" }, { "x-device-token": deviceToken });
    expect(ok.status).toBe(200);
    const ctx = await t.get(`/t/${slug}/context`); // the till now acts as that member
    expect(ctx.status).toBe(200);
    expect(ctx.body.member.id).toBe(memberId);
  });

  it("renews a PIN sign-in on the same till only", async () => {
    const t = till();
    const inn = (await t.send("POST", `/t/${slug}/till/switch`, { memberId, pin: "4821" }, { "x-device-token": deviceToken })).body;
    const renew = (token: string, device = deviceToken) => till().send("POST", `/t/${slug}/till/renew`, {}, { "x-device-token": device, authorization: `Bearer ${token}` });
    const next = await renew(inn.accessToken);
    expect(next.status).toBe(200);
    expect((await renew(next.body.accessToken)).body.memberId).toBe(memberId);
    const other = (await owner.send("POST", `/t/${slug}/devices`, { name: "Other till" }, { "idempotency-key": key() })).body.deviceToken;
    expect((await renew(inn.accessToken, other)).status).toBe(401);
    // an ordinary sign-in is renewed with its refresh cookie, never this way
    const tokens = app.get(TokenService);
    const userId = inn.userId;
    const deviceId = (await tokens.verify(inn.accessToken, "shop")).did;
    // back after an hour without a connection: the token ran out, the PIN still counts
    const old = await tokens.sign({ sub: userId, aud: "shop", did: deviceId, pin: Math.floor(Date.now() / 1000) - 2 * 3600 }, -3600);
    expect((await till().send("GET", `/t/${slug}/context`, undefined, { authorization: `Bearer ${old}` })).status).toBe(401);
    expect((await renew(old)).status).toBe(200);
    expect((await renew(await tokens.sign({ sub: userId, aud: "shop" }))).status).toBe(401);
    expect((await renew(await tokens.sign({ sub: userId, aud: "shop", did: deviceId, pin: Math.floor(Date.now() / 1000) - 13 * 3600 }))).status).toBe(401);
  });

  it("locks the PIN after 5 wrong tries; the owner's reset clears it", async () => {
    const t = till();
    for (let i = 0; i < 5; i++) {
      const bad = await t.send("POST", `/t/${slug}/till/switch`, { memberId, pin: "0000" }, { "x-device-token": deviceToken });
      expect(bad.status).toBe(401);
    }
    const locked = await t.send("POST", `/t/${slug}/till/switch`, { memberId, pin: "4821" }, { "x-device-token": deviceToken });
    expect(locked.status).toBe(429);
    const list = await t.send("GET", `/t/${slug}/till/members`, undefined, { "x-device-token": deviceToken });
    expect(list.body).toEqual([expect.objectContaining({ id: memberId, locked: true })]);

    expect((await owner.post(`/t/${slug}/members/${memberId}/pin/reset`)).status).toBe(204);
    expect((await owner.put(`/t/${slug}/me/pin`, { pin: "7310" })).status).toBe(204);
    const back = await t.send("POST", `/t/${slug}/till/switch`, { memberId, pin: "7310" }, { "x-device-token": deviceToken });
    expect(back.status).toBe(200);
    const audit = await admin.query("select action from audit_log where tenant_id = $1 and action like 'pin.%'", [tenantId]);
    expect(audit.rows.map((r) => r.action)).toEqual(expect.arrayContaining(["pin.set", "pin.switch", "pin.locked", "pin.reset"]));
  });

  it("stops working once the till is revoked", async () => {
    const devices = (await owner.get(`/t/${slug}/devices`)).body as { id: string; name: string }[];
    const front = devices.find((d) => d.name === "Front till")!;
    expect((await owner.post(`/t/${slug}/devices/${front.id}/revoke`)).body.revokedAt).not.toBeNull();
    const res = await till().send("POST", `/t/${slug}/till/switch`, { memberId, pin: "7310" }, { "x-device-token": deviceToken });
    expect(res.status).toBe(401);
  });
});

describe("support sessions", () => {
  let sessionId: string;
  const supportClient = async (id: string) => {
    const s = client(url);
    const tok = await staff.post(`/platform/support-sessions/${id}/token`);
    s.token = tok.body.accessToken;
    staff.token = undefined;
    await staff.post("/platform/auth/refresh"); // the token() call replaced the staff client's own token
    return { s, tok };
  };

  it("needs a support role", async () => {
    const res = await viewer.post(`/platform/tenants/${tenantId}/support-sessions`, { reason: "Checking a stock problem", emergency: false });
    expect(res.status).toBe(403);
  });

  it("waits for the owner, who sees the request in /context", async () => {
    const res = await staff.post(`/platform/tenants/${tenantId}/support-sessions`, { reason: "Owner asked about a stock problem" });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("requested");
    sessionId = res.body.id;
    const ctx = (await owner.get(`/t/${slug}/context`)).body;
    expect(ctx.support).toMatchObject({ id: sessionId, status: "requested" });

    const again = await staff.post(`/platform/tenants/${tenantId}/support-sessions`, { reason: "A second request for the shop" });
    expect(again.status).toBe(409);
    const early = await staff.post(`/platform/support-sessions/${sessionId}/token`);
    expect(early.status).toBe(403);
  });

  it("opens the shop to support after the owner approves, never money, every request audited", async () => {
    const ok = await owner.post(`/t/${slug}/support-sessions/${sessionId}/approve`);
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe("active");

    const { s, tok } = await supportClient(sessionId);
    expect(tok.body.slug).toBe(slug);
    const ctx = await s.get(`/t/${slug}/context`);
    expect(ctx.status).toBe(200);
    expect(ctx.body.viaSupport).toBe(true);
    // support can't change the shop's people or PINs
    expect((await s.put(`/t/${slug}/me/pin`, { pin: "1111" })).status).toBe(403);
    // a support token never opens another shop or Super Admin routes
    expect((await s.get(`/t/someone-else/context`)).status).toBe(404);
    expect((await s.get(`/platform/state`)).status).toBe(401);

    const rows = await admin.query("select actor_kind, details from audit_log where tenant_id = $1 and action = 'support.request'", [tenantId]);
    expect(rows.rowCount).toBeGreaterThanOrEqual(1);
    expect(rows.rows[0].actor_kind).toBe("support");
  });

  it("ends when the owner ends it", async () => {
    const { s } = await supportClient(sessionId);
    expect((await owner.post(`/t/${slug}/support-sessions/${sessionId}/end`)).body.status).toBe("ended");
    const res = await s.get(`/t/${slug}/context`);
    expect(res.status).toBe(401);
    expect((await owner.get(`/t/${slug}/context`)).body.support).toBeNull();
  });

  it("emergency access starts at once and Super Admin can end it", async () => {
    const res = await staff.post(`/platform/tenants/${tenantId}/support-sessions`, { reason: "Sales are failing for every cashier", emergency: true });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: "active", emergency: true });
    const { s } = await supportClient(res.body.id);
    expect((await s.get(`/t/${slug}/context`)).status).toBe(200);
    expect((await owner.get(`/t/${slug}/context`)).body.support).toMatchObject({ emergency: true, status: "active" });
    expect((await staff.post(`/platform/support-sessions/${res.body.id}/end`)).body.status).toBe("ended");
    expect((await s.get(`/t/${slug}/context`)).status).toBe(401);
    const list = await staff.get(`/platform/tenants/${tenantId}/support-sessions`);
    expect(list.body.length).toBe(2);
  });

  it("only the owner decides", async () => {
    const res = await staff.post(`/platform/tenants/${tenantId}/support-sessions`, { reason: "One more check on the till setup" });
    const { s } = await (async () => ({ s: client(url) }))();
    expect((await s.post(`/t/${slug}/support-sessions/${res.body.id}/approve`)).status).toBe(401);
    expect((await owner.post(`/t/${slug}/support-sessions/${res.body.id}/decline`)).body.status).toBe("declined");
  });
});

describe("platform settings", () => {
  it("starts from defaults and is part of /platform/state", async () => {
    const res = await staff.get("/platform/settings");
    expect(res.status).toBe(200);
    expect(res.body.general.defaultLang).toBe("en");
    expect((await staff.get("/platform/state")).body.settings.lifecycle.trialDays).toBe(res.body.lifecycle.trialDays);
  });

  it("only settings.edit may save, and values are validated", async () => {
    const general = { name: "DevEngine POS", supportWhatsapp: "01700000000", supportEmail: "help@devengine.test", defaultLang: "bn" };
    expect((await viewer.put("/platform/settings/general", general)).status).toBe(403);
    expect((await staff.put("/platform/settings/general", { ...general, supportEmail: "nope" })).status).toBe(400);
    expect((await staff.put("/platform/settings/unknown", {})).status).toBe(404);
    expect((await staff.put("/platform/settings/general", general)).status).toBe(204);
    expect((await staff.get("/platform/settings")).body.general.defaultLang).toBe("bn");
  });

  it("new shops get the default language; reserved addresses can't be used", async () => {
    const reserved = `res-${newId().slice(-6)}`;
    const current = (await staff.get("/platform/settings")).body.reservedSlugs as string[];
    expect((await staff.put("/platform/settings/reservedSlugs", [...current, reserved])).status).toBe(204);

    const o = client(url);
    const phone = `016${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    const otp = await o.post("/auth/otp/send", { phone, purpose: "signup" });
    await o.post("/auth/signup", { phone, code: otp.body.devCode, name: "Lang Owner", password: "a-strong-pass-1" });
    expect((await o.get(`/applications/slug-available?slug=${reserved}`)).body.available).toBe(false);
    expect((await o.post("/applications", { businessName: "Reserved Shop", slug: reserved, ownerName: "Lang Owner", requestedPlanId: "plan_lite" })).status).toBe(409);

    const s2 = `bn-${newId().slice(-8)}`;
    const a = await o.post("/applications", { businessName: "Bangla Shop", slug: s2, ownerName: "Lang Owner", requestedPlanId: "plan_lite" });
    await staff.post(`/platform/applications/${a.body.id}/approve`, { planId: "plan_lite", trialDays: 0 });
    await o.post("/auth/refresh");
    expect((await o.get(`/t/${s2}/context`)).body.tenant.defaultLang).toBe("bn");
    await staff.put("/platform/settings/general", { name: "DevEngine POS", supportWhatsapp: "", supportEmail: "", defaultLang: "en" });
  });
});

describe("platform team", () => {
  it("invites, accepts with a password, then signs in with 2FA setup", async () => {
    const email = `new-${newId().slice(-6)}@devengine.test`;
    expect((await viewer.post("/platform/team", { name: "New Person", email, role: "support" })).status).toBe(403);
    const inv = await staff.post("/platform/team", { name: "New Person", email, role: "support" });
    expect(inv.status).toBe(201);
    expect(inv.body.member.status).toBe("invited");
    const token = new URL(inv.body.setupUrl).hash.slice(1);
    expect(token.length).toBeGreaterThan(20);
    expect((await staff.post("/platform/team", { name: "Twice", email, role: "viewer" })).status).toBe(409);

    const c = client(url);
    expect((await c.post("/platform/auth/login", { email, password: "chosen-password-1" })).status).toBe(401);
    expect((await c.post("/platform/auth/invite/check", { token })).body).toEqual({ name: "New Person", email, purpose: "invite" });
    expect((await c.post("/platform/auth/invite/accept", { token, password: "short" })).status).toBe(400);
    expect((await c.post("/platform/auth/invite/accept", { token, password: "chosen-password-1" })).status).toBe(204);
    expect((await c.post("/platform/auth/invite/accept", { token, password: "chosen-password-1" })).status).toBe(404);

    const login = await c.post("/platform/auth/login", { email, password: "chosen-password-1" });
    expect(login.status).toBe(200);
    expect(login.body.step).toBe("totp_setup");
    expect((await staff.post(`/platform/team/${inv.body.member.id}/invite`)).status).toBe(409);
  });

  it("changes roles and access, but never your own", async () => {
    const me = (await staff.get("/platform/me")).body;
    const other = (await viewer.get("/platform/me")).body;
    const changed = await staff.put(`/platform/team/${other.id}`, { role: "reviewer" });
    expect(changed.body.role).toBe("reviewer");
    expect((await staff.put(`/platform/team/${me.id}`, { status: "disabled" })).status).toBe(403);

    expect((await staff.put(`/platform/team/${other.id}`, { status: "disabled" })).body.status).toBe("disabled");
    // a disabled member's refresh stops working at once
    expect((await viewer.post("/platform/auth/refresh")).status).toBe(401);
  });
});

describe("OpenAPI", () => {
  it("documents the routes with their request bodies", async () => {
    const res = await client(url).get("/docs");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.1.0");
    const post = res.body.paths["/api/v1/t/{slug}/devices"].post;
    expect(post.security).toEqual([{ shopBearer: [] }]);
    expect(post.requestBody.content["application/json"].schema.properties.name).toBeDefined();
    expect(res.body.paths["/api/v1/platform/team"].post.security).toEqual([{ platformBearer: [] }]);
  });
});

describe("throttle", () => {
  it("answers 429 once an IP passes its budget, but never counts health checks", async () => {
    const small = await startApp({ THROTTLE_PER_MIN: "5", STOREFRONT_KEY: "the-storefront-server-key" });
    try {
      const c = client(small.url);
      for (let i = 0; i < 8; i++) expect((await c.get("/health")).status).toBe(200);
      const codes: number[] = [];
      // 12 calls: even if a minute boundary falls in between, one window sees more than 5
      for (let i = 0; i < 12; i++) codes.push((await c.get("/catalog")).status);
      expect(codes.slice(0, 5).filter((s) => s === 200).length).toBe(5);
      expect(codes).toContain(429);
      // The storefront server asks for every visitor from one address: its key lets it read, nothing else.
      const as = (key: string, method = "GET") => c.send(method, method === "GET" ? "/catalog" : "/auth/login", undefined, { "x-storefront-key": key });
      expect((await as("the-storefront-server-key")).status).toBe(200);
      expect((await as("a-wrong-key")).status).toBe(429);
      expect((await as("the-storefront-server-key", "POST")).status).toBe(429);
    } finally {
      await small.app.close();
    }
  });
});
