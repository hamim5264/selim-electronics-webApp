"use client";
// The top of a home page, in four layouts: a banner (the general designs), words beside a picture, a full-screen stage,
// and words in the middle. Without a photo, a drawing of the shop's trade stands in for it.
import { Suspense, lazy } from "react";
import { A } from "./parts";
import { useLocale } from "./locale";
import { numOf, str, useBi, type S } from "./settings";

const Drawing = lazy(() => import("./art"));
export const Art = (p: { name: string; dark?: boolean; wide?: boolean; still?: boolean; className?: string }) => <Suspense fallback={<span aria-hidden className={`block ${p.className ?? ""}`} />}><Drawing {...p} /></Suspense>;

const TINT = "bg-[color-mix(in_srgb,var(--sf-accent)_9%,var(--sf-bg))]";
function Words({ s, light, center }: { s: S; /** white on dark */ light: boolean; center?: boolean }) {
  const { bn } = useLocale(), bi = useBi();
  const btn = "sf-btn inline-block rounded-[var(--sf-radius)] px-6 py-3.5 text-[0.95em] font-semibold";
  return (
    <div className={`sf-hero ${center ? "mx-auto max-w-3xl text-center" : "max-w-xl"}`}>
      <h1 className={`text-[clamp(2.1em,5.4vw,3.9em)] font-extrabold tracking-[-0.025em] ${bn ? "leading-[1.24]" : "leading-[1.04]"}`}>{bi(s, "heading")}</h1>
      {bi(s, "sub") && <p className={`mt-5 max-w-lg text-[1.08em] leading-relaxed ${center ? "mx-auto" : ""} ${light ? "text-white/90" : "opacity-80"}`}>{bi(s, "sub")}</p>}
      <div className={`mt-8 flex flex-wrap gap-3 ${center ? "justify-center" : ""}`}>
        {bi(s, "button") && <A to={str(s, "href") || "products"} className={`${btn} ${light ? "bg-white text-black" : "bg-[var(--sf-primary)] text-white"}`}>{bi(s, "button")}</A>}
        {bi(s, "button2") && <A to={str(s, "href2") || "products"} className={`${btn} border ${light ? "border-white/45 text-white hover:bg-white/10" : "border-current/25 hover:border-current"}`}>{bi(s, "button2")}</A>}
      </div>
    </div>
  );
}
function Photo({ s, first, className = "" }: { s: S; first?: boolean; className?: string }) {
  return <img src={str(s, "image")} alt="" fetchPriority={first ? "high" : undefined} loading={first ? "eager" : "lazy"} className={`sf-hero-photo h-full w-full object-cover ${className}`} />;
}

export default function Hero({ s, first }: { s: S; first?: boolean }) {
  const img = str(s, "image"), art = str(s, "art"), dark = s.dark !== false, layout = str(s, "layout");
  if (layout === "stage") return (
    <section className="relative isolate flex min-h-[min(86svh,780px)] items-center overflow-clip bg-[var(--sf-primary)] text-white">
      {img ? <><Photo s={s} first={first} className="absolute inset-0 -z-10" /><span className="absolute inset-0 -z-10 bg-black" style={{ opacity: numOf(s, "overlay", 40) / 100 }} /></> : art && (
        <div className="sf-stage-art absolute inset-x-0 bottom-0 -z-10 h-full">
          {art === "skyline"
            ? <><Art name={art} dark wide className="absolute inset-x-0 bottom-0 h-[58%] md:h-[78%]" /><span className="absolute inset-0 bg-gradient-to-b from-[var(--sf-primary)] via-[color-mix(in_srgb,var(--sf-primary)_55%,transparent)] to-transparent md:bg-gradient-to-r" /></>
            : <Art name={art} dark className="absolute inset-x-0 bottom-0 h-[46%] opacity-90 md:left-auto md:right-[3%] md:top-[8%] md:h-[84%] md:w-[52%] md:opacity-100" />}
        </div>
      )}
      <div className={`mx-auto w-full max-w-[1240px] px-5 pt-14 sm:pb-16 sm:pt-16 ${img ? "pb-14" : "pb-[46svh] md:pb-16"}`}>{!img && art && art !== "skyline" ? <div className="md:max-w-[46%]"><Words s={s} light /></div> : <Words s={s} light />}</div>
    </section>
  );
  if (layout === "split") return (
    <section className={`relative isolate overflow-clip ${dark ? "bg-[var(--sf-primary)] text-white" : TINT}`}>
      <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-5 py-10 sm:py-14 md:grid-cols-[1.05fr_1fr] md:gap-12 lg:min-h-[560px]">
        <Words s={s} light={dark} />
        {img ? <div className="aspect-[5/4] overflow-clip rounded-[calc(var(--sf-radius)*1.5)] md:aspect-[4/4.4]"><Photo s={s} first={first} /></div> : <Art name={art || "frames"} dark={dark} className="mx-auto aspect-[5/4] w-full max-w-[560px]" />}
      </div>
    </section>
  );
  if (layout === "center") return (
    <section className={`relative isolate overflow-clip ${dark || img ? "bg-[var(--sf-primary)] text-white" : TINT}`}>
      {img && <><Photo s={s} first={first} className="absolute inset-0 -z-10" /><span className="absolute inset-0 -z-10 bg-black" style={{ opacity: numOf(s, "overlay", 40) / 100 }} /></>}
      <div className={`mx-auto max-w-[1240px] px-5 pt-14 sm:pt-20 ${img ? "pb-16 sm:pb-24" : "pb-8"}`}>
        <Words s={s} light={dark || !!img} center />
        {!img && art && <Art name={art} dark={dark} className="mx-auto mt-8 aspect-[5/4] w-full max-w-[520px]" />}
      </div>
    </section>
  );
  return <Banner s={s} first={first} />;
}

function Banner({ s, first }: { s: S; first?: boolean }) {
  const bi = useBi(), { bn } = useLocale();
  const dark = s.dark !== false, img = str(s, "image");
  return (
    <section className="mx-auto max-w-[1240px] px-4 pt-4 sm:pt-6">
      <div className={`relative overflow-clip rounded-[calc(var(--sf-radius)*1.5)] ${dark ? "bg-[var(--sf-primary)] text-white" : "bg-[color-mix(in_srgb,var(--sf-accent)_10%,white)]"}`}>
        {img && <Photo s={s} first={first} className="absolute inset-0" />}
        {img && <span className="absolute inset-0 bg-black" style={{ opacity: numOf(s, "overlay", 40) / 100 }} />}
        {!img && dark && <span className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[var(--sf-accent)] opacity-30 blur-3xl" />}
        <div className="sf-hero relative max-w-2xl px-6 py-12 sm:px-12 sm:py-20">
          <h1 className={`text-[clamp(1.9em,5vw,3.4em)] font-black tracking-tight ${bn ? "leading-[1.22]" : "leading-[1.05]"}`}>{bi(s, "heading")}</h1>
          {bi(s, "sub") && <p className={`mt-4 max-w-lg text-[1.02em] leading-relaxed ${dark || img ? "text-white/95" : "text-neutral-600"}`}>{bi(s, "sub")}</p>}
          {bi(s, "button") && <A to={str(s, "href") || "products"} className={`sf-btn mt-7 inline-block rounded-[var(--sf-radius)] px-6 py-3 text-[0.95em] font-semibold ${dark || img ? "bg-white text-black" : "bg-[var(--sf-primary)] text-white"}`}>{bi(s, "button")}</A>}
        </div>
      </div>
    </section>
  );
}
