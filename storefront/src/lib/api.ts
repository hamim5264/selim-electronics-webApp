// Reads a shop from the backend while a page is drawn. Answers are kept for a minute, and dropped at once when the shop
// changes its website (POST /api/revalidate).
import "server-only";
import { cache } from "react";
import type { SalesPagePublic } from "@devengine/contracts/sales-pages";
import type { DeliveryQuote, ProductDetail, StoreHome, StoreInfo, StoreOrderView, StorePageView, StoreProducts, StoreQuery, StoreSitemap } from "@devengine/contracts/storefront";

const API = process.env.API_URL || "http://127.0.0.1:3000";
const KEY = process.env.STOREFRONT_KEY;
export const KEPT_SEC = 60;
export const shopTag = (shop: string) => `shop:${shop}`;

/** null = there is no such thing. Anything else that goes wrong is an error, so the last good page stays in the cache. */
async function get<T>(shop: string, path: string, fresh = false): Promise<T | null> {
  const res = await fetch(`${API}/api/v1/store/${encodeURIComponent(shop)}/${path}`, {
    headers: KEY ? { "x-storefront-key": KEY } : {}, signal: AbortSignal.timeout(10_000),
    ...(fresh ? { cache: "no-store" as const } : { next: { revalidate: KEPT_SEC, tags: [shopTag(shop)] } }),
  });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`The API answered ${res.status} for ${path.split("?")[0].split("/")[0]}`);
  return (await res.json()) as T;
}

export const getInfo = cache((shop: string) => get<StoreInfo>(shop, "info"));
export const getHome = (shop: string) => get<StoreHome>(shop, "home");
export const getProduct = cache((shop: string, slug: string) => get<ProductDetail>(shop, `products/${encodeURIComponent(slug)}`));
export const getPage = cache((shop: string, slug: string) => get<StorePageView>(shop, `pages/${encodeURIComponent(slug)}`));
export const getSalesPage = cache((shop: string, name: string) => get<SalesPagePublic>(shop, `sales-pages/${encodeURIComponent(name)}`));
/** A product feed as the API makes it, for Google or Facebook. */
export const getFeed = (shop: string, kind: "xml" | "csv") => fetch(`${API}/api/v1/store/${encodeURIComponent(shop)}/feed.${kind}`, { headers: KEY ? { "x-storefront-key": KEY } : {}, signal: AbortSignal.timeout(30_000), next: { revalidate: 900, tags: [shopTag(shop)] } });
export const getDelivery = (shop: string, district: string, amount: number) => get<DeliveryQuote>(shop, `delivery?${new URLSearchParams({ district, amount: String(amount) })}`);
export const getSitemap = (shop: string) => get<StoreSitemap>(shop, "sitemap");
export const getProducts = (shop: string, q: StoreQuery) => get<StoreProducts>(shop, `products?${new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])))}`, !!q.q);
/** Somebody's order: never kept. */
export const getOrder = (shop: string, token: string) => get<StoreOrderView>(shop, `orders/${encodeURIComponent(token)}`, true);
