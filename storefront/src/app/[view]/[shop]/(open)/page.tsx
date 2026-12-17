import type { Metadata } from "next";
import { HomePage } from "@devengine/storefront-ui/browse";
import { getHome } from "../../../../lib/api";
import { jsonLd, metaOf, shopOf, type ShopParams } from "../../../../lib/page";

type P = { params: Promise<ShopParams> };
export const revalidate = 60;
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { info, view } = await shopOf(params);
  return metaOf(info, view, { path: "" });
}
export default async function Home({ params }: P) {
  const { info, shop } = await shopOf(params);
  if (info.status !== "live") return null;
  const s = info.settings, home = await getHome(shop);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "Store", name: info.name, url: info.url, telephone: s.phone || undefined, description: s.seo.description || s.tagline || undefined, sameAs: Object.values(s.social).filter(Boolean) })} />
      <HomePage sections={home?.sections ?? {}} />
    </>
  );
}
