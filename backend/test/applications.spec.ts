// What an applicant sends and hears: papers, answers, sign-up rules, and DevEngine's messages (Super Admin completion).
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DEFAULT_SETTINGS } from "@devengine/contracts/settings";
import type pg from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { PlatformJobs } from "../src/jobs/platform.jobs.js";
import { clearLimits, client, connect, startApp } from "./setup/helpers.js";
import { signUp, staffClient, type Client } from "./setup/shop.js";

let app: NestExpressApplication, url: string, admin: pg.Client, owner: Client, reviewer: Client, support: Client, fake: Server;
let calls: { path: string; body: any }[] = [], refuse = false;
const until = async (f: () => boolean | Promise<boolean>) => { for (let i = 0; i < 100 && !(await f()); i++) await new Promise((r) => setTimeout(r, 50)); expect(await f()).toBe(true); };
const sms = () => calls.filter((c) => c.path === "/sendsms"), mails = () => calls.filter((c) => c.path === "/emails");

beforeAll(async () => {
  fake = createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      calls.push({ path: req.url!, body: req.headers["content-type"]?.includes("json") ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw)) });
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(req.url === "/sendsms" ? (refuse ? { error: 417, msg: "no" } : { error: 0, data: { request_id: 1 } }) : { id: "e1" }));
    });
  });
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
  const at = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  ({ app, url } = await startApp({ SMS_PROVIDER: "smsnetbd", SMSNETBD_KEY: "k", SMS_API_URL: at, RESEND_API_KEY: "k", MAIL_FROM: "DevEngine <hello@devengine.test>", MAIL_API_URL: at }));
  admin = await connect("admin");
  [owner, reviewer, support] = [await staffClient(url, admin, "owner"), await staffClient(url, admin, "reviewer"), await staffClient(url, admin, "support")];
});
beforeEach(async () => {
  await clearLimits();
  refuse = false;
});
afterAll(async () => {
  await admin?.query("delete from platform_settings");
  await admin?.end();
  await app?.close();
  fake?.close();
});

/** A person with an open application. */
async function applicant(more: object = {}) {
  const c = await signUp(url, "Rahima Begum");
  calls = [];
  const r = await c.post("/applications", { businessName: "Rahima Store", slug: `ap-${newId().slice(-10)}`, ownerName: "Rahima Begum", requestedPlanId: "plan_starter", details: { tradeLicence: "TL-9", bin: "123456789-0101" }, ...more });
  expect(r.status).toBe(201);
  return { c, id: r.body.id as string, slug: r.body.slug as string };
}
const put = (path: string, bytes: Buffer, mime: string) => fetch(`${url.replace("/api/v1", "")}${path}`, { method: "PUT", headers: { "content-type": mime }, body: new Uint8Array(bytes) });
async function upload(a: { c: Client; id: string }, kind: string, bytes: Buffer, mime: string) {
  const up = await a.c.post(`/applications/${a.id}/files`, { kind, mime, size: bytes.length });
  expect(up.status).toBe(201);
  expect((await put(up.body.uploadUrl, bytes, mime)).status).toBe(204);
  return { ...(await a.c.post(`/applications/${a.id}/files/${up.body.id}/complete`)), fileId: up.body.id as string, uploadUrl: up.body.uploadUrl as string };
}
const photo = (w = 60) => sharp({ create: { width: w, height: 40, channels: 3, background: "#c33" } }).png().withExif({ IFD0: { Copyright: "secret-place" } }).toBuffer();
const pdf = Buffer.from("%PDF-1.4\n%%EOF\n");

describe("papers", () => {
  it("go from the applicant to the reviewer, made new, and only deciders can open them", async () => {
    const a = await applicant(), bytes = await photo();
    const done = await upload(a, "trade_licence", bytes, "image/png");
    expect(done.body.docs).toEqual([expect.objectContaining({ kind: "trade_licence", mime: "image/jpeg" })]);
    await upload(a, "nid_front", pdf, "application/pdf");

    const seen = (await reviewer.get(`/platform/applications/${a.id}`)).body;
    expect(seen.docs).toHaveLength(2);
    expect(seen.details).toMatchObject({ tradeLicence: "TL-9", bin: "123456789-0101" });
    const open = async (c: Client, id: string) => fetch(`${url}/platform/applications/${a.id}/files/${id}`, { headers: { authorization: `Bearer ${c.token}` } });
    const file = await open(reviewer, seen.docs[0].id), got = Buffer.from(await file.arrayBuffer());
    expect(file.headers.get("content-type")).toBe("image/jpeg");
    expect(file.headers.get("cache-control")).toContain("no-store");
    expect((await sharp(got).metadata()).format).toBe("jpeg");
    expect(got.includes("secret-place")).toBe(false);
    expect((await open(reviewer, seen.docs[1].id)).headers.get("content-type")).toBe("application/pdf");
    expect((await open(support, seen.docs[0].id)).status).toBe(403);
    expect((await open(a.c, seen.docs[0].id)).status).toBe(401);
    expect((await admin.query("select count(*)::int as n from audit_log where action = 'application.paper_open' and target = $1", [`application:${a.id}`])).rows[0].n).toBe(2);

    // the old upload address can't change what was already handed in
    expect((await put(done.uploadUrl, bytes, "image/png")).status).toBe(204);
    expect(Buffer.from(await (await open(reviewer, seen.docs[0].id)).arrayBuffer()).equals(got)).toBe(true);
  });

  it("a new one of the same kind takes the old one's place, and one can be taken back", async () => {
    const a = await applicant();
    const first = await upload(a, "nid_back", await photo(), "image/png"), second = await upload(a, "nid_back", await photo(80), "image/png");
    expect(second.body.docs.map((d: { id: string }) => d.id)).toEqual([second.fileId]);
    expect(first.fileId).not.toBe(second.fileId);
    expect((await a.c.send("DELETE", `/applications/${a.id}/files/${second.fileId}`)).body.docs).toEqual([]);
  });

  it("refuses what isn't a photo or PDF, other people's applications, kinds that are off, and decided applications", async () => {
    const a = await applicant(), b = await applicant();
    const bad = await upload(a, "shop_photo", Buffer.from("not a picture at all"), "image/png");
    expect(bad.status).toBe(400);
    expect((await upload(a, "shop_photo", Buffer.from("<html>hi</html>"), "application/pdf")).status).toBe(400);
    expect((await a.c.post(`/applications/${a.id}/files`, { kind: "shop_photo", mime: "text/html", size: 5 })).status).toBe(400);
    expect((await b.c.post(`/applications/${a.id}/files`, { kind: "shop_photo", mime: "image/png", size: 5 })).status).toBe(404);
    await owner.put("/platform/settings/signup", { ...DEFAULT_SETTINGS.signup, docs: { ...DEFAULT_SETTINGS.signup.docs, shop_photo: "off" } });
    expect((await a.c.post(`/applications/${a.id}/files`, { kind: "shop_photo", mime: "image/png", size: 5 })).status).toBe(400);
    await reviewer.post(`/platform/applications/${a.id}/reject`, { message: "Not a shop" });
    expect((await a.c.post(`/applications/${a.id}/files`, { kind: "nid_front", mime: "image/png", size: 5 })).status).toBe(409);
  });

  it("are cleared ninety days after a rejection, and half-done uploads after a day", async () => {
    const a = await applicant(), kept = await applicant(), jobs = app.get(PlatformJobs, { strict: false });
    await upload(a, "nid_front", pdf, "application/pdf");
    await upload(kept, "nid_front", pdf, "application/pdf");
    await kept.c.post(`/applications/${kept.id}/files`, { kind: "nid_back", mime: "image/png", size: 5 });
    await reviewer.post(`/platform/applications/${a.id}/reject`, { message: "Not a shop" });
    const files = async (id: string) => (await admin.query("select count(*)::int as n from application_files where application_id = $1", [id])).rows[0].n;
    await jobs.run("shops.care");
    expect([await files(a.id), await files(kept.id)]).toEqual([1, 2]);
    await jobs.run("shops.care", new Date(Date.now() + 91 * 86_400_000));
    expect([await files(a.id), await files(kept.id)]).toEqual([0, 1]);
  });
});

describe("the conversation", () => {
  it("asks for papers, gets an answer, and puts the application back in the queue", async () => {
    const a = await applicant();
    expect((await a.c.post(`/applications/${a.id}/reply`, { body: "" })).status).toBe(400);
    const asked = (await reviewer.post(`/platform/applications/${a.id}/request-docs`, { message: "Please send a clearer licence" })).body;
    expect(asked).toMatchObject({ status: "docs_requested", review: { decidedBy: "reviewer person" } });
    const mine = (await a.c.get("/me")).body.applications[0];
    expect(mine.thread).toEqual([expect.objectContaining({ side: "staff", author: "DevEngine", body: "Please send a clearer licence" })]);
    expect(mine.review).toBeUndefined();

    expect((await a.c.post(`/applications/${a.id}/reply`, {})).status).toBe(400); // nothing said, nothing sent
    await upload(a, "trade_licence", pdf, "application/pdf");
    const back = await a.c.post(`/applications/${a.id}/reply`, {});
    expect(back.body).toMatchObject({ status: "pending", message: null });
    expect(back.body.thread.at(-1)).toMatchObject({ side: "applicant", body: "Sent 1 document." });
    expect((await a.c.post(`/applications/${a.id}/reply`, { body: "I also moved to a new address" })).body.status).toBe("pending");
    expect((await reviewer.get(`/platform/applications/${a.id}`)).body.thread).toHaveLength(3);
    expect((await (await applicant()).c.post(`/applications/${a.id}/reply`, { body: "hello" })).status).toBe(404);
  });

  it("lets only owners and reviewers decide", async () => {
    const a = await applicant();
    expect((await support.post(`/platform/applications/${a.id}/reject`, { message: "no thanks" })).status).toBe(403);
    expect((await support.post(`/platform/applications/${a.id}/approve`, {})).status).toBe(403);
  });
});

describe("sign-up rules", () => {
  it("tells everybody what is needed, and can be closed with a reason", async () => {
    await owner.put("/platform/settings/signup", { open: false, closedNote: "We open again in January.", docs: DEFAULT_SETTINGS.signup.docs });
    const c = await signUp(url, "Late Person");
    expect((await fetch(`${url}/applications/rules`).then((r) => r.json()))).toMatchObject({ open: false, note: "We open again in January.", docs: { trade_licence: "required" } });
    const r = await c.post("/applications", { businessName: "Late Shop", slug: `ap-${newId().slice(-10)}`, ownerName: "Late", requestedPlanId: "plan_starter" });
    expect([r.status, r.body.error.message, r.body.error.details?.reason]).toEqual([403, "We open again in January.", "signup_closed"]);
    expect((await reviewer.put("/platform/settings/signup", DEFAULT_SETTINGS.signup)).status).toBe(403);
    await owner.put("/platform/settings/signup", DEFAULT_SETTINGS.signup);
  });
});

describe("messages to the applicant", () => {
  const sent = async (id: string) => (await reviewer.get(`/platform/applications/${id}`)).body.review.sent as { template: string; sms: string; email: string }[];

  it("go out by SMS and email at every step, with the words from Settings", async () => {
    const words = DEFAULT_SETTINGS.messages.map((m) => (m.id === "app_approved" ? { ...m, en: "Hello {owner}, {shop} is open now." } : m));
    await owner.put("/platform/settings/messages", words);
    const a = await applicant({ email: undefined });
    await until(() => sms().length === 1);
    expect(sms()[0].body.msg).toContain("Rahima Begum, we have your application for Rahima Store.");
    await until(async () => (await sent(a.id))[0]?.sms === "sent");
    expect((await sent(a.id))[0]).toMatchObject({ template: "app_received", email: "off" }); // no email address on the account

    await admin.query("update users set email = $1, prefs = '{\"lang\":\"bn\"}' where id = (select user_id from shop_applications where id = $2)", [`r${newId().slice(-8)}@shop.test`, a.id]);
    await reviewer.post(`/platform/applications/${a.id}/request-docs`, { message: "লাইসেন্স দিন" });
    await until(() => mails().length === 1);
    expect(mails()[0].body.text).toContain("লাইসেন্স দিন");
    expect(sms()[1].body.msg).toContain("/signup");
    await admin.query("update users set prefs = '{}' where id = (select user_id from shop_applications where id = $1)", [a.id]);
    await owner.post(`/platform/applications/${a.id}/approve`, {});
    await until(() => sms().length === 3);
    expect(sms()[2].body.msg).toContain(`Hello Rahima Begum, Rahima Store is open now. http://localhost:8444/${a.slug}/login`);
  });

  it("are tried again, and say so when they never arrive", async () => {
    const person = await signUp(url, "Rahima Begum");
    calls = [];
    refuse = true;
    const r = await person.post("/applications", { businessName: "Rahima Store", slug: `ap-${newId().slice(-10)}`, ownerName: "Rahima Begum", requestedPlanId: "plan_starter" });
    const a = { id: r.body.id as string }, jobs = app.get(PlatformJobs, { strict: false }), later = new Date(Date.now() + 3 * 60_000);
    await until(async () => (await admin.query("select attempts from platform_messages where application_id = $1", [a.id])).rows[0].attempts === 1);
    await until(() => sms().length === 1);
    await jobs.run("messages.sweep"); // too fresh: the request may still be sending it
    expect(sms()).toHaveLength(1);
    expect((await sent(a.id))[0].sms).toBe("waiting");
    await jobs.run("messages.sweep", later);
    await jobs.run("messages.sweep", later);
    await jobs.run("messages.sweep", later);
    expect(sms()).toHaveLength(3);
    expect((await sent(a.id))[0].sms).toBe("failed");
  });
});

describe("a team member who forgot the password", () => {
  it("gets a link by email that works once, for an hour", async () => {
    const p = await staffClient(url, admin, "support"), email = (await admin.query("select email from platform_users where id = $1", [p.staffId])).rows[0].email as string;
    calls = [];
    const ask = (who: string) => client(url).post("/platform/auth/forgot", { email: who });
    expect((await ask("nobody@devengine.test")).body).toEqual({ emailOn: true });
    expect((await ask(email)).body).toEqual({ emailOn: true });
    await until(() => mails().length === 1);
    expect(mails()[0].body.to).toEqual([email]);
    const token = /invite#([\w-]+)/.exec(mails()[0].body.text)![1];
    expect((await client(url).post("/platform/auth/invite/accept", { token, password: "fresh-long-pass-9" })).status).toBe(204);
    expect((await client(url).post("/platform/auth/login", { email, password: "fresh-long-pass-9" })).body.step).toBe("totp");
    expect((await client(url).post("/platform/auth/invite/accept", { token, password: "fresh-long-pass-7" })).status).toBe(404);
  });

  it("owners can send themselves a test message", async () => {
    calls = [];
    expect((await owner.post("/platform/system/test", { channel: "sms", to: "01700000000" })).body).toEqual({ sent: true });
    expect((await owner.post("/platform/system/test", { channel: "email", to: "me@devengine.test" })).body).toEqual({ sent: true });
    expect([sms().length, mails().length]).toEqual([1, 1]);
    refuse = true;
    expect((await owner.post("/platform/system/test", { channel: "sms", to: "01700000000" })).status).toBe(503);
  });
});
