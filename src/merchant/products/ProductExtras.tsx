// What a product can have besides its main details: other units (1 carton = 24 pcs), medicine details and a size chart.
import { useState } from "react";
import { packsProblem, type Pack } from "@devengine/core/packs";
import { roundHalfUp } from "@devengine/core/posMath";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import type { ProductInput } from "../../data/shop/core";
import { useShop } from "../../data/shop/store";
import Button from "../../ui/Button";
import { Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import ScanButton from "../devices/ScanButton";
import { Card, PlanNote, unitName, useMerchantNav } from "../kit";
import { generateEan13 } from "./barcode";

const MAX_PACKS = 10;
const PACK_BN: Record<string, string> = {
  "Use each unit once": "প্রতিটি একক একবারই দিন",
  "The product's own unit can't be another unit of itself": "পণ্যের নিজের একক আবার অন্য একক হতে পারে না",
  "Say how many are in one, such as 24": "একটিতে কতটি আছে লিখুন, যেমন ২৪",
  "This product is counted in whole numbers, so one unit must hold a whole number of them": "এই পণ্য পূর্ণ সংখ্যায় গোনা হয়, তাই একটিতে পূর্ণ সংখ্যা থাকতে হবে",
  "Only one unit can be used for buying by default": "কেনার জন্য শুধু একটি একক ডিফল্ট হতে পারে",
  "Each unit needs its own barcode": "প্রতিটি এককের আলাদা বারকোড লাগবে",
};
/** What is wrong with the other units, in both languages; null: nothing. */
export function packsWrong(packs: Pack[] | undefined, base: { unitId: string; decimals: number }, barcode?: string): [string, string] | null {
  if (!packs?.length) return null;
  if (packs.some(p => !p.unitId)) return ["Pick a unit for every row", "প্রতিটি সারিতে একক বেছে নিন"];
  if (barcode && packs.some(p => p.barcode === barcode)) return ["The other unit needs a barcode of its own", "অন্য এককের আলাদা বারকোড লাগবে"];
  const en = packsProblem(packs, base);
  return en ? [en, PACK_BN[en] ?? en] : null;
}

/** A number somebody is typing: it may be empty or half done. */
function NumBox({ label, value, onChange, placeholder, hint }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; placeholder?: string; hint?: string }) {
  const [text, setText] = useState(value === undefined || !value ? "" : String(value));
  return <TextInput label={label} hint={hint} inputMode="decimal" placeholder={placeholder} value={text} onChange={e => {
    const t = toAsciiDigits(e.target.value).replace(/[^0-9.]/g, "");
    setText(t);
    onChange(t === "" || Number.isNaN(Number(t)) ? undefined : Number(t));
  }} />;
}

export function PacksCard({ f, onChange, variant, disabled }: { f: ProductInput; onChange: (packs: Pack[]) => void; /** the main product of variants: its units reach every variant */ variant: boolean; disabled: boolean }) {
  const { tr, bn, money, num } = useLocale();
  const { can } = useEntitlement();
  const { go } = useMerchantNav();
  const units = useShop(d => d.units);
  const packs = f.packs ?? [];
  const locked = !can("catalog.units");
  const set = (i: number, patch: Partial<Pack>) => onChange(packs.map((p, j) => (j === i ? { ...p, ...patch } : patch.buyDefault ? { ...p, buyDefault: false } : p)));
  /** "1 carton = 24 pcs" saved in the list of units is the start. */
  const known = (unitId: string) => units.find(u => u.id === unitId)?.conversions.find(c => c.unitId === f.unitId)?.factor;
  const piece = unitName({ units }, f.unitId, bn);
  const free = units.filter(u => u.id !== f.unitId && !packs.some(p => p.unitId === u.id));
  const wrong = packsWrong(packs, { unitId: f.unitId, decimals: units.find(u => u.id === f.unitId)?.decimals ?? 0 }, f.barcode);
  return (
    <Card title={tr("Other units", "অন্য একক")} subtitle={tr("Buy or sell by the carton, box or dozen. Stock is always counted in {u}.", "কার্টন, বক্স বা ডজনে কিনুন বা বেচুন। স্টক সবসময় {u}-এ গোনা হয়।", { u: piece })}
      actions={!locked && !disabled && packs.length < MAX_PACKS ? <Button size="sm" variant="secondary" icon="plus" disabled={!free.length} onClick={() => onChange([...packs, { unitId: free[0].id, factor: known(free[0].id) ?? 0, buyDefault: false }])}>{tr("Add unit", "একক যোগ")}</Button> : undefined}>
      {locked && <div className="mb-3"><PlanNote>{tr("Selling by the carton comes with a higher plan", "কার্টনে বিক্রি উচ্চতর প্ল্যানে")}</PlanNote></div>}
      {f.tracking === "serial" && packs.length > 0 && <p className="mb-3 text-[12.5px] text-neutral-500">{tr("Products with serial numbers are sold one by one, so the till doesn't offer these units.", "সিরিয়ালসহ পণ্য একটি করে বিক্রি হয়, তাই কাউন্টারে এই এককগুলো দেখায় না।")}</p>}
      {packs.length === 0 ? (
        <p className="text-[13px] text-neutral-500">{free.length || packs.length ? tr("None. This product is bought and sold by the {u}.", "নেই। এই পণ্য {u} হিসেবে কেনাবেচা হয়।", { u: piece }) : <>{tr("First make the unit, such as carton.", "আগে এককটি তৈরি করুন, যেমন কার্টন।")} <button type="button" className="font-semibold text-black underline" onClick={() => go("products/units")}>{tr("Open units", "একক খুলুন")}</button></>}</p>
      ) : (
        <fieldset disabled={disabled} className="space-y-3">
          {packs.map((p, i) => {
            const name = unitName({ units }, p.unitId, bn);
            return (
              <div key={i} className="space-y-3 rounded-xl border border-neutral-200 p-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Select label={tr("Unit", "একক")} value={p.unitId} onChange={v => set(i, { unitId: v, factor: p.factor || known(v) || 0 })} options={units.filter(u => u.id === p.unitId || free.includes(u)).map(u => ({ value: u.id, label: bn ? u.nameBn : u.name }))} />
                  <NumBox key={`f${p.unitId}`} label={tr("{u} in one", "একটিতে কত {u}", { u: piece })} value={p.factor} placeholder="24" onChange={v => set(i, { factor: v ?? 0 })} />
                  <NumBox label={tr("Price of one (optional)", "একটির দাম (ঐচ্ছিক)")} value={p.price === undefined ? undefined : p.price / 100} placeholder={p.factor ? String(roundHalfUp(p.factor * f.price) / 100) : ""} onChange={v => set(i, { price: v === undefined ? undefined : Math.round(v * 100) })} />
                </div>
                {!variant && (
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1"><TextInput label={tr("Barcode on the {u}", "{u}-এর বারকোড", { u: name })} inputMode="numeric" value={p.barcode ?? ""} placeholder={tr("Scan or type", "স্ক্যান বা টাইপ করুন")} onChange={e => set(i, { barcode: toAsciiDigits(e.target.value).trim() || undefined })} /></div>
                    <ScanButton onCode={c => set(i, { barcode: c })} />
                    <Button variant="secondary" icon="barcode" className="mb-px h-11" aria-label={tr("Generate a barcode", "বারকোড তৈরি করুন")} onClick={() => set(i, { barcode: generateEan13() })} />
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-[13px] font-medium"><input type="checkbox" className="h-4 w-4 accent-black" checked={!!p.buyDefault} onChange={e => set(i, { buyDefault: e.target.checked })} />{tr("Buy in this unit", "এই এককে কিনি")}</label>
                  <span className="text-[12.5px] text-neutral-500">{p.factor > 0 && `1 ${name} = ${num(p.factor)} ${piece} · ${money(p.price ?? roundHalfUp(p.factor * f.price))}`}</span>
                  <button type="button" aria-label={tr("Remove", "সরান")} onClick={() => onChange(packs.filter((_, j) => j !== i))} className="p-1 text-neutral-400 hover:text-red-600"><Icon name="trash" size={16} /></button>
                </div>
              </div>
            );
          })}
          {wrong && <p role="alert" className="text-[12.5px] font-medium text-red-600">{tr(...wrong)}</p>}
          {variant && <p className="text-[12px] text-neutral-500">{tr("Every variant gets these units. Open a variant to give its carton a barcode.", "সব ভ্যারিয়েন্ট এই এককগুলো পায়। কার্টনের বারকোড দিতে ভ্যারিয়েন্টটি খুলুন।")}</p>}
        </fieldset>
      )}
    </Card>
  );
}

const FORMS = ["Tablet", "Capsule", "Syrup", "Suspension", "Injection", "Cream", "Ointment", "Drops", "Inhaler", "Saline"];
type Med = NonNullable<ProductInput["medicine"]>;
export function MedicineCard({ value, onChange, disabled }: { value: Med | undefined; onChange: (m: Med) => void; disabled: boolean }) {
  const { tr } = useLocale();
  const { can } = useEntitlement();
  const products = useShop(d => d.products);
  const m: Med = value ?? { prescription: false };
  if (!can("pack.pharmacy") && !value) return null;
  const set = (patch: Partial<Med>) => onChange({ ...m, ...patch });
  const known = (k: "generic" | "manufacturer") => [...new Set(products.map(p => p.medicine?.[k]).filter((x): x is string => !!x))].sort().slice(0, 300);
  const box = (k: "generic" | "strength" | "form" | "manufacturer", label: string, placeholder: string, list?: string[]) => (
    <div><TextInput label={label} value={m[k] ?? ""} placeholder={placeholder} list={list ? `med-${k}` : undefined} onChange={e => set({ [k]: e.target.value || undefined })} />{list && <datalist id={`med-${k}`}>{list.map(x => <option key={x} value={x} />)}</datalist>}</div>
  );
  return (
    <Card title={tr("Medicine details", "ওষুধের তথ্য")} subtitle={tr("Optional. Find it by generic name at the till, and offer the same generic when it runs out.", "ঐচ্ছিক। কাউন্টারে জেনেরিক নামে খুঁজুন, শেষ হলে একই জেনেরিকের অন্যটি দিন।")}>
      <fieldset disabled={disabled} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {box("generic", tr("Generic name", "জেনেরিক নাম"), "Paracetamol", known("generic"))}
          {box("strength", tr("Strength", "মাত্রা"), "500 mg")}
          {box("form", tr("Form", "ধরন"), "Tablet", FORMS)}
          {box("manufacturer", tr("Manufacturer", "প্রস্তুতকারক"), "", known("manufacturer"))}
        </div>
        <Toggle checked={m.prescription} onChange={v => set({ prescription: v })} disabled={disabled} label={tr("Needs a prescription", "প্রেসক্রিপশন লাগবে")} description={tr("The till and your website show a reminder", "কাউন্টার ও ওয়েবসাইটে মনে করিয়ে দেবে")} />
      </fieldset>
    </Card>
  );
}

export function SizeChartSelect({ value, onChange, inherit }: { value: string | null | undefined; onChange: (id: string | null) => void; /** what shows when nothing is picked */ inherit: string }) {
  const { tr, bn } = useLocale();
  const { can } = useEntitlement();
  const { go } = useMerchantNav();
  const charts = useShop(d => d.sizeCharts) ?? [];
  if (!can("pack.fashion") && !value) return null;
  if (!charts.length) return <p className="text-[12.5px] text-neutral-500">{tr("Size chart: none made yet.", "সাইজ চার্ট: এখনো তৈরি হয়নি।")} <button type="button" className="font-semibold text-black underline" onClick={() => go("products/size-charts")}>{tr("Make one", "তৈরি করুন")}</button></p>;
  return <Select label={tr("Size chart", "সাইজ চার্ট")} value={value ?? ""} onChange={v => onChange(v || null)} options={[{ value: "", label: inherit }, ...charts.map(c => ({ value: c.id, label: (bn && c.nameBn) || c.name }))]} />;
}
