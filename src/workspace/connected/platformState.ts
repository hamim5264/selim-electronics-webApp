// API mode: Super Admin's plans, add-ons, catalogue, shops and audit come from GET /platform/state.
// The snapshot has the same shape the prototype's screens read (MockDb), so a screen only swaps
// its data source. Nothing here comes from the mock seed: lists the server doesn't serve yet
// (billing, tickets, flags …) are empty, and those sections stay "not connected yet".
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { AuditView, PlatformState } from "@devengine/contracts/platform";
import { ApiError, api } from "../../api/client";
import { shallowEqual } from "../../data/mock/store";
import type {
  Addon, AuditCategory, AuditEntry, CatalogueEdit, LifecycleStatus, MockDb, Plan, PlanVersion, Tenant, TenantOverride, Vertical,
} from "../../data/types";
import type { FeatureKey, LimitKey } from "../../entitlements";

type Status = { loading: boolean; error: string | null; loadedAt: number | null };

const EMPTY_SETTINGS: MockDb["platform"]["settings"] = {
  general: { name: "DevEngine POS", supportWhatsapp: "", supportEmail: "", defaultLang: "en" },
  lifecycle: { graceDays: 7, restrictionDays: 14, retentionDays: 90, trialDays: 14 },
  tax: { vatPct: 5, bin: "", invoicePrefix: "" },
  gateways: [],
  sms: { providers: [], sender: "", resalePrice: 0 },
  couriers: [],
  templates: [],
  security: { require2fa: true, sessionHours: 12, ipAllowlist: "" },
  reservedSlugs: [],
  dunning: { reminderDays: [], retryDays: [], autoCharge: false },
};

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

const VERTICALS: Vertical[] = ["electronics", "fashion", "pharmacy", "grocery", "wholesale", "general"];

const CATEGORY: [string, AuditCategory][] = [
  ["tenant.override", "override"], ["tenant.status", "lifecycle"], ["tenant.addon", "addon"], ["tenant.", "tenant"],
  ["plan.", "plan"], ["addon.", "addon"], ["feature.", "catalogue"], ["application.", "application"], ["auth.", "auth"],
  ["support.", "support"], ["settings.", "settings"], ["team.", "team"], ["platform.", "auth"], ["pin.", "auth"], ["device.", "settings"],
];

/** Readable text for audit lines written before details.summary existed (sign-up, applications). */
const ACTION_TEXT: Record<string, string> = {
  "application.submit": "Submitted a shop application",
  "application.approve": "Approved a shop application",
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
  "platform.totp_enabled": "Turned on 2-step sign-in",
  "pin.set": "Set a staff PIN",
  "pin.reset": "Reset a staff PIN",
  "pin.switch": "Signed in on a till with a PIN",
  "pin.locked": "A staff PIN was locked after wrong tries",
  "device.register": "Registered a till",
  "device.revoke": "Removed a till",
};
const TARGET_KIND: Record<string, string> = { application: "Application", user: "Account", support: "Support session", platform_user: "Team member", settings: "Settings", device: "Till", member: "Staff member" };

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
    vertical: (VERTICALS as string[]).includes(t.vertical) ? (t.vertical as Vertical) : "general",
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
  }));
  const names = new Map<string, string>([
    ...tenants.map(t => [`tenant:${t.id}`, t.name] as [string, string]),
    ...plans.map(p => [`plan:${p.id}`, p.nameEn] as [string, string]),
    ...addons.map(a => [`addon:${a.id}`, a.nameEn] as [string, string]),
  ]);
  const catalogue: Record<string, CatalogueEdit> = {};
  for (const f of s.catalog.features) {
    const e: CatalogueEdit = {};
    if (f.labelEn !== null) e.labelEn = f.labelEn;
    if (f.labelBn !== null) e.labelBn = f.labelBn;
    if (f.description !== null) e.description = f.description;
    if (f.beta !== null) e.beta = f.beta;
    if (f.showOnPricing !== null) e.showOnPricing = f.showOnPricing;
    e.paused = f.pausedAt ? { reason: f.pausedReason ?? "", at: f.pausedAt, by: f.pausedBy ?? "DevEngine staff" } : null;
    catalogue[f.key] = e;
  }
  const audit: AuditEntry[] = s.audit.map((a: AuditView) => {
    const d = (a.details ?? {}) as { summary?: string; reason?: string };
    const target = a.target ?? "";
    return {
      id: a.id,
      at: a.at,
      actor: a.actor,
      actorKind: a.actorKind === "system" ? "system" : a.actorKind === "support" ? "support" : a.actorKind === "platform" ? "platform" : "member",
      category: CATEGORY.find(([p]) => a.action.startsWith(p))?.[1] ?? "settings",
      action: d.summary ?? ACTION_TEXT[a.action] ?? a.action,
      tenantId: a.tenantId,
      target: names.get(target) ?? (a.tenantId && TARGET_KIND[target.split(":")[0]] ? names.get(`tenant:${a.tenantId}`) : undefined) ?? TARGET_KIND[target.split(":")[0]] ?? target.replace(/^feature:/, ""),
      after: a.details,
      reason: d.reason,
    };
  });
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
      // gateways, SMS, couriers, templates and dunning aren't on the server yet (H5/H8)
      settings: { ...base.platform.settings, ...s.settings },
      members: s.team.map(m => ({ ...m })),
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

/** Loads once when the workspace opens. */
export function useLoadPlatformState() {
  useEffect(() => {
    if (!status.loadedAt && !status.loading) void loadPlatformState();
  }, []);
}
