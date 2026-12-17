import { z } from "zod";
import { Id, Paisa, Quantity } from "./common.ts";

/** What to buy, from how fast it sells. */
export const ReorderQuery = z.object({ branchId: Id, window: z.coerce.number().pipe(z.union([z.literal(30), z.literal(60), z.literal(90)])).default(30), days: z.coerce.number().int().min(1).max(180).default(30) });
export type ReorderQuery = z.infer<typeof ReorderQuery>;
export type ReorderItem = {
  productId: string; name: string; sku: string; supplierId: string | null; /** what it cost last time */ cost: number; decimals: number; onHand: number; reserved: number; onOrder: number; reorderLevel: number | null;
  sold: number; daysOut: number; perDay: number; daysLeft: number | null; suggested: number;
};
export type ReorderView = { items: ReorderItem[]; more: number };
/** One draft order per supplier, all or none. */
export const ReorderCreate = z.object({
  branchId: Id, orders: z.array(z.object({ supplierId: Id, lines: z.array(z.object({ productId: Id, qty: Quantity.positive().max(10_000_000), cost: Paisa.min(0).max(100_000_000_000) })).min(1).max(300) })).min(1).max(50),
}).refine((i) => new Set(i.orders.map((o) => o.supplierId)).size === i.orders.length, { path: ["orders"], message: "One order for each supplier" });
export type ReorderCreate = z.infer<typeof ReorderCreate>;
