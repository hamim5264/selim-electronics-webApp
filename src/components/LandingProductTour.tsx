import React, { useEffect, useRef, useState } from "react";
import { G, Glyph, SceneDashboard, SceneInventory, SceneLive, ScenePOS, SceneRegister, SceneReports } from "./LandingTourScenes";
import { say, siteHost } from "../brand";

/*
 * Landing-page product tour.
 *
 * A looping, video-like walkthrough rendered inside a large desktop frame.
 * Every scene is laid out on a fixed 1280×760 "virtual screen" and scaled to
 * the frame width, so the UI stays crisp and proportionate at any viewport.
 * Playback is driven by one clock ({ chapter, t }) and pauses when the tour is
 * off-screen, the tab is hidden, the user presses pause, or reduced motion is
 * requested.
 */

const W = 1280;
const H = 760;

type Chapter = { id: string; label: string; title: string; caption: string; url: string; duration: number };

const TENANT_URL = `${siteHost}/selim-electronics/admin`;

const CHAPTERS: readonly Chapter[] = [
  { id: "register", label: "Register", title: "Register your business", caption: "Pick a plan, name your business and reserve your own workspace URL in a couple of minutes.", url: `${siteHost}/signup`, duration: 8000 },
  { id: "live", label: "Go live", title: "Get verified and go live", caption: "DevEngine reviews your documents, provisions a private workspace and starts your 30-day trial.", url: `${siteHost}/signup/review`, duration: 6200 },
  { id: "dashboard", label: "Dashboard", title: "See the whole business at once", caption: "Sales, stock, orders and customer dues update together on one live dashboard.", url: `${TENANT_URL}/dashboard`, duration: 6500 },
  { id: "pos", label: "Sell", title: "Ring up a sale in seconds", caption: "Tap or scan products, take cash, bKash, Nagad or card, and send the receipt.", url: `${TENANT_URL}/pos`, duration: 9000 },
  { id: "inventory", label: "Stock", title: "Stock that updates itself", caption: "Every sale moves stock automatically, and low-stock alerts turn into purchase orders in one click.", url: `${TENANT_URL}/inventory`, duration: 7000 },
  { id: "reports", label: "Grow", title: "Decide with real numbers", caption: "Profit, top products and branch performance, ready to review or export.", url: `${TENANT_URL}/reports`, duration: 7000 },
];

const TOTAL_SECONDS = Math.round(CHAPTERS.reduce((sum, c) => sum + c.duration, 0) / 1000);

// ─── Timeline helpers ─────────────────────────────────────────────────────────

type Waypoint = { at: number; x: number; y: number; click?: boolean };

// Cursor paths in virtual-screen coordinates.
const CURSOR: Record<string, Waypoint[]> = {
  register: [
    { at: 0, x: 980, y: 640 },
    { at: 500, x: 829, y: 192, click: true },
    { at: 1350, x: 640, y: 314, click: true },
    { at: 3300, x: 640, y: 402, click: true },
    { at: 4400, x: 1032, y: 402, click: true },
    { at: 5000, x: 829, y: 486, click: true },
    { at: 6100, x: 1112, y: 574, click: true },
  ],
  live: [
    { at: 0, x: 1050, y: 640 },
    { at: 4300, x: 640, y: 517, click: true },
  ],
  dashboard: [
    { at: 0, x: 700, y: 520 },
    { at: 2400, x: 760, y: 420 },
    { at: 4900, x: 1142, y: 34, click: true },
  ],
  pos: [
    { at: 0, x: 600, y: 560 },
    { at: 600, x: 349, y: 270, click: true },
    { at: 1700, x: 544, y: 498, click: true },
    { at: 2800, x: 738, y: 498, click: true },
    { at: 4500, x: 1006, y: 638, click: true },
    { at: 5600, x: 1052, y: 691, click: true },
  ],
  inventory: [
    { at: 0, x: 640, y: 640 },
    { at: 3300, x: 1087, y: 216, click: true },
  ],
  reports: [
    { at: 0, x: 900, y: 640 },
    { at: 2400, x: 1149, y: 34, click: true },
  ],
};

function useInView<T extends Element>(ref: React.RefObject<T | null>) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.2 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return inView;
}

function usePageVisible() {
  const [visible, setVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  useEffect(() => {
    const onChange = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

// ─── Small visual primitives ──────────────────────────────────────────────────
function Cursor({ chapterId, t }: { chapterId: string; t: number }) {
  const path = CURSOR[chapterId] ?? [];
  let current = path[0] ?? { at: 0, x: W / 2, y: H / 2 };
  for (const wp of path) if (wp.at <= t) current = wp;
  const clicking = current.click && t - current.at >= 420 && t - current.at < 760;
  const ripple = current.click && t - current.at >= 420 && t - current.at < 1000;
  return (
    <div className="pointer-events-none absolute left-0 top-0 z-40" style={{ transform: `translate(${current.x}px, ${current.y}px)`, transition: "transform 650ms cubic-bezier(.45,.05,.2,1)" }}>
      {ripple && <span key={`${chapterId}-${current.at}`} className="tour-ripple absolute -left-5 -top-5 h-10 w-10 rounded-full border-2 border-cyan-400" />}
      <svg width="26" height="26" viewBox="0 0 24 24" className="relative drop-shadow-[0_3px_6px_rgba(0, 0, 0,0.35)] transition-transform duration-150" style={{ transform: clicking ? "scale(0.86)" : "scale(1)" }} aria-hidden="true">
        <path d="M4 2.5l15.5 9-7 1.6-3.2 6.6z" fill="#0a0a0a" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

const SCENES: Record<string, (props: { t: number }) => React.ReactElement> = {
  register: SceneRegister,
  live: SceneLive,
  dashboard: SceneDashboard,
  pos: ScenePOS,
  inventory: SceneInventory,
  reports: SceneReports,
};

// ─── Public component ─────────────────────────────────────────────────────────
export default function LandingProductTour({ onStartTrial }: { onStartTrial: () => void }) {
  const rootRef = useRef<HTMLElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const [reduced] = useState(prefersReducedMotion);
  const [clock, setClock] = useState(() => ({ chapter: 0, t: reduced ? CHAPTERS[0].duration - 1 : 0 }));
  const [playing, setPlaying] = useState(!reduced);
  const [scale, setScale] = useState(0.5);
  const inView = useInView(rootRef);
  const pageVisible = usePageVisible();
  const running = playing && inView && pageVisible;

  useEffect(() => {
    const el = screenRef.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / W);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(200, now - last);
      last = now;
      setClock(prev => {
        const nt = prev.t + dt;
        if (nt < CHAPTERS[prev.chapter].duration) return { chapter: prev.chapter, t: nt };
        return { chapter: (prev.chapter + 1) % CHAPTERS.length, t: 0 };
      });
    }, 60);
    return () => window.clearInterval(id);
  }, [running]);

  const jumpTo = (index: number) => {
    setClock({ chapter: index, t: reduced ? CHAPTERS[index].duration - 1 : 0 });
  };

  const chapter = CHAPTERS[clock.chapter];
  const Scene = SCENES[chapter.id];

  return (
    <section id="tour" ref={rootRef} aria-label={say("DevEngine POS product walkthrough")} className="relative pb-20 sm:pb-24">
      <div className="pointer-events-none absolute inset-x-[6%] top-[8%] h-[70%] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(0,212,240,0.20),rgba(0,169,204,0.10)_45%,transparent_70%)] blur-3xl" />

      {/* Desktop monitor */}
      <div className="landing-reveal-delayed relative mx-auto max-w-[1240px]">
        <div className="rounded-[18px] bg-gradient-to-b from-slate-700 to-slate-900 p-[6px] shadow-[0_50px_120px_-20px_rgba(0, 0, 0,0.45),0_0_0_1px_rgba(0, 0, 0,0.08)] sm:rounded-[30px] sm:p-[12px]">
          <div className="overflow-hidden rounded-[12px] bg-white sm:rounded-[20px]">
            {/* Browser chrome */}
            <div className="flex h-8 items-center gap-2 border-b border-slate-200 bg-slate-100 px-3 sm:h-11 sm:gap-4 sm:px-4">
              <div className="flex gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#ff5f57] sm:h-3 sm:w-3" />
                <span className="h-2 w-2 rounded-full bg-[#febc2e] sm:h-3 sm:w-3" />
                <span className="h-2 w-2 rounded-full bg-[#28c840] sm:h-3 sm:w-3" />
              </div>
              <div className="mx-auto flex h-5 min-w-0 max-w-[560px] flex-1 items-center justify-center gap-1.5 rounded-md bg-white px-3 text-[10px] text-slate-500 ring-1 ring-slate-200 sm:h-7 sm:text-[12.5px]">
                <Glyph d={G.lock} size={11} className="shrink-0 text-emerald-600" />
                <span key={chapter.url} className="tour-url truncate font-medium">{chapter.url}</span>
              </div>
              <div className="hidden w-[54px] sm:block" />
            </div>
            {/* Scaled virtual screen */}
            <div ref={screenRef} className="relative w-full overflow-hidden bg-slate-50" style={{ height: H * scale }} aria-hidden="true">
              <div className="absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${scale})`, fontFamily: "var(--font-inter)" }}>
                <div key={chapter.id} className="tour-scene h-full w-full">
                  <Scene t={clock.t} />
                </div>
                {!reduced && !(chapter.id === "reports" && clock.t >= 4300) && <Cursor chapterId={chapter.id} t={clock.t} />}
              </div>
              {!playing && (
                <button type="button" onClick={() => setPlaying(true)} className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/10 transition hover:bg-slate-950/15" aria-label="Play walkthrough">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-950 text-white shadow-2xl sm:h-20 sm:w-20"><Glyph d={G.play} size={26} className="translate-x-0.5" /></span>
                </button>
              )}
            </div>
          </div>
        </div>
        {/* Stand */}
        <div className="mx-auto h-6 w-[22%] bg-gradient-to-b from-slate-400 to-slate-300 [clip-path:polygon(12%_0,88%_0,100%_100%,0_100%)] sm:h-12" />
        <div className="mx-auto h-2 w-[34%] rounded-t-sm rounded-b-[10px] bg-gradient-to-b from-slate-300 to-slate-400 shadow-[0_18px_30px_-12px_rgba(0, 0, 0,0.45)] sm:h-3" />
      </div>

      {/* Chapter controls */}
      <div className="relative mx-auto mt-10 max-w-[1120px]">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <button
              type="button"
              onClick={() => setPlaying(p => !p)}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-950 text-white shadow-lg shadow-slate-900/20 transition hover:bg-slate-800"
              aria-label={playing ? "Pause walkthrough" : "Play walkthrough"}
            >
              <Glyph d={playing ? G.pause : G.play} size={18} className={playing ? "" : "translate-x-0.5"} />
            </button>
            <div key={chapter.id} className="tour-caption min-w-0" aria-live="polite">
              <div className="text-[12px] font-bold uppercase tracking-[0.16em] text-cyan-700">Step {clock.chapter + 1} of {CHAPTERS.length}</div>
              <div className="mt-1 text-[clamp(1.25rem,2.2vw,1.6rem)] font-black tracking-tight text-slate-950">{chapter.title}</div>
              <p className="mt-1 max-w-xl text-[15px] leading-relaxed text-slate-600">{say(chapter.caption)}</p>
            </div>
          </div>
          <button type="button" onClick={onStartTrial} className="hidden shrink-0 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-[14px] font-bold text-slate-900 shadow-sm transition hover:border-slate-950 sm:inline-flex">
            Try it free <span aria-hidden="true">→</span>
          </button>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-3" role="tablist" aria-label="Walkthrough chapters">
          {CHAPTERS.map((c, i) => {
            const active = i === clock.chapter;
            const fill = i < clock.chapter ? 1 : active ? clock.t / c.duration : 0;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => jumpTo(i)}
                className={`group rounded-xl px-3 py-3 text-left transition ${active ? "bg-white shadow-md shadow-slate-900/5 ring-1 ring-slate-200" : "hover:bg-white/70"}`}
              >
                <div className="h-1 overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full rounded-full bg-slate-950" style={{ width: `${fill * 100}%` }} />
                </div>
                <div className="mt-2.5 flex items-baseline gap-2">
                  <span className={`font-mono text-[11px] font-semibold ${active ? "text-cyan-700" : "text-slate-400"}`}>0{i + 1}</span>
                  <span className={`text-[13.5px] font-bold ${active ? "text-slate-950" : "text-slate-500 group-hover:text-slate-800"}`}>{c.label}</span>
                </div>
              </button>
            );
          })}
        </div>
        <div className="mt-3 text-center text-[12px] text-slate-400 sm:text-left">{TOTAL_SECONDS}-second walkthrough · sample data from a demo electronics store</div>
      </div>
    </section>
  );
}
