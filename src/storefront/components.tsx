// Storefront building blocks: header, footer, product card and image, price, stock badge, quantity stepper, the cart
// drawer and the floating WhatsApp / Messenger / call buttons.
import { useState } from "react";
import { mockNow } from "../data/mock/store";
import { priceRange, stockInfo, type StockState } from "../data/shop/storefront";
import { lookOf } from "../data/shop/themes";
import type { Product } from "../data/shop/types";
import { useLocale } from "../i18n";
import Icon from "../ui/Icon";
import { useStore } from "./context";

export const pName = (p: Pick<Product, "nameEn" | "nameBn"> | undefined | null, bn: boolean) => (p ? (bn && p.nameBn ? p.nameBn : p.nameEn) : "");
const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();

export function A({ to, className = "", children, onClick }: { to: string; className?: string; children: React.ReactNode; onClick?: () => void }) {
  const { href, go } = useStore();
  return <a href={href(to)} className={className} onClick={e => { e.preventDefault(); onClick?.(); go(to); }}>{children}</a>;
}

export function ProductImage({ p, className = "" }: { p: Product; className?: string }) {
  const { db } = useStore();
  const img = p.img ?? db.products.find(c => c.parentId === p.id && c.img)?.img;
  const [broken, setBroken] = useState<string | null>(null);
  if (img && broken !== img) return <img src={img} alt={p.nameEn} loading="lazy" onError={() => setBroken(img)} className={`h-full w-full object-cover ${className}`} />;
  return (
    <span className={`grid h-full w-full place-items-center bg-[color-mix(in_srgb,var(--sf-primary)_8%,white)] ${className}`}>
      <span className="text-[1.6em] font-black tracking-tight text-[color-mix(in_srgb,var(--sf-primary)_70%,white)]">{initials(p.nameEn)}</span>
    </span>
  );
}

export function Price({ p, big }: { p: Product; big?: boolean }) {
  const { db } = useStore();
  const { money, tr } = useLocale();
  const r = priceRange(db, p);
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span className={`font-bold ${big ? "text-[1.6em]" : "text-[1em]"}`}>{r.min !== r.max ? `${tr("From", "শুরু")} ${money(r.min)}` : money(r.min)}</span>
      {r.mrp && <span className="text-[0.85em] text-neutral-400 line-through">{money(r.mrp)}</span>}
      {r.mrp && r.min === r.max && <span className="text-[0.8em] font-semibold text-[var(--sf-accent-ink)]">−{Math.round((1 - r.min / r.mrp) * 100)}%</span>}
    </span>
  );
}

export function StockBadge({ state, qty }: { state: StockState; qty: number }) {
  const { tr, num } = useLocale();
  if (state === "out") return <span className="text-[0.78em] font-semibold text-neutral-500">{tr("Out of stock", "স্টক নেই")}</span>;
  if (state === "low") return <span className="text-[0.78em] font-semibold text-[var(--sf-accent-ink)]">{tr(`Only ${qty} left`, `মাত্র ${num(qty)}টি আছে`)}</span>;
  return <span className="text-[0.78em] font-semibold text-emerald-700">{tr("In stock", "স্টকে আছে")}</span>;
}

export function ProductCard({ p, showAdd = true, specs = false }: { p: Product; showAdd?: boolean; specs?: boolean }) {
  const { db, addToCart } = useStore();
  const { bn, tr } = useLocale();
  const st = stockInfo(db, p, mockNow());
  const brand = db.brands.find(b => b.id === p.brandId)?.name;
  const simple = p.kind !== "variant_parent";
  return (
    <div className="sf-card group flex min-w-0 flex-col overflow-hidden rounded-[var(--sf-radius)] border border-black/5 bg-white">
      <A to={`p/${p.online.slug}`} className="relative block aspect-square overflow-hidden">
        <ProductImage p={p} className="transition duration-300 group-hover:scale-[1.03]" />
        {st.state === "out" && <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[0.7em] font-semibold">{tr("Sold out", "শেষ")}</span>}
      </A>
      <div className="flex flex-1 flex-col gap-1 p-3">
        {brand && <span className="text-[0.72em] font-semibold uppercase tracking-wide text-neutral-400">{brand}</span>}
        <A to={`p/${p.online.slug}`} className="line-clamp-2 text-[0.9em] font-semibold leading-snug hover:underline">{pName(p, bn)}</A>
        {specs && p.warrantyMonths ? <span className="text-[0.75em] text-neutral-500">{tr(`${p.warrantyMonths} months warranty`, `${p.warrantyMonths} মাস ওয়ারেন্টি`)}</span> : null}
        <div className="mt-auto pt-1"><Price p={p} /></div>
        <StockBadge {...st} />
        {showAdd && (simple
          ? <button disabled={st.state === "out"} onClick={() => addToCart(p.id)} className="sf-btn sf-btn-fill mt-2 rounded-[var(--sf-radius)] bg-[var(--sf-primary)] px-3 py-2 text-[0.8em] font-semibold text-white disabled:opacity-40">{tr("Add to cart", "কার্টে যোগ")}</button>
          : <A to={`p/${p.online.slug}`} className="sf-btn mt-2 rounded-[var(--sf-radius)] border border-[var(--sf-primary)] px-3 py-2 text-center text-[0.8em] font-semibold text-[var(--sf-primary)]">{tr("Choose options", "অপশন বাছুন")}</A>)}
      </div>
    </div>
  );
}

export function QtyStepper({ value, onChange, max = 99 }: { value: number; onChange: (n: number) => void; max?: number }) {
  const { tr, num } = useLocale();
  return (
    <span className="inline-flex items-center rounded-[var(--sf-radius)] border border-black/10">
      <button aria-label={tr("Less", "কম")} className="grid h-9 w-9 place-items-center disabled:opacity-30" disabled={value <= 1} onClick={() => onChange(value - 1)}><Icon name="minus" size={14} /></button>
      <span className="w-8 text-center text-[0.9em] font-semibold tabular-nums">{num(value)}</span>
      <button aria-label={tr("More", "বেশি")} className="grid h-9 w-9 place-items-center disabled:opacity-30" disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" size={14} /></button>
    </span>
  );
}

export function Header() {
  const { db, theme, cartCount, setCartOpen, go } = useStore();
  const { tr, bn, settings, setSettings } = useLocale();
  const s = db.store.settings;
  const centered = lookOf(theme).header === "centered";
  const [q, setQ] = useState("");
  const [menu, setMenu] = useState(false);
  const search = (e: React.FormEvent) => { e.preventDefault(); go(`products${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`); };
  const label = (m: { label: string; labelBn?: string }) => (bn && m.labelBn ? m.labelBn : m.label);
  const logo = <A to="" className="min-w-0 truncate font-black tracking-tight"><span style={{ fontSize: theme.header.logoSize * 0.75 }}>{s.logoText}</span></A>;
  const nav = (cls: string) => <nav className={cls}>{db.store.menus.header.map(m => <A key={m.id} to={m.href} className="sf-muted text-neutral-600 hover:text-[var(--sf-text)]">{label(m)}</A>)}</nav>;
  const searchBox = (cls: string) => theme.header.search && (
    <form onSubmit={search} className={cls}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder={tr("Search products", "পণ্য খুঁজুন")} aria-label={tr("Search products", "পণ্য খুঁজুন")} className="w-full rounded-full border border-black/10 bg-neutral-50 px-4 py-2 text-[0.85em] outline-none focus:border-[var(--sf-primary)]" />
    </form>
  );
  const icons = (
    <div className="flex shrink-0 items-center gap-1">
      {theme.header.search && <button className="grid h-9 w-9 place-items-center lg:hidden" aria-label={tr("Search", "খুঁজুন")} onClick={() => go("products")}><Icon name="search" size={18} /></button>}
      <button onClick={() => setSettings({ lang: settings.lang === "bn" ? "en" : "bn" })} className="sf-lang sf-muted rounded-full px-2 py-1 text-[0.8em] font-semibold text-neutral-600 hover:bg-neutral-100">{settings.lang === "bn" ? "EN" : "বাং"}</button>
      {s.accounts && <button className="grid h-9 w-9 place-items-center" aria-label={tr("Account", "অ্যাকাউন্ট")} onClick={() => go("account")}><Icon name="user" size={18} /></button>}
      <button className="relative grid h-9 w-9 place-items-center" aria-label={tr("Cart", "কার্ট")} onClick={() => setCartOpen(true)}>
        <Icon name="shoppingCart" size={19} />
        {cartCount > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[var(--sf-accent)] px-1 text-[10px] font-bold text-white">{cartCount}</span>}
      </button>
    </div>
  );
  const menuBtn = <button className="grid h-9 w-9 shrink-0 place-items-center md:hidden" aria-label={tr("Menu", "মেনু")} onClick={() => setMenu(!menu)}><Icon name="menu" size={20} /></button>;
  return (
    <header className={`sf-header ${theme.header.sticky ? "sticky top-0" : ""} z-30 border-b border-black/5 bg-white/95 backdrop-blur`}>
      {centered ? (
        <>
          <div className="mx-auto grid h-16 max-w-[1240px] grid-cols-[1fr_auto_1fr] items-center gap-3 px-4">
            <div className="flex min-w-0 items-center gap-2">{menuBtn}{searchBox("hidden w-full max-w-[240px] lg:block")}</div>
            {logo}
            <div className="flex justify-end">{icons}</div>
          </div>
          {nav("mx-auto hidden h-11 max-w-[1240px] items-center justify-center gap-7 px-4 text-[0.88em] font-medium md:flex")}
        </>
      ) : (
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 px-4">
          {menuBtn}
          {logo}
          {nav("ml-4 hidden items-center gap-5 text-[0.88em] font-medium md:flex")}
          {searchBox("ml-auto hidden min-w-0 max-w-xs flex-1 lg:block")}
          <div className={theme.header.search ? "ml-auto lg:ml-2" : "ml-auto"}>{icons}</div>
        </div>
      )}
      {menu && (
        <nav className="border-t border-black/5 px-4 py-2 md:hidden">
          {db.store.menus.header.map(m => <A key={m.id} to={m.href} onClick={() => setMenu(false)} className="block py-2.5 text-[0.95em] font-medium">{label(m)}</A>)}
        </nav>
      )}
    </header>
  );
}

export function Footer() {
  const { db, theme, tenant } = useStore();
  const { tr, bn } = useLocale();
  const s = db.store.settings;
  const branded = !tenant.overrides.some(o => o.key === "branding.remove_devengine" && o.value === true);
  return (
    <footer className="mt-16 border-t border-black/5 bg-white">
      <div className="mx-auto grid max-w-[1240px] gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <div className="text-[1.1em] font-black">{s.logoText}</div>
          <p className="mt-2 max-w-md text-[0.85em] leading-relaxed text-neutral-600">{theme.footer.about}</p>
          {theme.footer.address && <p className="mt-2 text-[0.85em] text-neutral-500">{theme.footer.address}</p>}
          {s.phone && <p className="mt-1 text-[0.85em] text-neutral-500">{s.phone}</p>}
        </div>
        <div>
          <div className="text-[0.8em] font-semibold uppercase tracking-wide text-neutral-400">{tr("Help", "সহায়তা")}</div>
          <ul className="mt-3 space-y-2 text-[0.88em]">{db.store.menus.footer.map(m => <li key={m.id}><A to={m.href} className="hover:underline">{bn && m.labelBn ? m.labelBn : m.label}</A></li>)}<li><A to="track" className="hover:underline">{tr("Track your order", "অর্ডার ট্র্যাক করুন")}</A></li></ul>
        </div>
        <div>
          <div className="text-[0.8em] font-semibold uppercase tracking-wide text-neutral-400">{tr("Follow us", "আমাদের অনুসরণ করুন")}</div>
          <ul className="mt-3 space-y-2 text-[0.88em]">
            {(["facebook", "instagram", "youtube"] as const).filter(k => s.social[k]).map(k => <li key={k}><a href={s.social[k]} target="_blank" rel="noreferrer" className="capitalize hover:underline">{k}</a></li>)}
            {s.whatsapp && <li><a href={`https://wa.me/88${s.whatsapp}`} target="_blank" rel="noreferrer" className="hover:underline">WhatsApp</a></li>}
          </ul>
          {theme.footer.showPayments && <div className="mt-4 flex flex-wrap gap-1.5 text-[0.7em] font-bold">{["COD", "bKash", "Nagad", "VISA", "Mastercard"].map(x => <span key={x} className="rounded border border-black/10 px-1.5 py-0.5 text-neutral-600">{x}</span>)}</div>}
        </div>
      </div>
      <div className="border-t border-black/5 py-4 text-center text-[0.75em] text-neutral-500">{theme.footer.copyright}{branded && <> · {tr("Powered by DevEngine", "চালিত: ডেভইঞ্জিন")}</>}</div>
    </footer>
  );
}

export function ContactButtons() {
  const { db } = useStore();
  const { tr } = useLocale();
  const s = db.store.settings;
  if (!s.whatsapp && !s.messengerUrl && !s.phone) return null;
  return (
    <div className="fixed bottom-4 right-4 z-30 flex flex-col gap-2">
      {s.messengerUrl && <a href={s.messengerUrl} target="_blank" rel="noreferrer" aria-label="Messenger" className="grid h-12 w-12 place-items-center rounded-full bg-[#0866ff] text-white shadow-lg"><Icon name="send" size={20} /></a>}
      {s.phone && <a href={`tel:${s.phone}`} aria-label={tr("Call", "কল")} className="grid h-12 w-12 place-items-center rounded-full bg-black text-white shadow-lg"><Icon name="phone" size={20} /></a>}
      {s.whatsapp && <a href={`https://wa.me/88${s.whatsapp}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="grid h-12 w-12 place-items-center rounded-full bg-[#25d366] text-black shadow-lg"><Icon name="phone" size={20} /></a>}
    </div>
  );
}

export function CartDrawer() {
  const { cartOpen, setCartOpen, cartLines, setQty, go, db } = useStore();
  const { tr, bn, money } = useLocale();
  if (!cartOpen) return null;
  const subtotal = cartLines.reduce((t, l) => t + l.unitPrice * l.qty, 0);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setCartOpen(false)}>
      <aside className="flex h-full w-full max-w-sm flex-col bg-white text-[var(--sf-text)]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-black/5 p-4"><span className="text-[1.05em] font-bold">{tr("Your cart", "আপনার কার্ট")}</span><button aria-label={tr("Close", "বন্ধ")} onClick={() => setCartOpen(false)}><Icon name="x" size={20} /></button></div>
        <div className="flex-1 overflow-y-auto p-4">
          {cartLines.length === 0 ? <p className="py-10 text-center text-[0.9em] text-neutral-500">{tr("Your cart is empty.", "কার্ট খালি।")}</p> : (
            <ul className="space-y-4">
              {cartLines.map(l => {
                const parent = l.product?.parentId ? db.products.find(x => x.id === l.product!.parentId) : l.product;
                return (
                  <li key={l.item.productId} className="flex gap-3">
                    <span className="h-16 w-16 shrink-0 overflow-hidden rounded-[var(--sf-radius)]">{parent && <ProductImage p={parent} />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[0.88em] font-semibold">{pName(parent, bn)}{l.product?.attributes ? ` · ${Object.values(l.product.attributes).join(" / ")}` : ""}</span>
                      <span className="block text-[0.85em] text-neutral-600">{money(l.unitPrice)}</span>
                      {l.issue && <span className="block text-[0.75em] font-semibold text-[var(--sf-accent-ink)]">{l.issue === "unavailable" ? tr("No longer available", "আর পাওয়া যাচ্ছে না") : l.issue === "reduced" ? tr(`Only ${l.max} left`, `মাত্র ${l.max}টি আছে`) : tr("Price changed", "দাম বদলেছে")}</span>}
                      <span className="mt-1.5 flex items-center gap-2"><QtyStepper value={Math.max(1, l.qty)} max={l.max} onChange={n => setQty(l.item.productId, n)} /><button className="text-[0.78em] text-neutral-500 underline" onClick={() => setQty(l.item.productId, 0)}>{tr("Remove", "সরান")}</button></span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {cartLines.length > 0 && (
          <div className="space-y-2 border-t border-black/5 p-4">
            <div className="flex justify-between text-[0.95em] font-semibold"><span>{tr("Subtotal", "সাবটোটাল")}</span><span>{money(subtotal)}</span></div>
            <p className="text-[0.75em] text-neutral-500">{tr("Delivery charge is calculated at checkout.", "ডেলিভারি চার্জ চেকআউটে দেখাবে।")}</p>
            <button onClick={() => { setCartOpen(false); go("checkout"); }} disabled={cartLines.every(l => l.issue === "unavailable")} className="sf-btn sf-btn-fill w-full rounded-[var(--sf-radius)] bg-[var(--sf-primary)] py-3 text-[0.95em] font-semibold text-white disabled:opacity-40">{tr("Checkout", "চেকআউট")}</button>
            <button onClick={() => { setCartOpen(false); go("cart"); }} className="w-full py-1 text-[0.85em] font-medium underline">{tr("View cart", "কার্ট দেখুন")}</button>
          </div>
        )}
      </aside>
    </div>
  );
}
