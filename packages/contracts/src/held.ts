import { z } from "zod";
import { Id, Paisa, Quantity } from "./common.ts";

/** Sales put on hold: any counter of the branch can take one, and only one counter gets it. */
const Money = Paisa.min(0).max(100_000_000_000);
const Discount = z.object({ kind: z.enum(["fixed", "pct"]), value: z.number().min(0).max(100_000_000_000) });
/** The till's own cart. Prices are worked out again when somebody takes it, so nothing here is trusted. */
export const HeldLine = z.object({
  key: z.string().max(80), productId: Id, qty: Quantity.positive().max(1_000_000), unitPrice: Money, discount: Discount,
  serialIds: z.array(Id).max(500).optional(), priceListId: z.string().max(80).nullish(), priceOverride: z.boolean().optional(), listPrice: Money.optional(),
  pack: z.object({ unitId: Id, name: z.string().max(40), nameBn: z.string().max(40).optional(), factor: z.number().positive(), qty: Quantity.positive(), price: Money, listPrice: Money.optional() }).optional(),
});
export const HeldCart = z.object({ lines: z.array(HeldLine).min(1).max(300), cartDiscount: Discount });
export type HeldCart = z.infer<typeof HeldCart>;
export const HoldInput = z.object({
  /** made by the till: sending it again changes nothing */ id: Id, branchId: Id, registerId: Id.nullable().default(null), customerId: Id.nullable().default(null),
  label: z.string().trim().max(80).default(""), cart: HeldCart, total: Money, /** when it was put aside, if that was without a connection */ at: z.iso.datetime().optional(),
});
export type HoldInput = z.infer<typeof HoldInput>;
export const HeldQuery = z.object({ branchId: Id });
export type HeldQuery = z.infer<typeof HeldQuery>;
export const TakeInput = z.object({ registerId: Id.nullable().default(null) });
export type TakeInput = z.infer<typeof TakeInput>;
export type HeldView = {
  id: string; branchId: string; registerId: string | null; label: string; customerId: string | null; cart: HeldCart; items: number; total: number; at: string; by: string; expiresAt: string;
};
