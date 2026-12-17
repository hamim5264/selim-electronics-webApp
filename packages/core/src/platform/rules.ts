// Super Admin rules shared by the web app and the backend (docs/phase-B-super-admin.md §5):
// staff roles and what they may do, the shop lifecycle state machine, and downgrade checks.
import { LIMIT_KEYS, UNLIMITED, type LimitKey } from "../entitlements/catalogue.ts";
import type { LifecycleStatus } from "../entitlements/resolver.ts";

export type PlatformRole = "owner" | "finance" | "support" | "reviewer" | "viewer";
export type PlatformPermission =
  | "catalogue.edit" | "applications.decide" | "billing.manage" | "tenants.control" | "support.access"
  | "support.emergency" | "team.manage" | "settings.edit" | "content.edit" | "database.manage";

const ROLE_PERMS: Record<PlatformRole, PlatformPermission[]> = {
  owner: ["catalogue.edit", "applications.decide", "billing.manage", "tenants.control", "support.access", "support.emergency", "team.manage", "settings.edit", "content.edit", "database.manage"],
  finance: ["billing.manage"],
  support: ["support.access"],
  reviewer: ["applications.decide"],
  viewer: [],
};

export function platformRoleCan(role: string, perm: PlatformPermission): boolean {
  return (ROLE_PERMS[role as PlatformRole] ?? []).includes(perm);
}

// ── lifecycle state machine (architecture §7.3) + manual moves ──────────────────
const MACHINE: Record<LifecycleStatus, LifecycleStatus[]> = {
  pending_review: ["trialing", "rejected"],
  trialing: ["active", "restricted"],
  active: ["past_due"],
  past_due: ["active", "restricted"],
  restricted: ["active", "suspended"],
  suspended: ["closed"],
  closed: [],
  rejected: [],
};

/** Allowed targets: the state machine, plus `any → suspended` and `suspended → active`. */
export function allowedTransitions(from: LifecycleStatus): LifecycleStatus[] {
  const set = new Set(MACHINE[from] ?? []);
  if (from !== "suspended" && from !== "closed" && from !== "rejected") set.add("suspended");
  if (from === "suspended") set.add("active");
  set.delete(from);
  return [...set];
}

// ── downgrades ──────────────────────────────────────────────────────────────────
export type Blocker = { key: LimitKey; used: number; limit: number };

/** Limits the shop's current usage is above, for a target plan's limits. */
export function downgradeBlockers(usage: Partial<Record<LimitKey, number>>, target: Partial<Record<LimitKey, number>>): Blocker[] {
  const out: Blocker[] = [];
  for (const key of LIMIT_KEYS) {
    const limit = target[key] ?? 0;
    const used = usage[key] ?? 0;
    if (limit !== UNLIMITED && used > limit) out.push({ key, used, limit });
  }
  return out;
}

// ── audiences: who an announcement or a feature flag reaches ────────────────────
export type AudienceTarget = { plans: string[]; verticals: string[]; statuses: string[]; districts: string[]; tenantIds: string[] };
export type AudienceShop = { id: string; planId: string; vertical: string; status: string; district: string };

/** Specific shops win over the filters; an empty filter matches everyone. */
export function audienceMatches(g: AudienceTarget, t: AudienceShop): boolean {
  if (g.tenantIds.length) return g.tenantIds.includes(t.id);
  return (!g.plans.length || g.plans.includes(t.planId)) && (!g.verticals.length || g.verticals.includes(t.vertical)) &&
    (!g.statuses.length || g.statuses.includes(t.status)) && (!g.districts.length || g.districts.includes(t.district));
}

export type FlagRule = { key: string; mode: string; percent: number; tenantIds: string[] };
/** A shop's fixed place (0–99) in a flag's rollout: the same shops stay in as the percentage grows. */
export function rolloutBucket(flagKey: string, tenantId: string): number {
  let h = 0x811c9dc5; // FNV-1a, 32 bit
  for (const c of `${flagKey}:${tenantId}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h % 100;
}
export function flagIsOn(f: FlagRule, tenantId: string): boolean {
  if (f.mode === "all") return true;
  if (f.mode === "tenants") return f.tenantIds.includes(tenantId);
  if (f.mode === "percent") return rolloutBucket(f.key, tenantId) < f.percent;
  return false;
}

// ── support desk ────────────────────────────────────────────────────────────────
export type TicketPriority = "low" | "normal" | "high" | "urgent";
const SLA_HOURS: Record<TicketPriority, number> = { urgent: 2, high: 8, normal: 24, low: 48 };
/** Hours until a reply is due; the "priority support" feature halves them. */
export const slaHours = (p: TicketPriority, prioritySupport: boolean): number => SLA_HOURS[p] / (prioritySupport ? 2 : 1);
