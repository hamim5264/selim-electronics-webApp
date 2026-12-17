import { z } from "zod";
import type { OrderStatus } from "@devengine/core/orders";
import { MAX_QTY, PAY_CHOICES, type CartIssue, type CheckoutRule, type MenuItem, type PayChoice, type PolicyKind, type PublicStep, type StockState, type StoreSettings, type ThemeDoc } from "@devengine/core/storefront";
import { Id, Paisa } from "./common.ts";
import { optText } from "./khata.ts";
import { AdClick, WalletInput, type StoreGrowth } from "./growth.ts";
import { BdPhone, ShipToInput } from "./orders.ts";
import type { PublicReviews } from "./sales-pages.ts";

/**
 * The shop's public website (H6): everything under /store/:slug, read by the storefront app without sign-in. Nothing
 * here may hold what only the shop should know: costs, exact stock above what a cart can take, other customers.
 */

// ── the shop and its products ─────────────────────────────────────────────────────────
export type StoreCategory = { id: string; nameEn: string; nameBn: string; icon: string; parentId: string | null; /** has something to buy */ used: boolean };
export type StoreInfo = {
  slug: string; name: string; nameBn: string; /** public addresses; null = none */ logo: string | null; favicon: string | null; /** what our platform is called, for "Powered by" */ platform: string;
  /** draft = not published; closed = the shop can't be used now (suspended, or its plan has no store) */ status: "live" | "draft" | "closed";
  theme: ThemeDoc; menus: { header: MenuItem[]; footer: MenuItem[] };
  settings: Pick<StoreSettings, "logoText" | "tagline" | "accounts" | "whatsapp" | "messengerUrl" | "phone" | "social" | "seo" | "pixelId" | "ga4Id" | "closed" | "policies"> & { checkout: Pick<StoreSettings["checkout"], "cod" | "online" | "minOrder"> };
  categories: StoreCategory[]; brands: { id: string; name: string; used: boolean }[]; /** pages with a link of their own */ pages: { slug: string; title: string; titleBn: string | null }[];
  /** a payment gateway is connected: the delivery charge can be paid first */ canPay: boolean; /** shows "Powered by DevEngine" */ branded: boolean; /** this month's online orders are used up */ paused: boolean;
  /** Cloudflare Turnstile on codes and checkout; null = off */ captchaKey: string | null;
  /** the address search engines should know */ url: string;
  /** growth tools this shop uses; left out by the demo */ growth?: StoreGrowth;
};
export type PublicProduct = {
  id: string; slug: string; nameEn: string; nameBn: string | null; /** sizes: 480 and 1200 px */ img: { md: string; lg: string } | null; brand: string | null; categoryId: string | null;
  price: { min: number; max: number; mrp: number | null }; stock: { state: StockState; /** pieces left, only when few */ left: number | null }; hasVariants: boolean; warrantyMonths: number | null;
};
export type PublicVariant = { id: string; attributes: Record<string, string>; img: { md: string; lg: string } | null; price: number; mrp: number | null; stock: { state: StockState; left: number | null }; /** the most one order can take */ max: number };
export type ProductDetail = PublicProduct & {
  description: string; options: { name: string; values: string[] }[]; variants: PublicVariant[]; /** the most one order can take (without variants) */ maxQty: number; related: PublicProduct[]; updatedAt: string;
  /** cover first; empty when there is none */ photos?: { md: string; lg: string }[];
  sizeChart?: { name: string; nameBn: string; unit: "cm" | "inch"; columns: string[]; rows: string[][]; note?: string; noteBn?: string } | null;
  medicine?: { generic?: string; strength?: string; form?: string; manufacturer?: string; prescription: boolean } | null;
  /** approved ones, from buyers whose order arrived */ reviews?: PublicReviews;
};
/** Products of the home page's sections, by section id. */
export type StoreHome = { sections: Record<string, PublicProduct[]> };
export const StoreQuery = z.object({
  q: z.string().trim().max(80).optional(), cat: Id.optional(), brand: Id.optional(), min: z.coerce.number().int().min(0).optional(), max: z.coerce.number().int().min(0).optional(),
  sort: z.enum(["popular", "new", "price_asc", "price_desc"]).default("popular"), stock: z.literal("1").optional(), page: z.coerce.number().int().min(1).max(500).default(1),
});
export type StoreQuery = z.infer<typeof StoreQuery>;
export { STORE_PAGE_SIZE } from "@devengine/core/storefront";
export type StoreProducts = { items: PublicProduct[]; total: number; page: number; pages: number };
export type StorePageView = { slug: string; title: string; titleBn: string | null; body: string; updatedAt: string };
export type StoreSitemap = { products: { slug: string; at: string }[]; categories: string[]; pages: { slug: string; at: string }[]; policies: PolicyKind[] };
export const DeliveryQuery = z.object({ district: z.string().max(80), upazila: z.string().max(80).default(""), amount: z.coerce.number().int().min(0).default(0) });
export type DeliveryQuery = z.infer<typeof DeliveryQuery>;
export type DeliveryQuote = { charge: number; eta: string; zone: string; zoneBn: string };

// ── cart and checkout ─────────────────────────────────────────────────────────────────
const Item = z.object({ productId: Id, qty: z.number().int().min(1).max(MAX_QTY), /** price when it was added */ price: Paisa.min(0) });
const Items = z.array(Item).min(1).max(50).refine((l) => new Set(l.map((i) => i.productId)).size === l.length, "The same product twice");
export const CartInput = z.object({ items: z.array(Item).max(50) });
export type CartInput = z.infer<typeof CartInput>;
export type CartLine = {
  productId: string; qty: number; max: number; unitPrice: number; issue: CartIssue | null; /** null when the product is gone */ product: { slug: string; nameEn: string; nameBn: string | null; img: { md: string; lg: string } | null; attributes: Record<string, string> | null } | null;
};
export const QuoteInput = z.object({
  items: Items, district: z.string().max(80).default(""), upazila: z.string().max(80).default(""), coupon: z.string().trim().max(40).default(""), pay: z.enum(PAY_CHOICES),
  /** to say whether this buyer has to verify their number; empty while it is being typed */ phone: z.string().trim().max(40).default(""),
});
export type QuoteInput = z.infer<typeof QuoteInput>;
export type StoreQuote = {
  lines: { productId: string; name: string; qty: number; unitPrice: number; total: number }[]; subtotal: number; discount: number; vat: number; deliveryCharge: number; total: number;
  zone: { name: string; nameBn: string; eta: string } | null; promos: { id: string; name: string; amount: number }[]; coupon: { ok: boolean; reason: string | null } | null;
  payNow: number; cod: number; /** what must be done first */ rule: CheckoutRule; met: boolean; /** the number was proved already (signed in) */ verified: boolean; underMin: number | null;
};
export const CheckoutInput = z.object({
  /** made by the browser: the same id is the same order */ id: Id, items: Items, shipTo: ShipToInput, note: optText(500), coupon: z.string().trim().max(40).default(""), pay: z.enum(PAY_CHOICES),
  /** proof that the phone was verified (POST otp/verify) */ ticket: z.string().max(1000).optional(), /** what the page showed; a different result on the server is price_changed */ total: Paisa.min(0), captcha: z.string().max(3000).optional(),
  /** pay = wallet…: the money that was sent */ wallet: WalletInput.optional(), /** the draft this order finishes */ visitor: Id.optional(), ad: AdClick.optional(),
});
export type CheckoutInput = z.infer<typeof CheckoutInput>;
export type CheckoutDone = { orderNo: string; token: string; status: OrderStatus; payNow: number };

export const STORE_OTP_PURPOSES = ["checkout", "login", "subscribe"] as const;
export const StoreOtpInput = z.object({ phone: BdPhone, purpose: z.enum(STORE_OTP_PURPOSES), captcha: z.string().max(3000).optional() });
export type StoreOtpInput = z.infer<typeof StoreOtpInput>;
export const StoreOtpVerifyInput = z.object({ phone: BdPhone, purpose: z.enum(STORE_OTP_PURPOSES), code: z.string().trim().regex(/^\d{6}$/, "6 digits") });
export type StoreOtpVerifyInput = z.infer<typeof StoreOtpVerifyInput>;
export type StoreOtpSent = { retryAfter: number; /** development only */ devCode?: string };
export type StoreOtpVerified = { /** checkout: send it with the order */ ticket: string | null };

/** An order as its buyer sees it, behind a secret link. Links get passed on: no phone number, no street. */
export type StoreOrderView = {
  orderNo: string; token: string; status: OrderStatus; firstName: string; area: string; placedAt: string; items: { name: string; qty: number; total: number }[]; subtotal: number; discount: number; deliveryCharge: number; total: number; paid: number; cod: number;
  steps: PublicStep[]; courier: { name: string; trackingCode: string; url: string | null } | null;
  /** waiting for an online payment */ payment: { amount: number; until: string; attempts: number; /** the last try ended without money */ lastFailed: boolean } | null;
  /** money sent to the shop's own number: not looked at yet, or what the shop said */ wallet?: { state: "waiting" | "confirmed" | "refused"; method: string; trxId: string } | null;
  /** it arrived: these can be reviewed (null = already done) */ reviews?: { productId: string; name: string; done: boolean }[];
};
export const StoreTrackInput = z.object({ phone: z.string().trim().min(1).max(40), orderNo: z.string().trim().min(1).max(40) });
export type StoreTrackInput = z.infer<typeof StoreTrackInput>;

// ── customer accounts ─────────────────────────────────────────────────────────────────
export type StoreAddress = { id: string; name: string; phone: string; district: string; upazila: string; line: string };
export type StoreAccount = {
  phone: string; avatar: string | null; name: string | null; nameBn: string | null; /** null = the shop has no points */ points: number | null; addresses: StoreAddress[]; wishlist: PublicProduct[];
  orders: { orderNo: string; token: string; placedAt: string; pieces: number; total: number; status: OrderStatus; step: { en: string; bn: string } }[];
};
export type PayStart = { /** the gateway's page */ url: string };
export type StoreResolve = { slug: string };
export type { CartIssue, CheckoutRule, PayChoice, PublicStep };
