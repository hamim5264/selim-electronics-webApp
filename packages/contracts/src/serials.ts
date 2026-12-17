import { z } from "zod";
import { CursorQuery, Id, cursorPage } from "./common.ts";
import { SERIAL_STATUS } from "./stock.ts";

/** Serial numbers and IMEIs: finding one in any state, and everything that happened to it. */
export const SerialQuery = CursorQuery.extend({
  q: z.string().trim().max(80).optional(), status: z.enum(SERIAL_STATUS).optional(), branchId: Id.optional(), productId: Id.optional(),
});
export type SerialQuery = z.infer<typeof SerialQuery>;

export const SerialRow = z.object({
  id: z.string(), serial: z.string(), productId: z.string(), productName: z.string(), status: z.enum(SERIAL_STATUS), branchId: z.string(),
  saleId: z.string().nullable(), invoiceNo: z.string().nullable(), customerName: z.string().nullable(), soldAt: z.string().nullable(), warrantyUntil: z.string().nullable(),
});
export type SerialRow = z.infer<typeof SerialRow>;
export const SerialPage = cursorPage(SerialRow).extend({ /** how many in each state; first page only */ counts: z.record(z.string(), z.number()).nullable() });
export type SerialPage = z.infer<typeof SerialPage>;

export const SERIAL_EVENTS = ["bought", "bought_used", "opening", "transfer_out", "transfer_in", "transfer_loss", "sold", "order", "returned", "void", "adjusted", "supplier_return", "claim", "repair", "used_in_job", "back_from_job", "replaced", "replacement"] as const;
export type SerialEventKind = (typeof SERIAL_EVENTS)[number];
export type SerialEvent = {
  at: string; kind: SerialEventKind; /** GRN-2026-0004, BR1-2026-000042, JOB-2026-0007 */ number: string | null;
  /** what to open: the id of the sale, the job, the used purchase, the supplier or the order */ open: { what: "sale" | "job" | "used" | "supplier" | "order"; id: string } | null;
  branchId: string | null; /** the supplier, the customer or the seller */ party: string | null; /** only for people who see costs */ cost: number | null; price: number | null;
  /** the other serial of a replacement, the reason of an adjustment, the problem of a job */ note: string | null; by: string | null;
};
/** The same number can belong to more than one product; the story is about the piece that was opened. */
export type SerialStory = {
  item: SerialRow; warranty: "in" | "over" | "none"; customer: { id: string; name: string; phone: string } | null; /** newest first */ events: SerialEvent[];
  /** an open claim or repair for this piece */ openJob: { id: string; number: string } | null; others: SerialRow[];
};
