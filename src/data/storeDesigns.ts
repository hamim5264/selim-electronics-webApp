// The shop's access to store designs, read from the web app's data. The rules are in packages/core/src/designs.ts.
import { accessFor, ruleOf, type DesignAccess, type DesignKind, type DesignRule } from "@devengine/core/designs";
import type { MockDb, Tenant } from "./types";

export * from "@devengine/core/designs";

export const designRule = (db: Pick<MockDb, "plans" | "platform">, kind: DesignKind, key: string): DesignRule => ruleOf(db.platform.storeDesigns, kind, key, db.plans.map(p => p.id));
export const designAccess = (db: Pick<MockDb, "plans" | "platform" | "planVersions">, tenant: Pick<Tenant, "id" | "planVersionId">): DesignAccess =>
  accessFor(db.platform.storeDesigns, db.plans.map(p => p.id), { planId: db.planVersions.find(v => v.id === tenant.planVersionId)?.planId ?? "", tenantId: tenant.id });
