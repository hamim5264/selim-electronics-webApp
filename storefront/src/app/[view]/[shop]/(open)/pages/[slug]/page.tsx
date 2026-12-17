import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomPage } from "@devengine/storefront-ui/browse";
import { getPage } from "../../../../../../lib/api";
import { metaOf, shopOf, type ShopParams } from "../../../../../../lib/page";

type P = { params: Promise<ShopParams & { slug: string }> };
export const revalidate = 60;
export const generateStaticParams = () => [];
const load = async (params: P["params"]) => { const at = await shopOf(params), { slug } = await params; return { ...at, slug, page: at.info.status === "live" ? await getPage(at.shop, slug) : null }; };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { info, view, slug, page } = await load(params);
  return metaOf(info, view, { path: `pages/${slug}`, title: page ? (view.lang === "bn" && page.titleBn) || page.title : undefined, description: page?.body.slice(0, 200), hidden: !page });
}
export default async function Page({ params }: P) {
  const { info, page } = await load(params);
  if (info.status !== "live") return null;
  return page ? <CustomPage page={page} /> : notFound();
}
