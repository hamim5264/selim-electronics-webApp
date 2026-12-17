import { z } from "zod";
import { DESIGN_KINDS, type DesignRules } from "@devengine/core/designs";
import { pageSlug, storeSettingsProblem, menusProblem, type DomainStatus, type MenuItem, type SectionType, type StoreSettings, type ThemeDoc } from "@devengine/core/storefront";
import { SECTION_TYPES } from "@devengine/core/sections";
import { Id, Paisa } from "./common.ts";
import { optText } from "./khata.ts";
import type { PublicProduct } from "./storefront.ts";

/** The shop's side of its website (H6): /t/:slug/storefront, and Super Admin's /platform/designs. */
const text = (max: number) => z.string().trim().max(max);
/** Empty, or an address that can only open a page: never `javascript:`. */
const Web = text(500).refine((u) => !u || /^https:\/\/[^\s"'<>]+$/i.test(u), "Enter a link that starts with https://");
/** A picture: a file of this shop, or an https address. */
export const ImageUrl = text(1000).refine((u) => !u || /^(https:\/\/|\/api\/v1\/media\/|http:\/\/(localhost|127\.0\.0\.1)[:/])[^\s"'<>]*$/i.test(u), "Use an uploaded picture or a link that starts with https://");
/** Inside the store ("products", "c/…"), or an https link. */
const Link = text(500).refine((u) => /^https:\/\/[^\s"'<>]+$/i.test(u) || /^#?[\p{L}\p{N}/_\-?=&%.]*$/u.test(u), "Enter a page of the store or an https:// link");

const Policy = text(20_000);
export const StoreSettingsInput: z.ZodType<StoreSettings> = z.object({
  logoText: text(80), tagline: text(160),
  checkout: z.object({ cod: z.boolean(), advanceDeliveryCharge: z.enum(["off", "always", "risk_based"]), online: z.boolean(), otpRequired: z.enum(["never", "cod_only", "always"]), minOrder: Paisa.min(0).nullable(), guestCheckout: z.boolean() }),
  accounts: z.boolean(), whatsapp: text(30), messengerUrl: Web, phone: text(30), social: z.object({ facebook: Web, instagram: Web, youtube: Web }),
  seo: z.object({ title: text(120), description: text(320), ogImage: ImageUrl }), pixelId: z.string().trim().regex(/^\d{0,20}$/, "Digits only"), ga4Id: z.string().trim().regex(/^(G-[A-Z0-9]{4,20})?$/i, "G-XXXXXXX"),
  closed: z.object({ on: z.boolean(), message: text(300) }), policies: z.object({ privacy: Policy, returns: Policy, shipping: Policy, terms: Policy }),
}).superRefine((s, ctx) => {
  const problem = storeSettingsProblem(s);
  if (problem) ctx.addIssue({ code: "custom", message: problem });
});

const Color = z.string().regex(/^#[0-9a-f]{6}$/i, "#rrggbb");
const TYPES = SECTION_TYPES.map((s) => s.type) as [SectionType, ...SectionType[]];
const MapLink = text(1000).refine((u) => !u || /^https:\/\/(www\.)?(google\.[a-z.]{2,6}\/maps|maps\.google\.[a-z.]{2,6}|maps\.app\.goo\.gl|goo\.gl\/maps)[/?][^\s"'<>]*$/i.test(u), "Paste the Share link from Google Maps");
const URL_KEYS: Record<string, z.ZodType> = { image: ImageUrl, href: Link, href2: Link, link: Link, map: MapLink, bg: Color, fg: Color };
/** One entry of a list section: a flat, a package, a question… */
const SectionItem = z.object({
  name: text(160), nameBn: text(160).optional(), text: text(1000), textBn: text(1000).optional(), image: ImageUrl.optional(), icon: text(30).optional(), price: text(80).optional(), tag: text(40).optional(), link: Link.optional(),
});
export const MAX_ITEMS = 30;
/** Sections keep what their form wrote: short texts, numbers, switches and lists of ids. Links and pictures are checked by name. */
const SectionSettings = z.record(z.string().max(40), z.union([z.string().max(4000), z.number().finite(), z.boolean(), z.null(), z.array(z.string().max(200)).max(200), z.array(SectionItem).max(MAX_ITEMS)])).superRefine((s, ctx) => {
  for (const [k, schema] of Object.entries(URL_KEYS)) {
    if (s[k] === undefined) continue;
    const r = schema.safeParse(s[k]);
    if (!r.success) ctx.addIssue({ code: "custom", path: [k], message: r.error.issues[0].message });
  }
});
export const ThemeDocInput: z.ZodType<ThemeDoc> = z.object({
  themeKey: text(40).min(1), templateKey: text(40).optional(), paletteKey: text(40).nullable().optional(),
  tokens: z.object({ primary: Color, accent: Color, bg: Color, text: Color, radius: z.number().min(0).max(40), fontScale: z.number().min(0.8).max(1.3) }),
  look: z.object({ font: z.enum(["sans", "serif", "rounded", "display", "grotesk", "tech"]), card: z.enum(["border", "shadow", "flat"]), button: z.enum(["solid", "pill", "outline"]), header: z.enum(["classic", "centered", "dark"]), motion: z.enum(["off", "calm", "lively"]).optional() }).optional(),
  home: z.array(z.object({ id: text(60).min(1), type: z.enum(TYPES), hidden: z.boolean().optional(), settings: SectionSettings })).max(40),
  header: z.object({ logoSize: z.number().min(12).max(80), search: z.boolean(), sticky: z.boolean(), cart: z.boolean().optional(), menu: z.enum(["own", "sections"]).optional(), action: z.object({ label: text(40), labelBn: text(40).optional(), href: Link }).nullable().optional() }),
  footer: z.object({ about: text(1000), aboutBn: text(1000).optional(), address: text(300), showPayments: z.boolean(), copyright: text(200) }),
});
export const DraftInput = z.object({ doc: ThemeDocInput, /** version the editor opened; somebody else's draft is never overwritten silently */ seen: z.number().int().min(0) });
export type DraftInput = z.infer<typeof DraftInput>;
export const PublishInput = z.object({ note: optText(120) });
export type PublishInput = z.infer<typeof PublishInput>;

const MenuInput = z.array(z.object({ id: text(40).min(1), label: text(60), labelBn: text(60).optional(), href: Link })).max(8);
export const MenusInput = z.object({ header: MenuInput, footer: MenuInput }).superRefine((m, ctx) => {
  const problem = menusProblem(m);
  if (problem) ctx.addIssue({ code: "custom", message: problem });
});
export type MenusInput = z.infer<typeof MenusInput>;
export const StorePageInput = z.object({
  slug: text(80), title: text(120).min(1, "Enter a title"), titleBn: text(120).optional().transform((t) => t || null), body: text(50_000), published: z.boolean(),
}).transform((p) => ({ ...p, slug: pageSlug(p.slug || p.title) })).refine((p) => !!p.slug, { path: ["slug"], message: "Enter a link name in English letters" });
export type StorePageInput = z.infer<typeof StorePageInput>;

export type StoreAdminPage = { id: string; slug: string; title: string; titleBn?: string; body: string; published: boolean; updatedAt: string };
export type StoreAdminDomain = { hostname: string; status: DomainStatus; token: string; addedAt: string; checkedAt: string | null; checks: number; problem: string | null; records: { type: "CNAME" | "TXT"; name: string; value: string }[] };
export type StoreAdminView = {
  status: "draft" | "live"; settings: StoreSettings; draft: ThemeDoc; draftSavedAt: string | null; draftVersion: number; published: ThemeDoc | null;
  versions: { id: string; at: string; by: string; note?: string; themeKey: string }[]; pages: StoreAdminPage[]; menus: { header: MenuItem[]; footer: MenuItem[] }; domain: StoreAdminDomain | null;
  /** the shop's plan and what the rules of Super Admin give it */ designs: { planId: string; planIds: string[]; rules: DesignRules };
  gateway: GatewayView | null; url: string;
};
export type StoreStats = { /** last 14 days, oldest first */ visits: { day: string; visits: number }[]; orders: number; sales: number; products: number; zones: number };
export type StorePreview = { sections: Record<string, PublicProduct[]> };
export const DomainInput = z.object({ hostname: text(253) });
export type DomainInput = z.infer<typeof DomainInput>;

/** SSLCommerz store of this shop. The password goes in once and never comes back. */
export const GatewayInput = z.object({ storeId: text(60).min(3, "Enter the store ID"), /** empty = keep the one that is stored */ password: text(200).default(""), sandbox: z.boolean() });
export type GatewayInput = z.infer<typeof GatewayInput>;
export type GatewayView = { storeId: string; sandbox: boolean; connectedAt: string };

// ── Super Admin ───────────────────────────────────────────────────────────────────────
export const DesignRuleInput = z.object({ status: z.enum(["active", "hidden"]), planIds: z.array(text(60)).max(50), tenantIds: z.array(Id).max(2000), badge: z.enum(["", "new", "popular"]) });
export type DesignRuleInput = z.infer<typeof DesignRuleInput>;
export const DesignSaveInput = z.object({ items: z.array(z.object({ kind: z.enum(DESIGN_KINDS), key: text(40).min(1), rule: DesignRuleInput })).min(1).max(100) });
export type DesignSaveInput = z.infer<typeof DesignSaveInput>;
export type DesignUse = { tenantId: string; live: boolean; /** the website, while it is live; only in Super Admin's list of shops */ url?: string; theme: string; template: string | null; palette: string | null };
export type DesignsView = { rules: DesignRules; use: DesignUse[] };
