import { z } from "zod";
import { CASH_REASONS, cashNoteNeeded, denomTotal, type SessionSummary } from "@devengine/core/cash";
import { CursorQuery, Id, Paisa, cursorPage } from "./common.ts";

/** Registers (counters), their sessions and cash put in or taken out (H3). */
const Money = Paisa.min(0).max(100_000_000_000);
const Note = z.string().trim().max(500).optional().transform((v) => v || undefined);
const Denoms = z.record(z.string().regex(/^(1000|500|200|100|50|20|10|5|2|1)$/), z.number().int().min(0).max(100_000)).optional();
const sameAsNotes = (total: number, d: Record<string, number> | undefined) => !d || !denomTotal(d) || denomTotal(d) === total;

export const RegisterInput = z.object({ name: z.string().trim().min(1).max(60), branchId: Id });
export type RegisterInput = z.infer<typeof RegisterInput>;
/** `no` is the R1, R2… of receipts made without a connection; it never changes. */
export const RegisterView = z.object({ id: z.string(), no: z.number(), name: z.string(), branchId: z.string(), archivedAt: z.string().nullable() });
export type RegisterView = z.infer<typeof RegisterView>;

export const SessionOpenInput = z.object({ registerId: Id, float: Money, floatDenoms: Denoms }).refine((s) => sameAsNotes(s.float, s.floatDenoms), { path: ["float"], message: "The notes don't add up to the float" });
export type SessionOpenInput = z.infer<typeof SessionOpenInput>;
export const CashMoveInput = z.object({ kind: z.enum(["cash_in", "cash_out"]), reason: z.enum(CASH_REASONS), amount: Money.min(1), note: Note })
  .refine((m) => !cashNoteNeeded(m.reason) || !!m.note, { path: ["note"], message: "Add a note" });
export type CashMoveInput = z.infer<typeof CashMoveInput>;
export const SessionCloseInput = z.object({ counted: Money, countedDenoms: Denoms, note: Note, heldDiscarded: z.number().int().min(0).max(1000).optional() })
  .refine((s) => sameAsNotes(s.counted, s.countedDenoms), { path: ["counted"], message: "The notes don't add up to the counted cash" });
export type SessionCloseInput = z.infer<typeof SessionCloseInput>;

export const CashMoveView = z.object({ id: z.string(), sessionId: z.string(), kind: z.enum(["cash_in", "cash_out"]), reason: z.enum(CASH_REASONS), amount: z.number(), note: z.string().optional(), at: z.string(), by: z.string() });
export type CashMoveView = z.infer<typeof CashMoveView>;
/** `expected`, `variance` and `summary` are null for people who close without seeing what the drawer should hold. */
export type SessionView = {
  id: string; number: string; registerId: string; branchId: string; status: "open" | "closed"; openedBy: string; openedAt: string; float: number; floatDenoms?: Record<string, number>;
  closedBy: string | null; closedAt: string | null; counted: number | null; countedDenoms?: Record<string, number>; expected: number | null; variance: number | null;
  note?: string; heldDiscarded?: number; summary: SessionSummary | null; moves: CashMoveView[];
};
export const SessionQuery = CursorQuery.extend({ registerId: Id.optional(), branchId: Id.optional(), status: z.enum(["open", "closed"]).optional() });
export type SessionQuery = z.infer<typeof SessionQuery>;
export const SessionPage = cursorPage(z.custom<SessionView>());
export type SessionPage = z.infer<typeof SessionPage>;
