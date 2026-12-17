// DevEngine's own bills (H8), from the first invoice to a closed shop. Time goes by with skipDays; the clock stands at noon in Dhaka.
import type { NestExpressApplication } from "@nestjs/platform-express";
import { addCycle } from "@devengine/core/platform/billing";
import { dhakaDay } from "@devengine/core/time";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { newId } from "../src/common/ids.js";
import { skipDays } from "../src/db/skip-days.js";
import { BillingPayService } from "../src/modules/billing/pay.service.js";
import { PlatformBillingService } from "../src/modules/billing/platform-billing.service.js";
import { fakeGateway } from "./setup/gateway.js";
import { clearLimits, connect, startApp } from "./setup/helpers.js";
import { approvedShop, memberClient, staffClient, type Client } from "./setup/shop.js";

const DAY = 86_400_000;
let app: NestExpressApplication, url: string, admin: pg.Client, staff: Client, gate: Awaited<ReturnType<typeof fakeGateway>>, jobs: PlatformBillingService;
type Shop = Awaited<ReturnType<typeof approvedShop>>;
// Prices with 15% VAT
const STARTER = 57385, GROWTH = 114885;
/** Rows that other test files left: checks over a whole table leave them out, so the order of the files doesn't matter. */
let before: { invoices: string[]; shops: string[] };

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${dhakaDay(new Date())}T12:00:00+06:00`) });
  gate = await fakeGateway();
  ({ app, url } = await startApp({ COURIER_ALLOW_LOCAL: "true", BILLING_SSLCOMMERZ_STORE_ID: "shop_test", BILLING_SSLCOMMERZ_PASSWORD: "gateway-pass-123", BILLING_SSLCOMMERZ_SANDBOX: "true", SSLCOMMERZ_URL: gate.base, WEB_ORIGIN: "http://localhost:8443" }));
  admin = await connect("admin");
  staff = await staffClient(url, admin, "owner");
  jobs = app.get(PlatformBillingService);
  const ids = async (sql: string) => (await admin.query(sql)).rows.map((r) => r.id as string);
  before = { invoices: await ids("select id from platform_invoices"), shops: await ids("select id from tenants") };
}, 60_000);
afterAll(async () => {
  vi.useRealTimers();
  await app?.close();
  await admin?.end();
  await gate?.close();
});

const bill = async (s: Shop) => (await s.owner.get(`/t/${s.slug}/billing`)).body;
const open = async (s: Shop) => (await bill(s)).invoices.filter((i: { status: string }) => i.status === "open");
const status = async (s: Shop) => (await admin.query("select status from tenants where id = $1", [s.tenantId])).rows[0].status as string;
/** What the hourly job does for this shop. Other test files share the database, so only one test runs it for everybody. */
const tick = (s: Shop, now?: Date) => jobs.runOne(s.tenantId, now);
const move = async (s: Shop, days: number) => { await skipDays(admin, s.tenantId, days); return tick(s); };
/** Other files add versions of the plans, so plans are compared and not versions. */
const planNow = async (s: Shop) => (await admin.query("select v.plan_id, p.plan_id as next from tenants t join plan_versions v on v.id = t.plan_version_id left join plan_versions p on p.id = t.pending_plan_version_id where t.id = $1", [s.tenantId])).rows[0] as { plan_id: string; next: string | null };
const pay = (id: string, amount: number, more: object = {}) => staff.post(`/platform/invoices/${id}/payments`, { key: newId(), method: "bkash", ref: `TRX${newId().slice(-9)}`, amount, ...more });
const product = (s: Shop) => s.owner.send("POST", `/t/${s.slug}/categories`, { nameEn: `C ${newId().slice(-6)}`, nameBn: "ক", icon: "tag" });
/** A trial shop, or one that has just paid its first period. */
const shop = async (plan = "plan_starter", paid = true): Promise<Shop> => {
  await clearLimits();
  const s = await approvedShop(url, staff, plan);
  if (!paid) return s;
  await tick(s);
  const [i] = await open(s);
  expect((await pay(i.id, i.total)).status).toBe(201);
  await skipDays(admin, s.tenantId, 3); // the paid period starts now
  return s;
};
const trial = async (plan = "plan_starter"): Promise<Shop> => {
  const s = await shop(plan, false);
  await admin.query("update tenants set status = 'trialing', current_period_end = null, trial_ends_at = $2 where id = $1", [s.tenantId, new Date(Date.now() + 14 * DAY)]);
  return s;
};

describe("a shop's life", () => {
  it("trial → paid → past due → read-only → paid again, each step by the real dates", async () => {
    const s = await trial();
    await move(s, 6);
    expect((await bill(s)).invoices).toEqual([]); // 8 days left: too early
    await move(s, 1);
    const [first] = await open(s), b = await bill(s);
    expect(first).toMatchObject({ kind: "subscription", total: STARTER, vat: 7485, status: "open" });
    expect(first.number).toMatch(/^DE-\d{4}-\d{5}$/);
    expect(first.dueAt).toBe(b.endsAt);
    expect(b.next.total).toBe(STARTER);

    // paid early: the trial days are kept
    await pay(first.id, STARTER);
    expect(await status(s)).toBe("active");
    const t1 = (await bill(s)).endsAt;
    expect(t1).toBe(addCycle(new Date(first.dueAt), "month").toISOString());

    // the next period, not paid
    await skipDays(admin, s.tenantId, 7);
    const left = Math.round((new Date((await bill(s)).endsAt).getTime() - Date.now()) / DAY);
    await move(s, left - 2);
    expect(await status(s)).toBe("active");
    await move(s, 2);
    expect(await status(s)).toBe("past_due");
    expect((await product(s)).status).toBe(201); // grace: everything still works
    await move(s, 13);
    expect(await status(s)).toBe("past_due");
    await move(s, 1);
    expect(await status(s)).toBe("restricted");
    const refused = await product(s);
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe("tenant_read_only");
    expect((await s.owner.get(`/t/${s.slug}/products`)).status).toBe(200); // reading still works

    const owed = await open(s);
    expect(owed).toHaveLength(1);
    await pay(owed[0].id, STARTER);
    expect(await status(s)).toBe("active");
    expect((await product(s)).status).toBe(201);
    // it starts again today, not on the days it was locked
    expect((await bill(s)).endsAt).toBe(addCycle(new Date(), "month").toISOString());
    const events = (await admin.query("select from_status, to_status, actor from subscription_events where tenant_id = $1 order by id", [s.tenantId])).rows.map((e) => `${e.from_status}>${e.to_status}`);
    expect(events.slice(1)).toEqual(["trialing>active", "active>past_due", "past_due>restricted", "restricted>active"]);
  });

  it("an unpaid trial becomes read-only, then suspended, then closed; a suspended owner can still see the bill and pay", async () => {
    const s = await trial(), t = await trial();
    for (const x of [s, t]) { await move(x, 14); expect(await status(x)).toBe("restricted"); await move(x, 364); expect(await status(x)).toBe("restricted"); await move(x, 1); expect(await status(x)).toBe("suspended"); }
    expect((await product(s)).body.error.code).toBe("tenant_locked");
    expect((await s.owner.get(`/t/${s.slug}/billing`)).status).toBe(200);
    const [i] = await open(s), go = await s.owner.post(`/t/${s.slug}/billing/invoices/${i.id}/pay`, { with: "online" });
    expect(go.body).toEqual({ url: expect.any(String) });
    const p = gate.pay(gate.tranOf(go.body.url));
    expect((await staff.send("POST", "/hooks/sslcommerz-billing", { tran_id: p.tranId, val_id: p.valId })).body).toEqual({ ok: true });
    expect(await status(s)).toBe("active");
    await move(t, 89);
    expect(await status(t)).toBe("suspended");
    await move(t, 1);
    expect(await status(t)).toBe("closed");
    expect((await admin.query("select status from platform_invoices where tenant_id = $1", [t.tenantId])).rows).toEqual([{ status: "uncollectible" }]);
  });

  it("one long absence of the job still leaves the grace period", async () => {
    const s = await shop();
    await move(s, 60);
    expect(await status(s)).toBe("past_due");
    await move(s, 3);
    expect(await status(s)).toBe("past_due");
    expect(await open(s)).toHaveLength(1); // two months went by, one bill
  });

  it("reminds once per step and only while people are awake", async () => {
    const s = await shop(), count = async () => (await admin.query("select key from notices where tenant_id = $1 and key like 'bill:%' order by at", [s.tenantId])).rows.length;
    const left = Math.round((new Date((await bill(s)).endsAt).getTime() - Date.now()) / DAY);
    const before = await count(); // the first bill had its own
    await move(s, left - 7);
    expect(await count()).toBe(before + 1);
    await tick(s);
    expect(await count()).toBe(before + 1);
    await move(s, 4);
    expect(await count()).toBe(before + 2);
    await skipDays(admin, s.tenantId, 2);
    await tick(s, new Date(Date.now() + 13 * 3_600_000)); // 01:00
    expect(await count()).toBe(before + 2);
    await tick(s);
    expect(await count()).toBe(before + 3);
    const list = await s.owner.get(`/t/${s.slug}/notices`);
    expect(list.body.items[0]).toMatchObject({ kind: "billing", link: "billing" });
    expect(list.body.items[0].body).toContain("৳573.85");
    const manager = await memberClient(url, admin, s.tenantId, "role_manager");
    expect((await manager.get(`/t/${s.slug}/notices`)).body.items.filter((n: { kind: string }) => n.kind === "billing")).toEqual([]);
  });

  it("Super Admin runs the job for every shop and sees what it did", async () => {
    const s = await trial();
    await skipDays(admin, s.tenantId, 15);
    const r = await staff.post("/platform/billing/run");
    expect(r.body.failed).toBe(0);
    expect(r.body.shops).toBeGreaterThanOrEqual(1);
    expect(r.body.moved).toContainEqual({ name: "Test Shop", from: "trialing", to: "restricted" });
    expect(await status(s)).toBe("restricted");
  });

  it("a plan that costs nothing goes on without a bill", async () => {
    const s = await shop("plan_lite", false);
    await move(s, 40);
    expect(await status(s)).toBe("active");
    const b = await bill(s);
    expect(b.invoices).toEqual([]);
    expect(new Date(b.endsAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("a shop suspended by a person stays so, even when it pays", async () => {
    const s = await shop();
    await move(s, 27);
    expect((await staff.post(`/platform/tenants/${s.tenantId}/status`, { to: "suspended", reason: "Fraud check" })).status).toBe(204);
    const [i] = await open(s);
    await pay(i.id, i.total);
    expect(await status(s)).toBe("suspended");
    await move(s, 200);
    expect(await status(s)).toBe("suspended");
    expect((await s.owner.post(`/t/${s.slug}/billing/resume`)).status).toBe(403);
  });

  it("opening a read-only shop by hand gives it time to pay", async () => {
    const s = await trial();
    await move(s, 14);
    expect((await staff.post(`/platform/tenants/${s.tenantId}/status`, { to: "active", reason: "Promised to pay" })).status).toBe(204);
    await tick(s);
    expect(await status(s)).toBe("active");
    await move(s, 14);
    expect(await status(s)).toBe("past_due");
  });
});

describe("plan changes", () => {
  it("an upgrade is prorated, works when paid, and the same price is charged that was shown", async () => {
    const s = await shop();
    await skipDays(admin, s.tenantId, 10);
    const before = await bill(s), q = (await s.owner.post(`/t/${s.slug}/billing/plan-preview`, { planId: "plan_growth" })).body;
    const d = before.daysLeft / before.daysInPeriod, want = Math.round(99900 * d) - Math.round(49900 * d);
    expect(q).toMatchObject({ when: "now", blockers: [] });
    expect(q.bill.subtotal).toBe(want);
    expect(q.bill.total).toBe(want + Math.round(want * 0.15));
    const stale = await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_growth", total: q.bill.total - 1 });
    expect(stale.body.error.code).toBe("price_changed");
    const r = await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_growth", total: q.bill.total });
    expect(r.body.when).toBe("now");
    const plan = async () => (await planNow(s)).plan_id;
    expect(await plan()).toBe("plan_starter");
    await pay(r.body.invoiceId, q.bill.total);
    expect(await plan()).toBe("plan_growth");
    expect((await bill(s)).endsAt).toBe(before.endsAt); // the period stays
    expect((await bill(s)).next.total).toBe(GROWTH);
  });

  it("an upgrade nobody pays is dropped and costs nothing", async () => {
    const s = await shop(), q = (await s.owner.post(`/t/${s.slug}/billing/plan-preview`, { planId: "plan_growth" })).body;
    await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_growth", total: q.bill.total });
    await move(s, 3);
    expect(await status(s)).toBe("active");
    expect(await open(s)).toEqual([]);
  });

  it("a downgrade waits for the renewal, and is refused while the shop uses more", async () => {
    const s = await shop("plan_growth");
    await admin.query("update tenant_usage set used = 6 where tenant_id = $1 and key = 'limit.staff'", [s.tenantId]);
    const no = await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_starter", total: 0 });
    expect(no.status).toBe(403);
    expect(no.body.error).toMatchObject({ code: "limit_reached", details: [{ key: "limit.staff", used: 6, limit: 5 }] });
    await admin.query("update tenant_usage set used = 2 where tenant_id = $1 and key = 'limit.staff'", [s.tenantId]);
    expect((await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_starter", total: 0 })).body).toEqual({ invoiceId: null, when: "renewal" });
    expect((await bill(s)).next.total).toBe(STARTER);
    await move(s, 27);
    const [i] = await open(s);
    expect(i.total).toBe(STARTER);
    expect((await planNow(s)).plan_id).toBe("plan_growth");
    await pay(i.id, i.total);
    expect(await planNow(s)).toEqual({ plan_id: "plan_starter", next: null });
  });

  it("drops a waiting downgrade the shop has grown out of, and tells the owner", async () => {
    const s = await shop("plan_growth");
    await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_starter", total: 0 });
    await admin.query("update tenant_usage set used = 8 where tenant_id = $1 and key = 'limit.staff'", [s.tenantId]);
    await move(s, 27);
    expect((await open(s))[0].total).toBe(GROWTH);
    expect((await s.owner.get(`/t/${s.slug}/notices`)).body.items.map((n: { title: string }) => n.title)).toContain("Your plan stays as it is");
  });

  it("in a trial the plan changes at once and the first bill is for the new one", async () => {
    const s = await trial();
    await move(s, 8);
    expect((await open(s))[0].total).toBe(STARTER);
    expect((await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_growth", total: 0 })).body).toEqual({ invoiceId: null, when: "now" });
    const after = await open(s);
    expect(after).toHaveLength(1);
    expect(after[0].total).toBe(GROWTH);
    expect(await status(s)).toBe("trialing");
    // to the free plan: no trial, no bill
    await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_starter", total: 0 });
    await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_lite", total: 0 });
    expect(await open(s)).toEqual([]);
    expect(await status(s)).toBe("active");
  });

  it("from the free plan a full period starts with the payment", async () => {
    const s = await shop("plan_lite", false);
    await skipDays(admin, s.tenantId, 12);
    const q = (await s.owner.post(`/t/${s.slug}/billing/plan-preview`, { planId: "plan_starter" })).body;
    expect(q.bill.total).toBe(STARTER);
    const r = await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_starter", total: STARTER });
    await pay(r.body.invoiceId, STARTER);
    expect((await bill(s)).endsAt).toBe(addCycle(new Date(), "month").toISOString());
  });

  it("a read-only shop can come back on a cheaper plan", async () => {
    const s = await trial("plan_growth");
    await move(s, 14);
    const r = await s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_starter", total: 0 });
    const [i] = await open(s);
    expect(r.body.invoiceId).toBe(i.id);
    expect(i.total).toBe(STARTER);
    await pay(i.id, i.total);
    expect(await planNow(s)).toEqual({ plan_id: "plan_starter", next: null });
    expect(await status(s)).toBe("active");
  });

  it("yearly from the next bill on", async () => {
    const s = await shop();
    await s.owner.send("PUT", `/t/${s.slug}/billing/cycle`, { cycle: "year" });
    expect((await bill(s)).next.subtotal).toBe(499000);
    await move(s, 27);
    const [i] = await open(s);
    await pay(i.id, i.total);
    const b = await bill(s);
    expect(b).toMatchObject({ cycle: "year", nextCycle: null });
    expect(b.daysInPeriod).toBeGreaterThanOrEqual(365);
  });

  it("Super Admin: now with the difference, or back as credit", async () => {
    const s = await shop("plan_growth");
    expect((await staff.post(`/platform/tenants/${s.tenantId}/plan`, { versionId: "pv_starter_1", timing: "now" })).status).toBe(204);
    const b = await bill(s);
    expect(b.credit).toBe(Math.round((99900 - 49900) * 1));
    await staff.post(`/platform/tenants/${s.tenantId}/plan`, { versionId: "pv_growth_1", timing: "now" });
    const [i] = await open(s);
    expect(i.kind).toBe("change");
    expect((await planNow(s)).plan_id).toBe("plan_growth");
    // not paid: the shop already has the plan, so this bill counts
    await move(s, 3);
    expect(await status(s)).toBe("past_due");
    await s.owner.post(`/t/${s.slug}/billing/invoices/${i.id}/pay`, { with: "credit" });
    expect(await status(s)).toBe("past_due"); // 500.00 of credit, 575.00 to pay
    await pay(i.id, i.total - b.credit);
    expect(await status(s)).toBe("active");
    expect((await bill(s)).credit).toBe(0);
  });
});

describe("add-ons, SMS and coupons", () => {
  it("more is paid for the days left, less ends with the period", async () => {
    const s = await shop(), q = (await s.owner.post(`/t/${s.slug}/billing/addon-preview`, { addonId: "ad_staff", qty: 2 })).body;
    expect(q.bill.subtotal).toBe(39800);
    const r = await s.owner.send("PUT", `/t/${s.slug}/billing/addons/ad_staff`, { qty: 2, total: q.bill.total });
    const max = async () => (await s.owner.get(`/t/${s.slug}/context`)).body.effective.limits["limit.staff"];
    expect(await max()).toBe(5);
    await pay(r.body.invoiceId, q.bill.total);
    expect(await max()).toBe(11);
    expect((await bill(s)).next.subtotal).toBe(49900 + 39800);
    await admin.query("update tenant_usage set used = 10 where tenant_id = $1 and key = 'limit.staff'", [s.tenantId]);
    expect((await s.owner.send("PUT", `/t/${s.slug}/billing/addons/ad_staff`, { qty: 1, total: 0 })).body.error.code).toBe("limit_reached");
    await admin.query("update tenant_usage set used = 5 where tenant_id = $1 and key = 'limit.staff'", [s.tenantId]);
    expect((await s.owner.send("PUT", `/t/${s.slug}/billing/addons/ad_staff`, { qty: 1, total: 0 })).body.when).toBe("renewal");
    expect(await max()).toBe(11);
    expect((await bill(s)).addonChanges).toEqual([{ addonId: "ad_staff", nextQty: 1 }]);
    await move(s, 27);
    const [i] = await open(s);
    expect(i.subtotal).toBe(49900 + 19900);
    await pay(i.id, i.total);
    expect(await max()).toBe(8);
  });

  it("SMS packs go to the shop's SMS credit when they are paid, once", async () => {
    const s = await shop(), q = (await s.owner.post(`/t/${s.slug}/billing/addon-preview`, { addonId: "ad_sms", qty: 2 })).body;
    const r = await s.owner.send("PUT", `/t/${s.slug}/billing/addons/ad_sms`, { qty: 2, total: q.bill.total }), credits = async () => (await s.owner.get(`/t/${s.slug}/sms`)).body.credits;
    expect(await credits()).toBe(0);
    await pay(r.body.invoiceId, q.bill.total);
    expect(await credits()).toBe(2000);
    expect((await staff.send("PUT", `/platform/tenants/${s.tenantId}/addons/ad_sms`, { qty: 1 })).status).toBe(400);
    // used SMS can't be given back
    await admin.query("insert into sms_credit_ledger (id, tenant_id, reason, delta, by_name) values ($1, $2, 'adjust', -1, 'Test')", [newId(), s.tenantId]);
    const refund = (give: string) => staff.post(`/platform/invoices/${r.body.invoiceId}/status`, { to: "refunded", reason: "By mistake", give });
    expect((await refund("money")).body.error.details).toEqual({ reason: "sms_used" });
    await admin.query("insert into sms_credit_ledger (id, tenant_id, reason, delta, by_name) values ($1, $2, 'adjust', 1, 'Test')", [newId(), s.tenantId]);
    expect((await refund("money")).status).toBe(204);
    expect(await credits()).toBe(0);
    expect((await refund("money")).status).toBe(409);
    const money = (await admin.query("select sum(amount)::int as n from platform_payments where invoice_id = $1", [r.body.invoiceId])).rows[0].n;
    expect(money).toBe(0);
  });

  it("sells the SMS pack that fits: from a number, or with the shop's approved name", async () => {
    const s = await shop(), ask = (addonId: string) => s.owner.post(`/t/${s.slug}/billing/addon-preview`, { addonId, qty: 1 });
    expect((await ask("ad_sms")).body.bill.subtotal).toBe(50000);
    expect((await ask("ad_sms_brand")).body.error.details).toEqual({ reason: "sms_name" });
    await admin.query("insert into sms_senders (tenant_id, name, status, provider_id, decided_at, decided_by) values ($1, 'TESTSHOP', 'approved', 'TESTSHOP', now(), 'Test')", [s.tenantId]);
    expect((await ask("ad_sms_brand")).body.bill.subtotal).toBe(80000);
    expect((await ask("ad_sms")).body.error.details).toEqual({ reason: "sms_name" });
    expect((await s.owner.send("PUT", `/t/${s.slug}/billing/addons/ad_sms`, { qty: 1, total: 57500 })).status).toBe(400);
  });

  it("a coupon comes off as many bills as it says, once per shop, and not beyond its number", async () => {
    const s = await shop(), t = await shop(), code = `SAVE${newId().slice(-6).toUpperCase()}`, id = `cp_${newId().slice(-10)}`;
    const coupon = { code, kind: "percent", value: 20, planIds: ["plan_starter"], cycles: 1, maxRedemptions: 1, startsAt: new Date(Date.now() - DAY).toISOString(), endsAt: null, active: true };
    expect((await staff.send("PUT", `/platform/coupons/${id}`, coupon)).status).toBe(204);
    expect((await s.owner.post(`/t/${s.slug}/billing/coupon`, { code: "NOPE" })).status).toBe(400);
    const both = await Promise.all([s, t].map((x) => x.owner.post(`/t/${x.slug}/billing/coupon`, { code: code.toLowerCase() })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    const w = both[0].status === 200 ? s : t;
    expect((await bill(w)).next).toMatchObject({ subtotal: 49900, discount: 9980, total: Math.round(39920 * 1.15) });
    await move(w, 27);
    const [i] = await open(w);
    expect(i).toMatchObject({ couponCode: code, discount: 9980 });
    expect((await staff.send("PUT", `/platform/coupons/${id}`, { ...coupon, value: 50 })).status).toBe(400);
    await pay(i.id, i.total);
    const b = await bill(w);
    expect(b.coupon).toBeNull();
    expect(b.next.discount).toBe(0);
    expect((await w.owner.post(`/t/${w.slug}/billing/coupon`, { code })).body.error.message).toMatch(/already used/);
  });

  it("a coupon for all of it needs no payment", async () => {
    const s = await shop(), code = `FREE${newId().slice(-6).toUpperCase()}`;
    await staff.send("PUT", `/platform/coupons/cp_${newId().slice(-10)}`, { code, kind: "percent", value: 100, planIds: [], cycles: 1, maxRedemptions: 5, startsAt: new Date(Date.now() - DAY).toISOString(), endsAt: null, active: true });
    await s.owner.post(`/t/${s.slug}/billing/coupon`, { code });
    const before = (await bill(s)).endsAt;
    await move(s, 27);
    const b = await bill(s);
    expect(b.invoices[0]).toMatchObject({ status: "paid", total: 0 });
    expect(new Date(b.endsAt).getTime()).toBeGreaterThan(new Date(before).getTime());
  });
});

describe("money", () => {
  it("numbers have no gaps, also when many bills are made at once", async () => {
    const list = [];
    for (let i = 0; i < 4; i++) list.push(await shop("plan_lite", false));
    await Promise.all(list.map((s) => s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_starter", total: STARTER })));
    const n = (await admin.query("select number from platform_invoices where id <> all($1::uuid[]) order by number", [before.invoices])).rows.map((r) => Number(r.number.split("-")[2]));
    expect(n).toEqual(n.map((_, i) => n[0] + i));
  });

  it("a payment is booked once: same form, same transaction number, two people at once", async () => {
    const s = await shop(), t = await shop();
    await move(s, 27);
    await move(t, 27);
    const [i] = await open(s), [j] = await open(t), body = { key: newId(), method: "bkash", ref: "TWICE12345", amount: i.total };
    const same = await Promise.all([1, 2, 3].map(() => staff.post(`/platform/invoices/${i.id}/payments`, body)));
    expect(same.every((r) => r.status === 201)).toBe(true);
    expect((await admin.query("select count(*)::int as n from platform_payments where invoice_id = $1", [i.id])).rows[0].n).toBe(1);
    expect((await pay(j.id, j.total, { ref: "twice12345" })).status).toBe(409);
    const race = await Promise.all([1, 2].map(() => pay(j.id, j.total)));
    expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it("too little is refused, too much becomes credit, and credit pays later bills", async () => {
    const s = await shop();
    await move(s, 27);
    const [i] = await open(s), short = await pay(i.id, i.total - 100);
    expect(short.status).toBe(400);
    expect(short.body.error.message).toContain("৳1");
    await pay(i.id, i.total + STARTER);
    expect((await bill(s)).credit).toBe(STARTER);
    // without consent credit isn't touched
    await skipDays(admin, s.tenantId, 3);
    const left = Math.round((new Date((await bill(s)).endsAt).getTime() - Date.now()) / DAY);
    expect((await s.owner.post(`/t/${s.slug}/billing/auto-renew`, { on: true, text: "something-else" })).status).toBe(400);
    expect((await s.owner.post(`/t/${s.slug}/billing/auto-renew`, { on: true, text: "auto-renew-v2" })).status).toBe(204);
    expect((await bill(s)).autoRenew).toMatchObject({ text: "auto-renew-v2", by: "Shop Owner" });
    await move(s, left);
    expect(await status(s)).toBe("active");
    expect((await bill(s)).credit).toBe(0);
    expect((await admin.query("select method, amount::int from platform_payments where tenant_id = $1 order by at desc, id desc limit 1", [s.tenantId])).rows[0]).toEqual({ method: "credit", amount: STARTER });
  });

  it("online: forged reports, wrong amounts and other references pay nothing; a lost report is found", async () => {
    const s = await shop();
    await move(s, 27);
    const [i] = await open(s), start = async () => gate.tranOf((await s.owner.post(`/t/${s.slug}/billing/invoices/${i.id}/pay`, { with: "online" })).body.url);
    const a = await start();
    await staff.post("/hooks/sslcommerz-billing", { tran_id: a, val_id: "made-up" });
    expect((await open(s))[0].id).toBe(i.id);
    gate.pay(a, { paidAmount: "1.00" });
    await staff.post("/hooks/sslcommerz-billing", { tran_id: a });
    expect(await open(s)).toHaveLength(1);
    expect((await staff.post("/hooks/sslcommerz-billing", { tran_id: "DBunknown0000000" })).status).toBe(404);
    // no changes while a payment page is open
    expect((await s.owner.send("PUT", `/t/${s.slug}/billing/cycle`, { cycle: "year" })).body.error.details).toEqual({ reason: "paying" });
    const b = await start();
    gate.pay(b);
    await admin.query("update payment_attempts set created_at = created_at - interval '5 minutes' where tenant_id = $1", [s.tenantId]);
    expect(await app.get(BillingPayService).sweep()).toBe(1);
    expect(await open(s)).toEqual([]);
    expect(await app.get(BillingPayService).settle(b, null)).toBe("paid"); // again: nothing more
    expect((await admin.query("select count(*)::int as n from platform_payments where invoice_id = $1", [i.id])).rows[0].n).toBe(1);
  });

  it("the report, the payer's return, the sweep and the hourly job at the same moment book one payment", async () => {
    const s = await shop();
    await move(s, 27);
    await skipDays(admin, s.tenantId, 10);
    const [i] = await open(s), end = i.periodEnd, tran = gate.tranOf((await s.owner.post(`/t/${s.slug}/billing/invoices/${i.id}/pay`, { with: "online" })).body.url), p = gate.pay(tran), pays = app.get(BillingPayService);
    await Promise.all([pays.settle(tran, p.valId!), pays.back(tran, "success", p.valId!), pays.settle(tran, null), tick(s), staff.post("/hooks/sslcommerz-billing", { tran_id: tran })]);
    expect((await admin.query("select count(*)::int as n from platform_payments where invoice_id = $1", [i.id])).rows[0].n).toBe(1);
    const b = await bill(s);
    expect(b).toMatchObject({ status: "active", credit: 0 });
    expect(Math.abs(new Date(b.endsAt).getTime() - new Date(end).getTime())).toBeLessThan(DAY);
  });

  it("the same change asked for twice at once makes one bill", async () => {
    const s = await shop(), q = (await s.owner.post(`/t/${s.slug}/billing/plan-preview`, { planId: "plan_growth" })).body;
    await Promise.all([1, 2].map(() => s.owner.post(`/t/${s.slug}/billing/plan`, { planId: "plan_growth", total: q.bill.total })));
    expect(await open(s)).toHaveLength(1);
  });

  it("coming back from the payment page leads to the billing page", async () => {
    const s = await shop();
    await move(s, 27);
    const [i] = await open(s), tran = gate.tranOf((await s.owner.post(`/t/${s.slug}/billing/invoices/${i.id}/pay`, { with: "online" })).body.url);
    const back = (r: string) => fetch(`${url}/billing-payments/${tran}/return/${r}`, { method: "POST", redirect: "manual" });
    expect((await back("cancel")).headers.get("location")).toBe(`http://localhost:8443/${s.slug}/admin/billing?payment=cancelled`);
    gate.pay(tran); // paid after all
    expect((await back("success")).headers.get("location")).toBe(`http://localhost:8443/${s.slug}/admin/billing?payment=paid`);
  });

  it("money for a bill that was made again pays the new one", async () => {
    const s = await shop("plan_growth");
    await move(s, 27);
    const [i] = await open(s), tran = gate.tranOf((await s.owner.post(`/t/${s.slug}/billing/invoices/${i.id}/pay`, { with: "online" })).body.url);
    await staff.post(`/platform/tenants/${s.tenantId}/plan`, { versionId: "pv_starter_1", timing: "renewal" });
    gate.pay(tran);
    await staff.post("/hooks/sslcommerz-billing", { tran_id: tran });
    const b = await bill(s);
    expect(b.invoices.filter((x: { status: string }) => x.status === "open")).toEqual([]);
    expect(b.credit).toBe(GROWTH - STARTER);
  });

  it("\"I have paid\": the shop isn't locked meanwhile; yes books it, no tells the owner", async () => {
    const s = await trial();
    await move(s, 12);
    const [i] = await open(s), claim = (ref: string) => s.owner.post(`/t/${s.slug}/billing/invoices/${i.id}/claim`, { method: "nagad", ref });
    expect((await claim("NG11223344")).status).toBe(204);
    expect((await claim("NG99999999")).status).toBe(409);
    await move(s, 2);
    expect(await status(s)).toBe("trialing");
    const state = (await staff.get("/platform/state")).body, c = state.billing.claims.find((x: { tenantId: string; status: string }) => x.tenantId === s.tenantId && x.status === "open");
    expect(c).toMatchObject({ method: "nagad", ref: "NG11223344", amount: STARTER });
    await staff.post(`/platform/payment-claims/${c.id}`, { ok: false, reason: "No such number" });
    expect((await bill(s)).claims[0]).toMatchObject({ status: "rejected", reason: "No such number" });
    await claim("NG55667788");
    const again = (await staff.get("/platform/state")).body.billing.claims.find((x: { tenantId: string; status: string }) => x.tenantId === s.tenantId && x.status === "open");
    expect((await staff.post(`/platform/payment-claims/${again.id}`, { ok: true, amount: STARTER })).status).toBe(204);
    expect(await status(s)).toBe("active");
    expect((await staff.post(`/platform/payment-claims/${again.id}`, { ok: true, amount: STARTER })).status).toBe(409);
  });

  it("a voided renewal is made again; writing off waits until the shop stands still", async () => {
    const s = await shop();
    await move(s, 27);
    const [i] = await open(s), set = (id: string, b: object) => staff.post(`/platform/invoices/${id}/status`, b);
    expect((await set(i.id, { to: "uncollectible", reason: "Won't pay" })).status).toBe(400);
    expect((await set(i.id, { to: "void", reason: "Wrong VAT" })).status).toBe(204);
    const [j] = await open(s);
    expect(j.id).not.toBe(i.id);
    expect(j.dueAt).toBe(i.dueAt);
    await move(s, 5);
    await move(s, 14);
    expect(await status(s)).toBe("restricted");
    expect((await set(j.id, { to: "uncollectible", reason: "Won't pay" })).status).toBe(204);
    await tick(s);
    expect(await open(s)).toEqual([]);
    const r = await s.owner.post(`/t/${s.slug}/billing/resume`); // the owner comes back
    expect((await open(s))[0].id).toBe(r.body.invoiceId);
  });

  it("credit and ledgers agree", async () => {
    const r = await admin.query("select s.tenant_id from subscriptions s left join (select tenant_id, sum(delta) v from billing_credit_ledger group by 1) c on c.tenant_id = s.tenant_id where s.credit <> coalesce(c.v, 0) and s.tenant_id <> all($1::uuid[])", [before.shops]);
    expect(r.rows).toEqual([]);
    const s = await shop();
    expect((await staff.post(`/platform/tenants/${s.tenantId}/credit`, { key: newId(), amount: 5000, reason: "Sorry for the trouble" })).status).toBe(204);
    expect((await staff.post(`/platform/tenants/${s.tenantId}/credit`, { key: newId(), amount: -6000, reason: "Too much" })).status).toBe(400);
    expect((await bill(s)).credit).toBe(5000);
  });

  it("an issued invoice can't be changed, not even by the server", async () => {
    const r = admin.query("update platform_invoices set total = 1, subtotal = 1, vat = 0, discount = 0 where id = (select id from platform_invoices limit 1)");
    await expect(r).rejects.toThrow(/cannot change/);
  });
});

describe("cancelling", () => {
  it("works until the end, then read-only for as long as promised; one tap brings it back", async () => {
    const s = await shop();
    await move(s, 27);
    expect((await s.owner.post(`/t/${s.slug}/billing/cancel`, { reason: "price" })).status).toBe(200);
    expect(await open(s)).toEqual([]);
    expect((await bill(s)).next).toBeNull();
    await tick(s);
    expect(await status(s)).toBe("active");
    await move(s, 5);
    expect(await status(s)).toBe("restricted");
    expect((await admin.query("select title from notices where tenant_id = $1 and key like 'bill:cancelled%'", [s.tenantId])).rows).toHaveLength(1);
    await move(s, 60);
    expect(await status(s)).toBe("restricted");
    const r = await s.owner.post(`/t/${s.slug}/billing/resume`);
    await pay(r.body.invoiceId, STARTER);
    expect(await status(s)).toBe("active");
    expect((await bill(s)).cancelledAt).toBeNull();
  });
});

describe("who may", () => {
  it("only the owner changes and pays; a cashier doesn't even see it; support only looks", async () => {
    const s = await shop(), manager = await memberClient(url, admin, s.tenantId, "role_manager"), cashier = await memberClient(url, admin, s.tenantId, "role_cashier");
    expect((await manager.get(`/t/${s.slug}/billing`)).status).toBe(200);
    expect((await cashier.get(`/t/${s.slug}/billing`)).status).toBe(403);
    for (const [m, p, b] of [["POST", "plan", { planId: "plan_growth", total: 0 }], ["PUT", "cycle", { cycle: "year" }], ["POST", "cancel", { reason: null }], ["POST", "coupon", { code: "SAVE20" }], ["POST", "resume", {}], ["PUT", "sender-name", { name: "MyShop" }]] as const) {
      expect((await manager.send(m, `/t/${s.slug}/billing/${p}`, b)).status, p).toBe(403);
    }
  });
  it("finance handles money; support, reviewer and viewer don't", async () => {
    const s = await shop();
    await move(s, 27);
    const [i] = await open(s), body = () => ({ key: newId(), method: "cash", ref: "CASH 1", amount: i.total });
    for (const role of ["support", "reviewer", "viewer"]) {
      await clearLimits();
      const c = await staffClient(url, admin, role);
      expect((await c.post(`/platform/invoices/${i.id}/payments`, body())).status, role).toBe(403);
      expect((await c.post("/platform/billing/run")).status, role).toBe(403);
      expect((await c.send("PUT", "/platform/settings/payTo", [])).status, role).toBe(403);
    }
    const finance = await staffClient(url, admin, "finance");
    expect((await finance.send("PUT", "/platform/settings/dunning", { reminderDays: [7, 3, 1], retryDays: [1, 3, 5] })).status).toBeLessThan(300);
    expect((await finance.post(`/platform/invoices/${i.id}/payments`, body())).status).toBe(201);
    expect((await finance.post(`/platform/tenants/${s.tenantId}/status`, { to: "suspended", reason: "Not mine" })).status).toBe(403);
    expect((await s.owner.post(`/platform/invoices/${i.id}/payments`, body())).status).toBeGreaterThanOrEqual(401);
  });
  it("a shop can't see or pay another shop's bill", async () => {
    const s = await shop(), t = await shop();
    await move(t, 27);
    const [i] = await open(t);
    expect((await s.owner.post(`/t/${s.slug}/billing/invoices/${i.id}/claim`, { method: "bkash", ref: "X1234567" })).status).toBe(409);
    expect((await s.owner.post(`/t/${s.slug}/billing/invoices/${i.id}/pay`, { with: "online" })).status).toBe(409);
    expect((await s.owner.get(`/t/${t.slug}/billing`)).status).toBe(404);
  });
  it("a sender name is asked for, approved and used", async () => {
    const s = await shop();
    expect((await s.owner.send("PUT", `/t/${s.slug}/billing/sender-name`, { name: "অ" })).status).toBe(400);
    expect((await s.owner.send("PUT", `/t/${s.slug}/billing/sender-name`, { name: "RahimStore" })).status).toBe(204);
    expect((await bill(s)).senderName).toMatchObject({ name: "RahimStore", status: "requested" });
    await staff.post(`/platform/sms-senders/${s.tenantId}`, { ok: true, providerId: "RAHIMSID" });
    expect((await bill(s)).senderName).toMatchObject({ status: "approved", providerId: "RAHIMSID" });
  });
});
