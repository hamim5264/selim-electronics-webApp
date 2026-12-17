import { DEFAULT_ADDONS, DEFAULT_PLANS, DEFAULT_PLAN_VERSIONS } from "@devengine/core/entitlements/plans";
import { BUILTIN_COURIERS } from "@devengine/core/couriers/builtin";
import type pg from "pg";

/**
 * The product's plans, plan versions and add-ons (@devengine/core/entitlements/plans), and the couriers it comes with.
 * Real configuration, not demo data: every database gets it, production included.
 * Inserts only what is missing, so Super Admin's later edits are never overwritten.
 * Runs as the schema owner inside one transaction with app.platform = 'on' (RLS is forced
 * even for the owner).
 */
export async function seedPlatformDefaults(client: pg.Client): Promise<{ plans: number; versions: number; addons: number; couriers: number }> {
  let plans = 0;
  let versions = 0;
  let addons = 0;
  let couriers = 0;
  await client.query("begin");
  try {
    await client.query("select set_config('app.platform', 'on', true)");
    for (const p of DEFAULT_PLANS) {
      const r = await client.query(
        `insert into plans (id, slug, name_en, name_bn, visibility, sort, badge, archived_at, upgrade_to)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (id) do nothing`,
        [p.id, p.slug, p.nameEn, p.nameBn, p.visibility, p.sort, p.badge ?? null, p.archivedAt ?? null, p.upgradeTo ?? []],
      );
      plans += r.rowCount ?? 0;
    }
    for (const v of DEFAULT_PLAN_VERSIONS) {
      const r = await client.query(
        `insert into plan_versions (id, plan_id, version, note, price_month, price_year, setup_fee, trial_days, overage_allowed, features, limits, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) on conflict (id) do nothing`,
        [v.id, v.planId, v.version, v.note ?? null, v.priceMonth, v.priceYear, v.setupFee, v.trialDays, v.overageAllowed, v.features, JSON.stringify(v.limits), v.createdAt],
      );
      versions += r.rowCount ?? 0;
    }
    for (const a of DEFAULT_ADDONS) {
      const r = await client.query(
        `insert into addons (id, key, name_en, name_bn, description, billing, price, grants_features, limit_increments, max_qty, allowed_plan_ids, archived)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) on conflict (id) do nothing`,
        [a.id, a.key, a.nameEn, a.nameBn, a.description ?? null, a.billing, a.price, a.grantsFeatures, JSON.stringify(a.limitIncrements), a.maxQty, a.allowedPlanIds ?? [], a.archived ?? false],
      );
      addons += r.rowCount ?? 0;
    }
    for (const d of BUILTIN_COURIERS) {
      const r = await client.query("insert into couriers (key, name, definition, active, built_in) values ($1, $2, $3, true, true) on conflict (key) do nothing", [d.key, d.name, JSON.stringify(d)]);
      if (!r.rowCount) continue;
      couriers++;
      await client.query("insert into courier_versions (key, version, definition, note, by_name) values ($1, 1, $2, 'Comes with DevEngine', 'DevEngine')", [d.key, JSON.stringify(d)]);
    }
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
  return { plans, versions, addons, couriers };
}
