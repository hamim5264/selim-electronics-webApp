import type { HrView } from "@devengine/contracts/hr";
import { addDays, dayKey, daysOfMonth, type Attendance, type DayKey, type Hr, type HrState, type LeaveRequest, type PayLine, type PayProfile, type PayrollRun, type Problem, type SalaryAdvance } from "@devengine/core/hr";
import type { ErrorCode } from "@devengine/contracts/errors";
import { AppError } from "../../common/errors/app-error.js";
import type { Tx } from "../../db/tenant-db.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import type { Who } from "../tenancy/who.js";
import type { Person } from "../tenancy/people.js";

/** Attendance, leave and pay of one shop change one at a time: balances, locked months and payroll are read and written together. */
export const lockHr = async (tx: Tx, tenantId: string): Promise<void> => void (await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`hr:${tenantId}`}, 0))::text`);

const CODE: Record<NonNullable<Problem>["code"], ErrorCode> = { invalid: "validation_failed", duplicate: "already_exists", limit_reached: "validation_failed", state: "validation_failed" };
/** A rule of @devengine/core said no. */
export function must(p: Problem): void {
  if (p) throw new AppError(CODE[p.code], p.msg, { reason: p.code });
}

export const toDate = (d: DayKey): Date => new Date(`${d}T00:00:00Z`);
export const toDay = (d: Date): DayKey => d.toISOString().slice(0, 10);

type DayRow = NonNullable<Awaited<ReturnType<Tx["attendanceDay"]["findFirst"]>>>;
export const attendanceView = (a: DayRow): Attendance => ({
  id: a.id, memberId: a.memberId, date: toDay(a.day), in: a.inAt?.toISOString() ?? null, out: a.outAt?.toISOString() ?? null, status: a.status as Attendance["status"], note: a.note ?? undefined, by: a.byName, editedBy: a.editedBy ?? undefined,
});
type LeaveRow = NonNullable<Awaited<ReturnType<Tx["leaveRequest"]["findFirst"]>>>;
export const leaveView = (l: LeaveRow): LeaveRequest => ({
  id: l.id, memberId: l.memberId, typeId: l.typeId, from: toDay(l.fromDay), to: toDay(l.toDay), days: l.days, reason: l.reason, status: l.status as LeaveRequest["status"], at: l.at.toISOString(), by: l.byName,
  decidedBy: l.decidedBy ?? undefined, decidedAt: l.decidedAt?.toISOString(), decisionNote: l.decisionNote ?? undefined,
});
type PayRow = NonNullable<Awaited<ReturnType<Tx["staffPay"]["findFirst"]>>>;
const profileView = (p: PayRow): PayProfile => ({
  memberId: p.memberId, designation: p.designation ?? undefined, joinDate: p.joinDate ? toDay(p.joinDate) : undefined, baseSalary: Number(p.baseSalary), allowances: p.allowances as PayProfile["allowances"], mealEligible: p.mealEligible,
  payMethod: p.payMethod as PayProfile["payMethod"], payAccount: p.payAccount ?? undefined,
});
const findAdvances = (tx: Tx, where: object) => tx.salaryAdvance.findMany({ where, include: { repayments: { select: { amount: true } } }, orderBy: { id: "desc" } });
const advanceView = (a: Awaited<ReturnType<typeof findAdvances>>[number]): SalaryAdvance => ({
  id: a.id, memberId: a.memberId, amount: Number(a.amount), perMonth: Number(a.perMonth), recovered: a.repayments.reduce((n, r) => n + Number(r.amount), 0), note: a.note ?? undefined, at: a.at.toISOString(), by: a.byName, expenseId: a.expenseId, cancelledAt: a.cancelledAt?.toISOString() ?? null,
});
export const findRuns = (tx: Tx, where: object, take = 60) => tx.payrollRun.findMany({ where, include: { lines: true }, orderBy: { month: "desc" }, take });
export type RunRow = Awaited<ReturnType<typeof findRuns>>[number];
export const linesOf = (r: RunRow): PayLine[] => r.lines.map((l) => ({ ...(l.data as unknown as PayLine), expenseId: l.expenseId })).sort((a, b) => a.name.localeCompare(b.name));
export const runView = (r: RunRow, only?: string): PayrollRun => ({
  id: r.id, number: r.number, month: r.month, status: r.status as PayrollRun["status"], lines: linesOf(r).filter((l) => !only || l.memberId === only), createdAt: r.createdAt.toISOString(), by: r.byName, finalizedAt: r.finalizedAt?.toISOString(), paidAt: r.paidAt?.toISOString(), paidBy: r.paidBy ?? undefined,
  method: (r.method as PayrollRun["method"]) ?? undefined,
});

/** A month whose payroll is final: its days and leave can't change any more. */
export async function closedMonths(tx: Tx): Promise<Set<string>> {
  return new Set((await tx.payrollRun.findMany({ where: { status: { not: "draft" } }, select: { month: true } })).map((r) => r.month));
}
export async function assertOpen(tx: Tx, days: DayKey[]): Promise<void> {
  const closed = await closedMonths(tx), month = days.map((d) => d.slice(0, 7)).find((m) => closed.has(m));
  if (month) throw new AppError("validation_failed", `The payroll of ${month} is final, so its days can't change any more.`, { reason: "month_closed", month });
}

/** The people of the attendance sheet: everybody but the owner. */
export const staffRows = (tx: Tx) => tx.tenantMember.findMany({ where: { isOwner: false }, select: { id: true, userId: true, roleId: true, status: true, branchIds: true, createdAt: true }, orderBy: { createdAt: "asc" } });
export type StaffRow = Awaited<ReturnType<typeof staffRows>>[number];
/** Somebody who is limited to some branches sees people who work there or everywhere. */
export const near = (who: Who, m: Pick<StaffRow, "branchIds">): boolean => !who.branchIds || !m.branchIds.length || m.branchIds.some((b) => who.branchIds!.includes(b));
/** Salaries are for the whole shop, so only for people who work at every branch. */
export const runsPay = (who: Who): boolean => who.can("hr.payroll.manage") && !who.branchIds;

/**
 * What the rules in @devengine/core need for these people and this month. With `payroll` also salaries and advances, where
 * a final payroll that isn't paid yet already counts as paid back: two payrolls can't both take the last instalment.
 */
export async function loadHr(tx: Tx, tenantId: string, o: { month: string; members: StaffRow[]; payroll?: boolean; exceptRun?: string; now?: Date }): Promise<Hr> {
  const ids = o.members.map((m) => m.id), days = daysOfMonth(o.month), where = { memberId: { in: ids } };
  const today = dayKey(o.now ?? new Date()), years = [o.month.slice(0, 4), today.slice(0, 4)].sort();
  const first = await tx.attendanceDay.aggregate({ _min: { day: true } });
  const attendance = await tx.attendanceDay.findMany({ where: { ...where, OR: [{ day: { gte: toDate(days[0]), lte: toDate(days[days.length - 1]) } }, { day: toDate(today) }] }, orderBy: [{ day: "desc" }, { id: "asc" }] });
  const leaves = await tx.leaveRequest.findMany({ where: { ...where, toDay: { gte: toDate(`${years[0]}-01-01`) }, fromDay: { lte: toDate(addDays(`${years[1]}-12-31`, 366)) } }, orderBy: { id: "desc" } });
  const hr: HrState = {
    settings: (await readSettings(tx, tenantId)).hr.value.hr, since: first._min.day ? toDay(first._min.day) : undefined, joined: Object.fromEntries(o.members.map((m) => [m.id, dayKey(m.createdAt)])),
    attendance: attendance.map(attendanceView), leaves: leaves.map(leaveView), profiles: [], advances: [], payroll: [],
  };
  if (o.payroll) {
    hr.profiles = (await tx.staffPay.findMany({ where })).map(profileView);
    hr.advances = (await findAdvances(tx, where)).map(advanceView);
    const waiting = new Map<string, number>();
    for (const r of await findRuns(tx, { status: "final", ...(o.exceptRun ? { id: { not: o.exceptRun } } : {}) })) for (const x of linesOf(r).flatMap((l) => l.advanceRecovery)) waiting.set(x.advanceId, (waiting.get(x.advanceId) ?? 0) + x.amount);
    for (const a of hr.advances) a.recovered += waiting.get(a.id) ?? 0;
  }
  return { hr };
}

/** The HR screens of one month, with only what this person may see. */
export async function hrView(tx: Tx, who: Who, month: string, people: Map<string, Person>, all: StaffRow[]): Promise<HrView> {
  const pay = runsPay(who), everyone = who.can("hr.view") || pay;
  const seen = all.filter((m) => m.id === who.memberId || (everyone && near(who, m)));
  const { hr } = await loadHr(tx, who.tenantId, { month, members: seen });
  const paidFor = pay ? seen.map((m) => m.id) : [who.memberId].filter(Boolean);
  const runs = await findRuns(tx, pay ? {} : { status: { not: "draft" }, lines: { some: { memberId: { in: paidFor } } } });
  const advances = (await findAdvances(tx, { memberId: { in: paidFor } })).map(advanceView);
  // Somebody who left stays on the sheet of the months they worked, and while they owe something.
  const busy = new Set([...hr.attendance.map((a) => a.memberId), ...advances.map((a) => a.memberId)]);
  return {
    settings: hr.settings, since: hr.since ?? null, joined: hr.joined!, people: seen.filter((m) => m.status === "active" || busy.has(m.id)).map((m) => ({ id: m.id, userId: m.userId, name: people.get(m.userId)?.name ?? "", avatar: people.get(m.userId)?.avatar ?? null, roleId: m.roleId, left: m.status !== "active" })),
    month, attendance: hr.attendance, leaves: hr.leaves, profiles: (await tx.staffPay.findMany({ where: { memberId: { in: paidFor } } })).map(profileView), advances, payroll: runs.map((r) => runView(r, pay ? undefined : who.memberId)), locked: (await closedMonths(tx)).has(month),
  };
}
