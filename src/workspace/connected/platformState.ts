// API mode: Super Admin's plans, add-ons, catalogue, shops and audit come from GET /platform/state.
// The snapshot has the same shape the prototype's screens read (MockDb), so a screen only swaps
// its data source. Nothing here comes from the mock seed.
import { businessOf } from "@devengine/core/business";
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { AuditView, PlatformState } from "@devengine/contracts/platform";
import { DEFAULT_SETTINGS } from "@devengine/contracts/settings";
import { auditGroup } from "@devengine/core/platform/audit";
import { SETUP_STEPS } from "@devengine/core/platform/health";
import { ApiError, api } from "../../api/client";
import { shallowEqual } from "../../data/mock/store";
import type {
  Addon, Announcement, AuditCategory, AuditEntry, CatalogueEdit, LifecycleStatus, MockDb, Plan, PlanVersion, Tenant, TenantOverride, Vertical,
} from "../../data/types";
import type { FeatureKey, LimitKey } from "../../entitlements";
import { say } from "../../brand";

type Status = { loading: boolean; error: string | null; loadedAt: number | null };

/** Gateways, SMS and couriers of the prototype have no place in the server's settings. */
const EMPTY_SETTINGS: MockDb["platform"]["settings"] = { ...DEFAULT_SETTINGS, gateways: [], sms: { providers: [], sender: "", resalePrice: 0 }, couriers: [] };

function emptyDb(): MockDb {
  return {
    schema: 3,
    plans: [],
    planVersions: [],
    addons: [],
    tenants: [],
    settings: { latencyMs: [0, 0], errorRate: 0, clockOffsetDays: 0 },
    platform: {
      members: [], invoices: [], payments: [], coupons: [], tickets: [], cannedReplies: [], audit: [], flags: [], announcements: [],
      applications: [], sessions: [], events: [], notes: [], catalogue: {}, settings: EMPTY_SETTINGS, currentMemberId: "", upgradeRules: {},
    },
  };
}

let db: MockDb = emptyDb();
let status: Status = { loading: false, error: null, loadedAt: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};


/** Readable text for audit lines written before details.summary existed (sign-up, applications). */
const ACTION_TEXT: Record<string, string> = {
  "application.submit": "Submitted a shop application",
  "application.approve": "Approved a shop application",
  "application.reply": "Answered DevEngine",
  "application.docs_requested": "Asked the applicant for documents",
  "application.rejected": "Rejected a shop application",
  "user.signup": "Created an account",
  "user.password_reset": "Reset their password",
  "support.request": "Opened a screen in a support session",
  "support.session.approve": "Allowed DevEngine support in",
  "support.session.decline": "Declined DevEngine support",
  "support.session.end": "Ended the support session",
  "team.invite_accepted": "Accepted the team invite",
  "platform.login": "Signed in",
  "platform.password_reset": "Chose a new password from a link",
  "platform.password_forgot": "Asked for a new password link",
  "platform.password_changed": "Changed their password",
  "platform.totp_enabled": "Turned on 2-step sign-in",
  "ticket.open": "Opened a support ticket",
  "ticket.close": "Closed their support ticket",
  "pin.set": "Set a staff PIN",
  "pin.reset": "Reset a staff PIN",
  "pin.switch": "Signed in on a till with a PIN",
  "pin.locked": "A staff PIN was locked after wrong tries",
  "device.register": "Registered a till",
  "device.revoke": "Removed a till",
};
const TARGET_KIND: Record<string, string> = { application: "Application", user: "Account", support: "Support session", platform_user: "Team member", settings: "Settings", device: "Till", member: "Staff member", ticket: "Support ticket", flag: "Feature flag", announcement: "Announcement" };

/** "order.gateway_connect" → "Order: gateway connect", for shop actions without a sentence of their own */
const plain = (key: string) => { const s = key.replace(".", ": ").replace(/[._]/g, " "); return s[0].toUpperCase() + s.slice(1); };

/** Lines of the server's log as the screens show them: readable text, the group, and names instead of ids. */
export function readAudit(list: AuditView[], d: Pick<MockDb, "tenants" | "plans" | "addons">): AuditEntry[] {
  const names = new Map<string, string>([
    ...d.tenants.map(t => [`tenant:${t.id}`, t.name] as [string, string]),
    ...d.plans.map(p => [`plan:${p.id}`, p.nameEn] as [string, string]),
    ...d.addons.map(a => [`addon:${a.id}`, a.nameEn] as [string, string]),
  ]);
  return list.map(a => {
    const details = (a.details ?? {}) as { summary?: string; reason?: string };
    const target = a.target ?? "", kind = TARGET_KIND[target.split(":")[0]];
    return {
      id: a.id,
      at: a.at,
      actor: a.actor,
      actorKind: a.actorKind === "system" || a.actorKind === "support" || a.actorKind === "platform" ? a.actorKind : "member",
      category: auditGroup(a.action, !!a.tenantId) as AuditCategory,
      action: details.summary ?? (ACTION_TEXT[a.action] && say(ACTION_TEXT[a.action])) ?? plain(a.action),
      tenantId: a.tenantId,
      target: names.get(target) ?? a.about ?? (a.tenantId && kind ? names.get(`tenant:${a.tenantId}`) : undefined) ?? kind ?? target.replace(/^feature:/, "").replace(/^([a-z_]+):[0-9a-f-]{36}$/, (_, k: string) => plain(k)),
      after: a.details,
      reason: details.reason,
    };
  });
}

function toDb(s: PlatformState): MockDb {
  const plans: Plan[] = s.catalog.plans.map(p => ({ id: p.id, slug: p.slug, nameEn: p.nameEn, nameBn: p.nameBn, visibility: p.visibility, sort: p.sort, badge: p.badge ?? undefined, archivedAt: p.archivedAt }));
  const planVersions: PlanVersion[] = s.catalog.versions.map(v => ({ ...v, note: undefined, features: v.features as FeatureKey[], limits: v.limits as PlanVersion["limits"] }));
  const addons: Addon[] = s.catalog.addons.map(a => ({
    ...a, description: a.description ?? undefined, grantsFeatures: a.grantsFeatures as FeatureKey[], limitIncrements: a.limitIncrements as Addon["limitIncrements"],
  }));
  const tenants: Tenant[] = s.tenants.map(t => ({
    id: t.id,
    slug: t.slug,
    name: t.nameEn,
    nameBn: t.nameBn ?? "",
    logo: t.logo,
    favicon: t.favicon,
    vertical: businessOf(t.vertical).key,
    status: t.status as LifecycleStatus,
    planVersionId: t.planVersionId ?? "",
    pendingPlanVersionId: t.pendingPlanVersionId,
    addons: t.addons.map(a => ({ addonId: a.addonId, qty: a.qty, startsAt: a.startsAt, endsAt: a.endsAt })),
    overrides: t.overrides.map((o): TenantOverride => ({ ...o, key: o.key as FeatureKey | LimitKey })),
    branches: [],
    branchCount: t.branchCount,
    registers: [],
    usage: t.usage as Tenant["usage"],
    ownerName: t.ownerName ?? "",
    ownerPhone: t.ownerPhone ?? "",
    district: t.district ?? "",
    trialEndsAt: t.trialEndsAt,
    currentPeriodEnd: t.currentPeriodEnd,
    createdAt: t.createdAt,
    lastActiveAt: t.lastSeenAt ?? undefined,
    erasedAt: t.erasedAt,
    setup: t.activity?.setup,
    health: t.activity ? { activeDays14: t.activity.activeDays, sales7d: t.activity.sales7, setupDone: SETUP_STEPS.filter(k => t.activity!.setup.includes(k)).length, setupTotal: SETUP_STEPS.length } : undefined,
    billingCycle: t.subscription.cycle,
    nextBillingCycle: t.subscription.nextCycle,
    autoRenew: t.subscription.autoRenew,
    couponCode: t.subscription.couponCode,
    credit: t.subscription.credit,
    cancelAt: t.subscription.cancelledAt ? t.currentPeriodEnd ?? t.trialEndsAt : null,
  }));
  const catalogue: Record<string, CatalogueEdit> = {};
  for (const f of s.catalog.features) {
    const e: CatalogueEdit = {};
    if (f.labelEn !== null) e.labelEn = f.labelEn;
    if (f.labelBn !== null) e.labelBn = f.labelBn;
    if (f.description !== null) e.description = f.description;
    if (f.beta !== null) e.beta = f.beta;
    if (f.showOnPricing !== null) e.showOnPricing = f.showOnPricing;
    e.paused = f.pausedAt ? { reason: f.pausedReason ?? "", at: f.pausedAt, by: f.pausedBy ?? say("DevEngine staff") } : null;
    catalogue[f.key] = e;
  }
  const audit = readAudit(s.audit, { tenants, plans, addons });
  const base = emptyDb();
  return {
    ...base,
    plans,
    planVersions,
    addons,
    tenants,
    platform: {
      ...base.platform,
      audit,
      events: s.events.map(e => ({ id: e.id, tenantId: e.tenantId, from: (e.from ?? e.to) as LifecycleStatus, to: e.to as LifecycleStatus, reason: e.reason, actor: e.actor, at: e.at })),
      catalogue,
      upgradeRules: Object.fromEntries(s.catalog.plans.map(p => [p.id, p.upgradeTo])),
      storeDesigns: s.designs.rules,
      storeUse: s.designs.use,
      trouble: s.trouble,
      waiting: s.waiting,
      couriersOn: s.couriers,
      settings: { ...base.platform.settings, ...s.settings },
      invoices: s.billing.invoices,
      payments: s.billing.payments.map(p => ({ ...p, note: p.note ?? undefined, status: p.amount < 0 ? "refunded" as const : "succeeded" as const })),
      coupons: s.billing.coupons,
      desk: s.billing,
      members: s.team.map(m => ({ ...m })),
      flags: s.flags,
      announcements: s.announcements.map(a => ({ ...a, target: a.target as Announcement["target"], ctaLabel: a.ctaLabel ?? undefined, ctaUrl: a.ctaUrl ?? undefined })),
      tickets: s.tickets,
      cannedReplies: s.settings.support.replies,
      sessions: s.supportSessions.map(x => ({ id: x.id, tenantId: x.tenantId, staffId: x.staffName, reason: x.reason, emergency: x.emergency, status: x.status, requestedAt: x.requestedAt, startsAt: x.startsAt, endsAt: x.endsAt })),
    },
  };
}

let inflight: Promise<void> | null = null;

/** Loads (or reloads) the snapshot. Screens call it after every change. */
export function loadPlatformState(): Promise<void> {
  if (inflight) return inflight;
  status = { ...status, loading: true };
  emit();
  inflight = api<PlatformState>("GET", "/platform/state", undefined, "platform")
    .then(s => {
      db = toDb(s);
      status = { loading: false, error: null, loadedAt: Date.now() };
    })
    .catch((e: unknown) => {
      status = { ...status, loading: false, error: e instanceof ApiError ? e.message : "Couldn't load data from the server." };
    })
    .finally(() => {
      inflight = null;
      emit();
    });
  return inflight;
}

/** Same contract as useMockDb, over the server snapshot. */
export function usePlatformDb<T>(select: (d: MockDb) => T): T {
  const last = useRef<{ v: T } | null>(null);
  const get = () => {
    const v = select(db);
    if (last.current && shallowEqual(last.current.v, v)) return last.current.v;
    last.current = { v };
    return v;
  };
  return useSyncExternalStore(subscribe, get, get);
}

export function usePlatformStatus(): Status {
  return useSyncExternalStore(subscribe, () => status, () => status);
}

/** Loads once when the workspace opens (the counts in the menu and the bell need it on every page). */
export function useLoadPlatformState() {
  useEffect(() => {
    if (!status.loadedAt && !status.loading) void loadPlatformState();
  }, []);
}

/** The newest snapshot, for code outside a component (exports). */
export const platformSnapshot = () => db;
