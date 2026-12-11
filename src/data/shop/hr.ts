// Staff management: attendance, leave, salary profiles, advances and monthly payroll.
// Every write is a pure transaction like the rest of src/data/shop; paying salaries posts expenses
// (category "Salaries") so the profit and cash-flow reports include them.
import { audit, fail, nextNo, sum, uid, type Ctx } from "./base";
import { addExpenseTx } from "./money";
import type {
  Attendance, AttendanceStatus, DayKey, HrSettings, HrState, LeaveRequest, Member, PayItem, PayLine, PayProfile, PayrollRun, SalaryAdvance, ShopDb,
} from "./types";

const DHAKA = 6 * 3600000;
const MIN = 60000;
/** Dhaka calendar day of a moment. */
export const dayKey = (d: Date) => new Date(d.getTime() + DHAKA).toISOString().slice(0, 10);
/** Minutes after Dhaka midnight. */
const minuteOfDay = (d: Date) => { const x = new Date(d.getTime() + DHAKA); return x.getUTCHours() * 60 + x.getUTCMinutes(); };
const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };
export const shiftMinutes = (s: HrSettings) => Math.max(60, hm(s.shiftEnd) - hm(s.shiftStart));
const weekday = (day: DayKey) => new Date(`${day}T12:00:00Z`).getUTCDay();
const addDays = (day: DayKey, n: number) => new Date(new Date(`${day}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
export const daysOfMonth = (month: string): DayKey[] => {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
};
export const isWorkDay = (s: HrSettings, day: DayKey) => !s.weeklyOff.includes(weekday(day)) && !s.holidays.some(h => h.date === day);
export const workDaysIn = (s: HrSettings, month: string) => daysOfMonth(month).filter(d => isWorkDay(s, d)).length;

export function defaultHr(): HrState {
  return {
    settings: {
      weeklyOff: [5], shiftStart: "10:00", shiftEnd: "20:00", graceMin: 15, mealPerDay: 8000,
      overtime: { enabled: true, multiplier: 1.5 }, deductAbsence: true, lateDaysPerDeduction: 3,
      holidays: [{ date: "2026-12-16", name: "Victory Day" }, { date: "2027-02-21", name: "Language Martyrs' Day" }, { date: "2027-03-26", name: "Independence Day" }],
      leaveTypes: [
        { id: "lt_casual", name: "Casual leave", nameBn: "নৈমিত্তিক ছুটি", daysPerYear: 10, paid: true },
        { id: "lt_sick", name: "Sick leave", nameBn: "অসুস্থতার ছুটি", daysPerYear: 14, paid: true },
        { id: "lt_unpaid", name: "Unpaid leave", nameBn: "বিনা বেতনে ছুটি", daysPerYear: 0, paid: false },
      ],
    },
    profiles: [], attendance: [], leaves: [], advances: [], payroll: [],
  };
}

const withHr = (db: ShopDb, hr: Partial<HrState>): ShopDb => ({ ...db, hr: { ...db.hr, ...hr } });
const member = (db: ShopDb, id: string) => db.members.find(m => m.id === id) ?? fail("not_found", "Staff member not found");
export const profileOf = (db: Pick<ShopDb, "hr">, memberId: string) => db.hr.profiles.find(p => p.memberId === memberId);
/** People on the attendance sheet and payroll: active, non-owner members. */
export const hrMembers = (db: Pick<ShopDb, "members">) => db.members.filter(m => m.status === "active" && !m.owner);

// ── settings and profiles ────────────────────────────────────────────────────────
export function saveHrSettingsTx(db: ShopDb, s: HrSettings, ctx: Ctx): ShopDb {
  if (!/^\d{2}:\d{2}$/.test(s.shiftStart) || !/^\d{2}:\d{2}$/.test(s.shiftEnd) || hm(s.shiftEnd) <= hm(s.shiftStart)) fail("invalid", "The shift must end after it starts");
  if (s.weeklyOff.length > 3) fail("invalid", "Pick at most three weekly off days");
  if (s.graceMin < 0 || s.graceMin > 120) fail("invalid", "Grace time is 0 to 120 minutes");
  if (s.mealPerDay < 0 || s.overtime.multiplier < 1 || s.overtime.multiplier > 3) fail("invalid", "Check the meal allowance and overtime rate");
  if (s.leaveTypes.some(t => !t.name.trim() || t.daysPerYear < 0 || t.daysPerYear > 60)) fail("invalid", "Each leave type needs a name and 0 to 60 days a year");
  const d = withHr(db, { settings: { ...s, holidays: [...s.holidays].sort((a, b) => a.date.localeCompare(b.date)) } });
  audit(d, ctx, "hr.settings", "work rules");
  return d;
}

export function saveProfileTx(db: ShopDb, p: PayProfile, ctx: Ctx): ShopDb {
  const m = member(db, p.memberId);
  if (m.owner) fail("invalid", "The owner isn't on the payroll");
  if (!(p.baseSalary >= 0)) fail("invalid", "Enter the monthly salary");
  if (p.allowances.some(a => !a.name.trim() || !(a.amount > 0))) fail("invalid", "Each allowance needs a name and an amount");
  if ((p.payMethod === "bkash" || p.payMethod === "nagad") && p.payAccount && !/^01[3-9]\d{8}$/.test(p.payAccount)) fail("invalid", "Check the wallet number (01XXXXXXXXX)");
  const prev = profileOf(db, p.memberId);
  const d = withHr(db, { profiles: prev ? db.hr.profiles.map(x => (x.memberId === p.memberId ? p : x)) : [...db.hr.profiles, p] });
  audit(d, ctx, "hr.salary", m.name, { detail: prev && prev.baseSalary !== p.baseSalary ? `salary ৳${prev.baseSalary / 100} → ৳${p.baseSalary / 100}` : undefined });
  return d;
}

// ── attendance ───────────────────────────────────────────────────────────────────
const statusFor = (s: HrSettings, at: Date): AttendanceStatus => (minuteOfDay(at) > hm(s.shiftStart) + s.graceMin ? "late" : "present");

/** Clock in, or clock out if already in today. Returns what happened. */
export function clockTx(db: ShopDb, memberId: string, ctx: Ctx): { db: ShopDb; action: "in" | "out"; record: Attendance } {
  const m = member(db, memberId);
  if (m.status !== "active") fail("state", "Only active staff can clock in");
  const today = dayKey(ctx.now);
  const rec = db.hr.attendance.find(a => a.memberId === memberId && a.date === today);
  if (rec?.status === "leave") fail("state", "You're on approved leave today");
  if (rec?.out) fail("state", "You've already clocked out today");
  if (rec && rec.in) {
    if (ctx.now.getTime() - new Date(rec.in).getTime() < MIN) fail("state", "You just clocked in");
    const worked = (ctx.now.getTime() - new Date(rec.in).getTime()) / MIN;
    const record: Attendance = { ...rec, out: ctx.now.toISOString(), status: rec.status !== "absent" && worked < shiftMinutes(db.hr.settings) / 2 ? "half_day" : rec.status };
    const d = withHr(db, { attendance: db.hr.attendance.map(a => (a.id === rec.id ? record : a)) });
    audit(d, { ...ctx, by: m.name }, "hr.clock_out", m.name);
    return { db: d, action: "out", record };
  }
  const record: Attendance = { id: uid("att"), memberId, date: today, in: ctx.now.toISOString(), out: null, status: statusFor(db.hr.settings, ctx.now), by: m.name };
  const d = withHr(db, { attendance: [record, ...db.hr.attendance.filter(a => a.id !== rec?.id)] });
  audit(d, { ...ctx, by: m.name }, "hr.clock_in", m.name, { detail: record.status === "late" ? "late" : undefined });
  return { db: d, action: "in", record };
}

/** Kiosk: the person types their own PIN. */
export function clockByPinTx(db: ShopDb, pin: string, ctx: Ctx) {
  const m = db.members.find(x => x.status === "active" && x.pin && x.pin === pin) ?? fail("not_found", "That PIN doesn't match anyone");
  return { ...clockTx(db, m.id, ctx), member: m };
}

/** A manager sets or corrects a day (forgotten clock-in, absent, half day). Leave days come from leave requests. */
export function setAttendanceTx(db: ShopDb, input: { memberId: string; date: DayKey; status: AttendanceStatus | "clear"; in?: string; out?: string; note?: string }, ctx: Ctx): ShopDb {
  const m = member(db, input.memberId);
  if (input.date > dayKey(ctx.now)) fail("invalid", "You can't mark a future day");
  if (input.status !== "clear" && input.status !== "absent" && !input.note?.trim() && !input.in) fail("invalid", "Add the clock-in time or a note");
  const rec = db.hr.attendance.find(a => a.memberId === m.id && a.date === input.date);
  if (rec?.status === "leave" && input.status !== "leave") fail("state", "This day is approved leave. Cancel the leave first.");
  if (input.status === "leave") fail("invalid", "Leave days come from an approved leave request");
  const at = (t?: string) => (t ? new Date(`${input.date}T${t}:00+06:00`).toISOString() : null);
  let rows = db.hr.attendance.filter(a => a.id !== rec?.id);
  if (input.status !== "clear") {
    rows = [{ id: rec?.id ?? uid("att"), memberId: m.id, date: input.date, in: at(input.in) ?? rec?.in ?? null, out: at(input.out) ?? rec?.out ?? null, status: input.status, note: input.note?.trim() || undefined, by: rec?.by ?? ctx.by, editedBy: ctx.by }, ...rows];
  }
  const d = withHr(db, { attendance: rows });
  audit(d, ctx, "hr.attendance_edit", m.name, { detail: `${input.date} → ${input.status}${input.note ? ` · ${input.note}` : ""}` });
  return d;
}

export type DayState = AttendanceStatus | "off" | "holiday" | "upcoming" | "unmarked";
/** What a day was for someone: a record, approved leave, a day off, or absent if it passed with nothing. */
export function dayState(db: Pick<ShopDb, "hr">, memberId: string, day: DayKey, today: DayKey, joinDate?: DayKey): DayState {
  const s = db.hr.settings;
  const rec = db.hr.attendance.find(a => a.memberId === memberId && a.date === day);
  if (rec) return rec.status;
  if (approvedLeaveOn(db, memberId, day)) return "leave";
  if (s.holidays.some(h => h.date === day)) return "holiday";
  if (s.weeklyOff.includes(weekday(day))) return "off";
  if (day > today || (joinDate && day < joinDate)) return "upcoming";
  if (day === today) return "unmarked";
  return "absent";
}
const approvedLeaveOn = (db: Pick<ShopDb, "hr">, memberId: string, day: DayKey) =>
  db.hr.leaves.find(l => l.memberId === memberId && l.status === "approved" && l.from <= day && l.to >= day);

export type MonthSummary = { workDays: number; present: number; late: number; halfDays: number; absent: number; paidLeave: number; unpaidLeave: number; overtimeHours: number; worked: number };
export function monthSummary(db: Pick<ShopDb, "hr">, memberId: string, month: string, today: DayKey): MonthSummary {
  const s = db.hr.settings;
  const join = db.hr.profiles.find(p => p.memberId === memberId)?.joinDate;
  const r: MonthSummary = { workDays: workDaysIn(s, month), present: 0, late: 0, halfDays: 0, absent: 0, paidLeave: 0, unpaidLeave: 0, overtimeHours: 0, worked: 0 };
  let otMin = 0;
  for (const day of daysOfMonth(month)) {
    const st = dayState(db, memberId, day, today, join);
    if (st === "present") r.present++;
    else if (st === "late") r.late++;
    else if (st === "half_day") r.halfDays++;
    else if (st === "absent" && isWorkDay(s, day)) r.absent++;
    else if (st === "leave" && isWorkDay(s, day)) {
      const l = approvedLeaveOn(db, memberId, day);
      const paid = l ? s.leaveTypes.find(t => t.id === l.typeId)?.paid !== false : true;
      if (paid) r.paidLeave++; else r.unpaidLeave++;
    }
    const rec = db.hr.attendance.find(a => a.memberId === memberId && a.date === day);
    if (rec?.in && rec.out) otMin += Math.max(0, (new Date(rec.out).getTime() - new Date(rec.in).getTime()) / MIN - shiftMinutes(s));
  }
  r.worked = r.present + r.late + r.halfDays;
  r.overtimeHours = s.overtime.enabled ? Math.floor((otMin / 60) * 2) / 2 : 0;
  return r;
}

// ── leave ────────────────────────────────────────────────────────────────────────
/** Work days a leave covers (off days and holidays don't count). */
export const leaveDays = (s: HrSettings, from: DayKey, to: DayKey) => {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkDay(s, d)) n++;
  return n;
};
/** Days used and left this year per leave type. */
export function leaveBalance(db: Pick<ShopDb, "hr">, memberId: string, year: string) {
  return db.hr.settings.leaveTypes.map(t => {
    const used = sum(db.hr.leaves.filter(l => l.memberId === memberId && l.typeId === t.id && l.status === "approved" && l.from.startsWith(year)), l => l.days);
    const pending = sum(db.hr.leaves.filter(l => l.memberId === memberId && l.typeId === t.id && l.status === "pending" && l.from.startsWith(year)), l => l.days);
    return { type: t, used, pending, left: t.paid ? Math.max(0, t.daysPerYear - used) : Infinity };
  });
}

export function requestLeaveTx(db: ShopDb, input: { memberId: string; typeId: string; from: DayKey; to: DayKey; reason: string }, ctx: Ctx): ShopDb {
  const m = member(db, input.memberId);
  const t = db.hr.settings.leaveTypes.find(x => x.id === input.typeId) ?? fail("invalid", "Choose a leave type");
  if (!input.from || !input.to || input.to < input.from) fail("invalid", "The leave must end on or after its first day");
  if (!input.reason.trim()) fail("invalid", "Give a short reason");
  const days = leaveDays(db.hr.settings, input.from, input.to);
  if (!days) fail("invalid", "Those dates are all days off or holidays");
  if (db.hr.leaves.some(l => l.memberId === m.id && (l.status === "pending" || l.status === "approved") && l.from <= input.to && l.to >= input.from)) fail("duplicate", "This overlaps another leave request");
  if (t.paid) {
    const bal = leaveBalance(db, m.id, input.from.slice(0, 4)).find(b => b.type.id === t.id)!;
    if (days > bal.left - bal.pending) fail("limit_reached", `Only ${Math.max(0, bal.left - bal.pending)} days of ${t.name.toLowerCase()} left this year`);
  }
  const l: LeaveRequest = { id: uid("lv"), memberId: m.id, typeId: t.id, from: input.from, to: input.to, days, reason: input.reason.trim(), status: "pending", at: ctx.now.toISOString(), by: ctx.by };
  const d = withHr(db, { leaves: [l, ...db.hr.leaves] });
  audit(d, ctx, "hr.leave_request", m.name, { detail: `${t.name} · ${input.from} to ${input.to} · ${days} days` });
  return d;
}

export function decideLeaveTx(db: ShopDb, id: string, decision: "approved" | "rejected" | "cancelled", note: string, ctx: Ctx): ShopDb {
  const l = db.hr.leaves.find(x => x.id === id) ?? fail("not_found", "Leave request not found");
  if (decision === "cancelled" ? l.status === "rejected" || l.status === "cancelled" : l.status !== "pending") fail("state", "This request was already decided");
  if (decision === "rejected" && !note.trim()) fail("invalid", "Say why it's rejected");
  const m = member(db, l.memberId);
  const next: LeaveRequest = { ...l, status: decision, decidedBy: ctx.by, decidedAt: ctx.now.toISOString(), decisionNote: note.trim() || undefined };
  let attendance = db.hr.attendance;
  // approved leave replaces anything marked on those days; cancelling clears them again
  const inRange = (a: Attendance) => a.memberId === l.memberId && a.date >= l.from && a.date <= l.to;
  if (decision === "approved") {
    attendance = attendance.filter(a => !inRange(a));
    for (let day = l.from; day <= l.to; day = addDays(day, 1)) if (isWorkDay(db.hr.settings, day)) attendance = [{ id: uid("att"), memberId: l.memberId, date: day, status: "leave", note: l.reason, by: ctx.by }, ...attendance];
  }
  if (decision === "cancelled" && l.status === "approved") attendance = attendance.filter(a => !(inRange(a) && a.status === "leave"));
  const d = withHr(db, { leaves: db.hr.leaves.map(x => (x.id === id ? next : x)), attendance });
  audit(d, ctx, `hr.leave_${decision}`, m.name, { detail: `${l.from} to ${l.to}${note ? ` · ${note}` : ""}` });
  return d;
}

// ── advances ─────────────────────────────────────────────────────────────────────
export const advanceLeft = (a: SalaryAdvance) => a.amount - a.recovered;
export function giveAdvanceTx(db: ShopDb, input: { memberId: string; amount: number; perMonth: number; note?: string; branchId: string; method: PayProfile["payMethod"] }, ctx: Ctx): ShopDb {
  const m = member(db, input.memberId);
  if (!(input.amount > 0)) fail("invalid", "Enter the advance amount");
  if (!(input.perMonth > 0) || input.perMonth > input.amount) fail("invalid", "The monthly cut must be more than zero and no more than the advance");
  const p = profileOf(db, m.id);
  if (p && p.baseSalary > 0 && input.perMonth > p.baseSalary) fail("invalid", "The monthly cut can't be more than the salary");
  const { db: d1, expense } = addExpenseTx(db, { branchId: input.branchId, categoryId: salaryCategory(db), amount: input.amount, method: payMethod(input.method), vendor: m.name, note: `Salary advance${input.note ? ` · ${input.note}` : ""}` }, ctx);
  const a: SalaryAdvance = { id: uid("adv"), memberId: m.id, amount: Math.round(input.amount), perMonth: Math.round(input.perMonth), recovered: 0, note: input.note?.trim() || undefined, at: ctx.now.toISOString(), by: ctx.by, expenseId: expense.id };
  const d = withHr(d1, { advances: [a, ...db.hr.advances] });
  audit(d, ctx, "hr.advance", m.name, { detail: `৳${a.amount / 100}, ৳${a.perMonth / 100} a month` });
  return d;
}
const salaryCategory = (db: ShopDb) => (db.expenseCategories.find(c => c.id === "ec_salary" && !c.archivedAt) ?? db.expenseCategories.find(c => !c.archivedAt) ?? fail("state", "Add an expense category first")).id;
const payMethod = (m: PayProfile["payMethod"]) => (m === "bank" ? "bank" : m) as Parameters<typeof addExpenseTx>[1]["method"];

// ── payroll ──────────────────────────────────────────────────────────────────────
const round = (x: number) => Math.round(x);
/** One person's pay for a month: base + allowances + meals + overtime − absence, late and advance cuts. */
export function computeLine(db: Pick<ShopDb, "hr" | "members">, m: Member, month: string, today: DayKey, adjustment = 0, adjustmentNote?: string): PayLine {
  const s = db.hr.settings;
  const p = db.hr.profiles.find(x => x.memberId === m.id);
  const base = p?.baseSalary ?? 0;
  const sm = monthSummary(db, m.id, month, today);
  const dayRate = sm.workDays ? base / sm.workDays : 0;
  const hourRate = dayRate / (shiftMinutes(s) / 60);
  const worked = sm.present + sm.late + sm.halfDays * 0.5;
  const earnings: PayItem[] = [{ label: "Basic salary", amount: base }];
  for (const a of p?.allowances ?? []) earnings.push({ label: a.name, amount: round(a.per === "month" ? a.amount : a.amount * worked) });
  if (p?.mealEligible !== false && s.mealPerDay > 0 && sm.worked > 0) earnings.push({ label: `Meal allowance (${sm.worked} days)`, amount: s.mealPerDay * sm.worked });
  if (s.overtime.enabled && sm.overtimeHours > 0) earnings.push({ label: `Overtime (${sm.overtimeHours} h)`, amount: round(hourRate * s.overtime.multiplier * sm.overtimeHours) });
  if (adjustment > 0) earnings.push({ label: adjustmentNote || "Bonus", amount: adjustment });
  const deductions: PayItem[] = [];
  const missed = sm.absent + sm.unpaidLeave + sm.halfDays * 0.5;
  if (s.deductAbsence && missed > 0) deductions.push({ label: `Absent / unpaid (${missed} days)`, amount: round(dayRate * missed) });
  const lateCuts = s.lateDaysPerDeduction > 0 ? Math.floor(sm.late / s.lateDaysPerDeduction) : 0;
  if (lateCuts > 0) deductions.push({ label: `Late ${sm.late} times (${lateCuts} day${lateCuts > 1 ? "s" : ""})`, amount: round(dayRate * lateCuts) });
  if (adjustment < 0) deductions.push({ label: adjustmentNote || "Deduction", amount: -adjustment });
  const gross = sum(earnings, e => e.amount);
  // advances are cut last, and never take the pay below zero
  let room = Math.max(0, gross - sum(deductions, d => d.amount));
  const advanceRecovery: PayLine["advanceRecovery"] = [];
  for (const a of db.hr.advances.filter(x => x.memberId === m.id && advanceLeft(x) > 0).sort((x, y) => x.at.localeCompare(y.at))) {
    const amt = Math.min(a.perMonth, advanceLeft(a), room);
    if (amt <= 0) break;
    advanceRecovery.push({ advanceId: a.id, amount: amt });
    room -= amt;
  }
  if (advanceRecovery.length) deductions.push({ label: "Advance repayment", amount: sum(advanceRecovery, r => r.amount) });
  return {
    memberId: m.id, name: m.name, designation: p?.designation, base, workDays: sm.workDays, present: sm.present, late: sm.late, halfDays: sm.halfDays,
    absent: sm.absent, paidLeave: sm.paidLeave, unpaidLeave: sm.unpaidLeave, overtimeHours: sm.overtimeHours, earnings, deductions, adjustment,
    adjustmentNote, gross, net: Math.max(0, gross - sum(deductions, d => d.amount)), advanceRecovery,
  };
}

export function createPayrollTx(db: ShopDb, month: string, ctx: Ctx): { db: ShopDb; run: PayrollRun } {
  if (!/^\d{4}-\d{2}$/.test(month)) fail("invalid", "Pick a month");
  if (month > dayKey(ctx.now).slice(0, 7)) fail("invalid", "You can't run payroll for a future month");
  if (db.hr.payroll.some(r => r.month === month)) fail("duplicate", "There's already a payroll for this month");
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
