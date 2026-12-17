// The notification centre and what leaves the shop: SMS with credits, email, push (H7). One small server plays every provider.
import { generateKeyPairSync } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DEFAULT_NOTICE_PREFS } from "@devengine/core/notices";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { SslWirelessSender } from "../src/modules/auth/sms-providers.js";
import { Notices } from "../src/modules/notices/notices.service.js";
import { clearLimits, client, connect, startApp } from "./setup/helpers.js";
import { moneyShop, type MoneyShop } from "./setup/money.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";

type Member = Awaited<ReturnType<typeof memberClient>>;
type Call = { path: string; body: any; headers: Record<string, unknown> };
let app: NestExpressApplication, url: string, admin: pg.Client, root: Client, fake: Server, fakeUrl: string;
let s: MoneyShop, manager: Member, cashier: Member, far: Member;
let calls: Call[] = [], refuse = false, report = "Sent", gone = false;
const to = (path: string) => calls.filter((c) => c.path.startsWith(path));
const as = (c: Client, method: string, p: string, body?: unknown) => c.send(method, s.path(p), body, { "idempotency-key": newId() });
const list = async (c: Client = s.owner) => (await s.ok(as(c, "GET", "/notices?limit=50"))) as { items: any[]; unread: number; nextCursor: string | null };
const kinds = async (c: Client = s.owner) => (await list(c)).items.map((n) => n.kind);
const save = async (section: string, body: object) => s.ok(s.put(`/settings/${section}`, body, { "if-match": String((await s.ok(s.get("/settings")))[section].version) }));
const rule = (kind: string, channels: string[], who = ["owner"]) => save("notifications", { notify: { ...DEFAULT_NOTICE_PREFS, rules: { ...DEFAULT_NOTICE_PREFS.rules, [kind]: { to: who, channels } } } });
const until = async (f: () => boolean | Promise<boolean>) => { for (let i = 0; i < 100 && !(await f()); i++) await new Promise((r) => setTimeout(r, 50)); expect(await f()).toBe(true); };
const voidSale = async (more: Record<string, unknown> = {}) => {
  const p = await s.stocked(3), { sale } = await s.ok(s.sell([s.line(p)], more));
  await s.ok(s.post(`/sales/${sale.id}/void`, { reason: "Wrong item", sessionId: more.sessionId ?? s.session1 }));
  return sale;
};
const sms = async () => s.ok(s.get("/sms"));
const buy = (n: number) => admin.query("insert into sms_credit_ledger (id, tenant_id, reason, delta, by_name) values ($1, $2, 'purchase', $3, 'Test')", [newId(), s.tenantId, n]);
/** This month's parts of the plan are gone, except `left`. */
const useUp = async (left: number) => admin.query("insert into messages (id, tenant_id, channel, \"to\", kind, body, segments, status, send_at, by_name) values ($1, $2, 'sms', '+8801700000000', 'notice', 'x', $3, 'sent', now(), 'Test')", [newId(), s.tenantId, 5000 - left]);

beforeAll(async () => {
  fake = createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      const json = req.headers["content-type"]?.includes("json");
      calls.push({ path: req.url!, body: json ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw)), headers: req.headers });
      const say = (o: object, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(o));
      if (req.url === "/sendsms") return say(refuse ? { error: 417, msg: "Insufficient balance" } : { error: 0, data: { request_id: 77 } });
      if (req.url!.startsWith("/report/")) return say({ error: 0, data: { request_status: report === "wait" ? "Pending" : "Complete", recipients: [{ status: report }] } });
      if (req.url === "/api/v3/send-sms") return say(refuse ? { status: "FAILED", status_code: 4003 } : { status: "SUCCESS", status_code: 200, smsinfo: [{ sms_status: "SUCCESS", reference_id: "r1" }] });
      if (req.url === "/token") return say({ access_token: "ya29", expires_in: 3600 });
      if (req.url!.endsWith("messages:send")) return gone ? say({ error: { status: "UNREGISTERED" } }, 404) : say({ name: "m1" });
      return say({ id: "e1" });
    });
  });
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
  fakeUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  ({ app, url } = await startApp({
    SMS_PROVIDER: "smsnetbd", SMSNETBD_KEY: "sms-key", SMS_API_URL: fakeUrl, RESEND_API_KEY: "mail-key", MAIL_FROM: "DevEngine <hello@devengine.test>", MAIL_API_URL: fakeUrl,
    FCM_API_URL: fakeUrl, FCM_SERVICE_ACCOUNT: Buffer.from(JSON.stringify({ project_id: "p1", client_email: "a@p1.test", private_key: privateKey, token_uri: `${fakeUrl}/token` })).toString("base64"),
  }));
  admin = await connect("admin");
  root = await staffClient(url, admin, "owner");
});
beforeEach(async () => {
  await clearLimits();
  refuse = gone = false;
  report = "Sent";
  s = await moneyShop(url, root, admin);
  manager = await memberClient(url, admin, s.tenantId, "role_manager", [s.branch1]);
  cashier = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
  far = await memberClient(url, admin, s.tenantId, "role_manager", [s.branch2]);
  await save("khata", { khata: { ...(await s.ok(s.get("/settings"))).khata.value.khata, dndStart: 0, dndEnd: 0 } });
  calls = [];
});
afterAll(async () => {
  await admin.end();
  await app.close();
  fake.close();
});

describe("who is told", () => {
  it("a void tells the owner and that branch's manager, not the cashier or the other branch; each reads for themselves", async () => {
    const sale = await voidSale();
    expect((await list()).items).toMatchObject([{ kind: "void", key: `void:${sale.id}`, readAt: null, title: `Invoice ${sale.invoiceNo} voided` }]);
    expect(await kinds(manager)).toEqual(["void"]);
    expect(await kinds(far)).toEqual([]);
    expect(await kinds(cashier)).toEqual([]);
    const [n] = (await list(manager)).items;
    expect((await as(far, "POST", "/notices/read", { ids: [n.id] })).status).toBe(204);
    expect((await as(manager, "POST", "/notices/read", { ids: [n.id] })).status).toBe(204);
    expect((await as(manager, "POST", "/notices/read", { ids: "all" })).status).toBe(204);
    expect(await list(manager)).toMatchObject({ unread: 0, items: [{ readAt: expect.any(String) }] });
    expect((await list()).unread).toBe(1);
    expect((await admin.query("select count(*)::int as n from notice_reads where tenant_id = $1", [s.tenantId])).rows[0].n).toBe(1);
  });

  it("a big discount, a drawer that is short and a leave request are told; a small one isn't; switched off means nothing", async () => {
    const p = await s.stocked(10, { price: 100_000 } as never);
    const sell = (amount: number) => s.ok(s.sell([s.line(p)], { cartDiscount: { kind: "fixed", value: amount }, total: p.price - amount }));
    await sell(10_000);
    expect(await kinds()).toEqual([]);
    await sell(20_000);
    expect(await kinds()).toEqual(["large_discount"]);
    const { expected } = await s.summary();
    await s.ok(s.post(`/register-sessions/${s.session1}/close`, { counted: expected - 5_000, note: "Short" }));
    expect(await kinds()).toEqual(["session_variance", "large_discount"]);
    await s.ok(as(cashier, "POST", "/hr/leave", { typeId: "lt_casual", from: "2027-03-02", to: "2027-03-02", reason: "Exam" }));
    expect(await kinds(manager)).toEqual(["leave_request"]);
    expect(await kinds(far)).toEqual([]);
    await rule("void", []);
    const again = await s.open(s.register1, 100_000);
    await voidSale({ sessionId: again });
    expect(await kinds()).not.toContain("void");
  });

  it("one event is one notice, however often and however fast it is raised", async () => {
    const notices = app.get(Notices, { strict: false }), { TenantDb } = await import("../src/db/tenant-db.js"), db = app.get(TenantDb, { strict: false });
    const text = { kind: "void" as const, key: "void:same", link: "sales", title: "t", titleBn: "t", body: "b", bodyBn: "b" };
    const r = await Promise.all([1, 2, 3, 4].map(() => db.runAs(s.tenantId, (tx) => notices.raise(tx, s.tenantId, text))));
    expect(r.filter(Boolean)).toHaveLength(1);
    expect(await kinds()).toEqual(["void"]);
  });

  it("the open page of a manager hears it at once, only for their branch, with ids only", async () => {
    const listen = async (c: Client) => {
      const stop = new AbortController(), res = await fetch(`${url}/t/${s.slug}/live`, { headers: { authorization: `Bearer ${c.token}` }, signal: stop.signal });
      const got = { text: "", stop };
      void (async () => { const r = res.body!.getReader(); for (;;) { const { value, done } = await r.read(); if (done) return; got.text += new TextDecoder().decode(value); } })().catch(() => undefined);
      return got;
    };
    const [near, other, till] = await Promise.all([manager, far, cashier].map(listen));
    await voidSale();
    await until(() => near.text.includes("notice.created"));
    // the cashier clocks in: they and who sees the team hear it
    await cashier.post(`/t/${s.slug}/me/clock`, {});
    await until(() => till.text.includes("hr.changed") && near.text.includes("hr.changed"));
    expect(near.text).not.toContain("Invoice");
    expect(other.text + till.text).not.toContain("notice.created");
    for (const x of [near, other, till]) x.stop.abort();
  });
});

describe("the quarter-hour scan", () => {
  const scan = (now?: Date) => app.get(ShopJobs, { strict: false }).scanNotices(now);
  it("low stock once a day, an overdue khata once a week, a plan limit at 80%; a second run adds nothing", async () => {
    const p = await s.product({ reorderLevel: 5, nameEn: "Fan" } as never);
    await s.ok(s.grn(p.id, 2, 1_000));
    const c = await s.customer();
    await s.ok(s.khata(c.id, { kind: "gave", amount: 50_000, note: "Old due", date: new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10) }));
    await useUp(500);
    await app.get(ShopJobs, { strict: false }).remind();
    await scan();
    const found = (await list()).items;
    expect(found.map((n) => n.kind)).toEqual(expect.arrayContaining(["low_stock", "plan_usage", "khata_due"]));
    expect(found.find((n) => n.kind === "low_stock").body).toContain("Fan");
    await scan();
    expect((await list()).items).toHaveLength(found.length);
    await scan(new Date(Date.now() + 86_400_000));
    expect((await kinds()).filter((k) => k === "low_stock")).toHaveLength(2);
  });
});

describe("SMS, email and push", () => {
  it("goes out to the people of the rule by every channel it names", async () => {
    await admin.query("update users set email = 'boss@shop.test' where id = (select user_id from tenant_members where tenant_id = $1 and is_owner)", [s.tenantId]);
    expect((await as(s.owner, "POST", "/push-tokens", { token: "phone-token-0123456789", platform: "android" })).status).toBe(204);
    await rule("void", ["in_app", "sms", "email", "push"], ["owner", "manager"]);
    calls = [];
    const sale = await voidSale();
    await until(() => to("/sendsms").length >= 2 && to("/emails").length >= 1 && to("/v1/projects/p1").length >= 1);
    await new Promise((r) => setTimeout(r, 200));
    expect(to("/sendsms")).toHaveLength(2); // the owner and this branch's manager
    expect(to("/sendsms")[0].body).toMatchObject({ api_key: "sms-key", to: expect.stringMatching(/^8801\d{9}$/), msg: expect.stringContaining(sale.invoiceNo) });
    expect(to("/emails")[0].body).toMatchObject({ to: ["boss@shop.test"], from: "DevEngine <hello@devengine.test>" });
    expect(to("/emails")[0].body.html).toContain(`/${s.slug}/admin/sales/${sale.id}`);
    expect(to("/emails")[0].headers["idempotency-key"]).toBeTruthy();
    expect(to("/v1/projects/p1")[0]).toMatchObject({ headers: { authorization: "Bearer ya29" }, body: { message: { token: "phone-token-0123456789" } } });
    expect(await sms()).toMatchObject({ used: 2, live: true, credits: 0 });
    // sent once: a late job and the scan find nothing to do
    const id = (await list()).items[0].id;
    expect(await app.get(Notices, { strict: false }).send(s.tenantId, id)).toBe(0);
  });

  it("a phone whose app is gone is forgotten; signing out forgets it too", async () => {
    const left = async () => (await admin.query("select count(*)::int as n from push_tokens where tenant_id = $1", [s.tenantId])).rows[0].n;
    for (const token of ["phone-token-0123456789", "other-token-0123456789"]) await as(s.owner, "POST", "/push-tokens", { token, platform: "web" });
    expect((await as(manager, "DELETE", "/push-tokens", { token: "other-token-0123456789" })).status).toBe(204);
    expect(await left()).toBe(2);
    expect((await as(s.owner, "DELETE", "/push-tokens", { token: "other-token-0123456789" })).status).toBe(204);
    expect(await left()).toBe(1);
    await rule("void", ["in_app", "push"]);
    gone = true;
    await voidSale();
    await until(async () => (await left()) === 0);
  });

  const send = async (more: object = {}) => (await s.ok(s.post("/messages", { channel: "sms", to: "01711000001", kind: "receipt", body: "Hello", ...more }))).message;
  it("the plan's SMS first, then bought ones; without enough nothing is taken; two at once can't share the last one", async () => {
    await useUp(1);
    await send();
    expect(await sms()).toMatchObject({ used: 5000, credits: 0 });
    expect(await send()).toMatchObject({ status: "blocked_limit" });
    expect(await sms()).toMatchObject({ used: 5000, credits: 0, ledger: [] });
    await buy(2);
    expect((await send({ body: "x".repeat(400) }))).toMatchObject({ status: "blocked_limit" }); // 3 parts, 2 left
    expect((await sms()).credits).toBe(2);
    const r = await Promise.all([1, 2, 3, 4].map(() => send()));
    expect(r.filter((x) => x.status === "sent")).toHaveLength(2);
    expect(await sms()).toMatchObject({ used: 5000, credits: 0 });
    expect((await sms()).ledger.filter((l: any) => l.reason === "send")).toHaveLength(2);
  });

  it("what the provider refuses costs nothing, and the message says it failed", async () => {
    await useUp(0);
    await buy(5);
    refuse = true;
    expect(await send()).toMatchObject({ status: "failed" });
    expect(await sms()).toMatchObject({ credits: 5, ledger: [{ reason: "refund", delta: 1 }, { reason: "send", delta: -1 }, { reason: "purchase" }] });
  });

  it("delivery is asked for: arrived is marked, what never arrived is given back once", async () => {
    await useUp(0);
    await buy(5);
    const ok = await send(), lost = await send(), jobs = app.get(ShopJobs, { strict: false }), later = new Date(Date.now() + 120_000);
    const status = async (id: string) => (await admin.query("select status from messages where id = $1", [id])).rows[0].status;
    await admin.query("update messages set provider_id = null where id = $1", [lost.id]);
    report = "wait";
    await jobs.smsReports(later);
    expect(await status(ok.id)).toBe("sent");
    report = "Sent";
    await jobs.smsReports(later);
    expect(await status(ok.id)).toBe("delivered");
    await admin.query("update messages set provider_id = '78' where id = $1", [lost.id]);
    report = "Failed";
    await jobs.smsReports(later);
    await jobs.smsReports(later);
    expect(await status(lost.id)).toBe("failed");
    expect((await sms()).credits).toBe(4);
  });

  it("SSL Wireless gets what its API asks for, and its refusal is a refusal", async () => {
    const p = new SslWirelessSender({ SSLWIRELESS_TOKEN: "tok", SSLWIRELESS_SID: "SID1", SMS_API_URL: fakeUrl } as never);
    expect(await p.send("+8801711000001", "হ্যালো", "notice")).toBe("r1");
    expect(calls.at(-1)!.body).toMatchObject({ api_token: "tok", sid: "SID1", msisdn: "8801711000001", sms: "হ্যালো" });
    expect(calls.at(-1)!.body.csms_id.length).toBeLessThanOrEqual(20);
    refuse = true;
    await expect(p.send("+8801711000001", "x", "notice")).rejects.toThrow("4003");
  });
});

describe("a password code by email", () => {
  it("goes to the address of the account; without one nothing is sent; the code works once", async () => {
    const ask = (phone: string) => client(url).post("/auth/otp/send", { phone, purpose: "reset", via: "email" });
    await admin.query("update users set email = 'm@shop.test' where id = $1", [manager.userId]);
    const sent = await ask(manager.phone);
    expect(sent.status).toBe(200);
    expect(to("/emails").at(-1)!.body).toMatchObject({ to: ["m@shop.test"] });
    expect(to("/emails").at(-1)!.body.text).toContain(sent.body.devCode);
    const n = to("/emails").length, none = await ask(cashier.phone), unknown = await ask("01999000111");
    expect([none.status, unknown.status]).toEqual([400, 404]);
    expect(to("/emails")).toHaveLength(n);
    const reset = () => client(url).post("/auth/password/reset", { phone: manager.phone, code: sent.body.devCode, password: "a-new-password-9" });
    expect((await reset()).status).toBeLessThan(300);
    expect((await reset()).status).toBe(400);
    expect((await client(url).post("/auth/login", { identifier: manager.phone, password: "a-new-password-9" })).status).toBe(200);
  });
});
