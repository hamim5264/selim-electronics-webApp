// What a shop may use right now: its plan, add-ons and overrides, minus features paused for everyone.
import { pausedFeatures } from "../data/mock/store";
import { wsNow } from "./wsData";
import type { MockDb, Tenant } from "../data/types";
import { resolveEntitlements, type FeatureKey, type LimitKey } from "../entitlements";

export function effectiveFor(t: Tenant, db: Pick<MockDb, "planVersions" | "addons"> & Partial<Pick<MockDb, "platform">>, now = wsNow()) {
  const pv = db.planVersions.find(v => v.id === t.planVersionId);
  return resolveEntitlements({
    planVersion: pv ?? { features: [], limits: {} },
    paused: db.platform ? pausedFeatures(db as MockDb) : [],
    status: t.status,
    now,
    addons: t.addons.map(a => { const d = db.addons.find(z => z.id === a.addonId); return { grantsFeatures: d?.grantsFeatures ?? [], limitIncrements: d?.limitIncrements ?? {}, qty: a.qty, endsAt: a.endsAt }; }),
    overrides: t.overrides.map(o => (o.kind === "feature" ? { kind: "feature" as const, key: o.key as FeatureKey, value: Boolean(o.value), expiresAt: o.expiresAt, revokedAt: o.revokedAt } : { kind: "limit" as const, key: o.key as LimitKey, value: Number(o.value), expiresAt: o.expiresAt, revokedAt: o.revokedAt })),
  });
}
