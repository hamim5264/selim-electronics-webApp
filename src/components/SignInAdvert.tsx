import React from "react";
import devEngineLogoWhite from "../../asstes/images/devengine_pos_landscape_white.png";

/*
 * Static promotional panel for the workspace sign-in screen.
 * Deliberately not animated: a single, large "advert" composition that sells
 * the product while the user signs in. All figures are illustrative demo data.
 */

const Glyph = ({ d, size = 16, className = "" }: { d: string; size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <path d={d} />
  </svg>
);

const D = {
  check: "M20 6L9 17l-5-5",
  alert: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 8v4 M12 16h.01",
  pos: "M3 3h2l.4 2 M7 13h10l4-8H5.4 M7 13L5.4 5 M7 13l-2 4h12 M9 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2 M17 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2",
  stock: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4",
  reports: "M3 3v18h18 M18 9l-5-5-4 4-3-3",
  trend: "M23 6l-9.5 9.5-5-5L1 18 M17 6h6v6",
  arrow: "M5 12h14 M12 5l7 7-7 7",
  lock: "M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2z M7 11V7a5 5 0 0 1 10 0v4",
};

const BRANCHES = [
  { name: "Main branch · Dhaka", amount: "৳1,32,400", share: 54 },
  { name: "Uttara", amount: "৳72,100", share: 29 },
  { name: "Chattogram", amount: "৳44,100", share: 17 },
];

const WEEK = [46, 58, 51, 67, 62, 84, 74];

const FEATURES = [
  { d: D.pos, title: "Sell in seconds", text: "Barcode, split payment, bKash and Nagad at every counter." },
  { d: D.stock, title: "Stock that updates itself", text: "Every sale and purchase moves stock, branch by branch." },
  { d: D.reports, title: "Numbers you can trust", text: "Profit, dues and cash flow, consolidated or per branch." },
];

export default function SignInAdvert({ onRegister }: { onRegister: () => void }) {
  return (
    <aside className="relative order-2 flex flex-col overflow-hidden bg-slate-950 px-6 py-10 text-white sm:px-10 lg:order-1 lg:min-h-[100dvh] lg:px-14 lg:py-12">
      {/* Background */}
      <div className="pointer-events-none absolute -left-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-cyan-500/20 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-48 -right-32 h-[30rem] w-[30rem] rounded-full bg-blue-600/20 blur-[120px]" />
      <div className="signin-advert-grid pointer-events-none absolute inset-0" />

      {/* Header */}
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <img src={devEngineLogoWhite} alt="DevEngine POS" className="w-[190px]" />
        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-300">
          <Glyph d={D.lock} size={12} className="text-cyan-300" />
          Secure business workspace
        </span>
      </div>

      {/* Advert */}
      <div className="signin-advert-in relative my-auto pt-12 lg:pt-10">
        <span className="inline-flex items-center gap-2 rounded-full bg-cyan-400/10 px-3.5 py-1.5 text-[12px] font-semibold text-cyan-200 ring-1 ring-cyan-300/25">
          <span className="rounded-full bg-cyan-300 px-1.5 py-px text-[10px] font-black uppercase tracking-wider text-slate-950">New</span>
          Multi-branch inventory and transfers
        </span>
        <h1 className="mt-6 max-w-[14ch] text-[clamp(2.6rem,4.6vw,5rem)] font-black leading-[1] tracking-[-0.03em]">
          Run every branch from <span className="bg-gradient-to-r from-cyan-300 to-sky-400 bg-clip-text text-transparent">one screen.</span>
        </h1>
        <p className="mt-5 max-w-[34rem] text-[16px] leading-relaxed text-slate-300">
          Sales, stock, customers and cash flow for every counter and every branch — live, secure and built for retail in Bangladesh.
        </p>

        {/* Product composition */}
        <div className="relative mt-12 max-w-[640px] pb-8 pr-4 sm:pr-10">
          <div className="absolute -top-5 right-0 z-10 hidden items-center gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50 px-4 py-2.5 text-slate-900 shadow-2xl shadow-black/30 sm:flex">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-200 text-amber-900"><Glyph d={D.alert} size={14} /></span>
            <div>
              <div className="text-[12.5px] font-bold">Low stock · Air Fryer 4.1L</div>
              <div className="text-[11px] text-slate-600">PO-1042 sent to supplier</div>
            </div>
          </div>

          <div className="rounded-[26px] bg-white p-6 pb-16 text-slate-950 shadow-[0_40px_100px_-20px_rgba(0,0,0,0.7)] ring-1 ring-white/10">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Live · Today · All branches</div>
                <div className="mt-2 text-[clamp(1.9rem,3vw,2.6rem)] font-black leading-none tracking-tight tabular-nums">৳2,48,600</div>
                <div className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-bold text-emerald-600"><Glyph d={D.trend} size={14} />+14.2% vs yesterday</div>
              </div>
            </div>
            <div className="mt-6 grid gap-6 sm:grid-cols-[1.15fr_1fr]">
              <div className="space-y-3.5">
                {BRANCHES.map(b => (
                  <div key={b.name}>
                    <div className="flex justify-between text-[13px]"><span className="font-semibold text-slate-700">{b.name}</span><span className="font-bold tabular-nums">{b.amount}</span></div>
                    <div className="mt-1.5 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-slate-900" style={{ width: `${b.share}%` }} /></div>
                  </div>
                ))}
              </div>
              <div className="hidden flex-col sm:flex">
                <div className="flex flex-1 items-end gap-2">
                  {WEEK.map((v, i) => <div key={i} className={`flex-1 rounded-t-md ${i === 5 ? "bg-cyan-500" : "bg-slate-200"}`} style={{ height: `${v}%` }} />)}
                </div>
                <div className="mt-2 flex justify-between text-[10.5px] font-semibold text-slate-400">{["S", "S", "M", "T", "W", "T", "F"].map((d, i) => <span key={i} className="flex-1 text-center">{d}</span>)}</div>
              </div>
            </div>
          </div>

          <div className="absolute bottom-0 left-6 z-10 flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/90 px-4 py-3 shadow-2xl shadow-black/40 backdrop-blur sm:left-10">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white"><Glyph d={D.check} size={17} /></span>
            <div>
              <div className="text-[13px] font-bold">Sale completed · ৳70,000</div>
              <div className="text-[11.5px] text-slate-400">Paid via bKash · INV-24081 · Register 1</div>
            </div>
          </div>
        </div>

        {/* Features */}
        <div className="mt-10 grid max-w-[680px] gap-5 sm:grid-cols-3">
          {FEATURES.map(f => (
            <div key={f.title}>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.07] text-cyan-300 ring-1 ring-white/10"><Glyph d={f.d} size={18} /></span>
              <div className="mt-3 text-[14.5px] font-bold">{f.title}</div>
              <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{f.text}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Offer */}
      <div className="relative mt-12 flex flex-col gap-5 rounded-2xl border border-white/10 bg-gradient-to-r from-white/[0.08] to-white/[0.02] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-[15px] font-bold">14-day free trial on every plan</div>
          <div className="mt-1 text-[13px] text-slate-400">No card required · Cash, bKash, Nagad and card ready from day one.</div>
        </div>
        <button type="button" onClick={onRegister} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-[14px] font-bold text-slate-950 transition hover:bg-slate-200">
          Start free trial <Glyph d={D.arrow} size={15} />
        </button>
      </div>
      <div className="relative mt-6 text-[12px] text-slate-500">© {new Date().getFullYear()} DevEngine POS · Built by DevEngine</div>
    </aside>
  );
}
