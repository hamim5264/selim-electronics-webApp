"use client";
// Looking around: home, the catalogue with its filters, and the shop's own pages. What to show comes in as props, so the
// storefront app can draw these on the server.
import { useEffect, useState } from "react";
import type { PublicProduct, StorePageView, StoreProducts, StoreQuery } from "@devengine/contracts/storefront";
import type { PolicyKind } from "@devengine/core/storefront";
import Icon from "./Icon";
import { useLocale } from "./locale";
import { A, H1, Label, NotFound, ProductCard, Shell, btn, btn2, field, usedCategories } from "./parts";
import { writeQuery } from "./query";
import { Section } from "./sections";
import { useStore } from "./store";

export function HomePage({ sections }: { sections: Record<string, PublicProduct[]> }) {
  const { theme } = useStore().info;
  const shown = theme.home.filter(s => s.type !== "announcement" && !s.hidden);
  // Each kind of section can be linked to: #menu, #enquiry…
  return <main>{shown.map((s, i) => <div key={s.id} id={shown.findIndex(x => x.type === s.type) === i ? s.type : undefined} data-sec={s.id} className="sf-sec"><Section s={s} products={sections[s.id]} first={i === 0} /></div>)}</main>;
}

export function CataloguePage({ result, query, categoryId }: { result: StoreProducts; query: StoreQuery; categoryId?: string }) {
  const { info, go } = useStore();
  const { tr, bn, num } = useLocale();
  const [filters, setFilters] = useState(false);
  const [q, setQ] = useState(query.q ?? "");
  useEffect(() => setQ(query.q ?? ""), [query.q]);
  const { items: list, total, page, pages } = result;
  const cat = info.categories.find(c => c.id === query.cat);
  const at = (p: Partial<StoreQuery>) => writeQuery({ ...query, page: 1, ...p }, categoryId);
  const taka = (v: string) => { const n = v.replace(/[০-৯]/g, d => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/\D/g, ""); return n ? Math.min(10_000_000, Number(n)) * 100 : undefined; };
  const Price = ({ k, hint }: { k: "min" | "max"; hint: string }) => (
    <input key={`${k}${query[k]}`} className={field} inputMode="numeric" aria-label={hint} placeholder={hint} defaultValue={query[k] === undefined ? "" : query[k]! / 100}
      onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} onBlur={e => { const v = taka(e.target.value); if (v !== query[k]) go(at({ [k]: v })); }} />
  );
  const Filters = (
    <div className="space-y-5 text-[0.9em]">
      {!categoryId && (
        <label className="block"><Label>{tr("Category", "ক্যাটাগরি")}</Label>
          <select className={field} value={query.cat ?? ""} onChange={e => go(at({ cat: e.target.value || undefined }))}>
            <option value="">{tr("All", "সব")}</option>
            {usedCategories(info).map(c => <option key={c.id} value={c.id}>{bn ? c.nameBn : c.nameEn}</option>)}
          </select>
        </label>
      )}
      <label className="block"><Label>{tr("Brand", "ব্র্যান্ড")}</Label>
        <select className={field} value={query.brand ?? ""} onChange={e => go(at({ brand: e.target.value || undefined }))}>
          <option value="">{tr("All", "সব")}</option>
          {info.brands.filter(b => b.used).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      <div><Label>{tr("Price (৳)", "দাম (৳)")}</Label><div className="flex gap-2">{Price({ k: "min", hint: tr("Min", "কম") })}{Price({ k: "max", hint: tr("Max", "বেশি") })}</div></div>
      <label className="flex items-center gap-2"><input type="checkbox" checked={!!query.stock} onChange={e => go(at({ stock: e.target.checked ? "1" : undefined }))} />{tr("In stock only", "শুধু স্টকে থাকা")}</label>
    </div>
  );
  return (
    <Shell>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><H1>{cat ? (bn ? cat.nameBn : cat.nameEn) : query.q ? tr(`Results for “${query.q}”`, `“${query.q}”-এর ফলাফল`) : tr("All products", "সব পণ্য")}</H1><p className="mt-1 text-[0.85em] text-neutral-600">{tr(`${total} ${total === 1 ? "product" : "products"}`, `${num(total)}টি পণ্য`)}</p></div>
        <form className="flex w-full gap-2 sm:w-auto" onSubmit={e => { e.preventDefault(); go(at({ q: q.trim() || undefined })); }}>
          <input className={`${field} sm:w-64`} value={q} onChange={e => setQ(e.target.value)} aria-label={tr("Search products", "পণ্য খুঁজুন")} placeholder={tr("Search products", "পণ্য খুঁজুন")} />
          <button className={btn} aria-label={tr("Search", "খুঁজুন")}><Icon name="search" size={16} /></button>
        </form>
      </div>
      <div className="mb-4 flex items-center justify-between gap-2">
        <button className={`${btn2} py-2 lg:hidden`} onClick={() => setFilters(true)}><span className="flex items-center gap-2"><Icon name="sliders" size={15} />{tr("Filters", "ফিল্টার")}</span></button>
        <select aria-label={tr("Sort", "সাজান")} className={`${field} ml-auto w-auto`} style={{ width: "auto" }} value={query.sort} onChange={e => go(at({ sort: e.target.value as StoreQuery["sort"] }))}>
          <option value="popular">{tr("Popular", "জনপ্রিয়")}</option><option value="new">{tr("Newest", "নতুন")}</option>
          <option value="price_asc">{tr("Price: low to high", "দাম: কম থেকে বেশি")}</option><option value="price_desc">{tr("Price: high to low", "দাম: বেশি থেকে কম")}</option>
        </select>
      </div>
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">{Filters}</aside>
        <div className="min-w-0">
          {list.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">{list.map((x, i) => <ProductCard key={x.id} p={x} first={i < 2} />)}</div>
          ) : <p className="rounded-[var(--sf-radius)] bg-white p-10 text-center text-neutral-600">{tr("No products match. Try fewer filters.", "কোনো পণ্য মেলেনি। ফিল্টার কমিয়ে দেখুন।")}</p>}
          {pages > 1 && (
            <nav aria-label={tr("Pages", "পাতা")} className="mt-8 flex items-center justify-center gap-4 text-[0.9em]">
              {page > 1 && <A to={at({ page: page - 1 })} className={btn2}>{tr("Previous", "আগের")}</A>}
              <span className="text-neutral-600">{tr(`Page ${page} of ${pages}`, `${num(pages)}-এর ${num(page)} নম্বর পাতা`)}</span>
              {page < pages && <A to={at({ page: page + 1 })} className={btn2}>{tr("Next", "পরের")}</A>}
            </nav>
          )}
        </div>
      </div>
      {filters && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40 lg:hidden" onClick={() => setFilters(false)}>
          <div role="dialog" aria-modal="true" aria-label={tr("Filters", "ফিল্টার")} className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 text-black" onClick={e => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between"><span className="font-bold">{tr("Filters", "ফিল্টার")}</span><button aria-label={tr("Close", "বন্ধ")} onClick={() => setFilters(false)}><Icon name="x" size={20} /></button></div>
            {Filters}
            <button className={`${btn} mt-6 w-full`} onClick={() => setFilters(false)}>{tr(`Show ${total} products`, `${num(total)}টি পণ্য দেখুন`)}</button>
          </div>
        </div>
      )}
    </Shell>
  );
}

export function CustomPage({ page }: { page: StorePageView }) {
  const { bn } = useLocale();
  return <Shell narrow><H1>{bn && page.titleBn ? page.titleBn : page.title}</H1><div className="mt-5 whitespace-pre-line leading-relaxed text-neutral-700">{page.body}</div></Shell>;
}
const POLICY_TITLE: Record<PolicyKind, [string, string]> = { shipping: ["Shipping policy", "ডেলিভারি নীতি"], returns: ["Returns & refunds", "ফেরত ও রিফান্ড"], privacy: ["Privacy policy", "গোপনীয়তা নীতি"], terms: ["Terms of service", "শর্তাবলি"] };
export function PolicyPage({ kind }: { kind: string }) {
  const { policies } = useStore().info.settings;
  const { tr } = useLocale();
  if (!Object.keys(POLICY_TITLE).includes(kind)) return <NotFound />;
  const k = kind as PolicyKind;
  return <Shell narrow><H1>{tr(...POLICY_TITLE[k])}</H1><div className="mt-5 whitespace-pre-line leading-relaxed text-neutral-700">{policies[k] || tr("This policy hasn't been written yet.", "এই নীতি এখনো লেখা হয়নি।")}</div></Shell>;
}
