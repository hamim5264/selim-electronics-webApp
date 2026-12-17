import { z } from "zod";
import { CLAIM_RESULTS, JOB_KINDS, JOB_STATUS } from "@devengine/core/service";
import { CursorQuery, DhakaDate, Id, Paisa, Quantity, cursorPage } from "./common.ts";
import { Amount, PayMethod, Photo, optText } from "./khata.ts";
import { SALE_TENDERS } from "./sales.ts";

/** Warranty claims and repair jobs: one list, one job per device brought in. */
const Money = Paisa.min(0).max(100_000_000_000);
const id = Id.nullish().transform((v) => v ?? null);
const day = DhakaDate.nullish().transform((v) => v ?? null);

/** What can be changed while a job is open. */
const JobFields = z.object({
  customerId: id, name: z.string().trim().max(160).default(""), phone: z.string().trim().max(30).default(""),
  /** what was brought in, in words; taken from the product when one is named */ device: z.string().trim().max(200).default(""), serialNo: optText(80),
  problem: z.string().trim().min(2).max(1000), condition: optText(500), accessories: optText(500),
  technicianId: id, promisedOn: day, estimate: Money.nullish().transform((v) => v ?? null), serviceCharge: Money.default(0), supplierId: id,
});
/** Cash or a wallet taken before the work is done. It goes to the customer's khata and pays the bill at hand-over. */
export const JobAdvanceInput = z.object({ amount: Amount, method: PayMethod, trxId: optText(80), sessionId: id })
  .refine((a) => !a.sessionId || a.method === "cash", { path: ["sessionId"], message: "Only cash goes into the drawer" });
export type JobAdvanceInput = z.infer<typeof JobAdvanceInput>;
export const JobInput = JobFields.extend({
  kind: z.enum(JOB_KINDS), branchId: Id, /** set when it was bought here */ serialId: id, saleId: id, saleLine: z.number().int().min(0).max(299).nullish().transform((v) => v ?? null), productId: id,
  advance: JobAdvanceInput.nullish(),
});
export type JobInput = z.infer<typeof JobInput>;
export const JobChange = JobFields.extend({ version: z.number().int().min(1) });
export type JobChange = z.infer<typeof JobChange>;
export const JobMoveInput = z.object({ to: z.enum(JOB_STATUS), note: optText(500), /** who it was sent to */ supplierId: id });
export type JobMoveInput = z.infer<typeof JobMoveInput>;
export const JobNoteInput = z.object({ note: z.string().trim().min(1).max(1000) });
export type JobNoteInput = z.infer<typeof JobNoteInput>;
export const JobPhotoInput = z.object({ photo: Photo.refine((p) => !!p, "Choose a photo") });
export type JobPhotoInput = z.infer<typeof JobPhotoInput>;
export const MAX_JOB_PHOTOS = 4;
/** A part out of stock. `free`: covered by the warranty, so it isn't on the bill. */
export const JobPartInput = z.object({ productId: Id, qty: Quantity.positive().max(10_000), price: Money, free: z.boolean().default(false), serialIds: z.array(Id).max(100).default([]) });
export type JobPartInput = z.infer<typeof JobPartInput>;
/** `replaced`, for goods with a serial: the new piece is one of ours in stock (`serialId`), or one the supplier gave (`serialNo`). */
export const JobResultInput = z.object({ result: z.enum(CLAIM_RESULTS), note: optText(500), serialId: id, serialNo: optText(80) })
  .refine((r) => (r.result === "replaced" ? !(r.serialId && r.serialNo) : !r.serialId && !r.serialNo), { path: ["serialId"], message: "Pick the new piece, or type the number of the one the supplier gave" });
export type JobResultInput = z.infer<typeof JobResultInput>;
export const JobCancelInput = z.object({ reason: z.string().trim().min(3).max(300) });
export type JobCancelInput = z.infer<typeof JobCancelInput>;
/** Giving it back. Nothing to pay: leave the money out. Otherwise the same fields as a sale at the till. */
export const JobDeliverInput = z.object({
  /** made by the client: the same id is the same bill */ saleId: Id, registerId: id, sessionId: id, total: Money,
  payments: z.array(z.object({ method: z.enum(SALE_TENDERS), amount: Money, trxId: z.string().trim().max(80).optional() })).max(20).default([]),
  approvalIds: z.array(Id).max(10).default([]), note: optText(300),
});
export type JobDeliverInput = z.infer<typeof JobDeliverInput>;
export const JobTellInput = z.object({ channel: z.enum(["sms", "whatsapp"]) });
export type JobTellInput = z.infer<typeof JobTellInput>;

export const JobQuery = CursorQuery.extend({
  /** number, phone, name, device or serial */ q: z.string().trim().max(100).optional(), kind: z.enum(JOB_KINDS).optional(), status: z.enum(JOB_STATUS).optional(), /** every job that isn't finished; ignored with a status */ open: z.stringbool().default(false),
  technicianId: Id.optional(), branchId: Id.optional(), late: z.stringbool().default(false), customerId: Id.optional(), saleId: Id.optional(), serialId: Id.optional(),
});
export type JobQuery = z.infer<typeof JobQuery>;
export const JobRow = z.object({
  id: z.string(), number: z.string(), kind: z.enum(JOB_KINDS), status: z.enum(JOB_STATUS), branchId: z.string(), customerId: z.string().nullable(), name: z.string(), phone: z.string(), device: z.string(), serialNo: z.string().nullable(), problem: z.string(),
  technicianId: z.string().nullable(), technicianName: z.string().nullable(), promisedOn: z.string().nullable(), late: z.boolean(), estimate: z.number().nullable(), createdAt: z.string(), closedAt: z.string().nullable(),
});
export type JobRow = z.infer<typeof JobRow>;
export const JobPage = cursorPage(JobRow).extend({ /** first page only, with the same branch and kind */ counts: z.object({ status: z.record(z.string(), z.number()), late: z.number() }).nullable() });
export type JobPage = z.infer<typeof JobPage>;

export const JobPartView = z.object({ id: z.string(), productId: z.string(), name: z.string(), qty: z.number(), price: z.number(), free: z.boolean(), serialNos: z.array(z.string()), /** only for people who see costs */ cost: z.number().nullable(), by: z.string(), at: z.string() });
export type JobPartView = z.infer<typeof JobPartView>;
export const JOB_EVENTS = ["created", "status", "note", "changed", "part_added", "part_removed", "photo", "advance", "result", "told", "delivered", "cancelled"] as const;
export type JobEventView = { id: string; kind: (typeof JOB_EVENTS)[number]; from: string | null; to: string | null; note: string | null; at: string; by: string };
export type JobDetail = JobRow & {
  condition: string | null; accessories: string | null; productId: string | null; serialId: string | null; saleId: string | null; invoiceNo: string | null; soldAt: string | null; warrantyUntil: string | null; warranty: "in" | "over" | "none";
  supplierId: string | null; supplierName: string | null; serviceCharge: number; result: (typeof CLAIM_RESULTS)[number] | null; resultNote: string | null; /** the new piece */ replacement: { serialId: string; serialNo: string } | null;
  parts: JobPartView[]; events: JobEventView[]; /** GET …/service/jobs/:id/photos/:photoId */ photos: string[]; /** advances taken for this job and not given back */ advance: number; /** what the customer has in hand at the shop (their khata is below zero) */ credit: number;
  /** the bill made at hand-over */ bill: { saleId: string; invoiceNo: string; total: number } | null; by: string; version: number;
};
/** What the hand-over bill comes to, worked out the way the till does. `credit` can pay part of it by khata. */
export type JobBill = { lines: { name: string; qty: number; unitPrice: number; total: number }[]; subtotal: number; discount: number; vat: number; rounding: number; total: number; credit: number };

/** Is it under warranty? By serial or IMEI, or by invoice number (then every item of the invoice with a warranty). */
export type WarrantyHit = {
  serialId: string | null; serialNo: string | null; productId: string; productName: string; state: "in" | "over" | "none"; warrantyUntil: string | null; saleId: string | null; saleLine: number | null; invoiceNo: string | null; soldAt: string | null;
  customer: { id: string; name: string; phone: string } | null; openJob: { id: string; number: string } | null;
};
/** Somebody who works here and can be given a job. */
export type JobTechnician = { id: string; name: string };
