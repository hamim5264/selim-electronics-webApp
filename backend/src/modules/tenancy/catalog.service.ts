import { Inject, Injectable } from "@nestjs/common";
import type { AddonView, CatalogResponse, FeatureSettingView, PlanVersionView, PlanView } from "@devengine/contracts/context";
import { AuthDb } from "../../db/auth-db.js";
import type { Tx } from "../../db/tenant-db.js";

const num = (v: bigint) => Number(v);
const numRecord = (v: unknown): Record<string, number> =>
  Object.fromEntries(Object.entries(v && typeof v === "object" ? (v as Record<string, unknown>) : {}).filter(([, x]) => typeof x === "number")) as Record<string, number>;

/**
 * The plan catalogue (plans, versions, add-ons, Super Admin's feature edits and pauses).
 * Readable by everyone (public_read policies), so the pricing page and every shop share it.
 */
@Injectable()
export class CatalogService {
  constructor(@Inject(AuthDb) private readonly db: AuthDb) {}

  load(): Promise<CatalogResponse> {
    return this.db.run((tx) => loadCatalog(tx));
  }
}

export async function loadCatalog(tx: Tx): Promise<CatalogResponse> {
  const [plans, versions, addons, features] = await Promise.all([
    tx.plan.findMany({ orderBy: { sort: "asc" } }),
    tx.planVersion.findMany({ orderBy: [{ planId: "asc" }, { version: "asc" }] }),
    tx.addon.findMany({ orderBy: { id: "asc" } }),
    tx.featureSetting.findMany({ orderBy: { key: "asc" } }),
  ]);
  return {
    plans: plans.map(
      (p): PlanView => ({
        id: p.id,
        slug: p.slug,
        nameEn: p.nameEn,
        nameBn: p.nameBn,
        visibility: p.visibility as PlanView["visibility"],
        sort: p.sort,
        badge: p.badge,
        archivedAt: p.archivedAt?.toISOString() ?? null,
        upgradeTo: p.upgradeTo,
      }),
    ),
    versions: versions.map(
      (v): PlanVersionView => ({
        id: v.id,
        planId: v.planId,
        version: v.version,
        priceMonth: num(v.priceMonth),
        priceYear: num(v.priceYear),
        setupFee: num(v.setupFee),
        trialDays: v.trialDays,
        overageAllowed: v.overageAllowed,
        features: v.features,
        limits: numRecord(v.limits),
        createdAt: v.createdAt.toISOString(),
      }),
    ),
    addons: addons.map(
      (a): AddonView => ({
        id: a.id,
        key: a.key,
        nameEn: a.nameEn,
        nameBn: a.nameBn,
        description: a.description,
        billing: a.billing as AddonView["billing"],
        price: num(a.price),
        grantsFeatures: a.grantsFeatures,
        limitIncrements: numRecord(a.limitIncrements),
        maxQty: a.maxQty,
        allowedPlanIds: a.allowedPlanIds,
        archived: a.archived,
      }),
    ),
    features: features.map(
      (f): FeatureSettingView => ({
        key: f.key,
        labelEn: f.labelEn,
        labelBn: f.labelBn,
        description: f.description,
        beta: f.beta,
        showOnPricing: f.showOnPricing,
        pausedAt: f.pausedAt?.toISOString() ?? null,
        pausedReason: f.pausedReason,
        pausedBy: f.pausedBy,
      }),
    ),
  };
}
