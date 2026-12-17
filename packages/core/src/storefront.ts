// The shop's own website (docs/phase-F): what its settings and theme look like, and the rules of cart, checkout,
// tracking and custom domains. Shared by the demo, the backend and the storefront app. Pure: no I/O.
import { normalizePhone } from "./smartPaste.ts";
import type { OrderStatus, RiskSnapshot } from "./orders.ts";

// ── shapes ──────────────────────────────────────────────────────────────────────
/** a theme from themes.ts; designs.ts says which plans get it */
export type ThemeKey = string;
/** How a theme draws things: font, card, button and header style. */
export type ThemeLook = {
  /** display, grotesk and tech bring their own letters for headings */ font: "sans" | "serif" | "rounded" | "display" | "grotesk" | "tech"; card: "border" | "shadow" | "flat"; button: "solid" | "pill" | "outline"; header: "classic" | "centered" | "dark";
  /** missing on stores saved before designs moved: the theme's own is used */ motion?: "off" | "calm" | "lively";
};
export type SectionType =
  | "announcement" | "hero" | "categories" | "products" | "flash_sale" | "brands" | "image_text" | "testimonials" | "trust" | "whatsapp" | "newsletter"
  | "features" | "listings" | "gallery" | "stats" | "steps" | "pricing" | "faq" | "menu" | "enquiry" | "visit" | "marquee";
/** One entry of a list section: a flat, a package, a question… Each section uses the parts it needs. */
export type SectionItem = { name: string; nameBn?: string; text: string; textBn?: string; image?: string; icon?: string; price?: string; tag?: string; link?: string };
export type SectionInstance = { id: string; type: SectionType; hidden?: boolean; settings: Record<string, unknown> };
export type ThemeTokens = { primary: string; accent: string; bg: string; text: string; radius: number; fontScale: number };
export type MenuItem = { id: string; label: string; labelBn?: string; href: string };
export type ThemeDoc = {
  themeKey: ThemeKey; tokens: ThemeTokens; home: SectionInstance[];
  /** missing on stores made before themes had a look: the theme's default is used */ look?: ThemeLook;
  /** the template the home sections started from, and the palette the colours came from (null = custom colours) */
  templateKey?: string; paletteKey?: string | null;
  header: {
    logoSize: number; search: boolean; sticky: boolean; /** false: a website people contact, not order from */ cart?: boolean;
    /** sections: the menu is made from the home page */ menu?: "own" | "sections"; /** a button beside the menu */ action?: { label: string; labelBn?: string; href: string } | null;
  };
  footer: { about: string; aboutBn?: string; address: string; showPayments: boolean; copyright: string };
};
export type PolicyKind = "privacy" | "returns" | "shipping" | "terms";
export type StoreSettings = {
  logoText: string; tagline: string;
  checkout: {
    cod: boolean; /** COD orders pay the delivery charge first */ advanceDeliveryCharge: "off" | "always" | "risk_based"; online: boolean;
    otpRequired: "never" | "cod_only" | "always"; /** paisa */ minOrder: number | null; guestCheckout: boolean;
  };
  accounts: boolean; whatsapp: string; messengerUrl: string; phone: string;
  social: { facebook: string; instagram: string; youtube: string };
  seo: { title: string; description: string; ogImage: string }; pixelId: string; ga4Id: string;
  closed: { on: boolean; message: string };
  policies: Record<PolicyKind, string>;
};
export type DomainStatus = "pending_dns" | "verifying" | "ssl" | "live" | "failed";
export const POLICY_KINDS: PolicyKind[] = ["shipping", "returns", "privacy", "terms"];

// ── what a new shop starts with ─────────────────────────────────────────────────
/** `service`: a business people contact through its website instead of ordering there. */
export function defaultStoreSettings(shop: { nameEn: string; phone: string }, kind: "shop" | "service" = "shop"): StoreSettings {
  const wa = normalizePhone(shop.phone) ?? "", service = kind === "service";
  return {
    logoText: shop.nameEn, tagline: service ? "" : "Genuine products · Cash on delivery",
    checkout: { cod: true, advanceDeliveryCharge: "risk_based", online: true, otpRequired: "cod_only", minOrder: null, guestCheckout: true },
    accounts: true, whatsapp: wa, messengerUrl: "", phone: shop.phone,
    social: { facebook: "", instagram: "", youtube: "" },
    seo: { title: service ? shop.nameEn : `${shop.nameEn} | Shop online`, description: service ? `${shop.nameEn}: see what we do and send us a message.` : `Order from ${shop.nameEn} with cash on delivery anywhere in Bangladesh.`, ogImage: "" },
    pixelId: "", ga4Id: "", closed: { on: false, message: "We're taking a short break. Message us on WhatsApp to order." },
    policies: {
      privacy: "We use your name, phone and address only to deliver your order and contact you about it. We never sell your data.",
      returns: "Unused items in their original packaging can be returned within 7 days. Call or WhatsApp us to arrange it.",
      shipping: "Inside Dhaka 1–2 days, outside Dhaka 2–4 days. The delivery charge is shown at checkout before you order.",
      terms: "Prices include VAT where it applies. Orders are confirmed by phone before they ship.",
    },
  };
}
export const defaultMenus = (): { header: MenuItem[]; footer: MenuItem[] } => ({
  header: [{ id: "m1", label: "Shop", labelBn: "পণ্য", href: "products" }, { id: "m2", label: "Track order", labelBn: "অর্ডার ট্র্যাক", href: "track" }, { id: "m3", label: "About", labelBn: "আমাদের সম্পর্কে", href: "pages/about" }],
  footer: [{ id: "f1", label: "Shipping", labelBn: "ডেলিভারি", href: "policies/shipping" }, { id: "f2", label: "Returns", labelBn: "ফেরত", href: "policies/returns" }, { id: "f3", label: "Privacy", labelBn: "গোপনীয়তা", href: "policies/privacy" }, { id: "f4", label: "Terms", labelBn: "শর্তাবলি", href: "policies/terms" }],
});
export const defaultAboutPage = (shopName: string, kind: "shop" | "service" = "shop") => ({
  slug: "about", title: "About us", titleBn: "আমাদের সম্পর্কে", published: true,
  body: kind === "service" ? `Write here who ${shopName} is, since when, and what you are known for.` : `${shopName} sells genuine products with cash on delivery across Bangladesh.\n\nVisit our shop or order here: we confirm every order by phone before it ships.`,
});

// ── stock and cart ──────────────────────────────────────────────────────────────
export type StockState = "in" | "low" | "out";
export const stockState = (qty: number, reorderLevel: number | null | undefined): StockState => (qty <= 0 ? "out" : Number.isFinite(qty) && (reorderLevel ?? 0) > 0 && qty <= reorderLevel! ? "low" : "in");
/** The most of one product in one cart. */
export const MAX_QTY = 99;
/** Products on one page of the catalogue. */
export const STORE_PAGE_SIZE = 24;
export type CartItem = { productId: string; qty: number; /** price when it was added: to show "price changed" */ price: number };
export type CartIssue = "price_changed" | "reduced" | "unavailable";
/** One cart line against today's price and stock. `now` = null: not sold online (any more). */
export function checkCartLine(item: CartItem, now: { price: number; free: number } | null): { unitPrice: number; qty: number; max: number; issue: CartIssue | null } {
  if (!now) return { unitPrice: 0, qty: 0, max: 0, issue: "unavailable" };
  const max = Math.max(0, Math.min(MAX_QTY, Math.floor(now.free))), qty = Math.min(item.qty, max);
  return { unitPrice: now.price, qty, max, issue: max === 0 ? "unavailable" : qty < item.qty ? "reduced" : now.price !== item.price ? "price_changed" : null };
}
/** Products have no weight of their own: half a kilo each, for the delivery charge. */
export const cartWeight = (pieces: number) => Math.max(0.5, pieces * 0.5);

// ── checkout ────────────────────────────────────────────────────────────────────
/** wallet, wallet_advance: sent to the shop's own bKash or Nagad number, which the shop then checks. */
export const PAY_CHOICES = ["cod", "cod_advance", "online", "wallet", "wallet_advance"] as const;
export type PayChoice = (typeof PAY_CHOICES)[number];
/** What is paid online before the order counts: everything, the delivery charge, or nothing. */
export const payNowOf = (pay: PayChoice, total: number, deliveryCharge: number) => (pay === "online" || pay === "wallet" ? total : pay === "cod_advance" || pay === "wallet_advance" ? Math.min(total, deliveryCharge) : 0);
export const isWallet = (pay: PayChoice) => pay === "wallet" || pay === "wallet_advance";
/** For the checkout's rules, money sent to the shop's own number counts like money paid through the gateway. */
const likeOnline = (pay: PayChoice): PayChoice => (pay === "wallet" ? "online" : pay === "wallet_advance" ? "cod_advance" : pay);

export type CheckoutRule = { otp: boolean; advance: boolean; reason: "" | "always_otp" | "cod_otp" | "always_advance" | "risk" };
/** What this buyer must do before the order is accepted: verify by OTP, pay the delivery charge first, or nothing. */
export function checkoutRule(s: Pick<StoreSettings, "checkout">, risk: Pick<RiskSnapshot, "level"> | null, choice: PayChoice): CheckoutRule {
  const c = s.checkout, pay = likeOnline(choice);
  if (pay === "online") return { otp: c.otpRequired === "always", advance: false, reason: c.otpRequired === "always" ? "always_otp" : "" };
  if (pay === "cod" && c.advanceDeliveryCharge === "always") return { otp: false, advance: true, reason: "always_advance" };
  const risky = risk?.level === "high" || risk?.level === "watch";
  if (pay === "cod" && risky && c.advanceDeliveryCharge === "risk_based") return { otp: true, advance: true, reason: "risk" }; // OTP *or* advance
  const otp = c.otpRequired === "always" || (c.otpRequired === "cod_only" && pay !== "cod_advance");
  return { otp, advance: false, reason: otp ? (c.otpRequired === "always" ? "always_otp" : "cod_otp") : "" };
}
/** True when the rule is met: OTP verified, or (for risk) the advance is being paid. */
export function ruleMet(rule: CheckoutRule, otpVerified: boolean, choice: PayChoice): boolean {
  const pay = likeOnline(choice);
  if (rule.reason === "risk") return otpVerified || pay === "cod_advance";
  if (rule.advance && pay === "cod") return false;
  return !rule.otp || otpVerified;
}

/**
 * The rule for this order and whether it is met. Choosing "pay the delivery charge first" while delivery is free pays
 * nothing, so it counts as plain cash on delivery; and where there is no charge, none can be asked for in advance.
 */
export function checkoutGate(s: Pick<StoreSettings, "checkout">, risk: Pick<RiskSnapshot, "level"> | null, pay: PayChoice, o: { verified: boolean; payNow: number; deliveryCharge: number }): { rule: CheckoutRule; met: boolean } {
  const as: PayChoice = likeOnline(pay) === "cod_advance" && o.payNow === 0 ? "cod" : pay;
  const rule = checkoutRule(s, risk, as);
  return { rule, met: ruleMet(rule, o.verified, as) || (rule.reason === "always_advance" && o.deliveryCharge === 0) };
}

// ── tracking ────────────────────────────────────────────────────────────────────
export type PublicStep = { key: string; en: string; bn: string; at: string | null; done: boolean };
/** The steps a customer sees: no internal notes, nobody's name. */
export function publicSteps(o: { status: OrderStatus; createdAt: string; events: { to: OrderStatus; at: string }[]; parcel: { trackingCode: string; events: { status: string; at: string }[] } | null }): PublicStep[] {
  const at = (s: OrderStatus) => o.events.find(e => e.to === s)?.at ?? null;
  const ship = o.parcel;
  const steps = [
    { key: "placed", en: "Order placed", bn: "অর্ডার করা হয়েছে", at: o.createdAt },
    { key: "confirmed", en: "Confirmed", bn: "কনফার্ম হয়েছে", at: at("confirmed") },
    { key: "packed", en: "Packed", bn: "প্যাক হয়েছে", at: at("packed") },
    { key: "shipped", en: ship ? `With the courier (${ship.trackingCode})` : "With the courier", bn: ship ? `কুরিয়ারে (${ship.trackingCode})` : "কুরিয়ারে", at: at("shipped") },
    { key: "out", en: "Out for delivery", bn: "ডেলিভারিতে বের হয়েছে", at: ship?.events.find(e => e.status === "out_for_delivery")?.at ?? null },
    { key: "delivered", en: "Delivered", bn: "ডেলিভারি হয়েছে", at: at("delivered") },
  ];
  if (o.status === "cancelled") return [steps[0], { key: "cancelled", en: "Cancelled", bn: "বাতিল", at: at("cancelled") }].map(s => ({ ...s, done: !!s.at }));
  if (o.status === "returned") return [...steps.slice(0, 4), { key: "returned", en: "Returned to the shop", bn: "দোকানে ফেরত", at: at("returned") }].map(s => ({ ...s, done: !!s.at }));
  if (o.status === "pending_payment") return [{ ...steps[0], en: "Waiting for payment", bn: "পেমেন্টের অপেক্ষায়" }, ...steps.slice(1)].map((s, i) => ({ ...s, done: i === 0 }));
  return steps.map(s => ({ ...s, done: !!s.at }));
}

// ── what the shop saves ─────────────────────────────────────────────────────────
export function storeSettingsProblem(s: StoreSettings): string | null {
  if (!s.logoText.trim()) return "Enter the store name";
  if (s.whatsapp && !normalizePhone(s.whatsapp)) return "Enter a valid WhatsApp number";
  if (!s.checkout.cod && !s.checkout.online) return "Keep at least one way to pay";
  return null;
}
export const pageSlug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
export const menusProblem = (m: { header: MenuItem[]; footer: MenuItem[] }): string | null =>
  [...m.header, ...m.footer].some(i => !i.label.trim()) ? "Every menu item needs a label and a link" : null;

const HOST = /^(?!-)([a-z0-9-]{1,63}\.)+[a-z]{2,}$/;
/** What somebody typed as their domain → the bare host name, or what is wrong with it. `ours`: DevEngine's own domain. */
export function readHost(typed: string, ours: string): { host: string } | { problem: string } {
  const host = typed.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:?#].*$/, "").replace(/\.$/, "");
  if (!HOST.test(host) || host.length > 253) return { problem: "Enter a domain like myshop.com.bd" };
  if (host === ours || host.endsWith(`.${ours}`)) return { problem: "Use your own domain" };
  return { host };
}
