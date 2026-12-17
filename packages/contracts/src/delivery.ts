import { z } from "zod";
import { ALL_DISTRICTS } from "@devengine/core/address";
import type { CodState, MatchedLine } from "@devengine/core/delivery";
import { CursorQuery, Id, Paisa } from "./common.ts";
import { optText } from "./khata.ts";
import { BdPhone, type OrderView } from "./orders.ts";

/** Delivery back office (H5): the shop's couriers, zones, COD payouts, disputes and the blocklist. */
const Money = Paisa.min(0).max(100_000_000_000);

// ── the shop's couriers ────────────────────────────────────────────────────────────────
/** A courier the shop can use, as its form needs it. How it is called is never sent to a shop. */
export type CourierView = {
  key: string; name: string; nameBn: string; help?: string; helpBn?: string; website?: string; /** false: booked by hand */ api: boolean; hasSandbox: boolean; hasStores: boolean; canCancel: boolean; /** can tell DevEngine about a parcel by itself */ hasWebhook: boolean;
  fields: { key: string; label: string; labelBn?: string; secret: boolean; optional: boolean; help?: string; store: boolean }[];
  areas: { key: string; label: string; labelBn?: string; optional: boolean }[];
  account: {
    sandbox: boolean; isDefault: boolean; status: "connected" | "error"; problem?: string; connectedAt: string; storeName?: string;
    /** what isn't secret, and the last 4 characters of what is */ values: Record<string, string>; /** last time the courier reported by itself */ lastHookAt: string | null;
  } | null;
};
const Values = z.record(z.string().max(40), z.string().trim().max(2000));
/** A secret left out or empty keeps the one that is stored. */
export const CourierConnectInput = z.object({ sandbox: z.boolean().default(false), fields: Values.default({}), storeName: optText(160) });
export type CourierConnectInput = z.infer<typeof CourierConnectInput>;
export type StoreList = { items: { id: string; name: string }[] };
export const AreaQuery = z.object({ level: z.string().min(1).max(30) }).catchall(z.string().max(80));
export type AreaQuery = z.infer<typeof AreaQuery>;
/** `pick`: the one with the same name as the customer's district or upazila, or what the shop chose last time. */
export type AreaList = { items: { id: string; name: string }[]; pick: string | null };
/** Typed into the courier's own panel, so that it reports by itself. */
export type HookView = { url: string; /** null: the address alone is the secret */ secret: string | null; header: string | null; lastAt: string | null };

// ── zones ──────────────────────────────────────────────────────────────────────────────
export const ZoneInput = z.object({
  name: z.string().trim().min(1, "Name the zone").max(80), nameBn: optText(80), districts: z.array(z.string().refine((d) => ALL_DISTRICTS.includes(d), "Unknown district")).max(64).default([]), upazilas: z.array(z.string().trim().min(1).max(80)).max(200).default([]),
  baseCharge: Money, baseKg: z.number().positive().max(100), perExtraKg: Money, codFeePct: z.number().min(0).max(10), freeAbove: Money.nullable().default(null), etaText: z.string().trim().max(60).default(""),
});
export type ZoneInput = z.infer<typeof ZoneInput>;
export type ZoneView = { id: string; name: string; nameBn: string; districts: string[]; upazilas?: string[]; baseCharge: number; baseKg: number; perExtraKg: number; codFeePct: number; freeAbove: number | null; etaText: string };

// ── COD ────────────────────────────────────────────────────────────────────────────────
export const CodQuery = CursorQuery.extend({ limit: z.coerce.number().int().min(1).max(500).default(200), state: z.enum(["in_transit", "awaiting", "paid", "returned"]).optional(), courier: z.string().max(30).optional() });
export type CodQuery = z.infer<typeof CodQuery>;
export type CodRowView = { orderId: string; orderNo: string; name: string; courier: string; consignmentId: string; state: CodState; expected: number; paid: number | null; codAmount: number; ageDays: number; payoutId: string | null; bookedAt: string };
export type CodPage = { items: CodRowView[]; nextCursor: string | null; /** first page only */ totals: { inTransit: number; awaiting: number; awaitingCount: number; overdue: number; paid: number; returnedCount: number } | null };
export const PAYOUT_METHODS = ["bank", "bkash", "nagad"] as const;
/** The statement as the courier sent it (CSV). */
export const StatementInput = z.object({ courier: z.string().min(1).max(30), text: z.string().min(1).max(900_000) });
export type StatementInput = z.infer<typeof StatementInput>;
export type StatementPreview = { lines: MatchedLine[]; errors: string[]; fees: number; due: number };
export const PayoutInput = StatementInput.extend({ ref: z.string().trim().min(1, "Enter the payout reference").max(80), amount: Money, branchId: Id, method: z.enum(PAYOUT_METHODS).default("bank") });
export type PayoutInput = z.infer<typeof PayoutInput>;
export type PayoutView = {
  id: string; number: string; courier: string; ref: string; amount: number; receivedAt: string; lines: (MatchedLine & { orderNo: string | null })[]; /** received minus what the lines add up to; 0 = clean */ difference: number; expenseId: string | null; by: string;
};
export type PerformanceRow = { courier: string; shipped: number; delivered: number; returned: number; inTransit: number; successPct: number; avgDays: number | null; charges: number; codCollected: number };
export const PerformanceQuery = z.object({ days: z.coerce.number().int().min(1).max(366).default(90) });

// ── disputes, blocklist ────────────────────────────────────────────────────────────────
export const DisputeInput = z.object({ orderId: Id, kind: z.enum(["weight", "charge", "cod"]), claimed: Money, charged: Money, note: z.string().trim().min(3, "Explain what's wrong").max(1000), evidence: optText(500) });
export type DisputeInput = z.infer<typeof DisputeInput>;
export const DisputeUpdate = z.object({ status: z.enum(["sent", "resolved", "rejected"]), credit: Money.optional() });
export type DisputeUpdate = z.infer<typeof DisputeUpdate>;
export type DisputeView = {
  id: string; number: string; orderId: string; orderNo: string; courier: string; kind: "weight" | "charge" | "cod"; claimed: number; charged: number; note: string; evidence?: string; status: "open" | "sent" | "resolved" | "rejected";
  credit: number | null; at: string; by: string; resolvedAt: string | null;
};
export const BlockInput = z.object({ phone: BdPhone, reason: z.string().trim().min(3, "Give a reason").max(300) });
export type BlockInput = z.infer<typeof BlockInput>;
export type BlockView = { phone: string; reason: string; at: string; by: string };
/** Short lists the order screens need, in one go. */
export type DeliverySetup = { zones: ZoneView[]; couriers: CourierView[]; blocklist: BlockView[] };
export type ParcelView = Pick<OrderView, "id" | "orderNo">;
