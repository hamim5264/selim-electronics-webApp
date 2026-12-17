"use client";
// One product: pictures, options, price, stock and what delivery costs.
import { useEffect, useRef, useState } from "react";
import type { DeliveryQuote, ProductDetail } from "@devengine/contracts/storefront";
import { ALL_DISTRICTS, DISTRICT_BN } from "@devengine/core/address";
import { FIRST_DISTRICT } from "./delivery";
import { Gallery, shotsOf } from "./gallery";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { A, H1, Label, ProductCard, QtyStepper, Shell, StockBadge, btn, btn2, nameOf, waLink } from "./parts";
import { SizeTable } from "./sizeChart";
import { ReviewsBlock, StarLine } from "./reviews";
import { useStore } from "./store";

const DISTRICTS = [...ALL_DISTRICTS].sort();
export function DistrictOptions() {
  const { bn } = useLocale();
  return <>{DISTRICTS.map(d => <option key={d} value={d}>{bn ? DISTRICT_BN[d] ?? d : d}</option>)}</>;
}

/** `delivery`: what it costs to Dhaka, so the first view needs no request of its own. */
export function ProductPage({ p, delivery }: { p: ProductDetail; delivery: DeliveryQuote | null }) {
  const { info, client, preview, addToCart, account, wish, notify, fail, event } = useStore();
  const { tr, bn, money, num } = useLocale();
  const vars = p.variants;
  const start = (vars.find(v => v.stock.state !== "out") ?? vars[0])?.attributes ?? {};
  const [pick, setPick] = useState<Record<string, string>>(start);
  const [qty, setQty] = useState(1);
  const [district, setDistrict] = useState(FIRST_DISTRICT);
  const [ship, setShip] = useState(delivery);
  useEffect(() => { event({ name: "view_item", id: p.id, title: p.nameEn, value: p.price.min, group: p.hasVariants }); }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const variant = vars.length ? vars.find(v => Object.entries(pick).every(([k, x]) => v.attributes[k] === x)) ?? null : null;
  const sell = p.hasVariants ? variant && { id: variant.id, price: variant.price, mrp: variant.mrp, max: variant.max, stock: variant.stock } : { id: p.id, price: p.price.min, mrp: p.price.mrp, max: p.maxQty, stock: p.stock };
  const price = sell?.price ?? p.price.min, mrp = sell?.mrp ?? null, stock = sell?.stock ?? { state: "out" as const, left: null }, max = sell?.max ?? 0;
  useEffect(() => { setQty(q => Math.min(Math.max(1, q), Math.max(1, max))); }, [max]);
  useEffect(() => {
    if (preview || (district === FIRST_DISTRICT && price === p.price.min && delivery)) { setShip(delivery); return; }
    let live = true;
    client.delivery({ district, amount: price }).then(x => { if (live) setShip(x); }, () => { if (live) setShip(null); });
    return () => { live = false; };
  }, [district, price]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = nameOf(p, bn), cat = info.categories.find(c => c.id === p.categoryId), s = info.settings, wa = s.whatsapp;
  const wished = !!account?.wishlist.some(w => w.id === p.id);
  const asked = `${p.nameEn}${variant ? ` (${Object.values(variant.attributes).join(" / ")})` : ""}`;
  const saveWish = () => { if (!account) { notify(tr("Sign in to save items", "সেভ করতে সাইন ইন করুন"), "info"); return; } wish(p, !wished).catch(fail); };
  const shots = shotsOf(p.photos, p.img, vars);
  const [at, setAt] = useState(() => Math.max(0, shots.findIndex(x => x.md === variant?.img?.md)));
  // a colour with its own photo shows it; picking that photo picks the colour
  const own = variant?.img?.md, first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const i = own ? shots.findIndex(x => x.md === own) : -1;
    if (i >= 0) setAt(i);
  }, [own]); // eslint-disable-line react-hooks/exhaustive-deps
  const show = (i: number) => {
    setAt(i);
    const v = own !== shots[i]?.md ? vars.find(x => x.img?.md === shots[i]?.md) : undefined;
    if (v) setPick({ ...v.attributes });
  };
  const guide = useRef<HTMLDialogElement>(null), med = p.medicine;
  const facts = med ? [[tr("Generic", "জেনেরিক"), med.generic], [tr("Strength", "শক্তি"), med.strength], [tr("Form", "ধরন"), med.form], [tr("Made by", "প্রস্তুতকারক"), med.manufacturer]].filter(x => x[1]) : [];
  return (
    <Shell>
      <nav aria-label={tr("You are here", "আপনি এখানে")} className="mb-4 flex flex-wrap gap-1 text-[0.8em] text-neutral-600"><A to="" className="hover:underline">{tr("Home", "হোম")}</A>/{cat ? <A to={`c/${cat.id}`} className="hover:underline">{bn ? cat.nameBn : cat.nameEn}</A> : <A to="products" className="hover:underline">{tr("Products", "পণ্য")}</A>}</nav>
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <Gallery shots={shots} at={Math.min(at, Math.max(0, shots.length - 1))} onAt={show} name={name} />
        </div>
        <div className="min-w-0">
          {p.brand && <div className="text-[0.8em] font-semibold uppercase tracking-wide text-neutral-600">{p.brand}</div>}
          <H1>{name}</H1>
          {!!p.reviews?.count && <StarLine r={p.reviews} />}
          <div className="mt-3 flex flex-wrap items-baseline gap-x-3">
            <span className="text-[1.7em] font-bold">{money(price)}</span>
            {mrp && <><span className="text-neutral-600 line-through">{money(mrp)}</span><span className="text-[0.9em] font-semibold text-[var(--sf-accent-ink)]">−{num(Math.round((1 - price / mrp) * 100))}%</span></>}
          </div>
          <div className="mt-2"><StockBadge {...stock} /></div>
          {p.options.map(o => (
            <div key={o.name} role="group" aria-label={o.name} className="mt-5"><Label>{o.name}</Label>
              <div className="flex flex-wrap gap-2">{o.values.map(v => {
                const has = vars.some(x => x.attributes[o.name] === v && Object.entries(pick).every(([k, y]) => k === o.name || x.attributes[k] === y));
                return <button key={v} aria-pressed={pick[o.name] === v} onClick={() => setPick({ ...pick, [o.name]: v })} className={`rounded-[var(--sf-radius)] border px-3.5 py-2 text-[0.88em] font-medium ${pick[o.name] === v ? "border-[var(--sf-primary)] bg-[var(--sf-primary)] text-white" : "border-black/15 bg-white text-black"} ${has ? "" : "opacity-40 line-through"}`}>{v}</button>;
              })}</div>
            </div>
          ))}
          {p.sizeChart && <>
            <button type="button" onClick={() => guide.current?.showModal()} className="mt-4 inline-flex items-center gap-1.5 text-[0.88em] font-semibold underline underline-offset-4"><Icon name="layers" size={15} />{tr("Size guide", "সাইজ গাইড")}</button>
            <dialog ref={guide} aria-label={tr("Size guide", "সাইজ গাইড")} onClick={e => { if (e.target === guide.current) guide.current?.close(); }} className="m-auto w-[min(92vw,640px)] rounded-2xl bg-white p-0 text-black backdrop:bg-black/50">
              <div className="p-5">
                <div className="mb-3 flex items-center gap-3"><h2 className="min-w-0 flex-1 text-[1.1em] font-bold">{(bn && p.sizeChart.nameBn) || p.sizeChart.name}</h2><button type="button" onClick={() => guide.current?.close()} aria-label={tr("Close", "বন্ধ")} className="grid h-10 w-10 place-items-center rounded-full hover:bg-neutral-100"><Icon name="x" size={18} /></button></div>
                <SizeTable chart={p.sizeChart} bn={bn} />
              </div>
            </dialog>
          </>}
          {p.hasVariants && !variant && <p className="mt-3 text-[0.85em] text-neutral-600">{tr("That combination isn't available.", "এই কম্বিনেশন পাওয়া যায় না।")}</p>}
          {stock.state !== "out" && sell ? (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <QtyStepper value={qty} max={max} onChange={setQty} />
              <button className={`${btn} flex-1`} onClick={() => addToCart({ id: sell.id, price: sell.price, title: p.nameEn }, qty)}>{tr("Add to cart", "কার্টে যোগ করুন")}</button>
            </div>
          ) : wa ? <a className={`${btn2} mt-6 block text-center`} target="_blank" rel="noreferrer" href={waLink(wa, tr(`When will this be back? ${asked}`, `এটি কবে আসবে? ${asked}`))}>{tr("Ask when it's back", "কবে আসবে জানতে চান")}</a> : <p className="mt-6 text-[0.9em] text-neutral-600">{tr("This is sold out for now.", "এটি আপাতত শেষ।")}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {wa && stock.state !== "out" && <a className={`${btn2} flex-1 text-center`} target="_blank" rel="noreferrer" href={waLink(wa, `${tr("I want to order", "অর্ডার করতে চাই")}: ${asked} × ${qty}`)}>{tr("Order on WhatsApp", "হোয়াটসঅ্যাপে অর্ডার")}</a>}
            {s.accounts && <button className={btn2} aria-pressed={wished} aria-label={tr("Save to wishlist", "পছন্দের তালিকায় রাখুন")} onClick={saveWish}><Icon name="star" size={16} className={wished ? "fill-current text-[var(--sf-accent-ink)]" : ""} /></button>}
          </div>
          {med?.prescription && <p className="mt-4 rounded-[var(--sf-radius)] border border-black/10 bg-white px-3 py-2.5 text-[0.88em] font-semibold text-black">{tr("A doctor's prescription is needed for this medicine.", "এই ওষুধের জন্য ডাক্তারের প্রেসক্রিপশন লাগবে।")}</p>}
          {facts.length > 0 && <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[0.88em]">{facts.map(([a, b]) => <div key={a} className="contents"><dt className="text-neutral-600">{a}</dt><dd className="font-medium">{b}</dd></div>)}</dl>}
          <div className="mt-6 space-y-3 rounded-[var(--sf-radius)] bg-white p-4 text-[0.88em] text-black">
            {p.warrantyMonths ? <div className="flex items-center gap-2"><Icon name="shield" size={16} />{tr(`${p.warrantyMonths} months warranty`, `${num(p.warrantyMonths)} মাস ওয়ারেন্টি`)}</div> : null}
            <div className="flex flex-wrap items-center gap-2"><Icon name="truck" size={16} />{tr("Delivery to", "ডেলিভারি")}
              <select aria-label={tr("District", "জেলা")} className="rounded border border-black/10 bg-white px-1.5 py-1" value={district} onChange={e => setDistrict(e.target.value)}><DistrictOptions /></select>
              {ship && <span className="text-neutral-600">{money(ship.charge)}{ship.eta ? ` · ${ship.eta}` : ""}</span>}
            </div>
            {s.checkout.cod && <div className="flex items-center gap-2"><Icon name="banknote" size={16} />{tr("Cash on delivery available", "ক্যাশ অন ডেলিভারি আছে")}</div>}
          </div>
          {p.description && <div className="mt-6"><h2 className="mb-2 font-bold">{tr("Description", "বিবরণ")}</h2><p className="whitespace-pre-line text-[0.92em] leading-relaxed text-neutral-700">{p.description}</p></div>}
        </div>
      </div>
      {!!p.reviews?.count && <ReviewsBlock r={p.reviews} />}
      {p.related.length > 0 && <section className="mt-12"><h2 className="mb-4 text-[1.3em] font-bold">{tr("You may also like", "আরও দেখুন")}</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{p.related.map(x => <ProductCard key={x.id} p={x} />)}</div></section>}
    </Shell>
  );
}
