// Rules of the website's growth tools, shared by the web app, the backend and the storefront: order messages, WhatsApp
// templates, unfinished orders, campaigns, what ad networks are told, and sales pages. Pure: no I/O.
import { inDnd, nextSendTime, renderTemplate, smsSegments, type QuietHours } from "./khata.ts";

export type Lang = "bn" | "en";

// ── messages about an order ──────────────────────────────────────────────────────
export const ORDER_MOMENTS = ["received", "confirmed", "shipped", "delivered", "cancelled"] as const;
export type OrderMoment = (typeof ORDER_MOMENTS)[number];
/** What the words of an order message can stand for. */
export const ORDER_VARS = ["customer", "shop", "order", "amount", "courier", "tracking"] as const;
export type OrderVars = Record<(typeof ORDER_VARS)[number], string>;
/** `since`: when it was switched on. Orders from before never get this message. */
export type MomentSetting = { on: boolean; since: string | null; bn: string; en: string };
export const MOMENT_TEXT: Record<OrderMoment, Record<Lang, string>> = {
  received: { bn: "{shop}: আপনার অর্ডার {order} পেয়েছি। মোট {amount}।", en: "{shop}: we got your order {order}. Total {amount}. We'll call you to confirm." },
  confirmed: { bn: "{shop}: অর্ডার {order} নিশ্চিত হয়েছে।", en: "{shop}: your order {order} is confirmed. We're packing it." },
  shipped: { bn: "{shop}: অর্ডার {order} {courier}-এ পাঠানো হয়েছে। {tracking}", en: "{shop}: your order {order} is on its way with {courier}. {tracking}" },
  delivered: { bn: "{shop}: অর্ডার {order} পৌঁছে গেছে। ধন্যবাদ!", en: "{shop}: your order {order} was delivered. Thank you!" },
  cancelled: { bn: "{shop}: অর্ডার {order} বাতিল হয়েছে।", en: "{shop}: your order {order} was cancelled." },
};
/** Which message an order's step calls for. An online order that waits for its payment isn't an order yet. */
export function momentOf(from: string | null, to: string): OrderMoment | null {
  if (to === "new") return from === null || from === "pending_payment" ? "received" : null;
  if (to === "confirmed" || to === "shipped" || to === "delivered") return to;
  return to === "cancelled" && from !== "pending_payment" ? "cancelled" : null;
}
/** ৳ would turn an English SMS into a Bangla one, with room for 70 characters instead of 160. */
export const smsTaka = (paisa: number, lang: Lang) => `${lang === "bn" ? "৳" : "Tk "}${(paisa / 100).toLocaleString("en-IN", { minimumFractionDigits: paisa % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
/** Fills a text in; a word without a value leaves no hole behind. */
export const fillText = (text: string, vars: Record<string, string>) => renderTemplate(text, vars).replace(/[ \t]{2,}/g, " ").trim();

// ── WhatsApp Business templates ──────────────────────────────────────────────────
/** Messages that can go over the shop's own WhatsApp number, each with a template Meta approved. */
export const WA_USES = ["receipt", "reminder", "order"] as const;
export type WaUse = (typeof WA_USES)[number];
export const WA_VARS: Record<WaUse, readonly string[]> = { receipt: ["customer", "shop", "message"], reminder: ["customer", "shop", "amount", "pay_link"], order: [...ORDER_VARS, "message"] };
/** `params`: which word goes into {{1}}, {{2}} … of the template's body. */
export type WaTemplate = { name: string; lang: string; params: string[] };
export type WaTemplates = Partial<Record<WaUse, WaTemplate>>;
export const waTemplateOk = (use: WaUse, t: WaTemplate) => /^[a-z0-9_]{1,512}$/.test(t.name) && /^[a-z]{2,3}(_[A-Z]{2})?$/.test(t.lang) && t.params.length <= 10 && t.params.every((p) => WA_VARS[use].includes(p));
/** Meta refuses new lines, tabs and more than four spaces in a row inside a parameter. */
export const waParam = (v: string) => v.replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 1000) || "-";

// ── settings ─────────────────────────────────────────────────────────────────────
export type PurchaseWhen = "placed" | "confirmed";
export type GrowthSettings = {
  unfinished: { on: boolean; keepDays: number; sms: { on: boolean; since: string | null; afterMinutes: number; text: string } };
  orders: { lang: Lang; moments: Record<OrderMoment, MomentSetting> };
  tracking: { tiktokPixelId: string; facebook: { on: boolean; testCode: string }; tiktok: { on: boolean; testCode: string }; purchase: PurchaseWhen };
  /** the shop's own wallet number at checkout: the whole amount, or only the delivery charge */ wallet: { full: boolean; delivery: boolean };
  /** which way a message goes first; SMS takes over when WhatsApp fails */ channels: Record<WaUse, "sms" | "whatsapp">; smsFallback: boolean;
  reviews: { on: boolean };
};
export const defaultGrowth = (): GrowthSettings => ({
  unfinished: { on: true, keepDays: 30, sms: { on: false, since: null, afterMinutes: 60, text: "{shop}: আপনার অর্ডারটি শেষ হয়নি। শেষ করতে: {link}" } },
  orders: { lang: "bn", moments: Object.fromEntries(ORDER_MOMENTS.map((m) => [m, { on: false, since: null, ...MOMENT_TEXT[m] }])) as Record<OrderMoment, MomentSetting> },
  tracking: { tiktokPixelId: "", facebook: { on: false, testCode: "" }, tiktok: { on: false, testCode: "" }, purchase: "placed" },
  wallet: { full: false, delivery: false }, channels: { receipt: "sms", reminder: "sms", order: "sms" }, smsFallback: true, reviews: { on: true },
});
/** A saved document, with what it doesn't have yet from the defaults. */
export function readGrowthDoc(doc: unknown): GrowthSettings {
  const merge = (base: unknown, got: unknown): unknown => {
    if (!base || typeof base !== "object" || Array.isArray(base)) return got === undefined ? base : got;
    const g = got && typeof got === "object" && !Array.isArray(got) ? (got as Record<string, unknown>) : {};
    return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, merge(v, g[k])]));
  };
  return merge(defaultGrowth(), doc) as GrowthSettings;
}

// ── money sent to the shop's own wallet number ───────────────────────────────────
export const WALLET_METHODS = ["bkash", "nagad", "rocket"] as const;
export type WalletMethod = (typeof WALLET_METHODS)[number];
/** How a transaction number is compared: capitals, no spaces. null = it can't be one. */
export function normalTrx(s: string): string | null {
  const t = s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[\s-]+/g, "").toUpperCase();
  return /^[A-Z0-9]{6,20}$/.test(t) && /\d/.test(t) ? t : null;
}

// ── campaigns ────────────────────────────────────────────────────────────────────
/** Offers go out between 10:00 and 20:00 in Dhaka, whatever the shop's own quiet hours are. */
export const OFFER_HOURS: QuietHours = { dndStart: 20, dndEnd: 10 };
export const offersAllowed = (at: Date) => !inDnd(at, OFFER_HOURS);
export const nextOfferTime = (at: Date) => nextSendTime(at, OFFER_HOURS);
export const CAMPAIGN_VARS = ["name", "shop", "coupon", "stop"] as const;
export type CampaignVars = Record<(typeof CAMPAIGN_VARS)[number], string>;
export const campaignText = (body: string, v: CampaignVars) => fillText(body, v);
export const campaignParts = (body: string, v: CampaignVars) => smsSegments(campaignText(body, v));

// ── what ad networks are told ────────────────────────────────────────────────────
export const AD_EVENTS = ["ViewContent", "AddToCart", "InitiateCheckout", "Purchase"] as const;
export type AdEvent = (typeof AD_EVENTS)[number];
/** 01712345678 → 8801712345678: digits with the country code, as Meta wants a number before it is hashed. */
export const metaPhone = (local: string) => `88${local.replace(/\D/g, "")}`;
/** TikTok wants the + as well. */
export const tiktokPhone = (local: string) => `+${metaPhone(local)}`;
/** "Md. Rahim Uddin" → md / rahim uddin: small letters, no punctuation. */
export function metaName(full: string): { fn: string; ln: string } {
  const [fn = "", ...ln] = full.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").trim().split(/\s+/);
  return { fn, ln: ln.join("") };
}

// ── sales pages ──────────────────────────────────────────────────────────────────
/** A YouTube or Facebook video as something a page can show; null = not one of them. */
export function videoEmbed(link: string): string | null {
  let u: URL;
  try { u = new URL(link.trim()); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^(www|m)\./, "");
  const yt = host === "youtu.be" ? u.pathname.slice(1) : host === "youtube.com" ? (u.searchParams.get("v") ?? /^\/(?:shorts|embed)\/([\w-]+)/.exec(u.pathname)?.[1]) : null;
  if (yt && /^[\w-]{6,20}$/.test(yt)) return `https://www.youtube-nocookie.com/embed/${yt}`;
  if (host === "facebook.com" && /\/videos?\/|\/watch|\/reel\//.test(u.pathname)) return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(`https://www.facebook.com${u.pathname}${u.search}`)}&show_text=false`;
  return null;
}
/** Days, hours, minutes and seconds until a real end; null once it is over. */
export function timeLeft(end: string | null | undefined, now: number): { d: number; h: number; m: number; s: number } | null {
  const left = end ? Math.floor((Date.parse(end) - now) / 1000) : 0;
  return left > 0 ? { d: Math.floor(left / 86_400), h: Math.floor(left / 3600) % 24, m: Math.floor(left / 60) % 60, s: left % 60 } : null;
}
/** The average of real reviews, with one decimal; null without any. */
export const starsOf = (n: number, sum: number) => (n > 0 ? Math.round((sum / n) * 10) / 10 : null);

// ── product feed ─────────────────────────────────────────────────────────────────
/** One thing to buy, in the words of Google Merchant Center; Facebook catalogues read the same names. */
export type FeedItem = {
  id: string; title: string; description: string; link: string; image: string; /** paisa */ price: number; /** paisa; the price now, when `price` is the one before */ salePrice: number | null;
  inStock: boolean; brand: string; gtin: string; /** sizes and colours of one product */ group: string; type: string;
};
const FEED_COLUMNS = ["id", "title", "description", "link", "image_link", "availability", "price", "sale_price", "condition", "brand", "gtin", "identifier_exists", "item_group_id", "product_type"] as const;
const clip = (s: string, n: number) => [...s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/\s+/g, " ").trim()].slice(0, n).join("");
const bdt = (paisa: number) => `${(paisa / 100).toFixed(2)} BDT`;
/** A GTIN has 8, 12, 13 or 14 digits and a right check digit. The shop's own barcodes aren't one. */
export function isGtin(code: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(code) || /^2/.test(code.padStart(13, "0").slice(-13)) || /^0+$/.test(code)) return false;
  const d = [...code].map(Number), check = d.pop()!;
  return (10 - (d.reverse().reduce((t, x, i) => t + x * (i % 2 ? 1 : 3), 0) % 10)) % 10 === check;
}
export function feedRow(i: FeedItem): Record<(typeof FEED_COLUMNS)[number], string> {
  const gtin = isGtin(i.gtin) ? i.gtin : "";
  return {
    id: i.id.slice(0, 50), title: clip(i.title, 150), description: clip(i.description || i.title, 5000), link: i.link, image_link: i.image, availability: i.inStock ? "in_stock" : "out_of_stock", price: bdt(i.price), sale_price: i.salePrice !== null && i.salePrice < i.price ? bdt(i.salePrice) : "",
    condition: "new", brand: clip(i.brand, 70), gtin, identifier_exists: gtin || i.brand ? "" : "no", item_group_id: i.group.slice(0, 50), product_type: clip(i.type, 750),
  };
}
const xml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
export function feedXml(shop: { name: string; url: string }, items: FeedItem[]): string {
  const rows = items.map((i) => `<item>${Object.entries(feedRow(i)).filter(([, v]) => v).map(([k, v]) => `<g:${k}>${xml(v)}</g:${k}>`).join("")}</item>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${xml(shop.name)}</title><link>${xml(shop.url)}</link><description>${xml(shop.name)}</description>\n${rows.join("\n")}\n</channel></rss>\n`;
}
export function feedCsv(items: FeedItem[]): string {
  const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [FEED_COLUMNS.join(","), ...items.map((i) => { const r = feedRow(i); return FEED_COLUMNS.map((c) => cell(r[c])).join(","); })].join("\r\n") + "\r\n";
}
