// Which store themes, templates and colour palettes each shop may use. Super Admin sets a rule per item
// (Store designs page); an item without a rule follows its tier: basic = every plan, premium = Growth and up.
// Phase H moves the rules to the platform database and the publish endpoint re-checks them.
import { PALETTES, TEMPLATES, THEMES, type DesignTier } from "./shop/themes";
import type { ThemeDoc } from "./shop/types";
import type { MockDb, Tenant } from "./types";

export type DesignKind = "theme" | "template" | "palette";
export type DesignRule = {
  /** hidden: shops can't pick it (a shop already using it keeps its live store) */ status: "active" | "hidden";
  planIds: string[];
  /** shops given the item on top of their plan */ tenantIds: string[];
  badge: "" | "new" | "popular";
};
export type DesignRules = Partial<Record<DesignKind, Record<string, DesignRule>>>;
export const PREMIUM_PLANS = ["plan_growth", "plan_business", "plan_enterprise"];

export type DesignItem = { key: string; name: string; nameBn: string; description: string; tier: DesignTier };
export function designItems(kind: DesignKind): DesignItem[] {
  if (kind === "theme") return THEMES.map(t => ({ key: t.key, name: t.name, nameBn: t.nameBn, description: t.description, tier: t.tier }));
  if (kind === "template") return TEMPLATES.map(t => ({ key: t.key, name: t.name, nameBn: t.nameBn, description: t.description, tier: t.tier }));
  return PALETTES.map(p => ({ key: p.key, name: p.name, nameBn: p.nameBn, description: Object.values(p.colors).join(" · "), tier: p.tier }));
}

export function defaultRule(tier: DesignTier, planIds: string[]): DesignRule {
  return { status: "active", planIds: tier === "basic" ? [...planIds] : planIds.filter(id => PREMIUM_PLANS.includes(id)), tenantIds: [], badge: "" };
}
export function designRule(db: Pick<MockDb, "plans" | "platform">, kind: DesignKind, key: string): DesignRule {
  const item = designItems(kind).find(i => i.key === key);
  const base = defaultRule(item?.tier ?? "premium", db.plans.map(p => p.id));
  return { ...base, ...db.platform.storeDesigns?.[kind]?.[key] };
}
export const ruleAllows = (r: DesignRule, planId: string, tenantId: string) => r.status === "active" && (r.planIds.includes(planId) || r.tenantIds.includes(tenantId));

export type DesignAccess = { planId: string; can: (kind: DesignKind, key: string) => boolean; rule: (kind: DesignKind, key: string) => DesignRule };
export function designAccess(db: Pick<MockDb, "plans" | "platform" | "planVersions">, tenant: Pick<Tenant, "id" | "planVersionId">): DesignAccess {
  const planId = db.planVersions.find(v => v.id === tenant.planVersionId)?.planId ?? "";
  const rule = (kind: DesignKind, key: string) => designRule(db, kind, key);
  return { planId, rule, can: (kind, key) => ruleAllows(rule(kind, key), planId, tenant.id) };
}

/** What in this theme document the shop's plan doesn't include (blocks publishing). Custom colours are always allowed. */
export function designIssues(doc: ThemeDoc, access: Pick<DesignAccess, "can">): { kind: DesignKind; key: string }[] {
  const out: { kind: DesignKind; key: string }[] = [];
  if (!access.can("theme", doc.themeKey)) out.push({ kind: "theme", key: doc.themeKey });
  if (doc.templateKey && !access.can("template", doc.templateKey)) out.push({ kind: "template", key: doc.templateKey });
  if (doc.paletteKey && !access.can("palette", doc.paletteKey)) out.push({ kind: "palette", key: doc.paletteKey });
  return out;
}
