import { momentOf } from "@devengine/core/growth";
import type { Tx } from "../../db/tenant-db.js";
import { readGrowth } from "./settings.js";
import { wake } from "./wake.js";

/**
 * Every step of an order passes here, in the transaction that makes it. It writes down the message this step calls for
 * (one row per order and moment, so never twice) and lets the ad networks' purchase go or forgets it.
 */
export async function orderMoved(tx: Tx, tenantId: string, orderId: string, from: string | null, to: string): Promise<void> {
  const g = await readGrowth(tx), moment = momentOf(from, to), m = moment && g.orders.moments[moment];
  let work = false;
  if (moment && m?.on && m.since) {
    // Orders from before it was switched on stay quiet.
    const n = await tx.$executeRaw`
      insert into order_notices (tenant_id, order_id, moment)
      select tenant_id, id, ${moment} from orders where id = ${orderId}::uuid and created_at >= ${new Date(m.since)} on conflict do nothing`;
    work = n > 0;
  }
  if (to === "cancelled") {
    await tx.trackingEvent.deleteMany({ where: { orderId, status: "held" } });
  } else if (to === "confirmed" || (to === "new" && from === "pending_payment" && g.tracking.purchase === "placed")) {
    work = (await tx.trackingEvent.updateMany({ where: { orderId, status: "held" }, data: { status: "waiting", nextAt: new Date() } })).count > 0 || work;
  }
  if (work) wake(tx, tenantId);
}
