import React, { useEffect, useRef, useState } from "react";
import devEngineLogoWhite from "../../asstes/images/devengine_pos_landscape_white.png";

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

const TENANT_URL = "devenginepos.com/selim-electronics/admin";

const CHAPTERS: readonly Chapter[] = [
  { id: "register", label: "Register", title: "Register your business", caption: "Pick a plan, name your business and reserve your own workspace URL in a couple of minutes.", url: "devenginepos.com/signup", duration: 8000 },
  { id: "live", label: "Go live", title: "Get verified and go live", caption: "DevEngine reviews your documents, provisions a private workspace and starts your 14-day trial.", url: "devenginepos.com/signup/review", duration: 6200 },
  { id: "dashboard", label: "Dashboard", title: "See the whole business at once", caption: "Sales, stock, orders and customer dues update together on one live dashboard.", url: `${TENANT_URL}/dashboard`, duration: 6500 },
  { id: "pos", label: "Sell", title: "Ring up a sale in seconds", caption: "Tap or scan products, take cash, bKash, Nagad or card, and send the receipt.", url: `${TENANT_URL}/pos`, duration: 9000 },
  { id: "inventory", label: "Stock", title: "Stock that updates itself", caption: "Every sale moves stock automatically, and low-stock alerts turn into purchase orders in one click.", url: `${TENANT_URL}/inventory`, duration: 7000 },
  { id: "reports", label: "Grow", title: "Decide with real numbers", caption: "Profit, top products and branch performance, ready to review or export.", url: `${TENANT_URL}/reports`, duration: 7000 },
];

const TOTAL_SECONDS = Math.round(CHAPTERS.reduce((sum, c) => sum + c.duration, 0) / 1000);

// ─── Timeline helpers ─────────────────────────────────────────────────────────
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => 1 - Math.pow(1 - clamp01(v), 3);
const prog = (t: number, start: number, dur: number) => ease((t - start) / dur);
const typed = (text: string, t: number, start: number, cps = 17) => text.slice(0, Math.max(0, Math.floor(((t - start) / 1000) * cps)));
const count = (target: number, t: number, start: number, dur = 1100) => Math.round(target * prog(t, start, dur));
const bdt = (n: number) => `৳${n.toLocaleString("en-IN")}`;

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
const Glyph = ({ d, size = 16, className = "" }: { d: string; size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d={d} />
  </svg>
);

const G = {
  dashboard: "M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 22V12h6v10",
  pos: "M3 3h2l.4 2 M7 13h10l4-8H5.4 M7 13L5.4 5 M7 13l-2 4h12 M9 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2 M17 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2",
  sales: "M12 2v20 M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
  products: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4",
  inventory: "M4 7h16 M4 12h16 M4 17h10",
  customers: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  orders: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2 M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2 2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2",
  reports: "M3 3v18h18 M18 9l-5-5-4 4-3-3",
  finance: "M2 20h.01 M7 20v-4 M12 20v-8 M17 20V8 M22 4v16",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a8 8 0 0 0 0-6 M4.6 9a8 8 0 0 0 0 6",
  search: "M21 21l-6-6 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0z",
  bell: "M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 0 1-3.46 0",
  check: "M20 6L9 17l-5-5",
  lock: "M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2z M7 11V7a5 5 0 0 1 10 0v4",
  upload: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M17 8l-5-5-5 5 M12 3v12",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6",
  alert: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 8v4 M12 16h.01",
  plus: "M12 5v14 M5 12h14",
  arrow: "M5 12h14 M12 5l7 7-7 7",
  download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3",
  trend: "M23 6l-9.5 9.5-5-5L1 18 M17 6h6v6",
  play: "M6 4l14 8-14 8z",
  pause: "M6 4h4v16H6z M14 4h4v16h-4z",
  replay: "M3 7v6h6 M3 13A9 9 0 1 0 6 5.1",
  truck: "M1 3h15v13H1z M16 8h4l3 3v5h-7V8z",
  tag: "M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z M7 7h.01",
};

function Appear({ when, children, className = "", style }: { when: boolean; children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  if (!when) return null;
  return <div className={`tour-in ${className}`} style={style}>{children}</div>;
}

function Check({ on, size = 20 }: { on: boolean; size?: number }) {
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full transition-all duration-300 ${on ? "bg-emerald-500 text-white" : "border-2 border-slate-200 bg-white text-transparent"}`} style={{ width: size, height: size }}>
      <Glyph d={G.check} size={size * 0.6} />
    </span>
  );
}

// ─── Tenant app shell used by the in-workspace scenes ─────────────────────────
const NAV = [
  { id: "dashboard", label: "Dashboard", d: G.dashboard },
  { id: "pos", label: "POS / New sale", d: G.pos },
  { id: "sales", label: "Sales", d: G.sales },
  { id: "products", label: "Products", d: G.products },
  { id: "inventory", label: "Inventory", d: G.inventory },
  { id: "customers", label: "Customers", d: G.customers },
  { id: "orders", label: "Online orders", d: G.orders },
  { id: "finance", label: "Finance", d: G.finance },
  { id: "reports", label: "Reports", d: G.reports },
  { id: "settings", label: "Settings", d: G.settings },
];

function AppShell({ active, children, action }: { active: string; children: React.ReactNode; action?: React.ReactNode }) {
  const title = NAV.find(n => n.id === active)?.label ?? "";
  return (
    <div className="flex h-full bg-slate-50 text-slate-900">
      <aside className="flex w-[232px] shrink-0 flex-col border-r border-slate-200 bg-white px-4 py-5">
        <div className="flex items-center gap-3 px-2">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 text-[14px] font-black text-cyan-300">SE</span>
          <div>
            <div className="text-[15px] font-bold leading-tight">Selim Electronics</div>
            <div className="text-[12px] text-slate-500">Main branch · Dhaka</div>
          </div>
        </div>
        <nav className="mt-7 space-y-1">
          {NAV.map(item => {
            const on = item.id === active;
            return (
              <div key={item.id} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-semibold transition-colors duration-500 ${on ? "bg-slate-950 text-white shadow-md shadow-slate-900/15" : "text-slate-500"}`}>
                <Glyph d={item.d} size={17} />
                {item.label}
              </div>
            );
          })}
        </nav>
        <div className="mt-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Growth plan</div>
          <div className="mt-1 text-[13px] font-semibold">Trial · 13 days left</div>
          <div className="mt-2 h-1.5 rounded-full bg-slate-200"><div className="h-full w-[8%] rounded-full bg-emerald-500" /></div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[68px] shrink-0 items-center justify-between gap-6 border-b border-slate-200 bg-white px-7">
          <div className="text-[20px] font-black tracking-tight">{title}</div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-[300px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-[13px] text-slate-400"><Glyph d={G.search} size={15} />Search products, invoices, customers</div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500"><Glyph d={G.bell} size={17} /></span>
            {action}
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-slate-700 to-slate-950 text-[13px] font-bold text-white">SH</span>
          </div>
        </header>
        <div className="relative min-h-0 flex-1 overflow-hidden p-7">{children}</div>
      </div>
    </div>
  );
}

function Toast({ when, title, sub, tone = "dark" }: { when: boolean; title: string; sub: string; tone?: "dark" | "warn" }) {
  if (!when) return null;
  return (
    <div className={`tour-toast absolute right-7 top-[86px] z-20 flex w-[360px] items-start gap-3 rounded-2xl p-4 shadow-2xl ${tone === "warn" ? "border border-amber-200 bg-amber-50 text-amber-950 shadow-amber-900/10" : "bg-slate-950 text-white shadow-slate-900/30"}`}>
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone === "warn" ? "bg-amber-200 text-amber-900" : "bg-emerald-500 text-white"}`}><Glyph d={tone === "warn" ? G.alert : G.check} size={16} /></span>
      <div>
        <div className="text-[14px] font-bold">{title}</div>
        <div className={`mt-0.5 text-[12.5px] leading-snug ${tone === "warn" ? "text-amber-800" : "text-slate-300"}`}>{sub}</div>
      </div>
    </div>
  );
}

// ─── Scene 1 · Registration ───────────────────────────────────────────────────
function SceneRegister({ t }: { t: number }) {
  const plan = t >= 650 ? "Growth" : "";
  const name = typed("Selim Electronics", t, 1750, 15);
  const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-");
  const phone = typed("01712-345678", t, 3700, 16);
  const uploadP = prog(t, 5300, 900);
  const submitting = t >= 6500;
  const steps = ["Choose a plan", "Business details", "Verification documents", "Owner account", "Review & submit"];
  const activeStep = t < 650 ? 0 : t < 5100 ? 1 : 2;
  return (
    <div className="flex h-full bg-white">
      <aside className="flex w-[380px] shrink-0 flex-col justify-between bg-slate-950 p-10 text-white">
        <div>
          <img src={devEngineLogoWhite} alt="" className="w-[170px]" />
          <div className="mt-12 text-[12px] font-bold uppercase tracking-[0.18em] text-cyan-300">Business registration</div>
          <div className="mt-3 text-[30px] font-black leading-[1.05] tracking-tight">Open your retail workspace.</div>
          <div className="mt-10 space-y-5">
            {steps.map((s, i) => {
              const done = i < activeStep;
              const on = i === activeStep;
              return (
                <div key={s} className="flex items-center gap-4">
                  <span className={`flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-bold transition-all duration-500 ${done ? "bg-emerald-500 text-white" : on ? "bg-white text-slate-950 ring-4 ring-white/15" : "border border-white/20 text-slate-400"}`}>{done ? <Glyph d={G.check} size={15} /> : i + 1}</span>
                  <span className={`text-[15px] font-semibold transition-colors duration-500 ${on ? "text-white" : done ? "text-slate-300" : "text-slate-500"}`}>{s}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-2 text-[12px] text-slate-400"><Glyph d={G.lock} size={14} />Encrypted · reviewed by DevEngine</div>
      </aside>
      <div className="flex-1 overflow-hidden px-14 py-10">
        <div className="text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">Step {activeStep + 1} of 5</div>
        <div className="mt-2 text-[34px] font-black tracking-tight text-slate-950">{activeStep === 2 ? "Verify your business" : "Tell us about your business"}</div>
        <div className="mt-6 grid grid-cols-3 gap-3">
          {[{ n: "Starter", p: "৳1,490" }, { n: "Growth", p: "৳3,490", tag: "Popular" }, { n: "Scale", p: "৳7,990" }].map(p => {
            const on = plan === p.n;
            return (
              <div key={p.n} className={`relative rounded-2xl border-2 px-5 py-4 transition-all duration-300 ${on ? "border-slate-950 bg-slate-950 text-white shadow-xl shadow-slate-900/20" : "border-slate-200 bg-white"}`}>
                {p.tag && <span className={`absolute right-4 top-4 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${on ? "bg-cyan-300 text-slate-950" : "bg-slate-100 text-slate-500"}`}>{p.tag}</span>}
                <div className="text-[15px] font-bold">{p.n}</div>
                <div className="mt-1 text-[24px] font-black tracking-tight">{p.p}<span className={`text-[13px] font-medium ${on ? "text-slate-400" : "text-slate-400"}`}>/mo</span></div>
              </div>
            );
          })}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-x-5 gap-y-4">
          <Field label="Business name" value={name} focus={t >= 1500 && t < 3500} />
          <Field label="Workspace URL" value={slug ? `devenginepos.com/${slug}` : "devenginepos.com/…"} muted={!slug} badge={t >= 3200 ? "Available" : undefined} />
          <Field label="Business phone" value={phone} focus={t >= 3500 && t < 4600} />
          <Field label="Business type" value={t >= 4700 ? "Electronics & appliances retail" : ""} focus={t >= 4600 && t < 5100} />
        </div>
        <div className={`mt-5 flex items-center gap-4 rounded-2xl border-2 border-dashed px-5 py-4 transition-colors duration-300 ${t >= 5300 ? "border-slate-300 bg-slate-50" : "border-slate-200"}`}>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-600"><Glyph d={t >= 5300 ? G.file : G.upload} size={20} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-semibold text-slate-900">{t >= 5300 ? "trade-licence-2026.pdf" : "Upload trade licence"}</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${uploadP * 100}%` }} /></div>
          </div>
          <span className="text-[13px] font-semibold text-slate-500">{uploadP >= 1 ? "Uploaded" : t >= 5300 ? `${Math.round(uploadP * 100)}%` : "PDF · JPG"}</span>
        </div>
        <div className="mt-6 flex items-center justify-between">
          <div className="text-[13px] text-slate-500">14-day free trial · no card required</div>
          <div className={`flex h-12 items-center gap-2 rounded-xl px-6 text-[15px] font-bold text-white transition-all duration-300 ${submitting ? "bg-emerald-600" : "bg-slate-950"}`}>
            {submitting ? <><span className="tour-spin h-4 w-4 rounded-full border-2 border-white/40 border-t-white" />Submitting…</> : <>Submit for verification <Glyph d={G.arrow} size={16} /></>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, focus, muted, badge }: { label: string; value: string; focus?: boolean; muted?: boolean; badge?: string }) {
  return (
    <div>
      <div className="mb-1.5 text-[12.5px] font-semibold text-slate-600">{label}</div>
      <div className={`flex h-12 items-center justify-between rounded-xl border bg-white px-4 text-[15px] transition-all duration-300 ${focus ? "border-slate-950 ring-4 ring-slate-950/5" : "border-slate-200"}`}>
        <span className={`truncate ${muted ? "text-slate-400" : "font-semibold text-slate-950"}`}>
          {value}
          {focus && <span className="tour-caret ml-0.5 inline-block h-[18px] w-[2px] translate-y-[3px] bg-slate-950" />}
        </span>
        {badge && <span className="tour-in flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11.5px] font-bold text-emerald-700"><Glyph d={G.check} size={12} />{badge}</span>}
      </div>
    </div>
  );
}

// ─── Scene 2 · Verification & go-live ─────────────────────────────────────────
function SceneLive({ t }: { t: number }) {
  const items = [
    { at: 400, label: "Business details received", sub: "Selim Electronics · Electronics retail" },
    { at: 1100, label: "Documents verified by DevEngine", sub: "Trade licence · owner identity" },
    { at: 1800, label: "Private workspace provisioned", sub: "Isolated data, roles and storage" },
    { at: 2500, label: "Growth trial activated", sub: "14 days · up to 3 branches" },
  ];
  const live = t >= 3200;
  const p = prog(t, 200, 2700);
  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_0%,#e0f2fe_0%,#f8fafc_55%)]">
      <div className="w-[620px] rounded-[28px] border border-slate-200 bg-white p-10 shadow-[0_40px_90px_rgba(15,23,42,0.14)]">
        {!live ? (
          <div key="setup" className="tour-in">
            <div className="text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">Setting up</div>
            <div className="mt-2 text-[30px] font-black tracking-tight">Preparing Selim Electronics</div>
            <div className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-slate-950" style={{ width: `${p * 100}%` }} /></div>
            <div className="mt-7 space-y-4">
              {items.map(item => (
                <div key={item.label} className={`flex items-center gap-4 transition-opacity duration-500 ${t >= item.at - 300 ? "opacity-100" : "opacity-35"}`}>
                  <Check on={t >= item.at} size={28} />
                  <div>
                    <div className="text-[16px] font-bold text-slate-950">{item.label}</div>
                    <div className="text-[13px] text-slate-500">{item.sub}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div key="live" className="tour-pop text-center">
            <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500 text-white shadow-[0_0_0_12px_rgba(16,185,129,0.12)]"><Glyph d={G.check} size={38} /></span>
            <div className="mt-7 text-[36px] font-black tracking-tight">Your workspace is live</div>
            <div className="mt-3 text-[16px] text-slate-500">Invite your team, add products and start selling today.</div>
            <div className="mx-auto mt-6 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 font-mono text-[14px] text-slate-700"><Glyph d={G.lock} size={14} />devenginepos.com/<b className="text-slate-950">selim-electronics</b></div>
            <div className="mx-auto mt-8 flex h-12 w-[260px] items-center justify-center gap-2 rounded-xl bg-slate-950 text-[15px] font-bold text-white">Open workspace <Glyph d={G.arrow} size={16} /></div>
          </div>
        )}
      </div>
      {live && Array.from({ length: 14 }).map((_, i) => (
        <span key={i} className="tour-confetti absolute top-[38%] h-2.5 w-1.5 rounded-sm" style={{ left: `${30 + i * 3}%`, background: ["#06b6d4", "#0f172a", "#10b981", "#94a3b8"][i % 4], animationDelay: `${(i % 5) * 60}ms`, ["--dx" as string]: `${(i - 7) * 26}px` }} />
      ))}
    </div>
  );
}

// ─── Scene 3 · Dashboard ──────────────────────────────────────────────────────
const SALES_POINTS = [28, 34, 31, 42, 39, 51, 47, 58, 55, 66, 63, 78];

function SceneDashboard({ t }: { t: number }) {
  const kpis = [
    { label: "Today's sales", value: bdt(count(86450, t, 300)), trend: "+12.4%" },
    { label: "Orders in progress", value: String(count(24, t, 400)), trend: "+5" },
    { label: "Items in stock", value: count(1284, t, 500).toLocaleString("en-IN"), trend: "6 low" },
    { label: "Customer dues", value: bdt(count(12300, t, 600)), trend: "3 overdue" },
  ];
  const lineP = prog(t, 900, 1900);
  const cw = 560;
  const ch = 220;
  const max = 85;
  const pts = SALES_POINTS.map((v, i) => [(i / (SALES_POINTS.length - 1)) * cw, ch - (v / max) * ch] as const);
  const path = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const recent = [
    { at: 2300, inv: "INV-24078", who: "Rahim Traders", amt: 48500, pay: "bKash" },
    { at: 2700, inv: "INV-24077", who: "Walk-in customer", amt: 3200, pay: "Cash" },
    { at: 3100, inv: "INV-24076", who: "Nusrat Jahan", amt: 24999, pay: "Card" },
    { at: 3500, inv: "INV-24075", who: "Karim Enterprise", amt: 62000, pay: "Due" },
  ];
  return (
    <AppShell
      active="dashboard"
      action={<span className="flex h-10 items-center gap-2 rounded-xl bg-slate-950 px-4 text-[14px] font-bold text-white"><Glyph d={G.plus} size={16} />New sale</span>}
    >
      <div className="text-[15px] text-slate-500">Good morning, Selim — here is today at a glance.</div>
      <div className="mt-4 grid grid-cols-4 gap-4">
        {kpis.map(k => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-[13px] font-semibold text-slate-500">{k.label}</div>
            <div className="mt-2 text-[28px] font-black tracking-tight tabular-nums">{k.value}</div>
            <div className="mt-1 text-[12.5px] font-semibold text-emerald-600">{k.trend}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-[1.35fr_1fr] gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between"><div className="text-[15px] font-bold">Sales this month</div><div className="rounded-lg bg-slate-100 px-2.5 py-1 text-[12px] font-semibold text-slate-600">All branches</div></div>
          <svg viewBox={`-6 -10 ${cw + 12} ${ch + 20}`} className="mt-3 h-[300px] w-full overflow-visible">
            <defs><linearGradient id="tour-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#0f172a" stopOpacity="0.16" /><stop offset="100%" stopColor="#0f172a" stopOpacity="0" /></linearGradient></defs>
            {[0, 1, 2, 3].map(i => <line key={i} x1="0" x2={cw} y1={(ch / 3) * i} y2={(ch / 3) * i} stroke="#e2e8f0" />)}
            <path d={`${path} L${cw},${ch} L0,${ch} Z`} fill="url(#tour-area)" style={{ opacity: lineP }} />
            <path d={path} fill="none" stroke="#0f172a" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - lineP} />
            {lineP >= 1 && <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={6} fill="#06b6d4" stroke="#fff" strokeWidth={3} className="tour-in" />}
          </svg>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-[15px] font-bold">Recent sales</div>
          <div className="mt-3 space-y-2">
            {recent.map(r => (
              <Appear key={r.inv} when={t >= r.at} className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-3">
                <div><div className="text-[14px] font-semibold">{r.who}</div><div className="font-mono text-[12px] text-slate-400">{r.inv}</div></div>
                <div className="text-right"><div className="text-[14px] font-bold tabular-nums">{bdt(r.amt)}</div><div className={`text-[12px] font-semibold ${r.pay === "Due" ? "text-amber-600" : "text-slate-500"}`}>{r.pay}</div></div>
              </Appear>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

// ─── Scene 4 · POS checkout ───────────────────────────────────────────────────
const POS_PRODUCTS = [
  { id: "tv", name: "Samsung 43\" Crystal UHD TV", cat: "TV", price: 48500, stock: 12, tone: "from-slate-800 to-slate-950" },
  { id: "fridge", name: "Walton 252L Refrigerator", cat: "Fridge", price: 38900, stock: 7, tone: "from-sky-700 to-sky-900" },
  { id: "ac", name: "LG 1.5 Ton Inverter AC", cat: "AC", price: 62000, stock: 5, tone: "from-cyan-700 to-cyan-900" },
  { id: "phone", name: "Redmi Note 13 · 8/256", cat: "Phone", price: 24999, stock: 31, tone: "from-indigo-700 to-indigo-900" },
  { id: "bar", name: "Sony HT-S100F Soundbar", cat: "Audio", price: 12800, stock: 18, tone: "from-zinc-700 to-zinc-900" },
  { id: "fryer", name: "Philips Air Fryer 4.1L", cat: "Kitchen", price: 9450, stock: 3, tone: "from-emerald-700 to-emerald-900" },
];
const POS_ADDS = [
  { at: 1100, id: "tv" },
  { at: 2200, id: "bar" },
  { at: 3300, id: "fryer" },
];

function ScenePOS({ t }: { t: number }) {
  const cart = POS_ADDS.filter(a => t >= a.at).map(a => POS_PRODUCTS.find(p => p.id === a.id)!);
  const subtotal = cart.reduce((s, p) => s + p.price, 0);
  const discount = t >= 3900 ? 750 : 0;
  const total = subtotal - discount;
  const method = t >= 5000 ? "bKash" : "Cash";
  const paying = t >= 6100 && t < 6700;
  const done = t >= 6700;
  const flash = (id: string) => POS_ADDS.some(a => a.id === id && t >= a.at - 150 && t < a.at + 350);
  return (
    <AppShell active="pos">
      <div className="grid h-full grid-cols-[1fr_400px] gap-6">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <div className="flex h-12 min-w-0 flex-1 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-[14px] text-slate-400"><Glyph d={G.search} size={16} className="shrink-0" />Scan barcode or search</div>
            {["All", "TV", "Kitchen", "Audio"].map((c, i) => <span key={c} className={`rounded-xl px-4 py-3 text-[13px] font-semibold ${i === 0 ? "bg-slate-950 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>{c}</span>)}
          </div>
          <div className="mt-5 grid grid-cols-3 gap-4">
            {POS_PRODUCTS.map(p => (
              <div key={p.id} className={`overflow-hidden rounded-2xl border bg-white transition-all duration-200 ${flash(p.id) ? "scale-[0.97] border-slate-950 ring-4 ring-slate-950/10" : "border-slate-200"}`}>
                <div className={`flex h-[136px] items-end justify-between bg-gradient-to-br ${p.tone} p-3`}>
                  <span className="rounded-md bg-white/15 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-white">{p.cat}</span>
                  <span className={`rounded-md px-2 py-1 text-[11px] font-bold ${p.stock <= 3 ? "bg-amber-300 text-amber-950" : "bg-white/90 text-slate-800"}`}>{p.stock} in stock</span>
                </div>
                <div className="p-3.5">
                  <div className="truncate text-[14px] font-semibold">{p.name}</div>
                  <div className="mt-1 text-[17px] font-black tabular-nums">{bdt(p.price)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div><div className="text-[16px] font-bold">Current sale</div><div className="text-[12.5px] text-slate-500">Walk-in customer · Register 1</div></div>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-[12px] font-semibold text-slate-600">INV-24081</span>
          </div>
          <div className="flex-1 space-y-2 px-5 py-4">
            {cart.length === 0 && <div className="flex h-full items-center justify-center text-[14px] text-slate-400">Tap a product to add it</div>}
            {cart.map(p => (
              <div key={p.id} className="tour-in flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-3">
                <div className="min-w-0"><div className="truncate text-[14px] font-semibold">{p.name}</div><div className="text-[12px] text-slate-500">Qty 1 · {bdt(p.price)}</div></div>
                <div className="pl-3 text-[15px] font-bold tabular-nums">{bdt(p.price)}</div>
              </div>
            ))}
          </div>
          <div className="space-y-2 border-t border-slate-100 px-5 py-4 text-[14px]">
            <div className="flex justify-between text-slate-500"><span>Subtotal</span><span className="tabular-nums">{bdt(subtotal)}</span></div>
            <div className="flex justify-between text-slate-500"><span>Discount</span><span className={`tabular-nums ${discount ? "font-semibold text-emerald-600" : ""}`}>{discount ? `−${bdt(discount)}` : "—"}</span></div>
            <div className="flex justify-between pt-1 text-[22px] font-black"><span>Total</span><span className="tabular-nums">{bdt(total)}</span></div>
            <div className="grid grid-cols-4 gap-2 pt-2">
              {["Cash", "bKash", "Nagad", "Card"].map(m => <span key={m} className={`rounded-lg py-2.5 text-center text-[13px] font-bold transition-all duration-300 ${m === method ? "bg-slate-950 text-white" : "border border-slate-200 text-slate-600"}`}>{m}</span>)}
            </div>
            <div className={`mt-2 flex h-12 items-center justify-center gap-2 rounded-xl text-[15px] font-bold text-white transition-colors duration-300 ${paying || done ? "bg-emerald-600" : "bg-slate-950"}`}>
              {paying ? <><span className="tour-spin h-4 w-4 rounded-full border-2 border-white/40 border-t-white" />Confirming payment…</> : <>Complete sale · {bdt(total)}</>}
            </div>
          </div>
          {done && (
            <div className="tour-pop absolute inset-0 flex flex-col items-center justify-center bg-white/95 p-8 text-center backdrop-blur-sm">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white"><Glyph d={G.check} size={30} /></span>
              <div className="mt-5 text-[24px] font-black tracking-tight">Sale completed</div>
              <div className="mt-1 text-[14px] text-slate-500">{bdt(total)} paid via bKash · INV-24081</div>
              <div className="mt-6 w-full space-y-2 text-left text-[13px]">
                {["Receipt sent by SMS", "Stock updated for 3 products", "Cash book & daily sales updated"].map(s => <div key={s} className="flex items-center gap-2.5 rounded-lg bg-slate-50 px-3 py-2.5 font-semibold"><Check on size={18} />{s}</div>)}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

// ─── Scene 5 · Inventory ──────────────────────────────────────────────────────
function SceneInventory({ t }: { t: number }) {
  const sold = t >= 700;
  const rows = [
    { name: "Samsung 43\" Crystal UHD TV", sku: "SAM-TV43-CU", before: 12, after: 11, min: 4 },
    { name: "Sony HT-S100F Soundbar", sku: "SNY-SB-S100", before: 18, after: 17, min: 5 },
    { name: "Philips Air Fryer 4.1L", sku: "PHL-AF-41", before: 3, after: 2, min: 5 },
    { name: "Walton 252L Refrigerator", sku: "WAL-RF-252", before: 7, after: 7, min: 3 },
    { name: "LG 1.5 Ton Inverter AC", sku: "LG-AC-15I", before: 5, after: 5, min: 2 },
    { name: "Redmi Note 13 · 8/256", sku: "XMI-RN13-8", before: 31, after: 31, min: 8 },
  ];
  const poRaised = t >= 3800;
  const moves = [
    { at: 900, text: "−1 · Samsung 43\" TV", ref: "Sale INV-24081" },
    { at: 1200, text: "−1 · Sony Soundbar", ref: "Sale INV-24081" },
    { at: 1500, text: "−1 · Philips Air Fryer", ref: "Sale INV-24081" },
    { at: 4200, text: "20 ordered · Philips Air Fryer", ref: "PO-1042 · awaiting delivery" },
  ];
  return (
    <AppShell active="inventory">
      <div className="grid h-full grid-cols-[1fr_330px] gap-6">
        <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="grid grid-cols-[2.2fr_1fr_0.8fr_0.8fr_1fr] border-b border-slate-100 bg-slate-50 px-5 py-3 text-[12px] font-bold uppercase tracking-[0.08em] text-slate-500">
            <span>Product</span><span>SKU</span><span className="text-right">On hand</span><span className="text-right">Reorder at</span><span className="text-right">Status</span>
          </div>
          {rows.map(r => {
            const changed = sold && r.after !== r.before;
            const qty = sold ? r.after : r.before;
            const low = qty <= r.min && !(poRaised && r.after === 2);
            const ordered = poRaised && r.after === 2;
            return (
              <div key={r.sku} className={`grid grid-cols-[2.2fr_1fr_0.8fr_0.8fr_1fr] items-center border-b border-slate-100 px-5 py-4 text-[14px] transition-colors duration-700 ${changed && t < 2600 ? "bg-cyan-50" : ""}`}>
                <span className="font-semibold">{r.name}</span>
                <span className="font-mono text-[12.5px] text-slate-500">{r.sku}</span>
                <span className="text-right text-[16px] font-black tabular-nums">
                  {changed && t < 2600 && <span className="tour-in mr-2 text-[12px] font-bold text-cyan-700">−1</span>}
                  {qty}
                </span>
                <span className="text-right tabular-nums text-slate-500">{r.min}</span>
                <span className="text-right">
                  <span className={`inline-block rounded-full px-2.5 py-1 text-[12px] font-bold ${ordered ? "bg-sky-50 text-sky-700" : low ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>{ordered ? "On order" : low ? "Low stock" : "In stock"}</span>
                </span>
              </div>
            );
          })}
          <div className="mt-auto grid grid-cols-3 gap-4 border-t border-slate-100 bg-slate-50 px-5 py-4">
            {[{ l: "Stock value", v: "৳18.6L" }, { l: "Products tracked", v: "1,284" }, { l: "Needs reorder", v: poRaised ? "0" : "1" }].map(x => (
              <div key={x.l}><div className="text-[12px] font-semibold text-slate-500">{x.l}</div><div className="mt-0.5 text-[20px] font-black tabular-nums">{x.v}</div></div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <Appear when={t >= 2200} className="shrink-0 rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex items-center gap-2 text-[14px] font-bold text-amber-900"><Glyph d={G.alert} size={16} />Low stock alert</div>
            <div className="mt-1.5 text-[13px] leading-snug text-amber-800">Philips Air Fryer 4.1L has 2 left, below its reorder level of 5.</div>
            <div className={`mt-4 flex h-11 items-center justify-center gap-2 rounded-xl text-[14px] font-bold transition-colors duration-300 ${poRaised ? "bg-emerald-600 text-white" : "bg-slate-950 text-white"}`}>
              {poRaised ? <><Glyph d={G.check} size={15} />PO-1042 sent to supplier</> : <><Glyph d={G.truck} size={15} />Create purchase order</>}
            </div>
          </Appear>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-[15px] font-bold">Stock movements</div>
            <div className="mt-1 text-[12.5px] text-slate-500">Append-only history, live</div>
            <div className="mt-4 space-y-2">
              {moves.map(m => (
                <Appear key={m.text} when={t >= m.at} className="rounded-xl bg-slate-50 px-3.5 py-2.5">
                  <div className={`text-[14px] font-bold ${m.text.startsWith("20") ? "text-sky-700" : "text-slate-900"}`}>{m.text}</div>
                  <div className="text-[12px] text-slate-500">{m.ref}</div>
                </Appear>
              ))}
            </div>
          </div>
        </div>
      </div>
      <Toast when={t >= 4100 && t < 6600} title="Purchase order PO-1042 sent" sub="20 × Philips Air Fryer 4.1L to Philips BD Distributors. Stock is added when you receive it." />
    </AppShell>
  );
}

// ─── Scene 6 · Reports + closing card ─────────────────────────────────────────
function SceneReports({ t }: { t: number }) {
  const bars = [
    { d: "Sat", v: 62 }, { d: "Sun", v: 48 }, { d: "Mon", v: 71 }, { d: "Tue", v: 66 }, { d: "Wed", v: 83 }, { d: "Thu", v: 92 }, { d: "Fri", v: 78 },
  ];
  const top = [
    { n: "Samsung 43\" Crystal UHD TV", v: 92, amt: "৳4.36L" },
    { n: "LG 1.5 Ton Inverter AC", v: 74, amt: "৳3.10L" },
    { n: "Redmi Note 13 · 8/256", v: 58, amt: "৳2.25L" },
    { n: "Walton 252L Refrigerator", v: 41, amt: "৳1.56L" },
  ];
  const closing = t >= 4300;
  return (
    <div className="relative h-full">
      <AppShell active="reports" action={<span className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[14px] font-bold text-slate-800"><Glyph d={G.download} size={16} />Export</span>}>
        <div className="grid grid-cols-4 gap-4">
          {[
            { l: "Revenue · this month", v: `৳${(count(1840, t, 200) / 100).toFixed(2)}L` },
            { l: "Gross profit", v: `৳${(count(412, t, 300) / 100).toFixed(2)}L` },
            { l: "Profit margin", v: `${(count(224, t, 400) / 10).toFixed(1)}%` },
            { l: "Average basket", v: bdt(count(7640, t, 500)) },
          ].map(k => (
            <div key={k.l} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-[13px] font-semibold text-slate-500">{k.l}</div>
              <div className="mt-2 text-[28px] font-black tracking-tight tabular-nums">{k.v}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-[1.1fr_1fr] gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between"><div className="text-[15px] font-bold">Daily sales · last 7 days</div><span className="flex items-center gap-1 text-[13px] font-bold text-emerald-600"><Glyph d={G.trend} size={15} />+18%</span></div>
            <div className="mt-5 flex h-[330px] items-end gap-4">
              {bars.map((b, i) => (
                <div key={b.d} className="flex flex-1 flex-col items-center gap-2">
                  <div className="flex h-[300px] w-full items-end">
                    <div className={`w-full rounded-t-lg ${i === 5 ? "bg-cyan-500" : "bg-slate-900"}`} style={{ height: `${b.v * prog(t, 500 + i * 110, 700)}%` }} />
                  </div>
                  <span className="text-[12px] font-semibold text-slate-500">{b.d}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-[15px] font-bold">Top products</div>
            <div className="mt-5 space-y-6">
              {top.map((p, i) => (
                <div key={p.n}>
                  <div className="flex justify-between text-[14px]"><span className="font-semibold">{p.n}</span><span className="font-bold tabular-nums">{p.amt}</span></div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-slate-900" style={{ width: `${p.v * prog(t, 1100 + i * 150, 800)}%` }} /></div>
                </div>
              ))}
            </div>
            <div className="mt-8 grid grid-cols-3 gap-2 border-t border-slate-100 pt-5 text-center">
              {[{ b: "Main · Dhaka", v: "54%" }, { b: "Uttara", v: "29%" }, { b: "Chattogram", v: "17%" }].map(b => (
                <div key={b.b} className="rounded-xl bg-slate-50 py-2.5"><div className="text-[17px] font-black">{b.v}</div><div className="text-[11.5px] text-slate-500">{b.b}</div></div>
              ))}
            </div>
          </div>
        </div>
        <Toast when={t >= 3000 && t < 4300} title="Monthly report exported" sub="sales-report-december.xlsx is ready to share with your accountant." />
      </AppShell>
      {closing && (
        <div className="tour-fade absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950 text-center text-white">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(6,182,212,0.22),transparent_55%)]" />
          <img src={devEngineLogoWhite} alt="" className="tour-pop relative w-[260px]" />
          <div className="tour-in relative mt-8 text-[56px] font-black leading-none tracking-[-0.025em]" style={{ animationDelay: "200ms" }}>Your business, in motion.</div>
          <div className="tour-in relative mt-5 text-[18px] text-slate-400" style={{ animationDelay: "380ms" }}>Register · Sell · Track stock · Grow — all in one workspace.</div>
          <div className="tour-in relative mt-9 flex h-14 items-center gap-2 rounded-2xl bg-white px-7 text-[16px] font-bold text-slate-950" style={{ animationDelay: "520ms" }}>Start your 14-day free trial <Glyph d={G.arrow} size={17} /></div>
        </div>
      )}
    </div>
  );
}

// ─── Cursor ───────────────────────────────────────────────────────────────────
function Cursor({ chapterId, t }: { chapterId: string; t: number }) {
  const path = CURSOR[chapterId] ?? [];
  let current = path[0] ?? { at: 0, x: W / 2, y: H / 2 };
  for (const wp of path) if (wp.at <= t) current = wp;
  const clicking = current.click && t - current.at >= 420 && t - current.at < 760;
  const ripple = current.click && t - current.at >= 420 && t - current.at < 1000;
  return (
    <div className="pointer-events-none absolute left-0 top-0 z-40" style={{ transform: `translate(${current.x}px, ${current.y}px)`, transition: "transform 650ms cubic-bezier(.45,.05,.2,1)" }}>
      {ripple && <span key={`${chapterId}-${current.at}`} className="tour-ripple absolute -left-5 -top-5 h-10 w-10 rounded-full border-2 border-cyan-400" />}
      <svg width="26" height="26" viewBox="0 0 24 24" className="relative drop-shadow-[0_3px_6px_rgba(15,23,42,0.35)] transition-transform duration-150" style={{ transform: clicking ? "scale(0.86)" : "scale(1)" }} aria-hidden="true">
        <path d="M4 2.5l15.5 9-7 1.6-3.2 6.6z" fill="#0f172a" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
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
    <section id="tour" ref={rootRef} aria-label="DevEngine POS product walkthrough" className="relative pb-20 sm:pb-24">
      <div className="pointer-events-none absolute inset-x-[6%] top-[8%] h-[70%] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(6,182,212,0.20),rgba(59,130,246,0.10)_45%,transparent_70%)] blur-3xl" />

      {/* Desktop monitor */}
      <div className="landing-reveal-delayed relative mx-auto max-w-[1240px]">
        <div className="rounded-[18px] bg-gradient-to-b from-slate-700 to-slate-900 p-[6px] shadow-[0_50px_120px_-20px_rgba(15,23,42,0.45),0_0_0_1px_rgba(15,23,42,0.08)] sm:rounded-[30px] sm:p-[12px]">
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
        <div className="mx-auto h-2 w-[34%] rounded-t-sm rounded-b-[10px] bg-gradient-to-b from-slate-300 to-slate-400 shadow-[0_18px_30px_-12px_rgba(15,23,42,0.45)] sm:h-3" />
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
              <p className="mt-1 max-w-xl text-[15px] leading-relaxed text-slate-600">{chapter.caption}</p>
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
