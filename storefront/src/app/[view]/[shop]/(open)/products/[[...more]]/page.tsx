// The list depends on what was searched, so it is drawn for each request from answers that are kept for a minute. The
// optional [[...more]] only tells Next that this page can't be made beforehand; nothing lives under /products/.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Catalogue, { type Search } from "../../../../../../lib/Catalogue";
import { metaOf, shopOf, type ShopParams } from "../../../../../../lib/page";

type P = { params: Promise<ShopParams & { more?: string[] }>; searchParams: Search };
export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const { info, view } = await shopOf(params), asked = Object.keys(await searchParams).filter(k => k !== "lang");
  return metaOf(info, view, { path: "products", title: view.lang === "bn" ? "সব পণ্য" : "All products", hidden: asked.length > 0 });
}
export default async function Products({ params, searchParams }: P) {
  if ((await params).more) notFound();
  return <Catalogue params={params} search={searchParams} />;
}
