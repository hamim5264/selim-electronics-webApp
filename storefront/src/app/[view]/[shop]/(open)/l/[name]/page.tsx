import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SalesPage } from "@devengine/storefront-ui/sales-page";
import { getSalesPage } from "../../../../../../lib/api";
import { absolute, jsonLd, metaOf, reviewsLd, shopOf, type ShopParams } from "../../../../../../lib/page";

type P = { params: Promise<ShopParams & { name: string }> };
export const revalidate = 60;
export const generateStaticParams = () => [];
const load = async (params: P["params"]) => { const at = await shopOf(params), name = decodeURIComponent((await params).name); return { ...at, name, page: at.info.status === "live" ? await getSalesPage(at.shop, name) : null }; };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { info, view, page, name } = await load(params), path = `l/${encodeURIComponent(page?.slug ?? name)}`;
  if (!page) return metaOf(info, view, { path, hidden: true });
  return metaOf(info, view, { path, title: page.doc.headline || page.title, description: page.doc.subline || page.product.description, image: page.doc.photos[0] ?? page.product.img?.lg });
}
export default async function Page({ params }: P) {
  const { info, page } = await load(params);
  if (info.status !== "live") return null;
  if (!page) notFound();
  const p = page.product, { min, max } = p.price, url = `${info.url}/l/${encodeURIComponent(page.slug)}`, availability = `https://schema.org/${p.stock.state === "out" ? "OutOfStock" : "InStock"}`;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
        "@context": "https://schema.org", "@type": "Product", name: p.nameEn, url, image: p.img ? absolute(info, p.img.lg) : undefined, description: p.description || undefined, ...reviewsLd(p.reviews),
        offers: min === max ? { "@type": "Offer", url, price: (min / 100).toFixed(2), priceCurrency: "BDT", availability } : { "@type": "AggregateOffer", url, lowPrice: (min / 100).toFixed(2), highPrice: (max / 100).toFixed(2), offerCount: p.variants.length, priceCurrency: "BDT", availability },
      })} />
      <SalesPage key={page.slug} page={page} />
    </>
  );
}
