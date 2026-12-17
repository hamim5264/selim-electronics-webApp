// Turns API responses into the prototype's types, so existing screens render real data unchanged.
import { businessOf } from "@devengine/core/business";
import type { ContextResponse } from "@devengine/contracts/context";
import type { FeatureKey, LimitKey } from "../entitlements/catalogue";
import type { Addon, CatalogueEdit, Plan, PlanVersion, Tenant, Vertical } from "../data/types";
import { say } from "../brand";


export function tenantFromContext(ctx: ContextResponse): Tenant {
  const t = ctx.tenant;
  return {
    id: t.id,
    slug: t.slug,
    name: t.nameEn,
    nameBn: t.nameBn ?? t.nameEn,
    logo: t.logo,
    favicon: t.favicon,
    vertical: businessOf(t.vertical).key,
    status: t.status as Tenant["status"],
    planVersionId: t.planVersionId ?? "",
    pendingPlanVersionId: t.pendingPlanVersionId,
    addons: ctx.addons.map(a => ({ addonId: a.addonId, qty: a.qty, startsAt: a.startsAt, endsAt: a.endsAt })),
    overrides: ctx.overrides.map(o => ({ ...o, key: o.key as FeatureKey | LimitKey })),
    branches: ctx.branches.map((b, i) => ({ id: b.id, nameEn: b.nameEn, nameBn: b.nameBn ?? b.nameEn, kind: b.kind, district: b.district || (t.district ?? ""), isDefault: i === 0 })),
    closedBranches: (ctx.closedBranches ?? []).map(b => ({ id: b.id, nameEn: b.nameEn, nameBn: b.nameBn ?? b.nameEn, kind: "store" as const, district: "", isDefault: false })),
    registers: ctx.registers.map(r => ({ id: r.id, name: r.name, branchId: r.branchId, no: r.no })),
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
          paused: f.pausedAt ? { reason: f.pausedReason ?? "", at: f.pausedAt, by: say("DevEngine") } : null,
        },
      ]),
    ),
  };
}
