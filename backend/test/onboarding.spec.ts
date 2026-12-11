// H1 exit path: sign-up → OTP → application → Super Admin (password + TOTP) approves →
// owner signs in → /t/:slug/context returns the same entitlements as the web app's resolver.
import type { INestApplication } from "@nestjs/common";
import { DEFAULT_PLAN_VERSIONS } from "@devengine/core/entitlements/plans";
import { resolveEntitlements } from "@devengine/core/entitlements/resolver";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashSecret } from "../src/common/crypto/passwords.js";
import { totpAt } from "../src/common/crypto/totp.js";
import { newId } from "../src/common/ids.js";
import { client, connect, startApp } from "./setup/helpers.js";

let app: INestApplication;
let url: string;
let admin: pg.Client;

const phone = () => `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const slug = `shop-${newId().slice(-8)}`;

async function signUp(c: ReturnType<typeof client>, p: string, name = "Test Owner") {
  const otp = await c.post("/auth/otp/send", { phone: p, purpose: "signup" });
  expect(otp.status).toBe(200);
  const res = await c.post("/auth/signup", { phone: p, code: otp.body.devCode, name, password: "a-strong-pass-1" });
  expect(res.status).toBe(201);
  return res;
}

async function platformSignIn(email: string, password: string) {
  const c = client(url);
  const login = await c.post("/platform/auth/login", { email, password });
  expect(login.status).toBe(200);
  expect(login.body.step).toBe("totp_setup");
  const done = await c.post("/platform/auth/totp", { ticket: login.body.ticket, code: totpAt(login.body.secret, Date.now()) });
  expect(done.status).toBe(200);
  return c;
}

async function createAdmin(role: string) {
  const email = `${role}-${newId().slice(-6)}@devengine.test`;
  await admin.query("insert into platform_users (id, email, name, password_hash, role) values ($1, $2, $3, $4, $5)", [
    newId(),
    email,
    `${role} person`,
    await hashSecret("platform-pass-123"),
    role,
  ]);
  return email;
}

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
});

afterAll(async () => {
  await admin?.end();
  await app?.close();
});

describe("shop owner sign-up to approved shop", () => {
  const owner = client("");
  const ownerPhone = phone();
  let staff: ReturnType<typeof client>;
  let applicationId: string;
  let tenantId: string;

  beforeAll(() => {
    Object.assign(owner, client(url));
  });

  it("signs up with an SMS code and gets a refresh cookie", async () => {
    const c = client(url);
    const res = await signUp(c, ownerPhone);
    expect(res.body.user.phone).toBe(`+880${ownerPhone.slice(1)}`);
    expect(c.jar.has("de_rt")).toBe(true);
    expect(res.res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    Object.assign(owner, c);
    staff = c;
  });

  it("refuses a second code within a minute, and a second account for the same number", async () => {
    const c = client(url);
    expect((await c.post("/auth/otp/send", { phone: ownerPhone, purpose: "signup" })).body.error.code).toBe("already_exists");
    const p = phone();
    expect((await c.post("/auth/otp/send", { phone: p, purpose: "signup" })).status).toBe(200);
    const again = await c.post("/auth/otp/send", { phone: p, purpose: "signup" });
    expect(again.status).toBe(429);
    expect(again.body.error.code).toBe("rate_limited");
  });

  it("locks a code after 5 wrong guesses", async () => {
    const c = client(url);
    const p = phone();
    const sent = await c.post("/auth/otp/send", { phone: p, purpose: "signup" });
    const wrong = sent.body.devCode === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await c.post("/auth/signup", { phone: p, code: wrong, name: "X Y", password: "a-strong-pass-1" });
    const right = await c.post("/auth/signup", { phone: p, code: sent.body.devCode, name: "X Y", password: "a-strong-pass-1" });
    expect(right.status).toBe(400);
    expect(right.body.error.message).toMatch(/Ask for a new one/);
  });

  it("submits a shop application (one open application per person)", async () => {
    const res = await staff.post("/applications", {
      businessName: "Test Electronics",
      slug,
      ownerName: "Test Owner",
      vertical: "electronics",
      district: "Dhaka",
      requestedPlanId: "plan_growth",
      details: { tradeLicence: "TRAD/123" },
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("pending");
    applicationId = res.body.id;
    expect((await staff.post("/applications", { businessName: "Other", slug: `x${slug}`, ownerName: "Test Owner", requestedPlanId: "plan_lite" })).status).toBe(409);
    expect((await client(url).get(`/applications/slug-available?slug=${slug}`)).body.available).toBe(false);
    const me = await staff.get("/me");
    expect(me.body.memberships).toEqual([]);
    expect(me.body.applications[0].id).toBe(applicationId);
  });

  it("keeps shop and Super Admin tokens apart", async () => {
    expect((await staff.get("/platform/applications")).status).toBe(401);
    const sa = await platformSignIn(await createAdmin("viewer"), "platform-pass-123");
    expect((await sa.get("/me")).status).toBe(401);
    // a viewer may look but not decide
    expect((await sa.get("/platform/applications?status=pending")).body.some((a: { id: string }) => a.id === applicationId)).toBe(true);
    expect((await sa.post(`/platform/applications/${applicationId}/approve`, {})).status).toBe(403);
  });

  it("Super Admin approves: the shop, its branch and the owner's membership exist", async () => {
    const sa = await platformSignIn(await createAdmin("reviewer"), "platform-pass-123");
    const res = await sa.post(`/platform/applications/${applicationId}/approve`, {});
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("approved");
    tenantId = res.body.approvedTenantId;
    expect((await sa.post(`/platform/applications/${applicationId}/approve`, {})).status).toBe(409);
    const audit = await admin.query("select action from audit_log where tenant_id = $1", [tenantId]);
    expect(audit.rows.map((r) => r.action)).toContain("application.approve");
  });

  it("the owner sees the shop and its context matches the web app's resolver", async () => {
    const me = await staff.get("/me");
    expect(me.body.memberships).toEqual([expect.objectContaining({ tenantId, slug, isOwner: true, roleId: "role_owner", status: "trialing" })]);

    const ctx = await staff.get(`/t/${slug}/context`);
    expect(ctx.status).toBe(200);
    const growth = DEFAULT_PLAN_VERSIONS.find((v) => v.id === "pv_growth_1")!;
    const expected = resolveEntitlements({ planVersion: growth, status: "trialing" });
    expect(ctx.body.effective.features).toEqual([...expected.features].sort());
    expect(ctx.body.effective.limits).toEqual(expected.limits);
    expect(ctx.body.effective.mode).toBe("full");
    expect(ctx.body.permissions).toEqual(["*"]);
    expect(ctx.body.branches).toHaveLength(1);
    expect(ctx.body.tenant.trialEndsAt).not.toBeNull();
  });

  it("a paused feature disappears from every shop's entitlements", async () => {
    await admin.query("insert into feature_settings (key, paused_at, paused_reason) values ('hr.payroll', now(), 'bug fix') on conflict (key) do update set paused_at = now()");
    try {
      const ctx = await staff.get(`/t/${slug}/context`);
      expect(ctx.body.effective.paused).toContain("hr.payroll");
      expect(ctx.body.effective.features).not.toContain("hr.payroll");
    } finally {
      await admin.query("update feature_settings set paused_at = null where key = 'hr.payroll'");
    }
  });

  it("another person can't open the shop (404, not 403)", async () => {
    const other = client(url);
    await signUp(other, phone(), "Other Person");
    const res = await other.get(`/t/${slug}/context`);
    expect(res.status).toBe(404);
  });

  it("signs in with phone or email and password; 10 wrong passwords lock it for 15 minutes", async () => {
    const c = client(url);
    expect((await c.post("/auth/login", { identifier: ownerPhone, password: "a-strong-pass-1" })).status).toBe(200);
    const p = phone();
    await signUp(client(url), p);
    for (let i = 0; i < 10; i++) expect((await c.post("/auth/login", { identifier: p, password: "wrong-pass" })).status).toBe(401);
    expect((await c.post("/auth/login", { identifier: p, password: "a-strong-pass-1" })).status).toBe(429);
  });
});

describe("refresh tokens", () => {
  it("rotates, and reusing an old token revokes the whole family", async () => {
    const c = client(url);
    await signUp(c, phone());
    const first = c.jar.get("de_rt")!;
    const r1 = await c.post("/auth/refresh");
    expect(r1.status).toBe(200);
    const second = c.jar.get("de_rt")!;
    expect(second).not.toBe(first);

    // the old token shows up again, after the 10-second race grace: theft
    await admin.query("update auth_sessions set replaced_at = now() - interval '1 minute' where replaced_at is not null");
    c.jar.set("de_rt", first);
    expect((await c.post("/auth/refresh")).body.error.details.reason).toBe("reused");
    c.jar.set("de_rt", second);
    expect((await c.post("/auth/refresh")).status).toBe(401);
  });

  it("logout ends the session", async () => {
    const c = client(url);
    await signUp(c, phone());
    const token = c.jar.get("de_rt")!;
    expect((await c.post("/auth/logout")).status).toBe(204);
    c.jar.set("de_rt", token);
    expect((await c.post("/auth/refresh")).status).toBe(401);
  });

  it("an access token is required, and an expired or forged one is refused", async () => {
    const c = client(url);
    expect((await c.get("/me")).status).toBe(401);
    c.token = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.forged";
    expect((await c.get("/me")).status).toBe(401);
  });
});

describe("Super Admin two-step sign-in", () => {
  it("needs the authenticator code every time, and a wrong code fails", async () => {
    const email = await createAdmin("owner");
    await platformSignIn(email, "platform-pass-123");
    const c = client(url);
    const login = await c.post("/platform/auth/login", { email, password: "platform-pass-123" });
    expect(login.body).toEqual({ step: "totp", ticket: expect.any(String) });
    expect((await c.post("/platform/auth/totp", { ticket: login.body.ticket, code: "000000" })).status).toBe(400);
    expect((await c.post("/platform/auth/login", { email, password: "nope" })).status).toBe(401);
    const row = await admin.query("select totp_secret_enc from platform_users where email = $1", [email]);
    expect(row.rows[0].totp_secret_enc).toMatch(/^v1\./);
  });
});
