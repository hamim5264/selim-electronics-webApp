"use client";
// Reviews by people whose order arrived, after the shop let them through.
import { useState } from "react";
import type { PublicReviews } from "@devengine/contracts/sales-pages";
import type { StoreOrderView } from "@devengine/contracts/storefront";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { Label, btn, field } from "./parts";
import { useStore } from "./store";

export function Stars({ n, size = 15 }: { n: number; size?: number }) {
  const { tr, num } = useLocale();
  return <span role="img" aria-label={tr(`${n} of 5 stars`, `৫-এ ${num(n)} তারা`)} className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map(i => <Icon key={i} name="star" size={size} className={i <= Math.round(n) ? "fill-current text-[var(--sf-accent-ink)]" : "text-black/25"} />)}</span>;
}
export function StarLine({ r }: { r: PublicReviews }) {
  const { tr, num } = useLocale();
  if (r.stars === null) return null;
  return <a href="#reviews" className="mt-1 inline-flex items-center gap-2 text-[0.85em] text-neutral-600 hover:underline"><Stars n={r.stars} />{num(r.stars)} · {tr(`${r.count} ${r.count === 1 ? "review" : "reviews"}`, `${num(r.count)}টি রিভিউ`)}</a>;
}
export function ReviewsBlock({ r }: { r: PublicReviews }) {
  const { tr, date } = useLocale();
  return (
    <section id="reviews" className="mt-12 scroll-mt-20">
      <h2 className="text-[1.3em] font-bold">{tr("Reviews", "রিভিউ")}</h2>
      <p className="mb-4 mt-1 text-[0.82em] text-neutral-600">{tr("Only from people who bought this here and got it.", "শুধু যারা এখান থেকে কিনে হাতে পেয়েছেন তাদের লেখা।")}</p>
      <ul className="grid gap-3 sm:grid-cols-2">{r.items.map((x, i) => (
        <li key={i} className="rounded-[var(--sf-radius)] bg-white p-4 text-black">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[0.85em]"><b>{x.name}</b><span className="text-neutral-600">{date(x.at)}</span></div>
          <Stars n={x.stars} />
          {x.text && <p className="mt-1 whitespace-pre-line text-[0.9em] text-neutral-700">{x.text}</p>}
        </li>
      ))}</ul>
    </section>
  );
}

export function ReviewForms({ o, reload }: { o: StoreOrderView; reload: () => unknown }) {
  const { tr } = useLocale();
  return (
    <section className="mt-6 rounded-[var(--sf-radius)] bg-white p-5 text-black">
      <h2 className="font-bold">{tr("How was it?", "কেমন লাগল?")}</h2>
      <ul className="divide-y divide-black/5">{o.reviews!.map(p => <li key={p.productId} className="py-4"><One token={o.token} p={p} reload={reload} /></li>)}</ul>
    </section>
  );
}
function One({ token, p, reload }: { token: string; p: { productId: string; name: string; done: boolean }; reload: () => unknown }) {
  const { client, fail, notify } = useStore();
  const { tr, num } = useLocale();
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  if (p.done) return <p className="text-[0.9em]"><b>{p.name}</b><span className="block text-neutral-600">{tr("Thank you for your review.", "রিভিউয়ের জন্য ধন্যবাদ।")}</span></p>;
  const send = async () => {
    setBusy(true);
    try { await client.review!(token, { productId: p.productId, stars, text: text.trim() }); notify(tr("Thank you! It shows after the shop has read it.", "ধন্যবাদ! দোকান পড়ার পর এটি দেখা যাবে।")); await reload(); } catch (e) { fail(e); }
    setBusy(false);
  };
  return (
    <div className="space-y-3">
      <div className="text-[0.9em] font-semibold">{p.name}</div>
      <div role="radiogroup" aria-label={tr("Stars", "তারা")} className="flex gap-1">{[1, 2, 3, 4, 5].map(i => <button key={i} type="button" role="radio" aria-checked={stars === i} aria-label={tr(`${i} of 5`, `৫-এ ${num(i)}`)} onClick={() => setStars(i)} className="grid h-10 w-10 place-items-center"><Icon name="star" size={24} className={i <= stars ? "fill-current text-[var(--sf-accent-ink)]" : "text-black/25"} /></button>)}</div>
      {stars > 0 && <><label className="block"><Label>{tr("Tell others about it (optional)", "অন্যদের জানান (ঐচ্ছিক)")}</Label><textarea className={field} rows={3} maxLength={1000} value={text} onChange={e => setText(e.target.value)} /></label><button className={btn} disabled={busy} onClick={() => void send()}>{busy ? tr("Sending…", "পাঠানো হচ্ছে…") : tr("Send review", "রিভিউ দিন")}</button></>}
    </div>
  );
}
