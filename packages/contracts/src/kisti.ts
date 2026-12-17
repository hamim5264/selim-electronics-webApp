import { z } from "zod";
import { KISTI_EVERY, MAX_KISTI, type DueState } from "@devengine/core/kisti";
import { CursorQuery, DhakaDate, Id, Paisa, cursorPage } from "./common.ts";
import { Amount, PayMethod, Photo, optText } from "./khata.ts";

/** Kisti: a schedule over what a customer owes for one sale. The debt itself stays in the khata. */
const Money = Paisa.min(0).max(100_000_000_000);
const id = Id.nullish().transform((v) => v ?? null);
const Nid = z.string().trim().regex(/^(\d{10}|\d{13}|\d{17})?$/, "10, 13 or 17 digits").nullish().transform((v) => v || undefined);

export const Guarantor = z.object({ name: optText(160), phone: optText(30), nid: Nid, address: optText(300) });
export type Guarantor = z.infer<typeof Guarantor>;
export const KistiInput = z.object({
  saleId: Id, count: z.number().int().min(1).max(MAX_KISTI), every: z.enum(KISTI_EVERY), first: DhakaDate,
  /** added to what the customer owes, as its own khata entry */ charge: Money.default(0),
  guarantor: Guarantor.default({ name: undefined, phone: undefined, nid: undefined, address: undefined }), guarantorPhoto: Photo, remind: z.boolean().default(true), note: optText(500),
});
export type KistiInput = z.infer<typeof KistiInput>;
export const KistiChange = z.object({ guarantor: Guarantor, guarantorPhoto: Photo, remind: z.boolean(), note: optText(500) });
export type KistiChange = z.infer<typeof KistiChange>;
export const KistiPayInput = z.object({ amount: Amount, method: PayMethod, trxId: optText(80), branchId: id, sessionId: id, note: optText(200) })
  .refine((e) => !e.sessionId || e.method === "cash", { path: ["sessionId"], message: "Only cash goes into the drawer" });
export type KistiPayInput = z.infer<typeof KistiPayInput>;
/** The plan ends; what is still owed stays in the khata. `chargeOff`: the kisti charge is taken off it. */
export const KistiCloseInput = z.object({ reason: z.string().trim().min(3).max(300), chargeOff: z.boolean().default(false) });
export type KistiCloseInput = z.infer<typeof KistiCloseInput>;
export const KistiRemindInput = z.object({ channel: z.enum(["sms", "whatsapp"]) });
export type KistiRemindInput = z.infer<typeof KistiRemindInput>;

export const KISTI_TABS = ["today", "late", "running", "finished"] as const;
export type KistiTab = (typeof KISTI_TABS)[number];
export const KistiQuery = CursorQuery.extend({ tab: z.enum(KISTI_TABS).default("running"), q: z.string().trim().max(100).optional(), branchId: Id.optional(), customerId: Id.optional() });
export type KistiQuery = z.infer<typeof KistiQuery>;
export const KISTI_STATUS = ["running", "finished", "cancelled"] as const;
export const KistiRow = z.object({
  id: z.string(), number: z.string(), status: z.enum(KISTI_STATUS), customerId: z.string(), name: z.string(), phone: z.string(), saleId: z.string(), invoiceNo: z.string(), branchId: z.string(), every: z.enum(KISTI_EVERY), count: z.number(),
  total: z.number(), paid: z.number(), left: z.number(), late: z.number(), dueToday: z.number(), nextDue: z.string().nullable(), nextAmount: z.number(), daysLate: z.number(), remind: z.boolean(), createdAt: z.string(),
});
export type KistiRow = z.infer<typeof KistiRow>;
const Sum = z.object({ plans: z.number(), amount: z.number() });
export const KistiPage = cursorPage(KistiRow).extend({ /** first page only, for the same branch: what should come in */ summary: z.object({ today: Sum, late: Sum, running: Sum }).nullable() });
export type KistiPage = z.infer<typeof KistiPage>;

export type KistiPayment = { id: string; /** the khata entry it is */ entryId: string; at: string; /** negative: undone */ amount: number; kind: "paid" | "returned"; method: string | null; note: string | null; by: string };
export type KistiDetail = KistiRow & {
  saleTotal: number; soldAt: string; /** paid at the till */ down: number; principal: number; charge: number; returned: number; dues: { dueOn: string; amount: number; paid: number; left: number; state: DueState }[]; payments: KistiPayment[];
  /** the NID is null for people who may not make plans */ guarantor: { name: string | null; phone: string | null; nid: string | null; address: string | null; hasPhoto: boolean }; note: string | null; closeReason: string | null; closedAt: string | null; by: string; /** what the customer owes in all */ due: number;
};
/** Can this sale be paid by kisti? `amount`: what is still on credit for it and not in another plan. */
export type KistiOffer = { planId: string | null; amount: number; customerId: string | null; down: number };
