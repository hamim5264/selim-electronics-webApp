import { z } from "zod";
import { GIFT_CARD_MAX, GIFT_CARD_MIN } from "@devengine/core/rewards";
import { CursorQuery, Id, Paisa, cursorPage } from "./common.ts";
import { PayMethod, optText } from "./khata.ts";

/** Gift cards, store credit and loyalty points (H4). The programme's rules are the `loyalty` settings section. */
const CardMoney = { amount: Paisa.min(GIFT_CARD_MIN, "A gift card is at least ৳100").max(GIFT_CARD_MAX, "A gift card can't be more than ৳1,00,000"), method: PayMethod, trxId: optText(80), branchId: Id, sessionId: Id.nullish().transform((v) => v ?? null), note: optText(200) };
const paid = (m: { method: string; trxId?: string; sessionId: string | null }, ctx: z.RefinementCtx) => {
  if (m.method !== "cash" && !m.trxId) ctx.addIssue({ code: "custom", path: ["trxId"], message: "Enter the payment reference" });
  if (m.method !== "cash" && m.sessionId) ctx.addIssue({ code: "custom", path: ["sessionId"], message: "Only cash goes into the drawer" });
};
export const GiftCardInput = z.object({ ...CardMoney, customerId: Id.nullish().transform((v) => v ?? null), expiresAt: z.iso.datetime({ offset: true }).nullish().transform((v) => v ?? null) }).superRefine(paid);
export type GiftCardInput = z.infer<typeof GiftCardInput>;
export const TopUpInput = z.object(CardMoney).superRefine(paid);
export type TopUpInput = z.infer<typeof TopUpInput>;

export const GiftCardView = z.object({
  id: z.string(), code: z.string(), kind: z.enum(["gift", "store_credit"]), initial: z.number(), balance: z.number(), customerId: z.string().nullable(), expiresAt: z.string().nullable(), status: z.enum(["active", "void"]), createdAt: z.string(), by: z.string(),
});
export type GiftCardView = z.infer<typeof GiftCardView>;
export type GiftCardTxnView = {
  id: string; cardId: string; kind: "issue" | "topup" | "redeem" | "refund" | "void" | "expire"; amount: number; saleId: string | null; returnId: string | null; method: string | null; trxId?: string; branchId: string | null; sessionId: string | null; at: string; by: string; note?: string;
};
export type GiftCardDetail = { card: GiftCardView; txns: GiftCardTxnView[] };
export const GiftCardQuery = CursorQuery.extend({ limit: z.coerce.number().int().min(1).max(500).default(200), q: z.string().trim().max(60).optional(), kind: z.enum(["gift", "store_credit"]).optional(), customerId: Id.optional() });
export type GiftCardQuery = z.infer<typeof GiftCardQuery>;
/** `liability`: what is left on cards that still work, first page only. */
export const GiftCardPage = cursorPage(GiftCardView).extend({
  liability: z.number().nullable(), /** usable cards, what was paid for cards, what was spent with them; first page only */ totals: z.object({ active: z.number(), sold: z.number(), spent: z.number() }).nullable(),
});
export type GiftCardPage = z.infer<typeof GiftCardPage>;
export const CardLookup = z.object({ code: z.string().trim().min(4).max(40) });
export type CardLookup = z.infer<typeof CardLookup>;

export type LoyaltyTxnView = { id: string; customerId: string; kind: "earn" | "redeem" | "reverse" | "refund" | "expire" | "adjust"; points: number; saleId: string | null; returnId: string | null; note?: string; at: string; by: string };
/** `points`: everybody's, together. */
export type LoyaltyOverview = { points: number; members: number; /** points this month */ month: { earned: number; redeemed: number }; txns: LoyaltyTxnView[] };
export const PointsInput = z.object({ customerId: Id, points: z.number().int().min(-10_000_000).max(10_000_000).refine((n) => n !== 0, "Enter whole points"), note: z.string().trim().min(3, "Give a reason").max(200) });
export type PointsInput = z.infer<typeof PointsInput>;
