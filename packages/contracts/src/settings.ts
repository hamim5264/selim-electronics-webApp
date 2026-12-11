import { z } from "zod";

/**
 * Platform settings Super Admin edits (/platform/settings). Payment gateways, SMS,
 * couriers and message templates arrive with H5/H8; demo controls don't exist on the server.
 */
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,38}$/);

export const PlatformSettingsSchema = z.object({
  general: z.object({
    name: z.string().trim().min(2).max(60),
    supportWhatsapp: z.string().trim().max(20),
    supportEmail: z.union([z.literal(""), z.email()]),
    defaultLang: z.enum(["en", "bn"]),
  }),
  lifecycle: z.object({
    graceDays: z.number().int().min(0).max(90),
    restrictionDays: z.number().int().min(0).max(90),
    retentionDays: z.number().int().min(30).max(3650),
    trialDays: z.number().int().min(0).max(90),
  }),
  tax: z.object({ vatPct: z.number().min(0).max(100), bin: z.string().trim().max(20), invoicePrefix: z.string().trim().min(1).max(10) }),
  security: z.object({ require2fa: z.literal(true), sessionHours: z.number().int().min(1).max(24), ipAllowlist: z.string().max(2000) }),
  reservedSlugs: z.array(slug).max(500),
});
export type PlatformSettings = z.infer<typeof PlatformSettingsSchema>;
export type SettingsKey = keyof PlatformSettings;
export const SETTINGS_KEYS = Object.keys(PlatformSettingsSchema.shape) as SettingsKey[];

/** Used until Super Admin saves a section. */
export const DEFAULT_SETTINGS: PlatformSettings = {
  general: { name: "DevEngine POS", supportWhatsapp: "", supportEmail: "", defaultLang: "en" },
  lifecycle: { graceDays: 7, restrictionDays: 14, retentionDays: 90, trialDays: 14 },
  tax: { vatPct: 15, bin: "", invoicePrefix: "DE" },
  security: { require2fa: true, sessionHours: 12, ipAllowlist: "" },
  reservedSlugs: ["admin", "api", "app", "www", "workspace", "signin", "signup", "help", "support", "billing", "pricing", "status", "docs", "blog", "devengine"],
};

// ── platform team ──────────────────────────────────────────────────────────────────────
export const PLATFORM_ROLES = ["owner", "finance", "support", "reviewer", "viewer"] as const;

export const PlatformMemberView = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(PLATFORM_ROLES),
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
