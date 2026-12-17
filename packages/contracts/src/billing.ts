import { z } from "zod";
import { Id, Paisa } from "./common.ts";

/** What shops pay DevEngine (H8): the shop's billing page (`/t/:slug/billing`) and Super Admin → Billing. Amounts in paisa. */
export const INVOICE_KINDS = ["subscription", "upgrade", "addon", "sms", "change"] as const;
export const INVOICE_STATUS = ["open", "paid", "void", "uncollectible", "refunded"] as const;
export const PAY_METHODS = ["bkash", "nagad", "rocket", "card", "bank", "cash", "credit"] as const;
/** How a shop can pay by hand; the same ways Super Admin can write down. */
export const MANUAL_METHODS = ["bkash", "nagad", "rocket", "bank", "cash"] as const;
const Cycle = z.enum(["month", "year"]);
/** "8N7A6B5C4D", "FT-2211/7": kept in capitals, so the same number is found again. */
const Ref = z.string().trim().toUpperCase().min(4, "Enter the transaction number").max(60).regex(/^[A-Z0-9][A-Z0-9 ./_-]*$/, "Letters and numbers only");
const Text = z.string().trim().min(3).max(300);

// ── views ───────────────────────────────────────────────────────────────────────────────
export type BillLine = { label: string; labelBn: string; amount: number };
export type PaymentView = { id: string; tenantId: string; invoiceId: string | null; method: (typeof PAY_METHODS)[number]; ref: string; amount: number; toCredit: number; reverses: string | null; note: string | null; by: string; at: string };
export type InvoiceView = {
  id: string; number: string; tenantId: string; kind: (typeof INVOICE_KINDS)[number]; status: (typeof INVOICE_STATUS)[number]; cycle: "month" | "year"; planVersionId: string | null;
  periodStart: string; periodEnd: string; lines: BillLine[]; subtotal: number; discount: number; vatPct: number; vat: number; total: number; couponCode: string | null;
  issuer: { name: string; bin: string; email: string; /** since the legal address can be set */ address?: string }; billedTo: { name: string; owner: string; phone: string; district: string };
  issuedAt: string; dueAt: string; paidAt: string | null; closedAt: string | null; closedReason: string | null;
};
export type ClaimView = { id: string; tenantId: string; invoiceId: string; method: string; ref: string; amount: number; note: string | null; status: "open" | "paid" | "late" | "rejected"; by: string; at: string; reason: string | null };
export type CouponView = { id: string; code: string; kind: "percent" | "fixed"; value: number; planIds: string[]; cycles: number; maxRedemptions: number; redeemed: number; startsAt: string; endsAt: string | null; active: boolean };
export type SenderNameView = { tenantId: string; name: string; status: "requested" | "approved" | "rejected"; providerId: string | null; reason: string | null; requestedAt: string; decidedAt: string | null };
export type CreditView = { id: string; reason: "payment" | "used" | "unused_days" | "refund" | "adjust"; delta: number; note: string | null; at: string; by: string };
export type PayTo = { method: "bkash" | "nagad" | "rocket" | "bank"; account: string; note: string };
/** The subscription as Super Admin's lists show it. */
export type SubscriptionView = { cycle: "month" | "year"; nextCycle: "month" | "year" | null; credit: number; autoRenew: boolean; cancelledAt: string | null; couponCode: string | null };

/** GET /t/:slug/billing */
export type BillingView = {
  status: string; cycle: "month" | "year"; nextCycle: "month" | "year" | null;
  /** end of the paid period or of the trial; null = not started yet */
  endsAt: string | null; daysLeft: number; daysInPeriod: number;
  credit: number; credits: CreditView[];
  autoRenew: { at: string; text: string; by: string } | null;
  cancelledAt: string | null;
  /** when the shop becomes read-only if nothing is paid */
  readOnlyAt: string | null;
  /** when a read-only shop is suspended, or a suspended one is closed */
  lockedAt: string | null;
  /** the next bill as it looks today; null when there won't be one */
  next: { lines: BillLine[]; subtotal: number; discount: number; vat: number; total: number; dueAt: string } | null;
  invoices: (InvoiceView & { payments: PaymentView[] })[];
  claims: ClaimView[];
  coupon: { code: string; kind: "percent" | "fixed"; value: number; /** payments it still comes off; null = always */ left: number | null } | null;
  /** add-ons whose number changes at the next renewal */
  addonChanges: { addonId: string; nextQty: number }[];
  senderName: SenderNameView | null;
  /** paying online with DevEngine's gateway */
  online: "live" | "test" | null;
  payTo: PayTo[];
  rules: { vatPct: number; graceDays: number; restrictionDays: number; retentionDays: number; reminderDays: number[]; supportWhatsapp: string; supportEmail: string };
};

/** What a change costs and when it starts. `blockers`: usage above the new limits; then it can't be made. */
export type BillQuote = {
  when: "now" | "renewal"; startsAt: string;
  /** null = nothing to pay now */
  bill: { lines: BillLine[]; subtotal: number; discount: number; vat: number; total: number } | null;
  blockers: { key: string; used: number; limit: number }[];
};
/** `invoiceId`: to pay before it works; null = it is done (or comes at the renewal). */
export type BillResult = { invoiceId: string | null; when: "now" | "renewal" };
export type PayLink = { url: string };

// ── the shop ────────────────────────────────────────────────────────────────────────────
export const PlanPick = z.object({ planId: z.string().min(1).max(60) });
/** The version the owner saw: a price that changed in between is shown again instead of charged. */
export const PlanChange = PlanPick.extend({ total: Paisa.min(0) });
export type PlanChange = z.infer<typeof PlanChange>;
export const CycleInput = z.object({ cycle: Cycle });
export const AUTO_RENEW_TEXT = "auto-renew-v2";
export const AutoRenewInput = z.discriminatedUnion("on", [z.object({ on: z.literal(true), text: z.literal(AUTO_RENEW_TEXT) }), z.object({ on: z.literal(false) })]);
export type AutoRenewInput = z.infer<typeof AutoRenewInput>;
export const CANCEL_REASONS = ["price", "missing", "closing", "other_app", "other"] as const;
export const CancelInput = z.object({ reason: z.enum(CANCEL_REASONS).nullable() });
export const CouponUse = z.object({ code: z.string().trim().toUpperCase().min(2).max(20) });
export const AddonQuote = z.object({ addonId: z.string().min(1).max(60), qty: z.number().int().min(0).max(100) });
export type AddonQuote = z.infer<typeof AddonQuote>;
/** For add-ons: how many the shop wants to have. For SMS packs: how many to buy. */
export const AddonChange = z.object({ qty: z.number().int().min(0).max(100), total: Paisa.min(0) });
export type AddonChange = z.infer<typeof AddonChange>;
export const PayInput = z.object({ with: z.enum(["online", "credit"]) });
export type PayInput = z.infer<typeof PayInput>;
export const ClaimInput = z.object({ method: z.enum(MANUAL_METHODS).exclude(["cash"]), ref: Ref, note: z.string().trim().max(200).optional() });
export type ClaimInput = z.infer<typeof ClaimInput>;
/** Operators allow 3–11 letters, digits and spaces for a name SMS come from. */
export const SenderNameInput = z.object({ name: z.string().trim().min(3, "At least 3 characters").max(11, "At most 11 characters").regex(/^(?=.*[A-Za-z])[A-Za-z0-9 ._-]+$/, "English letters and numbers only") });

// ── Super Admin ─────────────────────────────────────────────────────────────────────────
/** `key`: made by the page for each form, so a double click books once. */
export const PaymentInput = z.object({ key: Id, method: z.enum(MANUAL_METHODS), ref: Ref, amount: Paisa.min(1), note: z.string().trim().max(200).optional() });
export type PaymentInput = z.infer<typeof PaymentInput>;
export const InvoiceStatusInput = z.discriminatedUnion("to", [
  z.object({ to: z.literal("void"), reason: Text }), z.object({ to: z.literal("uncollectible"), reason: Text }),
  z.object({ to: z.literal("refunded"), reason: Text, /** back to the shop by hand, or kept as its credit */ give: z.enum(["money", "credit"]) }),
]);
export type InvoiceStatusInput = z.infer<typeof InvoiceStatusInput>;
/** Adds to or takes from a shop's credit without money (goodwill, a correction). */
export const CreditInput = z.object({ key: Id, amount: Paisa.refine((n) => n !== 0, "Enter an amount"), reason: Text });
export type CreditInput = z.infer<typeof CreditInput>;
export const CouponInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,20}$/), kind: z.enum(["percent", "fixed"]), value: z.number().int().min(1).max(100_000_000), planIds: z.array(z.string().max(60)).max(50),
  cycles: z.number().int().min(0).max(120), maxRedemptions: z.number().int().min(1).max(1_000_000), startsAt: z.iso.datetime(), endsAt: z.iso.datetime().nullable(), active: z.boolean(),
}).refine((c) => c.kind === "fixed" || c.value <= 100, { path: ["value"], message: "At most 100%" }).refine((c) => !c.endsAt || c.endsAt > c.startsAt, { path: ["endsAt"], message: "Ends before it starts" });
export type CouponInput = z.infer<typeof CouponInput>;
export const ClaimDecision = z.discriminatedUnion("ok", [z.object({ ok: z.literal(true), /** what really arrived */ amount: Paisa.min(1) }), z.object({ ok: z.literal(false), reason: Text })]);
export type ClaimDecision = z.infer<typeof ClaimDecision>;
export const SenderDecision = z.discriminatedUnion("ok", [z.object({ ok: z.literal(true), providerId: z.string().trim().min(2).max(60) }), z.object({ ok: z.literal(false), reason: Text })]);
export type SenderDecision = z.infer<typeof SenderDecision>;
/** What the job did for all shops. */
export type BillingRun = { shops: number; issued: number; moved: { name: string; from: string; to: string }[]; reminded: number; failed: number };
