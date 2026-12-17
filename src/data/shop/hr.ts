// Staff management: attendance, leave, salary profiles, advances and monthly payroll.
// Every write is a pure transaction like the rest of src/data/shop; paying salaries posts expenses
// (category "Salaries") so the profit and cash-flow reports include them.
import { audit, fail, nextNo, sum, uid, type Ctx } from "./base";
import { addExpenseTx } from "./money";
import type { Attendance, HrSettings, HrState, LeaveRequest, Member, PayProfile, PayrollRun, SalaryAdvance, ShopDb } from "./types";
import {
  addDays, checkAdvance, checkDecision, checkHrSettings, checkLeave, checkPayProfile, checkPayrollMonth, clockStep, computeLine, dayKey, daysBetween, editDay, emptyHr, isWorkDay, leaveDays, sortHolidays,
  type DayEdit, type LeaveAsk, type Problem,
} from "@devengine/core/hr";

// The rules themselves live in @devengine/core (shared with the backend).
export {
  advanceLeft, computeLine, dayKey, daysOfMonth, dayState, isWorkDay, leaveBalance, leaveDays, monthSummary, shiftMinutes, workDaysIn, type DayState, type MonthSummary,
} from "@devengine/core/hr";

const MIN = 60000;
const must = (p: Problem) => { if (p) fail(p.code, p.msg); };

export const defaultHr = emptyHr;

const withHr = (db: ShopDb, hr: Partial<HrState>): ShopDb => ({ ...db, hr: { ...db.hr, ...hr } });
const member = (db: ShopDb, id: string) => db.members.find(m => m.id === id) ?? fail("not_found", "Staff member not found");
export const profileOf = (db: Pick<ShopDb, "hr">, memberId: string) => db.hr.profiles.find(p => p.memberId === memberId);
/** People on the attendance sheet and payroll: active, non-owner members. With `month` (connected mode) also those who left since but have days in it. */
export function hrMembers(db: Pick<ShopDb, "members" | "hrServer">, month?: string): Pick<Member, "id" | "name" | "avatar">[] {
  if (!db.hrServer) return db.members.filter(m => m.status === "active" && !m.owner);
  const then = month ? db.hrServer.months[month]?.ids : undefined;
  return db.hrServer.people.filter(p => (then ? then.includes(p.id) : !p.left));
}
export const hrName = (db: Pick<ShopDb, "members" | "hrServer">, id: string) => db.members.find(m => m.id === id)?.name ?? db.hrServer?.people.find(p => p.id === id)?.name ?? "";

// ── settings and profiles ────────────────────────────────────────────────────────
export function saveHrSettingsTx(db: ShopDb, s: HrSettings, ctx: Ctx): ShopDb {
  must(checkHrSettings(s));
  const d = withHr(db, { settings: sortHolidays(s) });
  audit(d, ctx, "hr.settings", "work rules");
  return d;
}

export function saveProfileTx(db: ShopDb, p: PayProfile, ctx: Ctx): ShopDb {
  const m = member(db, p.memberId);
  must(checkPayProfile(p, !!m.owner));
  const prev = profileOf(db, p.memberId);
  const d = withHr(db, { profiles: prev ? db.hr.profiles.map(x => (x.memberId === p.memberId ? p : x)) : [...db.hr.profiles, p] });
  audit(d, ctx, "hr.salary", m.name, { detail: prev && prev.baseSalary !== p.baseSalary ? `salary ৳${prev.baseSalary / 100} → ৳${p.baseSalary / 100}` : undefined });
  return d;
}

// ── attendance ───────────────────────────────────────────────────────────────────
/** Clock in, or clock out if already in today. Returns what happened. */
export function clockTx(db: ShopDb, memberId: string, ctx: Ctx): { db: ShopDb; action: "in" | "out"; record: Attendance } {
  const m = member(db, memberId);
  if (m.status !== "active") fail("state", "Only active staff can clock in");
  const today = dayKey(ctx.now);
  const rec = db.hr.attendance.find(a => a.memberId === memberId && a.date === today);
  const r = clockStep(db.hr.settings, rec, ctx.now);
  if (r.problem) return fail(r.problem.code, r.problem.msg);
  const record: Attendance = { id: rec?.id ?? uid("att"), memberId, date: today, ...r.next, by: rec?.by ?? m.name };
  const d = withHr(db, { attendance: [record, ...db.hr.attendance.filter(a => a.id !== rec?.id)] });
  audit(d, { ...ctx, by: m.name }, r.action === "in" ? "hr.clock_in" : "hr.clock_out", m.name, { detail: r.action === "in" && record.status === "late" ? "late" : undefined });
  return { db: d, action: r.action, record };
}

/** Kiosk: the person types their own PIN. */
export function clockByPinTx(db: ShopDb, pin: string, ctx: Ctx) {
  const m = db.members.find(x => x.status === "active" && x.pin && x.pin === pin) ?? fail("not_found", "That PIN doesn't match anyone");
  return { ...clockTx(db, m.id, ctx), member: m };
}

/** A manager sets or corrects a day (forgotten clock-in, absent, half day). Leave days come from leave requests. */
export function setAttendanceTx(db: ShopDb, input: { memberId: string } & DayEdit, ctx: Ctx): ShopDb {
  const m = member(db, input.memberId);
  const rec = db.hr.attendance.find(a => a.memberId === m.id && a.date === input.date);
  const r = editDay(rec, input, ctx.now);
  if (r.problem) return fail(r.problem.code, r.problem.msg);
  let rows = db.hr.attendance.filter(a => a.id !== rec?.id);
  if (r.next) rows = [{ id: rec?.id ?? uid("att"), memberId: m.id, date: input.date, ...r.next, by: rec?.by ?? ctx.by, editedBy: ctx.by }, ...rows];
  const d = withHr(db, { attendance: rows });
  audit(d, ctx, "hr.attendance_edit", m.name, { detail: `${input.date} → ${input.status}${input.note ? ` · ${input.note}` : ""}` });
  return d;
}

// ── leave ────────────────────────────────────────────────────────────────────────
export function requestLeaveTx(db: ShopDb, input: LeaveAsk, ctx: Ctx): ShopDb {
  const m = member(db, input.memberId);
  const r = checkLeave(db, input);
  if (r.problem) return fail(r.problem.code, r.problem.msg);
  const { days, type: t } = r;
  const l: LeaveRequest = { id: uid("lv"), memberId: m.id, typeId: t.id, from: input.from, to: input.to, days, reason: input.reason.trim(), status: "pending", at: ctx.now.toISOString(), by: ctx.by };
  const d = withHr(db, { leaves: [l, ...db.hr.leaves] });
  audit(d, ctx, "hr.leave_request", m.name, { detail: `${t.name} · ${input.from} to ${input.to} · ${days} days` });
  return d;
}

export function decideLeaveTx(db: ShopDb, id: string, decision: "approved" | "rejected" | "cancelled", note: string, ctx: Ctx): ShopDb {
  const l = db.hr.leaves.find(x => x.id === id) ?? fail("not_found", "Leave request not found");
  must(checkDecision(l.status, decision, note));
  const m = member(db, l.memberId);
  const next: LeaveRequest = { ...l, status: decision, decidedBy: ctx.by, decidedAt: ctx.now.toISOString(), decisionNote: note.trim() || undefined };
  let attendance = db.hr.attendance;
  // approved leave replaces anything marked on those days; cancelling clears them again
  const inRange = (a: Attendance) => a.memberId === l.memberId && a.date >= l.from && a.date <= l.to;
  if (decision === "approved") {
    attendance = attendance.filter(a => !inRange(a));
    for (const day of daysBetween(l.from, l.to)) if (isWorkDay(db.hr.settings, day)) attendance = [{ id: uid("att"), memberId: l.memberId, date: day, status: "leave", note: l.reason, by: ctx.by }, ...attendance];
  }
  if (decision === "cancelled" && l.status === "approved") attendance = attendance.filter(a => !(inRange(a) && a.status === "leave"));
  const d = withHr(db, { leaves: db.hr.leaves.map(x => (x.id === id ? next : x)), attendance });
  audit(d, ctx, `hr.leave_${decision}`, m.name, { detail: `${l.from} to ${l.to}${note ? ` · ${note}` : ""}` });
  return d;
}

// ── advances ─────────────────────────────────────────────────────────────────────
export function giveAdvanceTx(db: ShopDb, input: { memberId: string; amount: number; perMonth: number; note?: string; branchId: string; method: PayProfile["payMethod"] }, ctx: Ctx): ShopDb {
  const m = member(db, input.memberId);
  must(checkAdvance(input, profileOf(db, m.id)?.baseSalary ?? 0));
  const { db: d1, expense } = addExpenseTx(db, { branchId: input.branchId, categoryId: salaryCategory(db), amount: input.amount, method: payMethod(input.method), vendor: m.name, note: `Salary advance${input.note ? ` · ${input.note}` : ""}` }, ctx);
  const a: SalaryAdvance = { id: uid("adv"), memberId: m.id, amount: Math.round(input.amount), perMonth: Math.round(input.perMonth), recovered: 0, note: input.note?.trim() || undefined, at: ctx.now.toISOString(), by: ctx.by, expenseId: expense.id };
  const d = withHr(d1, { advances: [a, ...db.hr.advances] });
  audit(d, ctx, "hr.advance", m.name, { detail: `৳${a.amount / 100}, ৳${a.perMonth / 100} a month` });
  return d;
}
const salaryCategory = (db: ShopDb) => (db.expenseCategories.find(c => c.id === "ec_salary" && !c.archivedAt) ?? db.expenseCategories.find(c => !c.archivedAt) ?? fail("state", "Add an expense category first")).id;
const payMethod = (m: PayProfile["payMethod"]) => (m === "bank" ? "bank" : m) as Parameters<typeof addExpenseTx>[1]["method"];

// ── payroll ──────────────────────────────────────────────────────────────────────
export function createPayrollTx(db: ShopDb, month: string, ctx: Ctx): { db: ShopDb; run: PayrollRun } {
  must(checkPayrollMonth(month, dayKey(ctx.now), db.hr.payroll.map(r => r.month)));
  const people = hrMembers(db).filter(m => (profileOf(db, m.id)?.baseSalary ?? 0) > 0);
  if (!people.length) fail("state", "Set a salary for at least one staff member first");
  const d = { ...db, seq: { ...db.seq } };
  const run: PayrollRun = {
    id: uid("pay"), number: nextNo(d, db.branchIds[0], "pay", ctx.now, "PAY", 4), month, status: "draft",
    lines: people.map(m => computeLine(db, m, month, dayKey(ctx.now))), createdAt: ctx.now.toISOString(), by: ctx.by,
  };
  const out = withHr(d, { payroll: [run, ...db.hr.payroll] });
  audit(out, ctx, "hr.payroll_create", run.number, { detail: `${month} · ${run.lines.length} people` });
  return { db: out, run };
}

/** Draft only: recompute every line from attendance (keeps manual adjustments). */
export function refreshPayrollTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const run = draft(db, id);
  const lines = run.lines.map(l => { const m = db.members.find(x => x.id === l.memberId); return m ? computeLine(db, m, run.month, dayKey(ctx.now), l.adjustment, l.adjustmentNote) : l; });
  return withHr(db, { payroll: db.hr.payroll.map(r => (r.id === id ? { ...run, lines } : r)) });
}
export function adjustLineTx(db: ShopDb, id: string, memberId: string, adjustment: number, note: string, ctx: Ctx): ShopDb {
  const run = draft(db, id);
  const m = member(db, memberId);
  if (adjustment !== 0 && !note.trim()) fail("invalid", "Say what the bonus or deduction is for");
  const lines = run.lines.map(l => (l.memberId === memberId ? computeLine(db, m, run.month, dayKey(ctx.now), Math.round(adjustment), note.trim() || undefined) : l));
  const d = withHr(db, { payroll: db.hr.payroll.map(r => (r.id === id ? { ...run, lines } : r)) });
  audit(d, ctx, "hr.payroll_adjust", `${run.number} · ${m.name}`, { detail: `৳${adjustment / 100}${note ? ` · ${note}` : ""}` });
  return d;
}
const draft = (db: ShopDb, id: string) => {
  const run = db.hr.payroll.find(r => r.id === id) ?? fail("not_found", "Payroll not found");
  if (run.status !== "draft") fail("state", "This payroll is finalised; it can't change");
  return run;
};
export function finalizePayrollTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const run = draft(db, id);
  const d = withHr(db, { payroll: db.hr.payroll.map(r => (r.id === id ? { ...run, status: "final" as const, finalizedAt: ctx.now.toISOString() } : r)) });
  audit(d, ctx, "hr.payroll_final", run.number, { detail: `net ৳${sum(run.lines, l => l.net) / 100}` });
  return d;
}
export function deletePayrollTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const run = draft(db, id);
  const d = withHr(db, { payroll: db.hr.payroll.filter(r => r.id !== id) });
  audit(d, ctx, "hr.payroll_delete", run.number);
  return d;
}
/** Pay a finalised run: one "Salaries" expense per person and the advance repayments recorded. */
export function payPayrollTx(db: ShopDb, id: string, input: { branchId: string; method: PayProfile["payMethod"] }, ctx: Ctx): ShopDb {
  const run = db.hr.payroll.find(r => r.id === id) ?? fail("not_found", "Payroll not found");
  if (run.status !== "final") fail("state", run.status === "paid" ? "This payroll is already paid" : "Finalise the payroll before paying it");
  let d = db;
  const cat = salaryCategory(db);
  const lines = run.lines.map(l => {
    if (l.net <= 0) return l;
    const r = addExpenseTx(d, { branchId: input.branchId, categoryId: cat, amount: l.net, method: payMethod(input.method), vendor: l.name, note: `Salary ${run.month} (${run.number})` }, ctx);
    d = r.db;
    return { ...l, expenseId: r.expense.id };
  });
  const recovered = new Map<string, number>();
  for (const l of run.lines) for (const r of l.advanceRecovery) recovered.set(r.advanceId, (recovered.get(r.advanceId) ?? 0) + r.amount);
  const advances = d.hr.advances.map(a => (recovered.has(a.id) ? { ...a, recovered: Math.min(a.amount, a.recovered + recovered.get(a.id)!) } : a));
  const out = withHr(d, { advances, payroll: d.hr.payroll.map(r => (r.id === id ? { ...run, lines, status: "paid" as const, paidAt: ctx.now.toISOString(), paidBy: ctx.by, method: input.method } : r)) });
  audit(out, ctx, "hr.payroll_paid", run.number, { detail: `৳${sum(lines, l => l.net) / 100} · ${input.method}` });
  return out;
}

// ── demo seed ────────────────────────────────────────────────────────────────────
/** Profiles for the demo staff and the last six weeks of attendance (a few late days, one absence, approved and pending leave). */
export function seedHr(db: Pick<ShopDb, "members">, now: Date): HrState {
  const hr = defaultHr();
  const staff = db.members.filter(m => !m.owner && m.status === "active");
  const salaries: Record<string, [number, string]> = { s2: [1800000, "Cashier"], s3: [3200000, "Store manager"] };
  hr.profiles = staff.map(m => ({
    memberId: m.id, designation: salaries[m.id]?.[1] ?? "Sales assistant", joinDate: "2025-03-01", baseSalary: salaries[m.id]?.[0] ?? 1500000,
    allowances: [{ id: "al_transport", name: "Transport", amount: 150000, per: "month" as const }], mealEligible: true, payMethod: m.id === "s2" ? "bkash" as const : "cash" as const,
    payAccount: m.id === "s2" ? "01712345678" : undefined,
  }));
  const today = dayKey(now);
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 42; i >= 1; i--) {
    const day = addDays(today, -i);
    if (!isWorkDay(hr.settings, day)) continue;
    for (const m of staff) {
      if (m.id === "s2" && i === 9) continue; // one absence
      const lateBy = rnd() < 0.12 ? 20 + Math.floor(rnd() * 40) : -Math.floor(rnd() * 10);
      const inAt = new Date(`${day}T10:00:00+06:00`).getTime() + lateBy * MIN;
      const outAt = new Date(`${day}T20:00:00+06:00`).getTime() + (rnd() < 0.15 ? 90 : Math.floor(rnd() * 15)) * MIN;
      hr.attendance.push({ id: uid("att"), memberId: m.id, date: day, in: new Date(inAt).toISOString(), out: new Date(outAt).toISOString(), status: lateBy > hr.settings.graceMin ? "late" : "present", by: m.name });
    }
  }
  if (staff.some(m => m.id === "s3")) {
    const from = addDays(today, -15), to = addDays(today, -14);
    hr.attendance = hr.attendance.filter(a => !(a.memberId === "s3" && a.date >= from && a.date <= to));
    hr.leaves.push({ id: uid("lv"), memberId: "s3", typeId: "lt_sick", from, to, days: leaveDays(hr.settings, from, to), reason: "Fever", status: "approved", at: now.toISOString(), by: "Shirin Sultana", decidedBy: "Owner", decidedAt: now.toISOString() });
    for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkDay(hr.settings, d)) hr.attendance.push({ id: uid("att"), memberId: "s3", date: d, status: "leave", note: "Fever", by: "Owner" });
  }
  if (staff.some(m => m.id === "s2")) {
    const from = addDays(today, 6), to = addDays(today, 7);
    hr.leaves.push({ id: uid("lv"), memberId: "s2", typeId: "lt_casual", from, to, days: leaveDays(hr.settings, from, to), reason: "Sister's wedding", status: "pending", at: now.toISOString(), by: "Arif Hasan" });
    hr.advances.push({ id: uid("adv"), memberId: "s2", amount: 500000, perMonth: 250000, recovered: 0, note: "Medical", at: addDays(today, -20) + "T08:00:00.000Z", by: "Owner", expenseId: null });
  }
  return hr;
}
