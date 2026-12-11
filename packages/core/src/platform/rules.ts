// Super Admin rules shared by the web app and the backend (docs/phase-B-super-admin.md §5):
// staff roles and what they may do, the shop lifecycle state machine, and downgrade checks.
import { LIMIT_KEYS, UNLIMITED, type LimitKey } from "../entitlements/catalogue.ts";
import type { LifecycleStatus } from "../entitlements/resolver.ts";

export type PlatformRole = "owner" | "finance" | "support" | "reviewer" | "viewer";
export type PlatformPermission =
  | "catalogue.edit" | "applications.decide" | "billing.manage" | "tenants.control" | "support.access"
  | "support.emergency" | "team.manage" | "settings.edit" | "content.edit";

const ROLE_PERMS: Record<PlatformRole, PlatformPermission[]> = {
  owner: ["catalogue.edit", "applications.decide", "billing.manage", "tenants.control", "support.access", "support.emergency", "team.manage", "settings.edit", "content.edit"],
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
