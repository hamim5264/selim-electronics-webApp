// /products/labels: label queue, template and field choices, live preview and printing.
// /products/labels/grn/:id adds a goods-received note's lines to the queue first.
import { useEffect, useRef, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { useShopRun } from "../../data/shop/actions";
import { useShop } from "../../data/shop/store";
import type { Product } from "../../data/shop/types";
import { ProductThumb } from "../../ui/Avatar";
import Button from "../../ui/Button";
import { SegmentedControl } from "../../ui/Display";
import { Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, Page, ProductPicker, QtyInput, printNode, productName, useMerchantNav, useWritable } from "../kit";
import { code128Modules, code128Valid, ean13Complete, ean13Modules } from "./barcode";
import { packPrice } from "@devengine/core/packs";
import { packsOf } from "../pos/cartLines";
import { unitName } from "../kit";
import { ModuleTabs } from "./shared";

type QItem = { productId: string; qty: number; unitId?: string };
const qKey = (q: QItem) => `${q.productId}|${q.unitId ?? ""}`;

type TemplateId = "roll38" | "roll50" | "roll50x30" | "a4_65" | "a4_3x8" | "a4_4x10";
const TEMPLATES: Record<TemplateId, { en: string; bn: string; w: number; h: number; cols?: number; rows?: number; /** margins and gap of a ready-cut sheet */ pad?: string; gap?: string }> = {
  roll38: { en: "Roll 38 × 25 mm", bn: "রোল ৩৮ × ২৫ মিমি", w: 38, h: 25 },
  roll50: { en: "Roll 50 × 25 mm", bn: "রোল ৫০ × ২৫ মিমি", w: 50, h: 25 },
  roll50x30: { en: "Roll 50 × 30 mm", bn: "রোল ৫০ × ৩০ মিমি", w: 50, h: 30 },
  a4_65: { en: "A4 sheet, 5 × 13", bn: "A4 শিট, ৫ × ১৩", w: 38.1, h: 21.2, cols: 5, rows: 13, pad: "10.7mm 4.75mm", gap: "2.5mm" },
  a4_3x8: { en: "A4 sheet, 3 × 8", bn: "A4 শিট, ৩ × ৮", w: 70, h: 37.125, cols: 3, rows: 8 },
  a4_4x10: { en: "A4 sheet, 4 × 10", bn: "A4 শিট, ৪ × ১০", w: 52.5, h: 29.7, cols: 4, rows: 10 },
};
type Fields = { nameEn: boolean; nameBn: boolean; price: boolean; mrp: boolean; barcode: boolean; sku: boolean; shop: boolean };
type Symbology = "code128" | "ean13";
const MAX_LABELS = 2000;

/** Bars as an SVG that stretches to its box. Falls back to Code 128 when the code isn't a valid EAN-13. */
export function BarcodeSvg({ code, symbology, className = "" }: { code: string; symbology: Symbology; className?: string }) {
  const ean = symbology === "ean13" ? ean13Complete(code) : null;
  const modules = ean ? ean13Modules(ean) : code128Valid(code) ? code128Modules(code) : null;
  if (!modules) return null;
  const quiet = ean ? 9 : 10;
  const w = modules.length + quiet * 2;
  const bars: React.ReactNode[] = [];
  for (let i = 0; i < modules.length; ) {
    if (!modules[i]) { i++; continue; }
    let j = i;
    while (j < modules.length && modules[j]) j++;
    bars.push(<rect key={i} x={i + quiet} y={0} width={j - i} height={10} />);
    i = j;
  }
  return <svg viewBox={`0 0 ${w} 10`} preserveAspectRatio="none" className={className} aria-label={`Barcode ${ean ?? code}`} role="img" shapeRendering="crispEdges" fill="#000">{bars}</svg>;
}

function Label({ p, t, fields, symbology, shop, name, nameBn, money }: {
  p: Product; t: (typeof TEMPLATES)[TemplateId]; fields: Fields; symbology: Symbology; shop: string; name: string; nameBn: string; money: (n: number) => string;
}) {
  const k = Math.min(t.h / 25, t.w / 38); // font scale against the smallest label
  const code = p.barcode || p.sku;
  const shownCode = symbology === "ean13" && p.barcode ? ean13Complete(p.barcode) ?? code : code;
  return (
    <div style={{ width: `${t.w}mm`, height: `${t.h}mm`, padding: `${1.4 * k}mm ${1.8 * k}mm`, boxSizing: "border-box", overflow: "hidden", display: "flex", flexDirection: "column", fontFamily: "Geist, 'Noto Sans Bengali', system-ui, sans-serif", color: "#000", background: "#fff", lineHeight: 1.12 }}>
      {fields.shop && <div style={{ fontSize: `${5.2 * k}pt`, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{shop}</div>}
      {fields.nameEn && <div style={{ fontSize: `${6.6 * k}pt`, fontWeight: 700, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: fields.nameBn ? 1 : 2, WebkitBoxOrient: "vertical" }}>{name}</div>}
      {fields.nameBn && nameBn && <div style={{ fontSize: `${6.2 * k}pt`, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nameBn}</div>}
      {fields.barcode && code ? (
        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", justifyContent: "center", marginTop: `${0.6 * k}mm` }}>
          <BarcodeSvg code={code} symbology={symbology} className="block w-full" />
          <div style={{ fontSize: `${5 * k}pt`, textAlign: "center", letterSpacing: "0.08em", fontFamily: "ui-monospace, monospace" }}>{shownCode}</div>
        </div>
      ) : <div style={{ flex: 1 }} />}
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "1mm" }}>
        {fields.sku ? <span style={{ fontSize: `${5 * k}pt`, fontFamily: "ui-monospace, monospace", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.sku}</span> : <span />}
        <span style={{ display: "flex", alignItems: "baseline", gap: "1.2mm", whiteSpace: "nowrap" }}>
          {fields.mrp && p.mrp ? <span style={{ fontSize: `${5.2 * k}pt` }}>MRP {money(p.mrp)}</span> : null}
          {fields.price && <span style={{ fontSize: `${8.6 * k}pt`, fontWeight: 800 }}>{money(p.price)}</span>}
        </span>
      </div>
    </div>
  );
}

export default function Labels({ grnId }: { grnId?: string }) {
  const { tr, bn, money, num } = useLocale();
  const { can } = useEntitlement();
  const { go, activeBranch } = useMerchantNav();
  const writable = useWritable();
  const toast = useToast();
  const run = useShopRun();
  const db = useShop(d => d);
  const queue = db.labelQueue;
  const saved = db.settings.labels;
  const [tpl, setTpl] = useState<TemplateId>(() => ({ "38x25": "roll38", "50x25": "roll50", "50x30": "roll50x30", a4_65: "a4_65" } as const)[saved.size]);
  const [symbology, setSymbology] = useState<Symbology>(saved.barcode);
  const [fields, setFields] = useState<Fields>(() => ({ nameEn: saved.fields.name, nameBn: false, price: saved.fields.price, mrp: saved.fields.mrp, barcode: saved.fields.barcode, sku: saved.fields.sku, shop: saved.fields.shop }));
  const [picker, setPicker] = useState(false);
  const added = useRef<string | null>(null);

  // labels for a goods-received note: add its lines once, then show the plain labels page
  useEffect(() => {
    if (!grnId || added.current === grnId || !can("catalog.labels")) return;
    added.current = grnId;
    const grn = db.grns.find(g => g.id === grnId);
    if (!grn) { toast(tr("That delivery wasn't found", "চালানটি পাওয়া যায়নি"), "error"); go("products/labels"); return; }
    run(d => {
      const q = d.labelQueue.map(x => ({ ...x }));
      grn.lines.forEach(l => { const ex = q.find(x => x.productId === l.productId && !x.unitId); if (ex) ex.qty += Math.ceil(l.qty); else q.push({ productId: l.productId, qty: Math.ceil(l.qty) }); });
      return { ...d, labelQueue: q };
    });
    toast(tr("Labels added for {no}", "{no}-এর লেবেল যোগ হয়েছে", { no: grn.number }));
    go("products/labels");
  }, [grnId]); // eslint-disable-line react-hooks/exhaustive-deps

  const setQueue = (fn: (q: QItem[]) => QItem[]) => run(d => ({ ...d, labelQueue: fn(d.labelQueue.map(x => ({ ...x }))).filter(x => x.qty > 0) }));
  const add = (p: Product) => setQueue(q => { const ex = q.find(x => x.productId === p.id && !x.unitId); if (ex) ex.qty += 1; else q.push({ productId: p.id, qty: 1 }); return q; });

  /** The carton as a label shows it: its own barcode and price. The name says how many are in it (nameOf). */
  const labelOf = (p: Product, unitId?: string): Product & { pack?: string } => {
    const k = unitId ? packsOf(p).find(x => x.unitId === unitId && x.barcode) : undefined;
    return k ? { ...p, barcode: k.barcode, price: packPrice(k, { price: p.price, priceListId: null }).price, mrp: undefined, pack: `${unitName(db, k.unitId)} (${k.factor})` } : p;
  };
  const t = TEMPLATES[tpl];
  const items = queue.map(q => ({ q, p: db.products.find(p => p.id === q.productId) })).filter((x): x is { q: QItem; p: Product } => !!x.p).map(x => ({ ...x, p: labelOf(x.p, x.q.unitId) }));
  const total = items.reduce((s, x) => s + x.q.qty, 0);
  const sheetCount = t.cols ? Math.ceil(total / (t.cols * (t.rows ?? 1))) : 0;
  const nameOf = (p: Product & { pack?: string }) => `${productName(db, p, false)}${p.pack ? ` · ${p.pack}` : ""}`;
  const nameBnOf = (p: Product) => { const parent = p.parentId ? db.products.find(x => x.id === p.parentId) : undefined; const b = parent?.nameBn || p.nameBn; return b ? (p.attributes && parent ? `${b} · ${Object.values(p.attributes).join(" / ")}` : b) : ""; };
  const shop = bn ? db.settings.nameBn || db.settings.nameEn : db.settings.nameEn;
  const render = (p: Product, key: string | number) => <Label key={key} p={p} t={t} fields={fields} symbology={symbology} shop={shop} name={nameOf(p)} nameBn={nameBnOf(p)} money={n => money(n)} />;
  const sample = items[0]?.p;
  const previewScale = Math.min(2.2, 300 / (t.w * 3.7795));

  const print = () => {
    if (!total) return;
    if (total > MAX_LABELS) { toast(tr("Print up to {n} labels at a time", "একবারে সর্বোচ্চ {n}টি লেবেল", { n: num(MAX_LABELS) }), "error"); return; }
    const flat = items.flatMap(x => Array.from({ length: x.q.qty }, () => x.p));
    if (t.cols && t.rows) {
      const per = t.cols * t.rows;
      const pages = Array.from({ length: Math.ceil(flat.length / per) }, (_, i) => flat.slice(i * per, i * per + per));
      printNode(
        <>{pages.map((pg, i) => (
          <div key={i} style={{ width: "210mm", height: "297mm", display: "grid", gridTemplateColumns: `repeat(${t.cols}, ${t.w}mm)`, gridAutoRows: `${t.h}mm`, alignContent: "start", boxSizing: "border-box", padding: t.pad, columnGap: t.gap, pageBreakAfter: i < pages.length - 1 ? "always" : "auto", breakAfter: i < pages.length - 1 ? "page" : "auto", overflow: "hidden" }}>
            {pg.map((p, j) => render(p, j))}
          </div>
        ))}</>,
        "A4", "0",
      );
    } else {
      printNode(<>{flat.map((p, i) => <div key={i} style={{ pageBreakAfter: i < flat.length - 1 ? "always" : "auto", breakAfter: i < flat.length - 1 ? "page" : "auto" }}>{render(p, i)}</div>)}</>, `${t.w}mm ${t.h}mm`, "0", { label: { w: t.w, h: t.h } });
    }
  };

  if (!can("catalog.labels")) {
    return <Page title={tr("Barcode labels", "বারকোড লেবেল")} tabs={<ModuleTabs value="labels" />}><UpgradeCard feature="catalog.labels" onUpgrade={() => go("billing")} /></Page>;
  }

  const FIELD_LABELS: [keyof Fields, string][] = [
    ["shop", tr("Shop name", "দোকানের নাম")], ["nameEn", tr("Product name", "পণ্যের নাম")], ["nameBn", tr("Bangla name", "বাংলা নাম")],
    ["barcode", tr("Barcode", "বারকোড")], ["price", tr("Price", "দাম")], ["mrp", "MRP"], ["sku", "SKU"],
  ];

  return (
    <Page title={tr("Barcode labels", "বারকোড লেবেল")} subtitle={tr("{n} labels in the queue", "তালিকায় {n}টি লেবেল", { n: num(total) })} tabs={<ModuleTabs value="labels" />}
      actions={<>
        <Button variant="secondary" icon="plus" disabled={!writable} onClick={() => setPicker(true)}>{tr("Add product", "পণ্য যোগ")}</Button>
        <Button icon="printer" disabled={!total} onClick={print}>{tr("Print {n}", "{n}টি প্রিন্ট", { n: num(total) })}</Button>
      </>}>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card title={tr("Queue", "তালিকা")} pad={false} actions={items.length > 0 && writable ? <button onClick={() => setQueue(() => [])} className="text-[12.5px] font-semibold text-neutral-500 hover:text-red-600">{tr("Clear all", "সব মুছুন")}</button> : undefined}>
          {items.length === 0 ? (
            <div className="p-4"><EmptyState icon="barcode" title={tr("No labels queued", "কোনো লেবেল নেই")} body={tr("Add products here, pick them in the product list, or print labels straight from a goods receipt.", "এখানে পণ্য যোগ করুন, পণ্য তালিকা থেকে বাছুন, অথবা মাল গ্রহণ থেকে সরাসরি লেবেল প্রিন্ট করুন।")} action={writable ? <Button icon="plus" onClick={() => setPicker(true)}>{tr("Add product", "পণ্য যোগ")}</Button> : undefined} /></div>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {items.map(({ q, p }) => (
                <li key={qKey(q)} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <ProductThumb src={p.img} name={p.nameEn} size={40} className="rounded-xl" />
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block truncate text-[13.5px] font-semibold">{productName(db, p, bn)}</span>
                    <span className="block truncate text-[12px] text-neutral-500">{p.barcode || p.sku} · {money(p.price)}{!p.barcode ? ` · ${tr("no barcode, SKU used", "বারকোড নেই, SKU")}` : ""}</span>
                  </span>
                  {packsOf(p).length > 0 && (
                    <select aria-label={tr("Label for", "লেবেল")} value={q.unitId ?? ""} disabled={!writable} onChange={e => { const unitId = e.target.value || undefined; setQueue(qs => (qs.some(x => x.productId === q.productId && x.unitId === unitId) ? qs : qs.map(x => (qKey(x) === qKey(q) ? { ...x, unitId } : x)))); }} className="h-8 max-w-[150px] rounded-xl border border-neutral-200 bg-white px-2 text-[12.5px] font-semibold">
                      <option value="">{unitName(db, p.unitId, bn)}</option>
                      {packsOf(p).map(k => <option key={k.unitId} value={k.unitId} disabled={!k.barcode}>{unitName(db, k.unitId, bn)} ({k.factor}){k.barcode ? "" : ` · ${tr("no barcode", "বারকোড নেই")}`}</option>)}
                    </select>
                  )}
                  <QtyInput size="sm" min={0} max={999} value={q.qty} label={`Labels for ${p.nameEn}`} onChange={n => setQueue(qs => qs.map(x => (qKey(x) === qKey(q) ? { ...x, qty: n } : x)))} />
                  <button aria-label={tr("Remove", "সরান")} disabled={!writable} onClick={() => setQueue(qs => qs.filter(x => qKey(x) !== qKey(q)))} className="p-1 text-neutral-400 hover:text-red-600"><Icon name="trash" size={16} /></button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="min-w-0 space-y-4">
          <Card title={tr("Preview", "প্রিভিউ")}>
            <div className="flex min-h-[120px] items-center justify-center overflow-hidden rounded-xl bg-neutral-100 p-4">
              {sample ? (
                <div style={{ width: `${t.w * 3.7795 * previewScale}px`, height: `${t.h * 3.7795 * previewScale}px` }}>
                  <div className="origin-top-left shadow-md ring-1 ring-black/10" style={{ transform: `scale(${previewScale})`, width: `${t.w}mm` }}>{render(sample, "pv")}</div>
                </div>
              ) : <span className="text-[12.5px] text-neutral-500">{tr("Add a product to see the label", "লেবেল দেখতে পণ্য যোগ করুন")}</span>}
            </div>
            <p className="mt-2 text-center text-[12px] text-neutral-500">{bn ? t.bn : t.en}{sheetCount ? ` · ${num(sheetCount)} ${tr("sheets", "শিট")}` : ""}</p>
          </Card>
          <Card title={tr("Template", "টেমপ্লেট")}>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(TEMPLATES) as TemplateId[]).map(id => (
                  <button key={id} onClick={() => setTpl(id)} aria-pressed={tpl === id} className={`rounded-xl border px-3 py-2.5 text-left text-[12.5px] font-semibold ${tpl === id ? "border-black bg-black text-white" : "border-neutral-200 hover:border-black"}`}>
                    {bn ? TEMPLATES[id].bn : TEMPLATES[id].en}
                  </button>
                ))}
              </div>
              <div>
                <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Barcode type", "বারকোডের ধরন")}</span>
                <SegmentedControl size="sm" value={symbology} onChange={setSymbology} options={[{ value: "code128", label: "Code 128" }, { value: "ean13", label: "EAN-13" }]} />
                {symbology === "ean13" && <p className="mt-1.5 text-[12px] text-neutral-500">{tr("Products without a valid EAN-13 print as Code 128.", "সঠিক EAN-13 না থাকলে Code 128 প্রিন্ট হবে।")}</p>}
              </div>
              <div className="divide-y divide-neutral-100">
                {FIELD_LABELS.map(([k, l]) => <Toggle key={k} checked={fields[k]} onChange={v => setFields(f => ({ ...f, [k]: v }))} label={l} />)}
              </div>
            </div>
          </Card>
        </div>
      </div>
      <ProductPicker open={picker} onClose={() => setPicker(false)} onPick={add} branchId={activeBranch.id} title={tr("Add to labels", "লেবেলে যোগ")} filter={p => p.kind !== "service"} />
    </Page>
  );
}
