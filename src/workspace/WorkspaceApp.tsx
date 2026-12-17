// DevEngine Super Admin workspace (docs/phase-B-super-admin.md). Route: /workspace/:section/:id?/:tab?
// Sign-in, black sidebar shell (drawer below 1024px), role-aware sections over the mock store.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useMockDb } from "../data/mock/store";
import { apiOn } from "../api/config";
import { lock } from "./database/pass";
import { usePlatformSession } from "../api/platformSession";
import { loadPlatformState, useLoadPlatformState, usePlatformDb, usePlatformStatus } from "./connected/platformState";
import type { AuditCategory, PlatformState } from "../platform/platformState";
import { BrandIcon, DevEngineLogo } from "../marketing/brand";
import Avatar from "../ui/Avatar";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { useToast } from "../ui/Toast";
import { ROLE_LABEL } from "./logic";
import { logContent, switchMember } from "./actions";
import { useMember, WsNav, type WsRoute } from "./kit";
import { connected, useWsDb } from "./wsData";
import Overview from "./sections/Overview";
import { ShopPicture } from "./sections/shopParts";
import { brand, say, useBrand } from "../brand";

const Applications = lazy(() => import("./sections/Applications"));
const Shops = lazy(() => import("./sections/Shops"));
const Shop360 = lazy(() => import("./sections/Shop360"));
const Plans = lazy(() => import("./sections/Plans"));
const Catalogue = lazy(() => import("./sections/Catalogue"));
const Flags = lazy(() => import("./sections/Catalogue").then(m => ({ default: m.Flags })));
const StoreDesigns = lazy(() => import("./sections/StoreDesigns"));
const Addons = lazy(() => import("./sections/Catalogue").then(m => ({ default: m.Addons })));
const Billing = lazy(() => import("./sections/Billing"));
const Announcements = lazy(() => import("./sections/Announcements"));
const Couriers = lazy(() => import("./sections/Couriers"));
const Support = lazy(() => import("./sections/Support"));
const Audit = lazy(() => import("./sections/Audit"));
const Team = lazy(() => import("./sections/Team"));
const Database = lazy(() => import("./database"));
const Settings = lazy(() => import("./sections/Settings"));
const WebsiteContent = lazy(() => import("./sections/WebsiteContent"));

type NavItem = { id: string; label: string; icon: string; badge?: (c: Counts) => number };
type Counts = { apps: number; tickets: number; pastDue: number; problems: number };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Operate", items: [
    { id: "overview", label: "Overview", icon: "dashboard" },
    { id: "applications", label: "Applications", icon: "shield", badge: c => c.apps },
    { id: "shops", label: "Shops", icon: "store", badge: c => c.pastDue },
    { id: "support", label: "Support desk", icon: "help", badge: c => c.tickets },
  ] },
  { group: "Sell", items: [
    { id: "plans", label: "Plans", icon: "layers" },
    { id: "addons", label: "Add-ons", icon: "package" },
    { id: "store-designs", label: "Store designs", icon: "layers" },
    { id: "catalogue", label: "Catalogue", icon: "book" },
    ...(apiOn("platform") ? [{ id: "couriers", label: "Couriers", icon: "truck" }] : []), // in the prototype couriers are fixed
    { id: "flags", label: "Feature flags", icon: "zap" },
    { id: "billing", label: "Billing", icon: "wallet" },
  ] },
  { group: "Engage", items: [
    { id: "announcements", label: "Announcements", icon: "send" },
    { id: "content", label: "Website content", icon: "globe" },
  ] },
  { group: "Admin", items: [
    { id: "team", label: "Team", icon: "employees" },
    { id: "audit", label: "Audit log", icon: "activity" },
    ...(apiOn("platform") ? [{ id: "database", label: "Database", icon: "database" }] : []), // the prototype has none
    { id: "settings", label: "Settings", icon: "settings", badge: c => c.problems },
  ] },
];
const ALL = NAV.flatMap(g => g.items);
const SESSION_KEY = "devengine_ws_session";
const ConnectedSignIn = lazy(() => import("./ConnectedSignIn"));
const SiteContentEditor = lazy(() => import("./sections/SiteContentEditor"));
const Account = lazy(() => import("./connected/Account"));
const InviteAccept = lazy(() => import("./ConnectedSignIn").then(m => ({ default: m.InviteAccept })));
/** Sections that load their own data; all others read GET /platform/state, loaded again each time one opens. */
const OWN_DATA = new Set(["applications", "account"]);

export type LegacyBridge = {
  state: PlatformState;
  onUpdateState: (updater: (prev: PlatformState) => PlatformState, noticeText: string, category?: AuditCategory, target?: string) => void;
  onResetState: () => void;
};

export default function WorkspaceApp({ segments, navigate, onExit, onOpenShopAdmin, onOpenStorefront, legacy }: {
  /** path segments after /workspace */
  segments: string[];
  navigate: (path: string) => void;
  onExit: () => void;
  onOpenShopAdmin: (slug: string) => void;
  onOpenStorefront: (slug: string) => void;
  legacy: LegacyBridge;
}) {
  const route: WsRoute = { section: segments[0] && segments[0] !== "dashboard" ? segments[0] : "overview", id: segments[1], tab: segments[2] };
  const go = (path: string) => navigate(`/workspace${path.startsWith("/") ? path : `/${path}`}`);
  if (apiOn("platform")) return <ConnectedWorkspace route={route} go={go} onExit={onExit} onOpenShopAdmin={onOpenShopAdmin} onOpenStorefront={onOpenStorefront} legacy={legacy} />;
  return <MockWorkspace route={route} go={go} segments={segments} onExit={onExit} onOpenShopAdmin={onOpenShopAdmin} onOpenStorefront={onOpenStorefront} legacy={legacy} />;
}

type WsProps = { route: WsRoute; go: (path: string) => void; onExit: () => void; onOpenShopAdmin: (slug: string) => void; onOpenStorefront: (slug: string) => void; legacy: LegacyBridge };

/** API mode: real Super Admin sign-in, and every section from the server. */
function ConnectedWorkspace({ route, go, onExit, onOpenShopAdmin, onOpenStorefront, legacy }: WsProps) {
  const session = usePlatformSession();
  const spinner = <div className="flex min-h-dvh items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>;
  useEffect(() => { if (session.status === "signedOut") lock(); }, [session.status]); // the database closes with the sign-in
  if (route.section === "invite") return <Suspense fallback={spinner}><InviteAccept onDone={() => go("/applications")} /></Suspense>;
  if (session.status === "loading") return spinner;
  if (session.status === "signedOut") return <Suspense fallback={spinner}><ConnectedSignIn onBack={onExit} /></Suspense>;
  return (
    <WsNav.Provider value={{ route, go, openShopAdmin: onOpenShopAdmin, openStorefront: onOpenStorefront }}>
      <LoadSnapshot />
      <Shell route={route} go={go} onExit={onExit} onSignOut={() => { void session.logout().then(onExit); }}>
        <Suspense fallback={<div className="flex h-64 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>}>
          {!OWN_DATA.has(route.section) ? <ServerData section={route.section}><Section route={route} legacy={legacy} /></ServerData> : <Section route={route} legacy={legacy} />}
        </Suspense>
      </Shell>
    </WsNav.Provider>
  );
}

function LoadSnapshot() {
  useLoadPlatformState();
  return null;
}

/** Loads the server snapshot for the section; shows loading and error states instead of stale or empty screens. */
function ServerData({ section, children }: { section: string; children: React.ReactNode }) {
  const status = usePlatformStatus();
  useEffect(() => { void loadPlatformState(); }, [section]);
  if (status.error && !status.loadedAt) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-neutral-200 bg-white p-6 text-center">
        <p className="text-[15px] font-semibold text-black">Couldn't load this page</p>
        <p className="mt-1 text-[13px] text-neutral-500">{status.error}</p>
        <Button className="mt-4" onClick={() => void loadPlatformState()}>Try again</Button>
      </div>
    );
  }
  if (!status.loadedAt) return <div className="flex h-64 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>;
  return <>{children}</>;
}

function MockWorkspace({ route, go, segments, onExit, onOpenShopAdmin, onOpenStorefront, legacy }: WsProps & { segments: string[] }) {
  const [signedIn, setSignedIn] = useState(() => sessionStorage.getItem(SESSION_KEY) === "1");

  if (!signedIn) return <SignIn onDone={() => { sessionStorage.setItem(SESSION_KEY, "1"); setSignedIn(true); if (!segments.length) go("/overview"); }} onBack={onExit} />;

  return (
    <WsNav.Provider value={{ route, go, openShopAdmin: onOpenShopAdmin, openStorefront: onOpenStorefront }}>
      <Shell route={route} go={go} onExit={onExit} onSignOut={() => { sessionStorage.removeItem(SESSION_KEY); setSignedIn(false); onExit(); }}>
        <Suspense fallback={<div className="flex h-64 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>}>
          <Section route={route} legacy={legacy} />
        </Suspense>
      </Shell>
    </WsNav.Provider>
  );
}

function Section({ route, legacy }: { route: WsRoute; legacy: LegacyBridge }) {
  switch (route.section) {
    case "applications": return <Applications />;
    case "shops": return route.id ? <Shop360 /> : <Shops />;
    case "plans": return <Plans />;
    case "catalogue": return <Catalogue />;
    case "couriers": return <Couriers />;
    case "flags": return <Flags />;
    case "addons": return <Addons />;
    case "store-designs": return <StoreDesigns />;
    case "billing": return <Billing />;
    case "announcements": return <Announcements />;
    case "content": return connected ? <SiteContentEditor /> : <Content legacy={legacy} />;
    case "support": return <Support />;
    case "audit": return <Audit />;
    case "team": return <Team />;
    case "database": return connected ? <Database /> : <Overview />;
    case "settings": return <Settings />;
    case "account": return connected ? <Account /> : <Overview />;
    default: return <Overview />;
  }
}

/** The prototype's website editor (landing, pricing copy, guest app). */
function Content({ legacy }: { legacy: LegacyBridge }) {
  return (
    <div className="ws-legacy space-y-4">
      <WebsiteContent
        state={legacy.state}
        onUpdateState={(fn, notice, cat, target) => { legacy.onUpdateState(fn, notice, cat, target); logContent(notice); }}
      />
    </div>
  );
}

// ── sign-in (doc §3: email + password + 6-digit TOTP, mock code 123456) ─────────
function SignIn({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const members = useMockDb(d => d.platform.members);
  const [email, setEmail] = useState("hamim@devengine.app");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<"password" | "totp">("password");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (step === "totp") codeRef.current?.focus(); }, [step]);

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    const m = members.find(x => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!m) return setError(say("No DevEngine staff account with that email."));
    if (m.status === "disabled") return setError("This account is disabled. Ask an owner.");
    if (password.length < 6) return setError("Enter your password (any 6+ characters in the demo).");
    setError("");
    setStep("totp");
  };
  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (code !== "123456") return setError("Wrong code. In the demo the code is 123456.");
    const m = members.find(x => x.email.toLowerCase() === email.trim().toLowerCase());
    if (m) switchMember(m.id);
    onDone();
  };
  const input = "h-12 w-full rounded-xl border border-white/15 bg-white/[0.06] px-4 text-[15px] text-white placeholder:text-neutral-500 focus:border-brand focus:outline-none";

  return (
    <main className="grid min-h-[100dvh] bg-[#0a0a0a] text-white lg:grid-cols-2">
      <section className="flex flex-col justify-between p-6 sm:p-10">
        <button onClick={onBack} className="inline-flex w-fit items-center gap-1 text-[13px] font-semibold text-neutral-400 hover:text-white"><Icon name="chevronLeft" size={15} /> devengine.app</button>
        <div className="mx-auto w-full max-w-sm py-10">
          <DevEngineLogo tone="light" />
          <h1 className="mt-8 text-[28px] font-bold tracking-tight">Super Admin</h1>
          <p className="mt-1 text-[14px] text-neutral-400">For {brand.short} staff only. Every action is audited.</p>
          {step === "password" ? (
            <form onSubmit={submitPassword} className="mt-8 space-y-3">
              <label className="block text-[12.5px] font-semibold text-neutral-300">Work email<input className={`${input} mt-1.5`} type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} /></label>
              <label className="block text-[12.5px] font-semibold text-neutral-300">Password<input className={`${input} mt-1.5`} type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" /></label>
              {error && <p role="alert" className="text-[13px] text-red-400">{error}</p>}
              <Button type="submit" variant="brand" size="lg" block>Continue</Button>
            </form>
          ) : (
            <form onSubmit={submitCode} className="mt-8 space-y-3">
              <label className="block text-[12.5px] font-semibold text-neutral-300">6-digit code from your authenticator app
                <input ref={codeRef} className={`${input} mt-1.5 text-center font-mono text-[22px] tracking-[0.5em]`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} placeholder="000000" />
              </label>
              {error && <p role="alert" className="text-[13px] text-red-400">{error}</p>}
              <Button type="submit" variant="brand" size="lg" block disabled={code.length !== 6}>Verify & sign in</Button>
              <button type="button" onClick={() => { setStep("password"); setCode(""); setError(""); }} className="w-full text-center text-[13px] text-neutral-400 hover:text-white">Use a different account</button>
            </form>
          )}
          <div className="mt-8 rounded-xl border border-white/10 p-3 text-[12px] leading-relaxed text-neutral-400">
            Demo: any staff email below, any password (6+), code <b className="text-brand">123456</b>.
            <div className="mt-2 flex flex-wrap gap-1.5">{members.filter(m => m.status === "active").map(m => <button key={m.id} type="button" onClick={() => { setEmail(m.email); setStep("password"); }} className="rounded-full bg-white/10 px-2 py-0.5 text-neutral-200 hover:bg-white/20">{ROLE_LABEL[m.role]}</button>)}</div>
          </div>
        </div>
        <p className="text-[12px] text-neutral-600">© {brand.short} · Dhaka</p>
      </section>
      <aside className="relative hidden overflow-hidden border-l border-white/10 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(0,212,240,0.18),transparent_55%)]" />
        <div className="relative flex h-full flex-col justify-center p-14">
          <div className="max-w-md space-y-4">
            {[["shield", "Verify new shops", "Trade licence, NID and a checklist before any shop goes live."], ["layers", "Sell with plans", "Versioned plans, add-ons and overrides that the shop app obeys instantly."], ["activity", "Everything audited", "Who did what, when, why: before and after, exportable."]].map(([i, t, d]) => (
              <div key={t} className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-black"><Icon name={i} size={18} /></span>
                <div><div className="font-semibold">{t}</div><div className="mt-0.5 text-[13px] text-neutral-400">{d}</div></div>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </main>
  );
}

// ── shell: floating "control dock" + floating header (the look of the original Super Admin) ──
function useCounts(): Counts {
  return apiOn("platform") ? useServerCounts() : useMockCounts(); // the flag is fixed per build
}
/** API mode: counts from the last server snapshot. */
function useServerCounts(): Counts {
  const tickets = usePlatformDb(d => d.platform.tickets.filter(t => t.status === "open").length);
  const pastDue = usePlatformDb(d => d.tenants.filter(t => t.status === "past_due" || t.status === "restricted").length);
  const apps = usePlatformDb(d => d.platform.waiting?.length ?? 0);
  const problems = usePlatformDb(d => (d.platform.trouble?.problems ?? 0) + (d.platform.trouble?.jobsStopped ? 1 : 0));
  return { apps, tickets, pastDue, problems };
}
function useMockCounts(): Counts {
  const apps = useMockDb(d => d.platform.applications.filter(a => a.status === "pending").length);
  const tickets = useMockDb(d => d.platform.tickets.filter(t => t.status === "open").length);
  const pastDue = useMockDb(d => d.tenants.filter(t => t.status === "past_due" || t.status === "restricted").length);
  return { apps, tickets, pastDue, problems: 0 };
}

const DOCK_KEY = "devengine_ws_dock_expanded";

/** Dock body: brand tile, grouped nav, profile + expand toggle. `compact` = icon-only pill. */
function DockContents({ compact, active, go, onToggle, onTip }: {
  compact: boolean; active: string; go: (p: string) => void; onToggle?: () => void;
  onTip?: (tip: { label: string; badge: number; el: HTMLElement } | null) => void;
}) {
  const c = useCounts();
  const me = useMember();
  const nav = useRef<HTMLElement>(null);
  // on a short screen the last pages sit below the edge: bring the open one into view
  useEffect(() => { nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" }); }, [active, compact]);
  return (
    <>
      <div className={`flex items-center border-b border-white/10 ${compact ? "justify-center pb-2" : "justify-between gap-2 px-1 pb-2.5"}`}>
        <button type="button" onClick={() => go("/overview")} title={say("DevEngine POS · Overview")} className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] transition hover:border-white/30 hover:bg-white/10">
          <BrandIcon className="h-5 w-5" />
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-[#050505]" hidden={connected} />
        </button>
        {!compact && (
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12px] font-extrabold tracking-tight text-white">Control Dock</div>
            <div className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-brand">{connected ? "Super Admin" : "99.98% Live"}</div>
          </div>
        )}
      </div>

      <nav ref={nav} aria-label="Super Admin navigation" className="my-2 min-h-0 flex-1 overflow-y-auto px-0.5">
        {NAV.map((g, gi) => (
          <div key={g.group} className={gi > 0 ? "mt-2 border-t border-white/10 pt-2" : ""}>
            {!compact && <p className="mb-1.5 px-2 text-[9.5px] font-bold uppercase tracking-[0.18em] text-neutral-500">{g.group}</p>}
            <div className="space-y-1">
              {g.items.map(it => {
                const on = active === it.id;
                const n = it.badge?.(c) ?? 0;
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => go(`/${it.id}`)}
                    onMouseEnter={compact && onTip ? e => onTip({ label: it.label, badge: n, el: e.currentTarget }) : undefined}
                    onMouseLeave={compact && onTip ? () => onTip(null) : undefined}
                    onFocus={compact && onTip ? e => onTip({ label: it.label, badge: n, el: e.currentTarget }) : undefined}
                    onBlur={compact && onTip ? () => onTip(null) : undefined}
                    aria-label={it.label}
                    aria-current={on ? "page" : undefined}
                    className={`group relative flex w-full items-center transition-all duration-150 ${compact ? "mx-auto h-9 w-9 justify-center rounded-xl" : "gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-semibold"} ${on ? "bg-white text-black shadow-[0_6px_18px_-4px_rgba(255,255,255,0.28)]" : "text-neutral-300 hover:bg-white/[0.09] hover:text-white"}`}
                  >
                    <Icon name={it.icon} size={16} stroke={on ? 2.1 : 1.85} className={on ? "text-brand-ink" : ""} />
                    {!compact && <span className="truncate">{it.label}</span>}
                    {n > 0 && (compact
                      ? <span className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-black ring-2 ring-[#050505] ${on ? "bg-black text-white" : "bg-brand text-black"}`}>{n}</span>
                      : <span className={`ml-auto flex h-4 min-w-4 items-center justify-center rounded-full px-1.5 text-[9.5px] font-black ${on ? "bg-black text-white" : "bg-brand text-black"}`}>{n}</span>)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className={`flex border-t border-white/10 ${compact ? "flex-col items-center gap-1.5 pt-2" : "items-center justify-between gap-2 pt-2.5"}`}>
        <button type="button" onClick={() => go(connected ? "/account" : "/team")} title={`${me.name} (${ROLE_LABEL[me.role]})`} className={`flex items-center gap-2 rounded-xl transition hover:bg-white/10 ${compact ? "h-9 w-9 justify-center" : "min-w-0 flex-1 px-1.5 py-1"}`}>
          <Avatar src={me.avatar} name={me.name} size={28} square light />
          {!compact && <span className="min-w-0 text-left"><b className="block truncate text-[12px] font-bold text-white">{me.name}</b><small className="block truncate text-[10px] text-neutral-400">{ROLE_LABEL[me.role]}</small></span>}
        </button>
        {onToggle && (
          <button type="button" onClick={onToggle} title={compact ? "Expand dock" : "Compact dock"} aria-label={compact ? "Expand dock" : "Compact dock"} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-neutral-300 transition hover:border-white/30 hover:bg-white/15 hover:text-white">
            <Icon name={compact ? "chevronRight" : "chevronLeft"} size={14} />
          </button>
        )}
      </div>
    </>
  );
}

/** Command search: pages + shops. Used inline in the header (desktop) and under it (phone). */
function useSearchHits(q: string) {
  const tenants = useWsDb(d => d.tenants);
  return useMemo(() => {
    const s = q.trim().toLowerCase();
    const pages = ALL.filter(i => !s || i.label.toLowerCase().includes(s));
    const shops = s ? tenants.filter(t => `${t.name} ${t.slug} ${t.ownerName} ${t.ownerPhone}`.toLowerCase().includes(s)).slice(0, 5) : [];
    return { pages, shops };
  }, [q, tenants]);
}
function SearchResults({ q, active, onPick }: { q: string; active: string; onPick: (path: string) => void }) {
  const { pages, shops } = useSearchHits(q);
  return (
    <div className="max-h-[340px] overflow-y-auto p-1.5">
      <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-black uppercase tracking-[0.15em] text-neutral-400">Platform pages</p>
      {pages.length ? pages.map(p => (
        <button key={p.id} type="button" onMouseDown={e => e.preventDefault()} onClick={() => onPick(`/${p.id}`)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition ${active === p.id ? "bg-neutral-100" : "hover:bg-neutral-50"}`}>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700"><Icon name={p.icon} size={15} /></span>
          <span className="text-[12.5px] font-bold text-black">{p.label}</span>
          <span className="ml-auto text-[11px] font-medium text-neutral-400">Open →</span>
        </button>
      )) : <p className="px-3 py-3 text-[12px] text-neutral-500">No pages match "{q}".</p>}
      {shops.length > 0 && (
        <>
          <p className="px-2.5 pb-1 pt-3 text-[10px] font-black uppercase tracking-[0.15em] text-neutral-400">Shops</p>
          {shops.map(t => (
            <button key={t.id} type="button" onMouseDown={e => e.preventDefault()} onClick={() => onPick(`/shops/${t.id}`)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-neutral-50">
              <ShopPicture t={t} size={28} />
              <span className="min-w-0"><b className="block truncate text-[12.5px] text-black">{t.name}</b><small className="text-[11px] text-neutral-500">/{t.slug} · {t.district}</small></span>
              <span className="ml-auto text-[11px] text-neutral-400">Inspect →</span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}

/** Close a popover when clicking outside it. */
function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open, close]);
  return ref;
}

const READ_KEY = "devengine_ws_read_notifications";
function useNotifications() {
  const db = useWsDb(d => d);
  const [read, setRead] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(READ_KEY) || "[]") as string[]; } catch { return []; } });
  const items = useMemo(() => {
    const now = Date.now() + db.settings.clockOffsetDays * 86400000;
    const out: { id: string; title: string; detail: string; path: string }[] = [];
    if (db.platform.trouble?.jobsStopped) out.push({ id: "jobs-stopped", title: "The background jobs have stopped", detail: "Nothing is billed, reminded or sent", path: "/settings/system" });
    if (db.platform.trouble?.problems) out.push({ id: `problems:${db.platform.trouble.problems}`, title: `${db.platform.trouble.problems} problem${db.platform.trouble.problems === 1 ? "" : "s"} to look at`, detail: "Settings → Problems", path: "/settings/problems" });
    db.platform.waiting?.forEach(a => out.push({ id: `app:${a.id}`, title: `${a.businessName} is waiting for verification`, detail: `Sent ${new Date(a.submittedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`, path: `/applications/${a.id}` }));
    db.platform.applications.filter(a => a.status === "pending").forEach(a => out.push({ id: `app:${a.id}`, title: `${a.businessName} is waiting for verification`, detail: `${a.ownerName} · ${a.district}`, path: `/applications/${a.id}` }));
    db.platform.tickets.filter(t => t.status !== "solved" && new Date(t.slaDueAt).getTime() < now).forEach(t => out.push({ id: `sla:${t.id}`, title: `${t.number ?? t.id} breached its SLA`, detail: t.subject, path: `/support/${t.id}` }));
    db.tenants.filter(t => t.status === "past_due" || t.status === "restricted").forEach(t => out.push({ id: `due:${t.id}:${t.status}`, title: `${t.name} is ${t.status === "restricted" ? "restricted" : "past due"}`, detail: connected ? t.district || "Needs a follow-up" : "Open invoice needs a payment or follow-up", path: `/shops/${t.id}/billing` }));
    db.platform.desk?.claims.filter(c => c.status === "open").forEach(c => out.push({ id: `claim:${c.id}`, title: `${db.tenants.find(t => t.id === c.tenantId)?.name ?? "A shop"} says it paid`, detail: `Check ${c.ref}`, path: "/billing/claims" }));
    db.platform.sessions.filter(s => s.status === "requested").forEach(s => out.push({ id: `ss:${s.id}`, title: "Support access waiting for owner consent", detail: db.tenants.find(t => t.id === s.tenantId)?.name ?? "", path: `/shops/${s.tenantId}/support` }));
    return out;
  }, [db]);
  const markRead = (ids: string[]) => setRead(prev => { const next = [...new Set([...prev, ...ids])]; localStorage.setItem(READ_KEY, JSON.stringify(next)); return next; });
  return { items: items.map(i => ({ ...i, read: read.includes(i.id) })), unread: items.filter(i => !read.includes(i.id)).length, markRead };
}

function Shell({ route, go, onSignOut, onExit, children }: { route: WsRoute; go: (p: string) => void; onSignOut: () => void; onExit: () => void; children: React.ReactNode }) {
  const me = useMember();
  const members = useMockDb(d => d.platform.members.filter(m => m.status === "active"));
  const shopCount = useMockDb(d => d.tenants.length);
  const gateway = useMockDb(d => d.platform.settings.gateways.find(g => g.id === "sslcommerz"));
  const c = useCounts();
  const toast = useToast();
  const { items: notes, unread, markRead } = useNotifications();
  const [expanded, setExpanded] = useState(() => localStorage.getItem(DOCK_KEY) === "1");
  const [drawer, setDrawer] = useState(false);
  const [tip, setTip] = useState<{ label: string; badge: number; top: number } | null>(null);
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const dockRef = useRef<HTMLElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchRef = useOutside(searchOpen, () => setSearchOpen(false));
  const notifRef = useOutside(notifOpen, () => setNotifOpen(false));
  const profileRef = useOutside(profileOpen, () => setProfileOpen(false));
  const platformName = useBrand().name;
  const title = route.section === "account" ? "My account" : ALL.find(i => i.id === route.section)?.label ?? "Overview";

  useEffect(() => localStorage.setItem(DOCK_KEY, expanded ? "1" : "0"), [expanded]);
  useEffect(() => { document.title = say(`${title} · DevEngine Super Admin`); }, [title, platformName]);
  useEffect(() => { window.scrollTo(0, 0); }, [route.section, route.id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true); setNotifOpen(false); setProfileOpen(false);
        setTimeout(() => searchInput.current?.focus(), 0);
      }
      if (e.key === "Escape") { setSearchOpen(false); setNotifOpen(false); setProfileOpen(false); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const pick = (path: string) => { go(path); setSearchOpen(false); setQ(""); setDrawer(false); };
  const onTip = (t: { label: string; badge: number; el: HTMLElement } | null) => {
    if (!t || !dockRef.current) return setTip(null);
    const b = t.el.getBoundingClientRect(), a = dockRef.current.getBoundingClientRect();
    setTip({ label: t.label, badge: t.badge, top: b.top - a.top + b.height / 2 });
  };
  const QUICK = [["overview", "Command center"], ["shops", "Shops"], ["applications", "Onboarding"], ["billing", "Billing"], ["support", "Support"]] as const;
  const iconBtn = "relative flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-700 transition hover:bg-neutral-50";

  return (
    <div className="min-h-[100dvh] bg-[#f6f6f6] text-black">
      {/* floating obsidian dock (laptop and up), centred vertically */}
      <aside ref={dockRef} onMouseLeave={() => setTip(null)} className={`fixed left-4 top-1/2 z-30 hidden max-h-[calc(100dvh-48px)] -translate-y-1/2 flex-col rounded-[26px] border border-neutral-800/80 bg-[#050505]/95 text-white shadow-[0_24px_56px_-14px_rgba(0,0,0,0.5)] backdrop-blur-xl transition-all duration-200 lg:flex ${expanded ? "w-[228px] p-3" : "w-[62px] px-2 py-3"}`}>
        <DockContents compact={!expanded} active={route.section} go={go} onToggle={() => { setExpanded(v => !v); setTip(null); }} onTip={onTip} />
        {!expanded && tip && (
          <div style={{ top: tip.top }} className="pointer-events-none absolute left-[calc(100%+12px)] z-50 flex -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-xl border border-neutral-800 bg-[#050505] px-3 py-1.5 text-[12px] font-bold text-white shadow-xl">
            {tip.label}{tip.badge > 0 && <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-black text-black">{tip.badge}</span>}
          </div>
        )}
      </aside>

      {/* phone/tablet: floating slide-over dock */}
      {drawer && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button type="button" aria-label="Close navigation" onClick={() => setDrawer(false)} className="ui-fade-in fixed inset-0 bg-black/60 backdrop-blur-[2px]" />
          <aside className="relative z-10 m-3 flex max-h-[calc(100dvh-24px)] w-[260px] max-w-[82vw] flex-col self-center rounded-[26px] border border-white/15 bg-[#050505] p-3.5 text-white shadow-2xl">
            <div className="mb-2 flex justify-end"><button type="button" aria-label="Close menu" onClick={() => setDrawer(false)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-neutral-300 hover:text-white"><Icon name="x" size={16} /></button></div>
            <DockContents compact={false} active={route.section} go={p => { go(p); setDrawer(false); }} />
          </aside>
        </div>
      )}

      <div className={`min-h-[100dvh] transition-all duration-200 ${expanded ? "lg:pl-[256px]" : "lg:pl-[88px]"}`}>
        <div className="mx-auto max-w-[1440px] px-3 pt-3 sm:px-6 lg:px-8">
          <header className="sticky top-3 z-40 rounded-2xl border border-neutral-200/90 bg-white/95 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.12)] backdrop-blur-md">
            <div className="flex h-[58px] items-center justify-between gap-3 px-3.5 sm:px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <button type="button" aria-label="Open menu" onClick={() => setDrawer(true)} className={`${iconBtn} shrink-0 bg-neutral-50 lg:hidden`}><Icon name="menu" size={16} /></button>
                <button type="button" onClick={onExit} title={say("Return to the DevEngine website")} className="hidden shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-neutral-100 sm:flex">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-black"><BrandIcon className="h-4 w-4" /></span>
                  <span className="text-[13.5px] font-bold tracking-tight">{brand.short}</span>
                </button>
                <span className="hidden h-5 w-px bg-neutral-200 sm:block" />
                <div className="flex min-w-0 items-center gap-2">
                  <span className="hidden whitespace-nowrap rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-600 xl:inline-block">Super Admin</span>
                  <div className="truncate text-[14.5px] font-bold tracking-tight">{title}</div>
                </div>
              </div>

              <div ref={searchRef} className="relative mx-2 hidden w-full min-w-[140px] max-w-[380px] flex-1 lg:block">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"><Icon name="search" size={14} /></span>
                <input ref={searchInput} value={q} onFocus={() => setSearchOpen(true)} onChange={e => { setQ(e.target.value); setSearchOpen(true); }} placeholder="Search shops, queues or pages…" className="h-9 w-full rounded-xl border border-neutral-200 bg-neutral-50/90 py-1.5 pl-8 pr-12 text-[12.5px] font-medium outline-none transition placeholder:text-neutral-400 focus:border-black focus:bg-white focus:ring-2 focus:ring-black/10" />
                {searchOpen
                  ? <button type="button" onClick={() => { setSearchOpen(false); setQ(""); searchInput.current?.blur(); }} className="absolute right-2 top-1/2 -translate-y-1/2 rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600 hover:text-black">Esc</button>
                  : <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-neutral-500">⌘K</kbd>}
                {searchOpen && <div className="absolute left-0 top-[calc(100%+8px)] z-50 w-[400px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-[0_24px_48px_-12px_rgba(0,0,0,0.18)]"><SearchResults q={q} active={route.section} onPick={pick} /></div>}
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <button type="button" aria-label="Search" onClick={() => { setSearchOpen(o => !o); setNotifOpen(false); setProfileOpen(false); }} className={`${iconBtn} lg:hidden`}><Icon name="search" size={15} /></button>
                <span className="hidden items-center gap-1.5 rounded-lg border border-cyan-200 bg-cyan-50 px-2 py-1 text-[11px] font-semibold text-cyan-800 2xl:inline-flex"><i className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-deep" />Live</span>
                <button type="button" onClick={() => go("/applications")} title="Review the verification queue" className="hidden items-center gap-1.5 rounded-lg bg-black px-3 py-1.5 text-[12.5px] font-semibold text-white transition hover:bg-neutral-800 md:inline-flex">
                  <Icon name="shield" size={14} stroke={2.1} /><span className="hidden xl:inline">Review queue</span>{c.apps > 0 && <span className="rounded-full bg-brand px-1.5 text-[10px] font-black text-black">{c.apps}</span>}
                </button>

                <div ref={notifRef} className="relative">
                  <button type="button" aria-label="Notifications" onClick={() => { setNotifOpen(o => !o); setProfileOpen(false); setSearchOpen(false); }} className={iconBtn}>
                    <Icon name="bell" size={15} />
                    {unread > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-black text-black ring-2 ring-white">{unread}</span>}
                  </button>
                  {notifOpen && (
                    <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[min(370px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl">
                      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
                        <div><b className="block text-[13px]">Notifications</b><small className="text-[11px] text-neutral-500">{unread ? `${unread} need your attention` : "You are all caught up"}</small></div>
                        <button type="button" onClick={() => markRead(notes.map(n => n.id))} className="text-[11.5px] font-semibold text-neutral-600 hover:text-black">Mark all read</button>
                      </div>
                      <div className="max-h-[340px] overflow-y-auto p-2">
                        {notes.length === 0 && <p className="p-4 text-center text-[12.5px] text-neutral-500">Nothing needs attention.</p>}
                        {notes.map(n => (
                          <button key={n.id} type="button" onClick={() => { markRead([n.id]); setNotifOpen(false); go(n.path); }} className={`w-full rounded-xl p-3 text-left transition hover:bg-neutral-50 ${n.read ? "opacity-60" : "bg-neutral-50/80"}`}>
                            <span className="flex gap-3"><i className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-neutral-300" : "bg-brand-deep"}`} /><span className="min-w-0"><b className="block text-[12.5px]">{n.title}</b><small className="mt-0.5 block truncate text-[11.5px] text-neutral-500">{n.detail}</small></span></span>
                          </button>
                        ))}
                      </div>
                      <button type="button" onClick={() => { setNotifOpen(false); go("/audit"); }} className="w-full border-t border-neutral-100 px-4 py-2.5 text-left text-[12.5px] font-semibold text-neutral-700 hover:bg-neutral-50">Open the audit log →</button>
                    </div>
                  )}
                </div>

                <div ref={profileRef} className="relative">
                  <button type="button" onClick={() => { setProfileOpen(o => !o); setNotifOpen(false); setSearchOpen(false); }} aria-expanded={profileOpen} aria-label="Account menu" className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-white py-1 pl-1 pr-2 transition hover:bg-neutral-50">
                    <Avatar src={me.avatar} name={me.name} size={24} square />
                    <span className="hidden max-w-[110px] truncate text-[12.5px] font-semibold sm:block">{me.name}</span>
                    <Icon name="chevronDown" size={12} className="text-neutral-400" />
                  </button>
                  {profileOpen && (
                    <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[264px] overflow-hidden rounded-2xl border border-neutral-200 bg-white p-2 shadow-2xl">
                      <div className="border-b border-neutral-100 px-3 py-2.5"><b className="block text-[12.5px]">{me.name}</b><small className="mt-0.5 block truncate text-[11px] text-neutral-500">{ROLE_LABEL[me.role]} · {me.email}</small></div>
                      {[...(connected ? [["user", "My account", "/account"]] : []), ["settings", "Platform settings", "/settings"], ["activity", "Audit log", "/audit"], ["employees", "Team & roles", "/team"]].map(([i, l, p]) => (
                        <button key={p} type="button" onClick={() => { setProfileOpen(false); go(p); }} className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold hover:bg-neutral-50"><Icon name={i} size={14} className="text-neutral-500" />{l}</button>
                      ))}
                      {!apiOn("platform") && <p className="px-3 pb-1 pt-2.5 text-[10px] font-black uppercase tracking-[0.15em] text-neutral-400">Demo: switch role</p>}
                      {!apiOn("platform") && members.map(m => (
                        <button key={m.id} type="button" onClick={() => { switchMember(m.id); setProfileOpen(false); toast(`Now signed in as ${m.name} (${ROLE_LABEL[m.role]})`, "info"); }} className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-1.5 text-left text-[12.5px] hover:bg-neutral-50 ${m.id === me.id ? "font-semibold" : ""}`}>
                          <Avatar src={m.avatar} name={m.name} size={22} /><span className="flex-1">{m.name}</span><span className="text-[11px] text-neutral-500">{ROLE_LABEL[m.role]}</span>{m.id === me.id && <Icon name="check" size={13} />}
                        </button>
                      ))}
                      <button type="button" onClick={onSignOut} className="mt-1 flex w-full items-center gap-2.5 rounded-xl border-t border-neutral-100 px-3 py-2 text-left text-[12.5px] font-semibold text-red-600 hover:bg-red-50"><Icon name="logout" size={14} />Sign out</button>
                    </div>
                  )}
                </div>

                <button type="button" onClick={onExit} title="Exit to website" className="hidden h-8 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-[11.5px] font-semibold text-neutral-700 transition hover:bg-neutral-100 hover:text-black sm:inline-flex"><Icon name="logout" size={12} />Exit</button>
              </div>
            </div>

            {searchOpen && (
              <div className="border-t border-neutral-200 p-3 lg:hidden">
                <div className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2">
                  <Icon name="search" size={15} className="text-neutral-400" />
                  <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Type a page or shop name…" className="w-full bg-transparent text-[13px] outline-none placeholder:text-neutral-400" />
                  <button type="button" onClick={() => { setSearchOpen(false); setQ(""); }} className="rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600">Esc</button>
                </div>
                <div className="mt-2 rounded-xl border border-neutral-100"><SearchResults q={q} active={route.section} onPick={pick} /></div>
              </div>
            )}
          </header>

          {/* quick-switch strip */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5">
              {QUICK.map(([id, label]) => {
                const on = route.section === id;
                const it = ALL.find(x => x.id === id)!;
                return (
                  <button key={id} type="button" onClick={() => go(`/${id}`)} className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-[12.5px] font-medium transition ${on ? "bg-black text-white" : "border border-neutral-200/80 bg-white text-neutral-700 hover:border-neutral-300 hover:text-black"}`}>
                    <Icon name={it.icon} size={13} className={on ? "text-brand" : "text-neutral-500"} />{label}
                  </button>
                );
              })}
            </div>
            <span className="hidden text-[11.5px] font-medium text-neutral-500 sm:inline">
              {apiOn("platform") ? "Connected to the server" : <>{shopCount} shops · {c.apps} KYC pending · SSLCommerz {gateway?.mode ?? "sandbox"}</>}{me.role !== "owner" && <b className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">{ROLE_LABEL[me.role]} view</b>}
            </span>
          </div>
        </div>

        <main className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-5 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
