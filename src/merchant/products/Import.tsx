// /products/import: CSV upload or paste → map columns → preview with per-row errors → create products.
import { useMemo, useRef, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { errorText, useShopRun } from "../../data/shop/actions";
import { saveProductTx, slugify, uid, type ProductInput } from "../../data/shop/core";
import { useShop } from "../../data/shop/store";
import type { ShopDb } from "../../data/shop/types";
import { downloadCsv } from "../../workspace/export";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { Card, Page, Textarea, branchLabel, useMerchantNav, useWritable } from "../kit";
import { parseCsv } from "./csv";
import { ModuleTabs, suggestSku, useProductLimit } from "./shared";

type FieldKey = "nameEn" | "nameBn" | "sku" | "barcode" | "category" | "brand" | "unit" | "price" | "cost" | "mrp" | "vat" | "reorder" | "qty";
const FIELDS: { key: FieldKey; en: string; bn: string; required?: boolean; match: string[] }[] = [
  { key: "nameEn", en: "Name", bn: "নাম", required: true, match: ["name", "name en", "product", "product name", "item", "nameen"] },
  { key: "nameBn", en: "Bangla name", bn: "বাংলা নাম", match: ["name bn", "bangla", "bangla name", "namebn", "নাম"] },
  { key: "sku", en: "SKU", bn: "SKU", match: ["sku", "code", "item code"] },
  { key: "barcode", en: "Barcode", bn: "বারকোড", match: ["barcode", "ean", "upc", "বারকোড"] },
  { key: "category", en: "Category", bn: "ক্যাটাগরি", match: ["category", "ক্যাটাগরি"] },
  { key: "brand", en: "Brand", bn: "ব্র্যান্ড", match: ["brand", "ব্র্যান্ড"] },
  { key: "unit", en: "Unit", bn: "একক", match: ["unit", "uom", "একক"] },
  { key: "price", en: "Selling price", bn: "বিক্রয়মূল্য", required: true, match: ["price", "selling price", "sale price", "mrp price", "দাম"] },
  { key: "cost", en: "Cost price", bn: "ক্রয়মূল্য", match: ["cost", "cost price", "purchase price", "buy price"] },
  { key: "mrp", en: "MRP", bn: "এমআরপি", match: ["mrp"] },
  { key: "vat", en: "VAT %", bn: "ভ্যাট %", match: ["vat", "vat %", "vat rate", "tax"] },
  { key: "reorder", en: "Reorder level", bn: "রি-অর্ডার লেভেল", match: ["reorder", "reorder level", "min stock"] },
  { key: "qty", en: "Opening stock", bn: "শুরুর স্টক", match: ["qty", "quantity", "stock", "opening", "opening stock", "on hand"] },
];
const TEMPLATE = [
  ["name", "name_bn", "sku", "barcode", "category", "brand", "unit", "price", "cost", "mrp", "vat", "reorder", "qty"],
  ["LED Bulb 12W", "এলইডি বাল্ব ১২ ওয়াট", "LED-12W", "8941100500123", "Lighting", "Walton", "pcs", "180", "135", "200", "0", "10", "50"],
  ["Ceiling Fan 56\"", "সিলিং ফ্যান ৫৬\"", "", "", "Fans", "Walton", "pcs", "4250", "3600", "", "0", "3", "6"],
];
const norm = (s: string) => s.toLowerCase().replace(/[_\-]+/g, " ").replace(/\s+/g, " ").trim();
const money = (s: string): number | null => {
  const t = toAsciiDigits(s).replace(/[৳,\s]|tk/gi, "");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

type Row = { line: number; input: ProductInput; qty: number; category?: string; brand?: string; errors: string[] };

function buildRows(db: ShopDb, data: string[][], map: Record<FieldKey, number>, tr: (en: string, bn: string, v?: Record<string, string | number>) => string): Row[] {
  const get = (r: string[], k: FieldKey) => (map[k] >= 0 ? (r[map[k]] ?? "").trim() : "");
  const unitBase = db.units.find(u => u.base) ?? db.units[0];
  const skus = new Map<string, number>();
  const codes = new Map<string, number>();
  const taken = new Set<string>();
  return data.map((r, i) => {
    const errors: string[] = [];
    const name = get(r, "nameEn");
    if (!name) errors.push(tr("Name is missing", "নাম নেই"));
    const price = money(get(r, "price"));
    if (price === null) errors.push(tr("Price is missing", "দাম নেই"));
    else if (Number.isNaN(price) || price < 0) errors.push(tr("Price \"{v}\" isn't a number", "দাম \"{v}\" সংখ্যা নয়", { v: get(r, "price") }));
    const cost = money(get(r, "cost"));
    if (cost !== null && (Number.isNaN(cost) || cost < 0)) errors.push(tr("Cost isn't a number", "ক্রয়মূল্য সংখ্যা নয়"));
    const mrp = money(get(r, "mrp"));
    const vat = money(get(r, "vat"));
    const reorder = money(get(r, "reorder"));
    const qty = money(get(r, "qty"));
    if (qty !== null && (Number.isNaN(qty) || qty < 0)) errors.push(tr("Stock isn't a number", "স্টক সংখ্যা নয়"));

    let sku = get(r, "sku").toUpperCase();
    if (!sku && name) {
      // suggest against the shop plus SKUs already used by earlier rows of this file
      const probe = { ...db, products: [...db.products, ...[...taken].map(s => ({ sku: s }) as never)] };
      sku = suggestSku(probe, name);
    }
    if (sku) {
      const k = sku.toLowerCase();
      if (skus.has(k)) errors.push(tr("SKU repeats row {n}", "SKU সারি {n}-এ আছে", { n: skus.get(k)! }));
      else if (db.products.some(p => !p.archivedAt && p.sku.toLowerCase() === k)) errors.push(tr("SKU {v} is already in your shop", "SKU {v} আগে থেকেই আছে", { v: sku }));
      skus.set(k, i + 2); taken.add(sku);
    }
    const barcode = toAsciiDigits(get(r, "barcode")).replace(/\s/g, "");
    if (barcode) {
      if (codes.has(barcode)) errors.push(tr("Barcode repeats row {n}", "বারকোড সারি {n}-এ আছে", { n: codes.get(barcode)! }));
      else if (db.products.some(p => !p.archivedAt && p.barcode === barcode)) errors.push(tr("Barcode {v} is already in your shop", "বারকোড {v} আগে থেকেই আছে", { v: barcode }));
      codes.set(barcode, i + 2);
    }
    const unitTxt = norm(get(r, "unit"));
    const unit = unitTxt ? db.units.find(u => norm(u.name) === unitTxt || norm(u.nameBn) === unitTxt) : unitBase;
    if (unitTxt && !unit) errors.push(tr("Unknown unit \"{v}\"", "অজানা একক \"{v}\"", { v: get(r, "unit") }));
    const vatRate = vat !== null && !Number.isNaN(vat) ? vat : db.settings.vat.status === "vat" ? db.settings.vat.defaultRate : 0;
    const input: ProductInput = {
      kind: "standard", nameEn: name, nameBn: get(r, "nameBn") || undefined, sku, barcode: barcode || undefined, categoryId: null, brandId: null,
      unitId: unit?.id ?? unitBase?.id ?? "", trackStock: true, tracking: "none", vatRate, sdRate: 0, priceIncludesVat: db.settings.vat.pricesIncludeVat,
      price: Math.round((price && !Number.isNaN(price) ? price : 0) * 100), cost: Math.round((cost && !Number.isNaN(cost) ? cost : 0) * 100),
      mrp: mrp && !Number.isNaN(mrp) ? Math.round(mrp * 100) : undefined, reorderLevel: reorder && !Number.isNaN(reorder) ? reorder : undefined,
      online: { published: false, slug: slugify(name) },
    };
    return { line: i + 2, input, qty: qty && !Number.isNaN(qty) ? qty : 0, category: get(r, "category") || undefined, brand: get(r, "brand") || undefined, errors };
  });
}

export default function ProductImport() {
  const { tr, bn, num, money: fmt } = useLocale();
  const { can } = useEntitlement();
  const { go, activeBranch } = useMerchantNav();
  const writable = useWritable();
  const toast = useToast();
  const run = useShopRun();
  const db = useShop(d => d);
  const limit = useProductLimit();
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [paste, setPaste] = useState("");
  const [fileName, setFileName] = useState("");
  const [data, setData] = useState<string[][]>([]);
  const [map, setMap] = useState<Record<FieldKey, number>>({} as Record<FieldKey, number>);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [busy, setBusy] = useState(false);

  const header = data[0] ?? [];
  const body = useMemo(() => data.slice(1), [data]);
  const rows = useMemo(() => (step === 3 ? buildRows(db, body, map, tr) : []), [step, db, body, map, tr]);
  const good = rows.filter(r => !r.errors.length);
  const bad = rows.length - good.length;
  const importable = limit.max === undefined ? good.length : Math.min(good.length, limit.left);
  const overLimit = good.length - importable;

  const load = (text: string, name = "") => {
    const parsed = parseCsv(text);
    if (parsed.length < 2) { toast(tr("The file needs a header row and at least one product", "ফাইলে হেডার ও অন্তত একটি পণ্য থাকতে হবে"), "error"); return; }
    if (parsed.length > 5001) { toast(tr("Import up to 5,000 rows at a time", "একবারে সর্বোচ্চ ৫,০০০ সারি"), "error"); return; }
    const hdr = parsed[0].map(norm);
    const auto = {} as Record<FieldKey, number>;
    FIELDS.forEach(f => { auto[f.key] = hdr.findIndex(h => f.match.includes(h)); });
    setData(parsed); setMap(auto); setFileName(name); setStep(2);
  };
  const onFile = (file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast(tr("File is larger than 5 MB", "ফাইল ৫ MB-এর বেশি"), "error"); return; }
    file.text().then(t => load(t, file.name));
  };

  const commit = () => {
    if (!writable || !importable) return;
    const take = good.slice(0, importable);
    setBusy(true);
    try {
      run((d0, ctx) => {
        let d = d0;
        const catId = (name?: string) => {
          if (!name) return null;
          const hit = d.categories.find(c => norm(c.nameEn) === norm(name) || norm(c.nameBn) === norm(name));
          if (hit) return hit.id;
          const c = { id: uid("cat"), nameEn: name, nameBn: name, parentId: null, icon: "tag", sort: (d.categories.length + 1) * 10 };
          d = { ...d, categories: [...d.categories, c] };
          return c.id;
        };
        const brandId = (name?: string) => {
          if (!name) return null;
          const hit = d.brands.find(b => norm(b.name) === norm(name));
          if (hit) return hit.id;
          const b = { id: uid("br"), name };
          d = { ...d, brands: [...d.brands, b] };
          return b.id;
        };
        for (const r of take) {
          const input = { ...r.input, categoryId: catId(r.category), brandId: brandId(r.brand) };
          d = saveProductTx(d, input, ctx, { maxProducts: limit.max, opening: r.qty > 0 ? [{ branchId: activeBranch.id, qty: r.qty }] : undefined }).db;
        }
        return d;
      });
      toast(tr("{n} products imported", "{n}টি পণ্য ইমপোর্ট হয়েছে", { n: num(take.length) }));
      go("products");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const steps = [tr("Upload", "আপলোড"), tr("Match columns", "কলাম মেলান"), tr("Check & import", "যাচাই ও ইমপোর্ট")];

  return (
    <Page title={tr("Import products", "পণ্য ইমপোর্ট")} subtitle={tr("Add many products at once from a spreadsheet (CSV).", "স্প্রেডশিট (CSV) থেকে একসাথে অনেক পণ্য যোগ করুন।")} tabs={<ModuleTabs value="import" />}
      actions={<Button variant="secondary" icon="arrowDown" onClick={() => downloadCsv("products-template.csv", TEMPLATE)}>{tr("Download template", "টেমপ্লেট ডাউনলোড")}</Button>}>
      {!can("catalog.bulk_import") ? <UpgradeCard feature="catalog.bulk_import" onUpgrade={() => go("subscription")} /> : (
        <>
          <ol className="flex flex-wrap gap-2">
            {steps.map((s, i) => (
              <li key={s} className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-[12.5px] font-semibold ${step === i + 1 ? "bg-black text-white" : step > i + 1 ? "bg-neutral-100 text-black" : "border border-neutral-200 text-neutral-500"}`}>
                <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${step === i + 1 ? "bg-brand text-black" : "bg-white text-black"}`}>{step > i + 1 ? <Icon name="check" size={12} /> : num(i + 1)}</span>{s}
              </li>
            ))}
          </ol>

          {step === 1 && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title={tr("Upload a CSV file", "CSV ফাইল আপলোড")}>
                <button type="button" onClick={() => fileRef.current?.click()}
                  onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-neutral-300 px-4 py-10 text-center hover:border-black">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-black text-brand"><Icon name="arrowUp" size={20} /></span>
                  <span className="text-[14px] font-semibold">{tr("Choose a file or drop it here", "ফাইল বেছে নিন বা এখানে ছাড়ুন")}</span>
                  <span className="text-[12.5px] text-neutral-500">{tr("CSV from Excel or Google Sheets, up to 5 MB", "Excel বা Google Sheets-এর CSV, সর্বোচ্চ ৫ MB")}</span>
                </button>
                <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={e => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
              </Card>
              <Card title={tr("Or paste rows", "অথবা সারি পেস্ট করুন")}>
                <div className="space-y-3">
                  <Textarea label={tr("First line is the header", "প্রথম লাইন হেডার")} rows={7} value={paste} onChange={setPaste} placeholder={"name,price,cost,qty\nLED Bulb 12W,180,135,50"} />
                  <div className="flex justify-end"><Button disabled={!paste.trim()} onClick={() => load(paste, tr("Pasted rows", "পেস্ট করা সারি"))}>{tr("Continue", "এগিয়ে যান")}</Button></div>
                </div>
              </Card>
            </div>
          )}

          {step === 2 && (
            <Card title={tr("Match your columns", "কলাম মেলান")} subtitle={`${fileName} · ${num(body.length)} ${tr("rows", "সারি")}`}>
              <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {FIELDS.map(f => (
                  <label key={f.key} className="flex min-w-0 items-center gap-3">
                    <span className="w-32 shrink-0 text-[13px] font-semibold">{tr(f.en, f.bn)}{f.required && <span className="text-red-600"> *</span>}</span>
                    <select aria-label={f.en} value={map[f.key] ?? -1} onChange={e => setMap(m => ({ ...m, [f.key]: Number(e.target.value) }))}
                      className={`h-10 min-w-0 flex-1 rounded-xl border bg-white px-2 text-[13px] ${f.required && (map[f.key] ?? -1) < 0 ? "border-red-300" : "border-neutral-200"}`}>
                      <option value={-1}>{tr("— skip —", "— বাদ —")}</option>
                      {header.map((h, i) => <option key={i} value={i}>{h || `${tr("Column", "কলাম")} ${i + 1}`}{body[0]?.[i] ? ` (${body[0][i].slice(0, 18)})` : ""}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <p className="mt-4 text-[12.5px] text-neutral-500">{tr("New categories and brands are created. Opening stock goes to {b}. Missing SKUs are generated.", "নতুন ক্যাটাগরি ও ব্র্যান্ড তৈরি হবে। শুরুর স্টক {b}-এ যাবে। SKU না থাকলে তৈরি হবে।", { b: branchLabel(activeBranch, bn) })}</p>
              <div className="mt-4 flex flex-wrap justify-between gap-2">
                <Button variant="ghost" onClick={() => setStep(1)}>{tr("Back", "পেছনে")}</Button>
                <Button disabled={(map.nameEn ?? -1) < 0 || (map.price ?? -1) < 0} onClick={() => setStep(3)}>{tr("Check rows", "সারি যাচাই")}</Button>
              </div>
            </Card>
          )}

          {step === 3 && (
            <>
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                {[[tr("Ready", "প্রস্তুত"), good.length, ""], [tr("With errors", "ত্রুটিসহ"), bad, bad ? "text-red-600" : ""], [tr("Will import", "ইমপোর্ট হবে"), importable, ""]].map(([l, v, c]) => (
                  <div key={l as string} className="rounded-2xl border border-neutral-200 bg-white p-3 sm:p-4">
                    <div className="text-[12px] text-neutral-500">{l}</div>
                    <div className={`text-[20px] font-bold tabular-nums sm:text-[24px] ${c}`}>{num(v as number)}</div>
                  </div>
                ))}
              </div>
              {overLimit > 0 && (
                <div className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center">
                  <p className="flex-1 text-[13px] font-medium text-red-800">{tr("Your plan allows {max} products and you have {used}. Only the first {n} rows will be imported; {skip} will be left out.", "আপনার প্ল্যানে {max}টি পণ্য, আছে {used}টি। প্রথম {n}টি সারি ইমপোর্ট হবে, {skip}টি বাদ যাবে।", { max: num(limit.max ?? 0), used: num(limit.used), n: num(importable), skip: num(overLimit) })}</p>
                  <Button icon="zap" onClick={() => go("subscription")}>{tr("Upgrade plan", "প্ল্যান আপগ্রেড")}</Button>
                </div>
              )}
              <Card title={tr("Preview", "প্রিভিউ")} pad={false}
                actions={bad > 0 ? <button onClick={() => setOnlyErrors(v => !v)} className="text-[12.5px] font-semibold text-black underline">{onlyErrors ? tr("Show all", "সব দেখুন") : tr("Show only errors", "শুধু ত্রুটি")}</button> : undefined}>
                <ul className="max-h-[56dvh] divide-y divide-neutral-100 overflow-y-auto">
                  {rows.filter(r => !onlyErrors || r.errors.length).slice(0, 500).map(r => (
                    <li key={r.line} className={`flex gap-3 px-4 py-2.5 text-[13px] ${r.errors.length ? "bg-red-50/60" : ""}`}>
                      <span className="w-10 shrink-0 pt-0.5 text-[11.5px] tabular-nums text-neutral-400">#{num(r.line)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{r.input.nameEn || <em className="text-neutral-400">{tr("(no name)", "(নাম নেই)")}</em>}</span>
                        <span className="block truncate text-[12px] text-neutral-500">{[r.input.sku, r.input.barcode, r.category, r.brand].filter(Boolean).join(" · ")}</span>
                        {r.errors.map(e => <span key={e} className="mt-0.5 block text-[12px] font-medium text-red-700">{e}</span>)}
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-semibold tabular-nums">{fmt(r.input.price)}</span>
                        {r.qty > 0 && <span className="block text-[12px] text-neutral-500">{num(r.qty)} {tr("in stock", "স্টকে")}</span>}
                      </span>
                      <span className="shrink-0 pt-0.5">{r.errors.length ? <StatusBadge tone="danger">{tr("Skip", "বাদ")}</StatusBadge> : <StatusBadge tone="brand">{tr("OK", "ঠিক")}</StatusBadge>}</span>
                    </li>
                  ))}
                  {rows.length > 500 && <li className="px-4 py-2.5 text-center text-[12px] text-neutral-500">{tr("Showing the first 500 rows", "প্রথম ৫০০ সারি দেখানো হচ্ছে")}</li>}
                </ul>
              </Card>
              <div className="flex flex-wrap justify-between gap-2">
                <Button variant="ghost" onClick={() => setStep(2)}>{tr("Back", "পেছনে")}</Button>
                <Button icon="check" loading={busy} disabled={!writable || !importable} onClick={commit}>{tr("Import {n} products", "{n}টি পণ্য ইমপোর্ট", { n: num(importable) })}</Button>
              </div>
            </>
          )}
        </>
      )}
    </Page>
  );
}
