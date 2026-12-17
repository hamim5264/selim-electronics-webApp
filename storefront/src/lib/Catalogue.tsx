import "server-only";
import { notFound } from "next/navigation";
import { CataloguePage } from "@devengine/storefront-ui/browse";
import { readQuery } from "@devengine/storefront-ui/query";
import { getProducts } from "./api";
import { shopOf, type ShopParams } from "./page";

export type Search = Promise<Record<string, string | string[] | undefined>>;
/** All products, or one category of them. */
export default async function Catalogue({ params, search, categoryId }: { params: Promise<ShopParams>; search: Search; categoryId?: string }) {
  const { info, shop } = await shopOf(params), asked = await search;
  if (info.status !== "live") return null;
  const query = readQuery(k => { const v = asked[k]; return Array.isArray(v) ? v[0] : v; }, categoryId), result = await getProducts(shop, query);
  if (!result || (categoryId && !info.categories.some(c => c.id === categoryId))) notFound();
  return <CataloguePage result={result} query={query} categoryId={categoryId} />;
}
