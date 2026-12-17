// Settings → Problems: what is kept of an error, and that nothing personal is.
import type { NestExpressApplication } from "@nestjs/platform-express";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { clean, noteProblem, takeProblems } from "../src/common/errors/problems.js";
import { PlatformDb } from "../src/db/platform-db.js";
import { ProblemLog } from "../src/modules/problems/problem-log.js";
import { AuditLogService } from "../src/modules/platform-admin/audit-log.service.js";
import { clearLimits, client, connect, createTenant, startApp } from "./setup/helpers.js";
import { staffClient, type Client } from "./setup/shop.js";

type View = { id: string; source: string; place: string; message: string; stack: string; times: number; shop: { id: string; name: string } | null; requestId: string | null; cameBack: boolean; fixedAt: string | null; fixedBy: string | null };
let app: NestExpressApplication, url: string, admin: pg.Client, owner: Client, viewer: Client, log: ProblemLog;
const list = async (c: Client = viewer): Promise<{ open: number; items: View[] }> => (await c.get("/platform/problems")).body;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  owner = await staffClient(url, admin, "owner");
  viewer = await staffClient(url, admin, "viewer");
  log = app.get(ProblemLog);
});
beforeEach(async () => {
  await clearLimits();
  takeProblems();
  await admin.query("delete from platform_problems");
});
afterAll(async () => {
  await app.close();
  await admin.end();
});

describe("what is kept", () => {
  it("has no numbers, emails, addresses, ids or keys in it", () => {
    const dirty = 'Key (phone)=(+8801711223344) of rahim@example.com at https://x.test/a?token=abc said "Rahim Uddin" 01711-223344 ০১৭১১২২৩৩৪৪ id 01a27ed7-1d5a-7446-91a4-c44d6fb34f51 key sk_live_4f9a8b7c6d5e4f3a2b1c';
    const text = clean(dirty);
    for (const secret of ["1711", "rahim@", "x.test", "abc", "Rahim Uddin", "১৭১১", "01a27ed7", "4f9a8b"]) expect(text).not.toContain(secret);
    expect(text).toContain("Key (phone)");
  });

  it("is the reason of a database error, not the values of the call", () => {
    noteProblem({ source: "job", place: "x", err: new Error('\nInvalid `tx.user.create()` invocation in\n/app/a.ts:1:2\n\n  data: { name: "Rahim", phone: "+8801711223344" }\n\nUnique constraint failed on the fields: (`phone`)') });
    const [p] = takeProblems();
    expect(p.message).toBe("Error: Unique constraint failed on the fields: (`phone`)");
    expect(p.stack).not.toContain("Rahim");
  });
});

describe("the list", () => {
  it("shows an error of the server with its route, and counts repeats", async () => {
    const audit = app.get(AuditLogService), real = audit.page.bind(audit);
    audit.page = () => Promise.reject(new TypeError("Cannot read properties of undefined (reading 'x')"));
    const answers = [await viewer.get("/platform/audit?q=secret"), await viewer.get("/platform/audit")];
    audit.page = real;
    expect(answers.map((a) => [a.status, a.body.error.message])).toEqual([[500, "Something went wrong."], [500, "Something went wrong."]]);
    const { open, items } = await list();
    expect(open).toBe(1);
    expect(items[0]).toMatchObject({ source: "server", place: "GET /platform/audit", message: "TypeError: Cannot read properties of undefined (reading 'x')", times: 2, requestId: answers[1].body.error.requestId, shop: null, fixedAt: null });
    expect(JSON.stringify(items)).not.toContain("secret");
    expect((await viewer.get("/platform/state")).body.trouble).toEqual({ problems: 1, jobsStopped: false });
  });

  it("doesn't count wrong input or a missing page", async () => {
    await viewer.get("/platform/audit?limit=abc");
    await client(url).get("/nowhere");
    expect((await list()).open).toBe(0);
  });

  it("is marked by an owner, and a fixed problem that returns opens again", async () => {
    const shop = await createTenant(admin, "broken"), fail = () => noteProblem({ source: "job", place: "billing.run", err: "It broke", tenantId: shop });
    fail();
    const p = (await list()).items[0];
    expect(p).toMatchObject({ source: "job", shop: { id: shop, name: "broken" }, cameBack: false });
    expect((await viewer.post("/platform/problems/fixed", { ids: [p.id], fixed: true })).status).toBe(403);
    expect((await owner.post("/platform/problems/fixed", { ids: [p.id], fixed: true })).status).toBe(204);
    const done = await list();
    expect([done.open, done.items[0].fixedBy]).toEqual([0, expect.stringContaining("owner")]);
    expect((await admin.query("select details->>'summary' as s from audit_log where action = 'settings.problem_fixed'")).rows[0].s).toBe("Marked as fixed: billing.run");
    fail();
    expect((await list()).items[0]).toMatchObject({ id: p.id, times: 2, cameBack: true, fixedAt: null });
  });

  it("is for DevEngine only", async () => {
    expect((await client(url).get("/platform/problems")).status).toBe(401);
  });
});

describe("a screen that crashed", () => {
  const crash = { name: "TypeError", message: "x is undefined for rahim@example.com", stack: "TypeError: x is undefined for rahim@example.com\n    at Pos (https://app.test/assets/pos-1.js?v=2:3:4)", page: "/:shop/admin/pos" };
  it("says so without signing in", async () => {
    const id = await createTenant(admin, "screen"), slug = (await admin.query("select slug from tenants where id = $1", [id])).rows[0].slug;
    expect((await client(url).post("/problems/screen", { ...crash, shop: slug })).status).toBe(204);
    expect((await list()).items[0]).toMatchObject({ source: "screen", place: "/:shop/admin/pos", message: "TypeError: x is undefined for [email]", stack: "at Pos (/assets/pos-1.js:3:4)", shop: { id } });
  });
  it("can't flood the list", async () => {
    const c = client(url);
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await c.post("/problems/screen", crash)).status;
    expect(last).toBe(429);
  });
});

describe("the writer", () => {
  it("keeps what it couldn't write, and forgets old ones", async () => {
    const db = app.get(PlatformDb), real = db.run.bind(db);
    noteProblem({ source: "server", place: "a", err: "down" });
    db.run = () => Promise.reject(new Error("no database"));
    await log.flush();
    db.run = real;
    expect((await list()).open).toBe(1);
    await admin.query("update platform_problems set last_at = now() - interval '91 days'");
    await log.sweep();
    expect((await list()).items).toEqual([]);
  });
});
