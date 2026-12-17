import { z } from "zod";
import type { FinanceView as Finance } from "@devengine/core/reports/facts";
import { MAX_DAYS, type ReportOut } from "@devengine/core/reports/kit";
import type { VatSummary } from "@devengine/core/reports/vat";
import type { Turnover, VatStatus } from "@devengine/core/vat";
import { DhakaDate, Id, Paisa } from "./common.ts";

/** Reports, the VAT centre, the finance page and exports (H9). */

const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
const inOrder = <T extends { from: string; to: string }>(q: T, ctx: z.RefinementCtx) => {
  const n = days(q.from, q.to);
  if (n < 1) ctx.addIssue({ code: "custom", path: ["to"], message: "The last day is before the first" });
  else if (n > MAX_DAYS) ctx.addIssue({ code: "custom", path: ["from"], message: `At most ${MAX_DAYS} days at once` });
};
/** Both days count. No branch: every branch this person works at. */
export const ReportQuery = z.object({ from: DhakaDate, to: DhakaDate, branch: Id.optional() }).superRefine(inOrder);
export type ReportQuery = z.infer<typeof ReportQuery>;
/** Long lists are cut in the answer (`more` says by how much); an export has every row. */
export type ReportView = ReportOut;
export const REPORT_ROWS = 2000;
export type FinanceView = Finance;

export const VatMonthQuery = z.object({ month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "YYYY-MM"), branch: Id.optional() });
export type VatMonthQuery = z.infer<typeof VatMonthQuery>;
export type VatMonthView = VatSummary & { counts: { sales: number; purchases: number; returns: number; debits: number } };
export type TurnoverView = { status: VatStatus; turnover: Turnover; /** what the shop typed for the months before DevEngine */ before: Record<string, number> };
/** Monthly sales before the shop used DevEngine, for the 12-month limit. */
export const TurnoverInput = z.object({ before: z.record(z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/), Paisa.min(0).max(1_000_000_000_000)).refine((m) => Object.keys(m).length <= 36, "Too many months") });
export type TurnoverInput = z.infer<typeof TurnoverInput>;

/** Mushak-6.8: the price of a sale went up after the invoice. `amount` includes VAT. */
export const DebitNoteInput = z.object({ saleId: Id, amount: Paisa.positive().max(100_000_000_000), reason: z.string().trim().min(3).max(300) });
export type DebitNoteInput = z.infer<typeof DebitNoteInput>;
export type DebitNoteView = { id: string; number: string; saleId: string; amount: number; vat: number; reason: string; at: string; by: string };
export const MUSHAK_KINDS = ["transfer", "credit", "debit"] as const;

export const ExportInput = z.object({ report: z.string().max(60), from: DhakaDate, to: DhakaDate, branchId: Id.nullable().default(null), format: z.enum(["csv", "pdf", "xlsx"]), lang: z.enum(["en", "bn"]).default("en") }).superRefine(inOrder);
export type ExportInput = z.infer<typeof ExportInput>;
export type ExportView = { id: string; status: "queued" | "running" | "done" | "failed"; fileName: string; createdAt: string; /** the file is removed after this */ expiresAt: string; error?: string };
