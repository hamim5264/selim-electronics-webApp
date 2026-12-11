// React layer over the pure resolver: <EntitlementProvider>, useEntitlement(), gates and banners.
// The server is the authority (phase H); this only decides what to show.

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { FEATURES, LIMITS, UNLIMITED, type FeatureKey, type LimitKey } from "./catalogue";
import { can as canFn, resolveEntitlements, usageState, within, type Effective, type UsageState } from "./resolver";
import { mockNow, useMockDb } from "../data/mock/store";
import { fallbackTenant } from "../data/mock/seed";
import type { Addon, CatalogueEdit, FeaturePause, Plan, PlanVersion, Tenant } from "../data/types";

export * from "./catalogue";
export * from "./resolver";

type LimitInfo = { used: number; max: number; state: UsageState; unlimited: boolean };

export type EntitlementCtx = {
  tenant: Tenant;
  plan: Plan | undefined;
  planVersion: PlanVersion | undefined;
  effective: Effective;
  can: (f: FeatureKey, opts?: { write?: boolean }) => boolean;
  limit: (k: LimitKey) => LimitInfo;
  canAdd: (k: LimitKey, n?: number) => boolean;
  /** plans (public, by sort) that include a feature: for "Included in Growth" hints */
  plansWith: (f: FeatureKey) => Plan[];
  /** add-ons that grant a feature */
  addonsWith: (f: FeatureKey) => Addon[];
  trialDaysLeft: number | null;
  /** set when Super Admin paused this feature for every shop */
  pausedInfo: (f: FeatureKey) => FeaturePause | null;
};

const Ctx = createContext<EntitlementCtx | null>(null);

export function EntitlementProvider({ tenantSlug, children }: { tenantSlug: string; children: React.ReactNode }) {
  const tenantRow = useMockDb(db => db.tenants.find(t => t.slug === tenantSlug));
  const plans = useMockDb(db => db.plans);
  const versions = useMockDb(db => db.planVersions);
  const addons = useMockDb(db => db.addons);
  const clock = useMockDb(db => db.settings.clockOffsetDays);
  const catalogue = useMockDb(db => db.platform.catalogue) as Record<string, CatalogueEdit>;
  // Re-resolve every 15 s so overrides and add-ons expire without a reload (acceptance §8).
  const [tick, setTick] = useState(0);
  useEffect(() => { const id = setInterval(() => setTick(x => x + 1), 15000); return () => clearInterval(id); }, []);

  const value = useMemo<EntitlementCtx>(() => {
    const tenant = tenantRow ?? fallbackTenant(tenantSlug);
    const now = mockNow();
    const planVersion = versions.find(v => v.id === tenant.planVersionId);
    const plan = plans.find(p => p.id === planVersion?.planId);
    const effective = resolveEntitlements({
      planVersion: planVersion ?? { features: [], limits: {} },
      addons: tenant.addons.map(a => {
        const def = addons.find(d => d.id === a.addonId);
        return { grantsFeatures: def?.grantsFeatures ?? [], limitIncrements: def?.limitIncrements ?? {}, qty: a.qty, endsAt: a.endsAt };
      }),
      overrides: tenant.overrides.map(o =>
        o.kind === "feature"
          ? { kind: "feature" as const, key: o.key as FeatureKey, value: Boolean(o.value), expiresAt: o.expiresAt, revokedAt: o.revokedAt }
          : { kind: "limit" as const, key: o.key as LimitKey, value: Number(o.value), expiresAt: o.expiresAt, revokedAt: o.revokedAt },
      ),
      paused: Object.keys(catalogue).filter(k => catalogue[k]?.paused) as FeatureKey[],
      status: tenant.status,
      now,
    });
    const limit = (k: LimitKey): LimitInfo => {
      const used = tenant.usage[k] ?? 0;
      const max = effective.limits[k];
      return { used, max, state: usageState(used, max), unlimited: max === UNLIMITED };
    };
    const latest = (planId: string) => versions.filter(v => v.planId === planId).sort((a, b) => b.version - a.version)[0];
    return {
      tenant,
      plan,
      planVersion,
      effective,
      can: (f, opts) => canFn(effective, f, opts),
      limit,
      canAdd: (k, n = 1) => effective.mode === "full" && within(effective, k, tenant.usage[k] ?? 0, n),
      plansWith: f => plans.filter(p => p.visibility === "public" && latest(p.id)?.features.includes(f)).sort((a, b) => a.sort - b.sort),
      addonsWith: f => addons.filter(a => a.grantsFeatures.includes(f)),
      pausedInfo: f => catalogue[f]?.paused ?? null,
      trialDaysLeft:
        tenant.status === "trialing" && tenant.trialEndsAt
          ? Math.max(0, Math.ceil((new Date(tenant.trialEndsAt).getTime() - now.getTime()) / 86400000))
          : null,
    };
    // clock is a dependency so changing the demo clock re-evaluates expiries
  }, [tenantRow, tenantSlug, plans, versions, addons, catalogue, clock, tick]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useEntitlement(): EntitlementCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useEntitlement must be used inside <EntitlementProvider>");
  return ctx;
}

export function featureMeta(f: FeatureKey) {
  return FEATURES[f];
}
export function limitMeta(k: LimitKey) {
  return LIMITS[k];
}
