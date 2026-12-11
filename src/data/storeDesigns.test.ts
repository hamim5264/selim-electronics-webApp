// Store designs: the theme/template/palette catalogue and Super Admin's plan rules.
import { describe, expect, it } from "vitest";
import { buildSeed } from "./mock/seed";
import { buildShopSeed } from "./shop/seed";
import { PALETTES, TEMPLATES, THEMES, applyPalette, applyTemplate, applyTheme, contrast, defaultThemeDoc, lookOf, paletteMeta, templateMeta } from "./shop/themes";
import { designAccess, designIssues, designRule, type DesignRule } from "./storeDesigns";
import type { MockDb, Tenant } from "./types";

const NOW = new Date("2026-12-10T10:00:00Z");
const seed = buildSeed();
const T = (slug: string) => seed.tenants.find(t => t.slug === slug) as Tenant;
const withRule = (db: MockDb, kind: "theme" | "template" | "palette", key: string, r: Partial<DesignRule>): MockDb =>
  ({ ...db, platform: { ...db.platform, storeDesigns: { ...db.platform.storeDesigns, [kind]: { ...db.platform.storeDesigns?.[kind], [key]: { ...designRule(db, kind, key), ...r } } } } });

describe("design catalogue", () => {
  it("has 8 themes, 8 templates and 16 palettes, each pointing at items that exist", () => {
    expect([THEMES.length, TEMPLATES.length, PALETTES.length]).toEqual([8, 8, 16]);
    for (const t of THEMES) {
      expect(paletteMeta(t.palette)).not.toBeNull();
      expect(templateMeta(t.template).key).toBe(t.template);
    }
    expect(new Set(THEMES.map(t => t.key)).size).toBe(THEMES.length);
  });
  it("every palette keeps text readable", () => {
    for (const p of PALETTES) {
      expect(contrast(p.colors.primary, "#ffffff"), `${p.key} button text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.colors.text, p.colors.bg), `${p.key} body text`).toBeGreaterThanOrEqual(7);
      expect(contrast(p.colors.accent, "#ffffff"), `${p.key} accent`).toBeGreaterThanOrEqual(3);
    }
  });
  it("every template builds sections with unique ids", () => {
    for (const t of TEMPLATES) {
      const s = t.build("Test shop");
      expect(s.length).toBeGreaterThanOrEqual(5);
      expect(new Set(s.map(x => x.id)).size).toBe(s.length);
    }
  });
  it("theme, template and palette each change only their own part", () => {
    const doc = defaultThemeDoc("gadget", "Shop");
    const themed = applyTheme(doc, "noir");
    expect(themed.home).toBe(doc.home);
    expect(lookOf(themed)).toEqual(THEMES.find(t => t.key === "noir")!.look);
    const templ = applyTemplate(themed, "pharmacy", "Shop");
    expect(templ.tokens).toEqual(themed.tokens);
    expect(templ.templateKey).toBe("pharmacy");
    expect(templ.home[0].settings.text).toBe("Genuine medicines, delivered to your door");
    const pal = applyPalette({ ...templ, tokens: { ...templ.tokens, radius: 3 } }, "mint");
    expect(pal.tokens).toMatchObject({ ...paletteMeta("mint")!.colors, radius: 3 });
    expect(pal.paletteKey).toBe("mint");
  });
  it("a store saved before themes had a look gets the theme's look", () => {
    const old = { ...defaultThemeDoc("bou", "Shop"), look: undefined };
    expect(lookOf(old)).toEqual({ font: "serif", card: "flat", button: "solid", header: "centered" });
  });
});

describe("plan access (Super Admin rules)", () => {
  const rang = T("rang-fashion"); // Starter
  const selim = T("selim-electronics"); // Growth
  it("by default basic items come with every plan and premium ones with Growth and up", () => {
    const a = designAccess(seed, rang), b = designAccess(seed, selim);
    expect(a.planId).toBe("plan_starter");
    expect(a.can("theme", "bou")).toBe(true);
    expect(a.can("theme", "noir")).toBe(false);
    expect(a.can("palette", "gold")).toBe(false);
    expect(b.can("theme", "noir")).toBe(true);
    expect(b.can("template", "campaign")).toBe(true);
  });
  it("Super Admin can add a plan, hide an item or give it to one shop", () => {
    let db = withRule(seed, "theme", "noir", { planIds: [...designRule(seed, "theme", "noir").planIds, "plan_starter"] });
    expect(designAccess(db, rang).can("theme", "noir")).toBe(true);
    db = withRule(seed, "theme", "bou", { status: "hidden" });
    expect(designAccess(db, rang).can("theme", "bou")).toBe(false);
    db = withRule(seed, "template", "landing", { tenantIds: [rang.id] });
    expect(designAccess(db, rang).can("template", "landing")).toBe(true);
    expect(designAccess(db, T("shifa-pharmacy")).can("template", "landing")).toBe(true); // Business has it anyway
  });
  it("publishing is blocked for items outside the plan; custom colours are always fine", () => {
    const a = designAccess(seed, rang);
    const doc = defaultThemeDoc("bou", "Rang");
    expect(designIssues(doc, a)).toEqual([]);
    const locked = applyPalette(applyTemplate(applyTheme(doc, "utsob"), "campaign", "Rang"), "gold");
    expect(designIssues(locked, a).map(i => `${i.kind}:${i.key}`)).toEqual(["theme:utsob", "template:campaign", "palette:gold"]);
    expect(designIssues({ ...doc, tokens: { ...doc.tokens, primary: "#123456" }, paletteKey: null }, a)).toEqual([]);
  });
  it("every demo shop's live store is within its plan", () => {
    for (const t of seed.tenants.filter(x => ["selim-electronics", "rang-fashion", "shifa-pharmacy"].includes(x.slug))) {
      const live = buildShopSeed(t, NOW).store.published!;
      expect(designIssues(live, designAccess(seed, t)), t.slug).toEqual([]);
    }
  });
});
