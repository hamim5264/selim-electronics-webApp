import { trackingLink, type CourierDefinition } from "@devengine/core/couriers/definition";
import { canEditOrder, type AdvanceMethod, type OrderStatus, type RiskSnapshot, type ShipmentStatus } from "@devengine/core/orders";
import type { OrderView, ShipmentView } from "@devengine/contracts/orders";
import type { Tx } from "../../db/tenant-db.js";
import type { LineStock } from "./pricing.js";

const WITH = {
  lines: { orderBy: { pos: "asc" as const } }, events: { orderBy: { id: "asc" as const } }, sale: { select: { id: true, invoiceNo: true } },
  shipments: { orderBy: { id: "desc" as const }, include: { events: { orderBy: { id: "asc" as const } } } },
};
export const findOrders = (tx: Tx, where: object, take = 100) => tx.order.findMany({ where, include: WITH, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take });
export type OrderRow = Awaited<ReturnType<typeof findOrders>>[number];
export type ShipmentRow = OrderRow["shipments"][number];
export type Couriers = Map<string, CourierDefinition>;
export const readCouriers = async (tx: Tx): Promise<Couriers> => new Map((await tx.courier.findMany()).map((c) => [c.key, c.definition as CourierDefinition]));

/** A booking request that got no answer for this long never will. */
export const BOOKING_MS = 2 * 60_000;
const NOT_BOOKED = ["booking", "unsure", "failed"];
/** The parcel that counts: booked and not cancelled, or the last one before the order was cancelled. */
export const parcelOf = (o: OrderRow): ShipmentRow | undefined => o.shipments.find((s) => !NOT_BOOKED.includes(s.status) && s.status !== "cancelled");
export const linesStock = (l: { stock: unknown }) => (l.stock as LineStock[] | null) ?? [];

function shipmentView(s: ShipmentRow, phone: string, couriers: Couriers, connected: Set<string>): ShipmentView {
  const d = couriers.get(s.courier);
  const tracking = s.trackingCode ?? s.consignmentId ?? "";
  return {
    id: s.id, courier: s.courier, courierName: d?.name ?? s.courier, consignmentId: s.consignmentId ?? "", trackingCode: tracking, trackingUrl: d ? trackingLink(d, { trackingCode: tracking, consignmentId: s.consignmentId ?? "", phone }) : null,
    areaRef: s.areaText, weightKg: Number(s.weightKg), hasWeightPhoto: !!s.weightPhotoKey, charge: Number(s.charge), codFee: Number(s.codFee), codAmount: Number(s.codAmount), status: s.status as ShipmentStatus,
    events: s.events.map((e) => ({ status: e.status as ShipmentStatus, note: [e.word, e.note].filter(Boolean).join(": ") || undefined, at: e.at.toISOString() })),
    collected: s.collected === null ? null : Number(s.collected), payoutId: s.payoutId, bookedAt: s.bookedAt.toISOString(), rtoReceivedAt: s.rtoReceivedAt?.toISOString() ?? null,
    live: !!d?.api && connected.has(s.courier) && !!(d.webhook || d.status), canCancel: s.status === "booked",
  };
}

export function orderView(o: OrderRow, couriers: Couriers, connected: Set<string>): OrderView {
  const parcel = parcelOf(o), last = o.shipments[0];
  const advance = Number(o.advance), cod = Number(o.codAmount);
  const trying = !parcel && last && NOT_BOOKED.includes(last.status) && ["packed", "on_hold"].includes(o.status) ? last : null;
  const running = trying?.status === "booking" && Date.now() - trying.bookedAt.getTime() < BOOKING_MS;
  return {
    id: o.id, orderNo: o.orderNo, source: o.source as OrderView["source"], customerId: o.customerId,
    shipTo: { name: o.name, phone: o.phone, division: o.division, district: o.district, upazila: o.upazila, area: o.area ?? undefined, line: o.line },
    items: o.lines.map((l) => ({
      productId: l.productId, nameSnapshot: l.name, qty: Number(l.qty), unitPrice: Number(l.unitPrice), total: Number(l.total), priceOverride: l.priceOverride || undefined,
      serialIds: l.serialIds.length ? l.serialIds : undefined, serialNos: l.serialNos.length ? l.serialNos : undefined, returnedGood: l.returnedGood === null ? undefined : Number(l.returnedGood), returnedDamaged: l.returnedDamaged === null ? undefined : Number(l.returnedDamaged),
    })),
    subtotal: Number(o.subtotal), discount: Number(o.discount), deliveryCharge: Number(o.deliveryCharge), total: Number(o.total), weightKg: Number(o.weightKg),
    payment: { mode: advance === 0 ? "cod" : cod === 0 ? "prepaid" : "advance_cod", advance, codAmount: cod, method: o.payMethod as AdvanceMethod | null, trxId: o.trxId ?? undefined },
    status: o.status as OrderStatus, holdFrom: o.holdFrom as OrderStatus | null, risk: o.risk as RiskSnapshot | null, branchId: o.branchId, shipment: parcel ? shipmentView(parcel, o.phone, couriers, connected) : null,
    booking: trying ? { state: running ? "running" : trying.status === "failed" ? "failed" : "unsure", courier: trying.courier, message: trying.problem ?? "", at: trying.bookedAt.toISOString() } : null,
    saleId: o.sale?.id ?? null, invoiceNo: o.sale?.invoiceNo ?? null, notes: o.notes ?? undefined, tags: o.tags,
    comments: o.events.filter((e) => e.kind === "comment").map((e) => ({ text: e.note!, at: e.at.toISOString(), by: e.byName })),
    events: o.events.filter((e) => e.kind === "status").map((e) => ({ from: e.from as OrderStatus | null, to: e.to as OrderStatus, at: e.at.toISOString(), by: e.byName, note: e.note ?? undefined })),
    cancelReason: o.cancelReason ?? undefined, createdAt: o.createdAt.toISOString(), updatedAt: o.updatedAt.toISOString(), trackToken: o.trackToken,
  };
}
export const editable = (o: { status: string; holdFrom: string | null }) => canEditOrder({ status: o.status as OrderStatus, holdFrom: o.holdFrom as OrderStatus | null });
