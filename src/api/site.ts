// DevEngine's own landing page in API mode: Super Admin's words and featured shops (GET /site) and the plans on
// sale (GET /catalog). The shop admin reads the platform notice from here too. Nothing comes from the demo data.
import { useEffect, useSyncExternalStore } from "react";
import type { CatalogResponse } from "@devengine/contracts/context";
import { PLAN_FOR } from "@devengine/core/entitlements/plans";
import type { SiteView } from "@devengine/contracts/site";
import { FEATURES, LIMITS, UNLIMITED, type FeatureKey } from "../entitlements";
import { api } from "./client";
import { say, setBrand } from "../brand";

export type SitePlan = { id: string; name: string; price: string; period: string; note: string; locations: string; popular: boolean; features: string[]; trialDays: number };
export type Site = SiteView & { plans: SitePlan[] };

const REFRESH = 5 * 60_000;
const listeners = new Set<() => void>();
let site: Site | null = null;
let loadedAt = 0;
let busy = false;

const count = (n: number, one: string, many: string) => (n === UNLIMITED ? `Unlimited ${many}` : `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`);

/** The public plans at their newest version, cheapest first. A plan lists its limits, then what it adds to the one before it. */
export function sitePlans(c: CatalogResponse): SitePlan[] {
  const edits = new Map(c.features.map(f => [f.key, f]));
  const label = (k: string) => say(edits.get(k)?.labelEn ?? FEATURES[k as FeatureKey]?.label ?? "");
  const shown = (k: string) => (edits.get(k)?.showOnPricing ?? true) && !edits.get(k)?.pausedAt && !!label(k);
  const out: SitePlan[] = [];
  let before: { name: string; features: string[] } | null = null;
  for (const p of c.plans.filter(x => x.visibility === "public" && !x.archivedAt).sort((a, b) => a.sort - b.sort)) {
    const v = c.versions.filter(x => x.planId === p.id).sort((a, b) => b.version - a.version)[0];
    if (!v) continue;
    const has = before?.features ?? [], limit = (k: keyof typeof LIMITS) => v.limits[k] ?? 0;
    const extra = v.features.filter(k => !has.includes(k) && shown(k)).map(label);
    out.push({
      id: p.id.replace(/^plan_/, ""), name: p.nameEn,
      price: v.priceMonth ? `৳ ${Math.round(v.priceMonth / 100).toLocaleString("en-US")}` : "Free", period: v.priceMonth ? "/ month" : "",
      note: [PLAN_FOR[p.id] ? `${PLAN_FOR[p.id]!.en}.` : "", v.trialDays > 0 ? `${v.trialDays}-day free trial.` : "", v.priceYear > 0 ? `Or ৳ ${Math.round(v.priceYear / 100).toLocaleString("en-US")} a year.` : "", v.priceMonth ? "" : "No time limit."].filter(Boolean).join(" "),
      locations: count(limit("limit.branches"), "location", "locations"), popular: p.badge === "Popular" || p.badge === "Most popular", trialDays: v.trialDays,
      features: [`${count(limit("limit.products"), "product", "products")} · ${count(limit("limit.staff"), "staff account", "staff accounts")}`, ...(before ? [`Everything in ${before.name}`] : []), ...extra.slice(0, 5), ...(extra.length > 5 ? [`and ${extra.length - 5} more features`] : [])],
    });
    before = { name: p.nameEn, features: v.features };
  }
  return out;
}

async function load() {
  if (busy) return;
  busy = true;
  try {
    const [view, catalog] = await Promise.all([api<SiteView>("GET", "/site"), api<CatalogResponse>("GET", "/catalog")]);
    setBrand(view.brand);
    site = { ...view, plans: sitePlans(catalog) };
    loadedAt = Date.now();
    listeners.forEach(l => l());
  } catch { /* the page keeps what it has; the next refresh tries again */ } finally { busy = false; }
}
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };

/** null until the server answered (and always when `on` is false: the prototype). */
export function useSite(on: boolean): Site | null {
  useEffect(() => {
    if (!on) return;
    if (Date.now() - loadedAt > 30_000) void load();
    const id = setInterval(() => void load(), REFRESH);
    return () => clearInterval(id);
  }, [on]);
  return useSyncExternalStore(subscribe, () => (on ? site : null));
}
