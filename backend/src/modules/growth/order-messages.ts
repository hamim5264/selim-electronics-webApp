import { Inject, Injectable } from "@nestjs/common";
import { trackingLink } from "@devengine/core/couriers/definition";
import { UNLIMITED } from "@devengine/core/entitlements/catalogue";
import { fillText, smsTaka, type OrderMoment } from "@devengine/core/growth";
import { ENV, type Env } from "../../config/env.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { Messages } from "../khata/messages.service.js";
import { bySystem } from "../money/ledgers.js";
import { findOrders, parcelOf, readCouriers } from "../orders/order-view.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { EntitlementsService, type TenantState } from "../tenancy/entitlements.service.js";
import { publicUrl } from "../tenancy/store-reader.js";
import { readGrowth } from "./settings.js";

const BATCH = 100;
/** What a job may send for this shop. */
export const smsLimit = (state: TenantState): number | undefined => { const v = state.effective.limits["limit.sms_month"] ?? 0; return v === UNLIMITED ? undefined : v; };

/** Sends the messages orders asked for (moments.ts writes them down). */
@Injectable()
export class OrderMessages {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(Messages) private readonly messages: Messages, @Inject(EntitlementsService) private readonly entitlements: EntitlementsService, @Inject(ENV) private readonly env: Env) {}

  async run(tenantId: string, now = new Date()): Promise<number> {
    let n = 0;
    for (;;) {
      const r = await this.batch(tenantId, now);
      for (const id of r.queued) await this.messages.deliver(tenantId, id);
      n += r.queued.length;
      if (r.seen < BATCH) return n;
    }
  }

  private async batch(tenantId: string, now: Date): Promise<{ seen: number; queued: string[] }> {
    const state = await this.entitlements.load(tenantId, now), on = state.effective.mode === "full" && state.effective.features.has("orders.status_sms");
    return this.db.runAs(tenantId, async (tx) => {
      // Taken and written to in one transaction: a second worker skips these rows, a crash gives them back.
      const rows = await tx.$queryRaw<{ order_id: string; moment: OrderMoment }[]>`
        select order_id, moment from order_notices where status = 'waiting' order by at, order_id limit ${BATCH} for update skip locked`;
      const last = new Map(rows.map((r) => [r.order_id, r.moment])), queued: string[] = [];
      const g = await readGrowth(tx), settings = await readSettings(tx, tenantId);
      for (const r of rows) {
        // Two steps at once (confirmed right when it was taken): the customer hears the later one only.
        const send = on && last.get(r.order_id) === r.moment && g.orders.moments[r.moment]?.on ? await this.text(tx, state, r.order_id, r.moment, g.orders.lang) : null;
        const m = send && (await this.messages.send(tx, bySystem(tenantId), { use: "order", to: send.to, kind: "order", body: send.body, vars: send.vars, customer: send.customer }, { limit: smsLimit(state), quiet: settings.khata.value.khata, whatsapp: state.effective.features.has("messages.whatsapp_api"), now }));
        if (m?.status === "queued") queued.push(m.id);
        await tx.orderNotice.updateMany({ where: { orderId: r.order_id, moment: r.moment }, data: { status: m ? "done" : "skipped", messageId: m?.id ?? null } });
      }
      return { seen: rows.length, queued };
    }, { timeout: 60_000 });
  }

  private async text(tx: Tx, state: TenantState, orderId: string, moment: OrderMoment, lang: "bn" | "en") {
    const [o] = await findOrders(tx, { id: orderId }, 1);
    if (!o) return null;
    const g = await readGrowth(tx), shop = (await readSettings(tx, state.tenant.id)).business.value, p = parcelOf(o), d = p && (await readCouriers(tx)).get(p.courier);
    const live = state.effective.features.has("storefront.basic") && (await tx.storefront.count({ where: { status: "live" } })) > 0;
    const own = p && d ? trackingLink(d, { trackingCode: p.trackingCode ?? "", consignmentId: p.consignmentId ?? "" }) : null;
    const vars = {
      customer: o.name.split(/\s+/)[0], shop: lang === "bn" ? shop.nameBn || shop.nameEn : shop.nameEn, order: o.orderNo, amount: smsTaka(Number(o.codAmount > 0n ? o.codAmount : o.total), lang),
      courier: d ? (lang === "bn" ? d.nameBn || d.name : d.name) : lang === "bn" ? "কুরিয়ার" : "our courier", tracking: own ?? (live ? `${await publicUrl(tx, this.env, (f) => state.effective.features.has(f), state.tenant.slug)}/order/${o.trackToken}` : (p?.trackingCode ?? "")),
    };
    const customer = o.customerId ? await tx.customer.findFirst({ where: { id: o.customerId }, select: { id: true, optInSms: true } }) : null;
    return { to: `+88${o.phone}`, body: fillText(g.orders.moments[moment][lang], vars), vars, customer };
  }
}
