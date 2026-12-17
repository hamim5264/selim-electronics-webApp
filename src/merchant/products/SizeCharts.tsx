// /products/size-charts: tables of measurements. Pick one on a product or a category; the till and the website show it.
import { useState } from "react";
import type { SizeChartInput } from "@devengine/contracts/catalogue";
import { SizeTable } from "@devengine/storefront-ui/sizeChart";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { useSaving, useShopActions } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import DataView from "../../ui/DataView";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Textarea, useMerchantNav, useWritable } from "../kit";

const MAX_COLS = 12, MAX_ROWS = 40;
type Chart = Omit<SizeChartInput, "note" | "noteBn"> & { note?: string; noteBn?: string };
type Draft = Chart & { id?: string };
const blank = (): Draft => ({ name: "", nameBn: "", unit: "inch", columns: ["Size", "Chest", "Length"], rows: ["S", "M", "L", "XL"].map(s => [s, "", ""]) });

/** Ready to save: rows nobody filled in are dropped. Null: something is missing. */
export function readyChart(d: Chart): SizeChartInput | null {
  const columns = d.columns.map(c => c.trim()), rows = d.rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
  if (!d.name.trim() || columns.some(c => !c) || columns.length < 2 || !rows.length || rows.some(r => !r[0])) return null;
  return { name: d.name.trim(), nameBn: d.nameBn.trim(), unit: d.unit, columns, rows, note: d.note?.trim() || undefined, noteBn: d.noteBn?.trim() || undefined };
}

export default function SizeCharts() {
  const { tr, bn, num } = useLocale();
  const { can } = useEntitlement();
  const { go } = useMerchantNav();
  const writable = useWritable() && can("pack.fashion");
  const act = useShopActions();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, saving] = useSaving();
  const charts = useShop(d => d.sizeCharts) ?? [];
  const products = useShop(d => d.products);
  const cats = useShop(d => d.categories);
  const [d, setD] = useState<Draft | null>(null);
  const used = (id: string) => products.filter(p => p.sizeChartId === id).length + cats.filter(c => c.sizeChartId === id).length;
  const usedText = (id: string) => (used(id) ? tr("{n} products and categories", "{n}টি পণ্য ও ক্যাটাগরি", { n: num(used(id)) }) : tr("Not used yet", "এখনো ব্যবহার হয়নি"));
  const ready = d ? readyChart(d) : null;
  const save = () => void saving(async () => { await act.saveSizeChart(ready!, d!.id); toast(tr("Size chart saved", "সাইজ চার্ট সংরক্ষিত")); setD(null); });
  const remove = async () => {
    if (!d?.id) return;
    if (!(await confirm({ title: tr("Remove this size chart?", "সাইজ চার্টটি মুছবেন?"), body: used(d.id) ? tr("{n} products and categories stop showing it.", "{n}টি পণ্য ও ক্যাটাগরিতে আর দেখাবে না।", { n: num(used(d.id)) }) : undefined, confirmLabel: tr("Remove", "মুছুন"), tone: "danger" }))) return;
    await saving(async () => { await act.removeSizeChart(d.id!); toast(tr("Size chart removed", "সাইজ চার্ট মুছে ফেলা হলো")); setD(null); });
  };
  const cell = (r: number, c: number, v: string) => setD(x => x && { ...x, rows: x.rows.map((row, i) => (i === r ? row.map((y, j) => (j === c ? v : y)) : row)) });
  const box = "h-10 w-full min-w-[84px] rounded-lg border border-neutral-200 bg-white px-2 text-[13px] focus:border-black focus:outline-none";

  return (
    <>
      {!can("pack.fashion") && <UpgradeCard feature="pack.fashion" compact onUpgrade={() => go("billing")} />}
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[13px] text-neutral-500">{tr("Measurements for each size. Pick a chart on a product or a category; the till and your website show a Size guide button.", "প্রতিটি সাইজের মাপ। পণ্য বা ক্যাটাগরিতে চার্ট বেছে নিন; কাউন্টার ও ওয়েবসাইটে সাইজ গাইড বোতাম দেখাবে।")}</p>
        <Button icon="plus" disabled={!writable} onClick={() => setD(blank())}>{tr("New size chart", "নতুন সাইজ চার্ট")}</Button>
      </div>
      <DataView rows={charts} rowKey={c => c.id} onRowClick={c => writable && setD({ ...c })}
        empty={<EmptyState icon="grid" title={tr("No size charts yet", "এখনো কোনো সাইজ চার্ট নেই")} />}
        columns={[
          { key: "n", header: tr("Size chart", "সাইজ চার্ট"), render: c => <span className="font-semibold">{(bn && c.nameBn) || c.name}</span> },
          { key: "s", header: tr("Sizes", "সাইজ"), render: c => <span className="text-neutral-600">{c.rows.map(r => r[0]).join(", ")}</span> },
          { key: "u", header: tr("Used by", "ব্যবহার"), align: "right", render: c => <span className="text-neutral-600">{usedText(c.id)}</span> },
        ]}
        renderCard={c => <div className="min-w-0"><div className="truncate font-semibold">{(bn && c.nameBn) || c.name}</div><div className="truncate text-[12px] text-neutral-500">{c.rows.map(r => r[0]).join(", ")} · {usedText(c.id)}</div></div>} />
      <Sheet open={!!d} width={720} onClose={() => setD(null)} title={d?.id ? tr("Edit size chart", "সাইজ চার্ট সম্পাদনা") : tr("New size chart", "নতুন সাইজ চার্ট")}
        footer={d && <div className="flex flex-wrap justify-between gap-2">{d.id ? <Button variant="secondary" icon="trash" disabled={busy} onClick={() => void remove()}>{tr("Remove", "মুছুন")}</Button> : <span />}<Button loading={busy} disabled={!ready} onClick={save}>{tr("Save", "সংরক্ষণ")}</Button></div>}>
        {d && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <TextInput label={tr("Name", "নাম")} value={d.name} placeholder="Panjabi" onChange={e => setD({ ...d, name: e.target.value })} />
              <TextInput label={tr("Name (Bangla)", "নাম (বাংলা)")} value={d.nameBn} placeholder="পাঞ্জাবি" onChange={e => setD({ ...d, nameBn: e.target.value })} />
              <Select label={tr("Measured in", "মাপের একক")} value={d.unit} onChange={v => setD({ ...d, unit: v as "cm" | "inch" })} options={[{ value: "inch", label: tr("Inches", "ইঞ্চি") }, { value: "cm", label: tr("Centimetres", "সেন্টিমিটার") }]} />
            </div>
            <div className="overflow-x-auto rounded-xl border border-neutral-200">
              <table className="w-full border-collapse">
                <thead className="bg-neutral-50"><tr>
                  {d.columns.map((h, c) => (
                    <th key={c} className="p-1.5 align-top">
                      <input aria-label={tr("Heading {n}", "শিরোনাম {n}", { n: num(c + 1) })} value={h} maxLength={40} onChange={e => setD({ ...d, columns: d.columns.map((x, i) => (i === c ? e.target.value : x)) })} className={`${box} font-semibold`} />
                      {c > 0 && d.columns.length > 2 && <button type="button" onClick={() => setD({ ...d, columns: d.columns.filter((_, i) => i !== c), rows: d.rows.map(r => r.filter((_, i) => i !== c)) })} className="mt-1 text-[11.5px] font-medium text-neutral-500 hover:text-red-600">{tr("Remove", "সরান")}</button>}
                    </th>
                  ))}
                  <th className="w-10" />
                </tr></thead>
                <tbody>{d.rows.map((r, i) => (
                  <tr key={i} className="border-t border-neutral-100">
                    {r.map((v, c) => <td key={c} className="p-1.5"><input aria-label={`${d.columns[c] || num(c + 1)}, ${r[0] || num(i + 1)}`} value={v} maxLength={40} onChange={e => cell(i, c, c ? toAsciiDigits(e.target.value) : e.target.value)} className={`${box} ${c ? "tabular-nums" : "font-semibold"}`} /></td>)}
                    <td className="p-1 text-center"><button type="button" aria-label={tr("Remove row", "সারি সরান")} disabled={d.rows.length < 2} onClick={() => setD({ ...d, rows: d.rows.filter((_, j) => j !== i) })} className="p-1.5 text-neutral-400 hover:text-red-600 disabled:opacity-40"><Icon name="trash" size={15} /></button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon="plus" disabled={d.rows.length >= MAX_ROWS} onClick={() => setD({ ...d, rows: [...d.rows, d.columns.map(() => "")] })}>{tr("Add size", "সাইজ যোগ")}</Button>
              <Button size="sm" variant="secondary" icon="plus" disabled={d.columns.length >= MAX_COLS} onClick={() => setD({ ...d, columns: [...d.columns, ""], rows: d.rows.map(r => [...r, ""]) })}>{tr("Add measurement", "মাপ যোগ")}</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Textarea label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} rows={2} value={d.note ?? ""} onChange={v => setD({ ...d, note: v })} placeholder={tr("Measure around the fullest part of the chest", "বুকের সবচেয়ে চওড়া অংশ মাপুন")} />
              <Textarea label={tr("Note in Bangla (optional)", "বাংলায় নোট (ঐচ্ছিক)")} rows={2} value={d.noteBn ?? ""} onChange={v => setD({ ...d, noteBn: v })} />
            </div>
            {ready ? <div><div className="mb-1.5 text-[12.5px] font-semibold text-neutral-800">{tr("Customers see", "গ্রাহক যা দেখবে")}</div><SizeTable chart={ready} bn={bn} /></div>
              : <p className="text-[12.5px] text-neutral-500">{tr("Fill in the name, every heading and the size in each row.", "নাম, সব শিরোনাম ও প্রতিটি সারির সাইজ লিখুন।")}</p>}
          </div>
        )}
      </Sheet>
    </>
  );
}
