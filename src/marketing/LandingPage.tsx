import LandingProductTour from "../components/LandingProductTour";
import LogoStorytellingSection from "../components/LogoStorytellingSection";
import PaymentAcceptedStrip from "../components/PaymentAcceptedStrip";
import appleLogoImg from "../../asstes/images/apple-logo.png";
import playstoreImg from "../../asstes/images/playstore.png";
import { Btn, Modal } from "../ui/legacy/primitives";
import { DevEngineLogo, DevEnginePosWordmark, GuestAppConfig, PublicPage, publicPage } from "./brand";
import { Icon, icons } from "../ui/legacy/icons";
import type { Contact } from "@devengine/contracts/site";
import type { Site } from "../api/site";
import { PlatformContentState, PlatformPlan } from "../platform/platformState";
import { Ads, CustomerApps } from "./Showcase";
import { useEffect, useState } from "react";
import { brand, say } from "../brand";

/** `contact`: what Super Admin gave in Settings (API mode); the prototype has sample addresses. */
export function PublicInfoPage({ page, onBack, onContinue, contact }: { page: PublicPage; onBack: () => void; onContinue: () => void; contact?: Contact | null }) {
  const written = publicPage(page);
  const ways = contact && [contact.email && `Email: ${contact.email}`, contact.phone && `Phone: ${contact.phone}`, contact.whatsapp && `WhatsApp: ${contact.whatsapp}`, contact.hours].filter((x): x is string => !!x);
  const content = ways && page === "contact" ? { ...written, points: ways.length ? ways : ["Write to us from Help & support in your shop"] } : ways && page === "support" ? { ...written, points: [...written.points, ...ways] } : written;
  return (
    <main className="landing-page min-h-[100dvh] overflow-x-hidden bg-[#fafafa] text-slate-950">
      <div className="landing-orb landing-orb-one" /><div className="landing-orb landing-orb-two" />
      <div className="landing-inner relative mx-auto flex min-h-[100dvh] max-w-[1120px] flex-col px-6 sm:px-10 lg:px-16">
        <nav className="flex h-24 items-center justify-between"><button onClick={onBack} className="text-left transition hover:opacity-80"><DevEngineLogo tone="dark" sharpnessLoop className="w-[160px]" /><span className="sr-only">{brand.name}</span></button><button onClick={onContinue} className="rounded-full bg-slate-950 px-5 py-2.5 text-[14px] font-semibold text-white shadow-lg shadow-slate-900/10 transition hover:bg-slate-800">Business sign in →</button></nav>
        <section className="landing-reveal flex flex-1 items-center py-16 sm:py-24"><div className="grid w-full gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-20"><div><button onClick={onBack} className="mb-9 text-[13px] font-semibold text-slate-500 transition hover:text-slate-950">← Back to {brand.name}</button><div className="text-[12px] font-bold uppercase tracking-[0.18em] text-slate-500">{content.eyebrow}</div><h1 className="mt-5 text-[clamp(3.2rem,7vw,6.5rem)] font-black leading-[1] tracking-[-0.035em]">{content.title}</h1><p className="mt-7 max-w-2xl text-[18px] leading-relaxed text-slate-600">{content.lead}</p></div><aside className="self-center rounded-[28px] border border-slate-200 bg-white/85 p-7 shadow-xl shadow-slate-900/5 backdrop-blur-sm sm:p-8"><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-cyan-700">{brand.name} platform</div><p className="mt-4 text-[16px] leading-relaxed text-slate-700">{content.summary}</p><div className="mt-7 space-y-3 border-t border-slate-100 pt-6">{content.points.map(point => <div key={point} className="flex gap-3 text-[14px] font-medium text-slate-800"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[11px] text-emerald-600">✓</span>{point}</div>)}</div></aside></div></section>
        <footer className="mt-auto flex flex-wrap items-center justify-between gap-5 border-t border-slate-200 py-6 text-[12px] text-slate-500"><div><DevEngineLogo tone="dark" className="w-[165px]" /></div><div className="text-right"><div>© {new Date().getFullYear()} {brand.name}</div><div className="mt-1 font-medium text-slate-700">Retail, built to scale.</div></div></footer>
      </div>
    </main>
  );
}

export function LandingPage({
  onContinue,
  onOpenPage,
  onStartTrial,
  guestApp,
  platformContent,
  platformPlans,
  disabledPaymentChannels,
  paymentEnvironment,
  connected = false,
  site = null,
}: {
  onContinue: () => void;
  onOpenPage: (page: PublicPage) => void;
  onStartTrial: (plan?: string) => void;
  guestApp: GuestAppConfig;
  platformContent?: PlatformContentState;
  platformPlans?: PlatformPlan[];
  disabledPaymentChannels?: string[];
  paymentEnvironment?: "Sandbox" | "Live";
  /** API mode: everything below comes from the server, and parts it has nothing for stay off the page */
  connected?: boolean;
  site?: Site | null;
}) {
  const [storeNotice, setStoreNotice] = useState<"play" | "apple" | null>(null);
  const openStore = (store: "play" | "apple") => {
    const url = store === "play" ? guestApp.playStoreUrl : guestApp.appStoreUrl;
    if (url) window.open(url, "_blank", "noopener,noreferrer");
    else setStoreNotice(store);
  };
  const isSectionVisible = (id: string) => (connected ? !!site?.content.show[id as "pricing"] : platformContent?.sections.find(s => s.id === id)?.visible ?? true);
  const trial = connected ? Math.max(0, ...(site?.plans ?? []).map(p => p.trialDays)) : 14;
  const words = site ? { badge: site.content.heroBadge, top: site.content.headlineTop, muted: site.content.headlineMuted } // a field Super Admin emptied stays empty
    : { badge: platformContent?.heroBadge || "Built for modern retail operations", top: platformContent?.heroHeadlineTop || "Run retail", muted: platformContent?.heroHeadlineMuted || "with clarity." };
  return (
    <main className="landing-page min-h-[100dvh] overflow-x-clip bg-[#fafafa] text-slate-950">
      <div className="landing-orb landing-orb-one" />
      <div className="landing-orb landing-orb-two" />
      {platformContent?.maintenanceBannerEnabled && (
        <div className="relative z-20 border-b border-amber-300/60 bg-amber-50 px-6 py-2.5 text-center text-[12px] font-semibold text-amber-900">
          {platformContent.maintenanceBannerText}
        </div>
      )}
      <div className="landing-inner relative mx-auto flex min-h-[100dvh] max-w-[1600px] flex-col px-6 sm:px-10 lg:px-20">
        <nav className="landing-nav sticky top-0 z-40 -mx-6 flex h-20 items-center justify-between gap-5 px-6 sm:-mx-10 sm:px-10 lg:-mx-20 lg:h-24 lg:px-20">
          <DevEnginePosWordmark />
          <div className="hidden items-center gap-7 text-[13px] font-semibold text-slate-600 lg:flex"><button onClick={() => document.getElementById("tour")?.scrollIntoView({ behavior: "smooth", block: "center" })} className="hover:text-slate-950">How it works</button><button onClick={() => document.getElementById("product")?.scrollIntoView({ behavior: "smooth" })} className="hover:text-slate-950">Product</button><button onClick={() => document.getElementById("locations")?.scrollIntoView({ behavior: "smooth" })} className="hover:text-slate-950">Multi-location</button><button onClick={() => document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" })} className="hover:text-slate-950">Pricing</button></div>
          <div className="flex items-center gap-3"><button onClick={() => onStartTrial()} className="hidden rounded-full bg-slate-950 px-4 py-2.5 text-[13px] font-semibold text-white transition hover:bg-slate-800 sm:block">Start free trial</button><button onClick={onContinue} className="rounded-full border border-slate-300 bg-white/80 px-4 py-2.5 text-[13px] font-semibold text-slate-900 shadow-sm transition hover:border-slate-950 hover:bg-slate-950 hover:text-white">Sign in <span aria-hidden="true">→</span></button></div>
        </nav>

        <section className="landing-reveal mx-auto flex max-w-5xl flex-col items-center pb-14 pt-12 text-center sm:pt-16 lg:pb-16 lg:pt-20">
          {words.badge && <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white/75 px-4 py-2 text-[12px] font-bold uppercase tracking-[0.16em] text-slate-600 shadow-sm"><span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />{words.badge}</div>}
          <h1 className="text-[clamp(3.4rem,8.4vw,8.5rem)] font-black leading-[0.96] tracking-[-0.04em] text-slate-950">{words.top}<br /><span className="text-slate-400">{words.muted}</span></h1>
          <p className="mx-auto mt-8 max-w-2xl text-[clamp(1.08rem,1.6vw,1.32rem)] leading-relaxed text-slate-600">{say(platformContent?.heroDescription || "DevEngine POS gives every retailer a secure, scalable workspace for sales, inventory, customers and finance — so every decision feels faster, clearer and in control.")}</p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <button onClick={() => onStartTrial("growth")} className="group inline-flex h-[60px] items-center gap-3 rounded-2xl bg-slate-950 px-7 text-[16px] font-bold text-white shadow-xl shadow-slate-900/20 transition hover:-translate-y-0.5 hover:bg-slate-800">Start your free trial <span className="text-[19px] transition-transform group-hover:translate-x-1" aria-hidden="true">→</span></button>
            <button onClick={() => document.getElementById("tour")?.scrollIntoView({ behavior: "smooth", block: "center" })} className="group inline-flex h-[60px] items-center gap-3 rounded-2xl border border-slate-200 bg-white/85 pl-3 pr-6 text-[15px] font-bold text-slate-900 shadow-[0_10px_28px_rgba(0, 0, 0,0.08)] transition hover:-translate-y-0.5 hover:border-slate-950"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-950 text-white"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="translate-x-px"><path d="M6 4l14 8-14 8z" /></svg></span>See how it works</button>
          </div>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] font-medium text-slate-500">{[...(trial ? [`${trial}-day free trial`] : []), "No card required", "BDT, bKash & Nagad ready", "Multi-branch from day one"].map(item => <span key={item} className="inline-flex items-center gap-1.5"><span className="text-emerald-600" aria-hidden="true">✓</span>{item}</span>)}</div>
        </section>
        {site && <Ads ads={site.ads} place="top" />}
        <LandingProductTour onStartTrial={() => onStartTrial("growth")} />

        <section id="product" className="border-t border-slate-200 py-20 sm:py-24">
          <div className="max-w-2xl"><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-emerald-600">One operating system</div><h2 className="mt-3 text-[clamp(2.4rem,5vw,4.4rem)] font-black leading-[1.02] tracking-[-0.03em]">Everything a growing retailer needs.</h2><p className="mt-5 text-[17px] leading-relaxed text-slate-600">A clean system for selling, buying, stock control, financial visibility and teams — designed to grow from one counter to a connected retail group.</p></div>
          <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">{[{ icon: "pos", title: "Fast checkout", text: "Barcode, discounts, split payment, returns and shift-ready receipts." }, { icon: "inventory", title: "Inventory truth", text: "Serialised stock, stocktakes, purchase receiving and alerts." }, { icon: "finance", title: "Clear money", text: "Cash flow, expenses, dues, tax-ready sales and profit reporting." }, { icon: "customers", title: "Customer growth", text: "Profiles, loyalty-ready history, credit limits and targeted follow-up." }].map(card => <div key={card.title} className="rounded-2xl border border-slate-200 bg-white/75 p-6 shadow-sm"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 text-white"><Icon d={icons[card.icon]} size={18} /></span><h3 className="mt-5 text-[17px] font-bold">{card.title}</h3><p className="mt-2 text-[14px] leading-relaxed text-slate-600">{card.text}</p></div>)}</div>
        </section>
        <section id="locations" className="rounded-[36px] bg-slate-950 px-7 py-14 text-white shadow-2xl shadow-slate-900/15 sm:px-12 sm:py-20"><div className="grid gap-12 lg:grid-cols-[1fr_0.9fr] lg:items-center"><div><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-slate-400">Made for multi-branch retail</div><h2 className="mt-4 text-[clamp(2.8rem,5vw,5rem)] font-black leading-[0.98] tracking-[-0.035em]">One business.<br />Every location accountable.</h2><p className="mt-6 max-w-xl text-[17px] leading-relaxed text-slate-300">Give every branch its own stock, registers, staff access and performance view while owners see consolidated results in real time.</p><button onClick={() => document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" })} className="mt-9 rounded-xl bg-white px-5 py-3 text-[14px] font-bold text-slate-950 transition hover:bg-slate-200">Compare multi-location plans →</button></div><div className="grid gap-3 sm:grid-cols-2">{[{ value: "03", label: "Branch workspaces" }, { value: "12", label: "POS registers" }, { value: "02", label: "Transfers in transit" }, { value: "Live", label: "Consolidated reporting" }].map(item => <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.07] p-6"><div className="text-[32px] font-bold">{item.value}</div><div className="mt-1 text-[13px] text-slate-400">{item.label}</div></div>)}</div></div></section>
        {isSectionVisible("pricing") && <section id="pricing" className="py-20 sm:py-24"><div className="mx-auto max-w-2xl text-center"><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-emerald-600">Simple, scalable pricing</div><h2 className="mt-3 text-[clamp(2.4rem,5vw,4.4rem)] font-black leading-[1.02] tracking-[-0.03em]">Start small. Scale with confidence.</h2><p className="mt-5 text-[16px] leading-relaxed text-slate-600">Explore each plan first. Begin registration only when you have chosen the right fit for your business.</p></div><SaasPricingExplorer onStartRegistration={onStartTrial} livePlans={platformPlans} cards={connected ? site?.plans ?? [] : undefined} /></section>}
        {site && <Ads ads={site.ads} place="middle" />}
        <section className="border-t border-slate-200 py-20"><div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]"><div><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-emerald-600">Your subscription journey</div><h2 className="mt-3 text-[clamp(2.2rem,4vw,3.8rem)] font-black leading-[1.04] tracking-[-0.03em]">From plan to a live business workspace.</h2><p className="mt-5 text-[16px] leading-relaxed text-slate-600">Each buyer gets an independent organisation URL, private data boundary, controlled plan limits and their own branded customer-app option.</p><button onClick={() => onStartTrial("growth")} className="mt-7 rounded-xl bg-slate-950 px-5 py-3 text-[14px] font-bold text-white transition hover:bg-slate-800">Begin buyer setup →</button></div><div className="grid gap-3 sm:grid-cols-2">{[{ no: "01", title: "Select a plan", text: "Pick the one that fits your branches, staff and features. Tong is free for ever." }, { no: "02", title: "Create your business", text: "Set your business name and first branch. Your unique workspace URL is reserved." }, { no: "03", title: "Confirm subscription", text: "Review billing and activate the paid plan after the trial or sales approval." }, { no: "04", title: "Launch your workspace", text: "Invite staff, configure products, POS registers and your optional customer app." }].map(step => <div key={step.no} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="text-[12px] font-black tracking-[0.14em] text-emerald-600">{step.no}</div><h3 className="mt-4 text-[17px] font-bold">{step.title}</h3><p className="mt-2 text-[13px] leading-relaxed text-slate-600">{step.text}</p></div>)}</div></div></section>
        <LogoStorytellingSection />
        {site && <CustomerApps apps={site.customerApps} soon={site.content.app.message} />}
        {connected ? isSectionVisible("apps") && !!site?.shops.length && <FeaturedShops shops={site.shops} /> : isSectionVisible("apps") && <BuyerAppCarousel onStore={openStore} apps={platformContent?.buyerApps.filter(a => a.featured)} />}
        {!connected && <><TrustedBrandsMarquee /><TrustedBuyersShowcase /></>}
        {isSectionVisible("reviews") && (connected ? !!site?.content.reviews.length && <BuyerReviews reviews={site.content.reviews.map(r => ({ ...r, initials: r.business.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase() }))} /> : <BuyerReviews />)}
        {site && <Ads ads={site.ads} place="bottom" />}
        <footer className="landing-footer mt-auto pt-12 pb-7">
          <div className="overflow-hidden rounded-[32px] bg-slate-950 px-7 py-10 text-white shadow-2xl shadow-slate-900/15 sm:px-10 sm:py-12">
            <div className="grid gap-11 lg:grid-cols-[1.45fr_repeat(3,1fr)]"><div className="max-w-sm"><DevEngineLogo tone="light" className="w-[210px]" /><p className="mt-6 text-[15px] leading-relaxed text-slate-300">{brand.name} gives independent businesses a calm, connected way to operate, grow and stay in control.</p><button onClick={() => onStartTrial("growth")} className="mt-7 rounded-xl bg-white px-4 py-3 text-[13px] font-bold text-slate-950 transition hover:bg-slate-200">Explore your workspace →</button>{!connected && <div className="mt-7 inline-flex items-center gap-2 text-[12px] font-semibold text-slate-400"><span className="h-2 w-2 rounded-full bg-white animate-pulse" />Platform systems operational</div>}</div>
              <FooterColumn dark title="Platform" links={[{ label: "Product overview", page: "about" }, { label: "Plans & pricing", page: "pricing" }, { label: "Customer stories", page: "blog" }]} onOpenPage={onOpenPage} />
              <FooterColumn dark title="Support" links={[{ label: "Support centre", page: "support" }, { label: "Accessibility", page: "accessibility" }, { label: "Business sign in", action: onContinue }]} onOpenPage={onOpenPage} />
              <FooterColumn dark title="Legal" links={[{ label: "Privacy policy", page: "privacy" }, { label: "Terms of service", page: "terms" }, { label: "Cookie notice", page: "cookies" }]} onOpenPage={onOpenPage} />
            </div>
            {isSectionVisible("payments") && <PaymentAcceptedStrip disabledChannelIds={disabledPaymentChannels} environment={connected ? undefined : paymentEnvironment} />}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 text-[12px] text-slate-400"><span>© {new Date().getFullYear()} {brand.name}. All rights reserved.</span><span>Built for retail teams, from one counter to every branch.</span></div>
          </div>
        </footer>
      </div>
      <Modal open={storeNotice !== null} onClose={() => setStoreNotice(null)} title={storeNotice === "play" ? "Google Play availability" : "App Store availability"} size="sm"><div className="text-center py-2"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--secondary)]"><img src={storeNotice === "play" ? playstoreImg : appleLogoImg} alt="" className="h-7 w-7 object-contain" /></div><p className="text-[15px] font-semibold text-[var(--foreground)]">The guest app is coming soon.</p><p className="mt-2 text-[13px] leading-relaxed text-[var(--muted-foreground)]">{guestApp.unavailableMessage}</p><Btn className="mt-6 w-full" onClick={() => setStoreNotice(null)}>Got it</Btn></div></Modal>
    </main>
  );
}

export function StoreButton({ store, onClick }: { store: "play" | "apple"; onClick: () => void }) {
  const play = store === "play";
  return <button onClick={onClick} className="flex min-w-[148px] items-center gap-3 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-left transition hover:-translate-y-0.5 hover:bg-white/15"><img src={play ? playstoreImg : appleLogoImg} alt="" className="h-7 w-7 object-contain" /><span><span className="block text-[9px] font-medium uppercase tracking-[0.08em] text-slate-300">{play ? "Get it on" : "Download on the"}</span><span className="block text-[15px] font-semibold leading-tight">{play ? "Google Play" : "App Store"}</span></span></button>;
}

export function BuyerAppCarousel({
  onStore,
  apps: customApps,
}: {
  onStore: (store: "play" | "apple") => void;
  apps?: { name: string; type: string }[];
}) {
  const [active, setActive] = useState(0);
  const colors = ["from-slate-950 via-slate-800 to-black", "from-zinc-900 via-slate-700 to-black", "from-black via-slate-800 to-slate-950"];
  const defaultApps = [{ name: "Selim Electronics", type: "Electronics" }, { name: "Nova Homeware", type: "Home & living" }, { name: "Urban Mart", type: "Everyday retail" }];
  const apps = (customApps && customApps.length ? customApps : defaultApps).map((a, idx) => ({ ...a, color: colors[idx % colors.length] }));
  useEffect(() => {
    setActive(current => current % Math.max(1, apps.length));
  }, [apps.length]);
  useEffect(() => {
    const timer = window.setInterval(() => setActive(current => (current + 1) % apps.length), 4600);
    return () => window.clearInterval(timer);
  }, [apps.length]);
  const app = apps[active] || apps[0];
  return <section className="mb-10 overflow-hidden rounded-[28px] bg-slate-950 p-6 text-white shadow-2xl shadow-slate-900/15 sm:p-8"><div className="grid gap-7 lg:grid-cols-[1fr_0.9fr] lg:items-center"><div><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-slate-300">Built on {brand.name}</div><h2 className="mt-3 text-[clamp(1.9rem,3.5vw,3rem)] font-black leading-[1.05] tracking-[-0.045em]">Discover buyer apps, powered by the platform.</h2><p className="mt-4 max-w-xl text-[14px] leading-relaxed text-slate-300">A rotating showcase for subscribed businesses with the branded customer-app add-on. App visibility and store links are controlled only by {brand.name} Super Admin.</p><div className="mt-6 flex flex-wrap gap-2">{apps.map((item, index) => <button key={item.name} onClick={() => setActive(index)} className={`rounded-full px-3 py-2 text-[12px] font-semibold transition ${active === index ? "bg-white text-slate-950 shadow-lg shadow-white/10" : "bg-white/10 text-slate-300 hover:bg-white/15"}`}>{item.name}</button>)}</div><div className="mt-5 flex items-center gap-2" aria-label="Carousel position">{apps.map((item, index) => <button key={`${item.name}-dot`} onClick={() => setActive(index)} className={`h-1.5 rounded-full transition-all ${active === index ? "w-7 bg-white" : "w-1.5 bg-white/25"}`} aria-label={`Show ${item.name}`} />)}</div></div><div className={`relative overflow-hidden rounded-[24px] bg-gradient-to-br ${app.color} p-6 shadow-xl transition-all duration-700`}><div className="absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/20 blur-2xl" /><div className="relative flex items-start justify-between"><div><div className="text-[11px] font-bold uppercase tracking-[0.15em] text-white/70">Featured customer app · Auto rotating</div><div className="mt-2 text-[24px] font-bold">{app.name}</div><div className="mt-1 text-[13px] text-white/80">{app.type}</div></div><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 text-[18px] font-black">{app.name.slice(0, 2).toUpperCase()}</div></div><div className="relative mt-8 rounded-2xl border border-white/10 bg-black/30 p-4 backdrop-blur"><div className="text-[13px] font-semibold">Shop, track orders and get updates.</div><div className="mt-4 flex flex-wrap gap-2"><StoreButton store="play" onClick={() => onStore("play")} /><StoreButton store="apple" onClick={() => onStore("apple")} /></div></div></div></div></section>;
}

/** API mode: the shops Super Admin features, with links to their live websites. */
function FeaturedShops({ shops }: { shops: Site["shops"] }) {
  return (
    <section className="mb-10 rounded-[28px] bg-slate-950 p-6 text-white shadow-2xl shadow-slate-900/15 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-slate-300">Built on {brand.name}</div><h2 className="mt-3 text-[clamp(1.9rem,3.5vw,3rem)] font-black leading-[1.05] tracking-[-0.045em]">Shops selling online with us.</h2></div>
      </div>
      <ul className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shops.map(s => (
          <li key={s.slug}>
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.07] p-4 transition hover:bg-white/15">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[14px] font-black text-slate-950">{s.name.slice(0, 2).toUpperCase()}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-bold">{s.name}</span><span className="block text-[12px] capitalize text-slate-400">{s.vertical === "general" ? "General store" : s.vertical}</span></span>
              <span aria-hidden="true">→</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export type SaasPlanCard = {
  id: string;
  name: string;
  price: string;
  note: string;
  locations: string;
  popular?: boolean;
  features: readonly string[];
  /** "/ month"; without it, every price except "Custom" is per month */
  period?: string;
};
const period = (p: SaasPlanCard) => p.period ?? (p.price === "Custom" ? "" : "/ month");

export const saasPlans: readonly SaasPlanCard[] = [
  { id: "starter", name: "Haat", price: "৳ 499", note: "One shop with a few people.", locations: "1 location included", features: ["POS, products & inventory", "Serial, batch and size features", "Your own online store", "5 staff accounts"] },
  { id: "growth", name: "Gonj", price: "৳ 999", note: "A busy shop, electronics, wholesale or online.", locations: "Up to 2 locations", popular: true, features: ["Everything in Haat", "Warranty, repairs and installments", "Courier booking and fake-order checks", "15 staff accounts", "2 branches and your own domain"] },
  { id: "scale", name: "Sodagor", price: "Custom", note: "Chains, with work agreed together.", locations: "Unlimited locations", features: ["Everything in Gonj", "Own roles, API and gift cards", "Unlimited branches and staff", "Fast support", "Custom work agreed together"] },
];

export function SaasPricing({ onSelect }: { onSelect: (plan?: string) => void }) {
  return <div className="mt-12 grid gap-5 lg:grid-cols-3">{saasPlans.map(plan => <div key={plan.id} className={`relative flex flex-col rounded-[24px] border p-7 ${plan.popular ? "border-slate-950 bg-slate-950 text-white shadow-2xl shadow-slate-900/20" : "border-slate-200 bg-white/80 text-slate-950 shadow-sm"}`}>
    {plan.popular && <div className="absolute -top-3 left-6 rounded-full bg-emerald-400 px-3 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-emerald-950">Most popular</div>}
    <div className={`text-[12px] font-bold uppercase tracking-[0.16em] ${plan.popular ? "text-slate-400" : "text-slate-500"}`}>{plan.name}</div><div className="mt-4 text-[37px] font-black tracking-[-0.03em]">{plan.price}<span className={`ml-1 text-[14px] font-medium ${plan.popular ? "text-slate-400" : "text-slate-500"}`}>{plan.price === "Custom" ? "" : "/ month"}</span></div><p className={`mt-3 text-[14px] leading-relaxed ${plan.popular ? "text-slate-300" : "text-slate-600"}`}>{plan.note}</p><div className={`mt-6 rounded-xl border px-3 py-2 text-[12px] font-semibold ${plan.popular ? "border-white/15 bg-white/10 text-white" : "border-slate-200 bg-slate-50 text-slate-700"}`}>{plan.locations}</div><div className="mt-6 space-y-3">{plan.features.map(feature => <div key={feature} className={`flex gap-2 text-[13px] ${plan.popular ? "text-slate-200" : "text-slate-700"}`}><span className="font-bold text-emerald-500">✓</span>{feature}</div>)}</div><button onClick={() => onSelect(plan.id)} className={`mt-8 w-full rounded-xl px-4 py-3 text-[14px] font-bold transition ${plan.popular ? "bg-white text-slate-950 hover:bg-slate-200" : "bg-slate-950 text-white hover:bg-slate-800"}`}>{plan.id === "scale" ? "Talk to sales" : "Start 30-day trial"}</button></div>)}</div>;
}

export function SaasPricingExplorer({ onStartRegistration, livePlans, cards }: { onStartRegistration: (plan?: string) => void; livePlans?: PlatformPlan[]; /** API mode: the plans on sale, from the server */ cards?: readonly SaasPlanCard[] }) {
  const displayPlans: readonly SaasPlanCard[] = cards ? cards : livePlans?.length
    ? livePlans.map(p => ({ id: p.id, name: p.name, price: p.price, note: p.note, locations: p.locationsCap === "Unlimited" ? "Unlimited locations" : `Up to ${p.locationsCap} location(s)`, popular: p.popular, features: p.features }))
    : saasPlans;
  const [selectedPlan, setSelectedPlan] = useState<SaasPlanCard | null>(null);
  return <><div className={`mt-12 grid gap-5 ${displayPlans.length === 4 ? "md:grid-cols-2 xl:grid-cols-4" : "lg:grid-cols-3"}`}>{displayPlans.map(plan => <button key={plan.id} onClick={() => setSelectedPlan(plan)} className={`relative flex min-h-[440px] flex-col rounded-[24px] border p-7 text-left transition duration-200 hover:-translate-y-1 focus:outline-none focus:ring-4 focus:ring-slate-950/10 ${plan.popular ? "border-slate-950 bg-slate-950 text-white shadow-2xl shadow-slate-900/20" : "border-slate-200 bg-white/80 text-slate-950 shadow-sm hover:border-slate-400"}`}>
    {plan.popular && <div className="absolute -top-3 left-6 rounded-full bg-emerald-400 px-3 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-emerald-950">Most popular</div>}
    <div className={`text-[12px] font-bold uppercase tracking-[0.16em] ${plan.popular ? "text-slate-400" : "text-slate-500"}`}>{plan.name}</div><div className="mt-4 text-[37px] font-black tracking-[-0.03em]">{plan.price}<span className={`ml-1 text-[14px] font-medium ${plan.popular ? "text-slate-400" : "text-slate-500"}`}>{period(plan)}</span></div><p className={`mt-3 text-[14px] leading-relaxed ${plan.popular ? "text-slate-300" : "text-slate-600"}`}>{plan.note}</p><div className={`mt-6 rounded-xl border px-3 py-2 text-[12px] font-semibold ${plan.popular ? "border-white/15 bg-white/10 text-white" : "border-slate-200 bg-slate-50 text-slate-700"}`}>{plan.locations}</div><div className="mt-6 space-y-3">{plan.features.map(feature => <div key={feature} className={`flex gap-2 text-[13px] ${plan.popular ? "text-slate-200" : "text-slate-700"}`}><span className="font-bold text-emerald-500">✓</span>{feature}</div>)}</div><span className={`mt-auto pt-8 text-[14px] font-bold ${plan.popular ? "text-white" : "text-slate-950"}`}>Explore plan details →</span></button>)}</div>
  <Modal open={selectedPlan !== null} onClose={() => setSelectedPlan(null)} title={selectedPlan ? `${selectedPlan.name} plan details` : "Plan details"} size="lg">{selectedPlan && <div><div className="rounded-2xl bg-slate-950 p-6 text-white"><div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">{brand.name} subscription</div><div className="mt-3 flex flex-wrap items-end justify-between gap-3"><div><div className="text-[30px] font-black tracking-tight">{selectedPlan.price}{period(selectedPlan) && <span className="ml-1 text-[14px] font-medium text-slate-400">{period(selectedPlan)}</span>}</div><div className="mt-1 text-[13px] text-slate-300">{selectedPlan.locations}</div></div><span className="rounded-full bg-white/10 px-3 py-2 text-[12px] font-semibold">No purchase on this page</span></div></div><div className="mt-6 grid gap-3 sm:grid-cols-2">{selectedPlan.features.map((feature, index) => <div key={feature} className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-[13px] font-medium text-slate-700"><span className="mr-2 text-slate-950">0{index + 1}.</span>{feature}</div>)}</div><div className="mt-6 rounded-xl border border-slate-200 p-4 text-[13px] leading-relaxed text-slate-600">{cards ? say("Registration asks for your phone number and shop details. DevEngine checks every new shop before it opens, and nothing is charged when you register.") : "Registration will collect business, compliance and billing information. A trial starts only after you finish that guided process; no payment is captured in this UI preview."}</div><div className="mt-6 flex flex-wrap justify-end gap-3"><button onClick={() => setSelectedPlan(null)} className="rounded-xl border border-slate-200 px-4 py-3 text-[13px] font-bold text-slate-700">Keep exploring</button><button onClick={() => onStartRegistration(selectedPlan.id)} className="rounded-xl bg-slate-950 px-5 py-3 text-[13px] font-bold text-white">Continue to registration →</button></div></div>}</Modal></>;
}

export const trustedBrands = [
  { name: "Walton", mark: "W", color: "#e11d48" },
  { name: "Philips", mark: "P", color: "#0f4cbd" },
  { name: "Vision", mark: "V", color: "#00A9CC" },
  { name: "Singer", mark: "S", color: "#0284c7" },
  { name: "LG", mark: "LG", color: "#a50034" },
  { name: "Xiaomi", mark: "MI", color: "#f97316" },
  { name: "Panasonic", mark: "P", color: "#1d4ed8" },
  { name: "Sharp", mark: "S", color: "#dc2626" },
] as const;

export function TrustedBrandsMarquee() {
  const loopedBrands = [...trustedBrands, ...trustedBrands];
  return <section className="mt-10 border-y border-slate-200 py-8"><div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-slate-500">Trusted brands</div><h2 className="mt-1 text-[22px] font-semibold tracking-tight text-slate-950">Brands our customers know and trust.</h2></div><div className="flex items-center gap-2 text-[12px] font-medium text-slate-500"><span className="h-2 w-2 rounded-full bg-emerald-500" />Curated retail partners</div></div><div className="brand-marquee overflow-hidden"><div className="brand-marquee-track">{loopedBrands.map((brand, index) => <div key={`${brand.name}-${index}`} className="brand-tile"><div className="brand-mark" style={{ backgroundColor: brand.color }}>{brand.mark}</div><span>{brand.name}</span></div>)}</div></div></section>;
}

export const trustedBuyers = ["Selim Electronics", "Nova Homeware", "Urban Mart", "City Gadgets", "Bengal Lifestyle", "Prime Traders", "Nexora Retail", "Rupali Mart"];
export function TrustedBuyersMarquee() {
  const buyers = [...trustedBuyers, ...trustedBuyers];
  return <section className="mt-10 overflow-hidden rounded-[26px] border border-slate-200 bg-white/70 p-6 shadow-sm sm:p-8"><div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-cyan-700">Trusted buyers</div><h2 className="mt-1 text-[22px] font-semibold tracking-tight text-slate-950">Growing businesses choosing {brand.name}.</h2></div><div className="rounded-full bg-cyan-50 px-3 py-1.5 text-[11px] font-semibold text-cyan-800">One platform · many independent businesses</div></div><div className="buyer-marquee"><div className="buyer-marquee-track">{buyers.map((buyer, index) => <div key={`${buyer}-${index}`} className="buyer-tile"><div className="buyer-avatar">{buyer.slice(0, 2).toUpperCase()}</div><div><div className="font-semibold">{buyer}</div><div className="mt-0.5 text-[10px] uppercase tracking-[0.1em] text-slate-400">{brand.name} buyer</div></div></div>)}</div></div></section>;
}

export function TrustedBuyersShowcase() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setActive(current => (current + 1) % trustedBuyers.length), 2200);
    return () => window.clearInterval(timer);
  }, []);
  return <section className="trusted-buyers-showcase mt-12 overflow-hidden rounded-[34px] border border-slate-200 bg-white p-7 shadow-[0_24px_70px_rgba(0, 0, 0,0.07)] sm:p-10"><div className="grid gap-10 lg:grid-cols-[0.72fr_1.28fr] lg:items-end"><div><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-slate-500">Trusted buyers</div><h2 className="mt-3 max-w-md text-[clamp(2.4rem,4.2vw,4.5rem)] font-black leading-[1] tracking-[-0.035em] text-slate-950">Built with businesses that keep moving.</h2><p className="mt-5 max-w-md text-[16px] leading-relaxed text-slate-600">Every business receives its own workspace, team controls and a path to grow from a single location to a connected retail group.</p><div className="mt-8 flex items-center gap-3 text-[12px] font-bold uppercase tracking-[0.13em] text-slate-500"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-950 text-[11px] text-white">{String(active + 1).padStart(2, "0")}</span> Currently spotlighting a platform buyer</div></div><div className="buyer-showcase-grid">{trustedBuyers.map((buyer, index) => <button key={buyer} onClick={() => setActive(index)} className={`buyer-showcase-card ${active === index ? "is-active" : ""}`} style={{ animationDelay: `${index * 70}ms` }}><span className="buyer-showcase-monogram">{buyer.split(" ").map(word => word[0]).join("").slice(0, 2)}</span><span><span className="block text-[15px] font-bold text-slate-950">{buyer}</span><span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Independent retail buyer</span></span><span className="buyer-showcase-status" /></button>)}</div></div></section>;
}

const demoReviews = [
  { business: "Urban Mart", initials: "UM", quote: "We opened our second branch without rebuilding our process. Inventory and daily sales now stay in one clear view.", person: "A. Rahman · Founder", result: "2 branches connected" },
  { business: "Nova Homeware", initials: "NH", quote: "The checkout flow is quick for staff, while our owner dashboard gives us the numbers we need before closing each day.", person: "N. Sultana · Operations lead", result: "31% faster checkout" },
  { business: "City Gadgets", initials: "CG", quote: "Product serials, customer history and stock movements are much easier to follow across our growing retail team.", person: "M. Hossain · Director", result: "1,200+ products managed" },
];

export function BuyerReviews({ reviews: buyerReviews = demoReviews }: { reviews?: typeof demoReviews }) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setActive(current => (current + 1) % buyerReviews.length), 3600);
    return () => window.clearInterval(timer);
  }, [buyerReviews.length]);
  const review = buyerReviews[active % buyerReviews.length];
  return <section className="buyer-reviews mt-10 border-y border-slate-200 py-12 sm:py-14" aria-label="Customer reviews"><div className="grid gap-8 lg:grid-cols-[0.7fr_1.3fr] lg:items-center"><div><div className="text-[12px] font-bold uppercase tracking-[0.16em] text-slate-500">Buyer reviews</div><h2 className="mt-2 max-w-sm text-[clamp(1.9rem,3.3vw,3.1rem)] font-black leading-[1.05] tracking-[-0.025em] text-slate-950">Retailers sharing real momentum.</h2><p className="mt-4 max-w-sm text-[14px] leading-relaxed text-slate-600">In the words of shops that run on {brand.name}.</p><div className="mt-6 flex gap-2" aria-label="Review position">{buyerReviews.map((item, index) => <button key={`${item.business}-${index}`} onClick={() => setActive(index)} aria-label={`Show ${item.business} review`} className={`h-2 rounded-full transition-all ${active === index ? "w-8 bg-slate-950" : "w-2 bg-slate-300 hover:bg-slate-500"}`} />)}</div></div><article key={review.business} className="buyer-review-card rounded-[24px] border border-slate-200 bg-white p-6 shadow-[0_18px_45px_rgba(0, 0, 0,0.07)] sm:p-8" aria-live="polite"><div className="flex items-start justify-between gap-5"><div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-950 text-[12px] font-black tracking-tight text-white">{review.initials}</span><div><div className="font-bold text-slate-950">{review.business}</div><div className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{brand.name} customer</div></div></div>{review.result && <span className="rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-bold text-slate-700">{review.result}</span>}</div><blockquote className="mt-7 max-w-3xl text-[clamp(1.2rem,2vw,1.6rem)] font-semibold leading-snug tracking-[-0.025em] text-slate-800">“{review.quote}”</blockquote><div className="mt-6 text-[13px] font-medium text-slate-500">{review.person}</div></article></div></section>;
}

export function FooterColumn({ title, links, onOpenPage, dark = false }: { title: string; links: { label: string; page?: PublicPage; action?: () => void }[]; onOpenPage: (page: PublicPage) => void; dark?: boolean }) {
  return <div><div className={`text-[12px] font-bold uppercase tracking-[0.14em] ${dark ? "text-slate-300" : "text-slate-950"}`}>{title}</div><div className="mt-5 flex flex-col items-start gap-3">{links.map(link => <button key={link.label} onClick={() => link.page ? onOpenPage(link.page) : link.action?.()} className={`group text-left text-[14px] transition hover:translate-x-0.5 ${dark ? "text-slate-400 hover:text-white" : "text-slate-600 hover:text-slate-950"}`}>{link.label}<span className="ml-1 opacity-0 transition group-hover:opacity-100">→</span></button>)}</div></div>;
}

// ─── Onboarding flow (setup screen) ──────────────────────────────────────────

