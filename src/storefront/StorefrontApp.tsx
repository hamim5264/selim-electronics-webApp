// The demo's public store at /:shop/... (docs/phase-F §3.1): the shared store pages (packages/storefront-ui) on the
// browser's own data. Shops on the server have the storefront app (storefront/) instead.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { StoreOrderView } from "@devengine/contracts/storefront";
import { AccountPage } from "@devengine/storefront-ui/account";
import { CataloguePage, CustomPage, HomePage, PolicyPage } from "@devengine/storefront-ui/browse";
import { CartPage } from "@devengine/storefront-ui/cart";
import { CheckoutPage } from "@devengine/storefront-ui/checkout";
import { ClosedStore, StoreShell } from "@devengine/storefront-ui/layout";
import { StoreLocaleProvider } from "@devengine/storefront-ui/locale";
import { OrderPage, TrackPage } from "@devengine/storefront-ui/order";
import { NotFound, btn, btn2 } from "@devengine/storefront-ui/parts";
import { FIRST_DISTRICT } from "@devengine/storefront-ui/delivery";
import { ProductPage } from "@devengine/storefront-ui/product";
import { readQuery } from "@devengine/storefront-ui/query";
import { StoreProvider, useStore } from "@devengine/storefront-ui/store";
import { mockNow, mockStore } from "../data/mock/store";
import { errorText, runShop } from "../data/shop/actions";
import { paymentResultTx } from "../data/shop/orders";
import { shopStore } from "../data/shop/store";
import { orderByToken } from "../data/shop/storefront";
import type { Tenant } from "../data/types";
import { EntitlementProvider, useEntitlement } from "../entitlements";
import { useLocale } from "../i18n";
import { BASE_PATH } from "../router/legacyRoute";
import { demoClient, demoDelivery, demoHome, demoInfo, demoOrder, demoProduct, demoProducts, type DemoRights } from "./demoStore";

const readPath = () => {
  const raw = window.location.pathname;
  const p = BASE_PATH && raw.startsWith(BASE_PATH) ? raw.slice(BASE_PATH.length) : raw;
  return p.split("/").filter(Boolean).slice(1).map(decodeURIComponent);
};

export default function StorefrontApp({ slug }: { slug: string }) {
  return <EntitlementProvider tenantSlug={slug}><DemoStore slug={slug} /></EntitlementProvider>;
}

function DemoStore({ slug }: { slug: string }) {
  const [, setTick] = useState(0);
  useEffect(() => { const f = () => setTick(t => t + 1); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);
  const { settings, setSettings } = useLocale();
  const { can, limit, planVersion, effective } = useEntitlement();
  const tenant = useMemo(() => mockStore.tenantBySlug(slug), [slug]);
  const db = useSyncExternalStore(l => shopStore.subscribe(tenant, l), () => shopStore.get(tenant), () => shopStore.get(tenant));
  const lim = limit("limit.orders_month"), overage = planVersion?.overageAllowed ?? false, online = can("storefront.online_payment");
  const rights = useRef<DemoRights>(null!);
  rights.current = { features: { promotions: can("promo.discount_rules"), coupons: can("promo.coupons"), groups: can("customers.groups"), loyalty: false }, online: online && db.store.settings.checkout.online, limit: { max: lim.max, unlimited: lim.unlimited, overage } };
  const client = useMemo(() => demoClient(tenant, () => rights.current), [tenant]);
  const info = demoInfo(tenant, db, { locked: effective.mode === "locked" || !can("storefront.basic"), online, accounts: can("storefront.customer_accounts"), paused: !lim.unlimited && lim.used >= lim.max && !overage });
  const nav = useMemo(() => {
    const href = (path: string) => `${BASE_PATH}/${slug}${path ? `/${path}` : ""}`;
    return { href, go: (path: string) => { window.history.pushState({}, "", href(path)); window.dispatchEvent(new PopStateEvent("popstate")); window.scrollTo({ top: 0 }); } }; // the app's router re-reads the URL too
  }, [slug]);
  const { seo, logoText, tagline } = info.settings;
  useEffect(() => {
    document.title = seo.title || logoText;
    document.querySelector('meta[name="description"]')?.setAttribute("content", seo.description || tagline || logoText);
  });

  const [a, b] = readPath();
  const params = new URLSearchParams(window.location.search), q = readQuery(k => params.get(k), a === "c" ? b : undefined);
  const product = a === "p" && b ? demoProduct(db, b) : null, order = a === "order" && b ? demoOrder(db, b) : null, own = a === "pages" ? db.store.pages.find(p => p.slug === b && p.published) : null;
  const page = !a ? <HomePage sections={demoHome(db, info.theme.home).sections} />
    : a === "products" || (a === "c" && b) ? <CataloguePage key={b ?? ""} result={demoProducts(db, q)} query={q} categoryId={a === "c" ? b : undefined} />
    : product ? <ProductPage key={product.id} p={product} delivery={demoDelivery(db, { district: FIRST_DISTRICT, amount: product.price.min })} />
    : a === "cart" ? <CartPage /> : a === "checkout" ? <CheckoutPage /> : a === "track" ? <TrackPage orderNo={params.get("o") ?? ""} /> : a === "account" ? <AccountPage />
    : order ? <OrderPage key={order.token} initial={order} gateway={(o, reload) => <DemoGateway tenant={tenant} o={o} reload={reload} />} />
    : own ? <CustomPage page={{ ...own, titleBn: own.titleBn ?? null }} /> : a === "policies" && b ? <PolicyPage kind={b} /> : <NotFound />;
  return (
    <StoreLocaleProvider lang={settings.lang} setLang={lang => setSettings({ lang })}>
      {info.status !== "live" ? <ClosedStore info={info} /> : <StoreProvider info={info} client={client} nav={nav} scope={tenant.id}><StoreShell>{page}</StoreShell></StoreProvider>}
    </StoreLocaleProvider>
  );
}

/** Stands for the gateway's own page: no money moves in the demo. */
function DemoGateway({ tenant, o, reload }: { tenant: Tenant; o: StoreOrderView; reload: () => void }) {
  const { tr, money, num } = useLocale();
  const { notify, go } = useStore();
  const result = (ok: boolean) => {
    try {
      const id = orderByToken(shopStore.get(tenant), o.token)!.id;
      runShop(tenant, "storefront", d => paymentResultTx(d, id, ok ? { ok, trxId: `MOCK${Date.now().toString().slice(-8)}` } : { ok, reason: "Declined" }, { now: mockNow(), by: "storefront" }));
      notify(ok ? tr("Payment received", "পেমেন্ট পাওয়া গেছে") : tr("Payment didn't go through. Try again.", "পেমেন্ট হয়নি। আবার চেষ্টা করুন।"), ok ? "success" : "error");
    } catch (e) { notify(errorText(e), "error"); }
    reload();
  };
  return (
    <div className="mt-5 rounded-[var(--sf-radius)] border border-dashed border-black/20 p-5 text-center">
      <div className="text-[0.75em] font-semibold uppercase tracking-wide text-neutral-500">{tr("Demo payment gateway", "ডেমো পেমেন্ট গেটওয়ে")}</div>
      <div className="mt-1 text-[2em] font-black">{money(o.payment!.amount)}</div>
      {o.payment!.attempts > 0 && <p className="text-[0.8em] text-neutral-500">{tr(`${o.payment!.attempts} failed attempt(s)`, `${num(o.payment!.attempts)} বার ব্যর্থ`)}</p>}
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <button className={btn} onClick={() => result(true)}>{tr("Pay (success)", "পেমেন্ট (সফল)")}</button>
        <button className={btn2} onClick={() => result(false)}>{tr("Simulate failure", "ব্যর্থ করুন")}</button>
        <button className={btn2} onClick={() => go("cart")}>{tr("Cancel", "বাতিল")}</button>
      </div>
    </div>
  );
}
