import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Param, ParseUUIDPipe, Post, Query, Req } from "@nestjs/common";
import { HeldQuery, HoldInput, TakeInput, type HeldCart, type HeldView } from "@devengine/contracts/held";
import { DEFAULT_HELD_DAYS } from "@devengine/core/sales";
import { DAY_MS } from "@devengine/core/stock";
import { AppError } from "../../common/errors/app-error.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { assertBranches, auditAs, inScope, whoIs, type Who } from "../tenancy/who.js";

/** More than this at one branch means nobody looks at them any more. */
const MAX_HELD = 200;
/** The answer got lost on the way: the same person at the same counter may ask again for this long. */
const AGAIN_MS = 2 * 60_000;
/** What became of old ones is kept this long for questions like "who took it?". */
const KEEP_DAYS = 60;

type Row = NonNullable<Awaited<ReturnType<Tx["heldSale"]["findFirst"]>>>;
const view = (h: Row): HeldView => ({
  id: h.id, branchId: h.branchId, registerId: h.registerId, label: h.label, customerId: h.customerId, cart: h.cart as unknown as HeldCart, items: h.items, total: Number(h.total), at: h.heldAt.toISOString(), by: h.heldByName, expiresAt: h.expiresAt.toISOString(),
});

/** Sales put aside: any counter of the branch sees them, and only one gets each. */
@Injectable()
export class HeldService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  list(who: Who, branchId: string): Promise<HeldView[]> {
    return this.db.run(async (tx) => {
      await assertBranches(tx, who, [branchId]);
      return (await tx.heldSale.findMany({ where: { branchId, status: "held", expiresAt: { gt: new Date() } }, orderBy: { heldAt: "desc" }, take: MAX_HELD })).map(view);
    });
  }

  /** The till makes the id, so a sale held without a connection can be sent as often as needed. */
  hold(who: Who, i: HoldInput, now = new Date()): Promise<HeldView> {
    return this.db.run(async (tx) => {
      await assertBranches(tx, who, [i.branchId]);
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`held:${who.tenantId}:${i.branchId}`}, 0))::text`;
      const old = await tx.heldSale.findFirst({ where: { id: i.id } });
      if (old) {
        if (old.heldById !== who.userId) throw new AppError("version_conflict", "This sale is already on hold.");
        return view(old);
      }
      if (i.registerId && !(await tx.register.count({ where: { id: i.registerId, branchId: i.branchId } }))) throw new AppError("not_found", "Register not found.");
      if (i.customerId && !(await tx.customer.count({ where: { id: i.customerId } }))) throw new AppError("not_found", "Customer not found.");
      if ((await tx.heldSale.count({ where: { branchId: i.branchId, status: "held", expiresAt: { gt: now } } })) >= MAX_HELD) throw new AppError("validation_failed", `${MAX_HELD} sales are on hold here. Finish or remove some first.`);
      const days = (await readSettings(tx, who.tenantId)).selling.value.heldDays ?? DEFAULT_HELD_DAYS;
      return view(await tx.heldSale.create({
        data: {
          id: i.id, tenantId: who.tenantId, branchId: i.branchId, registerId: i.registerId, label: i.label, customerId: i.customerId, cart: i.cart as unknown as JsonInput, items: i.cart.lines.length, total: BigInt(i.total),
          heldById: who.userId, heldByName: who.name, heldAt: i.at ? new Date(Math.min(Date.parse(i.at), now.getTime())) : now, expiresAt: new Date(now.getTime() + days * DAY_MS),
        },
      }));
    });
  }

  /** One statement decides who gets it, so two counters that press at the same moment can't both have it. */
  take(who: Who, id: string, registerId: string | null, now = new Date()): Promise<HeldView> {
    return this.db.run(async (tx) => {
      const { count } = await tx.heldSale.updateMany({ where: { id, status: "held", expiresAt: { gt: now }, ...inScope(who) }, data: { status: "taken", takenById: who.userId, takenByName: who.name, takenAt: now, takenRegisterId: registerId } });
      const h = await this.one(tx, who, id);
      if (count) {
        await auditAs(tx, who, "sale.held_take", `held:${id}`, { total: Number(h.total) });
        return view(h);
      }
      if (h.status === "taken" && h.takenById === who.userId && h.takenRegisterId === registerId && now.getTime() - h.takenAt!.getTime() < AGAIN_MS) return view(h);
      throw new AppError("version_conflict", h.status === "taken" ? `${h.takenByName} already took this sale.` : h.status === "removed" ? "This sale was removed." : "This sale waited too long and was let go.", { status: h.status, by: h.takenByName });
    });
  }

  remove(who: Who, id: string): Promise<void> {
    return this.db.run(async (tx) => {
      const h = await this.one(tx, who, id);
      const { count } = await tx.heldSale.updateMany({ where: { id, status: "held" }, data: { status: "removed", takenById: who.userId, takenByName: who.name, takenAt: new Date() } });
      if (count) await auditAs(tx, who, "sale.held_remove", `held:${id}`, { total: Number(h.total), items: h.items });
      else if (h.status === "taken") throw new AppError("version_conflict", `${h.takenByName} already took this sale.`, { status: h.status });
    });
  }

  private async one(tx: Tx, who: Who, id: string): Promise<Row> {
    const h = await tx.heldSale.findFirst({ where: { id, ...inScope(who) } });
    if (!h) throw new AppError("not_found", "This held sale isn't there.");
    return h;
  }
}

/** held.sweep: marks what waited too long, and forgets old ones. Returns how many expired. */
export async function sweepHeld(tx: Tx, now = new Date()): Promise<number> {
  const { count } = await tx.heldSale.updateMany({ where: { status: "held", expiresAt: { lte: now } }, data: { status: "expired" } });
  await tx.heldSale.deleteMany({ where: { status: { not: "held" }, expiresAt: { lt: new Date(now.getTime() - KEEP_DAYS * DAY_MS) } } });
  return count;
}

const HOLD = { feature: "pos.hold_resume", permission: "pos.create", write: true } as const;
@Controller("t/:slug/held-sales")
export class HeldController {
  constructor(@Inject(HeldService) private readonly svc: HeldService) {}

  @TenantRoute({ feature: "pos.hold_resume", permission: "pos.create" })
  @Get()
  list(@Req() req: TenantRequest, @Query(new ZodPipe(HeldQuery)) q: HeldQuery) {
    return this.svc.list(whoIs(req), q.branchId);
  }

  @TenantRoute(HOLD)
  @Post()
  hold(@Req() req: TenantRequest, @Body(new ZodPipe(HoldInput)) body: HoldInput) {
    return this.svc.hold(whoIs(req), body);
  }

  @TenantRoute(HOLD)
  @Post(":id/take")
  @HttpCode(200)
  take(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TakeInput)) body: TakeInput) {
    return this.svc.take(whoIs(req), id, body.registerId);
  }

  @TenantRoute(HOLD)
  @Delete(":id")
  @HttpCode(204)
  remove(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.remove(whoIs(req), id);
  }
}
