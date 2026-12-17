// Shared domain types. They mirror the phase-H database rows (snake_case → camelCase).
// Money is always an integer number of paisa (৳1 = 100 paisa).

import type { FeatureKey, LimitKey } from "../entitlements/catalogue";
import type { LifecycleStatus } from "../entitlements/resolver";
export type { LifecycleStatus };

export type Paisa = number;
export type ISODate = string;

export type Vertical = import("@devengine/core/business").BusinessKey;

export type PlanVisibility = "public" | "private" | "legacy";

export type Plan = {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  visibility: PlanVisibility;
  sort: number;
  badge?: string;
  archivedAt?: ISODate | null;
  /** API mode: the plans a shop on this one can move to by itself */
  upgradeTo?: string[];
};

export type PlanVersion = {
  id: string;
  planId: string;
  version: number;
  note?: string;
  priceMonth: Paisa;
  priceYear: Paisa;
  setupFee: Paisa;
  trialDays: number;
  overageAllowed: boolean;
  features: FeatureKey[];
  limits: Partial<Record<LimitKey, number>>;
  createdAt: ISODate;
};

export type Addon = {
  id: string;
  key: string;
  description?: string;
  allowedPlanIds?: string[];
  archived?: boolean;
  nameEn: string;
  nameBn: string;
  billing: "month" | "year" | "once";
  price: Paisa;
  grantsFeatures: FeatureKey[];
  limitIncrements: Partial<Record<LimitKey, number>>;
  maxQty: number;
};

export type TenantAddon = { addonId: string; qty: number; startsAt: ISODate; endsAt?: ISODate | null };

export type TenantOverride = {
  id: string;
  kind: "feature" | "limit";
  key: FeatureKey | LimitKey;
  value: boolean | number;
  reason: string;
  expiresAt?: ISODate | null;
  createdBy: string;
  createdAt: ISODate;
  revokedAt?: ISODate | null;
};

export type Branch = {
  id: string;
  nameEn: string;
  nameBn: string;
  kind: "store" | "warehouse";
  district: string;
  isDefault?: boolean;
  // phase G
  address?: string;
  phone?: string;
  /** packs and ships online orders by default */
  onlineDefault?: boolean;
};

export type Register = { id: string; branchId: string; name: string; /** receipt printer profile (phase G) */ printerId?: string | null; /** connected mode: the R1, R2… of receipts made offline */ no?: number };

export type Tenant = {
  id: string;
  slug: string;
  name: string;
  nameBn: string;
  /** API mode: public addresses of the logo and tab icon */
  logo?: string | null;
  favicon?: string | null;
  vertical: Vertical;
  status: LifecycleStatus;
  planVersionId: string;
  addons: TenantAddon[];
  overrides: TenantOverride[];
  branches: Branch[];
  registers: Register[];
  usage: Partial<Record<LimitKey, number>>;
  ownerName: string;
  ownerPhone: string;
  district: string;
  trialEndsAt?: ISODate | null;
  currentPeriodEnd?: ISODate | null;
  createdAt: ISODate;
  /** API mode: closed branches keep their names on old sales and stock history */
  closedBranches?: Branch[];
  /** API mode: number of branches (the list itself isn't loaded for every shop) */
  branchCount?: number;
  /** demo-only: lightweight tenants exist only to fill Super Admin lists */
  demo?: "full" | "light";
  // phase B: subscription + health inputs
  email?: string;
  billingCycle?: "month" | "year";
  autoRenew?: boolean;
  lastActiveAt?: ISODate;
  /** API mode: every piece of data of the closed shop was deleted */
  erasedAt?: ISODate | null;
  /** API mode: which first steps the shop has done */
  setup?: string[];
  health?: { activeDays14: number; sales7d: number; setupDone: number; setupTotal: number };
  /** scheduled plan change (downgrades apply at renewal) */
  pendingPlanVersionId?: string | null;
  // phase G: the merchant's own billing page
  /** explicit consent for auto-renew: when, which consent text, who */
  autoRenewConsent?: { at: ISODate; textVersion: string; by: string } | null;
  /** cancelled: stays active until the period ends, then read-only */
  cancelAt?: ISODate | null;
  cancelReason?: string | null;
  couponCode?: string | null;
  /** API mode: money DevEngine holds for the shop */
  credit?: number;
  nextBillingCycle?: "month" | "year" | null;
  paymentMethod?: { kind: "bkash" | "card" | "link"; label: string } | null;
};

export type MockSettings = {
  latencyMs: [number, number];
  errorRate: number; // 0..1
  clockOffsetDays: number;
};

// ── Phase B: platform (Super Admin) data ─────────────────────────────────────

export type PlatformRole = "owner" | "finance" | "support" | "reviewer" | "viewer";

export type PlatformMember = {
  id: string; name: string; email: string; role: PlatformRole; totp: boolean;
  status: "active" | "invited" | "disabled"; lastLoginAt?: ISODate | null; avatar?: string | null;
};

export type InvoiceStatus = "draft" | "open" | "paid" | "void" | "uncollectible" | "refunded";
export type PlatformInvoice = {
  id: string; number: string; tenantId: string; periodStart: ISODate; periodEnd: ISODate;
  lines: { label: string; amount: Paisa }[]; subtotal: Paisa; discount: Paisa; vat: Paisa; total: Paisa;
  status: InvoiceStatus; dueAt: ISODate; paidAt?: ISODate | null; couponCode?: string | null;
  /** API mode: kept with the invoice when it was issued, so later changes of names or VAT don't touch it */
  issuedAt?: ISODate; closedAt?: ISODate | null; closedReason?: string | null; vatPct?: number;
  kind?: "subscription" | "upgrade" | "addon" | "sms" | "change";
  issuer?: { name: string; address?: string; bin: string; email: string }; billedTo?: { name: string; owner: string; phone: string; district: string };
};
export type PlatformPayment = {
  id: string; tenantId: string; invoiceId?: string | null; method: "bkash" | "nagad" | "rocket" | "card" | "sslcommerz" | "bank" | "cash" | "credit";
  ref: string; amount: Paisa; status: "succeeded" | "failed" | "refunded"; at: ISODate; note?: string; /** API mode: the part that became the shop's credit */ toCredit?: number; by?: string;
};
export type Coupon = {
  id: string; code: string; kind: "percent" | "fixed"; value: number; planIds: string[];
  /** 1 = first payment only, n = n billing cycles, 0 = forever */
  cycles: number; maxRedemptions: number; redeemed: number; startsAt: ISODate; endsAt?: ISODate | null; active: boolean;
};
export type DunningSettings = { reminderDays: number[]; retryDays: number[]; /** demo only: DevEngine never charges by itself */ autoCharge?: boolean };

export type TicketMessage = { id: string; from: "shop" | "staff" | "note"; author: string; /** API mode */ avatar?: string | null; body: string; at: ISODate };
export type Ticket = {
  id: string; /** SUP-1001 (API mode; the prototype shows the id) */ number?: string; tenantId: string; subject: string; category: "billing" | "technical" | "onboarding" | "verification" | "feature";
  priority: "low" | "normal" | "high" | "urgent"; status: "open" | "pending" | "solved";
  assigneeId?: string | null; createdAt: ISODate; slaDueAt: ISODate; messages: TicketMessage[];
};

export type AuditCategory = "plan" | "catalogue" | "addon" | "tenant" | "lifecycle" | "override" | "billing" | "coupon" | "flag" | "announcement" | "support" | "application" | "settings" | "team" | "content" | "auth";
export type AuditEntry = {
  id: string; at: ISODate; actor: string; actorKind: "platform" | "member" | "system" | "support";
  category: AuditCategory; action: string; tenantId?: string | null; target: string;
  before?: unknown; after?: unknown; reason?: string; emergency?: boolean;
};

export type FeatureFlag = { key: string; label: string; description: string; mode: "off" | "tenants" | "percent" | "all"; percent: number; tenantIds: string[]; updatedAt: ISODate };

export type Announcement = {
  id: string; kind: "banner" | "modal" | "inbox"; tone: "info" | "warning" | "success";
  titleEn: string; titleBn: string; bodyEn: string; bodyBn: string;
  target: { plans: string[]; verticals: Vertical[]; statuses: LifecycleStatus[]; districts: string[]; tenantIds: string[] };
  startsAt: ISODate; endsAt?: ISODate | null; createdAt: ISODate; createdBy: string; ctaLabel?: string; ctaUrl?: string;
};

export type ApplicationDoc = { kind: "trade_licence" | "nid_front" | "nid_back" | "bin" | "shop_photo"; label: string; provided: boolean };
export type Application = {
  id: string; businessName: string; slug: string; ownerName: string; phone: string; email: string;
  vertical: Vertical; district: string; address: string; submittedAt: ISODate;
  status: "pending" | "docs_requested" | "approved" | "rejected";
  docs: ApplicationDoc[]; checklist: Record<string, boolean>; requestedPlanId: string;
  message?: string; decidedAt?: ISODate | null; decidedBy?: string | null; tenantId?: string | null;
};

export type SupportSession = {
  id: string; tenantId: string; staffId: string; reason: string; emergency: boolean;
  status: "requested" | "active" | "ended" | "declined"; requestedAt: ISODate; startsAt?: ISODate | null; endsAt?: ISODate | null;
};
export type SubscriptionEvent = { id: string; tenantId: string; from: LifecycleStatus; to: LifecycleStatus; reason: string; actor: string; at: ISODate };
export type TenantNote = { id: string; tenantId: string; author: string; body: string; at: ISODate; pinned?: boolean };
export type FeaturePause = { reason: string; at: string; by: string };
export type CatalogueEdit = { labelEn?: string; labelBn?: string; description?: string; beta?: boolean; showOnPricing?: boolean; /** Global kill switch: off for every shop while set. */ paused?: FeaturePause | null };

export type PlatformSettings = {
  general: { name: string; supportWhatsapp: string; supportEmail: string; supportPhone?: string; supportHours?: string; defaultLang: "en" | "bn" };
  lifecycle: { graceDays: number; restrictionDays: number; retentionDays: number; trialDays: number };
  tax: { legalName?: string; address?: string; vatPct: number; bin: string; invoicePrefix: string };
  gateways: { id: string; name: string; enabled: boolean; mode: "sandbox" | "live"; key: string }[];
  sms: { providers: { id: string; name: string; enabled: boolean }[]; sender: string; resalePrice: Paisa };
  couriers: { id: string; name: string; enabled: boolean }[];
  templates: { id: string; name: string; channel: "sms" | "email"; en: string; bn: string }[];
  security: { require2fa: boolean; sessionHours: number; ipAllowlist: string };
  reservedSlugs: string[];
  dunning: DunningSettings;
  /** API mode: where shops send money by hand */
  payTo?: import("@devengine/contracts/billing").PayTo[];
  /** API mode: who may apply and with which papers; ready answers of the support desk; messages about applications and sign-ins */
  signup?: import("@devengine/contracts/settings").PlatformSettings["signup"];
  support?: import("@devengine/contracts/settings").PlatformSettings["support"];
  messages?: import("@devengine/contracts/settings").PlatformSettings["messages"];
  /** API mode: DevEngine's landing page (the prototype keeps its own in platform/platformState) */
  content?: import("@devengine/contracts/settings").SiteContent;
};

export type PlatformData = {
  members: PlatformMember[];
  invoices: PlatformInvoice[];
  payments: PlatformPayment[];
  coupons: Coupon[];
  tickets: Ticket[];
  cannedReplies: { id: string; title: string; body: string }[];
  audit: AuditEntry[];
  flags: FeatureFlag[];
  announcements: Announcement[];
  applications: Application[];
  sessions: SupportSession[];
  events: SubscriptionEvent[];
  notes: TenantNote[];
  catalogue: Record<string, CatalogueEdit>;
  settings: PlatformSettings;
  /** demo: which platform member is signed in */
  currentMemberId: string;
  /** plan id → plan ids a shop on it may move to (upgrade/downgrade rules) */
  upgradeRules: Record<string, string[]>;
  /** Store designs page: per theme, template and palette, which plans (and extra shops) get it. Missing = the tier default. */
  storeDesigns?: import("./storeDesigns").DesignRules;
  /** API mode only: what each shop's website uses, applications nobody decided on yet, and courier connections */
  storeUse?: import("@devengine/contracts/online-store").DesignUse[];
  trouble?: { problems: number; jobsStopped: boolean };
  waiting?: { id: string; businessName: string; submittedAt: string }[];
  couriersOn?: { on: number; total: number };
  /** API mode: what shops say they paid, SMS names they ask for, and what this server can do */
  desk?: Pick<import("@devengine/contracts/platform").PlatformState["billing"], "claims" | "senders" | "truncated" | "gateway" | "sms" | "mail">;
};

export type MockDb = {
  schema: 3;
  plans: Plan[];
  planVersions: PlanVersion[];
  addons: Addon[];
  tenants: Tenant[];
  settings: MockSettings;
  platform: PlatformData;
  /** feature keys this saved database already knows; newer ones are added to the seed plans once */
  featureKeysSeen?: string[];
  /** 2 once the default language moved to English */
  langDefaultV?: number;
};

export type ListQuery = { q?: string; page?: number; limit?: number; sort?: string; filter?: Record<string, string> };
export type Page<T> = { data: T[]; page: number; limit: number; total: number };

export type ApiErrorCode = "feature_locked" | "limit_reached" | "read_only" | "not_found" | "conflict" | "network" | "server";
export class ApiError extends Error {
  code: ApiErrorCode;
  details?: Record<string, unknown>;
  constructor(code: ApiErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
