import { z } from "zod";
import { CursorQuery, DhakaDate, Id, cursorPage } from "./common.ts";
import { Amount, PayMethod, Photo, optText } from "./khata.ts";
import type { SerialRow } from "./serials.ts";

/** Phones and other goods bought from people, with a record of who sold them. */
export const GRADES = ["A", "B", "C", "D"] as const;
export const UsedInput = z.object({
  branchId: Id, productId: Id, serial: optText(80), grade: z.enum(GRADES), condition: optText(500), price: Amount,
  seller: z.object({ name: z.string().trim().min(2).max(160), phone: z.string().trim().min(5).max(30), nid: z.string().trim().regex(/^(\d{10}|\d{13}|\d{17})$/, "10, 13 or 17 digits"), address: optText(300) }),
  nidPhoto: Photo, itemPhoto: Photo, method: PayMethod, reference: optText(80), /** the drawer the cash comes out of */ sessionId: Id.nullish().transform((v) => v ?? null), note: optText(500),
  /** the seller said it is theirs to sell, and signs the paper */ statement: z.literal(true),
}).superRefine((p, ctx) => {
  if (p.sessionId && p.method !== "cash") ctx.addIssue({ code: "custom", path: ["sessionId"], message: "Only cash comes out of the drawer" });
});
export type UsedInput = z.infer<typeof UsedInput>;
export const UsedQuery = CursorQuery.extend({ /** seller, phone, serial, number or product */ q: z.string().trim().max(100).optional(), branchId: Id.optional(), from: DhakaDate.optional(), to: DhakaDate.optional() });
export type UsedQuery = z.infer<typeof UsedQuery>;
export const UsedView = z.object({
  id: z.string(), number: z.string(), branchId: z.string(), productId: z.string(), productName: z.string(), serial: z.string().nullable(), serialId: z.string().nullable(), /** where the piece is now */ serialStatus: z.string().nullable(), grade: z.enum(GRADES), condition: z.string().nullable(),
  /** null for people who don't see costs */ price: z.number().nullable(), method: PayMethod, reference: z.string().nullable(), fromDrawer: z.boolean(), seller: z.object({ name: z.string(), phone: z.string(), /** only for people who may buy */ nid: z.string().nullable(), address: z.string().nullable() }),
  hasNidPhoto: z.boolean(), hasItemPhoto: z.boolean(), note: z.string().nullable(), grnNumber: z.string(), at: z.string(), by: z.string(),
});
export type UsedView = z.infer<typeof UsedView>;
export const UsedPage = cursorPage(UsedView).extend({ /** of everything that matches; first page only */ total: z.object({ count: z.number(), amount: z.number().nullable() }).nullable() });
export type UsedPage = z.infer<typeof UsedPage>;
/** What the shop already knows about a serial before it is bought. */
export type UsedCheck = { imei: "length" | "check" | null; /** it can't be bought: it is here already */ inStock: SerialRow | null; /** sold here before */ known: SerialRow[]; /** bought from somebody before */ boughtBefore: { id: string; number: string; at: string }[] };
