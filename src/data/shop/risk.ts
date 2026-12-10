// COD risk (docs/phase-E §3.3, §5.6): delivery success for one phone number, from this shop's orders and,
// when the shop shares, the platform network. The network only ever holds counts per hashed phone.
import { normalizePhone } from "./smartPaste";
import type { RiskLevel, RiskSnapshot, ShopDb } from "./types";

const DAY = 86400000;
/**
 * Stand-in for sha256(pepper + E.164) (phase H hashes on the server with a secret pepper).
 * FNV-1a keeps the prototype synchronous; it is not a security boundary.
 */
export function phoneHash(phone: string): string {
  const e164 = `+88${normalizePhone(phone) ?? phone}`;
  let h = 0x811c9dc5;
  for (const ch of `devengine-pepper:${e164}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

type Counts = { delivered: number; returned: number; cancelled: number };
/** Mock `risk_phone_stats`: aggregate counts other DevEngine shops contributed. Seeded test numbers. */
const NETWORK_SEED: Record<string, Counts> = {
  "01711000001": { delivered: 14, returned: 1, cancelled: 1 }, // trusted
  "01811000002": { delivered: 7, returned: 3, cancelled: 0 },  // watch (70%)
  "01911000003": { delivered: 1, returned: 5, cancelled: 2 },  // high risk (17%)
  "01611000004": { delivered: 0, returned: 0, cancelled: 0 },  // new
  "01511000005": { delivered: 9, returned: 0, cancelled: 0 },  // trusted on the network only
};
export const NETWORK: Record<string, Counts> = Object.fromEntries(Object.entries(NETWORK_SEED).map(([p, c]) => [phoneHash(p), c]));
/** The demo test numbers, for the docs and the demo controls. */
export const RISK_TEST_NUMBERS = Object.keys(NETWORK_SEED);

/** This shop's own history for a phone: final states in the last 12 months. */
export function shopCounts(db: Pick<ShopDb, "orders">, phone: string, now: Date, excludeOrderId?: string) {
  const p = normalizePhone(phone);
  const since = now.getTime() - 365 * DAY;
  const mine = db.orders.filter(o => o.id !== excludeOrderId && normalizePhone(o.shipTo.phone) === p && new Date(o.createdAt).getTime() >= since);
  const c = { delivered: 0, returned: 0, cancelled: 0, recentReturn: false };
  for (const o of mine) {
    if (o.status === "delivered") c.delivered++;
    else if (o.status === "returned") { c.returned++; if (now.getTime() - new Date(o.updatedAt).getTime() <= 30 * DAY) c.recentReturn = true; }
    else if (o.status === "cancelled") c.cancelled++;
  }
  return c;
}

export function levelFor(delivered: number, returned: number, blocked: boolean, recentReturn: boolean): RiskLevel {
  if (blocked) return "high";
  const total = delivered + returned;
  if (!total) return "new";
  const pct = (delivered / total) * 100;
  if (pct < 60) return "high";
  if (pct < 85 || recentReturn) return "watch";
  return delivered >= 3 ? "trusted" : "new";
}

/** The badge for a phone. `network` is false when the shop opted out of sharing (then it cannot read the network either). */
export function riskFor(db: Pick<ShopDb, "orders" | "blocklist" | "settings">, phone: string, now: Date, opts: { network?: boolean; excludeOrderId?: string } = {}): RiskSnapshot {
  const p = normalizePhone(phone) ?? "";
  const own = shopCounts(db, p, now, opts.excludeOrderId);
  const useNet = (opts.network ?? true) && db.settings.orders.networkSharing;
  const net = useNet ? NETWORK[phoneHash(p)] : undefined;
  const delivered = own.delivered + (net?.delivered ?? 0), returned = own.returned + (net?.returned ?? 0), cancelled = own.cancelled + (net?.cancelled ?? 0);
  const blocked = db.blocklist.some(b => normalizePhone(b.phone) === p);
  const hasOwn = own.delivered + own.returned + own.cancelled > 0, hasNet = !!net && net.delivered + net.returned + net.cancelled > 0;
  return {
    level: levelFor(delivered, returned, blocked, own.recentReturn), delivered, returned, cancelled,
    successPct: delivered + returned ? Math.round((delivered / (delivered + returned)) * 100) : null,
    source: hasOwn && hasNet ? "both" : hasOwn ? "shop" : hasNet ? "network" : "none", blocked, recentReturn: own.recentReturn, at: now.toISOString(),
  };
}
