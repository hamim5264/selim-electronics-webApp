import { PlatformTenant } from "../platform/platformState";
import { useState } from "react";
import { useMockDb } from "../data/mock/store";
import { useLocale } from "../i18n";
import Icon from "../ui/Icon";

export function TenantStorefront({
  tenant,
  page,
  onNavigate,
  tenantRecord,
  sslEnvironment = "Sandbox",
}: {
  tenant: string;
  page: string;
  onNavigate: (path: string) => void;
  tenantRecord?: PlatformTenant;
  sslEnvironment?: "Sandbox" | "Live";
}) {
  const [cart, setCart] = useState(0);
  const store = tenantRecord?.name || tenant.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
  const products = [{ name: "Smart LED Television", price: "৳ 48,500", category: "Electronics" }, { name: "Ceiling Fan", price: "৳ 7,100", category: "Home appliances" }, { name: "LED Bulb 12W", price: "৳ 680", category: "Lighting" }];
  const title = page === "products" ? "Browse products" : page === "cart" ? "Your shopping cart" : page === "checkout" ? "Checkout" : page === "orders" ? "Your orders" : page === "wishlist" ? "Saved items" : page === "contact" ? "Contact our store" : page === "policies" ? "Store policies" : "Everything your home needs, from one trusted store.";

  // Phase B: a suspended or closed shop shows "temporarily closed" (status comes from the mock store).
  const status = useMockDb(d => d.tenants.find(x => x.slug === tenant)?.status);
  const { t } = useLocale();
  if (status === "suspended" || status === "closed") {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-[#0a0a0a] p-6 text-white">
        <div className="w-full max-w-md rounded-3xl bg-white p-8 text-center text-black shadow-2xl">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-black text-brand"><Icon name="lock" size={24} /></span>
          <h1 className="mt-5 text-[24px] font-bold tracking-tight">{t("shell.closedTitle")}</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-neutral-600">{t("shell.closedBody", { shop: store })}</p>
          <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-400">Powered by DevEngine POS</p>
        </div>
      </main>
    );
  }

  if (tenantRecord && !tenantRecord.modules.storefront) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-slate-950 p-6 text-white">
        <div className="w-full max-w-md rounded-3xl bg-white p-8 text-center text-slate-950 shadow-2xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Powered by DevEngine POS</p>
          <h1 className="mt-3 text-[24px] font-black tracking-tight">{store} storefront is paused</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-600">Online storefront ordering for this business is currently turned off by DevEngine POS Super Admin.</p>
          <button onClick={() => onNavigate("/")} className="mt-6 rounded-xl bg-slate-950 px-5 py-2.5 text-[13px] font-bold text-white">Back to DevEngine POS</button>
        </div>
      </main>
    );
  }

  return <main className="min-h-[100dvh] bg-slate-50 text-slate-950"><header className="border-b border-slate-200 bg-white"><div className="mx-auto flex h-20 max-w-[1240px] items-center justify-between gap-5 px-5"><button onClick={() => onNavigate(`/${tenant}`)} className="text-left"><div className="text-[11px] font-bold uppercase tracking-[0.15em] text-slate-400">Powered by DevEngine POS</div><div className="mt-1 text-[20px] font-black tracking-tight">{store}</div></button><nav className="hidden gap-5 text-[13px] font-semibold text-slate-600 md:flex"><button onClick={() => onNavigate(`/${tenant}/products`)}>Products</button><button onClick={() => onNavigate(`/${tenant}/contact`)}>Contact</button><button onClick={() => onNavigate(`/${tenant}/policies`)}>Policies</button></nav><div className="flex items-center gap-2"><button onClick={() => onNavigate(`/${tenant}/wishlist`)} className="rounded-lg px-3 py-2 text-[13px] font-semibold hover:bg-slate-100">Wishlist</button><button onClick={() => onNavigate(`/${tenant}/cart`)} className="rounded-lg bg-slate-950 px-3 py-2 text-[13px] font-semibold text-white">Cart {cart ? `(${cart})` : ""}</button></div></div></header><div className="mx-auto max-w-[1240px] px-5 py-10"><section className="rounded-[30px] bg-slate-950 p-8 text-white sm:p-12"><div className="max-w-2xl"><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-slate-400">{page === "home" ? "Official customer store" : "Customer experience"}</div><h1 className="mt-4 text-[clamp(2.6rem,6vw,5.5rem)] font-black leading-[0.98] tracking-[-0.035em]">{title}</h1><p className="mt-6 max-w-xl text-[16px] leading-relaxed text-slate-300">This storefront UI belongs to {store}. Catalog, stock, customer access, cart, checkout, and orders are controlled under tenant isolation.</p>{page === "home" && <button onClick={() => onNavigate(`/${tenant}/products`)} className="mt-8 rounded-xl bg-white px-5 py-3 text-[14px] font-bold text-slate-950">Shop products →</button>}</div></section>{["home", "products"].includes(page) && <section className="mt-10"><div className="mb-5 flex items-center justify-between"><h2 className="text-[24px] font-bold">Featured products</h2><button onClick={() => onNavigate(`/${tenant}/products`)} className="text-[13px] font-bold text-slate-600">View all →</button></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{products.map(product => <article key={product.name} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex h-36 items-center justify-center rounded-xl bg-slate-100 text-[30px] font-black text-slate-300">{product.name.slice(0, 2).toUpperCase()}</div><div className="mt-5 text-[12px] font-semibold text-slate-500">{product.category}</div><h3 className="mt-1 text-[17px] font-bold">{product.name}</h3><div className="mt-3 flex items-center justify-between"><span className="text-[17px] font-black">{product.price}</span><button onClick={() => setCart(count => count + 1)} className="rounded-lg bg-slate-950 px-3 py-2 text-[12px] font-bold text-white">Add to cart</button></div></article>)}</div></section>}{page === "cart" && <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-7"><h2 className="text-[22px] font-bold">Cart summary</h2><p className="mt-2 text-[14px] text-slate-500">{cart ? `${cart} item(s) ready for checkout.` : "Your cart is empty. Add a product to continue."}</p>{tenantRecord?.modules.sslcommerzOnline && <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">Verified by SSLCommerz · {sslEnvironment}</div>}<div className="mt-6"><button onClick={() => onNavigate(`/${tenant}/checkout`)} disabled={!cart} className="rounded-xl bg-slate-950 px-5 py-3 text-[14px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">Continue to checkout →</button></div></section>}{["checkout", "orders", "wishlist", "contact", "policies"].includes(page) && <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-7"><h2 className="text-[22px] font-bold">{title}</h2><p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-slate-600">This is the routed storefront UI surface for {store}.{tenantRecord?.modules.sslcommerzOnline ? ` SSLCommerz online checkout is enabled in ${sslEnvironment} mode.` : " Online gateway checkout is currently disabled for this merchant."}</p></section>}</div></main>;
}

// ══════════════════════════════════════════════════════════════════════════════
// AUTH FLOW
// ══════════════════════════════════════════════════════════════════════════════
