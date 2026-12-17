import { Inject, Injectable } from "@nestjs/common";
import type { CashMoveInput, RegisterInput, RegisterView, SessionCloseInput, SessionOpenInput, SessionPage, SessionQuery, SessionView } from "@devengine/contracts/cash";
import { varianceNotice } from "@devengine/core/notices";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextBranchNumber } from "../../db/doc-number.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { bumpUsage } from "../../db/usage.js";
import { Notices } from "../notices/notices.service.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { cursorId } from "../stock/stock.service.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";
import { findSessions, lockSession, openSessionAt, sessionFigures, sessionView, takeFromDrawer } from "./sessions.js";

type RegisterRow = NonNullable<Awaited<ReturnType<Tx["register"]["findFirst"]>>>;
const registerView = (r: RegisterRow): RegisterView => ({ id: r.id, no: r.no, name: r.name, branchId: r.branchId, archivedAt: r.archivedAt?.toISOString() ?? null });

/** Counters, and the cash drawer from its counted float to its counted close. */
@Injectable()
export class CashService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(Notices) private readonly notices: Notices) {}

  // ── registers ─────────────────────────────────────────────────────────────────────────
  registers(): Promise<RegisterView[]> {
    return this.db.run(async (tx) => (await tx.register.findMany({ orderBy: { no: "asc" } })).map(registerView));
  }

  saveRegister(who: Who, i: RegisterInput, id?: string): Promise<RegisterView> {
    return this.db.run(async (tx) => {
      await assertBranches(tx, who, [i.branchId]);
      if (id) {
        const r = await this.register(tx, id);
        if (r.branchId !== i.branchId && (await openSessionAt(tx, id))) throw new AppError("validation_failed", "Close this register's session before moving it.");
        const row = await tx.register.update({ where: { id }, data: { name: i.name, branchId: i.branchId } });
        await auditAs(tx, who, "register.update", `register:${id}`, { name: i.name });
        return registerView(row);
      }
      await this.countOne(tx, who); // locks the counter row: numbers are given out one at a time
      const last = await tx.register.aggregate({ _max: { no: true } });
      const row = await tx.register.create({ data: { id: newId(), tenantId: who.tenantId, branchId: i.branchId, no: (last._max.no ?? 0) + 1, name: i.name } });
      await auditAs(tx, who, "register.create", `register:${row.id}`, { name: i.name });
      return registerView(row);
    });
  }

  archiveRegister(who: Who, id: string, archived: boolean): Promise<RegisterView> {
    return this.db.run(async (tx) => {
      await tx.$queryRaw`select id from registers where id = ${id}::uuid for update`;
      const r = await this.register(tx, id);
      if (!!r.archivedAt === archived) return registerView(r);
      if (archived && (await openSessionAt(tx, id))) throw new AppError("validation_failed", "Close this register's session first.");
      if (archived) await bumpUsage(tx, who.tenantId, "limit.registers", -1);
      else await this.countOne(tx, who);
      const row = await tx.register.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
      await auditAs(tx, who, archived ? "register.archive" : "register.restore", `register:${id}`);
      return registerView(row);
    });
  }

  private async register(tx: Tx, id: string): Promise<RegisterRow> {
    const r = await tx.register.findFirst({ where: { id } });
    if (!r) throw new AppError("not_found", "Register not found.");
    return r;
  }

  private async countOne(tx: Tx, who: Who): Promise<void> {
    const used = await bumpUsage(tx, who.tenantId, "limit.registers", 1);
    const max = who.max("limit.registers");
    if (max !== undefined && used > max) throw new AppError("limit_reached", `Your plan allows ${max} registers.`, { limit: "limit.registers", used: used - 1, max });
  }

  // ── sessions ──────────────────────────────────────────────────────────────────────────
  sessions(who: Who, q: SessionQuery): Promise<SessionPage> {
    if (q.branchId && who.branchIds && !who.branchIds.includes(q.branchId)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    return this.db.run(async (tx) => {
      const rows = await findSessions(tx, {
        ...inScope(who), ...(q.branchId ? { branchId: q.branchId } : {}), ...(q.registerId ? { registerId: q.registerId } : {}), ...(q.status ? { status: q.status } : {}), ...(q.cursor ? { id: { lt: cursorId(q.cursor) } } : {}),
      }, q.limit + 1);
      const items: SessionView[] = [];
      for (const r of rows.slice(0, q.limit)) items.push(await sessionView(tx, who, r, true));
      return { items, nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null };
    });
  }

  session(who: Who, id: string): Promise<SessionView> {
    return this.db.run((tx) => this.one(tx, who, id));
  }

  async open(who: Who, i: SessionOpenInput): Promise<SessionView> {
    try {
      return await this.db.run(async (tx) => {
        const r = await this.register(tx, i.registerId);
        if (r.archivedAt) throw new AppError("not_found", "Register not found.");
        await assertBranches(tx, who, [r.branchId]);
        if (await openSessionAt(tx, r.id)) throw new AppError("already_exists", `${r.name} is already open.`);
        const id = newId();
        const number = await nextBranchNumber(tx, who.tenantId, "session", r.branchId);
        await tx.registerSession.create({
          data: { id, tenantId: who.tenantId, number, registerId: r.id, branchId: r.branchId, openedById: who.userId, openedByName: who.name, float: BigInt(i.float), floatDenoms: (i.floatDenoms as JsonInput | undefined) ?? undefined },
        });
        await auditAs(tx, who, "cash.session_open", `session:${id}`, { number, float: i.float });
        return this.one(tx, who, id);
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "This register is already open."); // two people opened it at the same moment
      throw e;
    }
  }

  move(who: Who, id: string, i: CashMoveInput): Promise<SessionView> {
    return this.db.run(async (tx) => {
      const s = i.kind === "cash_out" ? await takeFromDrawer(tx, who, id, i.amount) : await this.openOne(tx, who, id);
      const moveId = newId();
      await tx.cashMovement.create({ data: { id: moveId, tenantId: who.tenantId, sessionId: s.id, kind: i.kind, reason: i.reason, amount: BigInt(i.amount), note: i.note ?? null, byId: who.userId, byName: who.name } });
      await auditAs(tx, who, `cash.${i.kind}`, `session:${id}`, { amount: i.amount, reason: i.reason });
      return this.one(tx, who, id);
    });
  }

  close(who: Who, id: string, i: SessionCloseInput): Promise<SessionView> {
    return this.db.run(async (tx) => {
      await this.openOne(tx, who, id);
      const row = (await findSessions(tx, { id }))[0];
      const summary = await sessionFigures(tx, row);
      const variance = i.counted - summary.expected;
      const { varianceReasonOver } = (await readSettings(tx, who.tenantId)).selling.value.cash;
      // Someone closing blind isn't told the difference, so they can't be asked to explain it: the owner sees it.
      if (who.can("cash.view_expected") && Math.abs(variance) > varianceReasonOver && (i.note?.length ?? 0) < 3) {
        throw new AppError("validation_failed", "The count differs from what the drawer should hold: add a reason.", [{ path: "note", message: "reason needed" }]);
      }
      await tx.registerSession.update({
        where: { id },
        data: {
          status: "closed", closedById: who.userId, closedByName: who.name, closedAt: new Date(), counted: BigInt(i.counted), countedDenoms: (i.countedDenoms as JsonInput | undefined) ?? undefined,
          expected: BigInt(summary.expected), variance: BigInt(variance), note: i.note ?? null, heldDiscarded: i.heldDiscarded ?? null, summary: summary as unknown as JsonInput,
        },
      });
      await auditAs(tx, who, "cash.session_close", `session:${id}`, { number: row.number, expected: summary.expected, counted: i.counted, variance });
      if (variance) await this.notices.raise(tx, who.tenantId, varianceNotice({ id, number: row.number, variance, closedBy: who.name }), { branchId: row.branchId });
      return this.one(tx, who, id);
    });
  }

  private async openOne(tx: Tx, who: Who, id: string) {
    const s = await lockSession(tx, id, "update");
    await assertBranches(tx, who, [s.branch_id]);
    if (s.status !== "open") throw new AppError("validation_failed", "This session is already closed.", { reason: "session_closed" });
    return s;
  }

  private async one(tx: Tx, who: Who, id: string): Promise<SessionView> {
    const [row] = await findSessions(tx, { id, ...inScope(who) });
    if (!row) throw new AppError("not_found", "Register session not found.");
    return sessionView(tx, who, row, true);
  }
}
