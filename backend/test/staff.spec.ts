// Staff, roles, invitations and branches (H7): who may let whom do what.
import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { client, connect, startApp } from "./setup/helpers.js";
import { memberClient, signUp, staffClient, type Client } from "./setup/shop.js";
import { tillShop, type Till } from "./setup/till.js";

type Member = Awaited<ReturnType<typeof memberClient>>;
let app: NestExpressApplication, url: string, admin: pg.Client, root: Client, s: Till, manager: Member, cashier: Member;
const codeOf = (r: { body: any }) => r.body?.error?.code, reasonOf = (r: { body: any }) => r.body?.error?.details?.reason;
const phone = () => `018${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const as = (c: Client, method: string, p: string, body?: unknown) => c.send(method, s.path(p), body, { "idempotency-key": newId() });
const invite = (more: Record<string, unknown> = {}, c: Client = s.owner) => as(c, "POST", "/staff/invitations", { name: "Karim Uddin", phone: phone(), roleId: "role_cashier", ...more });
const tokenOf = (link: string) => link.split("/invite/")[1];
const usage = async (key: string, shop = s) => Number((await admin.query("select used from tenant_usage where tenant_id = $1 and key = $2", [shop.tenantId, key])).rows[0]?.used ?? 0);
const role = async (permissions: string[], discountLimitPct = 0) => (await s.ok(as(s.owner, "POST", "/roles", { name: `R ${newId().slice(-8)}`, permissions, discountLimitPct }))).id as string;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  root = await staffClient(url, admin, "owner");
  s = await tillShop(url, root, admin);
  manager = await memberClient(url, admin, s.tenantId, "role_manager");
  cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
});
afterAll(async () => {
  await admin.end();
  await app.close();
});

describe("invitations", () => {
  it("a new person joins with a code and a password; the link works once and the seat is counted once", async () => {
    const p = phone(), before = (await s.ok(s.get("/staff"))).members.length;
    const done = await s.ok(invite({ phone: p, branchIds: [s.branch2] }));
    expect(done).toMatchObject({ member: { name: "Karim Uddin", status: "invited", userId: null, branchIds: [s.branch2] }, sms: "off", email: "off" });
    expect(await usage("limit.staff")).toBe(before + 1);
    const guest = client(url), at = `/invitations/${tokenOf(done.link)}`;
    const seen = await guest.get(at);
    expect(seen.body).toMatchObject({ slug: s.slug, role: "Cashier", hasAccount: false });
    expect(seen.body.phoneHint).not.toContain(p.slice(0, 6));
    expect((await guest.post(`${at}/accept`, { password: "a-strong-pass-1" })).status).toBe(400);
    const otp = await guest.post(`${at}/otp`);
    const joined = await guest.post(`${at}/accept`, { password: "a-strong-pass-1", name: "Karim", code: otp.body.devCode });
    expect(joined.body).toMatchObject({ slug: s.slug, user: { name: "Karim" } });
    expect((await guest.get(s.path("/context"))).body.member).toMatchObject({ id: done.member.id, roleId: "role_cashier", branchIds: [s.branch2] });
    expect((await client(url).get(at)).status).toBe(404);
    expect(await usage("limit.staff")).toBe(before + 1);
    const list = await s.ok(s.get("/staff"));
    expect(list.members.find((m: { id: string }) => m.id === done.member.id)).toMatchObject({ status: "active", name: "Karim" });
    expect((await admin.query("select count(*)::int as n from audit_log where tenant_id = $1 and action = 'staff.joined' and target = $2", [s.tenantId, `member:${done.member.id}`])).rows[0].n).toBe(1);
  });

  it("somebody with an account joins with their password, or at once when signed in; nobody else can", async () => {
    const a = await signUp(url, "Has Account"), done = await s.ok(invite({ phone: a.phone })), at = `/invitations/${tokenOf(done.link)}`;
    expect((await client(url).get(at)).body.hasAccount).toBe(true);
    expect((await client(url).post(`${at}/accept`, { password: "wrong-password" })).status).toBe(401);
    expect(reasonOf(await cashier.post(`${at}/join`))).toBe("other_person");
    expect((await client(url).post(`${at}/join`)).status).toBe(401);
    expect((await a.post(`${at}/join`)).body).toEqual({ slug: s.slug });
    expect((await a.get(s.path("/context"))).status).toBe(200);
  });

  it("the same number isn't invited twice; a resent link replaces the old one; a revoked one is dead and frees the seat", async () => {
    const p = phone(), first = await s.ok(invite({ phone: p })), used = await usage("limit.staff");
    expect(codeOf(await invite({ phone: p }))).toBe("already_exists");
    expect(codeOf(await invite({ phone: cashier.phone }))).toBe("already_exists");
    const again = await s.ok(as(s.owner, "POST", `/staff/invitations/${first.member.id}/resend`));
    expect((await client(url).get(`/invitations/${tokenOf(first.link)}`)).status).toBe(404);
    expect((await client(url).get(`/invitations/${tokenOf(again.link)}`)).status).toBe(200);
    expect((await as(s.owner, "POST", `/staff/invitations/${first.member.id}/revoke`)).status).toBe(204);
    expect((await client(url).get(`/invitations/${tokenOf(again.link)}`)).status).toBe(404);
    expect(await usage("limit.staff")).toBe(used - 1);
  });

  it("an invitation that ran out doesn't open", async () => {
    const done = await s.ok(invite());
    await admin.query("update invitations set expires_at = now() - interval '1 minute' where id = $1", [done.member.id]);
    expect(reasonOf(await client(url).get(`/invitations/${tokenOf(done.link)}`))).toBe("invitation_gone");
  });

  it("two people joining with the same link at once: one membership", async () => {
    const a = await signUp(url, "Double Tap"), done = await s.ok(invite({ phone: a.phone }));
    const r = await Promise.all([1, 2, 3].map(() => a.post(`/invitations/${tokenOf(done.link)}/join`)));
    expect(r.filter((x) => x.status === 200)).toHaveLength(1);
    expect((await admin.query("select count(*)::int as n from tenant_members where tenant_id = $1 and user_id = $2", [s.tenantId, a.userId])).rows[0].n).toBe(1);
  });

  it("the plan's staff limit holds, also when invitations race for the last seat", async () => {
    const small = await tillShopLite();
    const all = await Promise.all([1, 2, 3, 4, 5, 6].map(() => small.owner.send("POST", `/t/${small.slug}/staff/invitations`, { name: "X Y", phone: phone(), roleId: "role_cashier" })));
    expect(all.filter((r) => r.status === 201)).toHaveLength(4); // Haat: 5 people, the owner is one
    expect(all.filter((r) => codeOf(r) === "limit_reached")).toHaveLength(2);
    expect(codeOf(await small.owner.send("POST", `/t/${small.slug}/roles`, { name: "Own", permissions: [], discountLimitPct: 0 }))).toBe("feature_locked");
  });
});
const tillShopLite = async () => (await import("./setup/shop.js")).approvedShop(url, root, "plan_starter");

describe("who may change whom", () => {
  it("a cashier sees no staff list; a manager sees it but can't change it", async () => {
    expect((await as(cashier, "GET", "/staff")).status).toBe(403);
    expect((await as(manager, "GET", "/staff")).status).toBe(200);
    expect((await invite({}, manager)).status).toBe(403);
  });

  it("somebody with staff.manage can't give, or touch, more than they have", async () => {
    const own = ["staff.view", "staff.manage", "pos.view", "pos.create", "sales.view"];
    const boss = await memberClient(url, admin, s.tenantId, await role(own, 10));
    const weaker = await role(["pos.view"], 10), discount = await role(["pos.view"], 11);
    expect(reasonOf(await invite({ roleId: "role_manager" }, boss))).toBe("above_own_role");
    expect(reasonOf(await invite({ roleId: discount }, boss))).toBe("above_own_role");
    const ok = await s.ok(invite({ roleId: weaker }, boss));
    expect(reasonOf(await as(boss, "PUT", `/staff/${ok.member.id}`, { roleId: "role_accountant", branchIds: [] }))).toBe("above_own_role");
    expect(reasonOf(await as(boss, "PUT", `/staff/${manager.memberId}`, { roleId: weaker, branchIds: [] }))).toBe("above_own_role");
    expect(reasonOf(await as(boss, "POST", `/staff/${manager.memberId}/deactivate`))).toBe("above_own_role");
    expect(reasonOf(await as(boss, "PUT", `/staff/${boss.memberId}`, { roleId: weaker, branchIds: [] }))).toBe("self");
    expect(reasonOf(await as(boss, "POST", "/roles", { name: `x${newId()}`, permissions: ["settings.manage"], discountLimitPct: 0 }))).toBe("above_own_role");
    expect(reasonOf(await as(boss, "PUT", `/roles/${discount}`, { name: `y${newId()}`, permissions: [], discountLimitPct: 0 }))).toBe("above_own_role");
    const owner = (await s.ok(s.get("/staff"))).members.find((m: { owner: boolean }) => m.owner);
    expect(reasonOf(await as(boss, "POST", `/staff/${owner.id}/deactivate`))).toBe("owner");
    expect(reasonOf(await as(boss, "POST", `/members/${owner.id}/pin/reset`))).toBe("owner");
    expect((await invite({ roleId: "role_owner" })).status).toBe(400);
  });

  it("somebody limited to a branch gives only that branch", async () => {
    const lead = await memberClient(url, admin, s.tenantId, await role(["staff.view", "staff.manage", "pos.view"]), [s.branch1]), r = await role(["pos.view"]);
    expect(reasonOf(await invite({ roleId: r }, lead))).toBe("branch_scope");
    expect(reasonOf(await invite({ roleId: r, branchIds: [s.branch2] }, lead))).toBe("branch_scope");
    await s.ok(invite({ roleId: r, branchIds: [s.branch1] }, lead));
    const everywhere = await memberClient(url, admin, s.tenantId, r);
    expect(reasonOf(await as(lead, "PUT", `/staff/${everywhere.memberId}`, { roleId: r, branchIds: [s.branch1] }))).toBe("branch_scope");
  });

  it("a deactivated person is out at once and their seat is free; they come back with the same role", async () => {
    const m = await memberClient(url, admin, s.tenantId, "role_cashier");
    await s.ok(as(s.owner, "PUT", `/staff/${m.memberId}`, { roleId: "role_cashier", branchIds: [s.branch1] }));
    expect((await as(m, "GET", "/context")).status).toBe(200);
    expect(await s.ok(as(s.owner, "POST", `/staff/${m.memberId}/deactivate`))).toMatchObject({ status: "deactivated" });
    const used = await usage("limit.staff");
    expect((await as(m, "GET", "/context")).status).toBe(404);
    expect(codeOf(await invite({ phone: m.phone }))).toBe("already_exists");
    expect(await s.ok(as(s.owner, "POST", `/staff/${m.memberId}/reactivate`))).toMatchObject({ status: "active", roleId: "role_cashier" });
    expect((await as(m, "GET", "/context")).status).toBe(200);
    expect(await usage("limit.staff")).toBe(used + 1);
  });
});

describe("custom roles", () => {
  it("what the role allows is what the person can do, from the next request on", async () => {
    const r = await role(["products.view", "stock.view"], 12), m = await memberClient(url, admin, s.tenantId, r);
    expect((await as(m, "GET", "/context")).body).toMatchObject({ permissions: ["products.view", "stock.view"], role: { id: r, discountLimitPct: 12 } });
    expect((await as(m, "GET", "/expenses")).status).toBe(403);
    await s.ok(as(s.owner, "PUT", `/roles/${r}`, { name: `Z ${newId()}`, permissions: ["expenses.view"], discountLimitPct: 0 }));
    expect((await as(m, "GET", "/expenses")).status).toBe(200);
    expect(reasonOf(await as(s.owner, "DELETE", `/roles/${r}`))).toBe("role_in_use");
    await s.ok(as(s.owner, "PUT", `/staff/${m.memberId}`, { roleId: "role_cashier", branchIds: [] }));
    expect((await as(s.owner, "DELETE", `/roles/${r}`)).status).toBe(204);
    expect((await as(s.owner, "PUT", `/staff/${m.memberId}`, { roleId: r, branchIds: [] })).status).toBe(400);
  });

  it("names are used once, DevEngine's own roles stay, and unknown permissions are dropped", async () => {
    expect(codeOf(await as(s.owner, "POST", "/roles", { name: "cashier", permissions: [], discountLimitPct: 0 }))).toBe("already_exists");
    const name = `Night ${newId()}`, made = await s.ok(as(s.owner, "POST", "/roles", { name, permissions: ["pos.view", "root.everything"], discountLimitPct: 0 }));
    expect(made.permissions).toEqual(["pos.view"]);
    expect(codeOf(await as(s.owner, "POST", "/roles", { name: name.toUpperCase(), permissions: [], discountLimitPct: 0 }))).toBe("already_exists");
  });

  it("what somebody did is there for the owner, without anybody else's", async () => {
    const p = await s.stocked(1), sale = (await s.ok(s.sell([s.line(p)], {}, manager))).sale ?? {};
    await s.ok(as(manager, "POST", `/sales/${sale.id}/void`, { reason: "Wrong item", sessionId: s.session1 }));
    const log = await s.ok(s.get(`/staff/${manager.memberId}/activity?limit=5`));
    expect(log.items[0].action).toMatch(/void/);
    expect((await as(manager, "GET", `/staff/${manager.memberId}/activity`)).status).toBe(403);
  });
});

describe("branches", () => {
  const add = (more: object = {}) => as(s.owner, "POST", "/branches", { nameEn: "Uttara", nameBn: "উত্তরা", district: "Dhaka", phone: "01711223344", ...more });
  it("opens, changes and closes; stock or an open drawer keeps a branch open", async () => {
    const before = await usage("limit.branches"), b = await s.ok(add({ kind: "warehouse" }));
    expect(b).toMatchObject({ kind: "warehouse", phone: "+8801711223344", archivedAt: null });
    expect(await usage("limit.branches")).toBeGreaterThan(before);
    expect(await s.ok(as(s.owner, "PUT", `/branches/${b.id}`, { nameEn: "Uttara 2", address: "Sector 7" }))).toMatchObject({ nameEn: "Uttara 2", address: "Sector 7" });
    const p = await s.product(), reg = await s.ok(s.post("/registers", { name: "U1", branchId: b.id }));
    await s.ok(s.grn(p.id, 3, 1_000, {}, [], b.id));
    expect(reasonOf(await as(s.owner, "POST", `/branches/${b.id}/archive`))).toBe("has_stock");
    await s.ok(s.post("/stock/adjustments", { branchId: b.id, reason: "damaged", lines: [{ productId: p.id, qty: -3 }] }));
    const session = await s.open(reg.id, 0);
    expect(reasonOf(await as(s.owner, "POST", `/branches/${b.id}/archive`))).toBe("open_register");
    await s.ok(s.post(`/register-sessions/${session}/close`, { counted: 0 }));
    expect((await s.ok(as(s.owner, "POST", `/branches/${b.id}/archive`))).archivedAt).toBeTruthy();
    expect((await s.ok(s.get("/registers"))).find((r: { id: string }) => r.id === reg.id).archivedAt).toBeTruthy();
    expect((await s.ok(s.get("/context"))).branches.some((x: { id: string }) => x.id === b.id)).toBe(false);
    expect((await s.ok(as(s.owner, "POST", `/branches/${b.id}/restore`))).archivedAt).toBeNull();
  });

  it("needs the plan and the right; a shop keeps its last branch", async () => {
    const small = await tillShopLite(), send = (m: string, p: string, b?: unknown) => small.owner.send(m, `/t/${small.slug}${p}`, b, { "idempotency-key": newId() });
    expect(codeOf(await send("POST", "/branches", { nameEn: "Two" }))).toBe("feature_locked");
    const [only] = (await send("GET", "/branches")).body;
    expect(reasonOf(await send("POST", `/branches/${only.id}/archive`))).toBe("last_branch");
    expect((await as(cashier, "POST", "/branches", { nameEn: "Mine" })).status).toBe(403);
  });
});
