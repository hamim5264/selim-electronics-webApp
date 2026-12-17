// Couriers (docs/phase-E §4, §5.4, §5.5): mock adapters with the same shape the phase-H Worker uses,
// delivery zones and the charge rule. The mocks are synchronous and deterministic; real APIs replace them.
import { DEFAULT_ZONES, codFee, deliveryCharge, zoneFor } from "@devengine/core/delivery";
import type { CourierKey, DeliveryZone, ShipTo, ShipmentStatus, ShopDb } from "./types";

export { SUB_DHAKA_UPAZILAS, codFee, deliveryCharge, zoneFor } from "@devengine/core/delivery";
export { SHIPMENT_FLOW, nextEvents } from "@devengine/core/orders";

export type CourierMeta = { key: CourierKey; name: string; nameBn: string; api: boolean; bulkMax: number; prefix: string; note: string };
export const COURIERS: CourierMeta[] = [
  { key: "steadfast", name: "Steadfast", nameBn: "স্টেডফাস্ট", api: true, bulkMax: 500, prefix: "SF", note: "Api-Key + Secret-Key" },
  { key: "pathao", name: "Pathao", nameBn: "পাঠাও", api: true, bulkMax: 100, prefix: "PT", note: "Client id, secret, login (OAuth)" },
  { key: "redx", name: "RedX", nameBn: "রেডএক্স", api: true, bulkMax: 100, prefix: "RX", note: "API access token" },
  { key: "ecourier", name: "eCourier", nameBn: "ই-কুরিয়ার", api: true, bulkMax: 50, prefix: "EC", note: "API key, secret, user id" },
  { key: "paperfly", name: "Paperfly", nameBn: "পেপারফ্লাই", api: true, bulkMax: 50, prefix: "PF", note: "API on request" },
  { key: "manual", name: "Other / manual", nameBn: "অন্যান্য / ম্যানুয়াল", api: false, bulkMax: 0, prefix: "MN", note: "Sundarban, SA Paribahan or your own rider: type the tracking number" },
];
/** Connected mode: the couriers Super Admin added, by the names they have there. */
const known = new Map<CourierKey, CourierMeta>();
export function knowCouriers(list: { key: string; name: string; nameBn: string; api: boolean; help?: string }[]) {
  for (const c of list) known.set(c.key, { key: c.key, name: c.name, nameBn: c.nameBn, api: c.api, bulkMax: 500, prefix: c.name.slice(0, 2).toUpperCase(), note: c.help ?? "" });
}
/** Never undefined: a courier that was taken away still has parcels. */
export const courierMeta = (k: CourierKey): CourierMeta => known.get(k) ?? COURIERS.find(c => c.key === k) ?? { key: k, name: k, nameBn: k, api: false, bulkMax: 500, prefix: k.slice(0, 2).toUpperCase(), note: "" };

// ── zones and the charge rule (packages/core, shared with the backend) ───────────
const ZONE_IDS = ["z_dhaka", "z_sub", "z_out"];
export const defaultZones = (): DeliveryZone[] => DEFAULT_ZONES.map((z, i) => ({ id: ZONE_IDS[i], ...z }));
export function chargeFor(db: Pick<ShopDb, "zones">, to: Pick<ShipTo, "district" | "upazila">, weightKg: number, subtotal: number) {
  const zone = zoneFor(db.zones, to);
  return { zone, charge: deliveryCharge(zone, weightKg, subtotal) };
}

// ── adapters (mock) ──────────────────────────────────────────────────────────────
export type BookingInput = { orderId: string; orderNo: string; to: ShipTo; weightKg: number; codAmount: number; areaRef: string; seq: number };
export type CourierAdapter = {
  key: CourierKey;
  quote(db: Pick<ShopDb, "zones">, input: { to: ShipTo; weightKg: number; codAmount: number; subtotal: number }): { charge: number; codFee: number; eta: string };
  book(input: BookingInput): { consignmentId: string; trackingCode: string };
  /** our district/upazila → the courier's area reference; null = unmapped (the merchant picks by hand) */
  mapArea(to: Pick<ShipTo, "district" | "upazila">): string | null;
};
/** Areas the mocks don't know, so the "pick the area by hand" path can be demonstrated. */
const UNMAPPED: Partial<Record<CourierKey, string[]>> = { pathao: ["Bandarban", "Rangamati", "Khagrachhari"], redx: ["Bandarban"], paperfly: ["Bandarban", "Sunamganj"] };
function adapter(key: CourierKey): CourierAdapter {
  const meta = courierMeta(key);
  return {
    key,
    quote(db, i) {
      const zone = zoneFor(db.zones, i.to);
      return { charge: deliveryCharge(zone, i.weightKg, i.subtotal), codFee: codFee(zone, i.codAmount), eta: zone.etaText };
    },
    book(i) {
      const n = String(100000 + ((hash(i.orderId) + i.seq * 7919) % 900000));
      return { consignmentId: `${meta.prefix}${n}${String(i.seq).padStart(2, "0")}`, trackingCode: `${meta.prefix}-${n.slice(0, 3)}-${n.slice(3)}` };
    },
    mapArea(to) {
      if (key === "manual") return to.district || null;
      if (!to.district || UNMAPPED[key]?.includes(to.district)) return null;
      return `${key}:${to.district}${to.upazila ? `/${to.upazila}` : ""}`;
    },
  };
}
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
export const ADAPTERS: Record<CourierKey, CourierAdapter> = Object.fromEntries(COURIERS.map(c => [c.key, adapter(c.key)])) as Record<CourierKey, CourierAdapter>;

/** A connection test against the mock: keys shorter than 8 characters are "rejected". */
export const testCourierKey = (key: CourierKey, apiKey: string) => key === "manual" || apiKey.trim().length >= 8;
export const maskKey = (k: string) => (k.length <= 4 ? "••••" : `••••${k.slice(-4)}`);

// ── tracking ─────────────────────────────────────────────────────────────────────
export const SHIPMENT_LABEL: Record<ShipmentStatus, [string, string]> = {
  booked: ["Booked", "বুক হয়েছে"], picked_up: ["Picked up", "পিকআপ হয়েছে"], in_transit: ["In transit", "পথে"], out_for_delivery: ["Out for delivery", "ডেলিভারিতে বের হয়েছে"],
  failed_attempt: ["Delivery failed", "ডেলিভারি ব্যর্থ"], delivered: ["Delivered", "ডেলিভারি হয়েছে"], returning: ["Returning to you", "ফেরত আসছে"], returned: ["Returned", "ফেরত এসেছে"], cancelled: ["Cancelled", "বাতিল"],
};
