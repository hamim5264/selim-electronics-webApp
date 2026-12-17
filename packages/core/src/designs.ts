// Which store themes, templates and colour palettes each shop may use. Super Admin sets a rule per item; an item
// without a rule follows its tier: basic = every plan, premium = Growth and up. Publishing checks the rules again.
import { PALETTES, TEMPLATES, THEMES, type DesignTier } from "./themes.ts";
import type { ThemeDoc } from "./storefront.ts";

export const DESIGN_KINDS = ["theme", "template", "palette"] as const;
export type DesignKind = (typeof DESIGN_KINDS)[number];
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
/** The rule of one item: what Super Admin saved, or its tier's default. */
export function ruleOf(rules: DesignRules | undefined, kind: DesignKind, key: string, planIds: string[]): DesignRule {
  const item = designItems(kind).find(i => i.key === key);
  return { ...defaultRule(item?.tier ?? "premium", planIds), ...rules?.[kind]?.[key] };
}
export const ruleAllows = (r: DesignRule, planId: string, tenantId: string) => r.status === "active" && (r.planIds.includes(planId) || r.tenantIds.includes(tenantId));

export type DesignAccess = { planId: string; can: (kind: DesignKind, key: string) => boolean; rule: (kind: DesignKind, key: string) => DesignRule };
export function accessFor(rules: DesignRules | undefined, planIds: string[], shop: { planId: string; tenantId: string }): DesignAccess {
  const rule = (kind: DesignKind, key: string) => ruleOf(rules, kind, key, planIds);
  return { planId: shop.planId, rule, can: (kind, key) => ruleAllows(rule(kind, key), shop.planId, shop.tenantId) };
}

/** A design Super Admin took off the shelf stays usable where it is live already. */
export function keepsLive(a: DesignAccess, live: ThemeDoc | null, tenantId: string): Pick<DesignAccess, "can"> {
  const inUse = { theme: live?.themeKey, template: live?.templateKey, palette: live?.paletteKey };
  return { can: (kind, key) => { const r = a.rule(kind, key); return a.can(kind, key) || (r.status === "hidden" && inUse[kind] === key && (r.planIds.includes(a.planId) || r.tenantIds.includes(tenantId))); } };
}

/** What in this theme document the shop's plan doesn't include (blocks publishing). Custom colours are always allowed. */
export function designIssues(doc: ThemeDoc, access: Pick<DesignAccess, "can">): { kind: DesignKind; key: string }[] {
  const out: { kind: DesignKind; key: string }[] = [];
  if (!access.can("theme", doc.themeKey)) out.push({ kind: "theme", key: doc.themeKey });
  if (doc.templateKey && !access.can("template", doc.templateKey)) out.push({ kind: "template", key: doc.templateKey });
  if (doc.paletteKey && !access.can("palette", doc.paletteKey)) out.push({ kind: "palette", key: doc.paletteKey });
  return out;
}
