// Pure entitlement resolver. NO React imports here: phase H copies this file
// into the Cloudflare Worker so the UI and the API always agree.
// Algorithm: docs/00-architecture.md §7.2

import { FEATURE_KEYS, LIMIT_KEYS, UNLIMITED, type FeatureKey, type LimitKey } from "./catalogue.ts";

export type LifecycleStatus =
  | "pending_review"
  | "trialing"
  | "active"
  | "past_due"
  | "restricted"
  | "suspended"
  | "closed"
  | "rejected";

export type AccessMode = "full" | "read_only" | "locked";

export type PlanVersionInput = {
  features: readonly FeatureKey[];
  limits: Partial<Record<LimitKey, number>>;
};

export type AddonInput = {
  grantsFeatures: readonly FeatureKey[];
  limitIncrements: Partial<Record<LimitKey, number>>;
  qty: number;
  /** ISO date; the add-on is ignored after this moment */
  endsAt?: string | null;
};

export type OverrideInput =
  | { kind: "feature"; key: FeatureKey; value: boolean; expiresAt?: string | null; revokedAt?: string | null }
  | { kind: "limit"; key: LimitKey; value: number; expiresAt?: string | null; revokedAt?: string | null };

export type Effective = {
  features: Set<FeatureKey>;
  /** features Super Admin paused for every shop; already removed from `features` */
  paused: Set<FeatureKey>;
  limits: Record<LimitKey, number>;
  mode: AccessMode;
  status: LifecycleStatus;
};

export type UsageState = "ok" | "warn" | "full";

const isLive = (expiresAt: string | null | undefined, now: Date) => !expiresAt || new Date(expiresAt).getTime() > now.getTime();

export function modeFor(status: LifecycleStatus): AccessMode {
  if (status === "restricted") return "read_only";
  if (status === "suspended" || status === "closed" || status === "rejected") return "locked";
  return "full"; // pending_review, trialing, active, past_due (grace period)
}

export function resolveEntitlements(input: {
  planVersion: PlanVersionInput;
  addons?: readonly AddonInput[];
  overrides?: readonly OverrideInput[];
  /** globally paused features: win over plan, add-ons and overrides */
  paused?: readonly FeatureKey[];
  status: LifecycleStatus;
  now?: Date;
}): Effective {
  const now = input.now ?? new Date();
  const features = new Set<FeatureKey>(input.planVersion.features.filter(k => FEATURE_KEYS.includes(k)));
  const limits = {} as Record<LimitKey, number>;
  for (const key of LIMIT_KEYS) limits[key] = input.planVersion.limits[key] ?? 0;

  for (const addon of input.addons ?? []) {
    if (!isLive(addon.endsAt, now) || addon.qty <= 0) continue;
    addon.grantsFeatures.forEach(f => features.add(f));
    for (const [k, inc] of Object.entries(addon.limitIncrements) as [LimitKey, number][]) {
      if (limits[k] === UNLIMITED) continue;
      limits[k] += inc * addon.qty;
    }
  }

  for (const ov of input.overrides ?? []) {
    if (ov.revokedAt || !isLive(ov.expiresAt, now)) continue;
    if (ov.kind === "feature") {
      if (ov.value) features.add(ov.key);
      else features.delete(ov.key);
    } else {
      limits[ov.key] = ov.value; // absolute value
    }
  }

  const paused = new Set<FeatureKey>((input.paused ?? []).filter(k => features.has(k)));
  paused.forEach(k => features.delete(k));
  return { features, paused, limits, mode: modeFor(input.status), status: input.status };
}

export function can(eff: Effective, feature: FeatureKey, opts: { write?: boolean } = {}): boolean {
  if (eff.mode === "locked") return false;
  if (!eff.features.has(feature)) return false;
  if (opts.write && eff.mode !== "full") return false;
  return true;
}

export function within(eff: Effective, key: LimitKey, usage: number, adding = 1): boolean {
  const max = eff.limits[key];
  return max === UNLIMITED || usage + adding <= max;
}

export function usageState(used: number, max: number): UsageState {
  if (max === UNLIMITED) return "ok";
  if (max <= 0) return used > 0 ? "full" : "ok";
  const ratio = used / max;
  if (ratio >= 1) return "full";
  if (ratio >= 0.8) return "warn";
  return "ok";
}
