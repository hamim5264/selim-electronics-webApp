import type { Metadata } from "next";
import Catalogue, { type Search } from "../../../../../../lib/Catalogue";
import { metaOf, shopOf, type ShopParams } from "../../../../../../lib/page";

type P = { params: Promise<ShopParams & { id: string }>; searchParams: Search };
export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const { info, view } = await shopOf(params), { id } = await params, asked = Object.keys(await searchParams).filter(k => k !== "lang"), c = info.categories.find(x => x.id === id);
  return metaOf(info, view, { path: `c/${id}`, title: c && (view.lang === "bn" ? c.nameBn : c.nameEn), hidden: !c || asked.length > 0 });
}
export default async function Category({ params, searchParams }: P) {
  return <Catalogue params={params} search={searchParams} categoryId={(await params).id} />;
}
