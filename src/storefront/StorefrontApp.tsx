// The public store at /:shop/... (docs/phase-F §3.1). Resolves the shop's plan, applies the published theme, routes
// the path and shows the closed / not-live states. StorefrontView is also what the theme editor previews.
import { useEffect, useState } from "react";
import { mockNow } from "../data/mock/store";
import { countVisitTx } from "../data/shop/storefront";
import { EntitlementProvider, useEntitlement } from "../entitlements";
import { useLocale } from "../i18n";
import { BASE_PATH } from "../router/legacyRoute";
import Icon from "../ui/Icon";
import { CartDrawer, ContactButtons, Footer, Header } from "./components";
import { StoreProvider, themeAttrs, themeVars, useStore } from "./context";
import { Section } from "./sections";
import { AccountPage, CartPage, CataloguePage, CheckoutPage, CustomPage, HomePage, NotFound, OrderPage, PolicyPage, ProductPage, TrackPage } from "./pages";

const readPath = () => {
  const raw = window.location.pathname;
  const p = BASE_PATH && raw.startsWith(BASE_PATH) ? raw.slice(BASE_PATH.length) : raw;
  return p.split("/").filter(Boolean).slice(1).map(decodeURIComponent);
};

export default function StorefrontApp({ slug }: { slug: string }) {
  const [, setTick] = useState(0);
  useEffect(() => { const f = () => setTick(t => t + 1); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);
  const navigate = (path: string) => {
    window.history.pushState({}, "", `${BASE_PATH}${path}`);
    window.dispatchEvent(new PopStateEvent("popstate")); // the app's router and this view both re-read the URL
  };
  return (
    <EntitlementProvider tenantSlug={slug}>
      <StoreProvider slug={slug} onNavigate={navigate}>
        <StorefrontView segments={readPath()} />
      </StoreProvider>
    </EntitlementProvider>
  );
}

/** One store page with header and footer, themed. `segments` is the path after the shop slug. */
export function StorefrontView({ segments }: { segments: string[] }) {
  const store = useStore();
  const { db, tenant, preview, run } = store;
  const { tr } = useLocale();
  const { can, effective } = useEntitlement();
  const t = store.theme;
  const s = db.store.settings;
  const [a, b] = segments;

  useEffect(() => {
    if (preview || db.store.status !== "live") return;
    const k = `devengine_visit_${tenant.id}_${mockNow().toISOString().slice(0, 10)}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
    try { run(d => countVisitTx(d, mockNow())); } catch { /* counting is best effort */ }
  }, [preview, tenant.id, db.store.status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (preview) return;
    document.title = s.seo.title || s.logoText;
    document.querySelector('meta[name="description"]')?.setAttribute("content", s.seo.description || s.tagline || s.logoText);
  }, [preview, s.seo.title, s.seo.description, s.logoText, s.tagline, segments.join("/")]); // eslint-disable-line react-hooks/exhaustive-deps

  const locked = effective.mode === "locked" || !can("storefront.basic");
  if (!preview && (locked || db.store.status !== "live")) {
    return (
      <div {...themeAttrs(t)} style={themeVars(t)} className="sf-root grid min-h-dvh place-items-center px-4 text-center">
        <div className="max-w-md">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[color-mix(in_srgb,var(--sf-primary)_10%,white)] text-[var(--sf-primary)]"><Icon name="store" size={28} /></span>
          <h1 className="mt-5 text-[1.6em] font-bold">{s.logoText}</h1>
          <p className="mt-2 text-neutral-600">{locked ? tr("This store is not available right now.", "এই স্টোরটি এখন পাওয়া যাচ্ছে না।") : tr("We're getting the store ready. Please check back soon.", "স্টোর তৈরি হচ্ছে। একটু পরে আবার দেখুন।")}</p>
          {s.phone && <a href={`tel:${s.phone}`} className="mt-5 inline-block font-semibold underline">{s.phone}</a>}
        </div>
      </div>
    );
  }

  let page: React.ReactNode;
  if (!a) page = <HomePage />;
  else if (a === "products") page = <CataloguePage />;
  else if (a === "c" && b) page = <CataloguePage key={b} categoryId={b} />;
  else if (a === "p" && b) page = <ProductPage slug={b} />;
  else if (a === "cart") page = <CartPage />;
  else if (a === "checkout") page = <CheckoutPage />;
  else if (a === "order" && b) page = <OrderPage orderNo={b} />;
  else if (a === "track") page = <TrackPage />;
  else if (a === "account") page = <AccountPage />;
  else if (a === "pages" && b) page = <CustomPage slug={b} />;
  else if (a === "policies" && b) page = <PolicyPage kind={b} />;
  else page = <NotFound />;

  return (
    <div {...themeAttrs(t)} style={themeVars(t)} className="sf-root min-h-dvh">
      {s.closed.on && <div className="bg-black px-4 py-2 text-center text-[0.85em] font-medium text-white">{s.closed.message || tr("We're closed for now and not taking orders.", "আমরা এখন বন্ধ, অর্ডার নেওয়া হচ্ছে না।")}</div>}
      {t.home.filter(x => x.type === "announcement").map(x => <Section key={x.id} s={x} />)}
      <Header />
      {page}
      <Footer />
      {!preview && <ContactButtons />}
      <CartDrawer />
    </div>
  );
}
