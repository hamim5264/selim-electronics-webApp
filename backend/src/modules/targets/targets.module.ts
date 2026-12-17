import { Body, Controller, Get, HttpCode, Inject, Injectable, Module, Put, Query, Req } from "@nestjs/common";
import { TargetInput, TargetQuery, type MyTarget, type TargetRow, type TargetsView } from "@devengine/contracts/targets";
import { commissionOf, progressPct, ruleFor } from "@devengine/core/targets";
import { dhakaMonth } from "@devengine/core/time";
import { AppError } from "../../common/errors/app-error.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { lockHr, near } from "../hr/hr-data.js";
import { People, type Person } from "../tenancy/people.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { auditAs, whoIs, type Who } from "../tenancy/who.js";
import { NOTHING, readRules, soldBy, type RuleRow, type SoldBy } from "./commission.js";

type Member = { id: string; userId: string; isOwner: boolean; status: string; branchIds: string[] };
const SELECT = { id: true, userId: true, isOwner: true, status: true, branchIds: true } as const;
const mayChange = (who: Who) => who.can("staff.manage") || who.can("hr.payroll.manage");
/** The first month that can still change: months with a final payroll, and those before them, stay as they were paid. */
const lockedUpTo = async (tx: Tx): Promise<string> => (await tx.payrollRun.findFirst({ where: { status: { not: "draft" } }, orderBy: { month: "desc" }, select: { month: true } }))?.month ?? "";

@Injectable()
export class TargetsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(People) private readonly people: People) {}

  async view(who: Who, month = dhakaMonth(new Date())): Promise<TargetsView> {
    const { members, rules, sold, locked } = await this.db.run(async (tx) => ({
      members: (await tx.tenantMember.findMany({ select: SELECT, orderBy: [{ isOwner: "desc" }, { createdAt: "asc" }] })).filter((m) => m.id === who.memberId || near(who, m)), rules: await readRules(tx, month), sold: await soldBy(tx, month), locked: (await lockedUpTo(tx)) >= month,
    }));
    const people = await this.people.find(members.map((m) => m.userId));
    return { month, locked, rows: members.filter((m) => m.status === "active" || sold.has(m.userId)).map((m) => this.row(who, m, month, rules, sold.get(m.userId), people.get(m.userId))) };
  }

  /** Everybody sees their own. */
  async mine(who: Who, month = dhakaMonth(new Date())): Promise<MyTarget> {
    if (!who.memberId || !who.has("staff.targets")) return { month, row: null };
    const { me, rules, sold } = await this.db.run(async (tx) => ({ me: await tx.tenantMember.findFirst({ where: { id: who.memberId }, select: SELECT }), rules: await readRules(tx, month, who.memberId), sold: await soldBy(tx, month, who.userId) }));
    return { month, row: me && ruleFor(rules, me.id, month) ? this.row(who, me, month, rules, sold.get(me.userId), (await this.people.find([me.userId])).get(me.userId)) : null };
  }

  async save(who: Who, i: TargetInput): Promise<void> {
    if (!mayChange(who)) throw new AppError("forbidden", "Your role can't set targets.", { permission: "staff.manage" });
    if (i.memberId === who.memberId && !who.isOwner) throw new AppError("forbidden", "Somebody else has to set your target.", { reason: "self" });
    await this.db.run(async (tx) => {
      // The same lock as the payroll: a month can't become final while its rule changes.
      await lockHr(tx, who.tenantId);
      const m = await tx.tenantMember.findFirst({ where: { id: i.memberId }, select: SELECT });
      if (!m || m.status !== "active" || !near(who, m)) throw new AppError("not_found", "Staff member not found.");
      if ((await lockedUpTo(tx)) >= i.month) throw new AppError("validation_failed", `The payroll of ${i.month} is final, so its target can't change any more.`, { reason: "month_closed", month: i.month });
      const data = { target: BigInt(i.target), base: i.base, rate: i.rate, aboveOnly: i.aboveOnly, inPayroll: i.inPayroll, byName: who.name };
      await tx.staffTarget.upsert({ where: { tenantId_memberId_month: { tenantId: who.tenantId, memberId: i.memberId, month: i.month } }, create: { tenantId: who.tenantId, memberId: i.memberId, month: i.month, ...data }, update: data });
      await auditAs(tx, who, "staff.target", `member:${i.memberId}`, { month: i.month, target: i.target, base: i.base, rate: i.rate, aboveOnly: i.aboveOnly, inPayroll: i.inPayroll });
    });
  }

  private row(who: Who, m: Member, month: string, rules: RuleRow[], sold: SoldBy = NOTHING, p?: Person): TargetRow {
    const r = ruleFor(rules, m.id, month);
    return {
      memberId: m.id, name: p?.name ?? "", avatar: p?.avatar ?? null, owner: m.isOwner, left: m.status !== "active", sales: sold.sales, invoices: sold.invoices, returned: sold.returned, profit: who.seesCost ? sold.profit : null,
      rule: r ? { target: r.target, base: r.base, rate: r.rate, aboveOnly: r.aboveOnly, inPayroll: r.inPayroll, since: r.month } : null, commission: r && (mayChange(who) || m.id === who.memberId) ? commissionOf(r, sold) : null, pct: progressPct(r?.target ?? 0, sold.sales),
    };
  }
}

@Controller("t/:slug")
export class TargetsController {
  constructor(@Inject(TargetsService) private readonly svc: TargetsService) {}

  @TenantRoute({ permission: "staff.view" })
  @Get("staff-targets")
  view(@Req() req: TenantRequest, @Query(new ZodPipe(TargetQuery)) q: TargetQuery) {
    return this.svc.view(whoIs(req), q.month);
  }
  @TenantRoute()
  @Get("me/target")
  mine(@Req() req: TenantRequest, @Query(new ZodPipe(TargetQuery)) q: TargetQuery) {
    return this.svc.mine(whoIs(req), q.month);
  }
  /** For people who manage staff, or salaries: the service checks which. */
  @TenantRoute({ feature: "staff.targets", permission: "staff.view", write: true })
  @Put("staff-targets")
  @HttpCode(204)
  save(@Req() req: TenantRequest, @Body(new ZodPipe(TargetInput)) body: TargetInput) {
    return this.svc.save(whoIs(req), body);
  }
}

@Module({ controllers: [TargetsController], providers: [TargetsService] })
export class TargetsModule {}
