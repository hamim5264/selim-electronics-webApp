import { Body, Controller, Get, HttpCode, Inject, Injectable, Module, Param, ParseUUIDPipe, Post, Put, Req } from "@nestjs/common";
import { BranchInput, type BranchView } from "@devengine/contracts/staff";
import { normPhone } from "@devengine/core/team/permissions";
import { AppError } from "../../common/errors/app-error.js";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { newId } from "../../common/ids.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { setUsage } from "../../db/usage.js";
import { branchView } from "../tenancy/tenant-view.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { auditAs, whoIs, type Who } from "../tenancy/who.js";

const DONE = ["delivered", "returned", "cancelled"];
const refuse = (message: string, reason: string) => new AppError("validation_failed", message, { reason });

/** Shops and warehouses of one business. A branch is closed, never deleted: its sales and stock history stay. */
@Injectable()
export class BranchesService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  list(): Promise<BranchView[]> {
    return this.db.run(async (tx) => (await tx.branch.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] })).map(branchView));
  }

  save(who: Who, i: BranchInput, id?: string): Promise<BranchView> {
    const data = { ...i, nameBn: i.nameBn || i.nameEn, phone: i.phone ? (normPhone(i.phone) ?? i.phone) : "" };
    return this.db.run(async (tx) => {
      await this.lock(tx, who);
      if (id) {
        await this.open(tx, who, id);
        await auditAs(tx, who, "branch.update", `branch:${id}`, { name: i.nameEn });
        return branchView(await tx.branch.update({ where: { id }, data }));
      }
      if (who.branchIds) throw new AppError("forbidden", "Only people who work at every branch can open a new one.", { reason: "branch_scope" });
      const have = await tx.branch.count({ where: { archivedAt: null } });
      if (have > 0 && !who.has("branches.multi")) throw new AppError("feature_locked", "Your plan is for one branch.", { feature: "branches.multi" });
      this.fits(who, have);
      // Numbered by the order they were opened; closed ones keep theirs.
      const row = await tx.branch.create({ data: { id: newId(), tenantId: who.tenantId, code: `BR${(await tx.branch.count()) + 1}`, ...data } });
      await this.count(tx, who);
      await auditAs(tx, who, "branch.create", `branch:${row.id}`, { name: i.nameEn, kind: i.kind });
      return branchView(row);
    });
  }

  /** Only an empty branch can close: no stock, no open drawer, nothing on its way. Its registers close with it. */
  archive(who: Who, id: string): Promise<BranchView> {
    return this.db.run(async (tx) => {
      await this.lock(tx, who);
      const b = await this.open(tx, who, id);
      if ((await tx.branch.count({ where: { archivedAt: null } })) < 2) throw refuse("A shop needs at least one branch.", "last_branch");
      if (await tx.stockLevel.count({ where: { branchId: id, OR: [{ onHand: { not: 0 } }, { reserved: { not: 0 } }] } })) throw refuse("This branch still has stock. Move it to another branch, or adjust it to zero.", "has_stock");
      if (await tx.registerSession.count({ where: { branchId: id, status: "open" } })) throw refuse("A register is still open here. Close it first.", "open_register");
      if (await tx.order.count({ where: { branchId: id, status: { notIn: DONE } } })) throw refuse("Online orders of this branch aren't finished yet.", "open_orders");
      const here = [{ fromBranchId: id }, { toBranchId: id }];
      if (await tx.transfer.count({ where: { status: { in: ["draft", "sent", "partially_received"] }, OR: here } })) throw refuse("A stock transfer of this branch isn't finished.", "open_transfers");
      if (await tx.stockCount.count({ where: { branchId: id, status: { in: ["counting", "submitted"] } } })) throw refuse("A stock count isn't finished here.", "open_counts");
      if (await tx.purchaseOrder.count({ where: { branchId: id, status: { in: ["draft", "ordered", "partially_received"] } } })) throw refuse("A purchase for this branch is still open.", "open_purchases");
      const now = new Date();
      const { count } = await tx.register.updateMany({ where: { branchId: id, archivedAt: null }, data: { archivedAt: now } });
      if (count) await setUsage(tx, who.tenantId, "limit.registers", await tx.register.count({ where: { archivedAt: null } }));
      const row = await tx.branch.update({ where: { id }, data: { archivedAt: now } });
      await this.count(tx, who);
      await auditAs(tx, who, "branch.archive", `branch:${id}`, { name: b.nameEn, registers: count });
      return branchView(row);
    });
  }

  restore(who: Who, id: string): Promise<BranchView> {
    return this.db.run(async (tx) => {
      await this.lock(tx, who);
      const b = await tx.branch.findFirst({ where: { id } });
      if (!b) throw new AppError("not_found", "Branch not found.");
      if (!b.archivedAt) return branchView(b);
      if (who.branchIds) throw new AppError("forbidden", "Only people who work at every branch can open one again.", { reason: "branch_scope" });
      if (!who.has("branches.multi")) throw new AppError("feature_locked", "Your plan is for one branch.", { feature: "branches.multi" });
      this.fits(who, await tx.branch.count({ where: { archivedAt: null } }));
      const row = await tx.branch.update({ where: { id }, data: { archivedAt: null } });
      await this.count(tx, who);
      await auditAs(tx, who, "branch.restore", `branch:${id}`, { name: b.nameEn });
      return branchView(row);
    });
  }

  private lock = async (tx: Tx, who: Who): Promise<void> => void (await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`branches:${who.tenantId}`}, 0))::text`);
  private async count(tx: Tx, who: Who): Promise<void> {
    await setUsage(tx, who.tenantId, "limit.branches", await tx.branch.count({ where: { archivedAt: null } }));
  }
  private fits(who: Who, used: number): void {
    const max = who.max("limit.branches");
    if (max !== undefined && used + 1 > max) throw new AppError("limit_reached", `Your plan allows ${max} ${max === 1 ? "branch" : "branches"}.`, { limit: "limit.branches", used, max });
  }
  private async open(tx: Tx, who: Who, id: string) {
    const b = await tx.branch.findFirst({ where: { id, archivedAt: null } });
    if (!b) throw new AppError("not_found", "Branch not found.");
    if (who.branchIds && !who.branchIds.includes(id)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    return b;
  }
}

const WRITE = { permission: "settings.manage", write: true } as const;

@Controller("t/:slug/branches")
export class BranchesController {
  constructor(@Inject(BranchesService) private readonly svc: BranchesService) {}

  /** Closed ones too, for names on old documents. */
  @TenantRoute()
  @Get()
  list() {
    return this.svc.list();
  }

  @TenantRoute(WRITE)
  @Idempotent()
  @Post()
  create(@Req() req: TenantRequest, @Body(new ZodPipe(BranchInput)) body: BranchInput) {
    return this.svc.save(whoIs(req), body);
  }

  @TenantRoute(WRITE)
  @Put(":id")
  update(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(BranchInput)) body: BranchInput) {
    return this.svc.save(whoIs(req), body, id);
  }

  @TenantRoute(WRITE)
  @Post(":id/archive")
  @HttpCode(200)
  archive(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.archive(whoIs(req), id);
  }

  @TenantRoute(WRITE)
  @Post(":id/restore")
  @HttpCode(200)
  restore(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.restore(whoIs(req), id);
  }
}

@Module({ controllers: [BranchesController], providers: [BranchesService, IdempotencyInterceptor] })
export class BranchesModule {}
