// /products: searchable product list with stock, filters, label queue bulk action and export.
import { useMemo, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { useShopRun } from "../../data/shop/actions";
import { useRoleAllows, useSeesCost } from "../access";
import { useShop } from "../../data/shop/store";
import type { Product } from "../../data/shop/types";
import { exportTables } from "../../workspace/export";
import { ProductThumb } from "../../ui/Avatar";
import Button from "../../ui/Button";
import DataView from "../../ui/DataView";
import { Meter, StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { ExportMenu, FilterSelect, Page, SearchBox, branchLabel, productName, unitName, useMerchantNav, useWritable } from "../kit";
import { KIND_LABEL, ModuleTabs, stockOf, stockState, tracksStock, useProductLimit } from "./shared";

export default function ProductList() {
  const { tr, bn, money, num } = useLocale();
  const { go, branchId, branches } = useMerchantNav();
  const { can } = useEntitlement();
  const writable = useWritable() && useRoleAllows()("products.create");
  const seesCost = useSeesCost();
  const toast = useToast();
  const run = useShopRun();
  const db = useShop(d => d);
  const limit = useProductLimit();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [brand, setBrand] = useState("all");
  const [stock, setStock] = useState("all");
  const [kind, setKind] = useState("all");
  const [archived, setArchived] = useState(false);
  const [sel, setSel] = useState<string[]>([]);

  const rows = useMemo(() => {
    const s = toAsciiDigits(q).toLowerCase().trim();
    return db.products
      .filter(p => !p.parentId && (archived ? !!p.archivedAt : !p.archivedAt))
      .filter(p => cat === "all" || p.categoryId === cat)
      .filter(p => brand === "all" || p.brandId === brand)
      .filter(p => kind === "all" || p.kind === kind)
      .filter(p => stock === "all" || stockState(db, p, branchId) === stock)
      .filter(p => {
        if (!s) return true;
        const kids = db.products.filter(c => c.parentId === p.id);
        return [p, ...kids].some(x => `${x.nameEn} ${x.nameBn ?? ""} ${x.sku} ${x.barcode ?? ""} ${x.medicine?.generic ?? ""} ${x.medicine?.manufacturer ?? ""}`.toLowerCase().includes(s));
      })
      .sort((a, b) => a.nameEn.localeCompare(b.nameEn));
  }, [db, q, cat, brand, kind, stock, archived, branchId]);

  const catName = (id?: string | null) => { const c = db.categories.find(x => x.id === id); return c ? (bn ? c.nameBn : c.nameEn) : ""; };
  const brandName = (id?: string | null) => db.brands.find(x => x.id === id)?.name ?? "";
  const kids = (p: Product) => db.products.filter(c => c.parentId === p.id && !c.archivedAt).length;
  const branchText = branchId === "all" ? tr("All branches", "সব শাখা") : branchLabel(branches.find(b => b.id === branchId), bn);

  const stockCell = (p: Product) => {
    if (!tracksStock(p)) return <span className="text-neutral-400">—</span>;
    const st = stockState(db, p, branchId);
    const q2 = stockOf(db, p, branchId);
    return (
      <span className={`inline-flex items-center gap-1.5 font-semibold tabular-nums ${st === "out" ? "text-red-600" : st === "low" ? "text-amber-700" : "text-black"}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${st === "out" ? "bg-red-500" : st === "low" ? "bg-amber-400" : "bg-brand"}`} />
        {num(q2)} <span className="font-normal text-neutral-500">{unitName(db, p.unitId, bn)}</span>
      </span>
    );
  };
  const toggle = (id: string) => setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));

  const addToLabels = () => {
    const ids = sel.flatMap(id => { const p = db.products.find(x => x.id === id); return p?.kind === "variant_parent" ? db.products.filter(c => c.parentId === id && !c.archivedAt).map(c => c.id) : [id]; });
    run(d => {
      const q2 = [...d.labelQueue];
      ids.forEach(id => { const ex = q2.find(x => x.productId === id); if (ex) ex.qty += 1; else q2.push({ productId: id, qty: 1 }); });
      return { ...d, labelQueue: q2.map(x => ({ ...x })) };
    });
    toast(tr("{n} added to the label queue", "{n}টি লেবেল তালিকায় যোগ হলো", { n: ids.length }));
    setSel([]);
  };

  const doExport = (f: "csv" | "pdf" | "xlsx") => exportTables(f, `products-${new Date().toISOString().slice(0, 10)}`, [{
    title: tr("Products", "পণ্য"),
    subtitle: `${db.settings.nameEn} · ${branchText}`,
    summary: [["Products", String(rows.length)], ...(seesCost ? [["Stock value (cost)", `Tk ${num(Math.round(rows.reduce((s, p) => s + (tracksStock(p) ? stockOf(db, p, branchId) * p.cost : 0), 0) / 100))}`] as [string, string]] : [])],
    columns: [{ header: "Name" }, { header: "SKU" }, { header: "Barcode" }, { header: "Category" }, { header: "Brand" }, { header: "Price", money: true }, ...(seesCost ? [{ header: "Cost", money: true }] : []), { header: "Stock", align: "right" }],
    rows: rows.map(p => [p.nameEn, p.sku, p.barcode ?? "", catName(p.categoryId), brandName(p.brandId), p.price, ...(seesCost ? [p.cost] : []), tracksStock(p) ? stockOf(db, p, branchId) : ""]),
  }], { kicker: "Products", landscape: true });

  return (
    <Page
      title={tr("Products", "পণ্য")}
      subtitle={`${num(rows.length)} ${tr("shown", "টি দেখানো হচ্ছে")} · ${branchText}`}
      tabs={<ModuleTabs value="list" />}
      actions={<>
        <ExportMenu onExport={doExport} />
        <Button icon="plus" disabled={!writable || limit.full} onClick={() => go("products/new")}>{tr("New product", "নতুন পণ্য")}</Button>
      </>}
    >
      {limit.max !== undefined && (
        <div className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center ${limit.full ? "border-red-200 bg-red-50" : "border-neutral-200 bg-white"}`}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <span className="font-semibold text-black">{tr("Products on your plan", "প্ল্যানে পণ্য")}</span>
              <span className="tabular-nums text-neutral-600">{num(limit.used)} / {num(limit.max)}</span>
            </div>
            <div className="mt-2"><Meter used={limit.used} max={limit.max} state={limit.full ? "full" : limit.used / limit.max >= 0.8 ? "warn" : "ok"} /></div>
            {limit.full && <p className="mt-2 text-[12.5px] font-medium text-red-700">{tr("You've reached your plan's product limit. Upgrade to add more, or archive products you no longer sell.", "প্ল্যানের পণ্যসীমা পূর্ণ। আরও যোগ করতে আপগ্রেড করুন বা পুরনো পণ্য আর্কাইভ করুন।")}</p>}
          </div>
          {limit.full && <Button icon="zap" onClick={() => go("billing")}>{tr("Upgrade plan", "প্ল্যান আপগ্রেড")}</Button>}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Name, SKU or barcode", "নাম, SKU বা বারকোড")} />
        <FilterSelect label={tr("Category", "ক্যাটাগরি")} value={cat} onChange={setCat} options={[{ value: "all", label: tr("All categories", "সব ক্যাটাগরি") }, ...db.categories.filter(c => !c.archivedAt).map(c => ({ value: c.id, label: bn ? c.nameBn : c.nameEn }))]} />
        {db.brands.length > 0 && <FilterSelect label={tr("Brand", "ব্র্যান্ড")} value={brand} onChange={setBrand} options={[{ value: "all", label: tr("All brands", "সব ব্র্যান্ড") }, ...db.brands.filter(b => !b.archivedAt).map(b => ({ value: b.id, label: b.name }))]} />}
        <FilterSelect label={tr("Stock", "স্টক")} value={stock} onChange={setStock} options={[{ value: "all", label: tr("Any stock", "সব স্টক") }, { value: "low", label: tr("Low stock", "কম স্টক") }, { value: "out", label: tr("Out of stock", "স্টক শেষ") }]} />
        <FilterSelect label={tr("Type", "ধরন")} value={kind} onChange={setKind} options={[{ value: "all", label: tr("All types", "সব ধরন") }, ...(Object.keys(KIND_LABEL) as Product["kind"][]).map(k => ({ value: k, label: tr(KIND_LABEL[k][0], KIND_LABEL[k][1]) }))]} />
        <button onClick={() => { setArchived(a => !a); setSel([]); }} aria-pressed={archived} className={`h-10 rounded-xl border px-3 text-[13px] font-medium ${archived ? "border-black bg-black text-white" : "border-neutral-200 bg-white text-black"}`}>{tr("Archived", "আর্কাইভ")}</button>
      </div>

      {sel.length > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-2xl bg-black px-4 py-2.5 text-white shadow-lg">
          <span className="text-[13px] font-semibold">{tr("{n} selected", "{n}টি নির্বাচিত", { n: num(sel.length) })}</span>
          <span className="flex-1" />
          {can("catalog.labels") && <Button size="sm" variant="brand" icon="barcode" onClick={addToLabels}>{tr("Print labels", "লেবেল প্রিন্ট")}</Button>}
          <button onClick={() => setSel([])} className="px-2 text-[12.5px] font-semibold text-neutral-300 hover:text-white">{tr("Clear", "মুছুন")}</button>
        </div>
      )}

      <DataView
        rows={rows}
        rowKey={p => p.id}
        onRowClick={p => go(`products/${p.id}`)}
        empty={<EmptyState icon="products" title={archived ? tr("No archived products", "আর্কাইভ করা পণ্য নেই") : tr("No products match", "কোনো পণ্য মেলেনি")} body={!archived && !db.products.length ? tr("Add your first product or import a list.", "প্রথম পণ্য যোগ করুন বা তালিকা ইমপোর্ট করুন।") : undefined} action={!archived && writable && !limit.full ? <Button icon="plus" onClick={() => go("products/new")}>{tr("New product", "নতুন পণ্য")}</Button> : undefined} />}
        columns={[
          { key: "sel", header: "", width: "40px", render: p => <input type="checkbox" aria-label={tr(`Select ${p.nameEn}`, `${p.nameBn || p.nameEn} বাছাই`)} checked={sel.includes(p.id)} onClick={e => e.stopPropagation()} onChange={() => toggle(p.id)} className="h-4 w-4 accent-black" /> },
          {
            key: "n", header: tr("Product", "পণ্য"), render: p => (
              <span className="flex min-w-0 items-center gap-3">
                <ProductThumb src={p.img} name={p.nameEn} size={40} className="rounded-xl" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-black">{productName(db, p, bn)}</span>
                  <span className="block truncate text-[12px] text-neutral-500">{p.sku}{p.kind !== "standard" ? ` · ${tr(KIND_LABEL[p.kind][0], KIND_LABEL[p.kind][1])}${p.kind === "variant_parent" ? ` (${num(kids(p))})` : ""}` : ""}{p.tracking === "serial" ? " · IMEI" : p.tracking === "batch" ? ` · ${tr("batch", "ব্যাচ")}` : ""}</span>
                </span>
              </span>
            ),
          },
          { key: "c", header: tr("Category", "ক্যাটাগরি"), hideMd: true, render: p => <span className="text-neutral-700">{catName(p.categoryId) || "—"}</span> },
          { key: "b", header: tr("Brand", "ব্র্যান্ড"), hideMd: true, render: p => <span className="text-neutral-700">{brandName(p.brandId) || "—"}</span> },
          { key: "p", header: tr("Price", "দাম"), align: "right", render: p => <span className="font-semibold tabular-nums">{money(p.price)}</span> },
          { key: "s", header: tr("Stock", "স্টক"), align: "right", render: stockCell },
          { key: "o", header: tr("Online", "অনলাইন"), hideMd: true, render: p => p.online.published ? <StatusBadge tone="brand">{tr("Live", "চালু")}</StatusBadge> : <StatusBadge>{tr("Hidden", "লুকানো")}</StatusBadge> },
        ]}
        renderCard={p => (
          <div className="flex items-center gap-3">
            <input type="checkbox" aria-label={tr(`Select ${p.nameEn}`, `${p.nameBn || p.nameEn} বাছাই`)} checked={sel.includes(p.id)} onClick={e => e.stopPropagation()} onChange={() => toggle(p.id)} className="h-4 w-4 shrink-0 accent-black" />
            <ProductThumb src={p.img} name={p.nameEn} size={48} className="rounded-xl" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold text-black">{productName(db, p, bn)}</div>
              <div className="truncate text-[12px] text-neutral-500">{p.sku}{p.kind === "variant_parent" ? ` · ${num(kids(p))} ${tr("variants", "ভ্যারিয়েন্ট")}` : ""}</div>
              <div className="mt-1 text-[12.5px]">{stockCell(p)}</div>
            </div>
            <div className="text-right"><div className="font-semibold">{money(p.price)}</div><Icon name="chevronRight" size={16} className="ml-auto mt-1 text-neutral-400" /></div>
          </div>
        )}
      />
    </Page>
  );
}
