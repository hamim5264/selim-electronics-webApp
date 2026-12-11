// /products/categories|brands|units|price-lists: the catalog's setup lists.
import { useMemo, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { errorText, useShopRun } from "../../data/shop/actions";
import { uid } from "../../data/shop/core";
import { useShop } from "../../data/shop/store";
import type { Brand, Category, PriceList, ShopDb, Unit } from "../../data/shop/types";
import Button from "../../ui/Button";
import DataView from "../../ui/DataView";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Page, SearchBox, productName, useMerchantNav, useWritable } from "../kit";
import { ModuleTabs } from "./shared";

export type SetupTab = "categories" | "brands" | "units" | "price-lists";

const CAT_ICONS = ["tag", "products", "package", "boxOpen", "zap", "layers", "grid", "star", "bag", "phone", "activity", "shield"];

/** Run a list update and toast any error. Returns true on success. */
function useSave() {
  const run = useShopRun();
  const toast = useToast();
  return (fn: (d: ShopDb) => ShopDb, ok: string) => {
    try { run(d => fn(d)); toast(ok); return true; } catch (e) { toast(errorText(e), "error"); return false; }
  };
}
const fail = (msg: string): never => { throw new Error(msg); };
const numIn = (s: string) => toAsciiDigits(s).replace(/[^0-9.]/g, "");

export default function Setup({ tab }: { tab: SetupTab }) {
  const { tr } = useLocale();
  const { go } = useMerchantNav();
  return (
    <Page title={tr("Catalog setup", "ক্যাটালগ সেটআপ")} subtitle={tr("Categories, brands, units and price lists used by your products.", "আপনার পণ্যে ব্যবহৃত ক্যাটাগরি, ব্র্যান্ড, একক ও মূল্য তালিকা।")} tabs={<ModuleTabs value="setup" />}>
      <div className="flex flex-wrap gap-2">
        {([["categories", tr("Categories", "ক্যাটাগরি")], ["brands", tr("Brands", "ব্র্যান্ড")], ["units", tr("Units", "একক")], ["price-lists", tr("Price lists", "মূল্য তালিকা")]] as [SetupTab, string][]).map(([v, l]) => (
          <button key={v} onClick={() => go(`products/${v}`)} aria-pressed={tab === v} className={`h-9 rounded-full px-4 text-[13px] font-semibold ${tab === v ? "bg-black text-white" : "border border-neutral-200 bg-white text-black hover:border-black"}`}>{l}</button>
        ))}
      </div>
      {tab === "categories" && <Categories />}
      {tab === "brands" && <Brands />}
      {tab === "units" && <Units />}
      {tab === "price-lists" && <PriceLists />}
    </Page>
  );
}

// ── categories ──────────────────────────────────────────────────────────────────
function Categories() {
  const { tr, bn, num } = useLocale();
  const writable = useWritable();
  const save = useSave();
  const cats = useShop(d => d.categories);
  const products = useShop(d => d.products);
  const [archived, setArchived] = useState(false);
  const [edit, setEdit] = useState<Category | null>(null);
  const count = (id: string) => products.filter(p => p.categoryId === id && !p.archivedAt && !p.parentId).length;
  // parents first, children right after their parent
  const rows = useMemo(() => {
    const vis = cats.filter(c => (archived ? !!c.archivedAt : !c.archivedAt));
    const top = vis.filter(c => !c.parentId || !vis.some(p => p.id === c.parentId)).sort((a, b) => a.sort - b.sort);
    return top.flatMap(c => [c, ...vis.filter(k => k.parentId === c.id).sort((a, b) => a.sort - b.sort)]);
  }, [cats, archived]);
  const nameOf = (c: Category) => (bn ? c.nameBn || c.nameEn : c.nameEn);

  const submit = (c: Category) => {
    const ok = save(d => {
      if (!c.nameEn.trim()) fail("Enter the category name");
      if (d.categories.some(x => x.id !== c.id && x.nameEn.trim().toLowerCase() === c.nameEn.trim().toLowerCase() && (x.parentId ?? null) === (c.parentId ?? null))) fail(`"${c.nameEn}" already exists`);
      if (c.parentId === c.id) fail("A category can't be its own parent");
      const clean = { ...c, nameEn: c.nameEn.trim(), nameBn: c.nameBn.trim() || c.nameEn.trim() };
      return { ...d, categories: d.categories.some(x => x.id === c.id) ? d.categories.map(x => (x.id === c.id ? clean : x)) : [...d.categories, clean] };
    }, tr("Category saved", "ক্যাটাগরি সংরক্ষিত"));
    if (ok) setEdit(null);
  };
  const archive = (c: Category) => {
    const on = !c.archivedAt;
    if (save(d => ({ ...d, categories: d.categories.map(x => (x.id === c.id ? { ...x, archivedAt: on ? new Date().toISOString() : null } : x)) }), on ? tr("Category archived", "ক্যাটাগরি আর্কাইভ") : tr("Category restored", "ক্যাটাগরি ফিরল"))) setEdit(null);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setArchived(a => !a)} aria-pressed={archived} className={`h-10 rounded-xl border px-3 text-[13px] font-medium ${archived ? "border-black bg-black text-white" : "border-neutral-200 bg-white"}`}>{tr("Archived", "আর্কাইভ")}</button>
        <span className="flex-1" />
        <Button icon="plus" disabled={!writable} onClick={() => setEdit({ id: uid("cat"), nameEn: "", nameBn: "", parentId: null, icon: "tag", sort: (cats.length + 1) * 10 })}>{tr("New category", "নতুন ক্যাটাগরি")}</Button>
      </div>
      <DataView rows={rows} rowKey={c => c.id} onRowClick={c => writable && setEdit(c)}
        empty={<EmptyState icon="tag" title={tr("No categories", "কোনো ক্যাটাগরি নেই")} />}
        columns={[
          { key: "n", header: tr("Category", "ক্যাটাগরি"), render: c => <span className={`flex items-center gap-2.5 font-semibold ${c.parentId ? "pl-6" : ""}`}><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-100"><Icon name={c.icon || "tag"} size={15} /></span>{nameOf(c)}</span> },
          { key: "o", header: tr("Other name", "অন্য নাম"), hideMd: true, render: c => <span className="text-neutral-600">{bn ? c.nameEn : c.nameBn}</span> },
          { key: "s", header: tr("Sort", "ক্রম"), align: "right", hideMd: true, render: c => <span className="tabular-nums text-neutral-600">{num(c.sort)}</span> },
          { key: "c", header: tr("Products", "পণ্য"), align: "right", render: c => <span className="font-semibold tabular-nums">{num(count(c.id))}</span> },
        ]}
        renderCard={c => (
          <div className={`flex items-center gap-3 ${c.parentId ? "pl-5" : ""}`}>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-neutral-100"><Icon name={c.icon || "tag"} size={16} /></span>
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{nameOf(c)}</span><span className="block text-[12px] text-neutral-500">{num(count(c.id))} {tr("products", "পণ্য")}</span></span>
            <Icon name="chevronRight" size={16} className="text-neutral-400" />
          </div>
        )} />
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit && cats.some(c => c.id === edit.id) ? tr("Edit category", "ক্যাটাগরি সম্পাদনা") : tr("New category", "নতুন ক্যাটাগরি")}
        footer={edit && <div className="flex flex-wrap justify-between gap-2">
          {cats.some(c => c.id === edit.id) ? <Button variant="secondary" onClick={() => archive(edit)}>{edit.archivedAt ? tr("Unarchive", "ফিরিয়ে আনুন") : tr("Archive", "আর্কাইভ")}</Button> : <span />}
          <Button onClick={() => submit(edit)}>{tr("Save", "সংরক্ষণ")}</Button>
        </div>}>
        {edit && (
          <div className="space-y-4">
            <TextInput label={tr("Name (English)", "নাম (ইংরেজি)")} value={edit.nameEn} onChange={e => setEdit({ ...edit, nameEn: e.target.value })} />
            <TextInput label={tr("Name (Bangla)", "নাম (বাংলা)")} value={edit.nameBn} onChange={e => setEdit({ ...edit, nameBn: e.target.value })} />
            <Select label={tr("Parent category", "মূল ক্যাটাগরি")} value={edit.parentId ?? ""} onChange={v => setEdit({ ...edit, parentId: v || null })}
              options={[{ value: "", label: tr("None (top level)", "নেই (শীর্ষ স্তর)") }, ...cats.filter(c => c.id !== edit.id && !c.parentId && !c.archivedAt).map(c => ({ value: c.id, label: nameOf(c) }))]} />
            <TextInput label={tr("Sort order", "ক্রম")} inputMode="numeric" value={String(edit.sort)} onChange={e => setEdit({ ...edit, sort: Number(numIn(e.target.value)) || 0 })} hint={tr("Lower numbers show first", "ছোট সংখ্যা আগে দেখাবে")} />
            <div>
              <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Icon", "আইকন")}</span>
              <div className="grid grid-cols-6 gap-2">
                {CAT_ICONS.map(i => (
                  <button key={i} type="button" aria-label={i} aria-pressed={edit.icon === i} onClick={() => setEdit({ ...edit, icon: i })} className={`flex aspect-square items-center justify-center rounded-xl border ${edit.icon === i ? "border-black bg-black text-brand" : "border-neutral-200 text-neutral-700 hover:border-black"}`}><Icon name={i} size={18} /></button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

// ── brands ──────────────────────────────────────────────────────────────────────
function Brands() {
  const { tr, num } = useLocale();
  const writable = useWritable();
  const save = useSave();
  const brands = useShop(d => d.brands);
  const products = useShop(d => d.products);
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [edit, setEdit] = useState<Brand | null>(null);
  const rows = brands.filter(b => (archived ? !!b.archivedAt : !b.archivedAt) && b.name.toLowerCase().includes(q.toLowerCase().trim())).sort((a, b) => a.name.localeCompare(b.name));
  const count = (id: string) => products.filter(p => p.brandId === id && !p.archivedAt && !p.parentId).length;
  const exists = edit ? brands.some(b => b.id === edit.id) : false;
  const submit = (b: Brand) => {
    if (save(d => {
      if (!b.name.trim()) fail("Enter the brand name");
      if (d.brands.some(x => x.id !== b.id && x.name.trim().toLowerCase() === b.name.trim().toLowerCase())) fail(`"${b.name}" already exists`);
      const clean = { ...b, name: b.name.trim() };
      return { ...d, brands: d.brands.some(x => x.id === b.id) ? d.brands.map(x => (x.id === b.id ? clean : x)) : [...d.brands, clean] };
    }, tr("Brand saved", "ব্র্যান্ড সংরক্ষিত"))) setEdit(null);
  };
  const archive = (b: Brand) => {
    const on = !b.archivedAt;
    if (save(d => ({ ...d, brands: d.brands.map(x => (x.id === b.id ? { ...x, archivedAt: on ? new Date().toISOString() : null } : x)) }), on ? tr("Brand archived", "ব্র্যান্ড আর্কাইভ") : tr("Brand restored", "ব্র্যান্ড ফিরল"))) setEdit(null);
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Search brands", "ব্র্যান্ড খুঁজুন")} />
        <button onClick={() => setArchived(a => !a)} aria-pressed={archived} className={`h-10 rounded-xl border px-3 text-[13px] font-medium ${archived ? "border-black bg-black text-white" : "border-neutral-200 bg-white"}`}>{tr("Archived", "আর্কাইভ")}</button>
        <span className="flex-1" />
        <Button icon="plus" disabled={!writable} onClick={() => setEdit({ id: uid("br"), name: "" })}>{tr("New brand", "নতুন ব্র্যান্ড")}</Button>
      </div>
      <DataView rows={rows} rowKey={b => b.id} onRowClick={b => writable && setEdit(b)}
        empty={<EmptyState icon="star" title={tr("No brands", "কোনো ব্র্যান্ড নেই")} />}
        columns={[
          { key: "n", header: tr("Brand", "ব্র্যান্ড"), render: b => <span className="font-semibold">{b.name}</span> },
          { key: "c", header: tr("Products", "পণ্য"), align: "right", render: b => <span className="font-semibold tabular-nums">{num(count(b.id))}</span> },
        ]}
        renderCard={b => <div className="flex items-center justify-between gap-3"><span className="truncate font-semibold">{b.name}</span><span className="text-[12.5px] text-neutral-500">{num(count(b.id))} {tr("products", "পণ্য")}</span></div>} />
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={exists ? tr("Edit brand", "ব্র্যান্ড সম্পাদনা") : tr("New brand", "নতুন ব্র্যান্ড")}
        footer={edit && <div className="flex flex-wrap justify-between gap-2">{exists ? <Button variant="secondary" onClick={() => archive(edit)}>{edit.archivedAt ? tr("Unarchive", "ফিরিয়ে আনুন") : tr("Archive", "আর্কাইভ")}</Button> : <span />}<Button onClick={() => submit(edit)}>{tr("Save", "সংরক্ষণ")}</Button></div>}>
        {edit && <TextInput label={tr("Brand name", "ব্র্যান্ডের নাম")} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="Walton" />}
      </Sheet>
    </>
  );
}

// ── units ───────────────────────────────────────────────────────────────────────
function Units() {
  const { tr, bn, num } = useLocale();
  const { can } = useEntitlement();
  const { go } = useMerchantNav();
  const writable = useWritable() && can("catalog.units");
  const save = useSave();
  const units = useShop(d => d.units);
  const products = useShop(d => d.products);
  const [edit, setEdit] = useState<Unit | null>(null);
  const exists = edit ? units.some(u => u.id === edit.id) : false;
  const label = (u?: Unit) => (u ? (bn ? u.nameBn : u.name) : "?");
  const submit = (u: Unit) => {
    if (save(d => {
      if (!u.name.trim()) fail("Enter the unit name");
      if (d.units.some(x => x.id !== u.id && x.name.trim().toLowerCase() === u.name.trim().toLowerCase())) fail(`"${u.name}" already exists`);
      if (u.conversions.some(c => !c.unitId || !(c.factor > 0))) fail("Each conversion needs a unit and a number above 0");
      const clean = { ...u, name: u.name.trim(), nameBn: u.nameBn.trim() || u.name.trim() };
      return { ...d, units: d.units.some(x => x.id === u.id) ? d.units.map(x => (x.id === u.id ? clean : x)) : [...d.units, clean] };
    }, tr("Unit saved", "একক সংরক্ষিত"))) setEdit(null);
  };
  const remove = (u: Unit) => {
    if (products.some(p => p.unitId === u.id)) return;
    if (save(d => ({ ...d, units: d.units.filter(x => x.id !== u.id).map(x => ({ ...x, conversions: x.conversions.filter(c => c.unitId !== u.id) })) }), tr("Unit removed", "একক মুছে ফেলা হলো"))) setEdit(null);
  };
  return (
    <>
      {!can("catalog.units") && <UpgradeCard feature="catalog.units" compact onUpgrade={() => go("billing")} />}
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[13px] text-neutral-500">{tr("Sell in pieces, boxes, kg or metres. Conversions let a box of 12 count as 12 pieces.", "পিস, বক্স, কেজি বা মিটারে বিক্রি করুন। রূপান্তরে ১ বক্স = ১২ পিস হিসাব হয়।")}</p>
        <Button icon="plus" disabled={!writable} onClick={() => setEdit({ id: uid("u"), name: "", nameBn: "", base: false, decimals: 0, conversions: [] })}>{tr("New unit", "নতুন একক")}</Button>
      </div>
      <DataView rows={units} rowKey={u => u.id} onRowClick={u => writable && setEdit(u)}
        columns={[
          { key: "n", header: tr("Unit", "একক"), render: u => <span className="font-semibold">{u.name} <span className="font-normal text-neutral-500">· {u.nameBn}</span>{u.base && <span className="ml-2"><StatusBadge tone="brand">{tr("Default", "ডিফল্ট")}</StatusBadge></span>}</span> },
          { key: "d", header: tr("Quantities", "পরিমাণ"), render: u => <span className="text-neutral-600">{u.decimals ? tr("Decimals (1.250)", "দশমিক (১.২৫০)") : tr("Whole numbers", "পূর্ণ সংখ্যা")}</span> },
          { key: "c", header: tr("Conversions", "রূপান্তর"), hideMd: true, render: u => <span className="text-neutral-600">{u.conversions.map(c => `1 ${u.name} = ${num(c.factor)} ${label(units.find(x => x.id === c.unitId))}`).join(", ") || "—"}</span> },
        ]}
        renderCard={u => <div><div className="font-semibold">{u.name} · {u.nameBn}</div><div className="text-[12px] text-neutral-500">{u.conversions.map(c => `1 = ${num(c.factor)} ${label(units.find(x => x.id === c.unitId))}`).join(", ") || (u.decimals ? tr("Decimals", "দশমিক") : tr("Whole numbers", "পূর্ণ সংখ্যা"))}</div></div>} />
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={exists ? tr("Edit unit", "একক সম্পাদনা") : tr("New unit", "নতুন একক")}
        footer={edit && <div className="flex flex-wrap justify-between gap-2">{exists && !products.some(p => p.unitId === edit.id) ? <Button variant="secondary" icon="trash" onClick={() => remove(edit)}>{tr("Remove", "মুছুন")}</Button> : <span />}<Button onClick={() => submit(edit)}>{tr("Save", "সংরক্ষণ")}</Button></div>}>
        {edit && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <TextInput label={tr("Name", "নাম")} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="box" />
              <TextInput label={tr("Name (Bangla)", "নাম (বাংলা)")} value={edit.nameBn} onChange={e => setEdit({ ...edit, nameBn: e.target.value })} placeholder="বক্স" />
            </div>
            <Toggle checked={edit.decimals === 3} onChange={v => setEdit({ ...edit, decimals: v ? 3 : 0 })} label={tr("Allow decimals", "দশমিক অনুমতি")} description={tr("For kg, litre and metre", "কেজি, লিটার, মিটারের জন্য")} />
            <Toggle checked={edit.base} onChange={v => setEdit({ ...edit, base: v })} label={tr("Default for new products", "নতুন পণ্যের ডিফল্ট")} />
            <div className="space-y-2">
              <span className="block text-[12.5px] font-semibold text-neutral-800">{tr("Conversions", "রূপান্তর")}</span>
              {edit.conversions.map((c, i) => (
                <div key={i} className="flex items-center gap-2 text-[13px]">
                  <span className="shrink-0">1 {edit.name || "…"} =</span>
                  <input aria-label={tr("Factor", "গুণক")} inputMode="decimal" value={c.factor || ""} onChange={e => setEdit({ ...edit, conversions: edit.conversions.map((x, j) => (j === i ? { ...x, factor: Number(numIn(e.target.value)) || 0 } : x)) })} className="h-10 w-20 rounded-xl border border-neutral-200 px-2 text-right tabular-nums" />
                  <select aria-label={tr("Unit", "একক")} value={c.unitId} onChange={e => setEdit({ ...edit, conversions: edit.conversions.map((x, j) => (j === i ? { ...x, unitId: e.target.value } : x)) })} className="h-10 min-w-0 flex-1 rounded-xl border border-neutral-200 bg-white px-2">
                    <option value="">—</option>
                    {units.filter(u => u.id !== edit.id).map(u => <option key={u.id} value={u.id}>{label(u)}</option>)}
                  </select>
                  <button aria-label={tr("Remove", "সরান")} onClick={() => setEdit({ ...edit, conversions: edit.conversions.filter((_, j) => j !== i) })} className="p-1 text-neutral-400 hover:text-red-600"><Icon name="trash" size={16} /></button>
                </div>
              ))}
              <Button size="sm" variant="secondary" icon="plus" onClick={() => setEdit({ ...edit, conversions: [...edit.conversions, { unitId: "", factor: 1 }] })}>{tr("Add conversion", "রূপান্তর যোগ")}</Button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

// ── price lists ─────────────────────────────────────────────────────────────────
type PlDraft = Omit<PriceList, "prices"> & { prices: Record<string, string> };
function PriceLists() {
  const { tr, bn, money, num } = useLocale();
  const { can } = useEntitlement();
  const { go } = useMerchantNav();
  const writable = useWritable() && can("catalog.price_lists");
  const save = useSave();
  const db = useShop(d => d);
  const [edit, setEdit] = useState<PlDraft | null>(null);
  const [q, setQ] = useState("");
  const exists = edit ? db.priceLists.some(p => p.id === edit.id) : false;
  const KIND: Record<PriceList["kind"], string> = { wholesale: tr("Wholesale", "পাইকারি"), dealer: tr("Dealer", "ডিলার"), custom: tr("Custom", "কাস্টম"), online: tr("Online store", "অনলাইন স্টোর") };
  const open = (pl?: PriceList) => { setQ(""); setEdit(pl ? { ...pl, prices: Object.fromEntries(Object.entries(pl.prices).map(([k, v]) => [k, String(v / 100)])) } : { id: uid("pl"), name: "", nameBn: "", kind: "wholesale", minQty: undefined, prices: {} }); };
  const submit = (p: PlDraft) => {
    if (save(d => {
      if (!p.name.trim()) fail("Enter the price list name");
      const prices: Record<string, number> = {};
      Object.entries(p.prices).forEach(([k, v]) => { if (v.trim() !== "" && !Number.isNaN(Number(v))) prices[k] = Math.round(Number(v) * 100); });
      const clean: PriceList = { ...p, name: p.name.trim(), nameBn: p.nameBn.trim() || p.name.trim(), minQty: p.minQty || undefined, prices };
      return { ...d, priceLists: d.priceLists.some(x => x.id === p.id) ? d.priceLists.map(x => (x.id === p.id ? clean : x)) : [...d.priceLists, clean] };
    }, tr("Price list saved", "মূল্য তালিকা সংরক্ষিত"))) setEdit(null);
  };
  const remove = (id: string) => { if (save(d => ({ ...d, priceLists: d.priceLists.filter(x => x.id !== id) }), tr("Price list removed", "মূল্য তালিকা মুছে ফেলা হলো"))) setEdit(null); };
  const items = db.products.filter(p => !p.archivedAt && p.kind !== "variant_parent" && `${productName(db, p)} ${p.sku}`.toLowerCase().includes(q.toLowerCase().trim())).slice(0, 80);

  return (
    <>
      {!can("catalog.price_lists") && <UpgradeCard feature="catalog.price_lists" compact onUpgrade={() => go("billing")} />}
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[13px] text-neutral-500">{tr("Different prices for wholesale buyers and dealers. Choose the list at the counter.", "পাইকারি ক্রেতা ও ডিলারের জন্য আলাদা দাম। কাউন্টারে তালিকা বেছে নিন।")}</p>
        <Button icon="plus" disabled={!writable} onClick={() => open()}>{tr("New price list", "নতুন মূল্য তালিকা")}</Button>
      </div>
      <DataView rows={db.priceLists} rowKey={p => p.id} onRowClick={p => writable && open(p)}
        empty={<EmptyState icon="tag" title={tr("No price lists yet", "এখনও কোনো মূল্য তালিকা নেই")} />}
        columns={[
          { key: "n", header: tr("Price list", "মূল্য তালিকা"), render: p => <span className="font-semibold">{bn ? p.nameBn : p.name}</span> },
          { key: "k", header: tr("Type", "ধরন"), render: p => <StatusBadge>{KIND[p.kind]}</StatusBadge> },
          { key: "m", header: tr("Min. qty", "ন্যূনতম"), align: "right", render: p => <span className="tabular-nums">{p.minQty ? num(p.minQty) : "—"}</span> },
          { key: "c", header: tr("Products priced", "দাম দেওয়া পণ্য"), align: "right", render: p => <span className="font-semibold tabular-nums">{num(Object.keys(p.prices).length)}</span> },
        ]}
        renderCard={p => <div className="flex items-center justify-between gap-3"><span className="min-w-0"><span className="block truncate font-semibold">{bn ? p.nameBn : p.name}</span><span className="block text-[12px] text-neutral-500">{KIND[p.kind]}{p.minQty ? ` · ${tr("min", "ন্যূনতম")} ${num(p.minQty)}` : ""}</span></span><span className="text-[12.5px] font-semibold">{num(Object.keys(p.prices).length)}</span></div>} />
      <Sheet open={!!edit} width={560} onClose={() => setEdit(null)} title={exists ? tr("Edit price list", "মূল্য তালিকা সম্পাদনা") : tr("New price list", "নতুন মূল্য তালিকা")}
        footer={edit && <div className="flex flex-wrap justify-between gap-2">{exists ? <Button variant="secondary" icon="trash" onClick={() => remove(edit.id)}>{tr("Remove", "মুছুন")}</Button> : <span />}<Button onClick={() => submit(edit)}>{tr("Save", "সংরক্ষণ")}</Button></div>}>
        {edit && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <TextInput label={tr("Name", "নাম")} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="Wholesale" />
              <TextInput label={tr("Name (Bangla)", "নাম (বাংলা)")} value={edit.nameBn} onChange={e => setEdit({ ...edit, nameBn: e.target.value })} placeholder="পাইকারি" />
              <Select label={tr("Type", "ধরন")} value={edit.kind} onChange={v => setEdit({ ...edit, kind: v as PriceList["kind"] })} options={(Object.keys(KIND) as PriceList["kind"][]).map(k => ({ value: k, label: KIND[k] }))} />
              <TextInput label={tr("Minimum quantity", "ন্যূনতম পরিমাণ")} inputMode="numeric" value={edit.minQty ? String(edit.minQty) : ""} onChange={e => setEdit({ ...edit, minQty: Number(numIn(e.target.value)) || undefined })} />
            </div>
            <div className="space-y-2">
              <span className="block text-[12.5px] font-semibold text-neutral-800">{tr("Prices", "দাম")} <span className="font-normal text-neutral-500">· {tr("blank uses the normal price", "ফাঁকা থাকলে সাধারণ দাম")}</span></span>
              <SearchBox value={q} onChange={setQ} placeholder={tr("Find a product", "পণ্য খুঁজুন")} />
              <ul className="max-h-[46dvh] divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
                {items.map(p => (
                  <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold">{productName(db, p, bn)}</span><span className="block text-[11.5px] text-neutral-500">{tr("Normal", "সাধারণ")} {money(p.price)}</span></span>
                    <span className="relative">
                      <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[12px] text-neutral-400">৳</span>
                      <input aria-label={`Price for ${p.nameEn}`} inputMode="decimal" value={edit.prices[p.id] ?? ""} onChange={e => setEdit({ ...edit, prices: { ...edit.prices, [p.id]: numIn(e.target.value) } })} className="h-9 w-24 rounded-lg border border-neutral-200 pl-5 pr-2 text-right text-[13px] tabular-nums" />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}
