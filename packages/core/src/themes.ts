// Store design catalogue (docs/phase-F §3.2): themes (the look), templates (the home page layout) and colour palettes.
// A shop's theme document is its own copy: picking a theme, template or palette changes that copy, never these.
// Which plans get which item is decided by Super Admin (designs.ts); `tier` is only the default.
import { businessOf, type BusinessKey } from "./business.ts";
import { BUSINESS_PALETTES, BUSINESS_TEMPLATES, BUSINESS_THEMES } from "./business-designs.ts";
import { LOOKS } from "./looks.ts";
import { build } from "./sections.ts";
import type { SectionInstance, ThemeDoc, ThemeKey, ThemeLook, ThemeTokens } from "./storefront.ts";

export type DesignTier = "basic" | "premium";
export type Palette = { key: string; name: string; nameBn: string; tier: DesignTier; colors: Pick<ThemeTokens, "primary" | "accent" | "bg" | "text"> };
export type ThemeMeta = { key: ThemeKey; name: string; nameBn: string; description: string; descriptionBn: string; tier: DesignTier; palette: string; tokens: ThemeTokens; look: ThemeLook; template: string; /** businesses it was drawn for; none = any */ fits: BusinessKey[] };
export type TemplateMeta = { key: string; name: string; nameBn: string; description: string; descriptionBn: string; tier: DesignTier; build: (shopName: string) => SectionInstance[];
  /** businesses it was made for; none = any */ fits?: BusinessKey[]; /** the theme it looks best in */ theme?: ThemeKey;
  /** how the header of such a website works */ header?: Partial<ThemeDoc["header"]>; /** the line about the shop at the bottom */ about?: (shopName: string) => [en: string, bn: string];
};

// Every palette keeps white button text readable on `primary` (≥ 4.5:1), body text on `bg` (≥ 7:1) and `accent` on white (≥ 3:1).
export const PALETTES: Palette[] = [
  { key: "ink", name: "Ink & cyan", nameBn: "কালি ও সায়ান", tier: "basic", colors: { primary: "#0a0a0a", accent: "#0891b2", bg: "#ffffff", text: "#0a0a0a" } },
  { key: "teal", name: "Teal market", nameBn: "টিল মার্কেট", tier: "basic", colors: { primary: "#0f766e", accent: "#d97706", bg: "#f7f7f5", text: "#111111" } },
  { key: "forest", name: "Forest", nameBn: "অরণ্য", tier: "basic", colors: { primary: "#166534", accent: "#a16207", bg: "#f8faf5", text: "#14211a" } },
  { key: "ocean", name: "Ocean", nameBn: "সাগর", tier: "basic", colors: { primary: "#1d4ed8", accent: "#ea580c", bg: "#f8fafc", text: "#0f172a" } },
  { key: "plum", name: "Plum", nameBn: "প্লাম", tier: "basic", colors: { primary: "#6b21a8", accent: "#d97706", bg: "#faf7fc", text: "#1e1028" } },
  { key: "terracotta", name: "Terracotta", nameBn: "পোড়ামাটি", tier: "basic", colors: { primary: "#7c2d12", accent: "#db2777", bg: "#fffaf5", text: "#1c1917" } },
  { key: "slate", name: "Slate", nameBn: "স্লেট", tier: "basic", colors: { primary: "#334155", accent: "#0284c7", bg: "#ffffff", text: "#0f172a" } },
  { key: "rose", name: "Rose", nameBn: "গোলাপ", tier: "basic", colors: { primary: "#be123c", accent: "#0f766e", bg: "#fff7f8", text: "#1f1315" } },
  { key: "gold", name: "Black & gold", nameBn: "কালো ও সোনালি", tier: "premium", colors: { primary: "#1c1917", accent: "#b45309", bg: "#fdfbf7", text: "#1c1917" } },
  { key: "mint", name: "Mint", nameBn: "পুদিনা", tier: "premium", colors: { primary: "#065f46", accent: "#d97706", bg: "#f3faf7", text: "#0b1f18" } },
  { key: "coral", name: "Coral", nameBn: "প্রবাল", tier: "premium", colors: { primary: "#c2410c", accent: "#0e7490", bg: "#fff8f3", text: "#1f130c" } },
  { key: "lavender", name: "Lavender", nameBn: "ল্যাভেন্ডার", tier: "premium", colors: { primary: "#5b21b6", accent: "#db2777", bg: "#f8f6ff", text: "#1b1530" } },
  { key: "sky", name: "Sky", nameBn: "আকাশ", tier: "premium", colors: { primary: "#0369a1", accent: "#ea580c", bg: "#f5fbff", text: "#0c1a26" } },
  { key: "olive", name: "Olive", nameBn: "জলপাই", tier: "premium", colors: { primary: "#4d7c0f", accent: "#b45309", bg: "#fafaf2", text: "#1a1f0d" } },
  { key: "berry", name: "Berry", nameBn: "বেরি", tier: "premium", colors: { primary: "#9d174d", accent: "#7c3aed", bg: "#fff6fa", text: "#220d17" } },
  { key: "steel", name: "Steel blue", nameBn: "স্টিল নীল", tier: "premium", colors: { primary: "#1e3a8a", accent: "#b91c1c", bg: "#f7f9fc", text: "#0b1530" } },
  ...BUSINESS_PALETTES,
];
export const paletteMeta = (k: string | null | undefined) => PALETTES.find(p => p.key === k) ?? null;

/** [key, name, Bangla name, description, Bangla description, tier, palette, corner px, text size, template, businesses it suits (none = any)] */
type Line = [string, string, string, string, string, DesignTier, string, number, number, string, BusinessKey[]?];
const theme = ([key, name, nameBn, description, descriptionBn, tier, palette, radius, fontScale, template, fits = []]: Line): ThemeMeta =>
  ({ key, name, nameBn, description, descriptionBn, tier, palette, tokens: { ...paletteMeta(palette)!.colors, radius, fontScale }, look: LOOKS[key], template, fits });
export const THEMES: ThemeMeta[] = [
  theme(["bazaar", "Bazaar", "বাজার", "Dense product grid for grocery and general stores.", "মুদি ও সাধারণ দোকানের জন্য ঘন পণ্য গ্রিড।", "basic", "teal", 12, 1, "general", ["grocery", "general", "wholesale", "pharmacy"]]),
  theme(["gadget", "Gadget", "গ্যাজেট", "Dark hero and spec-first cards for electronics.", "ইলেকট্রনিক্সের জন্য গাঢ় হিরো ও স্পেক-সহ কার্ড।", "basic", "ink", 14, 1, "electronics", ["electronics"]]),
  theme(["bou", "Bou", "বউ", "Large imagery and elegant type for fashion.", "ফ্যাশনের জন্য বড় ছবি ও রুচিশীল লেখা।", "basic", "terracotta", 4, 1.05, "fashion", ["fashion", "jewellery"]]),
  theme(["minimal", "Minimal", "মিনিমাল", "Lots of white space, outlined buttons, centred logo.", "অনেক ফাঁকা জায়গা, আউটলাইন বাটন, মাঝখানে লোগো।", "basic", "slate", 6, 1, "general"]),
  theme(["mart", "Mart", "মার্ট", "Friendly rounded cards and a coloured header for supermarkets.", "সুপারমার্কেটের জন্য গোলাকার কার্ড ও রঙিন হেডার।", "premium", "forest", 16, 1, "grocery", ["grocery"]]),
  theme(["care", "Care", "কেয়ার", "Calm and trustworthy, for pharmacies and health shops.", "ফার্মেসি ও স্বাস্থ্যপণ্যের জন্য শান্ত ও ভরসার ডিজাইন।", "premium", "sky", 12, 1, "pharmacy", ["pharmacy", "clinic"]]),
  theme(["noir", "Noir", "নোয়া", "Black header, serif type and gold accents for premium brands.", "প্রিমিয়াম ব্র্যান্ডের জন্য কালো হেডার, সেরিফ লেখা ও সোনালি ছোঁয়া।", "premium", "gold", 0, 1.05, "catalogue", ["fashion", "jewellery"]]),
  theme(["utsob", "Utsob", "উৎসব", "Bright, bold and made for Eid and campaign sales.", "ঈদ ও ক্যাম্পেইন সেলের জন্য উজ্জ্বল ও সাহসী।", "premium", "berry", 18, 1, "campaign"]),
  ...BUSINESS_THEMES.map(theme),
];
export const themeMeta = (k: ThemeKey) => THEMES.find(t => t.key === k) ?? THEMES[0];
export { lookOf } from "./looks.ts";
export { SECTION_TYPES, newSection, sectionId } from "./sections.ts";

const NEW = { title: "New arrivals", titleBn: "নতুন এসেছে", source: "new" };
export const TEMPLATES: TemplateMeta[] = [
  { key: "general", name: "General store", nameBn: "সাধারণ দোকান", description: "Categories, featured and new products, a flash sale and trust badges.", descriptionBn: "ক্যাটাগরি, বাছাই ও নতুন পণ্য, ফ্ল্যাশ সেল ও ভরসার চিহ্ন।", tier: "basic", fits: ["general", "wholesale", "pharmacy"], theme: "bazaar",
    build: s => build(s, ["announcement", "hero", "categories", "products", ["products", NEW], "flash_sale", "trust", "whatsapp"]) },
  { key: "electronics", name: "Electronics", nameBn: "ইলেকট্রনিক্স", description: "Dark hero, brands, warranty-first product rows and reviews.", descriptionBn: "গাঢ় হিরো, ব্র্যান্ড, ওয়ারেন্টিসহ পণ্য ও রিভিউ।", tier: "basic", fits: ["electronics"], theme: "gadget",
    build: s => build(s, ["announcement", ["hero", { dark: true }], "categories", "products", ["products", NEW], "flash_sale", "brands", "trust", "testimonials", "whatsapp"]) },
  { key: "fashion", name: "Fashion", nameBn: "ফ্যাশন", description: "Light hero, new collection, a story block and round category tiles.", descriptionBn: "হালকা হিরো, নতুন কালেকশন, গল্প ও গোল ক্যাটাগরি।", tier: "basic", fits: ["fashion", "jewellery"], theme: "bou",
    build: s => build(s, ["announcement", ["hero", { dark: false, overlay: 10 }], "products", ["products", NEW], "image_text", ["categories", { style: "circle" }], "testimonials", "trust", "newsletter"]) },
  { key: "grocery", name: "Grocery", nameBn: "মুদি", description: "Many categories up front, daily essentials and quick re-orders.", descriptionBn: "শুরুতেই অনেক ক্যাটাগরি, প্রতিদিনের পণ্য ও দ্রুত অর্ডার।", tier: "basic", fits: ["grocery"], theme: "bazaar",
    build: s => build(s, ["announcement", ["hero", { dark: false, heading: "Daily groceries at your door", headingBn: "প্রতিদিনের বাজার আপনার দরজায়" }], ["categories", { columns: 6, style: "circle" }], ["products", { title: "Daily essentials", titleBn: "প্রতিদিনের প্রয়োজন", source: "best", count: 10 }], "flash_sale", ["products", { ...NEW, count: 10 }], "trust", "whatsapp"]) },
  { key: "pharmacy", name: "Pharmacy", nameBn: "ফার্মেসি", description: "Trust first, most-needed items and ordering by prescription on WhatsApp.", descriptionBn: "শুরুতে ভরসা, দরকারি পণ্য ও হোয়াটসঅ্যাপে প্রেসক্রিপশন দিয়ে অর্ডার।", tier: "premium", fits: ["pharmacy"], theme: "care",
    build: s => build(s, [
      ["announcement", { text: "Genuine medicines, delivered to your door", textBn: "আসল ওষুধ, আপনার দরজায়" }],
      ["hero", { dark: false, heading: "Your trusted pharmacy", headingBn: "আপনার ভরসার ফার্মেসি", sub: "Genuine medicines and health products, checked by our pharmacist.", subBn: "ফার্মাসিস্টের যাচাই করা আসল ওষুধ ও স্বাস্থ্যপণ্য।" }],
      "trust", "categories", ["products", { title: "Most needed", titleBn: "সবচেয়ে দরকারি", source: "best" }],
      ["image_text", { heading: "Order with your prescription", headingBn: "প্রেসক্রিপশন দিয়ে অর্ডার করুন", text: "Send a photo of the prescription on WhatsApp and we'll prepare your order.", textBn: "হোয়াটসঅ্যাপে প্রেসক্রিপশনের ছবি পাঠান, আমরা অর্ডার তৈরি করে দেব।" }],
      ["whatsapp", { heading: "Send your prescription", headingBn: "প্রেসক্রিপশন পাঠান", message: "Hi! I want to order with a prescription." }], "testimonials",
    ]) },
  { key: "campaign", name: "Eid & campaign sale", nameBn: "ঈদ ও ক্যাম্পেইন সেল", description: "A sale banner, a big countdown and deals before everything else.", descriptionBn: "সেলের ব্যানার, বড় কাউন্টডাউন ও শুরুতেই অফার।", tier: "premium", theme: "utsob",
    build: s => build(s, [
      ["announcement", { text: "Eid sale: up to 30% off, cash on delivery", textBn: "ঈদ সেল: ৩০% পর্যন্ত ছাড়, ক্যাশ অন ডেলিভারি" }],
      ["hero", { dark: true, heading: "The Eid sale is on", headingBn: "ঈদ সেল চলছে", sub: "Limited-time prices on our best sellers.", subBn: "সবচেয়ে বিক্রিত পণ্যে সীমিত সময়ের দাম।", button: "See the deals", buttonBn: "অফার দেখুন" }],
      ["flash_sale", { count: 8 }], ["products", { title: "Deals for you", titleBn: "আপনার জন্য অফার" }], "categories", "testimonials", "newsletter",
    ]) },
  { key: "landing", name: "Single product", nameBn: "একক পণ্য", description: "A landing page for one hero product or a small range.", descriptionBn: "একটি প্রধান পণ্য বা ছোট রেঞ্জের জন্য ল্যান্ডিং পেজ।", tier: "premium", theme: "noir",
    build: s => build(s, [["hero", { dark: true }], "image_text", ["products", { title: "Choose yours", titleBn: "আপনারটি বাছুন", count: 4 }], "testimonials", "trust", "whatsapp"]) },
  { key: "catalogue", name: "Big catalogue", nameBn: "বড় ক্যাটালগ", description: "For shops with many products: categories, best sellers and brands.", descriptionBn: "অনেক পণ্যের দোকানের জন্য: ক্যাটাগরি, বেশি বিক্রিত ও ব্র্যান্ড।", tier: "premium", fits: ["wholesale"], theme: "minimal",
    build: s => build(s, ["announcement", ["categories", { columns: 6 }], ["products", { title: "Best sellers", titleBn: "বেশি বিক্রিত", source: "best", count: 12 }], ["products", { ...NEW, count: 12 }], "brands", "trust"]) },
  ...BUSINESS_TEMPLATES,
];
export const templateMeta = (k: string | undefined) => TEMPLATES.find(t => t.key === k) ?? TEMPLATES[0];

export function defaultThemeDoc(key: ThemeKey, shopName: string): ThemeDoc {
  const meta = themeMeta(key), t = templateMeta(meta.template), [about, aboutBn] = aboutOf(t, shopName);
  return {
    themeKey: meta.key, tokens: { ...meta.tokens }, look: { ...meta.look }, templateKey: meta.template, paletteKey: meta.palette, home: t.build(shopName),
    header: { logoSize: 28, sticky: true, ...HEADER, ...t.header },
    footer: { about, aboutBn, address: "", showPayments: true, copyright: `© ${new Date().getFullYear()} ${shopName}` },
  };
}
/** A new look (font, cards, buttons, header) and the theme's colours; the sections stay. */
export function applyTheme(doc: ThemeDoc, key: ThemeKey): ThemeDoc {
  const m = themeMeta(key);
  return { ...doc, themeKey: m.key, look: { ...m.look }, tokens: { ...m.tokens }, paletteKey: m.palette };
}
const ABOUT = (shop: string): [string, string] => [`${shop}: genuine products with cash on delivery across Bangladesh.`, `${shop}: আসল পণ্য, সারা বাংলাদেশে ক্যাশ অন ডেলিভারি।`];
const HEADER = { cart: true, search: true, menu: "own", action: null } as const;
const aboutOf = (t: TemplateMeta, shop: string) => (t.about ?? ABOUT)(shop);
/** Is this still one of our own lines, whatever the shop was called when it was written? */
const oursAbout = (text: string) => TEMPLATES.some(t => { const [a, z] = aboutOf(t, "\u0000")[0].split("\u0000"); return text.length >= a.length + (z ?? "").length && text.startsWith(a) && text.endsWith(z ?? ""); });
/** A new home page layout, with the header that goes with it; the look and colours stay. A line about the shop it wrote itself stays too. */
export function applyTemplate(doc: ThemeDoc, key: string, shopName: string): ThemeDoc {
  const t = templateMeta(key), ready = !doc.footer.about.trim() || oursAbout(doc.footer.about), [about, aboutBn] = aboutOf(t, shopName);
  return { ...doc, templateKey: t.key, home: t.build(shopName), header: { ...doc.header, ...HEADER, ...t.header }, footer: ready ? { ...doc.footer, about, aboutBn } : doc.footer };
}
/** A whole ready-made website: the template with the theme and colours it was drawn for. */
export const applyDesign = (doc: ThemeDoc, key: string, shopName: string): ThemeDoc => applyTemplate(applyTheme(doc, templateMeta(key).theme ?? doc.themeKey), key, shopName);
const shape = (home: ThemeDoc["home"]) => home.map(s => s.type).join();
/** May a shop without the store builder save this? It takes a design as it is drawn, with its own words and pictures, and may hide parts; adding, moving and removing sections is the builder's. */
export const keepsDesign = (old: ThemeDoc, next: ThemeDoc): boolean =>
  ((old.templateKey ?? null) === (next.templateKey ?? null) && shape(old.home) === shape(next.home)) || (!!next.templateKey && TEMPLATES.some(t => t.key === next.templateKey && shape(t.build("")) === shape(next.home)));
/** New colours; corner roundness and text size stay. */
export function applyPalette(doc: ThemeDoc, key: string): ThemeDoc {
  const p = paletteMeta(key);
  return p ? { ...doc, tokens: { ...doc.tokens, ...p.colors }, paletteKey: p.key } : doc;
}

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((m, k) => k - m);
  return (x + 0.05) / (y + 0.05);
}
// New shops start on a basic theme so every plan with a store can publish straight away.
export const themeForVertical = (v: string): ThemeKey => businessOf(v).theme;
/** Designs for this business first, then the ones for anybody, then the rest. */
export const forBusiness = <T extends { fits?: BusinessKey[] }>(list: T[], b: string): T[] => {
  const rank = (x: T) => (x.fits?.includes(b as BusinessKey) ? 0 : x.fits?.length ? 2 : 1);
  return [...list].sort((x, y) => rank(x) - rank(y));
};
