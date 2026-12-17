import type pg from "pg";
import { hashSecret } from "../../src/common/crypto/passwords.js";
import { totpAt } from "../../src/common/crypto/totp.js";
import { newId } from "../../src/common/ids.js";
import { client } from "./helpers.js";

export type Client = ReturnType<typeof client>;

/** A signed-in Super Admin staff member with this role. */
export async function staffClient(url: string, admin: pg.Client, role: string): Promise<Client & { staffId: string }> {
  const email = `${role}-${newId().slice(-6)}@devengine.test`;
  const staffId = newId();
  await admin.query("insert into platform_users (id, email, name, password_hash, role) values ($1, $2, $3, $4, $5)", [staffId, email, `${role} person`, await hashSecret("platform-pass-123"), role]);
  const c = client(url);
  const login = await c.post("/platform/auth/login", { email, password: "platform-pass-123" });
  const done = await c.post("/platform/auth/totp", { ticket: login.body.ticket, code: totpAt(login.body.secret, Date.now()) });
  if (done.status !== 200) throw new Error(`staff sign-in failed: ${JSON.stringify(done.body)}`);
  return Object.assign(c, { staffId });
}

export async function signUp(url: string, name: string): Promise<Client & { userId: string; phone: string }> {
  const c = client(url);
  const phone = `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const otp = await c.post("/auth/otp/send", { phone, purpose: "signup" });
  const done = await c.post("/auth/signup", { phone, code: otp.body.devCode, name, password: "a-strong-pass-1" });
  if (done.status !== 201) throw new Error(`sign-up failed: ${JSON.stringify(done.body)}`);
  return Object.assign(c, { userId: done.body.user.id as string, phone });
}

/** A real shop: sign-up → application → approval. Returns its owner's client. */
export async function approvedShop(url: string, staff: Client, plan = "plan_starter") {
  const slug = `sh-${newId().slice(-10)}`;
  const owner = await signUp(url, "Shop Owner");
  const a = await owner.post("/applications", { businessName: "Test Shop", slug, ownerName: "Shop Owner", requestedPlanId: plan });
  const approved = await staff.post(`/platform/applications/${a.body.id}/approve`, { planId: plan, trialDays: 0 });
  if (approved.status >= 300) throw new Error(`approval failed: ${JSON.stringify(approved.body)}`);
  await owner.post("/auth/refresh");
  return { slug, owner, tenantId: approved.body.approvedTenantId as string };
}

/** Adds a staff member with a system role to a shop and signs them in. */
export async function memberClient(url: string, admin: pg.Client, tenantId: string, roleId: string, branchIds: string[] = []) {
  const c = await signUp(url, roleId.startsWith("role_") ? roleId.replace("role_", "Test ") : "Test person");
  const memberId = newId();
  await admin.query("insert into tenant_members (id, tenant_id, user_id, role_id, branch_ids) values ($1, $2, $3, $4, $5::uuid[])", [memberId, tenantId, c.userId, roleId, branchIds]);
  return Object.assign(c, { memberId });
}
