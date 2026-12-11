// Turns API responses into the prototype's types, so existing screens render real data unchanged.
import type { ContextResponse } from "@devengine/contracts/context";
import type { FeatureKey, LimitKey } from "../entitlements/catalogue";
import type { Addon, CatalogueEdit, Plan, PlanVersion, Tenant, Vertical } from "../data/types";

const VERTICALS: Vertical[] = ["electronics", "fashion", "pharmacy", "grocery", "wholesale", "general"];

export function tenantFromContext(ctx: ContextResponse): Tenant {
  const t = ctx.tenant;
  return {
    id: t.id,
    slug: t.slug,
    name: t.nameEn,
    nameBn: t.nameBn ?? t.nameEn,
    vertical: (VERTICALS as string[]).includes(t.vertical) ? (t.vertical as Vertical) : "general",
    status: t.status as Tenant["status"],
    planVersionId: t.planVersionId ?? "",
    addons: ctx.addons.map(a => ({ addonId: a.addonId, qty: a.qty, startsAt: a.startsAt, endsAt: a.endsAt })),
    overrides: ctx.overrides.map(o => ({ ...o, key: o.key as FeatureKey | LimitKey })),
    branches: ctx.branches.map((b, i) => ({ id: b.id, nameEn: b.nameEn, nameBn: b.nameBn ?? b.nameEn, kind: "store" as const, district: t.district ?? "", isDefault: i === 0 })),
    registers: [],
    usage: ctx.usage as Partial<Record<LimitKey, number>>,
    ownerName: t.ownerName ?? "",
    ownerPhone: t.ownerPhone ?? "",
    district: t.district ?? "",
    trialEndsAt: t.trialEndsAt,
    currentPeriodEnd: t.currentPeriodEnd,
    createdAt: t.createdAt,
  };
}

export function catalogFromContext(ctx: ContextResponse): { plans: Plan[]; versions: PlanVersion[]; addons: Addon[]; catalogue: Record<string, CatalogueEdit> } {
  const c = ctx.catalog;
  return {
    plans: c.plans.map(p => ({ ...p, badge: p.badge ?? undefined })),
    versions: c.versions.map(v => ({ ...v, features: v.features as FeatureKey[], limits: v.limits as Partial<Record<LimitKey, number>> })),
    addons: c.addons.map(a => ({
      ...a,
      description: a.description ?? undefined,
      grantsFeatures: a.grantsFeatures as FeatureKey[],
      limitIncrements: a.limitIncrements as Partial<Record<LimitKey, number>>,
    })),
    catalogue: Object.fromEntries(
      c.features.map(f => [
        f.key,
        {
          labelEn: f.labelEn ?? undefined,
          labelBn: f.labelBn ?? undefined,
          description: f.description ?? undefined,
          beta: f.beta ?? undefined,
          showOnPricing: f.showOnPricing ?? undefined,
          paused: f.pausedAt ? { reason: f.pausedReason ?? "", at: f.pausedAt, by: "DevEngine" } : null,
        },
      ]),
    ),
  };
}
