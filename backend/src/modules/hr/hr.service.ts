import { Inject, Injectable } from "@nestjs/common";
import type { AttendanceInput, ClockDone, ClockInput, HrView, LeaveDecision, LeaveInput, PayProfileInput } from "@devengine/contracts/hr";
import { checkDecision, checkLeave, checkPayProfile, clockStep, dayKey, daysBetween, editDay, isWorkDay, type Attendance, type LeaveRequest } from "@devengine/core/hr";
import { leaveNotice } from "@devengine/core/notices";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { TenantDb, afterCommit, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { AccessService } from "../access/access.service.js";
import { Live } from "../live/live.module.js";
import { Notices } from "../notices/notices.service.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { People } from "../tenancy/people.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { assertOpen, attendanceView, hrView, leaveView, loadHr, lockHr, must, near, runsPay, staffRows, toDate, type StaffRow } from "./hr-data.js";

/** Attendance, leave and salaries of the people at a shop. The rules are in @devengine/core/hr, the same as the web app's. */
@Injectable()
export class HrService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(People) private readonly people: People, @Inject(AccessService) private readonly access: AccessService, @Inject(Notices) private readonly notices: Notices, @Inject(Live) private readonly live: Live) {}

  /** Open pages of that person and of who sees the team load it again. */
  private changed(tx: Tx, who: Who, memberId: string): void {
    afterCommit(tx, () => this.live.tell(who.tenantId, { type: "hr.changed", id: memberId, branchId: null }));
  }

  async view(who: Who, month = dayKey(new Date()).slice(0, 7)): Promise<HrView> {
    const rows = await this.db.run(staffRows);
    const people = await this.people.find(rows.map((r) => r.userId));
    return this.db.run((tx) => hrView(tx, who, month, people, rows));
  }

  // ── attendance ────────────────────────────────────────────────────────────────────────
  clockMe(who: Who): Promise<ClockDone> {
    if (!who.memberId) throw new AppError("forbidden", "Support can't do this.", { reason: "support_not_allowed" });
    return this.clock(who, who.memberId, who.name);
  }
  /** A shared screen at the counter: the person types their own PIN. */
  async clockByPin(who: Who, i: ClockInput): Promise<ClockDone> {
    const m = await this.access.checkPin(who.tenantId, i.memberId, i.pin, `clock:${who.userId}`);
    return this.clock({ ...who, userId: m.userId, kind: "member" }, m.id, (await this.people.names([m.userId])).get(m.userId) ?? "");
  }

  private clock(who: Who, memberId: string, name: string): Promise<ClockDone> {
    return this.db.run(async (tx) => {
      await lockHr(tx, who.tenantId);
      await this.person(tx, memberId);
      const now = new Date(), today = dayKey(now);
      const row = await tx.attendanceDay.findFirst({ where: { memberId, day: toDate(today) } });
      const onLeave = !row && (await tx.leaveRequest.count({ where: { memberId, status: "approved", fromDay: { lte: toDate(today) }, toDay: { gte: toDate(today) } } })) > 0;
      const settings = (await readSettings(tx, who.tenantId)).hr.value.hr;
      const r = clockStep(settings, row ? attendanceView(row) : onLeave && isWorkDay(settings, today) ? { status: "leave" } : null, now);
      if (r.problem) return must(r.problem) as never;
      const data = { inAt: new Date(r.next.in), outAt: r.next.out ? new Date(r.next.out) : null, status: r.next.status };
      const saved = row ? await tx.attendanceDay.update({ where: { id: row.id }, data }) : await tx.attendanceDay.create({ data: { id: newId(), tenantId: who.tenantId, memberId, day: toDate(today), byName: name, ...data } });
      await auditAs(tx, who, r.action === "in" ? "hr.clock_in" : "hr.clock_out", `member:${memberId}`, r.next.status === "late" && r.action === "in" ? { late: true } : {});
      this.changed(tx, who, memberId);
      return { action: r.action, record: attendanceView(saved), name };
    });
  }

  /** A forgotten clock-in, an absence, a half day. Every change is kept with what was there before. */
  edit(who: Who, i: AttendanceInput): Promise<Attendance | null> {
    return this.db.run(async (tx) => {
      await lockHr(tx, who.tenantId);
      await this.another(tx, who, i.memberId, "You can't correct your own attendance. Ask the owner.", true);
      await assertOpen(tx, [i.date]);
      const row = await tx.attendanceDay.findFirst({ where: { memberId: i.memberId, day: toDate(i.date) } });
      const before = row ? attendanceView(row) : null;
      const onLeave = !row && isWorkDay((await readSettings(tx, who.tenantId)).hr.value.hr, i.date) && (await tx.leaveRequest.count({ where: { memberId: i.memberId, status: "approved", fromDay: { lte: toDate(i.date) }, toDay: { gte: toDate(i.date) } } })) > 0;
      const r = editDay(before ?? (onLeave ? { status: "leave" } : null), i, new Date());
      if (r.problem) return must(r.problem) as never;
      if (!r.next && !row) return null;
      let after: Attendance | null = null;
      if (!r.next) await tx.attendanceDay.deleteMany({ where: { id: row!.id } });
      else {
        const data = { inAt: r.next.in ? new Date(r.next.in) : null, outAt: r.next.out ? new Date(r.next.out) : null, status: r.next.status, note: r.next.note ?? null, editedBy: who.name };
        after = attendanceView(row ? await tx.attendanceDay.update({ where: { id: row.id }, data }) : await tx.attendanceDay.create({ data: { id: newId(), tenantId: who.tenantId, memberId: i.memberId, day: toDate(i.date), byName: who.name, ...data } }));
      }
      await this.correction(tx, who, i.memberId, i.date, before, after);
      await auditAs(tx, who, "hr.attendance_edit", `member:${i.memberId}`, { day: i.date, to: i.status });
      this.changed(tx, who, i.memberId);
      return after;
    });
  }
  private async correction(tx: Tx, who: Who, memberId: string, day: string, before: Attendance | null, after: Attendance | null): Promise<void> {
    await tx.attendanceCorrection.create({ data: { id: newId(), tenantId: who.tenantId, memberId, day: toDate(day), before: (before ?? undefined) as JsonInput | undefined, after: (after ?? undefined) as JsonInput | undefined, byId: who.userId, byName: who.name } });
  }

  // ── leave ─────────────────────────────────────────────────────────────────────────────
  /** For oneself: a request. For somebody else, by a person who may approve leave: approved right away. */
  async askLeave(who: Who, i: LeaveInput): Promise<LeaveRequest> {
    const memberId = i.memberId ?? who.memberId, own = memberId === who.memberId;
    if (!memberId) throw new AppError("forbidden", "Support can't do this.", { reason: "support_not_allowed" });
    if (!own && !who.can("hr.leave.approve")) throw new AppError("forbidden", "Your role doesn't allow this.", { permission: "hr.leave.approve" });
    return this.db.run(async (tx) => {
      await lockHr(tx, who.tenantId);
      const m = own ? await this.person(tx, memberId) : await this.another(tx, who, memberId, "");
      const hr = await this.leavesOf(tx, who, m);
      const r = checkLeave(hr, { ...i, memberId });
      if (r.problem) return must(r.problem) as never;
      if (!own) await this.freeDays(tx, who, { memberId, from: i.from, to: i.to });
      const now = new Date();
      const row = await tx.leaveRequest.create({
        data: { id: newId(), tenantId: who.tenantId, memberId, typeId: i.typeId, fromDay: toDate(i.from), toDay: toDate(i.to), days: r.days, reason: i.reason, byName: who.name, at: now, ...(own ? {} : { status: "approved", decidedBy: who.name, decidedAt: now }) },
      });
      await auditAs(tx, who, own ? "hr.leave_request" : "hr.leave_approved", `member:${memberId}`, { type: i.typeId, from: i.from, to: i.to, days: r.days });
      if (own) await this.notices.raise(tx, who.tenantId, leaveNotice({ id: row.id, name: who.name, from: i.from, to: i.to, days: r.days, reason: i.reason }), { branchId: m.branchIds.length === 1 ? m.branchIds[0] : null });
      this.changed(tx, who, memberId);
      return leaveView(row);
    });
  }

  decide(who: Who, id: string, i: LeaveDecision): Promise<LeaveRequest> {
    return this.db.run(async (tx) => {
      await lockHr(tx, who.tenantId);
      const row = await tx.leaveRequest.findFirst({ where: { id } });
      const m = row && (await staffRows(tx)).find((x) => x.id === row.memberId);
      if (!row || !m || (row.memberId !== who.memberId && (!who.can("hr.leave.approve") || !near(who, m)))) throw new AppError("not_found", "Leave request not found.");
      const l = leaveView(row);
      // Nobody decides on their own leave; taking back a request that nobody answered yet is fine.
      if (row.memberId === who.memberId && !(i.decision === "cancelled" && l.status === "pending")) throw new AppError("forbidden", "Somebody else has to decide on your leave.", { reason: "self" });
      must(checkDecision(l.status, i.decision, i.note));
      if (i.decision === "approved") {
        // Holidays may have been added, and other leave approved, since it was asked for.
        const hr = await this.leavesOf(tx, who, m);
        hr.hr.leaves = hr.hr.leaves.filter((x) => x.id !== id);
        const r = checkLeave(hr, l);
        if (r.problem) return must(r.problem) as never;
        await tx.leaveRequest.update({ where: { id }, data: { days: r.days } });
        await this.freeDays(tx, who, l);
      } else if (l.status === "approved") await assertOpen(tx, daysBetween(l.from, l.to));
      const saved = await tx.leaveRequest.update({ where: { id }, data: { status: i.decision, decidedBy: who.name, decidedAt: new Date(), decisionNote: i.note || null } });
      await auditAs(tx, who, `hr.leave_${i.decision}`, `member:${l.memberId}`, { from: l.from, to: l.to });
      this.changed(tx, who, l.memberId);
      return leaveView(saved);
    });
  }

  private async leavesOf(tx: Tx, who: Who, m: StaffRow) {
    const hr = await loadHr(tx, who.tenantId, { month: dayKey(new Date()).slice(0, 7), members: [m] });
    hr.hr.leaves = (await tx.leaveRequest.findMany({ where: { memberId: m.id, status: { in: ["pending", "approved"] } } })).map(leaveView);
    return hr;
  }
  /** Approved leave replaces what was marked on those days. */
  private async freeDays(tx: Tx, who: Who, l: { memberId: string; from: string; to: string }): Promise<void> {
    await assertOpen(tx, daysBetween(l.from, l.to));
    const where = { memberId: l.memberId, day: { gte: toDate(l.from), lte: toDate(l.to) } };
    for (const a of await tx.attendanceDay.findMany({ where })) await this.correction(tx, who, l.memberId, attendanceView(a).date, attendanceView(a), null);
    await tx.attendanceDay.deleteMany({ where });
  }

  // ── salaries ──────────────────────────────────────────────────────────────────────────
  savePay(who: Who, memberId: string, i: PayProfileInput): Promise<void> {
    if (!runsPay(who)) throw new AppError("forbidden", "Salaries are for people who work at every branch.", { reason: "branch_scope" });
    return this.db.run(async (tx) => {
      await lockHr(tx, who.tenantId);
      await this.another(tx, who, memberId, "You can't set your own salary. Ask the owner.", true);
      must(checkPayProfile({ memberId, ...i }, false));
      const { joinDate, baseSalary, ...rest } = i;
      const data = { ...rest, designation: i.designation ?? null, payAccount: i.payAccount ?? null, allowances: i.allowances as unknown as JsonInput, joinDate: joinDate ? toDate(joinDate) : null, baseSalary: BigInt(baseSalary) };
      const old = await tx.staffPay.findFirst({ where: { memberId }, select: { baseSalary: true } });
      await tx.staffPay.upsert({ where: { tenantId_memberId: { tenantId: who.tenantId, memberId } }, create: { tenantId: who.tenantId, memberId, ...data }, update: data });
      await auditAs(tx, who, "hr.salary", `member:${memberId}`, { changed: !old ? "new" : Number(old.baseSalary) !== baseSalary ? "salary" : "details" });
    });
  }

  // ── people ────────────────────────────────────────────────────────────────────────────
  /** `left`: somebody who stopped working here still gets their last days and salary put right. */
  private async person(tx: Tx, id: string, left = false): Promise<StaffRow> {
    const m = await tx.tenantMember.findFirst({ where: { id }, select: { isOwner: true, status: true } });
    if (!m) throw new AppError("not_found", "Staff member not found.");
    if (m.isOwner) throw new AppError("validation_failed", "The owner isn't on the attendance sheet.", { reason: "owner" });
    if (m.status !== "active" && !left) throw new AppError("validation_failed", "This person doesn't work here any more.", { reason: "deactivated" });
    return (await staffRows(tx)).find((x) => x.id === id)!;
  }
  private async another(tx: Tx, who: Who, id: string, ownMessage: string, left = false): Promise<StaffRow> {
    if (id === who.memberId) throw new AppError("forbidden", ownMessage || "You can't do this for yourself.", { reason: "self" });
    const m = await this.person(tx, id, left);
    if (!near(who, m)) throw new AppError("forbidden", "This person works at another branch.", { reason: "branch_scope" });
    return m;
  }
}
