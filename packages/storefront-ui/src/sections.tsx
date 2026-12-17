"use client";
// One component per section type of a home page (docs/phase-F §3.2): settings in, markup out. Shops' websites, the demo
// and the theme editor's preview all draw exactly these.
import { useEffect, useState } from "react";
import type { PublicProduct } from "@devengine/contracts/storefront";
import { emptySection } from "@devengine/core/looks";
import type { SectionInstance } from "@devengine/core/storefront";
import { CodeEntry, useCode } from "./code";
import { Enquiry, Faq, Features, Gallery, Listings, Marquee, Menu, Pricing, Stats, Steps, Visit } from "./blocks";
import Hero, { Art } from "./hero";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { A, ProductCard, waLink } from "./parts";
import { Title, Wrap, arr, numOf, str, useBi, type S } from "./settings";
import { useStore } from "./store";

const DAY = 86_400_000, DHAKA = 6 * 3_600_000;

type Props = { s: SectionInstance; /** what the shop's server chose for this section */ products?: PublicProduct[]; /** the top of the page */ first?: boolean };
/** A section the shop hasn't filled in yet is left out. Only the editor's preview shows what it could look like, and says so. */
export function Section({ s, ...rest }: Props) {
  const { samples } = useStore(), { tr } = useLocale();
  if (s.hidden) return null;
  const empty = emptySection(s) || (s.type === "menu" && !rest.products?.length && !!samples);
  if (!empty) return <One s={s} {...rest} />;
  const example = samples?.(s);
  return example ? (
    <div className="relative">
      <One s={{ ...s, settings: { ...s.settings, ...example } }} {...rest} />
      <span className="absolute right-3 top-3 z-10 rounded-full bg-black px-3 py-1 text-[12px] font-semibold text-white">{tr("Example. Not on your website until you add your own.", "উদাহরণ। নিজেরটি না দেওয়া পর্যন্ত ওয়েবসাইটে দেখাবে না।")}</span>
    </div>
  ) : null;
}

function One({ s, products = [], first }: Props) {
  switch (s.type) {
    case "announcement": return <Announcement s={s.settings} />;
    case "hero": return <Hero s={s.settings} first={first} />;
    case "categories": return <Categories s={s.settings} />;
    case "products": return <Products s={s.settings} list={products} first={first} />;
    case "flash_sale": return <FlashSale s={s.settings} list={products} />;
    case "brands": return <Brands s={s.settings} />;
    case "image_text": return <ImageText s={s.settings} />;
    case "testimonials": return <Testimonials s={s.settings} />;
    case "trust": return <Trust s={s.settings} />;
    case "whatsapp": return <WhatsApp s={s.settings} />;
    case "newsletter": return <Newsletter s={s.settings} />;
    case "features": return <Features s={s.settings} />;
    case "listings": return <Listings s={s.settings} />;
    case "gallery": return <Gallery s={s.settings} />;
    case "stats": return <Stats s={s.settings} />;
    case "steps": return <Steps s={s.settings} />;
    case "pricing": return <Pricing s={s.settings} />;
    case "faq": return <Faq s={s.settings} />;
    case "menu": return <Menu s={s.settings} list={products} />;
    case "enquiry": return <Enquiry s={s.settings} />;
    case "visit": return <Visit s={s.settings} />;
    case "marquee": return <Marquee s={s.settings} />;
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

function Categories({ s }: { s: S }) {
  const { info } = useStore();
  const { bn } = useLocale();
  const bi = useBi();
  const ids = arr<string>(s, "ids");
  const cats = info.categories.filter(c => (ids.length ? ids.includes(c.id) : c.used));
  if (!cats.length) return null;
  const circle = str(s, "style") === "circle";
  const cols = numOf(s, "columns", 4);
  return (
    <Wrap>
      <Title>{bi(s, "title")}</Title>
      <div className={`sf-in grid gap-3 grid-cols-2 sm:grid-cols-3 ${cols >= 6 ? "lg:grid-cols-6" : cols === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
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

function Products({ s, list, first }: { s: S; list: PublicProduct[]; first?: boolean }) {
  const { info: { theme } } = useStore();
  const { tr } = useLocale();
  const bi = useBi();
  if (!list.length) return null;
  const to = str(s, "source") === "category" && str(s, "categoryId") ? `c/${str(s, "categoryId")}` : `products${str(s, "source") === "new" ? "?sort=new" : ""}`;
  const cards = list.map((p, i) => <ProductCard key={p.id} p={p} first={first && i < 2} showAdd={s.showAdd !== false} specs={["gadget", "care", "volt"].includes(theme.themeKey)} />);
  return (
    <Wrap>
      <Title action={<A to={to} className="shrink-0 whitespace-nowrap text-[0.85em] font-semibold text-[var(--sf-primary)] hover:underline">{tr("View all", "সব দেখুন")} →</A>}>{bi(s, "title")}</Title>
      {str(s, "layout") === "rail" ? <div className="sf-in"><div className="sf-rail" tabIndex={0} role="group" aria-label={bi(s, "title")}>{cards}</div></div>
        : <div className={`sf-in grid gap-3 sm:gap-4 grid-cols-2 sm:grid-cols-3 ${["bazaar", "mart", "shobuj"].includes(theme.themeKey) ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>{cards}</div>}
    </Wrap>
  );
}

function FlashSale({ s, list }: { s: S; list: PublicProduct[] }) {
  const { tr, num } = useLocale();
  const bi = useBi();
  const endsAt = str(s, "endsAt");
  const [left, setLeft] = useState<number | null>(null); // the clock starts on the customer's device: the page may have been drawn a while ago
  useEffect(() => {
    const end = endsAt ? Date.parse(endsAt) : (Math.floor((Date.now() + DHAKA) / DAY) + 1) * DAY - DHAKA; // empty: midnight in Dhaka
    const tick = () => setLeft(end - Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [endsAt]);
  if (!list.length || (left !== null && left <= 0)) return null;
  const n = left ?? 0, clock = [Math.floor(n / 3600000), Math.floor((n % 3600000) / 60000), Math.floor((n % 60000) / 1000)];
  return (
    <Wrap>
      <div className="rounded-[calc(var(--sf-radius)*1.5)] bg-[color-mix(in_srgb,var(--sf-accent)_12%,white)] p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-[1.35em] font-bold"><Icon name="zap" size={20} className="text-[var(--sf-accent-ink)]" />{bi(s, "title")}</h2>
          <span className="flex items-center gap-1.5 text-[0.85em] font-semibold">{tr("Ends in", "শেষ হবে")}{clock.map((x, i) => <span key={i} className="rounded bg-[var(--sf-text)] px-1.5 py-0.5 font-mono tabular-nums text-white">{left === null ? "--" : num(x).padStart(2, num(0))}</span>)}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{list.map(p => <ProductCard key={p.id} p={p} />)}</div>
      </div>
    </Wrap>
  );
}

function Brands({ s }: { s: S }) {
  const { info, go } = useStore();
  const bi = useBi();
  const ids = arr<string>(s, "ids");
  const brands = info.brands.filter(b => (ids.length ? ids.includes(b.id) : b.used));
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
  const right = str(s, "layout") === "right", art = str(s, "art");
  return (
    <Wrap>
      <div className={`sf-in grid items-center gap-6 overflow-clip rounded-[calc(var(--sf-radius)*1.5)] bg-white md:grid-cols-2 ${right ? "md:[&>*:first-child]:order-2" : ""}`}>
        <div className="aspect-[4/3] overflow-clip bg-[color-mix(in_srgb,var(--sf-primary)_10%,white)]">{str(s, "image") && <img src={str(s, "image")} alt="" loading="lazy" className="sf-shift h-full w-full object-cover" />}{!str(s, "image") && art && <Art name={art} className="h-full w-full p-6" />}</div>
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
      <div className="sf-group grid gap-3 sm:grid-cols-3">{quotes.map((q, i) => <figure key={i} className="sf-in sf-card rounded-[var(--sf-radius)] border border-black/5 bg-white p-5"><div className="text-[var(--sf-accent-ink)]">★★★★★</div><blockquote className="mt-2 text-[0.92em] leading-relaxed">“{q.text}”</blockquote><figcaption className="mt-3 text-[0.8em] font-semibold text-neutral-600">{q.name}</figcaption></figure>)}</div>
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
      <div className="sf-in grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map(k => { const t = TRUST[k]; return <div key={k} className="sf-card flex items-center gap-3 rounded-[var(--sf-radius)] border border-black/5 bg-white p-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--sf-primary)_10%,white)] text-[var(--sf-primary)]"><Icon name={t.icon} size={18} /></span><span><span className="block text-[0.88em] font-semibold">{tr(t.en, t.bn)}</span><span className="block text-[0.75em] text-neutral-600">{tr(t.subEn, t.subBn)}</span></span></div>; })}
      </div>
    </Wrap>
  );
}

function WhatsApp({ s }: { s: S }) {
  const { info } = useStore();
  const { tr } = useLocale();
  const bi = useBi();
  const wa = info.settings.whatsapp;
  if (!wa) return null;
  return (
    <Wrap>
      <div className="flex flex-col items-start justify-between gap-4 rounded-[calc(var(--sf-radius)*1.5)] bg-[#e9fbe9] p-6 sm:flex-row sm:items-center">
        <div><h2 className="text-[1.25em] font-bold">{bi(s, "heading")}</h2><p className="mt-1 text-[0.9em] text-neutral-600">{bi(s, "text")}</p></div>
        <a href={waLink(wa, str(s, "message"))} target="_blank" rel="noreferrer" className="rounded-full bg-[#25d366] px-5 py-3 text-[0.9em] font-semibold text-black">{tr("Chat on WhatsApp", "হোয়াটসঅ্যাপে লিখুন")}</a>
      </div>
    </Wrap>
  );
}

function Newsletter({ s }: { s: S }) {
  const { tr } = useLocale();
  const bi = useBi();
  const code = useCode("subscribe");
  const [phone, setPhone] = useState("");
  const [done, setDone] = useState(false);
  return (
    <Wrap>
      <div className="rounded-[calc(var(--sf-radius)*1.5)] bg-[var(--sf-primary)] p-6 text-white sm:p-10">
        <h2 className="text-[1.35em] font-bold">{bi(s, "heading")}</h2>
        <p className="mt-1 text-[0.9em] text-white/75">{bi(s, "text")}</p>
        {done ? <p role="status" className="mt-4 font-semibold">{tr("Thanks! You're on the list.", "ধন্যবাদ! আপনি তালিকায় আছেন।")}</p> : code.sentTo ? (
          <div className="mt-4 max-w-md rounded-[var(--sf-radius)] bg-white p-4 text-black"><CodeEntry code={code} onDone={() => setDone(true)} action={tr("Join", "যোগ দিন")} /></div>
        ) : (
          <form className="mt-4 flex max-w-md gap-2" onSubmit={e => { e.preventDefault(); void code.send(phone); }}>
            <input value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" aria-label={tr("Mobile number", "মোবাইল নম্বর")} placeholder="01XXXXXXXXX" className="min-w-0 flex-1 rounded-[var(--sf-radius)] bg-white px-3 py-2.5 text-[0.9em] text-black outline-none" />
            <button disabled={code.busy} className="rounded-[var(--sf-radius)] bg-[var(--sf-accent)] px-4 py-2.5 text-[0.9em] font-semibold disabled:opacity-60">{tr("Join", "যোগ দিন")}</button>
          </form>
        )}
        {code.widget}
      </div>
    </Wrap>
  );
}
