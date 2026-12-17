// The customer's screen: a window of its own for a second monitor. Labels are in Bangla and English together, so
// nobody has to choose. It reads nothing itself: the till on this computer sends what it shows.
import { useEffect, useRef, useState } from "react";
import "@fontsource/noto-sans-bengali/500.css";
import "@fontsource/noto-sans-bengali/700.css";
import { formatMoney } from "../../../i18n/format";
import Icon from "../../../ui/Icon";
import { tenderLabel } from "../../sales/Receipt";
import { hasChannel, listenDisplay, type DisplayState } from "./channel";

const THEME_KEY = "devengine_display_light";
const SLIDE_MS = 8_000;

export default function CustomerScreen({ slug }: { slug: string }) {
  const registerId = new URLSearchParams(window.location.search).get("r") ?? "";
  const [s, setS] = useState<DisplayState | null>(null);
  const [light, setLight] = useState(() => localStorage.getItem(THEME_KEY) === "1");
  const ok = hasChannel();
  useEffect(() => (ok ? listenDisplay(slug, registerId, setS) : undefined), [ok, slug, registerId]);
  useEffect(() => { if (s?.shop.name) document.title = s.shop.name; }, [s?.shop.name]);
  const flip = () => setLight(v => { localStorage.setItem(THEME_KEY, v ? "0" : "1"); return !v; });
  const full = () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined); };
  const money = (p: number) => formatMoney(p, { digits: s?.digits ?? "en" });

  return (
    <div className={`flex h-dvh flex-col overflow-hidden ${light ? "bg-white text-black" : "bg-[#0a0a0a] text-white"}`}>
      <header className={`flex shrink-0 items-center gap-4 border-b px-5 py-4 sm:px-8 ${light ? "border-neutral-200" : "border-white/10"}`}>
        {s?.shop.logo && <img src={s.shop.logo} alt="" className={`h-12 max-w-40 shrink-0 rounded-xl object-contain sm:h-14 ${light ? "" : "bg-white p-1.5"}`} />}
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-bold sm:text-[28px]">{s?.shop.name ?? ""}</h1>
        <button onClick={flip} aria-label={light ? "Dark" : "Light"} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${light ? "text-neutral-500 hover:bg-neutral-100" : "text-neutral-400 hover:bg-white/10"}`}><Icon name="eye" size={18} /></button>
        <button onClick={full} aria-label="Full screen" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${light ? "text-neutral-500 hover:bg-neutral-100" : "text-neutral-400 hover:bg-white/10"}`}><Icon name="external" size={18} /></button>
      </header>
      {!s ? (
        <Middle>
          <p className="text-[24px] font-bold">ক্যাশ কাউন্টারের অপেক্ষায়</p>
          <p className="mt-1 text-[18px] opacity-70">Waiting for the till</p>
          <p className="mx-auto mt-5 max-w-md text-[15px] opacity-60">{ok ? "Open the POS in this browser on this computer, then press \"Customer screen\" there." : "This browser can't be used as a customer screen. Use a recent Chrome, Edge, Firefox or Safari."}</p>
        </Middle>
      ) : s.mode === "idle" ? <Idle state={s} /> : s.mode === "done" ? (
        <Middle>
          <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-brand text-black"><Icon name="check" size={42} stroke={2.6} /></span>
          <p className="mt-6 text-[40px] font-bold leading-tight sm:text-[52px]">ধন্যবাদ! <span className="opacity-60">·</span> Thank you!</p>
          <p className="mt-4 text-[24px] opacity-80">মোট · Total <b className="tabular-nums">{money(s.total)}</b></p>
          {s.change > 0 && <div className="mx-auto mt-6 w-fit rounded-3xl bg-brand px-10 py-6 text-black"><div className="text-[18px] font-semibold">ফেরত · Change</div><div className="text-[48px] font-bold leading-tight tabular-nums sm:text-[60px]">{money(s.change)}</div></div>}
        </Middle>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <Lines state={s} money={money} light={light} />
          <aside className={`flex shrink-0 flex-col justify-end gap-3 overflow-y-auto border-t px-5 py-4 sm:px-8 lg:w-[42%] lg:border-l lg:border-t-0 lg:py-8 ${light ? "border-neutral-200 bg-neutral-50" : "border-white/10 bg-white/[0.04]"}`}>
            {s.mode === "pay" && s.pay.map((p, i) => (
              <div key={i} className="rounded-3xl bg-white p-5 text-center text-black ring-1 ring-neutral-200">
                <div className="text-[20px] font-bold">{tenderLabel(p.method, true)}{tenderLabel(p.method, true) !== tenderLabel(p.method, false) ? ` · ${tenderLabel(p.method, false)}` : ""}</div>
                {p.qr && <img src={p.qr} alt="QR" className="mx-auto mt-3 h-52 w-52 object-contain sm:h-64 sm:w-64" />}
                {p.number && <><div className="mt-2 text-[15px] text-neutral-600">এই নম্বরে পাঠান · Send to</div><div className="font-mono text-[34px] font-bold tracking-wide">{p.number}</div></>}
                <div className="mt-1 text-[28px] font-bold tabular-nums">{money(p.amount)}</div>
              </div>
            ))}
            <dl className="space-y-1.5 text-[18px]">
              <Row a="সাবটোটাল · Subtotal" b={money(s.subtotal)} />
              {s.offers.map((o, i) => <Row key={i} a={o.name} b={`− ${money(o.amount)}`} strong />)}
              {s.discount > 0 && <Row a="আপনার সাশ্রয় · You save" b={money(s.discount)} strong />}
            </dl>
            <div className="flex flex-wrap items-end justify-between gap-x-4"><span className="text-[22px] font-semibold">মোট · Total</span><span className="text-[46px] font-bold leading-none tabular-nums sm:text-[64px]">{money(s.total)}</span></div>
            {s.change > 0 && <div className="flex items-end justify-between rounded-2xl bg-brand px-5 py-3 text-black"><span className="text-[18px] font-semibold">ফেরত · Change</span><span className="text-[34px] font-bold leading-none tabular-nums">{money(s.change)}</span></div>}
          </aside>
        </div>
      )}
    </div>
  );
}

function Middle({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-6 text-center"><div>{children}</div></div>;
}
function Row({ a, b, strong }: { a: string; b: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-4 ${strong ? "font-semibold" : "opacity-80"}`}><dt className="min-w-0 truncate">{a}</dt><dd className="shrink-0 tabular-nums">{b}</dd></div>;
}

function Lines({ state: s, money, light }: { state: DisplayState; money: (p: number) => string; light: boolean }) {
  const end = useRef<HTMLLIElement>(null);
  const last = s.lines[s.lines.length - 1]?.key;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [last, s.lines.length]);
  return (
    <ul className={`min-h-0 flex-1 divide-y overflow-y-auto px-5 sm:px-8 ${light ? "divide-neutral-200" : "divide-white/10"}`}>
      {s.lines.map((l, i) => (
        <li key={l.key} ref={i === s.lines.length - 1 ? end : undefined} className="flex items-baseline gap-4 py-4">
          <span className="min-w-0 flex-1">
            <span className="block text-[20px] font-semibold leading-snug sm:text-[24px]">{l.name}</span>
            <span className="block text-[16px] opacity-70 tabular-nums">{l.qty} × {money(l.price)}{l.off > 0 ? <b> · − {money(l.off)}</b> : null}</span>
          </span>
          <span className="shrink-0 text-[22px] font-bold tabular-nums sm:text-[26px]">{money(l.total)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Nothing is being sold: the website's banners one after another, or the shop's logo and name. */
function Idle({ state: s }: { state: DisplayState }) {
  const [bad, setBad] = useState<string[]>([]);
  const slides = s.slides.filter(x => !bad.includes(x));
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (slides.length < 2) return;
    const id = setInterval(() => setAt(n => n + 1), SLIDE_MS);
    return () => clearInterval(id);
  }, [slides.length]);
  if (!slides.length) {
    return (
      <Middle>
        {s.shop.logo && <img src={s.shop.logo} alt="" className="mx-auto mb-8 max-h-56 max-w-[70vw] rounded-3xl bg-white object-contain p-4" />}
        <p className="text-[40px] font-bold leading-tight sm:text-[56px]">{s.shop.name}</p>
        <p className="mt-4 text-[24px] opacity-70">স্বাগতম · Welcome</p>
      </Middle>
    );
  }
  return (
    <div className="relative min-h-0 flex-1">
      {slides.map((x, i) => <img key={x} src={x} alt="" onError={() => setBad(b => [...b, x])} className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-700 ${i === at % slides.length ? "opacity-100" : "opacity-0"}`} />)}
    </div>
  );
}
