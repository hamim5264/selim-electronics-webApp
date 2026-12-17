import { Inject, Injectable } from "@nestjs/common";
import type { StatusAction } from "@devengine/core/couriers/definition";
import { SHIPMENT_OVER, courierMove, type ShipmentStatus } from "@devengine/core/orders";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { happened } from "../open-api/emit.js";
import type { Tx } from "../../db/tenant-db.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import type { StockBook } from "../stock/stock-book.js";
import { orderMoved } from "../growth/moments.js";
import { auditAs, inScope, type Who } from "../tenancy/who.js";
import { bringBack, heldBy, openBook } from "./holding.js";
import { writeInvoice } from "./invoice.js";
import { findOrders, type OrderRow, type ShipmentRow } from "./order-view.js";
import { Risk } from "./risk.js";

/** What came with a status: the courier's word, its note, its own time, what it charges and what it collected. */
export type Report = { word?: string; note?: string; at?: Date; fee?: number; collected?: number };
export type ReportResult = "moved" | "noted" | "unknown_word";

/** The order, locked: every change to it, its parcel and its stock waits for the one before. */
export async function lockOrder(tx: Tx, who: Who, id: string): Promise<OrderRow> {
  await tx.$queryRaw`select id from orders where id = ${id}::uuid for update`;
  const [o] = await findOrders(tx, { id, ...inScope(who) }, 1);
  if (!o) throw new AppError("not_found", "Order not found.");
  return o;
}
export async function note(tx: Tx, who: Who, o: Pick<OrderRow, "id">, e: { from: string | null; to: string; note?: string }): Promise<void> {
  await tx.orderEvent.create({ data: { id: newId(), tenantId: who.tenantId, orderId: o.id, kind: "status", from: e.from, to: e.to, note: e.note?.slice(0, 500) ?? null, byName: who.name } });
  await orderMoved(tx, who.tenantId, o.id, e.from, e.to);
  // An order that waits for its online payment counts once it is paid.
  if (e.to === "pending_payment" || e.from === e.to) return;
  if (e.from === null || (e.from === "pending_payment" && e.to === "new")) await happened(tx, who.tenantId, "order.created", [{ id: o.id }]);
  else await happened(tx, who.tenantId, "order.status_changed", [{ id: o.id, meta: { from: e.from, to: e.to } }]);
}
export const without = (tags: string[], ...gone: string[]) => tags.filter((t) => !gone.includes(t));

/** Moves a booked parcel and everything that hangs on it. Runs in the caller's transaction, with the order locked. */
@Injectable()
export class Parcels {
  constructor(@Inject(Risk) private readonly risk: Risk) {}

  async move(tx: Tx, who: Who, o: OrderRow, s: ShipmentRow, to: ShipmentStatus, r: Report): Promise<StockBook | null> {
    const now = new Date(), at = r.at && r.at.getTime() < now.getTime() && r.at.getTime() > s.bookedAt.getTime() ? r.at : now;
    const collected = to === "delivered" ? BigInt(r.collected ?? Number(s.codAmount)) : s.collected;
    await tx.shipment.update({ where: { id: s.id }, data: { status: to, collected, deliveredAt: to === "delivered" ? at : s.deliveredAt } });
    await this.track(tx, who, s, to, r, at);
    let tags = SHIPMENT_OVER.includes(to) ? without(o.tags, "check_delivery") : o.tags;
    if (to === "delivered" && collected !== s.codAmount && !tags.includes("cod_mismatch")) tags = [...tags, "cod_mismatch"];
    let book: StockBook | null = null;
    if (to === "cancelled") {
      book = await openBook(tx, who, o.branchId, heldBy(o.lines));
      await bringBack(tx, book, o);
      await book.close();
      await tx.order.update({ where: { id: o.id }, data: { status: "packed", tags } });
      await note(tx, who, o, { from: o.status, to: "packed", note: "Courier booking cancelled" });
    } else if (to === "delivered" || to === "returned") {
      await tx.order.update({ where: { id: o.id }, data: { status: to, tags, endedAt: at, riskCounted: await this.count(tx, who, o, to) } });
      await note(tx, who, o, { from: o.status, to, note: to === "returned" ? "Returned to the shop" : undefined });
      if (to === "delivered") await writeInvoice(tx, who, o, s, now);
    } else await tx.order.update({ where: { id: o.id }, data: { tags, updatedAt: now } });
    await auditAs(tx, who, `order.parcel_${to}`, `order:${o.id}`, { orderNo: o.orderNo, courier: s.courier });
    return book;
  }

  /** What the courier says, in its own words. The same report twice, or an old one that comes late, changes nothing. */
  async report(tx: Tx, who: Who, o: OrderRow, s: ShipmentRow, action: StatusAction | null, r: Report & { word: string }): Promise<ReportResult> {
    await tx.shipment.update({ where: { id: s.id }, data: { checkedAt: new Date(), ...(r.fee !== undefined && r.fee >= 0 ? { courierFee: BigInt(r.fee) } : {}) } });
    if (action === null) {
      await tx.$executeRaw`insert into courier_words (courier, word) values (${s.courier}, ${r.word.slice(0, 100)}) on conflict (courier, word) do update set times = courier_words.times + 1, last_at = now()`;
      return "unknown_word";
    }
    const from = s.status as ShipmentStatus;
    if (action === "ignore" || o.status !== "shipped" || SHIPMENT_OVER.includes(from)) return "noted";
    if (action === "check") {
      if (s.events.at(-1)?.word === r.word) return "noted";
      await this.track(tx, who, s, from, r, r.at ?? new Date());
      await tx.order.update({ where: { id: o.id }, data: { tags: [...without(o.tags, "check_delivery"), "check_delivery"] } });
      return "moved";
    }
    const to = courierMove(from, action);
    if (!to) return "noted";
    await this.move(tx, who, o, s, to, r);
    return "moved";
  }

  track(tx: Tx, who: Who, s: Pick<ShipmentRow, "id">, status: string, r: Report, at = new Date()) {
    return tx.shipmentEvent.create({ data: { id: newId(), tenantId: who.tenantId, shipmentId: s.id, status, word: r.word?.slice(0, 100) ?? null, note: r.note?.slice(0, 300) ?? null, at } });
  }

  /** Adds how the order ended to the counts shops share, if this shop shares. */
  async count(tx: Tx, who: Who, o: OrderRow, end: "delivered" | "returned" | "cancelled"): Promise<boolean> {
    if (!who.has("delivery.cod_risk") || !(await readSettings(tx, who.tenantId)).orders.value.orders.networkSharing) return o.riskCounted;
    return (await this.risk.share(tx, o, end)) || o.riskCounted;
  }
}
