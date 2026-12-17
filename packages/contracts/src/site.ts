import type { BrandView } from "./pictures.ts";
import type { PlatformSettings, SiteAd, SiteApp, SiteContent } from "./settings.ts";

/** GET /site: what DevEngine's own landing page shows. Written in Super Admin → Website content. */
export type SiteView = { /** what the platform is called and how it looks */ brand: BrandView; content: Omit<SiteContent, "featured" | "customerApps" | "ads">; /** customer apps Super Admin shows, with the addresses of their pictures */ customerApps: SiteAppView[]; /** adverts that run today */ ads: SiteAdView[]; /** shops Super Admin features, only while their website is live */ shops: { name: string; slug: string; vertical: string; url: string }[]; /** how to reach DevEngine: also under Help & support in every shop. Empty = not given */ contact: Contact };
export type SiteAppView = Pick<SiteApp, "name" | "by" | "text" | "playUrl" | "appleUrl"> & { icon: string | null; shot: string | null };
export type SiteAdView = Pick<SiteAd, "title" | "text" | "look" | "button" | "href" | "place"> & { image: string | null };
export type Contact = { phone: string; whatsapp: string; email: string; hours: string };
export const contactOf = (g: PlatformSettings["general"]): Contact => ({ phone: g.supportPhone, whatsapp: g.supportWhatsapp, email: g.supportEmail, hours: g.supportHours });
