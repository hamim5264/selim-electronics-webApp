// The catalogue's address ↔ what is asked for. Pure: the storefront app also reads it on the server.
import type { StoreQuery } from "@devengine/contracts/storefront";

const SORTS = ["popular", "new", "price_asc", "price_desc"] as const;
/** Prices in the address are taka, everywhere else paisa. A nonsense value counts as not given. */
export function readQuery(get: (k: string) => string | null | undefined, categoryId?: string): StoreQuery {
  const num = (k: string, max: number) => { const n = Number(get(k) || NaN); return Number.isInteger(n) && n >= 0 && n <= max ? n : undefined; };
  const id = (k: string) => { const v = get(k); return v && /^[\w-]{1,60}$/.test(v) ? v : undefined; };
  const min = num("min", 10_000_000), max = num("max", 10_000_000), sort = SORTS.find(s => s === get("sort")) ?? "popular";
  return {
    q: get("q")?.trim().slice(0, 80) || undefined, cat: categoryId ?? id("cat"), brand: id("brand"), min: min === undefined ? undefined : min * 100, max: max === undefined ? undefined : max * 100,
    sort, stock: get("stock") === "1" ? "1" : undefined, page: Math.min(500, Math.max(1, num("page", 500) ?? 1)),
  };
}
/** Back to an address: only what isn't the default. `categoryId`: the page of one category. */
export function writeQuery(q: StoreQuery, categoryId?: string): string {
  const p = new URLSearchParams();
  if (q.q) p.set("q", q.q);
  if (q.cat && q.cat !== categoryId) p.set("cat", q.cat);
  if (q.brand) p.set("brand", q.brand);
  if (q.min !== undefined) p.set("min", String(Math.round(q.min / 100)));
  if (q.max !== undefined) p.set("max", String(Math.round(q.max / 100)));
  if (q.sort !== "popular") p.set("sort", q.sort);
  if (q.stock) p.set("stock", "1");
  if (q.page > 1) p.set("page", String(q.page));
  const s = p.toString();
  return `${categoryId ? `c/${categoryId}` : "products"}${s ? `?${s}` : ""}`;
}
