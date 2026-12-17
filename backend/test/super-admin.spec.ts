// Super Admin: a shop's people, notes, use, copy and deletion; the audit log; accounts of the team; the system page.
import { inflateRawSync } from "node:zlib";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { totpAt } from "../src/common/crypto/totp.js";
import { newId } from "../src/common/ids.js";
import { PlatformJobs } from "../src/jobs/platform.jobs.js";
import { TENANT_ROW_FACTORIES } from "./fixtures/tenant-rows.js";
import { clearLimits, client, connect, createTenant, startApp } from "./setup/helpers.js";
import { moneyShop, type MoneyShop } from "./setup/money.js";
import { approvedShop, memberClient, staffClient, type Client } from "./setup/shop.js";

type Staff = Client & { staffId: string };
let app: NestExpressApplication, url: string, admin: pg.Client, owner: Staff, support: Staff, viewer: Staff, jobs: PlatformJobs, s: MoneyShop;
const care = async (id: string, c: Client = owner) => (await c.get(`/platform/tenants/${id}/care`)).body;
const reason = "The owner asked for it in writing";
const one = async (sql: string, params: unknown[] = []) => (await admin.query(sql, params)).rows[0];

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  [owner, support, viewer] = [await staffClient(url, admin, "owner"), await staffClient(url, admin, "support"), await staffClient(url, admin, "viewer")];
  jobs = app.get(PlatformJobs, { strict: false });
  s = await moneyShop(url, owner, admin);
});
beforeEach(clearLimits);
afterAll(async () => {
  await admin?.end();
  await app?.close();
});

describe("a shop's people and notes", () => {
  it("shows who works there, with their role, and the branches", async () => {
    const m = await memberClient(url, admin, s.tenantId, "role_cashier");
    const c = await care(s.tenantId, viewer);
    expect(c.people[0]).toMatchObject({ isOwner: true, name: "Shop Owner", status: "active" });
    expect(c.people.find((p: { memberId: string }) => p.memberId === m.memberId)).toMatchObject({ role: "Cashier", isOwner: false });
    expect(c.branches.length).toBe(2);
    expect(c.website).toBeNull();
    expect((await s.owner.get(`/platform/tenants/${s.tenantId}/care`)).status).toBe(401);
  });

  it("ends a person's sign-ins: the old password stops and a new one is chosen with a code", async () => {
    const m = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect((await viewer.post(`/platform/tenants/${s.tenantId}/people/${m.memberId}/reset`, { reason })).status).toBe(403);
    expect((await support.post(`/platform/tenants/${s.tenantId}/people/${m.memberId}/reset`, { reason: "x" })).status).toBe(400);
    expect((await support.post(`/platform/tenants/${s.tenantId}/people/${m.memberId}/reset`, { reason })).status).toBe(204);
    expect((await m.post("/auth/refresh")).status).toBe(401);
    expect((await client(url).post("/auth/login", { identifier: m.phone, password: "a-strong-pass-1" })).status).toBe(401);
    const code = (await client(url).post("/auth/otp/send", { phone: m.phone, purpose: "reset" })).body.devCode;
    expect((await client(url).post("/auth/password/reset", { phone: m.phone, code, password: "another-pass-2" })).status).toBeLessThan(300);
    expect((await client(url).post("/auth/login", { identifier: m.phone, password: "another-pass-2" })).status).toBe(200);
    expect((await care(s.tenantId)).messages[0]).toMatchObject({ template: "signin_reset", sms: expect.stringMatching(/waiting|off/) });
    const other = await approvedShop(url, owner);
    expect((await owner.post(`/platform/tenants/${other.tenantId}/people/${m.memberId}/reset`, { reason })).status).toBe(404);
  });

  it("keeps notes for the team only", async () => {
    const a = (await support.post(`/platform/tenants/${s.tenantId}/notes`, { body: "Calls back on Sunday" })).body;
    const b = (await owner.post(`/platform/tenants/${s.tenantId}/notes`, { body: "Pays by bank" })).body;
    await owner.patch(`/platform/tenants/${s.tenantId}/notes/${a.id}`, { pinned: true });
    expect((await care(s.tenantId)).notes.map((n: { body: string }) => n.body)).toEqual(["Calls back on Sunday", "Pays by bank"]);
    expect((await viewer.post(`/platform/tenants/${s.tenantId}/notes`, { body: "hello" })).status).toBe(403);
    expect((await support.send("DELETE", `/platform/tenants/${s.tenantId}/notes/${b.id}`)).status).toBe(403);
    expect((await owner.send("DELETE", `/platform/tenants/${s.tenantId}/notes/${a.id}`)).status).toBe(204);
    expect((await care(s.tenantId)).notes).toHaveLength(1);
  });
});

describe("how much a shop is used", () => {
  it("is counted from the shop's own work and shown as numbers", async () => {
    const tenant = async () => (await owner.get("/platform/state")).body.tenants.find((t: { id: string }) => t.id === s.tenantId);
    expect((await tenant()).activity).toBeNull();
    const p = await s.stocked(5);
    await s.ok(s.sell([s.line(p)]));
    await s.customer();
    await jobs.run("shops.activity");
    const t = await tenant();
    expect(t.activity).toMatchObject({ activeDays: 1, sales7: 1, sales30: 1 });
    expect(t.activity.setup).toEqual(expect.arrayContaining(["product", "stock", "sale", "customer", "staff"]));
    expect(t.activity.setup).not.toContain("website");
    expect(t.lastSeenAt).not.toBeNull();
  });
});

describe("the answer to a ticket", () => {
  it("reaches whoever asked, and the owner, but nobody else; an internal note reaches nobody", async () => {
    const cashier = await memberClient(url, admin, s.tenantId, "role_cashier"), other = await memberClient(url, admin, s.tenantId, "role_cashier");
    const t = (await cashier.post(`/t/${s.slug}/tickets`, { subject: "Scanner", category: "technical", body: "It beeps" })).body;
    const mine = async (c: Client) => (await c.get(`/t/${s.slug}/notices?limit=50`)).body.items.filter((n: { kind: string }) => n.kind === "support");
    await support.post(`/platform/tickets/${t.id}/messages`, { body: "secret", internal: true });
    expect(await mine(cashier)).toHaveLength(0);
    await support.post(`/platform/tickets/${t.id}/messages`, { body: "Please restart it" });
    const [n] = await mine(cashier);
    expect(n).toMatchObject({ link: "help", readAt: null, title: `DevEngine answered ${t.number}` });
    expect(await mine(s.owner)).toHaveLength(1);
    expect(await mine(other)).toHaveLength(0);
    await cashier.post(`/t/${s.slug}/notices/read`, { ids: [n.id] });
    expect((await mine(cashier))[0].readAt).not.toBeNull();
  });
});

describe("the audit log", () => {
  it("gives every line once, page by page, and filters on the server", async () => {
    for (let i = 0; i < 7; i++) await owner.post(`/platform/tenants/${s.tenantId}/notes`, { body: `Note ${i}` });
    const ids: string[] = [];
    let cursor: string | null = null, total = 0;
    do {
      const r: { items: { id: string; action: string }[]; nextCursor: string | null; total: number | null } = (await owner.get(`/platform/audit?tenantId=${s.tenantId}&limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`)).body;
      if (!cursor) total = r.total!;
      ids.push(...r.items.map((x) => x.id));
      cursor = r.nextCursor;
    } while (cursor);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(total);
    const q = async (query: string) => (await viewer.get(`/platform/audit?${query}`)).body;
    expect((await q("group=auth&limit=5")).items.every((x: { action: string }) => /^(platform|auth|pin|user)\./.test(x.action))).toBe(true);
    expect((await q(`actor=${support.staffId}&limit=50`)).items.every((x: { actor: string }) => x.actor.startsWith("support person"))).toBe(true);
    expect((await q("actor=shop&limit=5")).items.every((x: { actorKind: string }) => ["user", "member"].includes(x.actorKind))).toBe(true);
    expect((await q("q=100%25")).total).toBe(0); // % is a character here, not a wildcard
    expect((await q(`q=${s.slug}&limit=5`)).total).toBeGreaterThan(5);
    expect((await q(`tenantId=${s.tenantId}&to=2020-01-01T00:00:00Z`)).total).toBe(0);
    expect((await viewer.get("/platform/audit?cursor=nonsense")).status).toBe(400);
    expect((await s.owner.get("/platform/audit")).status).toBe(401);
  });
});

/** The files of a ZIP, read from its own index. */
function unzip(zip: Buffer): Map<string, string> {
  const out = new Map<string, string>(), end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const size = zip.readUInt32LE(at + 20), name = zip.readUInt16LE(at + 28), local = zip.readUInt32LE(at + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26);
    out.set(zip.subarray(at + 46, at + 46 + name).toString(), inflateRawSync(zip.subarray(start, start + size)).toString("utf8"));
    at += 46 + name;
  }
  return out;
}

describe("the end of a shop", () => {
  it("makes a copy, waits thirty days, and deletes everything but DevEngine's own books", async () => {
    const shop = await moneyShop(url, owner, admin), id = shop.tenantId, p = await shop.stocked(10, { nameEn: "Ceiling Fan" }), customer = await shop.customer({ nameEn: "=SUM(1)" });
    const { sale } = await shop.ok(shop.sell([shop.line(p)]));
    await shop.ok(shop.khata(customer.id, { kind: "gave", amount: 5_000 }));
    await shop.ok(shop.sell([shop.line(p)], { customerId: customer.id }));
    await shop.ok(shop.post(`/sales/${sale.id}/void`, { reason: "Wrong item", sessionId: shop.session1 }));
    await shop.owner.post(`/t/${shop.slug}/tickets`, { subject: "Bye", category: "other", body: "We are closing" });
    await support.post(`/platform/tenants/${id}/notes`, { body: "Owner is moving abroad" });
    const plan = (body: object, c: Client = owner) => c.post(`/platform/tenants/${id}/deletion`, { reason, confirm: shop.slug, ...body });
    const copy = (c: Client = owner) => c.post(`/platform/tenants/${id}/exports`, { reason });

    expect((await copy()).status).toBe(409); // open shops export their own data
    expect((await plan({})).status).toBe(409);
    await admin.query("update tenants set status = 'closed' where id = $1", [id]);
    expect((await plan({})).body.error.details.reason).toBe("export_first");
    expect((await copy(support)).status).toBe(403);
    const job = await copy();
    expect(job.status).toBe(201);
    for (let i = 0; i < 200 && (await care(id)).exports[0].status === "queued"; i++) await new Promise((r) => setTimeout(r, 50));
    expect((await care(id)).exports[0]).toMatchObject({ status: "done", by: "owner person (Owner)" });
    const res = await fetch(`${url}/platform/tenants/${id}/exports/${job.body.id}/file`, { headers: { authorization: `Bearer ${owner.token}` } });
    const files = unzip(Buffer.from(await res.arrayBuffer())), all = [...files.values()].join("\n");
    expect(files.get("products.csv")).toContain("Ceiling Fan");
    expect(files.get("customers.csv")).toContain("'=SUM(1)");
    expect(files.get("people.csv")).toContain("Shop Owner");
    expect(files.get("README.txt")).toContain("paisa");
    expect([...files.keys()]).toEqual(expect.arrayContaining(["sales.csv", "sale_lines.csv", "stock_movements.csv", "khata_entries.csv"]));
    expect([...files.keys()].filter((f) => /secret|token|support|audit|device/.test(f))).toEqual([]);
    expect(all).not.toContain(s.slug);
    expect([...files].filter(([n]) => n.endsWith(".csv")).map(([, f]) => f.split("\r\n")[0]).join()).not.toMatch(/hash|secret|password/);

    expect((await plan({ confirm: "another-shop" })).status).toBe(400);
    expect((await plan({}, support)).status).toBe(403);
    expect((await plan({})).status).toBe(201);
    expect((await plan({})).status).toBe(409);
    expect((await owner.send("DELETE", `/platform/tenants/${id}/deletion`)).status).toBe(204);
    expect((await plan({})).status).toBe(201);
    await jobs.run("shops.care"); // not due: nothing happens
    expect((await one("select count(*)::int as n from products where tenant_id = $1", [id])).n).toBe(1);

    const before = (await one("select count(*)::int as n from products where tenant_id = $1", [s.tenantId])).n;
    await admin.query("update shop_deletions set due_at = now() - interval '1 minute' where shop_id = $1", [id]);
    await jobs.run("shops.care");
    const tables = (await admin.query("select c.relname as t from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'")).rows.map((r) => r.t as string);
    const left: string[] = [];
    for (const t of tables) if ((await one(`select count(*)::int as n from "${t}" where tenant_id = $1`, [id])).n) left.push(t);
    expect(left.filter((t) => !["audit_log", "subscriptions", "subscription_events", "platform_invoices", "platform_payments", "billing_credit_ledger", "payment_attempts", "coupon_redemptions"].includes(t))).toEqual([]);
    expect(left).toContain("audit_log");
    expect(await one("select slug, name_en, owner_name, owner_phone, erased_at is not null as gone from tenants where id = $1", [id])).toEqual({ slug: `deleted-${id.replace(/-/g, "")}`, name_en: "Test Shop", owner_name: null, owner_phone: null, gone: true });
    expect(await one("select owner_name, phone, details from shop_applications where approved_tenant_id = $1", [id])).toEqual({ owner_name: "", phone: "", details: {} });
    expect((await one("select body from shop_notes where shop_id = $1", [id])).body).toBe("");
    expect((await one("select count(*)::int as n from products where tenant_id = $1", [s.tenantId])).n).toBe(before);
    expect((await care(id)).deletion.doneAt).not.toBeNull();
    expect((await owner.get("/platform/state")).body.tenants.find((t: { id: string }) => t.id === id).erasedAt).not.toBeNull();
    expect((await shop.owner.get(`/t/${shop.slug}/context`)).status).toBeGreaterThanOrEqual(400);
    await jobs.run("shops.care"); // once is enough
    expect((await copy()).status).toBe(409);
  });

  it("leaves no row behind in any table a shop can have", async () => {
    const id = await createTenant(admin, "full-house"), filled: string[] = [];
    for (const [table, make] of Object.entries(TENANT_ROW_FACTORIES)) {
      const { before = [], sql, params } = make(id);
      for (const r of before) await admin.query(r.sql, r.params);
      // Some shops already got this row with another table's parents: then the table isn't empty either.
      await admin.query(sql, params).catch(() => undefined);
      if ((await one(`select count(*)::int as n from "${table}" where tenant_id = $1`, [id])).n) filled.push(table);
    }
    expect(filled.sort()).toEqual(Object.keys(TENANT_ROW_FACTORIES).sort());
    await admin.query("update tenants set status = 'closed' where id = $1", [id]);
    await admin.query("insert into shop_deletions (id, shop_id, reason, by_name, due_at) values ($1, $2, 'test', 'Test', now())", [newId(), id]);
    const db = await connect("app");
    expect(Number((await db.query("select erase_shop($1) as n", [id])).rows[0].n)).toBeGreaterThan(filled.length);
    await db.end();
    const kept = ["audit_log", "subscriptions", "subscription_events", "platform_invoices", "platform_payments", "billing_credit_ledger", "payment_attempts", "coupon_redemptions"], left: string[] = [];
    for (const t of filled) if (!kept.includes(t) && (await one(`select count(*)::int as n from "${t}" where tenant_id = $1`, [id])).n) left.push(t);
    expect(left).toEqual([]);
  });

  it("the database itself refuses a shop that is open or not due", async () => {
    const db = await connect("app");
    await expect(db.query("select erase_shop($1)", [s.tenantId])).rejects.toThrow(/no deletion/);
    await admin.query("insert into shop_deletions (id, shop_id, reason, by_name, due_at) values ($1, $2, 'test', 'Test', now() - interval '1 minute')", [newId(), s.tenantId]);
    await expect(db.query("select erase_shop($1)", [s.tenantId])).rejects.toThrow(/not closed/);
    await admin.query("delete from shop_deletions where shop_id = $1", [s.tenantId]);
    await db.end();
  });
});

describe("accounts of the team", () => {
  const signIn = async (email: string, password: string, secret?: string) => {
    const c = client(url), step = await c.post("/platform/auth/login", { email, password });
    if (step.status !== 200) return { c, step, status: step.status };
    const key = secret ?? (step.body.secret as string), done = await c.post("/platform/auth/totp", { ticket: step.body.ticket, code: totpAt(key, Date.now()) });
    return { c, step, status: done.status, secret: key };
  };
  const emailOf = async (id: string) => (await one("select email from platform_users where id = $1", [id])).email as string;
  const freeStep = (id: string) => admin.query("update platform_users set totp_last_step = null where id = $1", [id]);

  it("change their own password: the other sign-ins end, this one stays", async () => {
    const me = await staffClient(url, admin, "finance"), email = await emailOf(me.staffId);
    const secret = (await me.post("/platform/auth/account/totp", { password: "platform-pass-123" })).body;
    await me.post("/platform/auth/account/totp/confirm", { ticket: secret.ticket, code: totpAt(secret.secret, Date.now()) });
    await freeStep(me.staffId);
    const other = await signIn(email, "platform-pass-123", secret.secret);
    expect(other.status).toBe(200);
    const view = (await me.get("/platform/auth/account")).body;
    expect(view.sessions.filter((x: { current: boolean }) => x.current)).toHaveLength(1);
    expect(view.sessions).toHaveLength(2);
    expect((await me.post("/platform/auth/account/password", { current: "wrong", next: "a-new-long-pass-1" })).status).toBe(400);
    expect((await me.post("/platform/auth/account/password", { current: "platform-pass-123", next: "short" })).status).toBe(400);
    expect((await me.post("/platform/auth/account/password", { current: "platform-pass-123", next: "a-new-long-pass-1" })).status).toBe(204);
    expect((await other.c.post("/platform/auth/refresh")).status).toBe(401);
    expect((await me.post("/platform/auth/refresh")).status).toBe(200);
    expect((await signIn(email, "platform-pass-123")).status).toBe(401);
    expect((await me.patch("/platform/auth/account", { name: "New Name" })).status).toBe(204);
    expect((await me.get("/platform/auth/account")).body.name).toBe("New Name");
  });

  it("move to a new phone only with the password and a code from it", async () => {
    const me = await staffClient(url, admin, "finance"), email = await emailOf(me.staffId);
    expect((await me.post("/platform/auth/account/totp", { password: "nope" })).status).toBe(400);
    const t = (await me.post("/platform/auth/account/totp", { password: "platform-pass-123" })).body;
    expect((await me.post("/platform/auth/account/totp/confirm", { ticket: t.ticket, code: "000000" })).status).toBe(400);
    expect((await support.post("/platform/auth/account/totp/confirm", { ticket: t.ticket, code: totpAt(t.secret, Date.now()) })).status).toBe(400); // somebody else's ticket
    expect((await me.post("/platform/auth/account/totp/confirm", { ticket: t.ticket, code: totpAt(t.secret, Date.now()) })).status).toBe(204);
    await freeStep(me.staffId);
    const again = await signIn(email, "platform-pass-123", t.secret);
    expect([again.step.body.step, again.status]).toEqual(["totp", 200]);
  });

  it("are helped by an owner: a link for a new password, or a fresh authenticator", async () => {
    const p = await staffClient(url, admin, "support"), email = await emailOf(p.staffId);
    expect((await support.post(`/platform/team/${p.staffId}/reset`, { what: "password" })).status).toBe(403);
    expect((await owner.post(`/platform/team/${owner.staffId}/reset`, { what: "password" })).status).toBe(403);
    const token = (await owner.post(`/platform/team/${p.staffId}/reset`, { what: "password" })).body.setupUrl.split("#")[1];
    expect((await client(url).post("/platform/auth/invite/check", { token })).body).toMatchObject({ email, purpose: "reset" });
    expect((await client(url).post("/platform/auth/invite/accept", { token, password: "fresh-long-pass-9" })).status).toBe(204);
    expect((await client(url).post("/platform/auth/invite/accept", { token, password: "fresh-long-pass-8" })).status).toBe(404);
    expect((await p.post("/platform/auth/refresh")).status).toBe(401);
    expect((await client(url).post("/platform/auth/login", { email, password: "fresh-long-pass-9" })).body.step).toBe("totp");
    expect((await owner.post(`/platform/team/${p.staffId}/reset`, { what: "2fa" })).body.setupUrl).toBeNull();
    expect((await client(url).post("/platform/auth/login", { email, password: "fresh-long-pass-9" })).body.step).toBe("totp_setup");
  });

  it("lose every sign-in when they are disabled", async () => {
    const p = await staffClient(url, admin, "support");
    await owner.put(`/platform/team/${p.staffId}`, { status: "disabled" });
    expect((await one("select count(*)::int as n from platform_sessions where platform_user_id = $1 and revoked_at is null", [p.staffId])).n).toBe(0);
  });

  it("'Forgot password?' says when this server sends no email, and never whether an account exists", async () => {
    expect((await client(url).post("/platform/auth/forgot", { email: "nobody@devengine.test" })).body).toEqual({ emailOn: false });
    expect((await client(url).post("/platform/auth/forgot", { email: await emailOf(owner.staffId) })).body).toEqual({ emailOn: false });
  });
});

describe("the system page", () => {
  it("shows what runs and what isn't set up", async () => {
    const v = (await viewer.get("/platform/system")).body;
    expect(v).toMatchObject({ database: { ok: true }, redis: { ok: true }, worker: { ok: false, lastSeenAt: null }, sms: { live: false, provider: "console" }, email: { live: false }, gateway: null });
    expect(v.database.sizeMb).toBeGreaterThan(0);
    expect(v.queues.map((q: { name: string }) => q.name)).toContain("platform");
    expect((await owner.post("/platform/system/test", { channel: "sms", to: "01700000000" })).body).toEqual({ sent: false });
    expect((await viewer.post("/platform/system/test", { channel: "sms", to: "01700000000" })).status).toBe(403);
  });
});
