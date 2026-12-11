// Phase E demo data: online orders at every stage, run through the real transactions so stock, invoices,
// payouts and the audit log stay consistent (docs/phase-E §9).
import type { Tenant } from "../types";
import { connectCourierTx, importPayoutTx, openDisputeTx } from "./delivery";
import { bookShipmentTx, cancelOrderTx, confirmOrderTx, courierEventTx, createOrderTx, holdOrderTx, packOrderTx, receiveRtoTx, type OrderInput } from "./orders";
import { RISK_TEST_NUMBERS } from "./risk";
import { sellable } from "./stock";
import type { CourierKey, OrderSource, ShipTo, ShipmentStatus, ShopDb } from "./types";

const DAY = 86400000;
type Plan = {
  name: string; phone: string; to: Omit<ShipTo, "name" | "phone">; source: OrderSource; daysAgo: number; qty?: number; advance?: number;
  /** where the order ends up */ stage: "new" | "hold" | "confirmed" | "packed" | "cancelled" | ShipmentStatus | "rto_received";
  courier?: CourierKey;
};
const A = (district: string, upazila: string, line: string, division = "Dhaka") => ({ division, district, upazila, line });
const [TRUSTED, WATCH, HIGH, FRESH, NET] = RISK_TEST_NUMBERS;
const PLANS: Plan[] = [
  { name: "Nusrat Jahan", phone: "01712345601", to: A("Dhaka", "Dhanmondi", "House 12, Road 7"), source: "facebook", daysAgo: 16, stage: "delivered", courier: "steadfast" },
  { name: "Rakibul Islam", phone: TRUSTED, to: A("Dhaka", "Mirpur", "Section 10, Block C, House 4"), source: "whatsapp", daysAgo: 15, stage: "delivered", courier: "steadfast", qty: 2 },
  { name: "Sumaiya Akter", phone: "01812345603", to: A("Gazipur", "Tongi", "Cherag Ali, Holding 221"), source: "facebook", daysAgo: 14, stage: "delivered", courier: "steadfast" },
  { name: "Mahmudul Hasan", phone: "01912345604", to: A("Chattogram", "Panchlaish", "Probartak More, Flat 3B", "Chattogram"), source: "phone", daysAgo: 13, stage: "delivered", courier: "steadfast" },
  { name: "Farhana Yasmin", phone: NET, to: A("Rajshahi", "Boalia", "Shaheb Bazar, Kumarpara", "Rajshahi"), source: "instagram", daysAgo: 6, stage: "delivered", courier: "pathao" },
  { name: "Tanvir Ahmed", phone: "01612345606", to: A("Dhaka", "Uttara", "Sector 7, Road 18, House 33"), source: "storefront", daysAgo: 5, stage: "delivered", courier: "pathao", advance: 20000 },
  { name: "Jannatul Ferdous", phone: WATCH, to: A("Sylhet", "Sylhet Sadar", "Zindabazar, Lamabazar Road", "Sylhet"), source: "facebook", daysAgo: 12, stage: "rto_received", courier: "steadfast" },
  { name: "Shakil Khan", phone: HIGH, to: A("Cumilla", "Laksam", "Bazar Road, Laksam", "Chattogram"), source: "whatsapp", daysAgo: 8, stage: "returned", courier: "pathao" },
  { name: "Mithila Rahman", phone: "01712345609", to: A("Khulna", "Sonadanga", "Moylapota, House 5", "Khulna"), source: "storefront", daysAgo: 3, stage: "out_for_delivery", courier: "steadfast" },
  { name: "Arafat Hossain", phone: "01812345610", to: A("Narayanganj", "Fatullah", "Pagla, near the bus stand"), source: "phone", daysAgo: 2, stage: "in_transit", courier: "pathao" },
  { name: "Lamia Chowdhury", phone: "01912345611", to: A("Dhaka", "Gulshan", "Gulshan 2, Road 55, House 9"), source: "storefront", daysAgo: 1, stage: "booked", courier: "steadfast" },
  { name: "Sabbir Rahman", phone: "01712345612", to: A("Mymensingh", "Trishal", "College Road", "Mymensingh"), source: "facebook", daysAgo: 1, stage: "packed" },
  { name: "Rumana Afroz", phone: "01812345613", to: A("Dhaka", "Mohammadpur", "Tajmahal Road, House 21"), source: "whatsapp", daysAgo: 1, stage: "packed" },
  { name: "Imran Kabir", phone: "01912345614", to: A("Bogura", "Bogura Sadar", "Satmatha, Jhawtola", "Rajshahi"), source: "storefront", daysAgo: 0.6, stage: "confirmed" },
  { name: "Nadia Islam", phone: TRUSTED, to: A("Dhaka", "Mirpur", "Section 10, Block C, House 4"), source: "whatsapp", daysAgo: 0.4, stage: "confirmed" },
  { name: "Hasibul Alam", phone: "01712345616", to: A("Barishal", "Barishal Sadar", "Band Road, Holding 12", "Barishal"), source: "phone", daysAgo: 0.3, stage: "confirmed" },
  { name: "Sadia Sultana", phone: FRESH, to: A("Dhaka", "Badda", "Merul Badda, DIT Project"), source: "facebook", daysAgo: 0.2, stage: "new" },
  { name: "Kamrul Hasan", phone: "01812345618", to: A("Rangpur", "Rangpur Sadar", "Jahaj Company More", "Rangpur"), source: "facebook", daysAgo: 0.15, stage: "new" },
  { name: "Shakil Khan", phone: HIGH, to: A("Cumilla", "Laksam", "Bazar Road, Laksam", "Chattogram"), source: "whatsapp", daysAgo: 0.1, stage: "hold" },
  { name: "Tahmina Akter", phone: "01912345620", to: A("Jashore", "Jashore Sadar", "Doratana More", "Khulna"), source: "storefront", daysAgo: 0.05, stage: "new" },
  { name: "Rafiq Uddin", phone: "01712345621", to: A("Dhaka", "Khilgaon", "Taltola, House 88"), source: "phone", daysAgo: 4, stage: "cancelled" },
];
const PATH: ShipmentStatus[] = ["picked_up", "in_transit", "out_for_delivery", "delivered"];

export function seedPhaseE(db: ShopDb, t: Tenant, now: Date): ShopDb {
  let d = db;
  const owner = t.ownerName;
  const main = d.settings.orders.branchId ?? t.branches[0]?.id;
  if (!main) return d;
  const at = (daysAgo: number, plusH = 0) => ({ now: new Date(now.getTime() - daysAgo * DAY + plusH * 3600000), by: owner });
  try {
    d = connectCourierTx(d, { courier: "steadfast", apiKey: "sf-demo-key-2024", pickupStore: `${t.name}, main shop` }, at(30));
    d = connectCourierTx(d, { courier: "pathao", apiKey: "pt-demo-key-2024", pickupStore: `${t.name}, main shop` }, at(30));
  } catch { /* ignore */ }
  // simple, plentiful products (serial items need serial picking: the UI demonstrates that)
  const parts = new Set(d.products.flatMap(p => (p.bundleItems ?? []).map(b => b.productId))); // keep kit parts free for the POS
  const pool = () => d.products.filter(p => !p.archivedAt && p.kind === "standard" && !parts.has(p.id) && p.tracking !== "serial" && p.price > 0 && sellable(d, p, main, now) >= 1)
    .sort((x, y) => sellable(d, y, main, now) - sellable(d, x, main, now) || x.sku.localeCompare(y.sku));
  PLANS.forEach((plan, i) => {
    try {
      const picks = pool();
      if (!picks.length) return;
      const top = picks.slice(0, Math.max(1, Math.min(picks.length, 12)));
      const a = top[(i * 5) % top.length], b = top[(i * 5 + 3) % top.length];
      const qa = Math.min(plan.qty ?? 1, sellable(d, a, main, now));
      const items = [{ productId: a.id, qty: qa, unitPrice: a.price }, ...(i % 3 === 0 && b.id !== a.id ? [{ productId: b.id, qty: 1, unitPrice: b.price }] : [])];
      const input: OrderInput = {
        idempotencyKey: `seed-order-${i}`, source: plan.source, shipTo: { ...plan.to, name: plan.name, phone: plan.phone }, items, weightKg: 0.5 + (i % 4) * 0.5,
        advance: plan.advance, method: plan.advance ? "bkash" : null, trxId: plan.advance ? `9H${(7300000 + i * 131).toString(36).toUpperCase()}` : undefined,
        notes: i === 2 ? "Call before coming, office hours only" : undefined, branchId: main,
      };
      const c = at(plan.daysAgo);
      const r = createOrderTx(d, input, c);
      d = r.db;
      const id = r.order.id;
      if (plan.stage === "new") return;
      if (plan.stage === "hold") { d = holdOrderTx(d, id, "High return history: asked for a ৳200 advance", at(plan.daysAgo, 0.1)); return; }
      if (plan.stage === "cancelled") { d = cancelOrderTx(d, id, "Customer ordered from another shop", at(plan.daysAgo, 3)); return; }
      d = confirmOrderTx(d, id, at(plan.daysAgo, 0.5));
      if (plan.stage === "confirmed") return;
      d = packOrderTx(d, id, {}, at(plan.daysAgo, 2));
      if (plan.stage === "packed" || !plan.courier) return;
      d = bookShipmentTx(d, id, { courier: plan.courier, weightKg: input.weightKg ?? 1 }, at(plan.daysAgo, 3)).db;
      if (plan.stage === "booked") return;
      const target = plan.stage === "returned" || plan.stage === "rto_received" ? ["picked_up", "in_transit", "out_for_delivery", "failed_attempt", "returning", "returned"] as ShipmentStatus[] : PATH.slice(0, PATH.indexOf(plan.stage as ShipmentStatus) + 1);
      target.forEach((s, k) => { d = courierEventTx(d, id, s, at(Math.max(0, plan.daysAgo - (k + 1) * 0.6)), s === "failed_attempt" ? "Customer not reachable" : undefined); });
      if (plan.stage === "rto_received") {
        const o = d.orders.find(x => x.id === id)!;
        d = receiveRtoTx(d, id, o.items.map((l, k) => ({ good: k === 0 && l.qty > 1 ? l.qty - 1 : l.qty, damaged: k === 0 && l.qty > 1 ? 1 : 0 })), at(Math.max(0, plan.daysAgo - 5)));
      }
    } catch { /* a shop without enough stock simply gets fewer orders */ }
  });
  // Steadfast paid out the first deliveries: one parcel came short by ৳50 (a planted mismatch)
  try {
    const paidOut = d.orders.filter(o => o.status === "delivered" && o.shipment?.courier === "steadfast");
    if (paidOut.length) {
      const lines = paidOut.map((o, k) => ({ consignmentId: o.shipment!.consignmentId, collected: o.shipment!.codAmount - (k === 1 ? 5000 : 0), deliveryFee: o.shipment!.charge, codFee: o.shipment!.codFee, returnFee: 0 }));
      const rto = d.orders.find(o => o.status === "returned" && o.shipment?.courier === "steadfast");
      if (rto) lines.push({ consignmentId: rto.shipment!.consignmentId, collected: 0, deliveryFee: rto.shipment!.charge, codFee: 0, returnFee: Math.round(rto.shipment!.charge / 2) });
      const net = lines.reduce((s, l) => s + l.collected - l.deliveryFee - l.codFee - l.returnFee, 0);
      d = importPayoutTx(d, { courier: "steadfast", ref: "SF-PAYOUT-0412", amount: net, lines, branchId: main, method: "bank" }, at(7)).db;
      const short = paidOut[1];
      if (short) d = openDisputeTx(d, { orderId: short.id, kind: "cod", claimed: short.shipment!.codAmount, charged: short.shipment!.codAmount - 5000, note: "Payout shows ৳50 less than the COD the rider collected", branchId: main }, at(6)).db;
    }
  } catch { /* ignore */ }
  // a weight dispute on a Pathao parcel
  try {
    const p = d.orders.find(o => o.shipment?.courier === "pathao" && o.status === "delivered");
    if (p) d = openDisputeTx(d, { orderId: p.id, kind: "weight", claimed: p.shipment!.charge, charged: p.shipment!.charge + 2000, note: "Charged for 2 kg, the parcel weighed 1 kg (photo attached)", branchId: main }, at(2)).db;
  } catch { /* ignore */ }
  return d;
}
