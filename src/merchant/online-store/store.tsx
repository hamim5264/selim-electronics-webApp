// What the online store's screens read and change, in one shape: the prototype's data in this browser, or the API.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { GatewayInput, GatewayView, StoreAdminDomain, StoreAdminView, StorePreview, StoreStats } from "@devengine/contracts/online-store";
import { accessFor, type DesignAccess, type DesignKind } from "@devengine/core/designs";
import type { MenuItem, StoreSettings, ThemeDoc } from "@devengine/core/storefront";
import { mockNow, useMockDb } from "../../data/mock/store";
import { errorText, useShopRun } from "../../data/shop/actions";
import { patchShop, shopApi, shopConnected } from "../../data/shop/connected";
import { useShop, useShopTenant } from "../../data/shop/store";
import {
  checkDomainTx, deletePageTx, publishTx, removeDomainTx, rollbackTx, saveDraftTx, saveMenusTx, savePageTx, saveStoreSettingsTx, setDomainTx, unpublishTx, visibleProducts,
} from "../../data/shop/storefront";
import { demoStoreUrl } from "../../data/shop/useWebsite";
import { designAccess } from "../../data/storeDesigns";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { demoHome } from "../../storefront/demoStore";
import { ErrorState } from "../../ui/States";

type Menus = { header: MenuItem[]; footer: MenuItem[] };
export type PageInput = { id?: string; slug: string; title: string; titleBn: string; body: string; published: boolean };
export type StoreView = Omit<StoreAdminView, "designs" | "gateway"> & { access: DesignAccess; /** undefined: kept under Settings → Payments (the demo) */ gateway?: GatewayView | null };
export type OnlineStore = StoreView & {
  /** "Growth, Business": the plans a design comes with */ plansFor: (kind: DesignKind, key: string) => string;
  stats: () => Promise<StoreStats>; preview: (doc: ThemeDoc) => Promise<StorePreview["sections"]>;
  saveSettings: (s: StoreSettings) => Promise<StoreView>; saveMenus: (m: Menus) => Promise<StoreView>; savePage: (p: PageInput) => Promise<void>; removePage: (id: string) => Promise<void>;
  /** `seen`: the draft the editor opened; somebody else's work is never overwritten */ saveDraft: (doc: ThemeDoc, seen: number) => Promise<StoreView>; publish: (note?: string) => Promise<StoreView>; unpublish: () => Promise<void>; restore: (id: string) => Promise<StoreView>;
  addDomain: (hostname: string) => Promise<void>; checkDomain: () => Promise<void>; removeDomain: () => Promise<void>;
  saveGateway: (g: GatewayInput) => Promise<void>; removeGateway: () => Promise<void>;
  reload: () => Promise<void>;
};
const Ctx = createContext<OnlineStore | null>(null);
export function useOnlineStore(): OnlineStore {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOnlineStore outside OnlineStoreProvider");
  return v;
}

// ── the API ───────────────────────────────────────────────────────────────────────
function ServerStore({ children }: { children: React.ReactNode }) {
  const t = useShopTenant(), { tr } = useLocale(), { tenant } = useEntitlement(), plansFor = usePlansFor();
  const [view, setView] = useState<StoreAdminView | null>(null), [problem, setProblem] = useState("");
  const slug = useRef(t); slug.current = t;
  const take = useCallback((v: StoreAdminView) => {
    setView(v);
    patchShop(slug.current, () => ({ website: { url: v.url, live: v.status === "live", gateway: v.gateway ? (v.gateway.sandbox ? "test" : "live") : null, pixelId: v.settings.pixelId, ga4Id: v.settings.ga4Id } }));
    return v;
  }, []);
  const reload = useCallback(async () => { take(await shopApi<StoreAdminView>(slug.current, "GET", "/storefront")); setProblem(""); }, [take]);
  const open = useCallback(() => { setProblem(""); reload().catch((e: unknown) => setProblem(errorText(e))); }, [reload]);
  useEffect(open, [open]);

  const value = useMemo<OnlineStore | null>(() => {
    if (!view) return null;
    const { designs, ...v } = view;
    const shape = (x: StoreAdminView): StoreView => { const { designs: d, ...rest } = x; return { ...rest, access: accessFor(d.rules, d.planIds, { planId: d.planId, tenantId: tenant.id }) }; };
    const send = async (method: "PUT" | "POST" | "DELETE", path: string, body?: unknown) => take(await shopApi<StoreAdminView>(slug.current, method, path, body));
    const domain = (d: StoreAdminDomain | null) => setView(x => x && { ...x, domain: d });
    const access = shape(view).access;
    return {
      ...v, access, plansFor: plansFor(access), reload,
      stats: () => shopApi<StoreStats>(slug.current, "GET", "/storefront/stats"), preview: async doc => (await shopApi<StorePreview>(slug.current, "POST", "/storefront/preview", { doc })).sections,
      saveSettings: async s => shape(await send("PUT", "/storefront/settings", s)), saveMenus: async m => shape(await send("PUT", "/storefront/menus", m)),
      savePage: async ({ id, ...p }) => void (await send("PUT", `/store-pages/${id ?? crypto.randomUUID()}`, p)), removePage: async id => void (await send("DELETE", `/store-pages/${id}`)),
      saveDraft: async (doc, seen) => shape(await send("PUT", "/storefront/draft", { doc, seen })), publish: async note => shape(await send("POST", "/storefront/publish", { note })), unpublish: async () => void (await send("POST", "/storefront/unpublish")), restore: async id => shape(await send("POST", `/storefront/versions/${id}/restore`)),
      addDomain: async hostname => domain(await shopApi<StoreAdminDomain>(slug.current, "POST", "/domains", { hostname })), checkDomain: async () => { await shopApi(slug.current, "POST", "/domains/check"); await reload(); }, removeDomain: async () => { await shopApi(slug.current, "DELETE", "/domains"); await reload(); },
      saveGateway: async g => { await shopApi(slug.current, "PUT", "/storefront/gateway", g); await reload(); }, removeGateway: async () => { await shopApi(slug.current, "DELETE", "/storefront/gateway"); await reload(); },
    };
  }, [view, tenant.id, plansFor, reload, take]);
  if (value) return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
  if (problem) return <div className="p-6"><ErrorState message={problem} onRetry={open} /></div>;
  return <div className="flex justify-center p-16"><span className="h-8 w-8 animate-spin rounded-full border-2 border-black border-t-brand" role="status" aria-label={tr("Loading", "লোড হচ্ছে")} /></div>;
}

/** The plans anybody can buy, in the language on screen. */
function usePlansFor() {
  const { publicPlans } = useEntitlement(), { bn } = useLocale();
  return useCallback((a: DesignAccess) => (kind: DesignKind, key: string) => publicPlans.filter(p => a.rule(kind, key).planIds.includes(p.id)).map(p => (bn ? p.nameBn : p.nameEn)).join(", "), [publicPlans, bn]);
}

// ── the prototype ─────────────────────────────────────────────────────────────────
function DemoStore({ children }: { children: React.ReactNode }) {
  const { tenant } = useEntitlement(), run = useShopRun(), db = useShop(d => d), plansFor = usePlansFor();
  const plans = useMockDb(d => d.plans), planVersions = useMockDb(d => d.planVersions), platform = useMockDb(d => d.platform);
  const now = useRef(db); now.current = db;
  const value = useMemo<OnlineStore>(() => {
    const access = designAccess({ plans, planVersions, platform }, tenant), name = (h: string) => (h.split(".").length > 2 ? h.split(".")[0] : "www");
    const shape = (d: typeof db): StoreView => {
      const { versions, domain: m, customers: _c, visits: _v, ...s } = d.store;
      return {
        ...s, draftSavedAt: s.draftSavedAt ?? null, draftVersion: 0, versions: versions.map(({ doc, ...v }) => ({ ...v, themeKey: doc.themeKey })), access, url: demoStoreUrl(tenant.slug),
        domain: m && { ...m, checkedAt: m.checkedAt ?? null, problem: null, records: [{ type: "CNAME", name: name(m.hostname), value: "stores.devengine.app" }, { type: "TXT", name: `_devengine.${m.hostname}`, value: m.token }] },
      };
    };
    const view = shape(db), none = async () => {};
    return {
      ...view, plansFor: plansFor(access), reload: none, saveGateway: none, removeGateway: none,
      stats: async () => {
        const d = now.current, at = mockNow(), days = Array.from({ length: 14 }, (_, i) => { const x = new Date(at); x.setDate(x.getDate() - 13 + i); return x.toISOString().slice(0, 10); }), since = new Date(at);
        since.setDate(since.getDate() - 13); since.setHours(0, 0, 0, 0);
        const online = d.orders.filter(o => o.source === "storefront" && new Date(o.createdAt) >= since);
        return { visits: days.map(day => ({ day, visits: d.store.visits[day] ?? 0 })), orders: online.length, sales: online.filter(o => o.status !== "cancelled" && o.status !== "pending_payment").reduce((t, o) => t + o.total, 0), products: visibleProducts(d).length, zones: d.zones.length };
      },
      preview: async doc => demoHome(now.current, doc.home).sections,
      saveSettings: async s => shape(run((d, c) => saveStoreSettingsTx(d, s, c))), saveMenus: async m => shape(run(d => saveMenusTx(d, m))), savePage: async p => void run((d, c) => savePageTx(d, { ...p, slug: p.slug || p.title }, c)), removePage: async id => void run(d => deletePageTx(d, id)),
      saveDraft: async doc => shape(run((d, c) => saveDraftTx(d, doc, c))), publish: async note => shape(run((d, c) => publishTx(d, c, note))), unpublish: async () => void run((d, c) => unpublishTx(d, c)), restore: async id => shape(run((d, c) => rollbackTx(d, id, c))),
      addDomain: async h => void run((d, c) => setDomainTx(d, h, c)), checkDomain: async () => void run((d, c) => checkDomainTx(d, { ...c, now: mockNow() })), removeDomain: async () => void run(d => removeDomainTx(d)),
    };
  }, [db, plans, planVersions, platform, tenant, plansFor, run]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const OnlineStoreProvider = shopConnected ? ServerStore : DemoStore;
