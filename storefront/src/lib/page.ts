// What every page starts with: the shop, and how it is seen.
import "server-only";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { PublicReviews } from "@devengine/contracts/sales-pages";
import type { StoreInfo } from "@devengine/contracts/storefront";
import { getInfo } from "./api";
import { readView, type View } from "./view";

export type ShopParams = { view: string; shop: string };
export async function shopOf(params: Promise<ShopParams>): Promise<{ info: StoreInfo; view: View; shop: string }> {
  const { view: key, shop } = await params, view = readView(key, shop), info = view && /^[a-z0-9-]{1,60}$/.test(shop) ? await getInfo(shop) : null;
  if (!view || !info) notFound();
  return { info, view, shop };
}

/** Pictures may live on this very address. */
export const absolute = (info: StoreInfo, url: string) => (/^https?:/.test(url) ? url : new URL(url, info.url).href);
type Page = { path: string; title?: string; description?: string; image?: string | null; /** one person's page, or a search */ hidden?: boolean };
/** What search engines and a shared link show. */
export function metaOf(info: StoreInfo, view: View, p: Page): Metadata {
  const s = info.settings, url = `${info.url}${p.path ? `/${p.path}` : ""}`, bn = `${url}${url.includes("?") ? "&" : "?"}lang=bn`;
  const title = p.title ? `${p.title} | ${s.logoText}` : s.seo.title || s.logoText, description = (p.description || s.seo.description || s.tagline || s.logoText).replace(/\s+/g, " ").slice(0, 300);
  const image = p.image || s.seo.ogImage || info.logo, images = image ? [{ url: absolute(info, image) }] : [];
  return {
    title, description, robots: p.hidden || info.status !== "live" ? { index: false, follow: false } : undefined,
    alternates: p.hidden ? undefined : { canonical: view.lang === "bn" ? bn : url, languages: { en: url, bn, "x-default": url } },
    openGraph: { title: p.title ?? title, description, url, siteName: s.logoText, type: "website", locale: view.lang === "bn" ? "bn_BD" : "en_US", images }, twitter: { card: images.length && image !== info.logo ? "summary_large_image" : "summary", title: p.title ?? title, description, images },
  };
}
/** Inside a <script>: a product's name must not be able to close it. */
export const jsonLd = (v: unknown) => ({ __html: JSON.stringify(v).replace(/</g, "\\u003c") });
/** Stars for search engines: only when real buyers gave them. */
export const reviewsLd = (r: PublicReviews | undefined) => (r && r.count > 0 && r.stars !== null ? {
  aggregateRating: { "@type": "AggregateRating", ratingValue: r.stars, reviewCount: r.count, bestRating: 5, worstRating: 1 },
  review: r.items.slice(0, 5).map(x => ({ "@type": "Review", author: { "@type": "Person", name: x.name }, datePublished: x.at.slice(0, 10), reviewRating: { "@type": "Rating", ratingValue: x.stars, bestRating: 5, worstRating: 1 }, reviewBody: x.text || undefined })),
} : {});
