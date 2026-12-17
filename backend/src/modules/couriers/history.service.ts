import { Inject, Injectable, Logger } from "@nestjs/common";
import type { CourierHistoryRow, CourierHistoryView } from "@devengine/contracts/growth";
import { RateLimiter } from "../../common/rate-limit.js";
import { TenantDb } from "../../db/tenant-db.js";
import type { Who } from "../tenancy/who.js";
import { CouriersService } from "./couriers.service.js";
import { CourierRunner, type Outcome } from "./runner.js";

const KEEP_MS = 86_400_000;
/** Somebody is looking at the order: a courier that takes longer is left out this time. */
const WAIT_MS = 8_000;

/** What couriers know about a phone number, asked with the shop's own keys and kept for a day. */
@Injectable()
export class HistoryService {
  private readonly log = new Logger("CourierHistory");
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(CouriersService) private readonly couriers: CouriersService, @Inject(CourierRunner) private readonly runner: CourierRunner, @Inject(RateLimiter) private readonly limits: RateLimiter) {}

  async of(who: Who, phone: string, now = new Date()): Promise<CourierHistoryView> {
    const { sessions, kept } = await this.db.run(async (tx) => {
      const sessions = [];
      for (const a of await tx.courierAccount.findMany({ where: { status: "connected" }, select: { courier: true }, orderBy: { connectedAt: "asc" } })) {
        if ((await this.couriers.definition(tx, a.courier)).def.history) sessions.push(await this.couriers.session(tx, who.tenantId, a.courier));
      }
      return { sessions, kept: await tx.courierHistory.findMany({ where: { phone, at: { gt: new Date(now.getTime() - KEEP_MS) } } }) };
    });
    const rows = await Promise.all(sessions.map(async (s): Promise<CourierHistoryRow> => {
      const from = { courier: s.def.key, name: s.def.name, nameBn: s.def.nameBn || s.def.name }, had = kept.find((k) => k.courier === s.def.key);
      if (had) return { ...from, delivered: had.delivered, returned: had.returned, at: had.at.toISOString(), error: null };
      await this.limits.hit(`courier-history:${who.tenantId}`, 120, 600, "Too many numbers were checked. Please wait a little.");
      const r = await this.soon(this.runner.history(s, phone));
      if (!r?.ok) {
        this.log.warn({ tenantId: who.tenantId, courier: s.def.key, status: r && !r.ok ? r.status : undefined }, "courier history not answered");
        return { ...from, delivered: 0, returned: 0, at: now.toISOString(), error: r ? r.message : "It takes too long to answer." };
      }
      const at = { delivered: r.value.delivered, returned: r.value.returned, at: now };
      await this.db.run((tx) => tx.courierHistory.upsert({ where: { tenantId_courier_phone: { tenantId: who.tenantId, courier: s.def.key, phone } }, create: { tenantId: who.tenantId, courier: s.def.key, phone, ...at }, update: at }));
      return { ...from, ...r.value, at: now.toISOString(), error: null };
    }));
    return { asked: sessions.length, rows };
  }

  private async soon<T>(p: Promise<Outcome<T>>): Promise<Outcome<T> | null> {
    let timer: NodeJS.Timeout | undefined;
    const r = await Promise.race([p.catch((e: unknown) => ({ ok: false, kind: "refused", auth: false, message: "It didn't answer.", cause: e }) as Outcome<T>), new Promise<null>((done) => (timer = setTimeout(() => done(null), WAIT_MS)))]);
    clearTimeout(timer);
    return r;
  }

  /** Other people's numbers aren't kept longer than they are useful. */
  sweep(tenantId: string, now = new Date()): Promise<number> {
    return this.db.runAs(tenantId, async (tx) => (await tx.courierHistory.deleteMany({ where: { at: { lt: new Date(now.getTime() - KEEP_MS) } } })).count);
  }
}
