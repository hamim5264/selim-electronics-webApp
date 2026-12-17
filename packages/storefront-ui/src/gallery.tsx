"use client";
// A product's photos: swiped on a phone, picked from the row of small ones everywhere.
import { useEffect, useRef } from "react";
import { useLocale } from "./locale";
import { ProductImage } from "./parts";

export type Shot = { md: string; lg: string };
/** Every photo once, in order: the product's own (cover first), then the ones only a variant has. */
export function shotsOf(photos: Shot[] | undefined, cover: Shot | null, variants: { img: Shot | null }[]): Shot[] {
  const all = [...(photos?.length ? photos : cover ? [cover] : []), ...variants.flatMap(v => (v.img ? [v.img] : []))];
  return all.filter((s, i) => all.findIndex(x => x.md === s.md) === i);
}

export function Gallery({ shots, at, onAt, name }: { shots: Shot[]; at: number; onAt: (i: number) => void; name: string }) {
  const { tr, num } = useLocale();
  const rail = useRef<HTMLDivElement>(null);
  const alt = (i: number) => (i ? `${name} · ${num(i + 1)}` : name);
  useEffect(() => {
    const el = rail.current;
    if (!el || !el.clientWidth || Math.round(el.scrollLeft / el.clientWidth) === at) return;
    el.scrollTo({ left: at * el.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [at]);
  // only when the finger has let go: in between, the row below would jump back and forth
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const moved = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = rail.current;
      if (el?.clientWidth) onAt(Math.min(shots.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
    }, 120);
  };
  const frame = "aspect-square overflow-hidden rounded-[calc(var(--sf-radius)*1.5)] bg-white";
  if (shots.length < 2) return <div className={frame}><ProductImage img={shots[0] ?? null} name={name} sizes="(min-width: 768px) 600px, 92vw" first /></div>;
  return (
    <div role="group" aria-label={tr("Photos", "ছবি")}>
      <div ref={rail} onScroll={moved} className={`${frame} flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
        {shots.map((s, i) => <div key={s.md} className="h-full w-full shrink-0 snap-center"><ProductImage img={s} name={alt(i)} sizes="(min-width: 768px) 600px, 92vw" first={i === 0} /></div>)}
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {shots.map((s, i) => <button key={s.md} aria-label={alt(i)} aria-current={i === at} onClick={() => onAt(i)} className={`h-16 w-16 shrink-0 overflow-hidden rounded-[var(--sf-radius)] border-2 ${i === at ? "border-[var(--sf-primary)]" : "border-transparent"}`}><ProductImage img={s} name={alt(i)} sizes="64px" /></button>)}
      </div>
    </div>
  );
}
