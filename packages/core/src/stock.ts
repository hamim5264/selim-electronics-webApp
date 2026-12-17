// Stock rules shared by the web app and the backend (docs/phase-C §5.4). Pure: no I/O.
import { weightedAvgCost } from "./posMath.ts";

export const DAY_MS = 86_400_000;
/** Quantities keep three decimals (grams, millilitres). */
export const round3 = (x: number) => Math.round(x * 1000) / 1000;

export const ADJUST_REASON_LIST = ["damaged", "lost", "found", "expired", "internal_use", "correction"] as const;
export type AdjustReason = (typeof ADJUST_REASON_LIST)[number];

/** Reasons that bring stock in at a cost, so they move the weighted average. */
const INBOUND = new Set(["opening", "grn", "transfer_in", "found", "return", "count", "correction", "void", "service"]);

export type Level = { onHand: number; avgCost: number };

/** The level after one movement: on-hand plus the quantity, and the average cost when stock comes in. */
export function applyMovement(cur: Level | undefined, m: { qty: number; reason: string; unitCost: number }): Level {
  const from = cur ?? { onHand: 0, avgCost: m.unitCost };
  const qty = round3(m.qty);
  const inbound = qty > 0 && INBOUND.has(m.reason) && m.unitCost > 0;
  return { onHand: round3(from.onHand + qty), avgCost: inbound ? weightedAvgCost(from.onHand, from.avgCost, qty, m.unitCost) : from.avgCost };
}

export type BatchState = "expired" | "near" | "ok";
export function batchState(b: { expiryDate: string }, now: Date, nearDays = 30): BatchState {
  const ms = new Date(b.expiryDate).getTime() - now.getTime();
  return ms < 0 ? "expired" : ms <= nearDays * DAY_MS ? "near" : "ok";
}

export type BatchStock = { id: string; expiryDate: string; qty: number };
/** First-expiry-first-out. Expired batches are never used; a shortfall means not enough usable stock. */
export function allocateFefo(batches: BatchStock[], qty: number, now: Date) {
  const allocations: { batchId: string; qty: number; near: boolean }[] = [];
  let left = qty;
  for (const b of [...batches].sort((x, y) => x.expiryDate.localeCompare(y.expiryDate))) {
    if (left <= 0) break;
    const st = batchState(b, now);
    if (st === "expired" || b.qty <= 0) continue;
    const take = Math.min(b.qty, left);
    allocations.push({ batchId: b.id, qty: round3(take), near: st === "near" });
    left = round3(left - take);
  }
  return { allocations, shortfall: Math.max(0, left) };
}

/** Lines of a count where what was counted differs from what was expected. Uncounted lines are skipped. */
export function countVariance<L extends { expected: number; counted: number | null }>(c: { lines: L[] }): (L & { diff: number })[] {
  return c.lines.filter((l) => l.counted !== null && l.counted !== l.expected).map((l) => ({ ...l, diff: round3((l.counted ?? 0) - l.expected) }));
}

/** How far an order is after a receipt. `over` and `unknown` are the two ways a receipt can be wrong. */
export function receiveProgress<O extends { productId: string; qty: number; receivedQty: number }>(order: O[], received: { productId: string; qty: number }[]) {
  const lines = order.map((o) => ({ ...o, receivedQty: round3(o.receivedQty + received.filter((r) => r.productId === o.productId).reduce((s, r) => s + r.qty, 0)) }));
  return {
    lines,
    unknown: received.some((r) => !order.some((o) => o.productId === r.productId)),
    over: lines.some((l) => l.receivedQty > l.qty),
    done: lines.every((l) => l.receivedQty >= l.qty),
  };
}

export type PoStatus = "draft" | "ordered" | "partially_received" | "received" | "closed" | "cancelled";
export function poCanMove(from: PoStatus, to: "ordered" | "cancelled" | "closed"): boolean {
  if (to === "ordered") return from === "draft";
  if (to === "cancelled") return from === "draft" || from === "ordered";
  return from === "partially_received" || from === "received";
}

/** Web address part for a product: "LED Bulb 12W" → "led-bulb-12w". */
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
/** What search compares: one form of each Bangla letter, Latin digits, small letters, single spaces. */
export const searchText = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(" ").normalize("NFKC").replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d))).toLowerCase().replace(/\s+/g, " ").trim();
