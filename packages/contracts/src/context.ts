import { z } from "zod";
import { SupportSessionView } from "./access.ts";
import { RegisterView } from "./cash.ts";
import { ShopAnnouncement } from "./engage.ts";

/**
 * GET /t/:slug/context: everything a shop screen needs to decide what to show.
 * `effective` is computed with the same resolver the web app uses (@devengine/core).
 */
export const PlanVersionView = z.object({
  id: z.string(),
  planId: z.string(),
  version: z.number().int(),
  priceMonth: z.number().int(),
  priceYear: z.number().int(),
  setupFee: z.number().int(),
  trialDays: z.number().int(),
  overageAllowed: z.boolean(),
  features: z.array(z.string()),
  limits: z.record(z.string(), z.number()),
  createdAt: z.string(),
});
export type PlanVersionView = z.infer<typeof PlanVersionView>;

export const PlanView = z.object({
  id: z.string(),
  slug: z.string(),
  nameEn: z.string(),
  nameBn: z.string(),
  visibility: z.enum(["public", "private", "legacy"]),
  sort: z.number().int(),
  badge: z.string().nullable(),
  archivedAt: z.string().nullable(),
  /** plans a shop on this plan may move to (upgrade/downgrade rules) */
  upgradeTo: z.array(z.string()),
});
export type PlanView = z.infer<typeof PlanView>;

export const AddonView = z.object({
  id: z.string(),
  key: z.string(),
  nameEn: z.string(),
  nameBn: z.string(),
  description: z.string().nullable(),
  billing: z.enum(["month", "year", "once"]),
  price: z.number().int(),
  grantsFeatures: z.array(z.string()),
  limitIncrements: z.record(z.string(), z.number()),
  maxQty: z.number().int(),
  allowedPlanIds: z.array(z.string()),
  archived: z.boolean(),
});
export type AddonView = z.infer<typeof AddonView>;

export const FeatureSettingView = z.object({
  key: z.string(),
  labelEn: z.string().nullable(),
  labelBn: z.string().nullable(),
  description: z.string().nullable(),
  beta: z.boolean().nullable(),
  showOnPricing: z.boolean().nullable(),
  pausedAt: z.string().nullable(),
  pausedReason: z.string().nullable(),
  /** name of the DevEngine staff member who paused it */
  pausedBy: z.string().nullable(),
});
export type FeatureSettingView = z.infer<typeof FeatureSettingView>;

export const CatalogResponse = z.object({
  plans: z.array(PlanView),
  versions: z.array(PlanVersionView),
  addons: z.array(AddonView),
  features: z.array(FeatureSettingView),
});
export type CatalogResponse = z.infer<typeof CatalogResponse>;

export const TenantView = z.object({
  id: z.string(),
  slug: z.string(),
  nameEn: z.string(),
  nameBn: z.string().nullable(),
  status: z.string(),
  vertical: z.string(),
  district: z.string().nullable(),
  ownerName: z.string().nullable(),
  ownerPhone: z.string().nullable(),
  /** public addresses of the logo and tab icon from the shop's settings */
  logo: z.string().nullable(),
  favicon: z.string().nullable(),
  defaultLang: z.string(),
  planVersionId: z.string().nullable(),
  /** a plan change scheduled for the next renewal */
  pendingPlanVersionId: z.string().nullable(),
  trialEndsAt: z.string().nullable(),
  currentPeriodEnd: z.string().nullable(),
  createdAt: z.string(),
});
export type TenantView = z.infer<typeof TenantView>;

export const TenantAddonView = z.object({ id: z.string(), addonId: z.string(), qty: z.number().int(), startsAt: z.string(), endsAt: z.string().nullable() });
export const TenantOverrideView = z.object({
  id: z.string(),
  kind: z.enum(["feature", "limit"]),
  key: z.string(),
  value: z.union([z.boolean(), z.number()]),
  reason: z.string(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  createdBy: z.string(),
  createdAt: z.string(),
});

export const ContextResponse = z.object({
  tenant: TenantView,
  member: z.object({ id: z.string(), userId: z.string(), roleId: z.string(), isOwner: z.boolean(), branchIds: z.array(z.string()).nullable() }),
  permissions: z.array(z.string()),
  /** the caller's role: a system role or one of the shop's own */
  role: z.object({ id: z.string(), name: z.string(), nameBn: z.string(), discountLimitPct: z.number() }),
  branches: z.array(z.object({ id: z.string(), code: z.string(), nameEn: z.string(), nameBn: z.string().nullable(), kind: z.enum(["store", "warehouse"]), address: z.string(), district: z.string(), phone: z.string() })),
  /** names of closed branches, for old sales and stock history */
  closedBranches: z.array(z.object({ id: z.string(), nameEn: z.string(), nameBn: z.string().nullable() })),
  /** counters in use, at every branch */
  registers: z.array(RegisterView),
  addons: z.array(TenantAddonView),
  overrides: z.array(TenantOverrideView),
  usage: z.record(z.string(), z.number()),
  effective: z.object({
    features: z.array(z.string()),
    paused: z.array(z.string()),
    limits: z.record(z.string(), z.number()),
    mode: z.enum(["full", "read_only", "locked"]),
    status: z.string(),
  }),
  catalog: CatalogResponse,
  /** the open support session (requested or active), for the owner's consent banner */
  support: SupportSessionView.nullable(),
  /** true when DevEngine support is the caller (support token) */
  viaSupport: z.boolean(),
  /** keys of the feature flags that are on for this shop */
  flags: z.array(z.string()),
  /** announcements live for this shop now */
  announcements: z.array(ShopAnnouncement),
  /** the shop's website: its address (also for links to orders) and what is set up on it */
  store: z.object({ url: z.string(), live: z.boolean(), gateway: z.enum(["live", "test"]).nullable(), pixelId: z.string(), ga4Id: z.string() }),
});
export type ContextResponse = z.infer<typeof ContextResponse>;
