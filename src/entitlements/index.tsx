// React layer over the pure resolver: <EntitlementProvider>, useEntitlement(), gates and banners.
// The server is the authority (phase H); this only decides what to show.

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { FEATURES, LIMITS, UNLIMITED, type FeatureKey, type LimitKey } from "./catalogue";
import { can as canFn, resolveEntitlements, usageState, within, type Effective, type UsageState } from "./resolver";
import { mockNow, useMockDb } from "../data/mock/store";
import { fallbackTenant } from "../data/mock/seed";
import type { Addon, CatalogueEdit, FeaturePause, Plan, PlanVersion, Tenant } from "../data/types";
import type { ContextResponse } from "@devengine/contracts/context";
import { catalogFromContext, tenantFromContext } from "../api/adapters";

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
  /** plans (public, by sort) that include a feature: for "Included in …" hints */
  plansWith: (f: FeatureKey) => Plan[];
  /** the cheapest plan on sale that has a feature, in one language; a bigger plan when none names it */
  planName: (f: FeatureKey, bn: boolean) => string;
  /** every plan anybody can buy, by sort */
  publicPlans: Plan[];
  /** everything on sale, with the version each plan has now: what the billing page in API mode lists */
  plans: Plan[];
  versions: PlanVersion[];
  addons: Addon[];
  /** add-ons that grant a feature */
  addonsWith: (f: FeatureKey) => Addon[];
  trialDaysLeft: number | null;
  /** set when Super Admin paused this feature for every shop */
  pausedInfo: (f: FeatureKey) => FeaturePause | null;
};

const Ctx = createContext<EntitlementCtx | null>(null);

/**
 * `remote` (API mode): the shop's /t/:slug/context from the server. Then the tenant, plans,
 * add-ons and pauses all come from it, never from the prototype's mock store.
 */
export function EntitlementProvider({ tenantSlug, remote, children }: { tenantSlug: string; remote?: ContextResponse; children: React.ReactNode }) {
  const mockTenantRow = useMockDb(db => db.tenants.find(t => t.slug === tenantSlug));
  const mockPlans = useMockDb(db => db.plans);
  const mockVersions = useMockDb(db => db.planVersions);
  const mockAddons = useMockDb(db => db.addons);
  const clock = useMockDb(db => db.settings.clockOffsetDays);
  const mockCatalogue = useMockDb(db => db.platform.catalogue) as Record<string, CatalogueEdit>;
  const remoteData = useMemo(() => (remote ? { tenant: tenantFromContext(remote), ...catalogFromContext(remote) } : null), [remote]);
  const tenantRow = remoteData ? remoteData.tenant : mockTenantRow;
  const plans = remoteData?.plans ?? mockPlans;
  const versions = remoteData?.versions ?? mockVersions;
  const addons = remoteData?.addons ?? mockAddons;
  const catalogue = remoteData?.catalogue ?? mockCatalogue;
  // Re-resolve every 15 s so overrides and add-ons expire without a reload (acceptance §8).
  const [tick, setTick] = useState(0);
  useEffect(() => { const id = setInterval(() => setTick(x => x + 1), 15000); return () => clearInterval(id); }, []);

  const value = useMemo<EntitlementCtx>(() => {
    const tenant = tenantRow ?? fallbackTenant(tenantSlug);
    const now = remoteData ? new Date() : mockNow();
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
    const plansWith = (f: FeatureKey) => plans.filter(p => p.visibility === "public" && !p.archivedAt && latest(p.id)?.features.includes(f)).sort((a, b) => a.sort - b.sort);
    return {
      tenant,
      plan,
      planVersion,
      effective,
      can: (f, opts) => canFn(effective, f, opts),
      limit,
      canAdd: (k, n = 1) => effective.mode === "full" && within(effective, k, tenant.usage[k] ?? 0, n),
      plansWith,
      planName: (f, bn) => { const p = plansWith(f)[0]; return p ? (bn ? p.nameBn : p.nameEn) : bn ? "বড়" : "bigger"; },
      publicPlans: plans.filter(p => p.visibility === "public").sort((a, b) => a.sort - b.sort),
      plans,
      versions,
      addons,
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
