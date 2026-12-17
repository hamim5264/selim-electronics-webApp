// Staff management (docs/phase-G §11): attendance, leave, salaries, advances and monthly payroll, shared by the web app
// and the backend. Pure: no I/O. A check returns what is wrong, or null.
import { DAY_MS, dhakaDay, dhakaParts } from "./time.ts";

type Iso = string;
type Paisa = number;
/** "YYYY-MM-DD" in Dhaka time */
export type DayKey = string;

export type LeaveType = { id: string; name: string; nameBn: string; daysPerYear: number; paid: boolean };
export type HrSettings = {
  /** 0 = Sunday … 6 = Saturday; Bangladesh shops usually close on Friday */ weeklyOff: number[];
  /** "HH:MM", Dhaka time */ shiftStart: string; shiftEnd: string;
  /** minutes after the shift start before a clock-in counts as late */ graceMin: number;
  /** meal allowance per day worked (paisa); 0 = none */ mealPerDay: Paisa;
  overtime: { enabled: boolean; multiplier: number };
  /** cut a day's pay for each absent day and unpaid leave day */ deductAbsence: boolean;
  /** every N late days cost one day's pay; 0 = never */ lateDaysPerDeduction: number;
  holidays: { date: DayKey; name: string }[];
  leaveTypes: LeaveType[];
};
export type Allowance = { id: string; name: string; amount: Paisa; per: "month" | "day_worked" };
export const SALARY_METHODS = ["cash", "bkash", "nagad", "bank"] as const;
export type SalaryMethod = (typeof SALARY_METHODS)[number];
export type PayProfile = {
  memberId: string; designation?: string; joinDate?: DayKey;
  /** monthly base salary */ baseSalary: Paisa;
  allowances: Allowance[]; mealEligible: boolean; payMethod: SalaryMethod; payAccount?: string;
};
export type AttendanceStatus = "present" | "late" | "half_day" | "absent" | "leave";
export type Attendance = { id: string; memberId: string; date: DayKey; in?: Iso | null; out?: Iso | null; status: AttendanceStatus; note?: string; by: string; editedBy?: string };
export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";
export type LeaveRequest = {
  id: string; memberId: string; typeId: string; from: DayKey; to: DayKey; days: number; reason: string;
  status: LeaveStatus; at: Iso; by: string; decidedBy?: string; decidedAt?: Iso; decisionNote?: string;
};
export type SalaryAdvance = { id: string; memberId: string; amount: Paisa; perMonth: Paisa; recovered: Paisa; note?: string; at: Iso; by: string; expenseId?: string | null; /** paid back or given by mistake */ cancelledAt?: Iso | null };
export type PayItemKind = "basic" | "allowance" | "meal" | "overtime" | "bonus" | "commission" | "joined" | "absence" | "late" | "deduction" | "advance";
/** `kind` and `n` let a payslip be shown in another language than `label`. */
export type PayItem = { label: string; amount: Paisa; kind?: PayItemKind; n?: number };
export type PayLine = {
  memberId: string; name: string; designation?: string; base: Paisa;
  workDays: number; present: number; late: number; halfDays: number; absent: number; paidLeave: number; unpaidLeave: number; overtimeHours: number;
  earnings: PayItem[]; deductions: PayItem[];
  /** manual bonus (+) or deduction (−) set on the draft */ adjustment: Paisa; adjustmentNote?: string;
  gross: Paisa; net: Paisa; advanceRecovery: { advanceId: string; amount: Paisa }[]; expenseId?: string | null;
};
export type PayrollStatus = "draft" | "final" | "paid";
export type PayrollRun = {
  id: string; number: string; month: string; status: PayrollStatus; lines: PayLine[];
  createdAt: Iso; by: string; finalizedAt?: Iso; paidAt?: Iso; paidBy?: string; method?: SalaryMethod;
};
export type HrState = {
  settings: HrSettings; profiles: PayProfile[]; attendance: Attendance[]; leaves: LeaveRequest[]; advances: SalaryAdvance[]; payroll: PayrollRun[];
  /** The first day attendance was kept at all. Days before it say nothing, so nobody was "absent" on them. */ since?: DayKey;
  /** The day each person was added to the shop, for those without a joining date. */ joined?: Record<string, DayKey>;
  /** Sales commission this payroll pays, per person and per month it was earned in (a month is paid once it is over). */ commissions?: { memberId: string; month: string; amount: Paisa }[];
};
export type Hr = { hr: HrState };
export type Problem = { code: "invalid" | "duplicate" | "limit_reached" | "state"; msg: string } | null;
const bad = (code: NonNullable<Problem>["code"], msg: string): Problem => ({ code, msg });

// ── days ─────────────────────────────────────────────────────────────────────────
const MIN = 60_000;
export const dayKey = dhakaDay;
const minuteOfDay = (d: Date) => { const p = dhakaParts(d); return p.hour * 60 + p.minute; };
const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };
const weekday = (day: DayKey) => new Date(`${day}T12:00:00Z`).getUTCDay();
export const addDays = (day: DayKey, n: number): DayKey => new Date(new Date(`${day}T12:00:00Z`).getTime() + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: DayKey, to: DayKey): DayKey[] => { const out: DayKey[] = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
export const daysOfMonth = (month: string): DayKey[] => {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
};
export const shiftMinutes = (s: HrSettings) => Math.max(60, hm(s.shiftEnd) - hm(s.shiftStart));
export const isWorkDay = (s: HrSettings, day: DayKey) => !s.weeklyOff.includes(weekday(day)) && !s.holidays.some(h => h.date === day);
export const workDaysIn = (s: HrSettings, month: string) => daysOfMonth(month).filter(d => isWorkDay(s, d)).length;
/** A time of day on a Dhaka day, as a moment. */
export const momentOf = (day: DayKey, time: string): Iso => new Date(`${day}T${time}:00+06:00`).toISOString();

export const DEFAULT_HR_SETTINGS: HrSettings = {
  weeklyOff: [5], shiftStart: "10:00", shiftEnd: "20:00", graceMin: 15, mealPerDay: 8000,
  overtime: { enabled: true, multiplier: 1.5 }, deductAbsence: true, lateDaysPerDeduction: 3,
  holidays: [{ date: "2026-12-16", name: "Victory Day" }, { date: "2027-02-21", name: "Language Martyrs' Day" }, { date: "2027-03-26", name: "Independence Day" }],
  leaveTypes: [
    { id: "lt_casual", name: "Casual leave", nameBn: "নৈমিত্তিক ছুটি", daysPerYear: 10, paid: true },
    { id: "lt_sick", name: "Sick leave", nameBn: "অসুস্থতার ছুটি", daysPerYear: 14, paid: true },
    { id: "lt_unpaid", name: "Unpaid leave", nameBn: "বিনা বেতনে ছুটি", daysPerYear: 0, paid: false },
  ],
};
export const emptyHr = (): HrState => ({ settings: structuredClone(DEFAULT_HR_SETTINGS), profiles: [], attendance: [], leaves: [], advances: [], payroll: [] });

// ── settings and salaries ────────────────────────────────────────────────────────
export function checkHrSettings(s: HrSettings): Problem {
  if (!/^\d{2}:\d{2}$/.test(s.shiftStart) || !/^\d{2}:\d{2}$/.test(s.shiftEnd) || hm(s.shiftEnd) <= hm(s.shiftStart)) return bad("invalid", "The shift must end after it starts");
  if (s.weeklyOff.length > 3) return bad("invalid", "Pick at most three weekly off days");
  if (s.graceMin < 0 || s.graceMin > 120) return bad("invalid", "Grace time is 0 to 120 minutes");
  if (s.mealPerDay < 0 || s.overtime.multiplier < 1 || s.overtime.multiplier > 3) return bad("invalid", "Check the meal allowance and overtime rate");
  if (s.leaveTypes.some(t => !t.name.trim() || t.daysPerYear < 0 || t.daysPerYear > 60)) return bad("invalid", "Each leave type needs a name and 0 to 60 days a year");
  return null;
}
export const sortHolidays = (s: HrSettings): HrSettings => ({ ...s, holidays: [...s.holidays].sort((a, b) => a.date.localeCompare(b.date)) });
export function checkPayProfile(p: PayProfile, owner: boolean): Problem {
  if (owner) return bad("invalid", "The owner isn't on the payroll");
  if (!(p.baseSalary >= 0)) return bad("invalid", "Enter the monthly salary");
  if (p.allowances.some(a => !a.name.trim() || !(a.amount > 0))) return bad("invalid", "Each allowance needs a name and an amount");
  if ((p.payMethod === "bkash" || p.payMethod === "nagad") && p.payAccount && !/^01[3-9]\d{8}$/.test(p.payAccount)) return bad("invalid", "Check the wallet number (01XXXXXXXXX)");
  return null;
}

// ── attendance ───────────────────────────────────────────────────────────────────
export const statusFor = (s: HrSettings, at: Date): AttendanceStatus => (minuteOfDay(at) > hm(s.shiftStart) + s.graceMin ? "late" : "present");

type Record_ = Pick<Attendance, "in" | "out" | "status">;
/** Clock in, or clock out if already in today: what today's record becomes. */
export function clockStep(s: HrSettings, rec: Record_ | undefined | null, now: Date): { problem: NonNullable<Problem> } | { problem: null; action: "in" | "out"; next: { in: Iso; out: Iso | null; status: AttendanceStatus } } {
  const no = (msg: string) => ({ problem: bad("state", msg)! });
  if (rec?.status === "leave") return no("You're on approved leave today");
  if (rec?.out) return no("You've already clocked out today");
  if (!rec?.in) return { problem: null, action: "in", next: { in: now.toISOString(), out: null, status: statusFor(s, now) } };
  const worked = (now.getTime() - new Date(rec.in).getTime()) / MIN;
  if (worked < 1) return no("You just clocked in");
  return { problem: null, action: "out", next: { in: new Date(rec.in).toISOString(), out: now.toISOString(), status: rec.status !== "absent" && worked < shiftMinutes(s) / 2 ? "half_day" : rec.status } };
}

export type DayEdit = { date: DayKey; status: AttendanceStatus | "clear"; in?: string; out?: string; note?: string };
/** A manager sets or corrects a day. Leave days come from leave requests. `next` is null when the day is cleared. */
export function editDay(rec: Record_ | undefined | null, e: DayEdit, now: Date): { problem: NonNullable<Problem> } | { problem: null; next: { in: Iso | null; out: Iso | null; status: AttendanceStatus; note?: string } | null } {
  const no = (code: NonNullable<Problem>["code"], msg: string) => ({ problem: bad(code, msg)! });
  if (e.date > dayKey(now)) return no("invalid", "You can't mark a future day");
  if (e.status !== "clear" && e.status !== "absent" && !e.note?.trim() && !e.in) return no("invalid", "Add the clock-in time or a note");
  if (rec?.status === "leave" && e.status !== "leave") return no("state", "This day is approved leave. Cancel the leave first.");
  if (e.status === "leave") return no("invalid", "Leave days come from an approved leave request");
  if (e.status === "clear") return { problem: null, next: null };
  const at = (t: string | undefined, old: Iso | null | undefined) => (t ? momentOf(e.date, t) : old ? new Date(old).toISOString() : null);
  // Somebody who was absent has no hours: old times would count as overtime.
  const [inAt, outAt] = e.status === "absent" ? [null, null] : [at(e.in, rec?.in), at(e.out, rec?.out)];
  if (inAt && outAt && outAt <= inAt) return no("invalid", "The clock-out must be after the clock-in");
  return { problem: null, next: { in: inAt, out: outAt, status: e.status, note: e.note?.trim() || undefined } };
}

export type DayState = AttendanceStatus | "off" | "holiday" | "upcoming" | "unmarked";
const approvedLeaveOn = (db: Hr, memberId: string, day: DayKey) => db.hr.leaves.find(l => l.memberId === memberId && l.status === "approved" && l.from <= day && l.to >= day);
/** From which day an empty work day means "absent" for someone. */
const countsFrom = (db: Hr, memberId: string, joinDate?: DayKey): DayKey | undefined => {
  const own = joinDate ?? db.hr.profiles.find(p => p.memberId === memberId)?.joinDate ?? db.hr.joined?.[memberId];
  return own && db.hr.since ? (own > db.hr.since ? own : db.hr.since) : (own ?? db.hr.since);
};
/** What a day was for someone: a record, approved leave, a day off, or absent if it passed with nothing. */
export function dayState(db: Hr, memberId: string, day: DayKey, today: DayKey, joinDate?: DayKey): DayState {
  const s = db.hr.settings;
  const rec = db.hr.attendance.find(a => a.memberId === memberId && a.date === day);
  if (rec) return rec.status;
  if (approvedLeaveOn(db, memberId, day)) return "leave";
  if (s.holidays.some(h => h.date === day)) return "holiday";
  if (s.weeklyOff.includes(weekday(day))) return "off";
  const from = countsFrom(db, memberId, joinDate);
  if (day > today || (from && day < from)) return "upcoming";
  if (day === today) return "unmarked";
  return "absent";
}

export type MonthSummary = { workDays: number; present: number; late: number; halfDays: number; absent: number; paidLeave: number; unpaidLeave: number; overtimeHours: number; worked: number };
export function monthSummary(db: Hr, memberId: string, month: string, today: DayKey): MonthSummary {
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
export const leaveDays = (s: HrSettings, from: DayKey, to: DayKey) => daysBetween(from, to).filter(d => isWorkDay(s, d)).length;
/** Days used and left this year per leave type. */
export function leaveBalance(db: Hr, memberId: string, year: string) {
  const total = (typeId: string, status: LeaveStatus) => db.hr.leaves.filter(l => l.memberId === memberId && l.typeId === typeId && l.status === status && l.from.startsWith(year)).reduce((n, l) => n + l.days, 0);
  return db.hr.settings.leaveTypes.map(t => {
    const used = total(t.id, "approved");
    return { type: t, used, pending: total(t.id, "pending"), left: t.paid ? Math.max(0, t.daysPerYear - used) : Infinity };
  });
}
export const MAX_LEAVE_DAYS = 120;
export type LeaveAsk = { memberId: string; typeId: string; from: DayKey; to: DayKey; reason: string };
/** What is wrong with a leave request, or how many work days it takes. */
export function checkLeave(db: Hr, i: LeaveAsk): { problem: NonNullable<Problem> } | { problem: null; days: number; type: LeaveType } {
  const no = (code: NonNullable<Problem>["code"], msg: string) => ({ problem: bad(code, msg)! });
  const t = db.hr.settings.leaveTypes.find(x => x.id === i.typeId);
  if (!t) return no("invalid", "Choose a leave type");
  if (!i.from || !i.to || i.to < i.from) return no("invalid", "The leave must end on or after its first day");
  if (i.to > addDays(i.from, MAX_LEAVE_DAYS)) return no("invalid", `A leave is at most ${MAX_LEAVE_DAYS} days`);
  if (!i.reason.trim()) return no("invalid", "Give a short reason");
  const days = leaveDays(db.hr.settings, i.from, i.to);
  if (!days) return no("invalid", "Those dates are all days off or holidays");
  if (db.hr.leaves.some(l => l.memberId === i.memberId && (l.status === "pending" || l.status === "approved") && l.from <= i.to && l.to >= i.from)) return no("duplicate", "This overlaps another leave request");
  if (t.paid) {
    const bal = leaveBalance(db, i.memberId, i.from.slice(0, 4)).find(b => b.type.id === t.id)!;
    if (days > bal.left - bal.pending) return no("limit_reached", `Only ${Math.max(0, bal.left - bal.pending)} days of ${t.name.toLowerCase()} left this year`);
  }
  return { problem: null, days, type: t };
}
export function checkDecision(status: LeaveStatus, decision: "approved" | "rejected" | "cancelled", note: string): Problem {
  if (decision === "cancelled" ? status === "rejected" || status === "cancelled" : status !== "pending") return bad("state", "This request was already decided");
  return decision === "rejected" && !note.trim() ? bad("invalid", "Say why it's rejected") : null;
}

// ── advances ─────────────────────────────────────────────────────────────────────
export const advanceLeft = (a: Pick<SalaryAdvance, "amount" | "recovered" | "cancelledAt">) => (a.cancelledAt ? 0 : a.amount - a.recovered);
export function checkAdvance(i: { amount: number; perMonth: number }, baseSalary: number): Problem {
  if (!(i.amount > 0)) return bad("invalid", "Enter the advance amount");
  if (!(i.perMonth > 0) || i.perMonth > i.amount) return bad("invalid", "The monthly cut must be more than zero and no more than the advance");
  if (baseSalary > 0 && i.perMonth > baseSalary) return bad("invalid", "The monthly cut can't be more than the salary");
  return null;
}

// ── payroll ──────────────────────────────────────────────────────────────────────
const round = Math.round;
const total = (xs: { amount: number }[]) => xs.reduce((n, x) => n + x.amount, 0);
/** One person's pay for a month: base + allowances + meals + overtime − absence, late and advance cuts. */
export function computeLine(db: Hr, m: { id: string; name: string }, month: string, today: DayKey, adjustment = 0, adjustmentNote?: string): PayLine {
  const s = db.hr.settings;
  const p = db.hr.profiles.find(x => x.memberId === m.id);
  const base = p?.baseSalary ?? 0;
  const sm = monthSummary(db, m.id, month, today);
  const dayRate = sm.workDays ? base / sm.workDays : 0;
  const hourRate = dayRate / (shiftMinutes(s) / 60);
  const worked = sm.present + sm.late + sm.halfDays * 0.5;
  const earnings: PayItem[] = [{ label: "Basic salary", amount: base, kind: "basic" }];
  for (const a of p?.allowances ?? []) earnings.push({ label: a.name, amount: round(a.per === "month" ? a.amount : a.amount * worked), kind: "allowance" });
  if (p?.mealEligible !== false && s.mealPerDay > 0 && sm.worked > 0) earnings.push({ label: `Meal allowance (${sm.worked} days)`, amount: s.mealPerDay * sm.worked, kind: "meal", n: sm.worked });
  if (s.overtime.enabled && sm.overtimeHours > 0) earnings.push({ label: `Overtime (${sm.overtimeHours} h)`, amount: round(hourRate * s.overtime.multiplier * sm.overtimeHours), kind: "overtime", n: sm.overtimeHours });
  for (const c of db.hr.commissions ?? []) if (c.memberId === m.id && c.amount > 0) earnings.push({ label: `Sales commission (${c.month})`, amount: c.amount, kind: "commission", n: Number(c.month.replace("-", "")) });
  if (adjustment > 0) earnings.push({ label: adjustmentNote || "Bonus", amount: adjustment, kind: "bonus" });
  const deductions: PayItem[] = [];
  // Somebody who started in the middle of the month is paid from the day they started.
  const before = p?.joinDate?.startsWith(month) ? daysOfMonth(month).filter(d => d < p.joinDate! && isWorkDay(s, d)).length : 0;
  if (before > 0) deductions.push({ label: `Before joining (${before} day${before > 1 ? "s" : ""})`, amount: round(dayRate * before), kind: "joined", n: before });
  const missed = sm.absent + sm.unpaidLeave + sm.halfDays * 0.5;
  if (s.deductAbsence && missed > 0) deductions.push({ label: `Absent / unpaid (${missed} days)`, amount: round(dayRate * missed), kind: "absence", n: missed });
  const lateCuts = s.lateDaysPerDeduction > 0 ? Math.floor(sm.late / s.lateDaysPerDeduction) : 0;
  if (lateCuts > 0) deductions.push({ label: `Late ${sm.late} times (${lateCuts} day${lateCuts > 1 ? "s" : ""})`, amount: round(dayRate * lateCuts), kind: "late", n: sm.late });
  if (adjustment < 0) deductions.push({ label: adjustmentNote || "Deduction", amount: -adjustment, kind: "deduction" });
  const gross = total(earnings);
  // advances are cut last, and never take the pay below zero
  let room = Math.max(0, gross - total(deductions));
  const advanceRecovery: PayLine["advanceRecovery"] = [];
  for (const a of db.hr.advances.filter(x => x.memberId === m.id && advanceLeft(x) > 0).sort((x, y) => x.at.localeCompare(y.at))) {
    const amt = Math.min(a.perMonth, advanceLeft(a), room);
    if (amt <= 0) break;
    advanceRecovery.push({ advanceId: a.id, amount: amt });
    room -= amt;
  }
  if (advanceRecovery.length) deductions.push({ label: "Advance repayment", amount: total(advanceRecovery), kind: "advance" });
  return {
    memberId: m.id, name: m.name, designation: p?.designation, base, workDays: sm.workDays, present: sm.present, late: sm.late, halfDays: sm.halfDays,
    absent: sm.absent, paidLeave: sm.paidLeave, unpaidLeave: sm.unpaidLeave, overtimeHours: sm.overtimeHours, earnings, deductions, adjustment,
    adjustmentNote, gross, net: Math.max(0, gross - total(deductions)), advanceRecovery,
  };
}
export function checkPayrollMonth(month: string, today: DayKey, taken: string[]): Problem {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return bad("invalid", "Pick a month");
  if (month > today.slice(0, 7)) return bad("invalid", "You can't run payroll for a future month");
  return taken.includes(month) ? bad("duplicate", "There's already a payroll for this month") : null;
}
