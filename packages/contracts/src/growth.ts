import { z } from "zod";
import { AD_EVENTS, ORDER_MOMENTS, WALLET_METHODS, WA_USES, WA_VARS, normalTrx, waTemplateOk, type GrowthSettings, type OrderMoment, type WaTemplates, type WalletMethod } from "@devengine/core/growth";
import { CursorQuery, Id } from "./common.ts";
import { optText } from "./khata.ts";
import { BdPhone } from "./orders.ts";

/**
 * The website's growth tools: settings, unfinished orders, order messages, what ad networks are told, the shop's own
 * WhatsApp number, money sent to the shop's own wallet, and a courier's history of a phone number.
 */

// ── settings, saved part by part ──────────────────────────────────────────────────────
const Words = z.string().trim().min(5).max(600);
const When = z.object({ on: z.boolean(), bn: Words, en: Words });
export const GROWTH_INPUT = {
  unfinished: z.object({ on: z.boolean(), keepDays: z.number().int().min(1).max(90), sms: z.object({ on: z.boolean(), afterMinutes: z.number().int().min(15).max(1440), text: Words }) }),
  orders: z.object({ lang: z.enum(["bn", "en"]), moments: z.object(Object.fromEntries(ORDER_MOMENTS.map((m) => [m, When])) as Record<OrderMoment, typeof When>) }),
  tracking: z.object({
    tiktokPixelId: z.string().trim().max(40).regex(/^[A-Z0-9]*$/, "Capital letters and digits, as TikTok shows it"), purchase: z.enum(["placed", "confirmed"]),
    facebook: z.object({ on: z.boolean(), testCode: z.string().trim().max(40).regex(/^\w*$/) }), tiktok: z.object({ on: z.boolean(), testCode: z.string().trim().max(40).regex(/^\w*$/) }),
    /** only when it changes; null takes it away. Never sent back. */ facebookToken: z.string().trim().min(20).max(1000).nullish(), tiktokToken: z.string().trim().min(10).max(1000).nullish(),
  }),
  wallet: z.object({ full: z.boolean(), delivery: z.boolean() }),
  channels: z.object({ channels: z.object(Object.fromEntries(WA_USES.map((u) => [u, z.enum(["sms", "whatsapp"])])) as Record<(typeof WA_USES)[number], z.ZodEnum<{ sms: "sms"; whatsapp: "whatsapp" }>>), smsFallback: z.boolean() }),
  reviews: z.object({ on: z.boolean() }),
} as const;
export type GrowthPart = keyof typeof GROWTH_INPUT;
export type GrowthInputs = { [K in GrowthPart]: z.infer<(typeof GROWTH_INPUT)[K]> };
export const GROWTH_PARTS = Object.keys(GROWTH_INPUT) as GrowthPart[];
/** `seen`: the version the form was opened with. */
export const GrowthSaveInput = z.object({ seen: z.number().int().min(0), value: z.unknown() });
export type GrowthSaveInput = z.infer<typeof GrowthSaveInput>;

export type WalletNumber = { method: WalletMethod; number: string; type: string };
export type WhatsappView = {
  phoneNumberId: string; businessId: string; number: string | null; templates: WaTemplates; problem: string | null; connectedAt: string; /** Meta's last delivery report */ heardAt: string | null;
  /** what to type in at Meta */ webhookUrl: string; /** shown once, right after it was made */ verifyToken?: string;
};
export type GrowthView = {
  version: number; settings: GrowthSettings; /** Facebook's pixel is set with the website's other settings */ pixelId: string; /** a key is stored */ tokens: { facebook: boolean; tiktok: boolean };
  /** the shop's numbers from Settings → Payment methods that can be used at checkout */ wallets: WalletNumber[]; whatsapp: WhatsappView | null;
  feeds: { google: string; facebook: string } | null;
};

// ── WhatsApp Business (Cloud API) ─────────────────────────────────────────────────────
export const WhatsappConnectInput = z.object({
  phoneNumberId: z.string().trim().regex(/^\d{5,25}$/, "Digits only"), businessId: z.string().trim().regex(/^\d{5,25}$/, "Digits only"),
  /** may be left out when it stays the same */ accessToken: z.string().trim().min(20).max(1000).optional(), appSecret: z.string().trim().regex(/^[a-f0-9]{20,64}$/i, "Copy it from App settings → Basic").optional(),
});
export type WhatsappConnectInput = z.infer<typeof WhatsappConnectInput>;
const Template = z.object({ name: z.string().trim().max(512), lang: z.string().trim().max(10), params: z.array(z.string().max(30)).max(10) });
export const WhatsappTemplatesInput = z.object({ templates: z.object({ receipt: Template.optional(), reminder: Template.optional(), order: Template.optional() }) })
  .superRefine((v, c) => { for (const u of WA_USES) { const t = v.templates[u]; if (t && !waTemplateOk(u, t)) c.addIssue({ code: "custom", path: ["templates", u], message: `Check the name, the language and the words (${WA_VARS[u].join(", ")})` }); } });
export type WhatsappTemplatesInput = z.infer<typeof WhatsappTemplatesInput>;
export const WhatsappTestInput = z.object({ use: z.enum(WA_USES), to: BdPhone });
export type WhatsappTestInput = z.infer<typeof WhatsappTestInput>;

// ── unfinished orders ─────────────────────────────────────────────────────────────────
/** Saved while somebody types in the website's checkout. Only a right phone number makes it a draft. */
export const DraftInput = z.object({
  /** made by the browser, one per cart */ visitor: Id, phone: BdPhone, name: z.string().trim().max(160).default(""), district: z.string().trim().max(80).default(""), upazila: z.string().trim().max(80).default(""), line: z.string().trim().max(500).default(""),
  items: z.array(z.object({ productId: Id, qty: z.number().int().min(1).max(999) })).min(1).max(50),
});
export type DraftInput = z.infer<typeof DraftInput>;
export const DRAFT_STATUS = ["new", "called", "won", "lost"] as const;
export type DraftStatus = (typeof DRAFT_STATUS)[number];
export type DraftView = {
  id: string; name: string; phone: string; district: string; upazila: string; line: string; items: { productId: string; name: string; qty: number; price: number }[]; value: number; status: DraftStatus; note: string | null; orderId: string | null; orderNo: string | null;
  smsAt: string | null; by: string | null; createdAt: string; seenAt: string;
};
export const DraftQuery = CursorQuery.extend({ status: z.enum(DRAFT_STATUS).optional(), q: z.string().trim().max(80).optional() });
export type DraftQuery = z.infer<typeof DraftQuery>;
/** `lost` and `won`: the value of the last 30 days. `open`: what can still be won back. */
export type DraftPage = { items: DraftView[]; nextCursor: string | null; summary: { counts: Record<DraftStatus, number>; open: number; lost: number; won: number } | null };
export const DraftUpdateInput = z.object({ status: z.enum(DRAFT_STATUS), note: optText(500), /** won: the order made from it */ orderId: Id.optional() });
export type DraftUpdateInput = z.infer<typeof DraftUpdateInput>;

// ── ad tracking ───────────────────────────────────────────────────────────────────────
const short = (n: number) => z.string().trim().max(n).optional().catch(undefined);
/** What the pixels left in the browser, so a network knows its own click again. */
export const AdClick = z.object({ fbp: short(100), fbc: short(300), ttp: short(100), ttclid: short(600), url: short(600) });
export type AdClick = z.infer<typeof AdClick>;
/** Looked at, put in the cart, started the checkout. A purchase is never taken from a browser's word. */
export const StoreEventInput = AdClick.extend({ name: z.enum(AD_EVENTS).exclude(["Purchase"]), eventId: z.string().regex(/^[\w-]{8,60}$/), productId: Id.optional(), value: z.number().int().min(0).max(10_000_000_000).optional() });
export type StoreEventInput = z.infer<typeof StoreEventInput>;
export type TrackingEventView = { id: string; provider: "facebook" | "tiktok"; event: string; orderNo: string | null; status: "held" | "waiting" | "sent" | "failed"; attempts: number; error: string | null; at: string; sentAt: string | null };
export type TrackingLog = { items: TrackingEventView[]; /** of the last 24 hours */ day: { sent: number; failed: number; waiting: number } };

// ── money sent to the shop's own number ───────────────────────────────────────────────
/** What the buyer types after sending the money. */
export const WalletInput = z.object({
  method: z.enum(WALLET_METHODS), trxId: z.string().max(40).transform((v, c) => { const t = normalTrx(v); if (!t) c.addIssue({ code: "custom", message: "Copy the TrxID from the message you got" }); return t ?? ""; }),
  /** the last digits of the number it was sent from */ sender: z.string().trim().regex(/^\d{3,11}$/, "The last digits of your number"),
});
export type WalletInput = z.infer<typeof WalletInput>;
export type WalletPaymentView = {
  id: string; orderId: string; orderNo: string; name: string; phone: string; method: WalletMethod; number: string; trxId: string; sender: string; amount: number; orderTotal: number; status: "waiting" | "confirmed" | "refused"; reason: string | null; by: string | null; at: string; decidedAt: string | null;
};
export const WalletPaymentQuery = z.object({ status: z.enum(["waiting", "confirmed", "refused"]).optional(), orderId: Id.optional() });
export type WalletPaymentQuery = z.infer<typeof WalletPaymentQuery>;
export const WalletRefuseInput = z.object({ reason: optText(300) });

// ── what couriers say about a number ──────────────────────────────────────────────────
export const CourierHistoryQuery = z.object({ phone: BdPhone });
export type CourierHistoryQuery = z.infer<typeof CourierHistoryQuery>;
export type CourierHistoryRow = { courier: string; name: string; nameBn: string; delivered: number; returned: number; at: string; /** it didn't answer: nothing is known */ error: string | null };
/** `asked`: how many connected couriers can be asked at all. */
export type CourierHistoryView = { asked: number; rows: CourierHistoryRow[] };

/** What the website needs to know, in its /info. */
export type StoreGrowth = {
  /** details typed at the checkout are kept, for how many days */ drafts: number | null; wallets: WalletNumber[]; walletFull: boolean; walletDelivery: boolean;
  tiktokPixelId: string; /** what happens here is also told from the server */ server: boolean; purchase: "placed" | "confirmed"; reviews: boolean;
};
