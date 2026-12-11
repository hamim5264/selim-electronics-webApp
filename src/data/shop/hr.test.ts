// Staff management rules: attendance, leave, salary, advances and payroll.
import { describe, expect, it } from "vitest";
import { buildSeed } from "../mock/seed";
import { addNewFeatures } from "../mock/store";
import type { MockDb, Tenant } from "../types";
import {
  adjustLineTx, clockByPinTx, clockTx, computeLine, createPayrollTx, dayKey, decideLeaveTx, defaultHr, finalizePayrollTx, giveAdvanceTx, leaveBalance,
  leaveDays, monthSummary, payPayrollTx, refreshPayrollTx, requestLeaveTx, saveHrSettingsTx, saveProfileTx, setAttendanceTx, workDaysIn,
} from "./hr";
import { migrateShop } from "./migrate";
import { buildShopSeed } from "./seed";
import { memberAllows } from "./team";
import type { ShopDb } from "./types";

// Wednesday 2026-12-09, 10:05 Dhaka
const at = (day: string, hm: string) => new Date(`${day}T${hm}:00+06:00`);
const NOW = at("2026-12-09", "10:05");
const ctx = (now = NOW, by = "Owner") => ({ now, by });
const T = buildSeed().tenants.find(t => t.slug === "selim-electronics") as Tenant;
/** A shop with a clean HR state (no seeded attendance) and salaries for the two demo staff. */
function shop(): ShopDb {
  let db: ShopDb = { ...buildShopSeed(T, NOW), hr: defaultHr() };
  db = saveProfileTx(db, { memberId: "s2", baseSalary: 2600000, allowances: [{ id: "a1", name: "Transport", amount: 100000, per: "month" }], mealEligible: true, payMethod: "cash", joinDate: "2025-01-01" }, ctx());
  db = saveProfileTx(db, { memberId: "s3", baseSalary: 3900000, allowances: [], mealEligible: false, payMethod: "cash", joinDate: "2025-01-01" }, ctx());
  return db;
}
/** Mark every work day of November 2026 present for both staff. */
function fullNovember(db: ShopDb) {
  for (let d = 1; d <= 30; d++) {
    const day = `2026-11-${String(d).padStart(2, "0")}`;
    if (new Date(`${day}T12:00:00Z`).getUTCDay() === 5) continue;
    for (const id of ["s2", "s3"]) db = setAttendanceTx(db, { memberId: id, date: day, status: "present", in: "10:00", out: "20:00" }, ctx());
  }
  return db;
}

describe("attendance", () => {
  it("clocking in after the grace time is late; clocking out early is a half day", () => {
    let db = shop();
    const late = clockTx(db, "s2", ctx(at("2026-12-09", "10:30")));
    expect(late.action).toBe("in");
    expect(late.record.status).toBe("late");
    expect(() => clockTx(late.db, "s2", ctx(at("2026-12-09", "10:30")))).toThrow(/just clocked in/);
    const out = clockTx(late.db, "s2", ctx(at("2026-12-09", "13:00")));
    expect(out.action).toBe("out");
    expect(out.record.status).toBe("half_day");
    expect(() => clockTx(out.db, "s2", ctx(at("2026-12-09", "14:00")))).toThrow(/already clocked out/);
    db = clockTx(db, "s3", ctx(at("2026-12-09", "10:10"))).db;
    expect(db.hr.attendance.find(a => a.memberId === "s3")!.status).toBe("present");
  });

  it("the kiosk finds the person by their own PIN", () => {
    const r = clockByPinTx(shop(), "2580", ctx());
    expect(r.member.name).toBe("Arif Hasan");
    expect(() => clockByPinTx(shop(), "9999", ctx())).toThrow(/doesn't match/);
  });

  it("days off and holidays aren't work days; passed days with nothing are absent", () => {
    const db = shop();
    // December 2026: 31 days, 4 Fridays, Victory Day (16th, a Wednesday)
    expect(workDaysIn(db.hr.settings, "2026-12")).toBe(31 - 4 - 1);
    const s = monthSummary(db, "s2", "2026-12", "2026-12-09");
    expect(s.absent).toBe(7); // 1st–8th minus Friday the 4th
  });

  it("manual corrections need a time or a note, and future days can't be marked", () => {
    const db = shop();
    expect(() => setAttendanceTx(db, { memberId: "s2", date: "2026-12-08", status: "present" }, ctx())).toThrow(/clock-in time or a note/);
    expect(() => setAttendanceTx(db, { memberId: "s2", date: "2026-12-20", status: "absent" }, ctx())).toThrow(/future/);
    const d = setAttendanceTx(db, { memberId: "s2", date: "2026-12-08", status: "present", note: "Forgot to clock in" }, ctx());
    expect(d.audit[0].action).toBe("hr.attendance_edit");
  });
});

describe("leave", () => {
  it("counts only work days, checks the balance and overlaps, and approval fills the sheet", () => {
    let db = shop();
    expect(leaveDays(db.hr.settings, "2026-12-10", "2026-12-12")).toBe(2); // Friday the 11th is off
    expect(() => requestLeaveTx(db, { memberId: "s2", typeId: "lt_casual", from: "2026-12-01", to: "2026-12-31", reason: "Trip" }, ctx())).toThrow(/left this year/);
    db = requestLeaveTx(db, { memberId: "s2", typeId: "lt_casual", from: "2026-12-14", to: "2026-12-15", reason: "Wedding" }, ctx(NOW, "Arif Hasan"));
    expect(() => requestLeaveTx(db, { memberId: "s2", typeId: "lt_sick", from: "2026-12-15", to: "2026-12-15", reason: "x" }, ctx())).toThrow(/overlaps/);
    const id = db.hr.leaves[0].id;
    expect(() => decideLeaveTx(db, id, "rejected", "", ctx())).toThrow(/why/);
    db = decideLeaveTx(db, id, "approved", "", ctx());
    expect(db.hr.attendance.filter(a => a.memberId === "s2" && a.status === "leave")).toHaveLength(2);
    expect(leaveBalance(db, "s2", "2026").find(b => b.type.id === "lt_casual")!.left).toBe(8);
    db = decideLeaveTx(db, id, "cancelled", "", ctx());
    expect(db.hr.attendance.filter(a => a.status === "leave")).toHaveLength(0);
  });

  it("unpaid leave is cut from pay; paid leave isn't", () => {
    let db = fullNovember(shop());
    db = requestLeaveTx(db, { memberId: "s2", typeId: "lt_unpaid", from: "2026-11-02", to: "2026-11-03", reason: "Village" }, ctx());
    db = decideLeaveTx(db, db.hr.leaves[0].id, "approved", "", ctx());
    const s = monthSummary(db, "s2", "2026-11", "2026-12-09");
    expect(s.unpaidLeave).toBe(2);
    const line = computeLine(db, db.members.find(m => m.id === "s2")!, "2026-11", "2026-12-09");
    expect(line.deductions.find(d => /Absent/.test(d.label))?.amount).toBe(Math.round((2600000 / 26) * 2));
  });
});

describe("payroll", () => {
  it("a full month pays salary, allowances and meals; absence and every third late day are cut", () => {
    let db = fullNovember(shop());
    const arif = () => db.members.find(m => m.id === "s2")!;
    // November 2026 has 30 days and 4 Fridays → 26 work days
    let line = computeLine(db, arif(), "2026-11", "2026-12-09");
    expect(line.workDays).toBe(26);
    expect(line.gross).toBe(2600000 + 100000 + 8000 * 26);
    expect(line.net).toBe(line.gross);
    // one absence and three late days
    db = setAttendanceTx(db, { memberId: "s2", date: "2026-11-02", status: "absent" }, ctx());
    for (const d of ["03", "04", "05"]) db = setAttendanceTx(db, { memberId: "s2", date: `2026-11-${d}`, status: "late", in: "10:40", out: "20:00" }, ctx());
    line = computeLine(db, arif(), "2026-11", "2026-12-09");
    expect(line.absent).toBe(1);
    expect(line.late).toBe(3);
    expect(line.deductions.map(d => d.amount)).toEqual([100000, 100000]); // one day each: 26,000 ÷ 26
    expect(line.gross).toBe(2600000 + 100000 + 8000 * 25);
  });

  it("overtime is paid in half hours at the overtime rate", () => {
    let db = fullNovember(shop());
    db = setAttendanceTx(db, { memberId: "s3", date: "2026-11-02", status: "present", in: "10:00", out: "22:15" }, ctx());
    const line = computeLine(db, db.members.find(m => m.id === "s3")!, "2026-11", "2026-12-09");
    expect(line.overtimeHours).toBe(2);
    const hourly = 3900000 / 26 / 10;
    expect(line.earnings.find(e => /Overtime/.test(e.label))?.amount).toBe(Math.round(hourly * 1.5 * 2));
  });

  it("draft → adjust → finalise → pay: expenses are posted and advances recovered", () => {
    let db = fullNovember(shop());
    db = giveAdvanceTx(db, { memberId: "s2", amount: 500000, perMonth: 200000, branchId: db.branchIds[0], method: "cash" }, ctx());
    const advExpenses = db.expenses.length;
    expect(() => createPayrollTx(db, "2027-01", ctx())).toThrow(/future/);
    const { db: d1, run } = createPayrollTx(db, "2026-11", ctx());
    expect(() => createPayrollTx(d1, "2026-11", ctx())).toThrow(/already/);
    expect(run.lines.map(l => l.memberId).sort()).toEqual(["s2", "s3"]);
    expect(() => adjustLineTx(d1, run.id, "s2", 300000, "", ctx())).toThrow(/what the bonus/);
    let d = adjustLineTx(d1, run.id, "s2", 300000, "Eid bonus", ctx());
    d = refreshPayrollTx(d, run.id, ctx());
    const arif = d.hr.payroll[0].lines.find(l => l.memberId === "s2")!;
    expect(arif.earnings.find(e => e.label === "Eid bonus")?.amount).toBe(300000);
    expect(arif.deductions.find(e => e.label === "Advance repayment")?.amount).toBe(200000);
    expect(() => payPayrollTx(d, run.id, { branchId: d.branchIds[0], method: "cash" }, ctx())).toThrow(/Finalise/);
    d = finalizePayrollTx(d, run.id, ctx());
    expect(() => adjustLineTx(d, run.id, "s2", 1, "x", ctx())).toThrow(/finalised/);
    d = payPayrollTx(d, run.id, { branchId: d.branchIds[0], method: "cash" }, ctx());
    const paid = d.hr.payroll[0];
    expect(paid.status).toBe("paid");
    expect(d.expenses.length).toBe(advExpenses + 2);
    expect(d.expenses.filter(e => /^Salary/.test(e.note ?? "")).reduce((s, e) => s + e.amount, 0)).toBe(500000 + paid.lines.reduce((s, l) => s + l.net, 0));
    expect(d.hr.advances[0].recovered).toBe(200000);
    expect(() => payPayrollTx(d, run.id, { branchId: d.branchIds[0], method: "cash" }, ctx())).toThrow(/already paid/);
  });

  it("advance repayment never takes pay below zero", () => {
    let db = shop();
    db = saveProfileTx(db, { memberId: "s2", baseSalary: 100000, allowances: [], mealEligible: false, payMethod: "cash" }, ctx());
    db = giveAdvanceTx(db, { memberId: "s2", amount: 90000, perMonth: 90000, branchId: db.branchIds[0], method: "cash" }, ctx());
    // December so far: mostly absent, so pay is small
    const line = computeLine(db, db.members.find(m => m.id === "s2")!, "2026-12", "2026-12-09");
    expect(line.net).toBe(0);
    expect(line.advanceRecovery.reduce((s, r) => s + r.amount, 0)).toBeLessThan(90000);
  });

  it("work rules are checked", () => {
    const db = shop();
    expect(() => saveHrSettingsTx(db, { ...db.hr.settings, shiftEnd: "09:00" }, ctx())).toThrow(/end after/);
    expect(() => saveHrSettingsTx(db, { ...db.hr.settings, weeklyOff: [0, 1, 2, 3] }, ctx())).toThrow(/three/);
    expect(() => saveProfileTx(db, { memberId: "s1", baseSalary: 1, allowances: [], mealEligible: false, payMethod: "cash" }, ctx())).toThrow(/owner/);
  });
});

describe("plans, roles and upgrades", () => {
  it("cashiers can see their own work but not run payroll; the accountant runs payroll; the manager approves leave", () => {
    const db = shop();
    const m = (id: string) => db.members.find(x => x.id === id)!;
    expect(memberAllows(db, m("s2"), "hr.payroll.manage")).toBe(false);
    expect(memberAllows(db, m("s3"), "hr.leave.approve")).toBe(true);
    expect(memberAllows(db, m("s3"), "hr.payroll.manage")).toBe(false);
    expect(db.roles.find(r => r.id === "role_accountant")!.permissions).toContain("hr.payroll.manage");
  });

  it("a schema 5 shop gets HR, refreshed system roles and the leave notification rule", () => {
    const db = buildShopSeed(T, NOW) as unknown as Record<string, unknown>;
    const { hr: _hr, ...rest } = db;
    const settings = db.settings as ShopDb["settings"];
    const { leave_request: _l, ...rules } = settings.notify.rules;
    const old = { ...rest, schema: 5, roles: (db.roles as ShopDb["roles"]).map(r => ({ ...r, permissions: r.permissions.filter(p => !p.startsWith("hr")) })), settings: { ...settings, notify: { ...settings.notify, rules } } };
    const up = migrateShop(old)!;
    expect(up.schema).toBe(6);
    expect(up.hr.profiles.length).toBeGreaterThan(0);
    expect(up.roles.find(r => r.id === "role_manager")!.permissions).toContain("hr.leave.approve");
    expect(up.settings.notify.rules.leave_request.to).toContain("owner");
  });

  it("saved platform data gets the new HR features on the seed plans once, and keeps Super Admin's removals", () => {
    const seed = buildSeed();
    const old: MockDb = { ...seed, featureKeysSeen: undefined, addons: seed.addons.filter(a => a.id !== "ad_hr"), planVersions: seed.planVersions.map(v => ({ ...v, features: v.features.filter(f => !f.startsWith("hr.") && f !== "promo.loyalty") })) };
    const up = addNewFeatures(old);
    const growth = up.planVersions.find(v => v.id === "pv_growth_1")!;
    expect(growth.features).toEqual(expect.arrayContaining(["hr.attendance", "hr.leave", "hr.payroll"]));
    expect(up.planVersions.find(v => v.id === "pv_lite_1")!.features).not.toContain("hr.attendance");
    expect(up.planVersions.find(v => v.id === "pv_business_1")!.features).not.toContain("promo.loyalty"); // an older removal stays
    expect(up.addons.some(a => a.id === "ad_hr")).toBe(true);
    // once seen, Super Admin can remove HR from a plan and it stays removed
    const removed = { ...up, planVersions: up.planVersions.map(v => ({ ...v, features: v.features.filter(f => f !== "hr.payroll") })) };
    expect(addNewFeatures(removed).planVersions.some(v => v.features.includes("hr.payroll"))).toBe(false);
  });

  it("the demo seed has attendance, leave and an advance", () => {
    const db = buildShopSeed(T, NOW);
    expect(db.hr.attendance.length).toBeGreaterThan(20);
    expect(db.hr.leaves.some(l => l.status === "pending")).toBe(true);
    expect(dayKey(NOW)).toBe("2026-12-09");
  });
});
