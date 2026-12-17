import { createHmac } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { RECENT_RETURN_DAYS, RISK_DAYS, riskSnapshot, type RiskCounts, type RiskSnapshot } from "@devengine/core/orders";
import { ENV, type Env } from "../../config/env.js";
import type { Tx } from "../../db/tenant-db.js";
import type { OrderRow } from "./order-view.js";

const DAY = 86_400_000;

/**
 * How parcels to a phone number ended: in this shop, and over all shops that share. The shared table holds only a keyed
 * hash of the number with three counts: no shop can be told from it, and without the server's key no number either.
 */
@Injectable()
export class Risk {
  private readonly pepper: string;

  constructor(@Inject(ENV) env: Env) {
    this.pepper = env.PHONE_HASH_PEPPER ?? "local-only-pepper";
  }

  async of(tx: Tx, phone: string, o: { network: boolean; except?: string; now?: Date }): Promise<RiskSnapshot> {
    const now = o.now ?? new Date();
    const [own] = await tx.$queryRaw<{ delivered: number; returned: number; cancelled: number; recent: boolean }[]>`
      select count(*) filter (where status = 'delivered')::int as delivered, count(*) filter (where status = 'returned')::int as returned, count(*) filter (where status = 'cancelled')::int as cancelled,
             coalesce(bool_or(status = 'returned' and ended_at >= ${new Date(now.getTime() - RECENT_RETURN_DAYS * DAY)}), false) as recent
        from orders where phone = ${phone} and created_at >= ${new Date(now.getTime() - RISK_DAYS * DAY)} and id is distinct from ${o.except ?? null}::uuid`;
    const net = o.network ? await tx.riskPhoneStat.findFirst({ where: { phoneHash: this.hash(phone) } }) : null;
    // What this shop added itself is counted once, from its own orders.
    const [mine] = net ? await tx.$queryRaw<RiskCounts[]>`
      select count(*) filter (where status = 'delivered')::int as delivered, count(*) filter (where status = 'returned')::int as returned, count(*) filter (where status = 'cancelled')::int as cancelled from orders where phone = ${phone} and risk_counted` : [null];
    const others = net && mine ? { delivered: Math.max(0, net.delivered - mine.delivered), returned: Math.max(0, net.returned - mine.returned), cancelled: Math.max(0, net.cancelled - mine.cancelled) } : null;
    const blocked = (await tx.blockedPhone.count({ where: { phone } })) > 0;
    return riskSnapshot({ delivered: own.delivered, returned: own.returned, cancelled: own.cancelled, recentReturn: own.recent }, others, blocked, now);
  }

  /** Adds an order that ended to the shared counts, once. Returns whether it was added. */
  async share(tx: Tx, o: Pick<OrderRow, "id" | "phone" | "riskCounted">, end: "delivered" | "returned" | "cancelled"): Promise<boolean> {
    if (o.riskCounted) return false;
    const n = { delivered: Number(end === "delivered"), returned: Number(end === "returned"), cancelled: Number(end === "cancelled") };
    await tx.$executeRaw`
      insert into risk_phone_stats (phone_hash, delivered, returned, cancelled) values (${this.hash(o.phone)}, ${n.delivered}, ${n.returned}, ${n.cancelled})
      on conflict (phone_hash) do update set delivered = risk_phone_stats.delivered + excluded.delivered, returned = risk_phone_stats.returned + excluded.returned, cancelled = risk_phone_stats.cancelled + excluded.cancelled, updated_at = now()`;
    return true;
  }

  private hash(phone: string): string {
    return createHmac("sha256", this.pepper).update(`+88${phone}`).digest("hex");
  }
}
