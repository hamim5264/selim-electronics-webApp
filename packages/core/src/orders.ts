// Online orders (docs/phase-E §5): the status machine, what an order's payment looks like, and COD risk.
// Shared by the demo (browser) and the backend, so both follow the same rules. Pure: no I/O.

export const ORDER_SOURCES = ["storefront", "facebook", "instagram", "whatsapp", "phone", "walk_in_delivery", "other"] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];
export const ORDER_STATUSES = ["pending_payment", "new", "confirmed", "packed", "shipped", "delivered", "returned", "cancelled", "on_hold"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ADVANCE_METHODS = ["bkash", "nagad", "rocket", "card", "cash"] as const;
export type AdvanceMethod = (typeof ADVANCE_METHODS)[number];

/** Not handed to a courier yet: can still be cancelled. */
export const PRE_SHIP: readonly OrderStatus[] = ["pending_payment", "new", "confirmed", "packed", "on_hold"];
/** Minutes a customer has to finish an online payment. */
export const PAYMENT_MINUTES = 30;

/** Orders that hold stock: confirmed or packed, or on hold from one of those. */
export const holdsStock = (o: { status: OrderStatus; holdFrom?: OrderStatus | null }): boolean =>
  o.status === "pending_payment" || o.status === "confirmed" || o.status === "packed" || (o.status === "on_hold" && (o.holdFrom === "confirmed" || o.holdFrom === "packed"));
/** Items, address and money can change until the order is packed. */
export const canEditOrder = (o: { status: OrderStatus; holdFrom?: OrderStatus | null }): boolean => {
  const at = o.status === "on_hold" ? o.holdFrom ?? "new" : o.status;
  return at === "new" || at === "confirmed";
};

// ── money ───────────────────────────────────────────────────────────────────────
export type OrderPayment = { mode: "cod" | "advance_cod" | "prepaid"; advance: number; codAmount: number; method?: AdvanceMethod | null; trxId?: string };
export type PaymentProblem = { code: "invalid" | "payment" | "trx"; message: string };
/** Splits the total into what was paid already and what the courier collects. */
export function orderPayment(total: number, advance: number, method?: AdvanceMethod | null, trxId?: string | null): OrderPayment | PaymentProblem {
  const adv = Math.max(0, Math.round(advance));
  if (adv > total) return { code: "invalid", message: "The advance is more than the order total" };
  if (adv > 0 && !method) return { code: "payment", message: "How was the advance paid?" };
  if (adv > 0 && method !== "cash" && !trxId?.trim()) return { code: "trx", message: "Enter the TrxID of the advance" };
  return { mode: adv === 0 ? "cod" : adv === total ? "prepaid" : "advance_cod", advance: adv, codAmount: total - adv, method: adv ? method ?? null : null, trxId: adv ? trxId?.trim() || undefined : undefined };
}

// ── COD risk ────────────────────────────────────────────────────────────────────
export type RiskLevel = "new" | "trusted" | "watch" | "high";
export type RiskCounts = { delivered: number; returned: number; cancelled: number };
export type RiskSnapshot = RiskCounts & { level: RiskLevel; successPct: number | null; source: "shop" | "network" | "both" | "none"; blocked: boolean; recentReturn: boolean; at: string };

export function levelFor(delivered: number, returned: number, blocked: boolean, recentReturn: boolean): RiskLevel {
  if (blocked) return "high";
  const total = delivered + returned;
  if (!total) return "new";
  const pct = (delivered / total) * 100;
  if (pct < 60) return "high";
  if (pct < 85 || recentReturn) return "watch";
  return delivered >= 3 ? "trusted" : "new";
}
/** The badge for a phone: this shop's own history plus, when the shop shares, the counts of every DevEngine shop. */
export function riskSnapshot(own: RiskCounts & { recentReturn: boolean }, net: RiskCounts | null | undefined, blocked: boolean, now: Date): RiskSnapshot {
  const any = (c: RiskCounts | null | undefined) => !!c && c.delivered + c.returned + c.cancelled > 0;
  const delivered = own.delivered + (net?.delivered ?? 0), returned = own.returned + (net?.returned ?? 0), cancelled = own.cancelled + (net?.cancelled ?? 0);
  return {
    level: levelFor(delivered, returned, blocked, own.recentReturn), delivered, returned, cancelled,
    successPct: delivered + returned ? Math.round((delivered / (delivered + returned)) * 100) : null,
    source: any(own) && any(net) ? "both" : any(own) ? "shop" : any(net) ? "network" : "none", blocked, recentReturn: own.recentReturn, at: now.toISOString(),
  };
}
/** An own history counts for 12 months; a return in the last 30 days is a warning by itself. */
export const RISK_DAYS = 365;
export const RECENT_RETURN_DAYS = 30;

// ── shipments ───────────────────────────────────────────────────────────────────
export const SHIPMENT_STATUSES = ["booked", "picked_up", "in_transit", "out_for_delivery", "failed_attempt", "delivered", "returning", "returned", "cancelled"] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];
export const SHIPMENT_FLOW: readonly ShipmentStatus[] = ["booked", "picked_up", "in_transit", "out_for_delivery", "delivered"];
export const SHIPMENT_OVER: readonly ShipmentStatus[] = ["delivered", "returned", "cancelled"];
/** The next steps a person may set by hand. */
export function nextEvents(s: ShipmentStatus): ShipmentStatus[] {
  switch (s) {
    case "booked": return ["picked_up", "cancelled"];
    case "picked_up": return ["in_transit"];
    case "in_transit": return ["out_for_delivery"];
    case "out_for_delivery": return ["delivered", "failed_attempt"];
    case "failed_attempt": return ["out_for_delivery", "returning"];
    case "returning": return ["returned"];
    default: return [];
  }
}
/** The same, for a parcel nobody reports on (own rider, a courier without an API): steps may be skipped. */
export function manualEvents(s: ShipmentStatus): ShipmentStatus[] {
  if (SHIPMENT_OVER.includes(s)) return [];
  if (s === "returning") return ["returned", "delivered"];
  const next = nextEvents(s);
  for (const x of ["delivered", "returning"] as const) if (!next.includes(x)) next.push(x);
  return next;
}

const RANK: Record<ShipmentStatus, number> = { booked: 0, picked_up: 1, in_transit: 2, out_for_delivery: 3, failed_attempt: 3, returning: 4, delivered: 5, returned: 5, cancelled: 5 };
/**
 * What a courier's report does to a parcel: the new status, or null when it changes nothing. Couriers skip steps, send
 * the same report twice and send old ones late, so a parcel only ever moves forward and an ended one stays ended.
 * "Cancelled" after the parcel was picked up means it is on its way back.
 */
export function courierMove(from: ShipmentStatus, report: ShipmentStatus): ShipmentStatus | null {
  const to = report === "cancelled" && from !== "booked" ? "returning" : report;
  if (from === to || SHIPMENT_OVER.includes(from)) return null;
  if (from === "out_for_delivery" || from === "failed_attempt") return RANK[to] >= 3 ? to : null;
  return RANK[to] > RANK[from] ? to : null;
}
