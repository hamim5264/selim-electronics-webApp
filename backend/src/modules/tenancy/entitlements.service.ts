import { Inject, Injectable } from "@nestjs/common";
import type { CatalogResponse, ContextResponse } from "@devengine/contracts/context";
import type { RoleView } from "@devengine/contracts/staff";
import type { FeatureKey, LimitKey } from "@devengine/core/entitlements/catalogue";
import { type Effective, type LifecycleStatus, type OverrideInput, resolveEntitlements } from "@devengine/core/entitlements/resolver";
import { AppError } from "../../common/errors/app-error.js";
import { TenantDb } from "../../db/tenant-db.js";
import { loadCatalog } from "./catalog.service.js";
import { customRoles } from "./roles.js";
import { branchView, tenantView } from "./tenant-view.js";

/** Everything about one shop's plan, loaded in the shop's own scope (RLS: its rows only). */
export type TenantState = Omit<ContextResponse, "member" | "role" | "permissions" | "effective" | "support" | "viaSupport" | "flags" | "announcements" | "store"> & { effective: Effective; /** roles the shop made itself */ roles: RoleView[] };

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

/**
 * Computes a shop's effective entitlements with the same pure resolver the web app uses
 * (@devengine/core), so the server and the screen never disagree (design §7.3).
 */
@Injectable()
export class EntitlementsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  load(tenantId: string, now = new Date()): Promise<TenantState> {
    return this.db.runAs(tenantId, async (tx) => {
      const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
      if (!tenant) throw new AppError("not_found", "Shop not found.");
      const [catalog, branches, registers, addons, overrides, usage, roles] = await Promise.all([
        loadCatalog(tx),
        tx.branch.findMany({ orderBy: { createdAt: "asc" } }),
        tx.register.findMany({ where: { archivedAt: null }, orderBy: { no: "asc" } }),
        tx.tenantAddon.findMany({ orderBy: { createdAt: "asc" } }),
        tx.tenantOverride.findMany({ orderBy: { createdAt: "asc" } }),
        tx.tenantUsage.findMany(),
        customRoles(tx),
      ]);
      const overrideViews = overrides.map((o) => ({
        id: o.id,
        kind: o.kind as "feature" | "limit",
        key: o.key,
        value: o.value as boolean | number,
        reason: o.reason,
        expiresAt: iso(o.expiresAt),
        revokedAt: iso(o.revokedAt),
        createdBy: o.createdBy,
        createdAt: o.createdAt.toISOString(),
      }));
      const addonViews = addons.map((a) => ({ id: a.id, addonId: a.addonId, qty: a.qty, startsAt: a.startsAt.toISOString(), endsAt: iso(a.endsAt) }));
      return {
        tenant: tenantView(tenant),
        branches: branches.filter((b) => !b.archivedAt).map(branchView).map(({ archivedAt: _, ...b }) => b),
        closedBranches: branches.filter((b) => b.archivedAt).map((b) => ({ id: b.id, nameEn: b.nameEn, nameBn: b.nameBn })),
        registers: registers.map((r) => ({ id: r.id, no: r.no, name: r.name, branchId: r.branchId, archivedAt: null })),
        addons: addonViews,
        overrides: overrideViews,
        usage: Object.fromEntries(usage.map((u) => [u.key, Number(u.used)])),
        catalog,
        roles,
        effective: resolve(catalog, tenant.planVersionId, tenant.status as LifecycleStatus, addonViews, overrideViews, now),
      };
    });
  }
}

export function resolve(
  catalog: CatalogResponse,
  planVersionId: string | null,
  status: LifecycleStatus,
  addons: { addonId: string; qty: number; endsAt: string | null }[],
  overrides: ContextResponse["overrides"],
  now = new Date(),
): Effective {
  const version = catalog.versions.find((v) => v.id === planVersionId);
  const byId = new Map(catalog.addons.map((a) => [a.id, a]));
  return resolveEntitlements({
    planVersion: { features: (version?.features ?? []) as FeatureKey[], limits: (version?.limits ?? {}) as Partial<Record<LimitKey, number>> },
    addons: addons.flatMap((a) => {
      const def = byId.get(a.addonId);
      return def
        ? [{ grantsFeatures: def.grantsFeatures as FeatureKey[], limitIncrements: def.limitIncrements as Partial<Record<LimitKey, number>>, qty: a.qty, endsAt: a.endsAt }]
        : [];
    }),
    overrides: overrides.map((o) => ({ kind: o.kind, key: o.key, value: o.value, expiresAt: o.expiresAt, revokedAt: o.revokedAt }) as OverrideInput),
    paused: catalog.features.filter((f) => f.pausedAt).map((f) => f.key as FeatureKey),
    status,
    now,
  });
}

export const effectiveView = (e: Effective): ContextResponse["effective"] => ({
  features: [...e.features].sort(),
  paused: [...e.paused].sort(),
  limits: e.limits,
  mode: e.mode,
  status: e.status,
});
