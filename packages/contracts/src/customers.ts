import { z } from "zod";
import { normPhone } from "@devengine/core/team/permissions";
import type { Buckets } from "@devengine/core/khata";
import { CursorQuery, Id, Paisa, Quantity, cursorPage } from "./common.ts";
import type { MessageView, ReminderView, ShareLinkView } from "./khata.ts";
import type { GiftCardView, LoyaltyTxnView } from "./rewards.ts";

/** Customer profiles, groups and addresses (H3, H4). Balances change only through khata entries and points. */
const optText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || undefined);

export const CustomerInput = z.object({
  nameEn: z.string().trim().min(1).max(160), nameBn: optText(160),
  phone: z.string().trim().max(30).transform((p, ctx) => {
    const n = normPhone(p);
    if (!n) ctx.addIssue({ code: "custom", message: "Enter a Bangladesh mobile number" });
    return n ?? "";
  }),
  email: z.union([z.literal("").transform(() => undefined), z.email().max(200)]).nullish().transform((v) => v || undefined),
  priceListId: Id.nullable().default(null), creditLimit: Paisa.min(0).max(100_000_000_000).nullable().default(null),
  optInSms: z.boolean().default(true), /** no offers by SMS; left out = as it was */ noOffers: z.boolean().optional(), tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]), notes: optText(2000), groupId: Id.nullable().default(null),
  /** BIN, or the NID of a buyer without one: an invoice above Tk 2 lakh is reported with it (Mushak-6.10) */ taxId: optText(40),
  /** new customers only: what they already owe from the paper khata; below 0 = the shop owes them */ openingDue: Paisa.min(-100_000_000_000).max(100_000_000_000).optional(),
});
export type CustomerInput = z.infer<typeof CustomerInput>;

export const CustomerView = z.object({
  id: z.string(), nameEn: z.string(), nameBn: z.string().optional(), /** photo from their account on the shop's website */ avatar: z.string().nullable().optional(), phone: z.string(), email: z.string().optional(), priceListId: z.string().nullable(), creditLimit: z.number().nullable(), groupId: z.string().nullable(),
  /** > 0: owes the shop; < 0: the shop owes them */ due: z.number(), points: z.number(),
  optInSms: z.boolean(), noOffers: z.boolean().optional(), tags: z.array(z.string()), notes: z.string().optional(), taxId: z.string().optional(), createdAt: z.string(), updatedAt: z.string(), archivedAt: z.string().nullable(),
});
export type CustomerView = z.infer<typeof CustomerView>;
/** What this customer bought: voided sales left out, returns taken off. */
export const CustomerStats = z.object({ salesCount: z.number(), spent: z.number(), lastSaleAt: z.string().nullable() });
export type CustomerStats = z.infer<typeof CustomerStats>;

export const CustomerQuery = CursorQuery.extend({ limit: z.coerce.number().int().min(1).max(500).default(50), q: z.string().trim().max(100).optional(), archived: z.enum(["no", "yes", "all"]).default("no"),
  balance: z.enum(["all", "owing", "advance"]).default("all"), groupId: Id.optional(), sort: z.enum(["recent", "due"]).default("recent") });
export type CustomerQuery = z.infer<typeof CustomerQuery>;
export const CustomerPage = cursorPage(CustomerView.extend({ stats: CustomerStats }));
export type CustomerPage = z.infer<typeof CustomerPage>;

export const AddressInput = z.object({ label: z.string().trim().min(1).max(60), line: z.string().trim().min(3).max(300), area: optText(120), district: optText(60), phone: optText(30) });
export type AddressInput = z.infer<typeof AddressInput>;
export type AddressView = { id: string; label: string; line: string; area?: string; district?: string; phone?: string };

/** A dealer level: what one sale must come to, the least of each product, and when to suggest it. */
export const DealerLevelInput = z.object({
  minOrder: Paisa.min(0).max(100_000_000_000).default(0),
  rules: z.array(z.object({ productId: Id, minQty: Quantity.positive().max(1_000_000), step: Quantity.positive().max(1_000_000).optional() })).max(1000).default([])
    .refine((r) => new Set(r.map((x) => x.productId)).size === r.length, "Each product once"),
  suggest: z.object({ months: z.number().int().min(1).max(24), spent: Paisa.min(1).max(100_000_000_000) }).nullable().default(null),
});
export type DealerLevelInput = z.infer<typeof DealerLevelInput>;
/** A customer whose purchases reached a level above their own. Nobody is moved by itself. */
export type LevelSuggestion = { customerId: string; name: string; phone: string; groupId: string | null; toGroupId: string; months: number; spent: number };
export const CustomerGroupMove = z.object({ groupId: Id.nullable() });
export type CustomerGroupMove = z.infer<typeof CustomerGroupMove>;
export const CustomerGroupInput = z.object({ name: z.string().trim().min(2).max(80), nameBn: optText(80), priceListId: Id.nullable().default(null), discountPct: z.number().min(0).max(50, "A group discount is 0–50%").default(0),
  /** left out: as it was */ level: DealerLevelInput.nullable().optional() });
export type CustomerGroupInput = z.infer<typeof CustomerGroupInput>;
export type CustomerGroupView = { id: string; name: string; nameBn: string; priceListId: string | null; discountPct?: number; level?: { minOrder: number; rules: { productId: string; minQty: number; step?: number }[]; suggest: { months: number; spent: number } | null } };

/** Everything on a customer's page except the ledger and the sales, which come in pages. Null: not for this person's role. */
export type CustomerDetail = CustomerView & {
  stats: CustomerStats; addresses: AddressView[]; cards: GiftCardView[]; points: number; loyalty: LoyaltyTxnView[];
  khata: { ageing: Buckets; lastAt: string | null; reminder: ReminderView | null; messages: MessageView[]; links: ShareLinkView[] } | null;
  /** who changed what, without names of customers in it */ activity: { id: string; at: string; by: string; action: string; details: Record<string, unknown> }[];
};
