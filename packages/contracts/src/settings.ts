import { z } from "zod";
import { BILL_TEMPLATES, DEFAULT_BILL_TEMPLATES } from "@devengine/core/platform/billing";
import { DhakaDate } from "./common.ts";
import { DEFAULT_PEOPLE_TEMPLATES, PEOPLE_TEMPLATES } from "@devengine/core/platform/messages";

/**
 * Platform settings Super Admin edits (/platform/settings). Couriers have tables of their own. Keys of DevEngine's
 * payment gateway and SMS provider are in the server's environment, never here.
 */
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,38}$/);

const short = (max: number) => z.string().trim().max(max);
const WebLink = z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(500)]);
/** `apps` are the featured shops (the name is older than `customerApps`). */
export const SITE_SECTIONS = ["pricing", "apps", "customerApps", "ads", "payments", "reviews"] as const;
export type SiteSection = (typeof SITE_SECTIONS)[number];
/** The key of a picture sent with PUT /platform/site-pictures/:kind; "" = none. */
const SitePictureKey = (ext: "icon.png" | "lg.webp") => z.string().refine((k) => !k || (k.endsWith(`-${ext}`) && /^platform\/img\/[0-9a-f-]{36}-[a-z]+\.[a-z]+$/.test(k)), "Not a picture of this page");
export const SITE_PICTURES = ["icon", "wide"] as const;
/** icon: square, of an app; wide: a screenshot or the picture of an advert. */
export const SitePicture = z.enum(SITE_PICTURES);
export type SitePicture = z.infer<typeof SitePicture>;
/** An app for customers, with its own store links. Without a link it is shown as coming soon. */
export const SiteAppSchema = z.object({ id: z.string().min(1).max(40), on: z.boolean(), name: short(60).min(1, "Enter the app's name"), by: short(80), text: short(300), icon: SitePictureKey("icon.png"), shot: SitePictureKey("lg.webp"), playUrl: WebLink, appleUrl: WebLink });
export type SiteApp = z.infer<typeof SiteAppSchema>;
export const AD_PLACES = ["top", "middle", "bottom"] as const;
export type AdPlace = (typeof AD_PLACES)[number];
const DayOrNone = z.union([z.literal(""), DhakaDate]);
/** An advert on the landing page. card: picture and words side by side; picture: only the picture, `title` describes it. Dates are days in Dhaka, both included; "" = no limit. */
export const SiteAdSchema = z.object({
  id: z.string().min(1).max(40), on: z.boolean(), title: short(80).min(1, "Enter a title"), text: short(240), image: SitePictureKey("lg.webp"), look: z.enum(["card", "picture"]), button: short(30), href: WebLink, place: z.enum(AD_PLACES), from: DayOrNone, until: DayOrNone,
}).refine((a) => a.look !== "picture" || !!a.image, { path: ["image"], message: "Add a picture first" }).refine((a) => !a.from || !a.until || a.from <= a.until, { path: ["until"], message: "The last day is before the first" });
export type SiteAd = z.infer<typeof SiteAdSchema>;
export const adRuns = (a: Pick<SiteAd, "on" | "from" | "until">, today: string): boolean => a.on && (!a.from || a.from <= today) && (!a.until || today <= a.until);
/** Every picture the page's content uses. */
export const sitePictures = (c: Pick<SiteContent, "customerApps" | "ads">): string[] => [...c.customerApps.flatMap((a) => [a.icon, a.shot]), ...c.ads.map((a) => a.image)].filter(Boolean);
/** DevEngine's landing page. A field added later needs a default, or content saved before it would be lost. Reviews are typed in from real customers: none = no reviews on the page. */
export const SiteContentSchema = z.object({
  heroBadge: short(60), headlineTop: short(40).min(1, "Enter the headline"), headlineMuted: short(40), description: short(400).min(1, "Enter a description"),
  /** also shown at the top of every shop's admin */ banner: z.object({ on: z.boolean(), text: short(240) }).refine((b) => !b.on || !!b.text, { path: ["text"], message: "Write what the notice says" }),
  /** said under an app that isn't in a store yet */ app: z.object({ message: short(300) }), customerApps: z.array(SiteAppSchema).max(12).default([]), ads: z.array(SiteAdSchema).max(12).default([]),
  show: z.object({ pricing: z.boolean(), apps: z.boolean(), customerApps: z.boolean().default(true), ads: z.boolean().default(true), payments: z.boolean(), reviews: z.boolean() }), featured: z.array(z.uuid()).max(24),
  reviews: z.array(z.object({ business: short(80).min(1), person: short(80), quote: short(400).min(1), result: short(60) })).max(12),
});
export type SiteContent = z.infer<typeof SiteContentSchema>;

/** Papers an applicant can be asked for. */
export const DOC_KINDS = ["trade_licence", "nid_front", "nid_back", "bin_certificate", "shop_photo"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export const DOC_LABEL: Record<DocKind, string> = { trade_licence: "Trade licence", nid_front: "NID, front", nid_back: "NID, back", bin_certificate: "BIN certificate", shop_photo: "Photo of the shop" };
export const DocRule = z.enum(["required", "optional", "off"]);
export type DocRule = z.infer<typeof DocRule>;

const BrandKey = z.string().regex(/^$|^platform\/img\/[0-9a-f-]{36}-(logo|icon)\.png$/);
export const PlatformSettingsSchema = z.object({
  general: z.object({
    name: z.string().trim().min(2).max(60),
    supportWhatsapp: z.string().trim().max(20),
    supportEmail: z.union([z.literal(""), z.email()]),
    supportPhone: short(20).default(""),
    /** when somebody answers, e.g. "Every day, 10 am to 8 pm" */
    supportHours: short(80).default(""),
    defaultLang: z.enum(["en", "bn"]),
  }),
  /** keys of the platform's own pictures, changed with PUT /platform/branding/:picture; "" = the ones that came with it */
  branding: z.object({ logo: BrandKey, logoDark: BrandKey, icon: BrandKey }),
  lifecycle: z.object({
    graceDays: z.number().int().min(0).max(90),
    restrictionDays: z.number().int().min(0).max(400),
    retentionDays: z.number().int().min(30).max(3650),
    trialDays: z.number().int().min(0).max(90),
  }),
  /** may new shops apply, and which papers they send */
  signup: z.object({ open: z.boolean(), closedNote: short(300), docs: z.record(z.enum(DOC_KINDS), DocRule) }),
  /** answers the support desk uses often; {owner} and {shop} are filled in */
  support: z.object({ replies: z.array(z.object({ id: z.string().min(1).max(40), title: short(60).min(1), body: z.string().trim().min(1).max(1000) })).max(50) }),
  /** messages about applications, sign-ins and closed shops; those about bills are in `templates` */
  messages: z.array(z.object({ id: z.enum(PEOPLE_TEMPLATES), en: z.string().trim().min(5).max(300), bn: z.string().trim().min(5).max(300) })).length(PEOPLE_TEMPLATES.length)
    .refine((t) => new Set(t.map((x) => x.id)).size === t.length, "Each message once"),
  tax: z.object({ legalName: short(120).default(""), address: short(300).default(""), vatPct: z.number().min(0).max(100), bin: z.string().trim().max(20), invoicePrefix: z.string().trim().min(1).max(10) }),
  security: z.object({ require2fa: z.literal(true), sessionHours: z.number().int().min(1).max(24), ipAllowlist: z.string().max(2000) }),
  reservedSlugs: z.array(slug).max(500),
  content: SiteContentSchema,
  /** days before and after the due date on which a shop is reminded; the invoice comes with the first reminder */
  dunning: z.object({ reminderDays: z.array(z.number().int().min(1).max(30)).min(1).max(6), retryDays: z.array(z.number().int().min(1).max(60)).max(6) }),
  /** where shops send money by hand */
  payTo: z.array(z.object({ method: z.enum(["bkash", "nagad", "rocket", "bank"]), account: z.string().trim().min(5).max(300), note: z.string().trim().max(120) })).max(6),
  templates: z.array(z.object({ id: z.enum(BILL_TEMPLATES), name: z.string().max(60), channel: z.enum(["sms", "email"]), en: z.string().trim().min(5).max(300), bn: z.string().trim().min(5).max(300) })).length(BILL_TEMPLATES.length)
    .refine((t) => new Set(t.map((x) => x.id)).size === t.length, "Each message once"),
});
export type PlatformSettings = z.infer<typeof PlatformSettingsSchema>;
export type SettingsKey = keyof PlatformSettings;
export const SETTINGS_KEYS = Object.keys(PlatformSettingsSchema.shape) as SettingsKey[];

/** Used until Super Admin saves a section. */
export const DEFAULT_SETTINGS: PlatformSettings = {
  general: { name: "DevEngine POS", supportWhatsapp: "", supportEmail: "", supportPhone: "", supportHours: "", defaultLang: "en" },
  branding: { logo: "", logoDark: "", icon: "" },
  lifecycle: { graceDays: 14, restrictionDays: 365, retentionDays: 90, trialDays: 30 },
  signup: { open: true, closedNote: "", docs: { trade_licence: "required", nid_front: "required", nid_back: "required", bin_certificate: "optional", shop_photo: "optional" } },
  support: { replies: [
    { id: "details", title: "Ask for details", body: "Hi {owner}, thanks for writing. Please tell us which screen you were on, what you pressed, and what you saw. A photo of the screen helps." },
    { id: "docs", title: "Need documents", body: "Hi {owner}, to finish your verification please send your trade licence and both sides of your NID." },
    { id: "fixed", title: "Fixed", body: "Hi {owner}, this is fixed now. Please reload the page and try again. Write here if anything still looks wrong." },
  ] },
  messages: DEFAULT_PEOPLE_TEMPLATES,
  tax: { legalName: "", address: "", vatPct: 15, bin: "", invoicePrefix: "DE" },
  security: { require2fa: true, sessionHours: 12, ipAllowlist: "" },
  reservedSlugs: ["invite", "admin", "api", "app", "www", "workspace", "signin", "signup", "help", "support", "billing", "pricing", "status", "docs", "blog", "devengine", "stores", "cdn", "media"],
  content: {
    heroBadge: "Built for modern retail operations", headlineTop: "Run retail", headlineMuted: "with clarity.",
    description: "DevEngine POS gives every retailer a secure, scalable workspace for sales, inventory, customers and finance, so every decision feels faster, clearer and in control.",
    banner: { on: false, text: "" }, app: { message: "Coming soon to Google Play and the App Store." }, customerApps: [], ads: [], show: { pricing: true, apps: true, customerApps: true, ads: true, payments: true, reviews: true }, featured: [], reviews: [],
  },
  dunning: { reminderDays: [7, 3, 1], retryDays: [1, 3, 5] },
  payTo: [],
  templates: DEFAULT_BILL_TEMPLATES,
};

// ── platform team ──────────────────────────────────────────────────────────────────────
export const PLATFORM_ROLES = ["owner", "finance", "support", "reviewer", "viewer"] as const;

export const PlatformMemberView = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(PLATFORM_ROLES),
  avatar: z.string().nullable(),
  status: z.enum(["active", "invited", "disabled"]),
  totp: z.boolean(),
  lastLoginAt: z.string().nullable(),
});
export type PlatformMemberView = z.infer<typeof PlatformMemberView>;

export const InviteInput = z.object({ name: z.string().trim().min(2).max(80), email: z.email().trim().toLowerCase(), role: z.enum(PLATFORM_ROLES) });
export type InviteInput = z.infer<typeof InviteInput>;

/** `setupUrl` is shown once to the inviter, who sends it to the new member. */
export const InviteCreated = z.object({ member: PlatformMemberView, setupUrl: z.string(), expiresAt: z.string() });
export type InviteCreated = z.infer<typeof InviteCreated>;

export const MemberUpdateInput = z.object({ role: z.enum(PLATFORM_ROLES).optional(), status: z.enum(["active", "disabled"]).optional() });
export type MemberUpdateInput = z.infer<typeof MemberUpdateInput>;

export const InviteAcceptInput = z.object({ token: z.string().min(20).max(200), password: z.string().min(12).max(200) });
export type InviteAcceptInput = z.infer<typeof InviteAcceptInput>;

/** A new link for somebody who forgot the password, or a fresh start of their two-step sign-in. */
export const MemberResetInput = z.object({ what: z.enum(["password", "2fa"]) });
export type MemberResetInput = z.infer<typeof MemberResetInput>;
/** `setupUrl` only for a password: shown once, to send to the person. */
export const MemberReset = z.object({ setupUrl: z.string().nullable() });
export type MemberReset = z.infer<typeof MemberReset>;
