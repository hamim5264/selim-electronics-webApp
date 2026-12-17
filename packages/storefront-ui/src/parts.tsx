"use client";
// Small pieces the store's pages are made of.
import { useState } from "react";
import type { PublicProduct, StoreInfo } from "@devengine/contracts/storefront";
import type { CartIssue, StockState } from "@devengine/core/storefront";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { useStore } from "./store";

export const field = "w-full rounded-[var(--sf-radius)] border border-black/10 bg-white px-3 py-2.5 text-[0.92em] text-black outline-none focus:border-[var(--sf-primary)]";
export const btn = "sf-btn sf-btn-fill rounded-[var(--sf-radius)] bg-[var(--sf-primary)] px-5 py-3 text-[0.92em] font-semibold text-white disabled:opacity-40";
export const btn2 = "sf-btn rounded-[var(--sf-radius)] border border-black/15 bg-white px-5 py-3 text-[0.92em] font-semibold text-black disabled:opacity-40";
export const Shell = ({ children, narrow }: { children: React.ReactNode; narrow?: boolean }) => <main className={`mx-auto px-4 py-6 sm:py-10 ${narrow ? "max-w-[720px]" : "max-w-[1240px]"}`}>{children}</main>;
export const H1 = ({ children }: { children: React.ReactNode }) => <h1 className="text-[1.6em] font-bold tracking-tight">{children}</h1>;
export const Label = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-[0.8em] font-semibold text-neutral-600">{children}</span>;
export const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-3"><span className="text-neutral-600">{k}</span><span>{v}</span></div>;
export const Spinner = ({ label }: { label: string }) => <div className="flex justify-center py-20"><span role="status" aria-label={label} className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--sf-primary)] border-t-transparent" /></div>;

export const nameOf = (p: { nameEn: string; nameBn: string | null } | null | undefined, bn: boolean) => (p ? (bn && p.nameBn) || p.nameEn : "");
export const waLink = (number: string, text = "") => `https://wa.me/88${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
/** Digits a person can't call are not shown as a link. */
export const telLink = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** A link inside the store. The shop may also write a full address. */
export function A({ to, className = "", children, onClick }: { to: string; className?: string; children: React.ReactNode; onClick?: () => void }) {
  const { href, go, Link, preview } = useStore();
  // A place on the home page. A plain link: the browser scrolls there by itself.
  if (to.startsWith("#")) return <a href={preview ? to : `${href("")}${to}`} className={className} onClick={e => { onClick?.(); const at = e.currentTarget.ownerDocument.getElementById(to.slice(1)); if (at) { e.preventDefault(); at.scrollIntoView(); if (!preview) history.replaceState(history.state, "", to); } }}>{children}</a>;
  if (/^https:\/\//i.test(to)) return <a href={to} target="_blank" rel="noreferrer" className={className} onClick={onClick}>{children}</a>;
  if (Link) return <Link href={href(to)} className={className} onClick={onClick}>{children}</Link>;
  return <a href={href(to)} className={className} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onClick?.(); go(to); }}>{children}</a>;
}

const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();
/** A product's picture in the size its place needs, or its initials. `first`: what the page is opened for, so it loads at once. */
export function ProductImage({ img, name, sizes = "(min-width: 1024px) 290px, 50vw", first, className = "" }: { img: { md: string; lg: string } | null; name: string; sizes?: string; first?: boolean; className?: string }) {
  const [broken, setBroken] = useState("");
  if (img && broken !== img.md) {
    return <img src={img.md} srcSet={img.lg !== img.md ? `${img.md} 480w, ${img.lg} 1200w` : undefined} sizes={img.lg !== img.md ? sizes : undefined} alt={name} width={480} height={480} loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : undefined} decoding={first ? "sync" : "async"} onError={() => setBroken(img.md)} className={`h-full w-full object-cover ${className}`} />;
  }
  return (
    <span className={`grid h-full w-full place-items-center bg-[color-mix(in_srgb,var(--sf-primary)_8%,white)] ${className}`} role="img" aria-label={name}>
      <span aria-hidden className="text-[1.6em] font-black tracking-tight text-[color-mix(in_srgb,var(--sf-primary)_70%,white)]">{initials(name)}</span>
    </span>
  );
}

export function Price({ p }: { p: Pick<PublicProduct, "price"> }) {
  const { money, num, tr } = useLocale();
  const { min, max, mrp } = p.price;
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span className="text-[1em] font-bold">{min !== max ? `${tr("From", "শুরু")} ${money(min)}` : money(min)}</span>
      {mrp && <span className="text-[0.85em] text-neutral-600 line-through">{money(mrp)}</span>}
      {mrp && min === max && <span className="text-[0.8em] font-semibold text-[var(--sf-accent-ink)]">−{num(Math.round((1 - min / mrp) * 100))}%</span>}
    </span>
  );
}

export function StockBadge({ state, left }: { state: StockState; left: number | null }) {
  const { tr, num } = useLocale();
  if (state === "out") return <span className="text-[0.78em] font-semibold text-neutral-600">{tr("Out of stock", "স্টক নেই")}</span>;
  if (state === "low") return <span className="text-[0.78em] font-semibold text-[var(--sf-accent-ink)]">{left ? tr(`Only ${left} left`, `মাত্র ${num(left)}টি আছে`) : tr("Only a few left", "অল্প কয়েকটি আছে")}</span>;
  return <span className="text-[0.78em] font-semibold text-emerald-700">{tr("In stock", "স্টকে আছে")}</span>;
}

export function ProductCard({ p, showAdd = true, specs = false, first = false }: { p: PublicProduct; showAdd?: boolean; specs?: boolean; first?: boolean }) {
  const { addToCart } = useStore();
  const { bn, tr, num } = useLocale();
  const name = nameOf(p, bn), out = p.stock.state === "out";
  return (
    <div className="sf-card group flex min-w-0 flex-col overflow-hidden rounded-[var(--sf-radius)] border border-black/5 bg-white text-black">
      <A to={`p/${p.slug}`} className="relative block aspect-square overflow-hidden">
        <ProductImage img={p.img} name={name} first={first} className="transition duration-300 group-hover:scale-[1.03]" />
        {out && <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[0.7em] font-semibold">{tr("Sold out", "শেষ")}</span>}
      </A>
      <div className="flex flex-1 flex-col gap-1 p-3">
        {p.brand && <span className="text-[0.72em] font-semibold uppercase tracking-wide text-neutral-600">{p.brand}</span>}
        <A to={`p/${p.slug}`} className="line-clamp-2 text-[0.9em] font-semibold leading-snug hover:underline">{name}</A>
        {specs && p.warrantyMonths ? <span className="text-[0.75em] text-neutral-600">{tr(`${p.warrantyMonths} months warranty`, `${num(p.warrantyMonths)} মাস ওয়ারেন্টি`)}</span> : null}
        <div className="mt-auto pt-1"><Price p={p} /></div>
        <StockBadge {...p.stock} />
        {showAdd && (p.hasVariants
          ? <A to={`p/${p.slug}`} className="sf-btn mt-2 rounded-[var(--sf-radius)] border border-[var(--sf-primary)] px-3 py-2 text-center text-[0.8em] font-semibold text-[var(--sf-primary)]">{tr("Choose options", "অপশন বাছুন")}</A>
          : <button disabled={out} onClick={() => addToCart({ id: p.id, price: p.price.min, title: p.nameEn })} className="sf-btn sf-btn-fill mt-2 rounded-[var(--sf-radius)] bg-[var(--sf-primary)] px-3 py-2 text-[0.8em] font-semibold text-white disabled:opacity-40">{tr("Add to cart", "কার্টে যোগ")}</button>)}
      </div>
    </div>
  );
}

export function QtyStepper({ value, onChange, max = 99 }: { value: number; onChange: (n: number) => void; max?: number }) {
  const { tr, num } = useLocale();
  return (
    <span className="inline-flex items-center rounded-[var(--sf-radius)] border border-black/10">
      <button type="button" aria-label={tr("Less", "কম")} className="grid h-9 w-9 place-items-center disabled:opacity-30" disabled={value <= 1} onClick={() => onChange(value - 1)}><Icon name="minus" size={14} /></button>
      <span className="w-8 text-center text-[0.9em] font-semibold tabular-nums" aria-live="polite">{num(value)}</span>
      <button type="button" aria-label={tr("More", "বেশি")} className="grid h-9 w-9 place-items-center disabled:opacity-30" disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" size={14} /></button>
    </span>
  );
}

export function IssueNote({ issue, max }: { issue: CartIssue | null; max: number }) {
  const { tr, num } = useLocale();
  if (!issue) return null;
  return <span className="block text-[0.8em] font-semibold text-[var(--sf-accent-ink)]">{issue === "unavailable" ? tr("No longer available: remove it to continue", "আর পাওয়া যাচ্ছে না: সরিয়ে দিন") : issue === "reduced" ? tr(`Only ${max} left: quantity lowered`, `মাত্র ${num(max)}টি আছে: পরিমাণ কমানো হয়েছে`) : tr("The price has changed", "দাম বদলেছে")}</span>;
}

export function EmptyBox({ icon, title, text, action }: { icon: string; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-[var(--sf-radius)] bg-white p-10 text-center text-black">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[color-mix(in_srgb,var(--sf-primary)_10%,white)] text-[var(--sf-primary)]"><Icon name={icon} size={24} /></span>
      <h1 className="mt-4 text-[1.2em] font-bold">{title}</h1>
      {text && <p className="mx-auto mt-1 max-w-sm text-[0.9em] text-neutral-600">{text}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
export function NotFound() {
  const { tr } = useLocale();
  return <Shell narrow><EmptyBox icon="search" title={tr("Page not found", "পাতা পাওয়া যায়নি")} action={<A to="" className={btn}>{tr("Go to the home page", "হোমে যান")}</A>} /></Shell>;
}
/** A category and everything that has something to buy, in the shop's order. */
export const usedCategories = (i: StoreInfo) => i.categories.filter(c => c.used);
