"use client";
// What is around every page of a store: the messages on top, header, footer, contact buttons, the cart drawer and notes.
import { useEffect, useRef, useState } from "react";
import type { StoreInfo } from "@devengine/contracts/storefront";
import { lookOf, menuSections } from "@devengine/core/looks";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { A, IssueNote, ProductImage, QtyStepper, nameOf, telLink, waLink } from "./parts";
import { writeQuery } from "./query";
import { Section } from "./sections";
import { useStore } from "./store";
import { themeAttrs, themeVars } from "./theme";
import { DEFAULT_PLATFORM_NAME, shortName } from "@devengine/core/platform/brand";

/** One store page: themed, with everything around it. */
export function StoreShell({ children }: { children: React.ReactNode }) {
  const { info, preview, client } = useStore();
  const { tr } = useLocale();
  const { theme: t, settings: s } = info, open = info.status === "live" || preview;
  useEffect(() => {
    if (preview || info.status !== "live") return;
    const k = `devengine_visit_${info.slug}`, day = new Date().toISOString().slice(0, 10);
    try { if (sessionStorage.getItem(k) === day) return; sessionStorage.setItem(k, day); } catch { /* counted again: the server counts a person once a day */ }
    client.visit().catch(() => undefined);
  }, [preview, client, info.slug, info.status]);
  return (
    <div {...themeAttrs(t)} style={themeVars(t)} className="sf-root min-h-dvh">
      {open && s.closed.on && <div className="bg-black px-4 py-2 text-center text-[0.85em] font-medium text-white">{s.closed.message || tr("We're closed for now and not taking orders.", "আমরা এখন বন্ধ, অর্ডার নেওয়া হচ্ছে না।")}</div>}
      {open && t.home.filter(x => x.type === "announcement").map(x => <Section key={x.id} s={x} />)}
      {open ? <Header /> : <header className="sf-header border-b border-black/5 bg-white/95"><div className="mx-auto flex h-16 max-w-[1240px] items-center px-4 text-[1.2em] font-black"><StoreLogo info={info} height={36} /></div></header>}
      {children}
      {open && <Footer />}
      {open && !preview && <ContactButtons />}
      <CartDrawer />
      <Notes />
    </div>
  );
}

/** The shop's logo. A square one gets the name beside it; a wide one says the name itself. */
function StoreLogo({ info, height, size }: { info: StoreInfo; height: number; size?: number }) {
  const [square, setSquare] = useState(false), [broken, setBroken] = useState(false), img = useRef<HTMLImageElement>(null);
  const look = () => { const i = img.current; if (i?.naturalWidth) setSquare(i.naturalWidth < i.naturalHeight * 1.6); };
  useEffect(() => { look(); if (img.current?.complete && !img.current.naturalWidth) setBroken(true); }, [info.logo]); // it may have loaded before this page woke up
  const name = <span className="truncate" style={size ? { fontSize: size } : undefined}>{info.settings.logoText}</span>;
  if (!info.logo || broken) return name;
  return <span className="inline-flex min-w-0 max-w-full items-center gap-2.5"><img ref={img} src={info.logo} alt={square ? "" : info.settings.logoText} onLoad={look} onError={() => setBroken(true)} style={{ height }} className="w-auto max-w-[200px] shrink-0 object-contain object-left" />{square && name}</span>;
}

/** Not published, or the shop can't be used now. */
export function ClosedStore({ info }: { info: StoreInfo }) {
  const { tr } = useLocale();
  const { theme: t, settings: s } = info;
  return (
    <div {...themeAttrs(t)} style={themeVars(t)} className="sf-root grid min-h-dvh place-items-center px-4 text-center">
      <main className="max-w-md">
        {info.logo ? <img src={info.logo} alt="" className="mx-auto max-h-20 max-w-[220px] object-contain" /> : <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[color-mix(in_srgb,var(--sf-primary)_10%,white)] text-[var(--sf-primary)]"><Icon name="store" size={28} /></span>}
        <h1 className="mt-5 text-[1.6em] font-bold">{s.logoText}</h1>
        <p className="mt-2 text-neutral-600">{info.status === "closed" ? tr("This store is not available right now.", "এই স্টোরটি এখন পাওয়া যাচ্ছে না।") : tr("We're getting the store ready. Please check back soon.", "স্টোর তৈরি হচ্ছে। একটু পরে আবার দেখুন।")}</p>
        {s.phone && <a href={telLink(s.phone)} className="mt-5 inline-block font-semibold underline">{s.phone}</a>}
      </main>
    </div>
  );
}

export function Header() {
  const { info, cartCount, setCartOpen, go, account } = useStore();
  const { tr, bn, lang, setLang, num } = useLocale();
  const { settings: s, theme, menus } = info;
  const centered = lookOf(theme).header === "centered";
  const [q, setQ] = useState("");
  const [menu, setMenu] = useState(false);
  const search = (e: React.FormEvent) => { e.preventDefault(); go(writeQuery({ q: q.trim() || undefined, sort: "popular", page: 1 })); };
  const label = (m: { label: string; labelBn?: string }) => (bn && m.labelBn ? m.labelBn : m.label);
  const links = theme.header.menu === "sections" ? menuSections(theme.home).map(x => ({ id: x.id, label: String(x.settings.nav), labelBn: String(x.settings.navBn ?? ""), href: `#${x.type}` })) : menus.header;
  const { action, cart } = theme.header;
  const actionBtn = (cls: string, then?: () => void) => action?.label && <A to={action.href} onClick={then} className={`sf-btn shrink-0 whitespace-nowrap rounded-[var(--sf-radius)] px-4 py-2 text-[0.86em] font-semibold ${lookOf(theme).header === "dark" ? "bg-white text-black" : "bg-[var(--sf-primary)] text-white"} ${cls}`}>{label(action)}</A>;
  const logo = <A to="" className="min-w-0 truncate font-black tracking-tight"><StoreLogo info={info} height={Math.min(52, theme.header.logoSize * 1.5)} size={theme.header.logoSize * 0.75} /></A>;
  const nav = (cls: string) => <nav className={cls}>{links.map(m => <A key={m.id} to={m.href} className="sf-muted text-neutral-600 hover:text-[var(--sf-text)]">{label(m)}</A>)}</nav>;
  const searchBox = (cls: string) => theme.header.search && (
    <form onSubmit={search} className={cls}>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder={tr("Search products", "পণ্য খুঁজুন")} aria-label={tr("Search products", "পণ্য খুঁজুন")} className="w-full rounded-full border border-black/10 bg-neutral-50 px-4 py-2 text-[0.85em] text-black outline-none focus:border-[var(--sf-primary)]" />
    </form>
  );
  const icons = (
    <div className="flex shrink-0 items-center gap-1">
      {theme.header.search && <button className="grid h-9 w-9 place-items-center lg:hidden" aria-label={tr("Search", "খুঁজুন")} onClick={() => go("products")}><Icon name="search" size={18} /></button>}
      <button onClick={() => setLang(lang === "bn" ? "en" : "bn")} lang={lang === "bn" ? "en" : "bn"} aria-label={lang === "bn" ? "English" : "বাংলা"} className="sf-lang sf-muted rounded-full px-2 py-1 text-[0.8em] font-semibold text-neutral-600 hover:bg-neutral-100">{lang === "bn" ? "EN" : "বাং"}</button>
      {s.accounts && cart !== false && <button className="grid h-9 w-9 place-items-center" aria-label={tr("Account", "অ্যাকাউন্ট")} onClick={() => go("account")}>{account?.avatar ? <img src={account.avatar} alt="" className="h-7 w-7 rounded-full object-cover" /> : <Icon name="user" size={18} />}</button>}
      {cart !== false && <button className="relative grid h-9 w-9 place-items-center" aria-label={tr("Cart", "কার্ট")} onClick={() => setCartOpen(true)}>
        <Icon name="shoppingCart" size={19} />
        {cartCount > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[var(--sf-accent)] px-1 text-[10px] font-bold text-white">{num(cartCount)}</span>}
      </button>}
      {actionBtn("ml-2 hidden sm:block")}
    </div>
  );
  const menuBtn = <button className="grid h-9 w-9 shrink-0 place-items-center md:hidden" aria-label={tr("Menu", "মেনু")} aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="menu" size={20} /></button>;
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
          {links.map(m => <A key={m.id} to={m.href} onClick={() => setMenu(false)} className="block py-2.5 text-[0.95em] font-medium">{label(m)}</A>)}
          {actionBtn("my-2 block text-center sm:hidden", () => setMenu(false))}
        </nav>
      )}
    </header>
  );
}

export function Footer() {
  const { info } = useStore();
  const { tr, bn } = useLocale();
  const { settings: s, theme, menus } = info;
  const sells = theme.header.cart !== false, about = (bn && theme.footer.aboutBn) || theme.footer.about;
  const pays = !sells ? [] : [...(s.checkout.cod ? ["COD"] : []), ...(s.checkout.online || info.canPay ? ["bKash", "Nagad", "VISA", "Mastercard"] : [])];
  return (
    <footer className="mt-16 border-t border-black/5 bg-white text-black">
      <div className="mx-auto grid max-w-[1240px] gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <div className="text-[1.1em] font-black"><StoreLogo info={info} height={40} /></div>
          <p className="mt-2 max-w-md text-[0.85em] leading-relaxed text-neutral-600">{about}</p>
          {theme.footer.address && <p className="mt-2 text-[0.85em] text-neutral-600">{theme.footer.address}</p>}
          {s.phone && <p className="mt-1 text-[0.85em] text-neutral-600"><a href={telLink(s.phone)} className="hover:underline">{s.phone}</a></p>}
        </div>
        <div>
          <div className="text-[0.8em] font-semibold uppercase tracking-wide text-neutral-600">{tr("Help", "সহায়তা")}</div>
          <ul className="mt-3 space-y-2 text-[0.88em]">{menus.footer.map(m => <li key={m.id}><A to={m.href} className="hover:underline">{bn && m.labelBn ? m.labelBn : m.label}</A></li>)}{sells && <li><A to="track" className="hover:underline">{tr("Track your order", "অর্ডার ট্র্যাক করুন")}</A></li>}</ul>
        </div>
        <div>
          <div className="text-[0.8em] font-semibold uppercase tracking-wide text-neutral-600">{tr("Follow us", "আমাদের অনুসরণ করুন")}</div>
          <ul className="mt-3 space-y-2 text-[0.88em]">
            {(["facebook", "instagram", "youtube"] as const).filter(k => s.social[k]).map(k => <li key={k}><a href={s.social[k]} target="_blank" rel="noreferrer" className="capitalize hover:underline">{k}</a></li>)}
            {s.whatsapp && <li><a href={waLink(s.whatsapp)} target="_blank" rel="noreferrer" className="hover:underline">WhatsApp</a></li>}
          </ul>
          {theme.footer.showPayments && pays.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5 text-[0.7em] font-bold">{pays.map(x => <span key={x} className="rounded border border-black/10 px-1.5 py-0.5 text-neutral-600">{x}</span>)}</div>}
        </div>
      </div>
      <div className="border-t border-black/5 py-4 text-center text-[0.75em] text-neutral-600">{theme.footer.copyright}{info.branded && <> · {tr(`Powered by ${shortName(info.platform)}`, info.platform === DEFAULT_PLATFORM_NAME ? "চালিত: ডেভইঞ্জিন" : `চালিত: ${shortName(info.platform)}`)}</>}</div>
    </footer>
  );
}

export function ContactButtons() {
  const { info } = useStore();
  const { tr } = useLocale();
  const s = info.settings;
  if (!s.whatsapp && !s.messengerUrl && !s.phone) return null;
  return (
    <div className="fixed bottom-4 right-4 z-30 flex flex-col gap-2 [.sf-root:has([data-checkout])_&]:hidden">
      {s.messengerUrl && <a href={s.messengerUrl} target="_blank" rel="noreferrer" aria-label="Messenger" className="grid h-12 w-12 place-items-center rounded-full bg-[#0866ff] text-white shadow-lg"><Icon name="send" size={20} /></a>}
      {s.phone && <a href={telLink(s.phone)} aria-label={tr("Call", "কল")} className="grid h-12 w-12 place-items-center rounded-full bg-black text-white shadow-lg"><Icon name="phone" size={20} /></a>}
      {s.whatsapp && <a href={waLink(s.whatsapp)} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="grid h-12 w-12 place-items-center rounded-full bg-[#25d366] text-black shadow-lg"><Icon name="chat" size={20} /></a>}
    </div>
  );
}

function CartDrawer() {
  const { cartOpen, setCartOpen, cart, lines, cartError, recheck, setQty, go } = useStore();
  const { tr, bn, money } = useLocale();
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!cartOpen) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setCartOpen(false); };
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("keydown", esc); before?.focus?.(); };
  }, [cartOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cartOpen) return null;
  const subtotal = (lines ?? []).reduce((t, l) => t + l.unitPrice * l.qty, 0);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setCartOpen(false)}>
      <aside ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={tr("Your cart", "আপনার কার্ট")} className="flex h-full w-full max-w-sm flex-col bg-white text-black outline-none" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-black/5 p-4"><span className="text-[1.05em] font-bold">{tr("Your cart", "আপনার কার্ট")}</span><button aria-label={tr("Close", "বন্ধ")} onClick={() => setCartOpen(false)}><Icon name="x" size={20} /></button></div>
        <div className="flex-1 overflow-y-auto p-4">
          {cart.length === 0 ? <p className="py-10 text-center text-[0.9em] text-neutral-600">{tr("Your cart is empty.", "কার্ট খালি।")}</p> : !lines ? (
            cartError ? <div role="alert" className="py-10 text-center text-[0.9em]"><p>{cartError}</p><button className="mt-3 font-semibold underline" onClick={recheck}>{tr("Try again", "আবার চেষ্টা")}</button></div>
              : <p role="status" className="py-10 text-center text-[0.9em] text-neutral-600">{tr("Checking prices…", "দাম দেখা হচ্ছে…")}</p>
          ) : (
            <ul className="space-y-4">
              {lines.map(l => (
                <li key={l.item.productId} className="flex gap-3">
                  <span className="h-16 w-16 shrink-0 overflow-hidden rounded-[var(--sf-radius)]">{l.product && <ProductImage img={l.product.img} name={nameOf(l.product, bn)} sizes="64px" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[0.88em] font-semibold">{l.product ? nameOf(l.product, bn) : tr("Removed item", "সরানো পণ্য")}{l.product?.attributes ? ` · ${Object.values(l.product.attributes).join(" / ")}` : ""}</span>
                    {l.product && <span className="block text-[0.85em] text-neutral-600">{money(l.unitPrice)}</span>}
                    <IssueNote issue={l.issue} max={l.max} />
                    <span className="mt-1.5 flex items-center gap-2">{l.max > 0 && <QtyStepper value={Math.max(1, l.qty)} max={l.max} onChange={n => setQty(l.item.productId, n)} />}<button className="text-[0.78em] text-neutral-600 underline" onClick={() => setQty(l.item.productId, 0)}>{tr("Remove", "সরান")}</button></span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {cart.length > 0 && (
          <div className="space-y-2 border-t border-black/5 p-4">
            <div className="flex justify-between text-[0.95em] font-semibold"><span>{tr("Subtotal", "সাবটোটাল")}</span><span>{lines ? money(subtotal) : "…"}</span></div>
            <p className="text-[0.75em] text-neutral-600">{tr("Delivery charge is calculated at checkout.", "ডেলিভারি চার্জ চেকআউটে দেখাবে।")}</p>
            <button onClick={() => { setCartOpen(false); go("checkout"); }} disabled={!lines || lines.every(l => l.issue === "unavailable")} className="sf-btn sf-btn-fill w-full rounded-[var(--sf-radius)] bg-[var(--sf-primary)] py-3 text-[0.95em] font-semibold text-white disabled:opacity-40">{tr("Checkout", "চেকআউট")}</button>
            <button onClick={() => { setCartOpen(false); go("cart"); }} className="w-full py-1 text-[0.85em] font-medium underline">{tr("View cart", "কার্ট দেখুন")}</button>
          </div>
        )}
      </aside>
    </div>
  );
}

function Notes() {
  const { notes } = useStore();
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex flex-col items-center gap-2 px-4">
      {notes.map(n => <div key={n.id} className="flex max-w-sm items-center gap-2.5 rounded-2xl bg-black px-4 py-3 text-[13px] font-medium text-white shadow-2xl"><span className={n.kind === "error" ? "text-red-400" : "text-emerald-400"}><Icon name={n.kind === "error" ? "alertCircle" : n.kind === "info" ? "info" : "checkCircle"} size={16} /></span>{n.text}</div>)}
    </div>
  );
}
