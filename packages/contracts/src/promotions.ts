import { z } from "zod";
import { PROMO_TYPES, normCode, type AppliedPromo, type CouponState, type Promotion } from "@devengine/core/promotions";
import { Id, Paisa, Quantity } from "./common.ts";

/** Offers and coupons (H4). A coupon is an offer with a code. The rules themselves are packages/core promotions. */
const Money = Paisa.min(0).max(100_000_000_000);
const Pct = z.number().min(0).max(100);
const Ids = z.array(Id).max(2000).optional();
const Count = z.number().int().min(1).max(1_000_000);

export const PromotionInput = z.object({
  name: z.string().trim().min(2).max(120), nameBn: z.string().trim().max(120).nullish().transform((v) => v || undefined), type: z.enum(PROMO_TYPES),
  scope: z.object({ all: z.boolean().optional(), productIds: Ids, categoryIds: Ids, brandIds: Ids }), value: Money, applyTo: z.enum(["each", "order"]).optional(),
  minQty: Quantity.min(0).max(1_000_000).optional(), minAmount: Money.optional(), buyQty: Count.optional(), getQty: Count.optional(), getPercentOff: Pct.optional(), bundleQty: Count.optional(),
  tiers: z.array(z.object({ minAmount: Money, pct: Pct })).max(20).optional(), channels: z.array(z.enum(["pos", "online"])).min(1).max(2), customerGroupIds: z.array(Id).max(200).optional(),
  startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }).nullish(), daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  hours: z.tuple([z.number().int().min(0).max(23), z.number().int().min(1).max(24)]).nullish(), priority: z.number().int().min(-1000).max(1000).default(0), stackable: z.boolean(), allowBelowMin: z.boolean().optional(),
  couponCode: z.string().max(40).nullish().transform((v) => (v ? normCode(v) || null : null)), usageLimit: Count.nullish(), perCustomerLimit: Count.nullish(), active: z.boolean(),
});
export type PromotionInput = z.infer<typeof PromotionInput>;
export const PromotionStateInput = z.object({ active: z.boolean().optional(), archived: z.boolean().optional() });
export type PromotionStateInput = z.infer<typeof PromotionStateInput>;
/** `used` and `given`: by sales that still stand. */
export type PromotionView = Promotion & { used: number; given: number; /** the same since the 1st */ month?: { used: number; given: number } };
/** What a till needs to work offers out by itself. `usedBy` only for offers limited per customer. */
export type TillPromotion = PromotionView & { usedBy?: Record<string, number> };

export const PreviewInput = z.object({
  lines: z.array(z.object({ productId: Id, qty: Quantity.positive().max(1_000_000), unitPrice: Money, discount: z.object({ kind: z.enum(["fixed", "pct"]), value: z.number().min(0) }).default({ kind: "fixed", value: 0 }) })).min(1).max(300),
  cartDiscount: z.object({ kind: z.enum(["fixed", "pct"]), value: z.number().min(0) }).optional(), customerId: Id.nullish(), couponCode: z.string().trim().max(40).nullish(), channel: z.enum(["pos", "online"]).default("pos"),
});
export type PreviewInput = z.infer<typeof PreviewInput>;
export type PreviewView = { perLine: number[]; promotions: AppliedPromo[]; coupon: CouponState | null; subtotal: number; discountTotal: number; vatTotal: number; sdTotal: number; rounding: number; total: number };
