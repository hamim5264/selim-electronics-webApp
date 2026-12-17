import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FIRST_DISTRICT } from "@devengine/storefront-ui/delivery";
import { ProductPage } from "@devengine/storefront-ui/product";
import { getDelivery, getProduct } from "../../../../../../lib/api";
import { absolute, jsonLd, metaOf, reviewsLd, shopOf, type ShopParams } from "../../../../../../lib/page";

type P = { params: Promise<ShopParams & { slug: string }> };
export const revalidate = 60;
export const generateStaticParams = () => [];
const load = async (params: P["params"]) => { const at = await shopOf(params), slug = decodeURIComponent((await params).slug); return { ...at, slug, p: at.info.status === "live" ? await getProduct(at.shop, slug) : null }; };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { info, view, p, slug } = await load(params);
  if (!p) return metaOf(info, view, { path: `p/${encodeURIComponent(slug)}`, hidden: true });
  const name = (view.lang === "bn" && p.nameBn) || p.nameEn, taka = (p.price.min / 100).toLocaleString("en-IN");
  return {
    ...metaOf(info, view, { path: `p/${encodeURIComponent(p.slug)}`, title: name, description: p.description || `${name}${p.brand ? ` · ${p.brand}` : ""} · ৳${taka} · ${info.settings.logoText}`, image: p.img?.lg }),
    other: { "product:price:amount": String(p.price.min / 100), "product:price:currency": "BDT", "product:availability": p.stock.state === "out" ? "out of stock" : "in stock" }, // read by Facebook's shop
  };
}
export default async function Product({ params }: P) {
  const { info, p, shop } = await load(params);
  if (info.status !== "live") return null;
  if (!p) notFound();
  const delivery = await getDelivery(shop, FIRST_DISTRICT, p.price.min), url = `${info.url}/p/${encodeURIComponent(p.slug)}`;
  const { min, max } = p.price, availability = `https://schema.org/${p.stock.state === "out" ? "OutOfStock" : "InStock"}`;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
        "@context": "https://schema.org", "@type": "Product", name: p.nameEn, url, image: p.photos?.length ? p.photos.map(x => absolute(info, x.lg)) : p.img ? absolute(info, p.img.lg) : undefined, description: p.description || undefined, brand: p.brand ? { "@type": "Brand", name: p.brand } : undefined, ...reviewsLd(p.reviews),
        offers: min === max ? { "@type": "Offer", url, price: (min / 100).toFixed(2), priceCurrency: "BDT", availability } : { "@type": "AggregateOffer", url, lowPrice: (min / 100).toFixed(2), highPrice: (max / 100).toFixed(2), offerCount: p.variants.length, priceCurrency: "BDT", availability },
      })} />
      <ProductPage key={p.id} p={p} delivery={delivery} />
    </>
  );
}
