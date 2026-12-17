import { Inject, Injectable } from "@nestjs/common";
import { ACTIVE_WINDOW_DAYS, type SetupStep } from "@devengine/core/platform/health";
import { PlatformDb } from "../../db/platform-db.js";
import { TenantDb } from "../../db/tenant-db.js";

const DAY_MS = 86_400_000;

/**
 * How much each shop uses DevEngine, for the health score in Super Admin. Counted in the shop's own scope and stored as
 * numbers: Super Admin sees that a shop sells, never what or to whom.
 */
@Injectable()
export class ShopActivityService {
  constructor(@Inject(PlatformDb) private readonly platform: PlatformDb, @Inject(TenantDb) private readonly db: TenantDb) {}

  async count(tenantId: string, now = new Date()): Promise<void> {
    const ago = (days: number) => new Date(now.getTime() - days * DAY_MS), from = ago(ACTIVE_WINDOW_DAYS);
    await this.db.runAs(tenantId, async (tx) => {
      const [c] = await tx.$queryRaw<{ days: number; s7: number; s30: number; last: Date | null; details: boolean; product: boolean; stock: boolean; customer: boolean; staff: boolean; website: boolean }[]>`
        select (select count(distinct day)::int from (
                  select (sold_at at time zone 'Asia/Dhaka')::date as day from sales where sold_at > ${from}
                  union select (at at time zone 'Asia/Dhaka')::date from stock_movements where at > ${from}
                  union select (at at time zone 'Asia/Dhaka')::date from audit_log where at > ${from} and actor_kind = 'member') d) as days,
               (select count(*)::int from sales where voided_at is null and sold_at > ${ago(7)}) as s7,
               (select count(*)::int from sales where voided_at is null and sold_at > ${ago(30)}) as s30,
               (select max(sold_at) from sales) as last,
               exists (select 1 from tenant_settings where section = 'business') as details,
               exists (select 1 from products) as product, exists (select 1 from stock_movements) as stock, exists (select 1 from customers) as customer,
               (select count(*) > 1 from tenant_members) as staff, exists (select 1 from store_status where live) as website`;
      const done: Record<SetupStep, boolean> = { details: c.details, product: c.product, stock: c.stock, sale: !!c.last, customer: c.customer, staff: c.staff, website: c.website };
      const data = { activeDays: Math.min(c.days, ACTIVE_WINDOW_DAYS), sales7: c.s7, sales30: c.s30, lastSaleAt: c.last, setup: Object.entries(done).filter(([, ok]) => ok).map(([k]) => k), updatedAt: now };
      await tx.shopActivity.upsert({ where: { tenantId }, create: { tenantId, ...data }, update: data });
    });
  }

  /** The shops that still run; one shop's trouble doesn't stop the others. */
  async countAll(now = new Date(), failed: (tenantId: string, err: unknown) => void = () => undefined): Promise<number> {
    const shops = await this.platform.run("jobs.shops_activity", (tx) => tx.tenant.findMany({ where: { erasedAt: null, status: { notIn: ["closed", "rejected"] } }, select: { id: true } }));
    for (const s of shops) await this.count(s.id, now).catch((err: unknown) => failed(s.id, err));
    return shops.length;
  }
}
