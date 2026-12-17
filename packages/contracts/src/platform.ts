import { z } from "zod";
import { FEATURE_KEYS, LIMIT_KEYS } from "./features.ts";
import { AddonView, CatalogResponse, TenantAddonView, TenantOverrideView, TenantView } from "./context.ts";
import type { ClaimView, CouponView, InvoiceView, PaymentView, SenderNameView, SubscriptionView } from "./billing.ts";
import { Paisa } from "./common.ts";
import { SupportSessionView } from "./access.ts";
import { AnnouncementView, FlagView, TicketView } from "./engage.ts";
import { DesignRuleInput } from "./online-store.ts";
import { PlatformMemberView, PlatformSettingsSchema } from "./settings.ts";

/** Super Admin (`/platform/*`) requests and responses for plans, add-ons, the feature catalogue, shops and audit. */

const FeatureKey = z.enum(FEATURE_KEYS as unknown as [string, ...string[]]);
const LimitKey = z.enum(LIMIT_KEYS as unknown as [string, ...string[]]);
const LIFECYCLE = ["pending_review", "trialing", "active", "past_due", "restricted", "suspended", "closed", "rejected"] as const;
export const LifecycleStatusInput = z.enum(LIFECYCLE);

// -1 = unlimited (UNLIMITED in @devengine/core)
const Limits = z.partialRecord(LimitKey, z.number().int().min(-1));
const Reason = z.string().trim().min(3).max(300);

/** How much a shop uses DevEngine: counts only, never what it sells or to whom. */
export const ShopActivityView = z.object({ activeDays: z.number().int(), sales7: z.number().int(), sales30: z.number().int(), lastSaleAt: z.string().nullable(), setup: z.array(z.string()), updatedAt: z.string() });
export type ShopActivityView = z.infer<typeof ShopActivityView>;

// ── reads ───────────────────────────────────────────────────────────────────────────────
export const PlatformTenantView = TenantView.extend({
  addons: z.array(TenantAddonView),
  overrides: z.array(TenantOverrideView),
  usage: z.record(z.string(), z.number()),
  branchCount: z.number().int(),
  subscription: z.custom<SubscriptionView>(),
  /** null: not counted yet */
  activity: ShopActivityView.nullable(),
  /** when somebody of the shop last used it */
  lastSeenAt: z.string().nullable(),
  erasedAt: z.string().nullable(),
});
export type PlatformTenantView = z.infer<typeof PlatformTenantView>;

export const SubscriptionEventView = z.object({ id: z.string(), tenantId: z.string(), from: z.string().nullable(), to: z.string(), reason: z.string(), actor: z.string(), at: z.string() });
export type SubscriptionEventView = z.infer<typeof SubscriptionEventView>;

export const AuditView = z.object({
  id: z.string(),
  at: z.string(),
  tenantId: z.string().nullable(),
  actorKind: z.string(),
  /** a readable name ("Hamim (Owner)", "System", "Shop owner") */
  actor: z.string(),
  action: z.string(),
  target: z.string().nullable(),
  /** who or what the line is about, when it isn't a shop: the applicant's shop name, the team member */
  about: z.string().nullable(),
  details: z.unknown(),
});
export type AuditView = z.infer<typeof AuditView>;

/** GET /platform/state: everything the Super Admin screens for plans, catalogue, shops and audit read. */
export const PlatformState = z.object({
  catalog: CatalogResponse,
  tenants: z.array(PlatformTenantView),
  events: z.array(SubscriptionEventView),
  audit: z.array(AuditView),
  settings: PlatformSettingsSchema,
  team: z.array(PlatformMemberView),
  supportSessions: z.array(SupportSessionView),
  flags: z.array(FlagView),
  announcements: z.array(AnnouncementView),
  tickets: z.array(TicketView),
  /** what each theme, template and palette is allowed for, and which shops use it */
  designs: z.object({
    rules: z.object({ theme: z.record(z.string(), DesignRuleInput).optional(), template: z.record(z.string(), DesignRuleInput).optional(), palette: z.record(z.string(), DesignRuleInput).optional() }),
    use: z.array(z.object({ tenantId: z.string(), live: z.boolean(), theme: z.string(), template: z.string().nullable(), palette: z.string().nullable() })),
  }),
  /** applications nobody decided on yet */
  /** open problems (Settings → Problems), and whether the background jobs have stopped */
  trouble: z.object({ problems: z.number().int(), jobsStopped: z.boolean() }),
  waiting: z.array(z.object({ id: z.string(), businessName: z.string(), submittedAt: z.string() })),
  couriers: z.object({ on: z.number().int(), total: z.number().int() }),
  /** DevEngine's own billing; `truncated`: there is more than the newest rows sent here */
  billing: z.object({
    invoices: z.array(z.custom<InvoiceView>()), payments: z.array(z.custom<PaymentView>()), coupons: z.array(z.custom<CouponView>()), claims: z.array(z.custom<ClaimView>()), senders: z.array(z.custom<SenderNameView>()),
    truncated: z.boolean(), gateway: z.enum(["live", "test"]).nullable(), sms: z.object({ provider: z.string(), live: z.boolean() }), mail: z.boolean(),
  }),
});
export type PlatformState = z.infer<typeof PlatformState>;

// ── plans ───────────────────────────────────────────────────────────────────────────────
export const PlanCreateInput = z.object({ fromPlanId: z.string().optional() });
export type PlanCreateInput = z.infer<typeof PlanCreateInput>;

export const PlanSaveInput = z.object({
  meta: z.object({
    slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,39}$/),
    nameEn: z.string().trim().min(1).max(60),
    nameBn: z.string().trim().min(1).max(60),
    visibility: z.enum(["public", "private", "legacy"]),
    sort: z.number().int().min(0).max(999),
    badge: z.string().trim().max(30).nullable(),
  }),
  draft: z.object({
    priceMonth: Paisa.min(0),
    priceYear: Paisa.min(0),
    setupFee: Paisa.min(0),
    trialDays: z.number().int().min(0).max(90),
    overageAllowed: z.boolean(),
    features: z.array(FeatureKey),
    limits: Limits,
    note: z.string().trim().max(200).optional(),
  }),
  mode: z.enum(["grandfather", "migrate_renewal", "migrate_now"]),
  upgradeTo: z.array(z.string()),
});
export type PlanSaveInput = z.infer<typeof PlanSaveInput>;
export const PlanSaveResult = z.object({ version: z.number().int(), moved: z.number().int(), skipped: z.number().int() });
export type PlanSaveResult = z.infer<typeof PlanSaveResult>;

export const ArchiveInput = z.object({ archived: z.boolean() });

// ── add-ons ─────────────────────────────────────────────────────────────────────────────
export const AddonInput = AddonView.extend({
  id: z.string().regex(/^[a-z0-9_]{2,60}$/),
  key: z.string().trim().regex(/^[a-z0-9_.]{2,60}$/),
  nameEn: z.string().trim().min(1).max(60),
  nameBn: z.string().trim().min(1).max(60),
  price: Paisa.min(0),
  grantsFeatures: z.array(FeatureKey),
  limitIncrements: Limits,
  maxQty: z.number().int().min(1).max(100),
});
export type AddonInput = z.infer<typeof AddonInput>;

// ── catalogue ───────────────────────────────────────────────────────────────────────────
export const FeatureEditInput = z.object({
  labelEn: z.string().trim().min(1).max(80).optional(),
  labelBn: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  beta: z.boolean().optional(),
  showOnPricing: z.boolean().optional(),
});
export type FeatureEditInput = z.infer<typeof FeatureEditInput>;
export const PauseInput = z.object({ reason: z.string().trim().min(5).max(140) });

// ── shops ───────────────────────────────────────────────────────────────────────────────
export const TenantStatusInput = z.object({ to: LifecycleStatusInput, reason: Reason });
export type TenantStatusInput = z.infer<typeof TenantStatusInput>;
/** `bill`: with "now", ask for (or give back) the difference for the days left. */
export const TenantPlanInput = z.object({ versionId: z.string(), timing: z.enum(["now", "renewal"]), bill: z.boolean().default(true) });
export type TenantPlanInput = z.infer<typeof TenantPlanInput>;
export const TenantAddonInput = z.object({ qty: z.number().int().min(0).max(100) });
export const OverrideInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("feature"), key: FeatureKey, value: z.boolean(), reason: Reason, expiresAt: z.iso.datetime().nullable().optional() }),
  z.object({ kind: z.literal("limit"), key: LimitKey, value: z.number().int().min(-1), reason: Reason, expiresAt: z.iso.datetime().nullable().optional() }),
]);
export type OverrideInput = z.infer<typeof OverrideInput>;
