import { isDeepStrictEqual } from "node:util";
import { Inject, Injectable } from "@nestjs/common";
import type { AdvanceInput, PayrollAdjust, PayrollPay } from "@devengine/contracts/hr";
import { checkAdvance, checkPayrollMonth, computeLine, dayKey, type HrState, type PayLine, type PayrollRun } from "@devengine/core/hr";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextDocNumber } from "../../db/doc-number.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { lockSession, takeFromDrawer } from "../cash/sessions.js";
import { categoryFor } from "../money/categories.js";
import { commissionsOf } from "../targets/commission.js";
import { People } from "../tenancy/people.js";
import { assertBranches, auditAs, type Who } from "../tenancy/who.js";
import { findRuns, linesOf, loadHr, lockHr, must, runView, runsPay, staffRows, type RunRow } from "./hr-data.js";

const SALARIES = { icon: "employees", nameEn: "Salaries", nameBn: "বেতন" };
type PaidFrom = { branchId: string; method: string; sessionId?: string };

/**
 * Salary advances and the monthly payroll: draft → final → paid. A draft can be recalculated; a final one never changes.
 * Paying writes one expense per person and the advance repayments in the same transaction.
 */
@Injectable()
export class PayrollService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(People) private readonly people: People) {}

  // ── advances ──────────────────────────────────────────────────────────────────────────
  giveAdvance(who: Who, i: AdvanceInput): Promise<{ id: string }> {
    this.mayPay(who);
    return this.db.run(async (tx) => {
      await lockHr(tx, who.tenantId);
      const m = (await staffRows(tx)).find((x) => x.id === i.memberId);
      if (!m || m.status !== "active") throw new AppError("not_found", "Staff member not found.");
      if (m.id === who.memberId) throw new AppError("forbidden", "Somebody else has to give you an advance.", { reason: "self" });
      const pay = await tx.staffPay.findFirst({ where: { memberId: m.id }, select: { baseSalary: true } });
      must(checkAdvance(i, Number(pay?.baseSalary ?? 0)));
      const [expenseId] = await this.spend(tx, who, i, [{ amount: i.amount, note: "Salary advance" }]);
      const row = await tx.salaryAdvance.create({ data: { id: newId(), tenantId: who.tenantId, memberId: m.id, amount: BigInt(i.amount), perMonth: BigInt(i.perMonth), note: i.note ?? null, expenseId, byId: who.userId, byName: who.name } });
      await auditAs(tx, who, "hr.advance", `member:${m.id}`, { advance: row.id, method: i.method, drawer: !!i.sessionId });
      return { id: row.id };
    });
  }

  /** Given by mistake, or handed back. Its expense goes too, unless the drawer it came from is closed: that count is final. */
  cancelAdvance(who: Who, id: string): Promise<{ expenseVoided: boolean }> {
    this.mayPay(who);
    return this.db.run(async (tx) => {
      await lockHr(tx, who.tenantId);
      const a = await tx.salaryAdvance.findFirst({ where: { id }, include: { expense: true, repayments: { select: { id: true } } } });
      if (!a) throw new AppError("not_found", "Advance not found.");
      if (a.memberId === who.memberId) throw new AppError("forbidden", "Somebody else has to cancel your advance.", { reason: "self" });
      if (a.cancelledAt) throw new AppError("version_conflict", "This advance is already cancelled.");
      const waiting = (await findRuns(tx, { status: "final" })).some((r) => linesOf(r).some((l) => l.advanceRecovery.some((x) => x.advanceId === id)));
      if (a.repayments.length || waiting) throw new AppError("validation_failed", "Part of this advance was already taken from a salary.", { reason: "recovered" });
      const open = !a.expense.sessionId || (await lockSession(tx, a.expense.sessionId, "share")).status === "open";
      const now = new Date();
      await tx.salaryAdvance.update({ where: { id }, data: { cancelledAt: now, cancelledBy: who.name } });
      if (open) await tx.expense.updateMany({ where: { id: a.expenseId, voidedAt: null }, data: { voidedAt: now, voidReason: "Salary advance cancelled", voidedBy: who.name } });
      await auditAs(tx, who, "hr.advance_cancel", `member:${a.memberId}`, { advance: id, expenseVoided: open });
      return { expenseVoided: open };
    });
  }

  // ── payroll ───────────────────────────────────────────────────────────────────────────
  async create(who: Who, month: string): Promise<PayrollRun> {
    this.mayPay(who);
    const names = await this.names();
    return this.db.run(async (tx) => {
      await lockHr(tx, who.tenantId);
      must(checkPayrollMonth(month, dayKey(new Date()), (await tx.payrollRun.findMany({ select: { month: true } })).map((r) => r.month)));
      const lines = await this.lines(tx, who, month, names, []);
      if (!lines.length) throw new AppError("validation_failed", "Set a salary for at least one staff member first.", { reason: "no_salaries" });
      const id = newId(), number = await nextDocNumber(tx, who.tenantId, "payroll");
      await tx.payrollRun.create({ data: { id, tenantId: who.tenantId, number, month, byName: who.name } });
      await this.write(tx, who, id, lines);
      await auditAs(tx, who, "hr.payroll_create", `payroll:${id}`, { number, month, people: lines.length });
      return this.one(tx, id);
    });
  }

  /** From today's attendance and salaries again, with people added since. Bonuses and deductions stay. */
  async recalculate(who: Who, id: string): Promise<PayrollRun> {
    this.mayPay(who);
    const names = await this.names();
    return this.db.run(async (tx) => {
      const run = await this.draft(tx, who, id);
      await this.write(tx, who, id, await this.lines(tx, who, run.month, names, linesOf(run), id));
      await auditAs(tx, who, "hr.payroll_recalculate", `payroll:${id}`, { number: run.number });
      return this.one(tx, id);
    });
  }

  async adjust(who: Who, id: string, i: PayrollAdjust): Promise<PayrollRun> {
    this.mayPay(who);
    if (i.adjustment !== 0 && !i.note) throw new AppError("validation_failed", "Say what the bonus or deduction is for.", [{ path: "note", message: "required" }]);
    if (i.memberId === who.memberId) throw new AppError("forbidden", "Somebody else has to change your pay.", { reason: "self" });
    const names = await this.names();
    return this.db.run(async (tx) => {
      const run = await this.draft(tx, who, id), old = linesOf(run);
      if (!old.some((l) => l.memberId === i.memberId)) throw new AppError("not_found", "This person isn't on this payroll.");
      const next = old.map((l) => (l.memberId === i.memberId ? { ...l, adjustment: i.adjustment, adjustmentNote: i.adjustment ? i.note : undefined } : l));
      await this.write(tx, who, id, await this.lines(tx, who, run.month, names, next, id));
      await auditAs(tx, who, "hr.payroll_adjust", `payroll:${id}`, { number: run.number, member: i.memberId });
      return this.one(tx, id);
    });
  }

  /** What was shown is what becomes final: when attendance, salaries or advances changed since, the draft is recalculated first. */
  async finalise(who: Who, id: string): Promise<PayrollRun> {
    this.mayPay(who);
    const names = await this.names();
    return this.db.run(async (tx) => {
      const run = await this.draft(tx, who, id), shown = linesOf(run);
      const plain = (ls: PayLine[]) => JSON.parse(JSON.stringify(ls.map(({ expenseId: _, ...l }) => l))) as unknown;
      if (!isDeepStrictEqual(plain(shown), plain(await this.lines(tx, who, run.month, names, shown, id)))) {
        throw new AppError("version_conflict", "Attendance, salaries or advances changed since this was calculated. Recalculate it, check it, and finalise again.", { reason: "stale" });
      }
      await tx.payrollRun.update({ where: { id }, data: { status: "final", finalizedAt: new Date() } });
      await auditAs(tx, who, "hr.payroll_final", `payroll:${id}`, { number: run.number, month: run.month });
      return this.one(tx, id);
    });
  }

  remove(who: Who, id: string): Promise<void> {
    this.mayPay(who);
    return this.db.run(async (tx) => {
      const run = await this.draft(tx, who, id);
      await tx.payrollLine.deleteMany({ where: { runId: id } });
      await tx.payrollRun.delete({ where: { id } });
      await auditAs(tx, who, "hr.payroll_delete", `payroll:${id}`, { number: run.number, month: run.month });
    });
  }

  pay(who: Who, id: string, i: PayrollPay): Promise<PayrollRun> {
    this.mayPay(who);
    return this.db.run(async (tx) => {
      await lockHr(tx, who.tenantId);
      const run = await this.row(tx, id);
      if (run.status !== "final") throw new AppError("validation_failed", run.status === "paid" ? "This payroll is already paid." : "Finalise the payroll before paying it.", { reason: run.status === "paid" ? "already_paid" : "not_final" });
      const lines = linesOf(run), paid = lines.filter((l) => l.net > 0);
      const expenses = await this.spend(tx, who, i, paid.map((l) => ({ amount: l.net, note: `Salary ${run.month} (${run.number})` })));
      for (const [n, l] of paid.entries()) await tx.payrollLine.update({ where: { tenantId_runId_memberId: { tenantId: who.tenantId, runId: id, memberId: l.memberId } }, data: { expenseId: expenses[n] } });
      const back = lines.flatMap((l) => l.advanceRecovery);
      if (back.length) await tx.advanceRepayment.createMany({ data: back.map((x) => ({ id: newId(), tenantId: who.tenantId, advanceId: x.advanceId, runId: id, amount: BigInt(x.amount) })) });
      await tx.payrollRun.update({ where: { id }, data: { status: "paid", paidAt: new Date(), paidBy: who.name, method: i.method } });
      await auditAs(tx, who, "hr.payroll_paid", `payroll:${id}`, { number: run.number, month: run.month, people: paid.length, method: i.method, drawer: !!i.sessionId });
      return this.one(tx, id);
    }, { timeout: 60_000 });
  }

  // ── parts ─────────────────────────────────────────────────────────────────────────────
  private mayPay(who: Who): void {
    if (!runsPay(who)) throw new AppError("forbidden", "Salaries are for people who work at every branch.", { reason: "branch_scope" });
  }
  private async names(): Promise<Map<string, string>> {
    return this.people.names((await this.db.run(staffRows)).map((r) => r.userId));
  }
  private async row(tx: Tx, id: string): Promise<RunRow> {
    const [run] = await findRuns(tx, { id }, 1);
    if (!run) throw new AppError("not_found", "Payroll not found.");
    return run;
  }
  private async one(tx: Tx, id: string): Promise<PayrollRun> {
    return runView(await this.row(tx, id));
  }
  private async draft(tx: Tx, who: Who, id: string): Promise<RunRow> {
    await lockHr(tx, who.tenantId);
    const run = await this.row(tx, id);
    if (run.status !== "draft") throw new AppError("validation_failed", "This payroll is finalised; it can't change.", { reason: "not_draft" });
    return run;
  }

  /** Everybody with a salary or a commission: who works here now, who already was on the draft, and who left but worked in that month. */
  private async lines(tx: Tx, who: Who, month: string, names: Map<string, string>, old: PayLine[], runId?: string): Promise<PayLine[]> {
    const members = await staffRows(tx), hr = await loadHr(tx, who.tenantId, { month, members, payroll: true, exceptRun: runId });
    if (who.has("staff.targets")) hr.hr.commissions = await this.commissions(tx, month, members, runId);
    const earned = new Set(hr.hr.commissions?.map((c) => c.memberId));
    const before = new Map(old.map((l) => [l.memberId, l])), today = dayKey(new Date());
    // Here for their commission only: no salary set, or they left before this month. No basic salary and no meals then.
    for (const m of members.filter((x) => earned.has(x.id))) {
      const p = hr.hr.profiles.find((x) => x.memberId === m.id), gone = m.status !== "active" && !((before.get(m.id)?.base ?? 0) > 0) && !hr.hr.attendance.some((a) => a.memberId === m.id && a.date.startsWith(month));
      if (!p || !p.baseSalary || gone) hr.hr.profiles = [...hr.hr.profiles.filter((x) => x !== p), { memberId: m.id, designation: p?.designation, baseSalary: 0, allowances: [], mealEligible: false, payMethod: p?.payMethod ?? "cash", payAccount: p?.payAccount }];
    }
    return members
      .filter((m) => ((hr.hr.profiles.find((p) => p.memberId === m.id)?.baseSalary ?? 0) > 0 || earned.has(m.id)) && (earned.has(m.id) || m.status === "active" || before.has(m.id) || hr.hr.attendance.some((a) => a.memberId === m.id && a.date.startsWith(month))))
      .map((m) => computeLine(hr, { id: m.id, name: names.get(m.userId) ?? "" }, month, today, before.get(m.id)?.adjustment ?? 0, before.get(m.id)?.adjustmentNote))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  /**
   * A month's commission is paid when the month is over: until then more sales and returns come. So a payroll made during
   * its own month leaves it out, and the next one pays it, with what else of last month wasn't paid yet (an offline sale
   * that came in late). What other payrolls already pay for a month is taken off, so it's never paid twice.
   */
  private async commissions(tx: Tx, month: string, members: { id: string; userId: string }[], runId?: string): Promise<NonNullable<HrState["commissions"]>> {
    const other = await findRuns(tx, runId ? { id: { not: runId } } : {}), last = dayKey(new Date(Date.parse(`${month}-01T00:00:00Z`) - 86_400_000)).slice(0, 7), out: NonNullable<HrState["commissions"]> = [];
    const due = [...(other.some((r) => r.month === last && r.status !== "draft") ? [last] : []), month].filter((m) => m < dayKey(new Date()).slice(0, 7));
    for (const m of due) {
      const n = Number(m.replace("-", "")), all = other.flatMap(linesOf);
      for (const [memberId, amount] of await commissionsOf(tx, m, members)) {
        const left = amount - all.filter((l) => l.memberId === memberId).flatMap((l) => l.earnings).reduce((s, e) => s + (e.kind === "commission" && e.n === n ? e.amount : 0), 0);
        if (left > 0) out.push({ memberId, month: m, amount: left });
      }
    }
    return out;
  }
  private async write(tx: Tx, who: Who, runId: string, lines: PayLine[]): Promise<void> {
    await tx.payrollLine.deleteMany({ where: { runId } });
    await tx.payrollLine.createMany({
      data: lines.map((l) => ({ tenantId: who.tenantId, runId, memberId: l.memberId, adjustment: BigInt(l.adjustment), adjustmentNote: l.adjustmentNote ?? null, gross: BigInt(l.gross), net: BigInt(l.net), data: JSON.parse(JSON.stringify(l)) as JsonInput })),
    });
  }

  /**
   * Money that left the shop, as expenses of the "Salaries" category. They say what it was, not for whom: people who see
   * expenses don't all see salaries.
   */
  private async spend(tx: Tx, who: Who, from: PaidFrom, items: { amount: number; note: string }[]): Promise<string[]> {
    if (from.sessionId && from.method !== "cash") throw new AppError("validation_failed", "Only cash comes out of the drawer.", [{ path: "sessionId", message: "cash only" }]);
    await assertBranches(tx, who, [from.branchId]);
    if (!items.length) return [];
    if (from.sessionId && (await takeFromDrawer(tx, who, from.sessionId, items.reduce((n, x) => n + x.amount, 0))).branch_id !== from.branchId) throw new AppError("validation_failed", "That register is at another branch.", [{ path: "sessionId", message: "branch" }]);
    const categoryId = await categoryFor(tx, who.tenantId, SALARIES), ids: string[] = [];
    for (const x of items) {
      const id = newId();
      await tx.expense.create({ data: { id, tenantId: who.tenantId, number: await nextDocNumber(tx, who.tenantId, "expense"), branchId: from.branchId, categoryId, amount: BigInt(x.amount), method: from.method, sessionId: from.sessionId ?? null, note: x.note, byId: who.userId, byName: who.name } });
      ids.push(id);
    }
    return ids;
  }
}
