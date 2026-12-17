// Delivery back office (docs/phase-E §5–6): zones and the charge rule, COD that couriers still owe, and matching a
// courier's payout statement to parcels. Shared by the demo and the backend. Pure: no I/O.
import { districtOfUpazila } from "./address.ts";
import { toAsciiDigits } from "./smartPaste.ts";
import type { OrderStatus } from "./orders.ts";

// ── zones and the charge rule ───────────────────────────────────────────────────
export type ZoneRule = { districts: string[]; upazilas?: string[]; baseCharge: number; baseKg: number; perExtraKg: number; codFeePct: number; freeAbove?: number | null };
export type ZoneSeed = ZoneRule & { name: string; nameBn: string; etaText: string };
export const SUB_DHAKA_UPAZILAS = ["Savar", "Keraniganj", "Dhamrai", "Nawabganj", "Dohar"];
/** What a new shop starts with. The last one, without places, is for every other district. */
export const DEFAULT_ZONES: readonly ZoneSeed[] = [
  { name: "Inside Dhaka", nameBn: "ঢাকার ভেতরে", districts: ["Dhaka"], baseCharge: 7000, baseKg: 1, perExtraKg: 1500, codFeePct: 0.5, etaText: "1–2 days" },
  { name: "Sub-Dhaka", nameBn: "ঢাকার আশেপাশে", districts: ["Gazipur", "Narayanganj"], upazilas: SUB_DHAKA_UPAZILAS, baseCharge: 10000, baseKg: 1, perExtraKg: 2000, codFeePct: 1, etaText: "2–3 days" },
  { name: "Outside Dhaka", nameBn: "ঢাকার বাইরে", districts: [], baseCharge: 13000, baseKg: 1, perExtraKg: 2000, codFeePct: 1, etaText: "3–5 days" },
];
export const isFallbackZone = (z: Pick<ZoneRule, "districts" | "upazilas">) => !z.districts.length && !z.upazilas?.length;
/** The zone that lists the upazila, else the one with the district, else the one for everywhere else. */
export function zoneFor<Z extends ZoneRule>(zones: Z[], to: { district: string; upazila?: string | null }): Z {
  const up = to.upazila?.trim().toLowerCase();
  // Two districts can have an upazila of the same name (Nawabganj is in Dhaka and in Dinajpur).
  const here = (u: string) => u.toLowerCase() === up && [to.district, ""].includes(districtOfUpazila(u));
  return zones.find((z) => up && z.upazilas?.some(here)) ?? zones.find((z) => z.districts.includes(to.district)) ?? zones.find(isFallbackZone) ?? zones[zones.length - 1];
}
export function deliveryCharge(zone: ZoneRule, weightKg: number, subtotal: number): number {
  if (zone.freeAbove != null && subtotal >= zone.freeAbove) return 0;
  return zone.baseCharge + Math.max(0, Math.ceil(weightKg - zone.baseKg)) * zone.perExtraKg;
}
export const codFee = (zone: Pick<ZoneRule, "codFeePct">, codAmount: number) => Math.round((codAmount * zone.codFeePct) / 100);
export function zoneProblem(z: ZoneRule & { name: string }): string | null {
  if (!z.name.trim()) return "Name the zone";
  if (z.baseCharge < 0 || z.perExtraKg < 0 || z.baseKg <= 0 || z.codFeePct < 0 || z.codFeePct > 10) return "Check the charges";
  return null;
}

// ── COD reconciliation ──────────────────────────────────────────────────────────
export type CodState = "in_transit" | "awaiting" | "paid" | "returned";
/** Days after which a delivered parcel's COD is late. */
export const COD_LATE_DAYS = 7;
export const codState = (status: OrderStatus, paid: boolean): CodState => (status === "returned" ? "returned" : paid ? "paid" : status === "delivered" ? "awaiting" : "in_transit");

export type StatementLine = { consignmentId: string; collected: number; deliveryFee: number; codFee: number; returnFee: number };
export type ParsedPayout = { lines: StatementLine[]; errors: string[] };
/** Names couriers give the columns of their statements. A courier's definition can add its own. */
export const PAYOUT_HEADERS: Record<keyof StatementLine, string[]> = {
  consignmentId: ["consignment", "consignment_id", "consignmentid", "cid", "tracking", "tracking_code", "tracking_id", "parcel", "parcel_id", "invoice"],
  collected: ["collected", "collected_amount", "cod", "cod_amount", "amount_collected", "cash_collection"],
  deliveryFee: ["delivery_fee", "delivery_charge", "charge", "shipping"],
  codFee: ["cod_fee", "cod_charge"],
  returnFee: ["return_fee", "return_charge"],
};
const headerKey = (h: string) => h.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/[^\p{L}\p{N}_]/gu, "");
const takaToPaisa = (s: string) => {
  const n = Number(toAsciiDigits(s).replace(/[৳,\s]|tk|bdt/gi, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};
/** One line of CSV; commas inside quotes ("1,250.00") belong to the value. */
function cells(line: string): string[] {
  const sep = line.includes("\t") ? "\t" : line.includes(",") ? "," : ";";
  const out: string[] = [];
  let cur = "", quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === sep && !quoted) { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  return [...out, cur.trim()];
}
/** Parse a courier's payout statement (CSV). Amounts are in taka. */
export function parsePayoutCsv(text: string, extra: Partial<Record<keyof StatementLine, string[]>> = {}): ParsedPayout {
  const rows = text.replace(/^﻿/, "").trim().split(/\r?\n/).filter((r) => r.trim()).map(cells);
  if (rows.length < 2) return { lines: [], errors: ["The file needs a header row and at least one parcel"] };
  const head = rows[0].map(headerKey);
  const col = {} as Record<keyof StatementLine, number>;
  for (const k of Object.keys(PAYOUT_HEADERS) as (keyof StatementLine)[]) {
    // the courier's own names first, then the common ones in the order they are listed
    col[k] = [...(extra[k] ?? []).map(headerKey), ...PAYOUT_HEADERS[k]].map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1;
  }
  if (col.consignmentId < 0 || col.collected < 0) return { lines: [], errors: ["Couldn't find the consignment and collected-amount columns"] };
  const lines: StatementLine[] = [];
  const errors: string[] = [];
  rows.slice(1).forEach((r, i) => {
    const get = (k: keyof StatementLine) => (col[k] >= 0 ? takaToPaisa(r[col[k]] || "0") : 0);
    const line: StatementLine = { consignmentId: r[col.consignmentId] ?? "", collected: get("collected"), deliveryFee: get("deliveryFee"), codFee: get("codFee"), returnFee: get("returnFee") };
    if (!line.consignmentId || [line.collected, line.deliveryFee, line.codFee, line.returnFee].some(Number.isNaN)) errors.push(`Row ${i + 2}: couldn't read it`);
    else lines.push(line);
  });
  return { lines, errors };
}

export type PaidParcel = { orderId: string; returned: boolean; codAmount: number; /** an earlier statement paid it */ paid: boolean };
export type MatchedLine = StatementLine & { orderId: string | null; expected: number | null; status: "matched" | "mismatch" | "unknown" };
/** A line is matched when the collected amount is the COD we expected; a parcel that came back owes nothing. */
export function matchStatement(lines: StatementLine[], find: (consignmentId: string) => PaidParcel | null | undefined): MatchedLine[] {
  const seen = new Set<string>();
  return lines.map((l) => {
    const p = find(l.consignmentId);
    if (!p || p.paid || seen.has(l.consignmentId)) return { ...l, orderId: p?.orderId ?? null, expected: null, status: "unknown" };
    seen.add(l.consignmentId);
    const expected = p.returned ? 0 : p.codAmount;
    return { ...l, orderId: p.orderId, expected, status: l.collected === expected ? "matched" : "mismatch" };
  });
}
export const statementFees = (lines: StatementLine[]) => lines.reduce((s, l) => s + l.deliveryFee + l.codFee + l.returnFee, 0);
/** Money received minus what the lines add up to: 0 is clean. */
export const statementDifference = (amount: number, lines: StatementLine[]) => Math.round(amount) - (lines.reduce((s, l) => s + l.collected, 0) - statementFees(lines));
