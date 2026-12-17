import { z } from "zod";
import { QUOTE_STATUS, type QuoteStatus } from "@devengine/core/quotes";
import { CursorQuery, DhakaDate, Id, Paisa, Quantity } from "./common.ts";
import { ReasonInput, optText } from "./khata.ts";

/** Price offers and delivery challans. Money in paisa; the server works out every total again. */
const Money = Paisa.min(0).max(100_000_000_000);
const Discount = z.object({ kind: z.enum(["fixed", "pct"]), value: z.number().min(0).max(100_000_000_000) }).refine((d) => d.kind !== "pct" || d.value <= 100, "0 to 100%");
const NONE = { kind: "fixed" as const, value: 0 };

export const QuoteLineInput = z.object({
  /** null: free text, with its own name and VAT */ productId: Id.nullable().default(null), name: z.string().trim().max(300).default(""), qty: Quantity.positive().max(1_000_000), unitPrice: Money, discount: Discount.default(NONE),
  vatRate: z.number().min(0).max(100).default(0),
}).refine((l) => l.productId || l.name, { path: ["name"], message: "Say what it is" });
export const QuotationInput = z.object({
  branchId: Id, customerId: Id.nullable().default(null), name: z.string().trim().min(1).max(160), phone: optText(30), address: optText(500), validUntil: DhakaDate, terms: optText(4000), note: optText(1000),
  lines: z.array(QuoteLineInput).min(1).max(300), cartDiscount: Discount.default(NONE), /** what the screen showed */ total: Money, approvalIds: z.array(Id).max(10).default([]),
});
export type QuotationInput = z.infer<typeof QuotationInput>;
export type QuoteLineView = { pos: number; productId: string | null; name: string; qty: number; unitPrice: number; discount: { kind: "fixed" | "pct"; value: number }; lineDiscount: number; vatRate: number; sdRate: number; inclusive: boolean; total: number };
export type QuotationView = {
  id: string; number: string; branchId: string; customerId: string | null; name: string; phone: string | null; address: string | null; status: QuoteStatus; validUntil: string; terms: string | null; note: string | null;
  cartDiscount: { kind: "fixed" | "pct"; value: number }; subtotal: number; discountTotal: number; sdTotal: number; vatTotal: number; rounding: number; total: number; approvedBy: string | null;
  /** the sale made from it; a cancelled one lets the quotation be used again */ sale: { id: string; invoiceNo: string; void: boolean } | null; by: string; createdAt: string; lines: QuoteLineView[];
};
export const QuotationQuery = CursorQuery.extend({ q: z.string().trim().max(100).optional(), status: z.enum(QUOTE_STATUS).optional(), branchId: Id.optional(), customerId: Id.optional(), saleId: Id.optional() });
export type QuotationQuery = z.infer<typeof QuotationQuery>;
export type QuotationPage = { items: QuotationView[]; nextCursor: string | null; /** first page only */ summary: { open: number; openValue: number; accepted: number; converted: number; expired: number } | null };
export const QuoteStatusInput = z.object({ to: z.enum(["sent", "accepted", "refused"]) });
export type QuoteStatusInput = z.infer<typeof QuoteStatusInput>;
/** Which product a free-text line became: needed before it can be sold. Its quoted price stays. */
export const QuoteProductInput = z.object({ productId: Id });
export type QuoteProductInput = z.infer<typeof QuoteProductInput>;

export const ChallanInput = z.object({
  saleId: Id.nullish().transform((v) => v ?? null), quotationId: Id.nullish().transform((v) => v ?? null), name: z.string().trim().min(1).max(160), phone: optText(30), address: z.string().trim().min(3).max(500),
  vehicle: optText(60), driver: optText(120), driverPhone: optText(30), note: optText(500), lines: z.array(z.object({ pos: z.number().int().min(0).max(299), qty: Quantity.positive().max(1_000_000) })).min(1).max(300),
}).refine((c) => !!c.saleId !== !!c.quotationId, { path: ["saleId"], message: "A challan belongs to one sale or one quotation" });
export type ChallanInput = z.infer<typeof ChallanInput>;
export type ChallanView = {
  id: string; number: string; branchId: string; saleId: string | null; quotationId: string | null; /** invoice or quotation number */ from: string; name: string; phone: string | null; address: string; vehicle: string | null; driver: string | null; driverPhone: string | null; note: string | null;
  at: string; by: string; cancelledAt: string | null; cancelReason: string | null; lines: { pos: number; name: string; qty: number; serialNos: string[] }[];
};
export const ChallanQuery = CursorQuery.extend({ q: z.string().trim().max(100).optional(), branchId: Id.optional(), saleId: Id.optional(), quotationId: Id.optional() });
export type ChallanQuery = z.infer<typeof ChallanQuery>;
export type ChallanPage = { items: ChallanView[]; nextCursor: string | null };
/** What can still go out for a sale or quotation, and who it goes to. */
export type ChallanSource = { saleId: string | null; quotationId: string | null; from: string; branchId: string; name: string; phone: string | null; address: string | null; lines: { pos: number; name: string; qty: number; returned: number; delivered: number; left: number }[]; challans: ChallanView[] };
export const ChallanCancel = ReasonInput;
export type ChallanCancel = z.infer<typeof ChallanCancel>;
