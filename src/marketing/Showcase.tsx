// The parts of the landing page Super Admin fills under Website content: customer apps with their own store links, and
// adverts. The editor there shows the same components, so what it previews is what the page has.
import type { SiteAdView, SiteAppView } from "@devengine/contracts/site";
import appleLogoImg from "../../asstes/images/apple-logo.png";
import playstoreImg from "../../asstes/images/playstore.png";

function StoreLink({ store, href, app }: { store: "play" | "apple"; href: string; app: string }) {
  const [top, name] = store === "play" ? ["Get it on", "Google Play"] : ["Download on the", "App Store"];
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${app}: ${top} ${name}`} className="flex items-center gap-2.5 rounded-xl bg-slate-950 px-4 py-2.5 text-white transition hover:bg-slate-800">
      <img src={store === "play" ? playstoreImg : appleLogoImg} alt="" className={`h-6 w-6 object-contain ${store === "apple" ? "brightness-0 invert" : ""}`} />
      <span><span className="block text-[10px] font-medium leading-tight text-slate-300">{top}</span><span className="block text-[14px] font-semibold leading-tight">{name}</span></span>
    </a>
  );
}

export function AppCard({ app, soon, wide = false }: { app: SiteAppView; /** said while it is in no store */ soon: string; /** the only app: picture and words side by side */ wide?: boolean }) {
  return (
    <article className={`flex h-full flex-col overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-sm ${wide && app.shot ? "lg:flex-row-reverse" : ""}`}>
      {app.shot && <div className={`bg-slate-100 ${wide ? "h-[260px] sm:h-[380px] lg:h-auto lg:min-h-[400px] lg:flex-1" : "h-[230px]"} relative`}><img src={app.shot} alt={`Screenshot of ${app.name}`} loading="lazy" className="absolute inset-0 h-full w-full object-contain p-4" /></div>}
      <div className={`flex flex-1 flex-col p-6 ${wide ? "sm:p-9 lg:justify-center" : ""}`}>
        <div className="flex items-center gap-3.5">
          {app.icon ? <img src={app.icon} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-2xl object-cover ring-1 ring-black/5" /> : <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-[18px] font-black text-white">{app.name.slice(0, 2).toUpperCase()}</span>}
          <div className="min-w-0"><h3 className={`break-words font-bold leading-tight text-slate-950 ${wide ? "text-[26px]" : "text-[18px]"}`}>{app.name}</h3>{app.by && <div className="mt-0.5 break-words text-[13px] text-slate-500">{app.by}</div>}</div>
        </div>
        {app.text && <p className={`mt-4 whitespace-pre-line break-words leading-relaxed text-slate-600 ${wide ? "text-[16px]" : "text-[14px]"}`}>{app.text}</p>}
        <div className={wide ? "pt-7" : "mt-auto pt-5"}>
          {app.playUrl || app.appleUrl
            ? <div className="flex flex-wrap gap-2">{app.playUrl && <StoreLink store="play" href={app.playUrl} app={app.name} />}{app.appleUrl && <StoreLink store="apple" href={app.appleUrl} app={app.name} />}</div>
            : <p className="text-[13px] font-semibold text-slate-600">{soon || "Coming soon"}</p>}
        </div>
      </div>
    </article>
  );
}

export function CustomerApps({ apps, soon }: { apps: SiteAppView[]; soon: string }) {
  if (!apps.length) return null;
  const one = apps.length === 1;
  return (
    <section id="customer-apps" className="border-t border-slate-200 py-20">
      <h2 className="max-w-2xl text-[clamp(2.2rem,4vw,3.8rem)] font-black leading-[1.04] tracking-[-0.03em] text-slate-950">{one ? "The customer app." : "Apps for customers."}</h2>
      <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-slate-600">Browse, order and follow a delivery from your phone.</p>
      <ul className={`mt-9 grid gap-4 ${one ? "" : apps.length === 2 || apps.length === 4 ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3"}`}>{apps.map((a, i) => <li key={i} className="min-w-0"><AppCard app={a} soon={soon} wide={one} /></li>)}</ul>
    </section>
  );
}

const Outside = ({ href, className, children }: { href: string; className: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer sponsored" className={className}>{children}</a>;

export function AdCard({ ad, wide = false }: { ad: SiteAdView; /** alone in its row */ wide?: boolean }) {
  if (ad.look === "picture" && ad.image) {
    const picture = <img src={ad.image} alt={ad.title} loading="lazy" className="block h-auto w-full" />, box = "block overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-sm";
    return ad.href ? <Outside href={ad.href} className={`${box} transition hover:shadow-lg`}>{picture}</Outside> : <div className={box}>{picture}</div>;
  }
  return (
    <article className={`flex h-full flex-col overflow-hidden rounded-[24px] bg-slate-950 text-white ${wide && ad.image ? "md:flex-row-reverse" : ""}`}>
      {ad.image && <div className={`relative shrink-0 bg-slate-900 ${wide ? "h-[220px] md:h-auto md:min-h-[260px] md:w-1/2" : "h-[220px]"}`}><img src={ad.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /></div>}
      <div className={`flex flex-1 flex-col justify-center p-7 ${wide ? "sm:p-10" : ""}`}>
        <h3 className={`break-words font-bold leading-[1.15] tracking-[-0.02em] ${wide ? "text-[clamp(1.6rem,3vw,2.5rem)]" : "text-[22px]"}`}>{ad.title}</h3>
        {ad.text && <p className="mt-3 max-w-xl whitespace-pre-line break-words text-[15px] leading-relaxed text-slate-300">{ad.text}</p>}
        {ad.href && <div className="pt-6"><Outside href={ad.href} className="inline-block rounded-xl bg-white px-5 py-3 text-[14px] font-bold text-slate-950 transition hover:bg-slate-200">{ad.button || "Learn more"}</Outside></div>}
      </div>
    </article>
  );
}

/** The adverts of one place on the page; nothing when there are none. */
export function Ads({ ads, place }: { ads: SiteAdView[]; place: SiteAdView["place"] }) {
  const here = ads.filter(a => a.place === place), one = here.length === 1;
  if (!here.length) return null;
  return (
    <section aria-label="Advertisements" className="py-8">
      <ul className={`grid items-stretch gap-4 ${one ? "" : here.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>{here.map((a, i) => <li key={i} className="min-w-0"><AdCard ad={a} wide={one} /></li>)}</ul>
    </section>
  );
}
