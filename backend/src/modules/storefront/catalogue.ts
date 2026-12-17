import { stockState } from "@devengine/core/storefront";
import { searchText } from "@devengine/core/stock";
import type { PublicProduct } from "@devengine/contracts/storefront";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import type { Tx } from "../../db/tenant-db.js";
import type { FileStorage } from "../../storage/storage.js";
import { imageUrls } from "../files/files.service.js";
import type { Who } from "../tenancy/who.js";

/** Where online orders are packed and at which prices: what "in stock" and "price" mean on the website. */
export type Shelf = { branchId: string; listId: string | null };
export async function shelfOf(tx: Tx, who: Who, settings: ShopSettingsView): Promise<Shelf> {
  const want = settings.orders.value.orders.branchId;
  const open = await tx.branch.findMany({ where: { archivedAt: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  const list = who.has("catalog.price_lists") ? await tx.priceList.findFirst({ where: { kind: "online" }, orderBy: { createdAt: "asc" }, select: { id: true } }) : null;
  return { branchId: (open.find((b) => b.id === want) ?? open[0]).id, listId: list?.id ?? null };
}

type Sort = "popular" | "new" | "price_asc" | "price_desc" | "featured";
export type ShownQuery = { ids?: string[]; slug?: string; q?: string; cats?: string[]; brand?: string; min?: number; max?: number; inStock?: boolean; onSale?: boolean; sort?: Sort; limit: number; offset?: number; not?: string };
export type ShownRow = {
  id: string; kind: string; online_slug: string; name_en: string; name_bn: string | null; category_id: string | null; brand_id: string | null; brand: string | null; mrp: bigint | null; min: bigint; max: bigint; free: string | null; reorder_level: string | null;
  warranty_months: number | null; image: unknown; updated_at: Date; total: number;
};

/**
 * Products the website shows: published, not archived, a product with sizes or colours only while it has some. Prices come
 * from the "online" price list when there is one. `free` of a product with variants adds up what each has.
 */
export function listShown(tx: Tx, s: Shelf, f: ShownQuery): Promise<ShownRow[]> {
  const words = f.q ? searchText(f.q).split(" ").filter(Boolean).map((w) => `%${w.replace(/[\\%_]/g, "\\$&")}%`) : [];
  const sort = f.sort ?? "popular", sold = sort === "popular" || sort === "featured";
  return tx.$queryRaw<ShownRow[]>`
    with item as (
      select p.id, coalesce(p.parent_id, p.id) as shown, coalesce(i.price, p.price) as price, case when s.free is null then 999999 else greatest(0, least(999, s.free)) end as capped, s.free
        from products p
        join sellable_stock s on s.product_id = p.id and s.branch_id = ${s.branchId}::uuid
        left join price_list_items i on i.product_id = p.id and i.price_list_id = ${s.listId}::uuid
       where p.archived_at is null and p.kind <> 'variant_parent'
    ), agg as (
      select shown, min(price) as min, max(price) as max, case when count(*) = 1 then max(case when free is null then 999999 else greatest(0, free) end) else sum(capped) end as free from item group by shown
    ), sold as (
      select coalesce(p.parent_id, p.id) as shown, sum(l.qty) as n from sales x join sale_lines l on l.sale_id = x.id join products p on p.id = l.product_id
       where ${sold} and x.status <> 'void' and x.sold_at >= now() - interval '90 days' group by 1
    )
    select p.id, p.kind, p.online_slug, p.name_en, p.name_bn, p.category_id, p.brand_id, b.name as brand, p.mrp, a.min, a.max, a.free::text, p.reorder_level::text, p.warranty_months, p.updated_at, count(*) over ()::int as total,
           coalesce(f.variants, (select cf.variants from products c join files cf on cf.id = c.image_id where c.parent_id = p.id and c.archived_at is null and cf.variants is not null order by c.id limit 1)) as image
      from products p join agg a on a.shown = p.id left join brands b on b.id = p.brand_id left join files f on f.id = p.image_id left join sold on sold.shown = p.id
     where p.online_published and p.archived_at is null and p.parent_id is null
       and (${f.ids ?? null}::uuid[] is null or p.id = any(${f.ids ?? []}::uuid[])) and (${f.slug ?? null}::text is null or p.online_slug = ${f.slug ?? null}) and (${f.not ?? null}::uuid is null or p.id <> ${f.not ?? null}::uuid)
       and (${f.cats ?? null}::uuid[] is null or p.category_id = any(${f.cats ?? []}::uuid[])) and (${f.brand ?? null}::uuid is null or p.brand_id = ${f.brand ?? null}::uuid)
       and not exists (select 1 from unnest(${words}::text[]) w where p.search_text || ' ' || lower(coalesce(b.name, '')) not like w)
       and (${f.min ?? null}::bigint is null or a.max >= ${f.min ?? null}::bigint) and (${f.max ?? null}::bigint is null or a.min <= ${f.max ?? null}::bigint)
       and (not ${!!f.inStock} or a.free >= 1) and (not ${!!f.onSale} or p.mrp > a.min)
     order by case when ${!!f.ids} then array_position(${f.ids ?? []}::uuid[], p.id) end, case when ${sort} = 'featured' then (coalesce(p.mrp, 0) > a.min)::int end desc, case when ${sort} = 'price_asc' then a.min end, case when ${sort} = 'price_desc' then a.min end desc,
              case when ${sort} = 'new' then p.created_at end desc, coalesce(sold.n, 0) desc, p.name_en, p.id
     limit ${f.limit} offset ${f.offset ?? 0}`;
}

export const picture = (storage: FileStorage, variants: unknown) => {
  const u = imageUrls(storage, variants);
  return u ? { md: u.md, lg: u.lg } : null;
};
/** Stock as a customer sees it: the exact number only when it is nearly gone. */
export function stockView(free: string | number | null, reorder: string | number | null) {
  const n = free === null ? 999_999 : Math.floor(Number(free)), state = stockState(n, reorder === null ? null : Number(reorder));
  return { state, left: state === "low" ? n : null };
}
export const publicProduct = (storage: FileStorage, r: ShownRow): PublicProduct => ({
  id: r.id, slug: r.online_slug, nameEn: r.name_en, nameBn: r.name_bn, img: picture(storage, r.image), brand: r.brand, categoryId: r.category_id, price: { min: Number(r.min), max: Number(r.max), mrp: r.mrp !== null && r.mrp > r.min ? Number(r.mrp) : null },
  stock: stockView(r.free, r.reorder_level), hasVariants: r.kind === "variant_parent", warrantyMonths: r.warranty_months,
});

export type Item = { id: string; parent_id: string | null; slug: string; name_en: string; name_bn: string | null; parent_en: string | null; parent_bn: string | null; attributes: Record<string, string> | null; price: bigint; mrp: bigint | null; free: string | null; reorder_level: string | null; image: unknown };
/** Things a cart can hold, with today's price and stock. What isn't sold online (any more) is missing from the answer. */
export function readItems(tx: Tx, s: Shelf, f: { ids?: string[]; parentId?: string }): Promise<Item[]> {
  return tx.$queryRaw<Item[]>`
    select p.id, p.parent_id, coalesce(m.online_slug, p.online_slug) as slug, p.name_en, p.name_bn, m.name_en as parent_en, m.name_bn as parent_bn, p.attributes, coalesce(i.price, p.price) as price, coalesce(p.mrp, m.mrp) as mrp, s.free::text,
           coalesce(p.reorder_level, m.reorder_level)::text as reorder_level, coalesce(f.variants, mf.variants) as image
      from products p left join products m on m.id = p.parent_id
      join sellable_stock s on s.product_id = p.id and s.branch_id = ${s.branchId}::uuid
      left join price_list_items i on i.product_id = p.id and i.price_list_id = ${s.listId}::uuid
      left join files f on f.id = p.image_id left join files mf on mf.id = m.image_id
     where (p.id = any(${f.ids ?? []}::uuid[]) or p.parent_id = ${f.parentId ?? null}::uuid) and p.kind <> 'variant_parent' and p.archived_at is null and m.archived_at is null and coalesce(m.online_published, p.online_published)
     order by p.created_at, p.id`;
}
export const itemImage = (storage: FileStorage, i: Item) => picture(storage, i.image);
export const freeOf = (i: Item) => (i.free === null ? Infinity : Number(i.free));
