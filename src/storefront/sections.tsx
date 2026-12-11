// One component per section type (docs/phase-F §3.2). Pure: settings in, markup out. The live store and the theme
// editor's preview render exactly these.
import { useEffect, useState } from "react";
import { mockNow } from "../data/mock/store";
import { bestSellers, priceRange, visibleProducts } from "../data/shop/storefront";
import type { Product, SectionInstance } from "../data/shop/types";
import { useLocale } from "../i18n";
import Icon from "../ui/Icon";
import { A, ProductCard } from "./components";
import { useStore } from "./context";

type S = Record<string, unknown>;
const str = (s: S, k: string) => (typeof s[k] === "string" ? (s[k] as string) : "");
const arr = <T,>(s: S, k: string) => (Array.isArray(s[k]) ? (s[k] as T[]) : []);
const numOf = (s: S, k: string, d: number) => (typeof s[k] === "number" ? (s[k] as number) : d);
function useBi() {
  const { bn } = useLocale();
  return (s: S, k: string) => (bn && str(s, `${k}Bn`) ? str(s, `${k}Bn`) : str(s, k));
}
const Wrap = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <section className={`mx-auto max-w-[1240px] px-4 py-6 sm:py-8 ${className}`}>{children}</section>;
const Title = ({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) => (
  <div className="mb-4 flex items-end justify-between gap-3"><h2 className="text-[1.35em] font-bold tracking-tight">{children}</h2>{action}</div>
);

export function Section({ s }: { s: SectionInstance }) {
  if (s.hidden) return null;
  switch (s.type) {
    case "announcement": return <Announcement s={s.settings} />;
    case "hero": return <Hero s={s.settings} />;
    case "categories": return <Categories s={s.settings} />;
    case "products": return <Products s={s.settings} />;
    case "flash_sale": return <FlashSale s={s.settings} />;
    case "brands": return <Brands s={s.settings} />;
    case "image_text": return <ImageText s={s.settings} />;
    case "testimonials": return <Testimonials s={s.settings} />;
    case "trust": return <Trust s={s.settings} />;
    case "whatsapp": return <WhatsApp s={s.settings} />;
    case "newsletter": return <Newsletter s={s.settings} />;
  }
}

function Announcement({ s }: { s: S }) {
  const { tr } = useLocale();
  const bi = useBi();
  const [shut, setShut] = useState(false);
  if (shut || !bi(s, "text")) return null;
  const body = <span>{bi(s, "text")}</span>;
  return (
    <div className="relative px-10 py-2 text-center text-[0.8em] font-medium" style={{ background: str(s, "bg") || "#000", color: str(s, "fg") || "#fff" }}>
      {str(s, "link") ? <A to={str(s, "link")} className="underline-offset-2 hover:underline">{body}</A> : body}
      <button aria-label={tr("Close", "বন্ধ করুন")} onClick={() => setShut(true)} className="absolute right-3 top-1/2 -translate-y-1/2 opacity-70"><Icon name="x" size={14} /></button>
    </div>
  );
}

function Hero({ s }: { s: S }) {
  const bi = useBi();
  const dark = s.dark !== false;
  const img = str(s, "image");
  return (
    <section className="mx-auto max-w-[1240px] px-4 pt-4 sm:pt-6">
      <div className={`relative overflow-hidden rounded-[calc(var(--sf-radius)*1.5)] ${dark ? "bg-[var(--sf-primary)] text-white" : "bg-[color-mix(in_srgb,var(--sf-accent)_10%,white)]"}`}>
        {img && <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        {img && <span className="absolute inset-0 bg-black" style={{ opacity: numOf(s, "overlay", 40) / 100 }} />}
        {!img && dark && <span className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[var(--sf-accent)] opacity-30 blur-3xl" />}
        <div className="relative max-w-2xl px-6 py-12 sm:px-12 sm:py-20">
          <h1 className="text-[clamp(1.9em,5vw,3.4em)] font-black leading-[1.05] tracking-tight">{bi(s, "heading")}</h1>
          {bi(s, "sub") && <p className={`mt-4 max-w-lg text-[1.02em] leading-relaxed ${dark || img ? "text-white/80" : "text-neutral-600"}`}>{bi(s, "sub")}</p>}
          {bi(s, "button") && <A to={str(s, "href") || "products"} className={`sf-btn mt-7 inline-block rounded-[var(--sf-radius)] px-6 py-3 text-[0.95em] font-semibold ${dark || img ? "bg-white text-black" : "bg-[var(--sf-primary)] text-white"}`}>{bi(s, "button")}</A>}
        </div>
      </div>
    </section>
  );
}

function Categories({ s }: { s: S }) {
  const { db } = useStore();
  const { bn } = useLocale();
  const bi = useBi();
  const ids = arr<string>(s, "ids");
  const used = new Set(visibleProducts(db).map(p => p.categoryId));
  const cats = db.categories.filter(c => !c.archivedAt && (ids.length ? ids.includes(c.id) : used.has(c.id))).sort((a, b) => a.sort - b.sort);
  if (!cats.length) return null;
  const circle = str(s, "style") === "circle";
  const cols = numOf(s, "columns", 4);
  return (
    <Wrap>
      <Title>{bi(s, "title")}</Title>
      <div className={`grid gap-3 grid-cols-2 sm:grid-cols-3 ${cols >= 6 ? "lg:grid-cols-6" : cols === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        {cats.map(c => (
          <A key={c.id} to={`c/${c.id}`} className={circle ? "flex flex-col items-center gap-2 text-center" : "sf-card flex items-center gap-3 rounded-[var(--sf-radius)] border border-black/5 bg-white p-4 hover:border-[var(--sf-primary)]"}>
            <span className={`grid shrink-0 place-items-center bg-[color-mix(in_srgb,var(--sf-primary)_10%,white)] text-[var(--sf-primary)] ${circle ? "h-20 w-20 rounded-full" : "h-11 w-11 rounded-[var(--sf-radius)]"}`}><Icon name={c.icon || "tag"} size={circle ? 28 : 20} /></span>
            <span className="text-[0.9em] font-semibold">{bn ? c.nameBn : c.nameEn}</span>
          </A>
        ))}
      </div>
    </Wrap>
  );
}

export function pickProducts(db: ReturnType<typeof useStore>["db"], s: S): Product[] {
  const all = visibleProducts(db);
  const count = numOf(s, "count", 8);
  const src = str(s, "source");
  if (src === "manual") return arr<string>(s, "ids").map(id => all.find(p => p.id === id)).filter(Boolean).slice(0, count) as Product[];
  if (src === "category") return all.filter(p => p.categoryId === str(s, "categoryId")).slice(0, count);
  if (src === "new") return [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.sku.localeCompare(a.sku)).slice(0, count);
  if (src === "best") { const m = bestSellers(db, mockNow()); return [...all].sort((a, b) => (m.get(b.id) ?? 0) - (m.get(a.id) ?? 0)).slice(0, count); }
  // featured: discounted first, then the best sellers
  const m = bestSellers(db, mockNow());
  return [...all].sort((a, b) => Number(!!priceRange(db, b).mrp) - Number(!!priceRange(db, a).mrp) || (m.get(b.id) ?? 0) - (m.get(a.id) ?? 0)).slice(0, count);
}

function Products({ s }: { s: S }) {
  const { db, theme } = useStore();
  const { tr } = useLocale();
  const bi = useBi();
  const list = pickProducts(db, s);
  if (!list.length) return null;
  const to = str(s, "source") === "category" && str(s, "categoryId") ? `c/${str(s, "categoryId")}` : `products${str(s, "source") === "new" ? "?sort=new" : ""}`;
  return (
    <Wrap>
      <Title action={<A to={to} className="text-[0.85em] font-semibold text-[var(--sf-primary)] hover:underline">{tr("View all", "সব দেখুন")} →</A>}>{bi(s, "title")}</Title>
      <div className={`grid gap-3 sm:gap-4 grid-cols-2 sm:grid-cols-3 ${["bazaar", "mart"].includes(theme.themeKey) ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        {list.map(p => <ProductCard key={p.id} p={p} showAdd={s.showAdd !== false} specs={["gadget", "care"].includes(theme.themeKey)} />)}
      </div>
    </Wrap>
  );
}

function FlashSale({ s }: { s: S }) {
  const { db } = useStore();
  const { tr, num } = useLocale();
  const bi = useBi();
  const end = str(s, "endsAt") ? new Date(str(s, "endsAt")) : (() => { const d = new Date(mockNow()); d.setHours(23, 59, 59, 0); return d; })();
  const [left, setLeft] = useState(() => end.getTime() - Date.now());
  useEffect(() => { const t = setInterval(() => setLeft(end.getTime() - Date.now()), 1000); return () => clearInterval(t); }, [end]);
  const list = visibleProducts(db).filter(p => priceRange(db, p).mrp).slice(0, numOf(s, "count", 4));
  if (!list.length || left <= 0) return null;
  const h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000), sec = Math.floor((left % 60000) / 1000);
  return (
    <Wrap>
      <div className="rounded-[calc(var(--sf-radius)*1.5)] bg-[color-mix(in_srgb,var(--sf-accent)_12%,white)] p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-[1.35em] font-bold"><Icon name="zap" size={20} className="text-[var(--sf-accent-ink)]" />{bi(s, "title")}</h2>
          <span className="flex items-center gap-1.5 text-[0.85em] font-semibold">{tr("Ends in", "শেষ হবে")}{[h, m, sec].map((x, i) => <span key={i} className="rounded bg-[var(--sf-text)] px-1.5 py-0.5 font-mono tabular-nums text-white">{num(x).padStart(2, "0")}</span>)}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{list.map(p => <ProductCard key={p.id} p={p} />)}</div>
      </div>
    </Wrap>
  );
}

function Brands({ s }: { s: S }) {
  const { db, go } = useStore();
  const bi = useBi();
  const ids = arr<string>(s, "ids");
  const used = new Set(visibleProducts(db).map(p => p.brandId));
  const brands = db.brands.filter(b => (ids.length ? ids.includes(b.id) : used.has(b.id)));
  if (!brands.length) return null;
  return (
    <Wrap>
      <Title>{bi(s, "title")}</Title>
      <div className="flex flex-wrap gap-2">{brands.map(b => <button key={b.id} onClick={() => go(`products?brand=${b.id}`)} className="sf-btn rounded-full border border-black/10 bg-white px-4 py-2 text-[0.88em] font-semibold hover:border-[var(--sf-primary)]">{b.name}</button>)}</div>
    </Wrap>
  );
}

function ImageText({ s }: { s: S }) {
  const bi = useBi();
  const right = str(s, "layout") === "right";
  return (
    <Wrap>
      <div className={`grid items-center gap-6 overflow-hidden rounded-[calc(var(--sf-radius)*1.5)] bg-white md:grid-cols-2 ${right ? "md:[&>*:first-child]:order-2" : ""}`}>
        <div className="aspect-[4/3] bg-[color-mix(in_srgb,var(--sf-primary)_10%,white)]">{str(s, "image") && <img src={str(s, "image")} alt="" loading="lazy" className="h-full w-full object-cover" />}</div>
        <div className="p-6 sm:p-10"><h2 className="text-[1.5em] font-bold tracking-tight">{bi(s, "heading")}</h2><p className="mt-3 leading-relaxed text-neutral-600">{bi(s, "text")}</p></div>
      </div>
    </Wrap>
  );
}

function Testimonials({ s }: { s: S }) {
  const bi = useBi();
  const quotes = arr<{ name: string; text: string }>(s, "quotes").filter(q => q.text);
  if (!quotes.length) return null;
  return (
    <Wrap>
      <Title>{bi(s, "title")}</Title>
      <div className="grid gap-3 sm:grid-cols-3">{quotes.map((q, i) => <figure key={i} className="sf-card rounded-[var(--sf-radius)] border border-black/5 bg-white p-5"><div className="text-[var(--sf-accent-ink)]">★★★★★</div><blockquote className="mt-2 text-[0.92em] leading-relaxed">“{q.text}”</blockquote><figcaption className="mt-3 text-[0.8em] font-semibold text-neutral-500">{q.name}</figcaption></figure>)}</div>
    </Wrap>
  );
}

const TRUST: Record<string, { icon: string; en: string; bn: string; subEn: string; subBn: string }> = {
  cod: { icon: "banknote", en: "Cash on delivery", bn: "ক্যাশ অন ডেলিভারি", subEn: "Pay when it arrives", subBn: "পণ্য হাতে পেয়ে টাকা দিন" },
  delivery: { icon: "truck", en: "Fast delivery", bn: "দ্রুত ডেলিভারি", subEn: "1–2 days in Dhaka", subBn: "ঢাকায় ১–২ দিনে" },
  warranty: { icon: "shield", en: "Genuine products", bn: "আসল পণ্য", subEn: "With official warranty", subBn: "অফিসিয়াল ওয়ারেন্টিসহ" },
  returns: { icon: "rotateCcw", en: "Easy returns", bn: "সহজ ফেরত", subEn: "Within 7 days", subBn: "৭ দিনের মধ্যে" },
};
function Trust({ s }: { s: S }) {
  const { tr } = useLocale();
  const items = arr<string>(s, "items").filter(k => TRUST[k]);
  return (
    <Wrap>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map(k => { const t = TRUST[k]; return <div key={k} className="sf-card flex items-center gap-3 rounded-[var(--sf-radius)] border border-black/5 bg-white p-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--sf-primary)_10%,white)] text-[var(--sf-primary)]"><Icon name={t.icon} size={18} /></span><span><span className="block text-[0.88em] font-semibold">{tr(t.en, t.bn)}</span><span className="block text-[0.75em] text-neutral-500">{tr(t.subEn, t.subBn)}</span></span></div>; })}
      </div>
    </Wrap>
  );
}

function WhatsApp({ s }: { s: S }) {
  const { db } = useStore();
  const { tr } = useLocale();
  const bi = useBi();
  const wa = db.store.settings.whatsapp;
  if (!wa) return null;
  return (
    <Wrap>
      <div className="flex flex-col items-start justify-between gap-4 rounded-[calc(var(--sf-radius)*1.5)] bg-[#e9fbe9] p-6 sm:flex-row sm:items-center">
        <div><h2 className="text-[1.25em] font-bold">{bi(s, "heading")}</h2><p className="mt-1 text-[0.9em] text-neutral-600">{bi(s, "text")}</p></div>
        <a href={`https://wa.me/88${wa}?text=${encodeURIComponent(str(s, "message"))}`} target="_blank" rel="noreferrer" className="rounded-full bg-[#25d366] px-5 py-3 text-[0.9em] font-semibold text-black">{tr("Chat on WhatsApp", "হোয়াটসঅ্যাপে লিখুন")}</a>
      </div>
    </Wrap>
  );
}

function Newsletter({ s }: { s: S }) {
  const { tr } = useLocale();
  const bi = useBi();
  const [done, setDone] = useState(false);
  const [phone, setPhone] = useState("");
  return (
    <Wrap>
      <div className="rounded-[calc(var(--sf-radius)*1.5)] bg-[var(--sf-primary)] p-6 text-white sm:p-10">
        <h2 className="text-[1.35em] font-bold">{bi(s, "heading")}</h2>
        <p className="mt-1 text-[0.9em] text-white/75">{bi(s, "text")}</p>
        {done ? <p className="mt-4 font-semibold">{tr("Thanks! You're on the list.", "ধন্যবাদ! আপনি তালিকায় আছেন।")}</p> : (
          <form className="mt-4 flex max-w-md gap-2" onSubmit={e => { e.preventDefault(); if (/^01[3-9]\d{8}$/.test(phone.replace(/\D/g, "").slice(-11))) setDone(true); }}>
            <input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" placeholder="01XXXXXXXXX" className="min-w-0 flex-1 rounded-[var(--sf-radius)] px-3 py-2.5 text-[0.9em] text-black outline-none" />
            <button className="rounded-[var(--sf-radius)] bg-[var(--sf-accent)] px-4 py-2.5 text-[0.9em] font-semibold">{tr("Join", "যোগ দিন")}</button>
          </form>
        )}
      </div>
    </Wrap>
  );
}
