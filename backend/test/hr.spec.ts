// Attendance, leave, salaries and payroll (H7). November 2026 is used for payroll: 30 days, 4 Fridays, no holiday.
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DEFAULT_HR_SETTINGS, addDays, dayKey } from "@devengine/core/hr";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { newId } from "../src/common/ids.js";
import { clearLimits, connect, startApp } from "./setup/helpers.js";
import { memberClient, staffClient, type Client } from "./setup/shop.js";
import { tillShop, type Till } from "./setup/till.js";

type Member = Awaited<ReturnType<typeof memberClient>>;
let app: NestExpressApplication, url: string, admin: pg.Client, root: Client;
let s: Till, arif: Member, nila: Member, manager: Member, books: Member;
const codeOf = (r: { body: any }) => r.body?.error?.code, reasonOf = (r: { body: any }) => r.body?.error?.details?.reason;
const NOV = "2026-11", TODAY = dayKey(new Date());
const as = (c: Client, method: string, p: string, body?: unknown, key = newId()) => c.send(method, s.path(p), body, { "idempotency-key": key });
const hr = (c: Client = s.owner, month = NOV) => s.ok(as(c, "GET", `/hr?month=${month}`)) as Promise<any>;
const rules = async (more: object) => {
  const { version } = (await s.ok(s.get("/settings"))).hr;
  return s.put("/settings/hr", { hr: { ...DEFAULT_HR_SETTINGS, holidays: [], ...more } }, { "if-match": String(version) });
};
const pay = (m: Member, baseSalary: number, more: object = {}) => as(s.owner, "PUT", `/hr/pay/${m.memberId}`, { baseSalary, allowances: [], mealEligible: false, payMethod: "cash", joinDate: "2025-01-01", ...more });
const mark = (m: Member, date: string, status: string, more: object = {}, c: Client = s.owner) => as(c, "PUT", "/hr/attendance", { memberId: m.memberId, date, status, ...more });
const advance = (m: Member, amount: number, perMonth: number, more: object = {}, c: Client = s.owner) => as(c, "POST", "/hr/advances", { memberId: m.memberId, amount, perMonth, branchId: s.branch1, method: "cash", ...more });
const run = (id: string, action: string, body: unknown = {}, c: Client = s.owner) => as(c, "POST", `/hr/payroll/${id}/${action}`, body);
const november = async (...people: Member[]) => {
  for (let d = 1; d <= 30; d++) {
    const day = `${NOV}-${String(d).padStart(2, "0")}`;
    if (new Date(`${day}T12:00:00Z`).getUTCDay() !== 5) for (const m of people) await s.ok(mark(m, day, "present", { in: "10:00", out: "20:00" }));
  }
};
const lineOf = (r: any, m: Member) => r.lines.find((l: any) => l.memberId === m.memberId);
const expensesOf = async () => (await admin.query("select amount::int as amount, note, voided_at, session_id from expenses where tenant_id = $1 order by id", [s.tenantId])).rows;

beforeAll(async () => {
  ({ app, url } = await startApp());
  admin = await connect("admin");
  root = await staffClient(url, admin, "owner");
});
beforeEach(async () => {
  await clearLimits(); // a new shop and four new people each time, all from one address
  s = await tillShop(url, root, admin);
  arif = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch1]);
  nila = await memberClient(url, admin, s.tenantId, "role_cashier", [s.branch2]);
  manager = await memberClient(url, admin, s.tenantId, "role_manager");
  books = await memberClient(url, admin, s.tenantId, "role_accountant");
});
afterAll(async () => {
  await admin.end();
  await app.close();
});

describe("attendance", () => {
  it("clocks in and out once a day; only one record when two taps arrive together", async () => {
    const r = await Promise.all([1, 2, 3].map(() => as(arif, "POST", "/me/clock")));
    expect(r.filter((x) => x.status === 200)).toHaveLength(1);
    expect(r.find((x) => x.status === 200)!.body).toMatchObject({ action: "in", record: { memberId: arif.memberId, date: TODAY, out: null } });
    await admin.query("update attendance_days set in_at = in_at - interval '9 hours' where tenant_id = $1", [s.tenantId]);
    expect((await as(arif, "POST", "/me/clock")).body.action).toBe("out");
    expect(reasonOf(await as(arif, "POST", "/me/clock"))).toBe("state");
    expect((await hr(arif, TODAY.slice(0, 7))).attendance).toHaveLength(1);
    expect((await as(s.owner, "POST", "/me/clock")).status).toBe(400);
  });

  it("the shared screen takes the person's own PIN; five wrong ones lock it", async () => {
    await s.ok(as(arif, "PUT", "/me/pin", { pin: "4821" }));
    const clock = (pin: string, c: Client = manager) => as(c, "POST", "/hr/clock", { memberId: arif.memberId, pin });
    expect((await clock("4821", arif)).status).toBe(403);
    expect((await clock("0000")).status).toBe(400);
    expect((await clock("4821")).body).toMatchObject({ action: "in", name: "Test cashier", record: { memberId: arif.memberId } });
    const { rows } = await admin.query("select actor_id from audit_log where tenant_id = $1 and action = 'hr.clock_in'", [s.tenantId]);
    expect(rows).toEqual([{ actor_id: arif.userId }]);
    for (let i = 0; i < 5; i++) await clock("0000");
    expect((await clock("4821")).status).toBe(429);
  });

  it("a manager corrects others' days, with the old value kept; never their own, and not the future", async () => {
    await s.ok(mark(arif, "2026-11-02", "late", { in: "10:40" }, manager));
    await s.ok(mark(arif, "2026-11-02", "absent", {}, manager));
    await s.ok(mark(arif, "2026-11-02", "clear", {}, manager));
    const { rows } = await admin.query("select before->>'status' as b, after->>'status' as a from attendance_corrections where tenant_id = $1 order by id", [s.tenantId]);
    expect(rows).toEqual([{ b: null, a: "late" }, { b: "late", a: "absent" }, { b: "absent", a: null }]);
    expect((await hr()).attendance).toEqual([]);
    expect(reasonOf(await mark(manager, "2026-11-02", "present", { in: "10:00" }, manager))).toBe("self");
    expect((await mark(arif, addDays(TODAY, 1), "absent")).status).toBe(400);
    expect((await mark(arif, "2026-11-02", "present")).status).toBe(400);
    expect((await mark(nila, "2026-11-02", "absent", {}, arif)).status).toBe(403);
  });

  it("a manager of one branch sees and changes only the people there", async () => {
    const lead = await memberClient(url, admin, s.tenantId, "role_manager", [s.branch2]);
    expect((await hr(lead)).people.map((p: any) => p.id).sort()).toEqual([nila, lead, manager, books].map((m) => m.memberId).sort());
    expect(reasonOf(await mark(arif, "2026-11-03", "absent", {}, lead))).toBe("branch_scope");
    await s.ok(mark(nila, "2026-11-03", "absent", {}, lead));
  });
});

describe("leave", () => {
  const ask = (c: Client, from: string, to = from, more: object = {}) => as(c, "POST", "/hr/leave", { typeId: "lt_casual", from, to, reason: "Family", ...more });
  const decide = (c: Client, id: string, decision: string, note = "") => as(c, "POST", `/hr/leave/${id}/decide`, { decision, note });

  it("asked by the person, decided by somebody else; days off don't count", async () => {
    await s.ok(rules({}));
    // Thursday 2027-01-07 to Saturday the 9th: Friday is off
    const l = await s.ok(ask(arif, "2027-01-07", "2027-01-09"));
    expect(l).toMatchObject({ status: "pending", days: 2, memberId: arif.memberId });
    expect(codeOf(await ask(arif, "2027-01-09"))).toBe("already_exists");
    expect((await decide(arif, l.id, "approved")).status).toBe(403);
    expect((await decide(nila, l.id, "approved")).status).toBe(404);
    expect((await decide(manager, l.id, "rejected")).status).toBe(400);
    expect(await s.ok(decide(manager, l.id, "approved"))).toMatchObject({ status: "approved" });
    expect((await decide(manager, l.id, "approved")).status).toBe(400);
    const own = await s.ok(ask(manager, "2027-01-12"));
    expect(reasonOf(await decide(manager, own.id, "approved"))).toBe("self");
    expect(await s.ok(decide(manager, own.id, "cancelled"))).toMatchObject({ status: "cancelled" });
    expect((await hr(nila)).leaves).toEqual([]);
  });

  it("the yearly balance holds, also when requests race", async () => {
    await s.ok(rules({ weeklyOff: [] }));
    const r = await Promise.all([1, 2, 3].map((n) => ask(arif, `2027-02-0${n === 1 ? 1 : n === 2 ? 5 : 9}`, `2027-02-${["04", "08", "12"][n - 1]}`)));
    expect(r.filter((x) => x.status === 201)).toHaveLength(2); // 10 days a year, 4 each
    expect(r.find((x) => x.status !== 201)!.body.error.message).toMatch(/Only 2 days/);
  });

  it("entered for somebody: approved at once, it replaces what was marked, and that day can't be clocked", async () => {
    await s.ok(rules({ weeklyOff: [] }));
    await s.ok(mark(arif, TODAY, "absent"));
    const l = await s.ok(ask(manager, TODAY, TODAY, { memberId: arif.memberId, typeId: "lt_unpaid" }));
    expect(l.status).toBe("approved");
    expect((await hr(arif, TODAY.slice(0, 7))).attendance).toEqual([]);
    expect((await as(arif, "POST", "/me/clock")).body.error.message).toMatch(/approved leave/);
    expect((await mark(arif, TODAY, "present", { in: "10:00" })).status).toBe(400);
    expect((await ask(arif, TODAY, TODAY, { memberId: nila.memberId })).status).toBe(403);
  });
});

describe("payroll", () => {
  it("is the same to the paisa as the web app's rules (fixtures of hr.test.ts)", async () => {
    await s.ok(pay(arif, 2_600_000, { allowances: [{ id: "a1", name: "Transport", amount: 100_000, per: "month" }], mealEligible: true }));
    await s.ok(pay(nila, 3_900_000));
    await november(arif, nila);
    await s.ok(mark(arif, "2026-11-02", "absent"));
    for (const d of ["03", "04", "05"]) await s.ok(mark(arif, `${NOV}-${d}`, "late", { in: "10:40", out: "20:00" }));
    await s.ok(mark(nila, "2026-11-02", "present", { in: "10:00", out: "22:15" }));
    const r = await s.ok(as(s.owner, "POST", "/hr/payroll", { month: NOV }));
    expect(r).toMatchObject({ month: NOV, status: "draft", number: expect.stringMatching(/^SAL/) });
    const a = lineOf(r, arif), n = lineOf(r, nila);
    expect(a).toMatchObject({ workDays: 26, absent: 1, late: 3, gross: 2_600_000 + 100_000 + 8_000 * 25 });
    expect(a.deductions.map((d: any) => d.amount)).toEqual([100_000, 100_000]);
    expect(a.net).toBe(a.gross - 200_000);
    expect(n.overtimeHours).toBe(2);
    expect(n.net).toBe(3_900_000 + Math.round((3_900_000 / 26 / 10) * 1.5 * 2));
  }, 60_000);

  it("draft → bonus → final → paid: one expense a person without names, the advance goes down, the drawer too; all once", async () => {
    await s.ok(pay(arif, 2_600_000));
    await s.ok(pay(nila, 3_900_000));
    await november(arif, nila);
    await s.ok(advance(arif, 500_000, 200_000));
    const made = await Promise.all([1, 2, 3].map(() => as(s.owner, "POST", "/hr/payroll", { month: NOV })));
    expect(made.filter((x) => x.status === 201)).toHaveLength(1);
    const { id } = made.find((x) => x.status === 201)!.body;
    expect((await run(id, "adjust", { memberId: arif.memberId, adjustment: 300_000 })).status).toBe(400);
    const r = await s.ok(run(id, "adjust", { memberId: arif.memberId, adjustment: 300_000, note: "Eid bonus" }));
    expect(lineOf(r, arif).net).toBe(2_600_000 + 300_000 - 200_000);
    expect(reasonOf(await run(id, "pay", { branchId: s.branch1, method: "cash" }))).toBe("not_final");
    await s.ok(run(id, "finalise"));
    expect(reasonOf(await run(id, "adjust", { memberId: arif.memberId, adjustment: 1, note: "x" }))).toBe("not_draft");
    expect((await as(s.owner, "DELETE", `/hr/payroll/${id}`)).status).toBe(400);
    // 66,000 taka don't come out of a drawer with 3,500
    expect((await run(id, "pay", { branchId: s.branch1, method: "cash", sessionId: s.session1 })).status).toBe(400);
    expect(await expensesOf()).toHaveLength(1);
    const paid = await Promise.all([1, 2, 3].map(() => run(id, "pay", { branchId: s.branch1, method: "bank" })));
    expect(paid.filter((x) => x.status === 200)).toHaveLength(1);
    expect(reasonOf(paid.find((x) => x.status !== 200)!)).toBe("already_paid");
    const costs = await expensesOf();
    expect(costs.map((e) => e.amount).sort()).toEqual([2_700_000, 3_900_000, 500_000].sort());
    expect(JSON.stringify(costs)).not.toMatch(/Test cashier/);
    expect((await hr()).advances[0]).toMatchObject({ recovered: 200_000 });
    // what it wrote can't be voided behind its back
    const { rows } = await admin.query("select e.id from expenses e join payroll_lines l on l.expense_id = e.id where e.tenant_id = $1", [s.tenantId]);
    expect((await as(s.owner, "POST", `/expenses/${rows[0].id}/void`, { reason: "Oops" })).status).toBe(400);
  }, 60_000);

  it("a final month is closed; a draft that is out of date isn't finalised", async () => {
    await s.ok(pay(arif, 2_600_000));
    await s.ok(mark(arif, "2026-11-02", "present", { in: "10:00", out: "20:00" }));
    const { id, lines } = await s.ok(as(s.owner, "POST", "/hr/payroll", { month: NOV }));
    await s.ok(mark(arif, "2026-11-03", "present", { in: "10:00", out: "20:00" }));
    expect(reasonOf(await run(id, "finalise"))).toBe("stale");
    const again = await s.ok(run(id, "recalculate"));
    expect(again.lines[0].net).toBeGreaterThan(lines[0].net);
    await s.ok(run(id, "finalise"));
    expect(reasonOf(await mark(arif, "2026-11-03", "absent"))).toBe("month_closed");
    expect(reasonOf(await as(s.owner, "POST", "/hr/leave", { memberId: arif.memberId, typeId: "lt_unpaid", from: "2026-11-09", to: "2026-11-09", reason: "x" }))).toBe("month_closed");
    expect((await hr()).locked).toBe(true);
    expect(codeOf(await as(s.owner, "POST", "/hr/payroll", { month: NOV }))).toBe("already_exists");
    expect((await as(s.owner, "POST", "/hr/payroll", { month: "2099-01" })).status).toBe(400);
  });

  it("who sees what: a cashier their own payslips once final, a manager no salaries, the accountant everything but their own pay", async () => {
    for (const m of [arif, nila, books]) await s.ok(pay(m, 2_600_000));
    await s.ok(mark(arif, "2026-11-02", "present", { in: "10:00", out: "20:00" }));
    const { id } = await s.ok(as(books, "POST", "/hr/payroll", { month: NOV }));
    expect((await hr(arif)).payroll).toEqual([]);
    expect(reasonOf(await run(id, "adjust", { memberId: books.memberId, adjustment: 100, note: "me" }, books))).toBe("self");
    expect(reasonOf(await advance(books, 1_000, 1_000, {}, books))).toBe("self");
    expect(reasonOf(await as(books, "PUT", `/hr/pay/${books.memberId}`, { baseSalary: 9_900_000, allowances: [], mealEligible: false, payMethod: "cash" }))).toBe("self");
    await s.ok(run(id, "finalise", {}, books));
    const mine = await hr(arif);
    expect(mine.payroll[0].lines.map((l: any) => l.memberId)).toEqual([arif.memberId]);
    expect(mine.profiles.map((p: any) => p.memberId)).toEqual([arif.memberId]);
    expect(mine.people.map((p: any) => p.id)).toEqual([arif.memberId]);
    const boss = await hr(manager);
    expect(boss.payroll).toEqual([]);
    expect(boss.profiles).toEqual([]);
    expect(boss.people.length).toBe(4);
    for (const c of [arif, manager]) for (const [m, p, b] of [["POST", "/hr/payroll", { month: "2026-10" }], ["POST", `/hr/payroll/${id}/pay`, { branchId: s.branch1, method: "bank" }], ["PUT", `/hr/pay/${nila.memberId}`, { baseSalary: 1, allowances: [], mealEligible: false, payMethod: "cash" }]] as const) expect((await as(c, m, p, b)).status).toBe(403);
    expect((await hr(books)).payroll[0].lines).toHaveLength(3);
  });
});

describe("advances", () => {
  it("comes out of the drawer once; cancelled it goes back, unless the drawer is closed", async () => {
    await s.ok(pay(arif, 2_600_000));
    const before = (await s.summary()).expected, key = newId();
    const body = { memberId: arif.memberId, amount: 50_000, perMonth: 50_000, branchId: s.branch1, method: "cash", sessionId: s.session1 };
    const [a, b] = await Promise.all([as(s.owner, "POST", "/hr/advances", body, key), as(s.owner, "POST", "/hr/advances", body, key)]);
    expect([a, b].filter((x) => x.status === 201).length).toBeGreaterThan(0);
    expect((await s.summary()).expected).toBe(before - 50_000);
    const [x] = (await hr()).advances;
    const { rows } = await admin.query("select expense_id from salary_advances where id = $1", [x.id]);
    expect((await as(s.owner, "POST", `/expenses/${rows[0].expense_id}/void`, { reason: "Oops" })).status).toBe(400);
    expect(await s.ok(as(s.owner, "POST", `/hr/advances/${x.id}/cancel`))).toEqual({ expenseVoided: true });
    expect((await s.summary()).expected).toBe(before);
    expect(codeOf(await as(s.owner, "POST", `/hr/advances/${x.id}/cancel`))).toBe("version_conflict");
    const late = await s.ok(advance(arif, 50_000, 50_000, { sessionId: s.session1 }));
    await s.ok(s.post(`/register-sessions/${s.session1}/close`, { counted: before - 50_000 }));
    expect(await s.ok(as(s.owner, "POST", `/hr/advances/${late.id}/cancel`))).toEqual({ expenseVoided: false });
  });

  it("the last instalment isn't taken by two months, and what a final payroll took can't be cancelled", async () => {
    await s.ok(pay(arif, 2_600_000));
    for (const d of ["2026-10-05", "2026-11-02"]) await s.ok(mark(arif, d, "present", { in: "10:00", out: "20:00" }));
    const a = await s.ok(advance(arif, 60_000, 50_000));
    const oct = await s.ok(as(s.owner, "POST", "/hr/payroll", { month: "2026-10" }));
    await s.ok(run(oct.id, "finalise"));
    const nov = await s.ok(as(s.owner, "POST", "/hr/payroll", { month: NOV }));
    expect(nov.lines[0].advanceRecovery).toEqual([{ advanceId: a.id, amount: 10_000 }]);
    expect(reasonOf(await as(s.owner, "POST", `/hr/advances/${a.id}/cancel`))).toBe("recovered");
    await s.ok(run(nov.id, "finalise"));
    await Promise.all([oct.id, nov.id].map((id) => s.ok(run(id, "pay", { branchId: s.branch1, method: "bank" }))));
    expect((await hr()).advances[0]).toMatchObject({ amount: 60_000, recovered: 60_000 });
  });
});

it("rules are checked, and HR needs its plan", async () => {
  expect((await rules({ shiftEnd: "09:00" })).status).toBe(400);
  expect((await rules({ weeklyOff: [0, 1, 2, 3] })).status).toBe(400);
  const { approvedShop } = await import("./setup/shop.js"), small = await approvedShop(url, root, "plan_starter");
  expect((await small.owner.get(`/t/${small.slug}/hr`)).status).toBe(200); // reading works after a downgrade
  expect((await small.owner.send("POST", `/t/${small.slug}/hr/payroll`, { month: NOV }, { "idempotency-key": newId() })).body.error.code).toBe("feature_locked");
});
