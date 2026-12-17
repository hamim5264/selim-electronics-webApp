"use client";
// A page that sells one product, with the order form on it. Adverts send people here.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SalesPagePublic } from "@devengine/contracts/sales-pages";
import { timeLeft, videoEmbed } from "@devengine/core/growth";
import { OrderForm, useClosed } from "./checkout";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { EmptyBox, Label, Price, ProductImage, QtyStepper, Shell, StockBadge, btn, nameOf } from "./parts";
import { ReviewsBlock } from "./reviews";
import { useStore, type CartView } from "./store";

const H2 = ({ children }: { children: React.ReactNode }) => <h2 className="text-[1.3em] font-bold">{children}</h2>;

export function SalesPage({ page }: { page: SalesPagePublic }) {
  const { product: p, doc: d } = page;
  const { event, preview } = useStore();
  const { tr, bn, money } = useLocale();
  const closed = useClosed();
  const vars = p.variants;
  const [pick, setPick] = useState<Record<string, string>>(() => (vars.find(v => v.stock.state !== "out") ?? vars[0])?.attributes ?? {});
  const [qty, setQty] = useState(1);
  useEffect(() => { event({ name: "view_item", id: p.id, title: p.nameEn, value: p.price.min, group: p.hasVariants }); }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const variant = vars.find(v => Object.entries(pick).every(([k, x]) => v.attributes[k] === x)) ?? null;
  const sell = p.hasVariants ? variant && { id: variant.id, price: variant.price, mrp: variant.mrp, max: variant.max, stock: variant.stock } : { id: p.id, price: p.price.min, mrp: p.price.mrp, max: p.maxQty, stock: p.stock };
  const max = sell?.max ?? 0, n = Math.min(qty, Math.max(1, max)), can = !!sell && sell.stock.state !== "out";
  const lines = useMemo<CartView[]>(() => (sell && can ? [{ item: { productId: sell.id, qty: n, price: sell.price }, product: { slug: p.slug, nameEn: p.nameEn, nameBn: p.nameBn, img: p.img, attributes: variant?.attributes ?? null }, unitPrice: sell.price, qty: n, max, issue: null }] : []), [sell?.id, sell?.price, n, max, can]); // eslint-disable-line react-hooks/exhaustive-deps
  const recheck = useCallback(() => window.location.reload(), []); // the price on this page is old: only a new page has the right one
  const name = nameOf(p, bn), photos = d.photos, embed = d.video ? videoEmbed(d.video) : null, order = d.button || tr("Order now", "এখনই অর্ডার করুন");
  const toForm = () => document.getElementById("order")?.scrollIntoView({ behavior: "smooth" });
  return (
    <Shell>
      <div className="mx-auto max-w-[820px] space-y-8 pb-16 sm:pb-0">
        <header className="space-y-3 text-center">
          {d.badge && <span className="inline-block rounded-full bg-[var(--sf-primary)] px-3 py-1 text-[0.8em] font-semibold text-white">{d.badge}</span>}
          <h1 className="text-[1.8em] font-bold leading-tight tracking-tight">{d.headline || name}</h1>
          {d.subline && <p className="text-[1.05em] text-neutral-700">{d.subline}</p>}
          <div className="flex flex-wrap items-baseline justify-center gap-3 text-[1.2em]">{sell ? <Price p={{ price: { min: sell.price, max: sell.price, mrp: sell.mrp } }} /> : <Price p={p} />}</div>
          <Timer text={d.offer.text} endsAt={d.offer.endsAt} />
          <button className={btn} onClick={toForm}>{order}</button>
        </header>
        <Photos photos={photos.length ? photos : null} img={p.img} name={name} />
        {embed && !preview && <div className="aspect-video overflow-hidden rounded-[var(--sf-radius)] bg-black"><iframe src={embed} title={tr("Video", "ভিডিও")} loading="lazy" className="h-full w-full border-0" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>}
        {d.benefits.length > 0 && <section className="space-y-3"><H2>{tr("Why people choose it", "কেন নেবেন")}</H2><ul className="grid gap-2 sm:grid-cols-2">{d.benefits.map((b, i) => <li key={i} className="flex gap-2 rounded-[var(--sf-radius)] bg-white p-3 text-[0.92em] text-black"><Icon name="checkCircle" size={18} className="mt-0.5 shrink-0 text-[var(--sf-primary)]" />{b}</li>)}</ul></section>}
        {d.body && <p className="whitespace-pre-line leading-relaxed text-neutral-700">{d.body}</p>}
        {d.quotes.length > 0 && <section className="space-y-3"><H2>{tr("What customers told us", "ক্রেতারা যা বলেছেন")}</H2><p className="!mt-1 text-[0.82em] text-neutral-600">{tr("Written down by the shop.", "দোকানের লেখা।")}</p><ul className="grid gap-3 sm:grid-cols-2">{d.quotes.map((q, i) => <li key={i} className="rounded-[var(--sf-radius)] bg-white p-4 text-[0.92em] text-black"><p className="whitespace-pre-line">{q.text}</p><p className="mt-2 font-semibold">{q.name}</p></li>)}</ul></section>}
        {!!p.reviews?.count && <ReviewsBlock r={p.reviews} />}
        {d.faq.length > 0 && <section className="space-y-3"><H2>{tr("Questions", "প্রশ্ন")}</H2>{d.faq.map((f, i) => <details key={i} className="rounded-[var(--sf-radius)] bg-white p-4 text-black"><summary className="cursor-pointer font-semibold">{f.q}</summary><p className="mt-2 whitespace-pre-line text-[0.92em] text-neutral-700">{f.a}</p></details>)}</section>}
      </div>
      <section id="order" className="mx-auto mt-10 max-w-[1040px] scroll-mt-20 space-y-5">
        <H2>{order}</H2>
        {closed ?? (
          <>
            <div className="flex flex-wrap items-start gap-4 rounded-[var(--sf-radius)] bg-white p-5 text-black">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-[var(--sf-radius)]"><ProductImage img={variant?.img ?? p.img} name={name} sizes="80px" /></div>
              <div className="min-w-0 flex-1 space-y-3">
                <div><b>{name}</b>{sell && <span className="block">{money(sell.price)}</span>}<StockBadge {...(sell?.stock ?? { state: "out", left: null })} /></div>
                {p.options.map(o => <div key={o.name} role="group" aria-label={o.name}><Label>{o.name}</Label><div className="flex flex-wrap gap-2">{o.values.map(v => <button key={v} type="button" aria-pressed={pick[o.name] === v} onClick={() => setPick({ ...pick, [o.name]: v })} className={`rounded-[var(--sf-radius)] border px-3.5 py-2 text-[0.88em] font-medium ${pick[o.name] === v ? "border-[var(--sf-primary)] bg-[var(--sf-primary)] text-white" : "border-black/15 bg-white text-black"}`}>{v}</button>)}</div></div>)}
                {can && <QtyStepper value={n} max={max} onChange={setQty} />}
              </div>
            </div>
            {can ? <OrderForm lines={lines} recheck={recheck} page={page.slug} button={d.button} />
              : <EmptyBox icon="x" title={p.hasVariants && !variant ? tr("That combination isn't available", "এই কম্বিনেশন পাওয়া যায় না") : tr("Sold out for now", "আপাতত শেষ")} text={p.hasVariants ? tr("Choose another one above.", "উপরে অন্যটি বাছুন।") : undefined} />}
          </>
        )}
        {d.note && <p className="text-center text-[0.85em] text-neutral-600">{d.note}</p>}
      </section>
    </Shell>
  );
}

function Photos({ photos, img, name }: { photos: string[] | null; img: { md: string; lg: string } | null; name: string }) {
  const [at, setAt] = useState(0);
  const { tr, num } = useLocale();
  const main = photos ? { md: photos[at], lg: photos[at] } : img;
  return (
    <div>
      <div className="mx-auto aspect-square max-w-[620px] overflow-hidden rounded-[calc(var(--sf-radius)*1.5)] bg-white"><ProductImage key={main?.md} img={main} name={name} sizes="(min-width: 768px) 620px, 92vw" first /></div>
      {photos && photos.length > 1 && <div className="mt-3 flex justify-center gap-2 overflow-x-auto">{photos.map((x, i) => <button key={x} type="button" aria-label={tr(`Picture ${i + 1}`, `ছবি ${num(i + 1)}`)} aria-pressed={i === at} onClick={() => setAt(i)} className={`h-16 w-16 shrink-0 overflow-hidden rounded-[var(--sf-radius)] border-2 ${i === at ? "border-[var(--sf-primary)]" : "border-transparent"}`}><ProductImage img={{ md: x, lg: x }} name="" sizes="64px" /></button>)}</div>}
    </div>
  );
}

/** Counts down to a real end, then goes away for good. Nothing is shown before the browser knows the time. */
function Timer({ text, endsAt }: { text: string; endsAt: string | null }) {
  const { tr, num } = useLocale();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!endsAt) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [endsAt]);
  if (!endsAt) return text ? <p className="font-semibold text-[var(--sf-accent-ink)]">{text}</p> : null;
  const left = now === null ? null : timeLeft(endsAt, now);
  if (!left) return null;
  const cells: [number, string][] = [[left.d, tr("days", "দিন")], [left.h, tr("hours", "ঘণ্টা")], [left.m, tr("min", "মিনিট")], [left.s, tr("sec", "সেকেন্ড")]];
  return (
    <div className="space-y-2">
      {text && <p className="font-semibold text-[var(--sf-accent-ink)]">{text}</p>}
      <div role="timer" aria-label={tr("Time left", "বাকি সময়")} className="flex justify-center gap-2">{cells.map(([v, l]) => <span key={l} className="min-w-14 rounded-[var(--sf-radius)] bg-white px-2 py-1.5 text-black"><b className="block text-[1.2em] tabular-nums">{num(v)}</b><span className="text-[0.72em] text-neutral-600">{l}</span></span>)}</div>
    </div>
  );
}
