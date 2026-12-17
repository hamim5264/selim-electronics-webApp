import { z } from "zod";
import { ALL_DISTRICTS, divisionOf } from "@devengine/core/address";
import { ADVANCE_METHODS, ORDER_SOURCES, ORDER_STATUSES, SHIPMENT_STATUSES, type OrderPayment, type RiskSnapshot } from "@devengine/core/orders";
import type { AnyNoticeKind } from "@devengine/core/notices";
import { normalizePhone, type PasteResult } from "@devengine/core/smartPaste";
import { CursorQuery, DhakaDate, Id, Paisa, Quantity, cursorPage } from "./common.ts";
import type { CustomerView } from "./customers.ts";
import { Photo, optText } from "./khata.ts";
import type { SaleView, StockChange } from "./sales.ts";

/** Online orders (H5): Facebook, WhatsApp, phone and store orders, from confirm to delivery. Money in paisa. */
const Money = Paisa.min(0).max(100_000_000_000);
export const BdPhone = z.string().trim().max(40).transform((p, ctx) => {
  const n = normalizePhone(p);
  if (!n) ctx.addIssue({ code: "custom", message: "Enter a valid mobile number (01XXXXXXXXX)" });
  return n ?? "";
});

export const ShipToInput = z.object({
  name: z.string().trim().min(1, "Enter the customer's name").max(160), phone: BdPhone, district: z.string().refine((d) => ALL_DISTRICTS.includes(d), "Pick the district"),
  upazila: z.string().trim().max(80).default(""), area: optText(120), line: z.string().trim().min(3, "Enter the address").max(500),
}).transform((t) => ({ ...t, division: divisionOf(t.district) }));
export type ShipToInput = z.infer<typeof ShipToInput>;
const ItemInput = z.object({ productId: Id, qty: Quantity.positive().max(100_000), unitPrice: Money, /** a price agreed with the customer instead of the product's own */ priceOverride: z.boolean().default(false) });
const OrderBase = z.object({
  shipTo: ShipToInput, items: z.array(ItemInput).min(1, "Add at least one item").max(100), discount: Money.default(0), /** null = from the delivery zone */ deliveryCharge: Money.nullable().default(null),
  weightKg: z.number().min(0.1).max(500).default(1), advance: Money.default(0), method: z.enum(ADVANCE_METHODS).nullable().default(null), trxId: optText(80), notes: optText(1000),
  /** what the form showed; a different result on the server is price_changed */ total: Money.optional(),
});
export const OrderInput = OrderBase.extend({
  /** made by the browser: the same id is the same order, however often it is sent */ id: Id,
  source: z.enum(ORDER_SOURCES).exclude(["storefront"]), customerId: Id.nullable().default(null), branchId: Id.nullable().default(null), tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  /** reserve the stock at once */ confirm: z.boolean().default(false),
});
export type OrderInput = z.infer<typeof OrderInput>;
/** `seen`: `updatedAt` of the order as it was opened, so two people can't overwrite each other. */
export const OrderEditInput = OrderBase.extend({ seen: z.iso.datetime() });
export type OrderEditInput = z.infer<typeof OrderEditInput>;

const SerialIds = z.array(Id).max(1000);
/** Serial numbers per line: `{ "0": [ids] }`. */
export const PackInput = z.object({ serials: z.record(z.string().regex(/^\d{1,3}$/), SerialIds).default({}) });
export type PackInput = z.infer<typeof PackInput>;
export const HoldInput = z.object({ note: optText(300) });
export type HoldInput = z.infer<typeof HoldInput>;
export const CommentInput = z.object({ text: z.string().trim().min(1, "Write a comment").max(1000) });
export type CommentInput = z.infer<typeof CommentInput>;
export const RtoInput = z.object({ lines: z.array(z.object({ good: Quantity.min(0).max(100_000), damaged: Quantity.min(0).max(100_000), /** serial products: which ones are damaged */ damagedSerialIds: SerialIds.optional() })).min(1).max(100) });
export type RtoInput = z.infer<typeof RtoInput>;
export const BookInput = z.object({
  courier: z.string().min(1).max(30), weightKg: z.number().positive().max(500),
  /** the courier's own areas, for couriers that need them: `{ city: { id, name }, zone: … }` */ area: z.record(z.string().max(30), z.object({ id: z.string().min(1).max(80), name: z.string().max(160) })).default({}),
  /** booked by hand: the number on the slip. For a courier with an API: a parcel that is already in its panel. */ trackingCode: optText(80),
  /** book once more although an earlier try may have gone through */ again: z.boolean().default(false), weightPhoto: Photo,
});
export type BookInput = z.infer<typeof BookInput>;
/** `anyway`: cancelled in the courier's own panel, although the courier refuses it here. */
export const ShipmentStatusInput = z.object({ status: z.enum(SHIPMENT_STATUSES), note: optText(300), anyway: z.boolean().default(false) });
/** Why an order is cancelled. */
export const CancelInput = z.object({ reason: z.string().trim().min(3, "Give a reason").max(300) });
export type CancelInput = z.infer<typeof CancelInput>;
export type ShipmentStatusInput = z.infer<typeof ShipmentStatusInput>;

export const OrderQuery = CursorQuery.extend({
  status: z.enum(ORDER_STATUSES).optional(), source: z.enum(ORDER_SOURCES).optional(), risk: z.enum(["new", "trusted", "watch", "high"]).optional(), q: z.string().trim().max(100).optional(),
  courier: z.string().max(30).optional(), customerId: Id.optional(), from: DhakaDate.optional(), to: DhakaDate.optional(),
});
export type OrderQuery = z.infer<typeof OrderQuery>;
export const RiskQuery = z.object({ phone: BdPhone, /** the order being edited */ except: Id.optional() });
export type RiskQuery = z.infer<typeof RiskQuery>;
export const ParseInput = z.object({ text: z.string().trim().min(1).max(5000) });
export type ParseInput = z.infer<typeof ParseInput>;
export type ParsedOrder = PasteResult;

export type ShipTo = { name: string; phone: string; division: string; district: string; upazila: string; area?: string; line: string };
export type ShipmentView = {
  id: string; courier: string; courierName: string; consignmentId: string; trackingCode: string; /** the courier's own page about this parcel */ trackingUrl: string | null; areaRef: string; weightKg: number; hasWeightPhoto: boolean;
  charge: number; codFee: number; codAmount: number; status: (typeof SHIPMENT_STATUSES)[number]; events: { status: (typeof SHIPMENT_STATUSES)[number]; note?: string; at: string }[];
  collected: number | null; payoutId: string | null; bookedAt: string; rtoReceivedAt: string | null; /** the courier reports by itself; false = somebody sets the status */ live: boolean; canCancel: boolean;
};
export type OrderView = {
  id: string; orderNo: string; source: (typeof ORDER_SOURCES)[number]; customerId: string | null; shipTo: ShipTo;
  items: { productId: string; nameSnapshot: string; qty: number; unitPrice: number; total: number; priceOverride?: boolean; serialIds?: string[]; serialNos?: string[]; returnedGood?: number; returnedDamaged?: number }[];
  subtotal: number; discount: number; deliveryCharge: number; total: number; weightKg: number; payment: OrderPayment; status: (typeof ORDER_STATUSES)[number]; holdFrom: (typeof ORDER_STATUSES)[number] | null;
  risk: RiskSnapshot | null; branchId: string; shipment: ShipmentView | null;
  /** a booking that didn't end well. unsure: the courier never answered, so the parcel may exist */ booking: { state: "running" | "failed" | "unsure"; courier: string; message: string; at: string } | null;
  saleId: string | null; invoiceNo: string | null; notes?: string; comments: { text: string; at: string; by: string }[]; tags: string[];
  events: { from: (typeof ORDER_STATUSES)[number] | null; to: (typeof ORDER_STATUSES)[number]; at: string; by: string; note?: string }[];
  cancelReason?: string; createdAt: string; updatedAt: string; /** opens the public tracking page */ trackToken: string;
};
export const OrderPage = cursorPage(z.custom<OrderView>());
export type OrderPage = z.infer<typeof OrderPage> & {
  /** first page only; counts of every status, whatever is being looked at */ summary: { counts: Record<string, number>; newToday: number; onRoadCod: number; month: number } | null;
};
/** After a change: the order, stock that moved or was promised, and what else is new. */
export type OrderDone = { order: OrderView; stock: StockChange; customer?: CustomerView | null; sale?: SaleView | null };

/** Live updates (GET …/live): ids only, the page then loads what changed. */
export type LiveEvent =
  | { type: "order.created" | "order.updated"; id: string; branchId: string }
  /** the page asks for its notices again; `kind` decides whom it concerns */
  | { type: "notice.created"; id: string; kind: AnyNoticeKind; branchId: string | null }
  /** somebody's attendance or leave; id = the member. Only they and who may see the team's hear it. */
  | { type: "hr.changed"; id: string; branchId: null }
  /** the shop's plan, add-ons or account status: everybody loads the shop's context again */
  | { type: "plan.changed"; id: string; branchId: null };
