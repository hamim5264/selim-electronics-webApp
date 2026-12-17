import { z } from "zod";
import { CursorQuery, DhakaDate, Id, cursorPage } from "./common.ts";
import { Amount, PayMethod, Photo, optText } from "./khata.ts";

/** What the shop spends besides stock (H4). With a session it comes out of that drawer. */
export const ExpenseInput = z.object({
  branchId: Id, categoryId: Id, amount: Amount, method: PayMethod, sessionId: Id.nullish().transform((v) => v ?? null), vendor: optText(160), note: optText(500), receipt: Photo, date: DhakaDate.nullish(),
}).refine((e) => !e.sessionId || e.method === "cash", { path: ["sessionId"], message: "Only cash comes out of the drawer" });
export type ExpenseInput = z.infer<typeof ExpenseInput>;
export const ExpenseView = z.object({
  id: z.string(), number: z.string(), branchId: z.string(), categoryId: z.string(), amount: z.number(), method: PayMethod, fromDrawer: z.boolean(), sessionId: z.string().nullable(), vendor: z.string().optional(), note: z.string().optional(),
  /** GET …/expenses/:id/receipt */ hasReceipt: z.boolean(), at: z.string(), by: z.string(), voidedAt: z.string().nullable(), voidReason: z.string().optional(),
});
export type ExpenseView = z.infer<typeof ExpenseView>;
export const ExpenseQuery = CursorQuery.extend({ limit: z.coerce.number().int().min(1).max(500).default(200), from: DhakaDate.optional(), to: DhakaDate.optional(), branchId: Id.optional(), categoryId: Id.optional() });
export type ExpenseQuery = z.infer<typeof ExpenseQuery>;
export const ExpensePage = cursorPage(ExpenseView).extend({ /** first page only; cancelled ones left out */ total: z.number().nullable() });
export type ExpensePage = z.infer<typeof ExpensePage>;

export const ExpenseCategoryInput = z.object({ nameEn: z.string().trim().min(1).max(80), nameBn: optText(80), icon: z.string().regex(/^[a-z_]{1,30}$/i).default("tag"), archived: z.boolean().default(false) });
export type ExpenseCategoryInput = z.infer<typeof ExpenseCategoryInput>;
export type ExpenseCategoryView = { id: string; nameEn: string; nameBn: string; icon: string; archivedAt: string | null };
