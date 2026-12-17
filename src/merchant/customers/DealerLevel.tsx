// Dealer levels on a customer group (pack.wholesale): the least one order comes to, the least of each product and its
// step, and when to suggest the level. Nobody is moved by itself: the list only suggests.
import { useCallback, useEffect, useState } from "react";
import { nextAllowedQty } from "@devengine/core/dealers";
import type { LevelSuggestion } from "@devengine/contracts/customers";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { CustomerGroup } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import { MoneyInput, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { SearchBox, productName } from "../kit";

type Level = NonNullable<CustomerGroup["level"]>;
type Tr = (en: string, bn: string, v?: Record<string, string | number>) => string;
export type LevelDraft = { minOrder: number; rules: { productId: string; min: string; step: string }[]; suggest: boolean; months: string; spent: number };

export const draftOf = (l: Level): LevelDraft => ({
  minOrder: l.minOrder, rules: l.rules.map(r => ({ productId: r.productId, min: String(r.minQty), step: r.step ? String(r.step) : "" })),
  suggest: !!l.suggest, months: String(l.suggest?.months ?? 3), spent: l.suggest?.spent ?? 0,
});
export const levelOf = (d: LevelDraft): Level => ({
  minOrder: d.minOrder, rules: d.rules.map(r => ({ productId: r.productId, minQty: Number(r.min), step: Number(r.step) || undefined })),
  suggest: d.suggest ? { months: Number(d.months), spent: d.spent } : null,
});
/** What is still missing, in both languages; null: ready to save. */
export function levelWrong(d: LevelDraft): [string, string] | null {
  if (d.rules.some(r => !(Number(r.min) > 0))) return ["Give every product a minimum quantity", "প্রতিটি পণ্যের ন্যূনতম পরিমাণ দিন"];
  if (d.suggest && !(Number(d.months) >= 1 && Number(d.months) <= 24)) return ["Count 1 to 24 months", "১ থেকে ২৪ মাস দিন"];
  if (d.suggest && !(d.spent > 0)) return ["Say how much a customer has to buy", "কত টাকার কেনা হলে প্রস্তাব করবে লিখুন"];
  return null;
}
export const levelSummary = (l: Level, tr: Tr, num: (n: number) => string, money: (n: number) => string) =>
  [tr("Dealer level", "ডিলার লেভেল"), l.minOrder ? tr("min. order {a}", "ন্যূনতম অর্ডার {a}", { a: money(l.minOrder) }) : "", l.rules.length ? tr("{n} products with a minimum", "{n}টি পণ্যে ন্যূনতম", { n: num(l.rules.length) }) : ""].filter(Boolean).join(", ");

const digits = (s: string) => toAsciiDigits(s).replace(/[^0-9.]/g, "");
export function LevelFields({ value: d, onChange }: { value: LevelDraft | null; onChange: (d: LevelDraft | null) => void }) {
  const { tr, bn, num } = useLocale();
  const products = useShop(x => x.products);
  const [q, setQ] = useState("");
  const name = (id: string) => productName({ products }, products.find(p => p.id === id), bn);
  const s = toAsciiDigits(q).toLowerCase().trim();
  // a main product counts all its variants together, so it can have a rule as well
  const found = d && s ? products.filter(p => !p.archivedAt && !d.rules.some(r => r.productId === p.id) && `${productName({ products }, p)} ${p.nameBn ?? ""} ${p.sku} ${p.barcode ?? ""}`.toLowerCase().includes(s)).slice(0, 8) : [];
  const wrong = d && levelWrong(d);
  const rule = (i: number, patch: Partial<LevelDraft["rules"][number]>) => d && onChange({ ...d, rules: d.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <div className="mt-3 space-y-3 rounded-xl border border-neutral-200 bg-white p-3">
      <Toggle checked={!!d} onChange={on => onChange(on ? { minOrder: 0, rules: [], suggest: false, months: "3", spent: 0 } : null)} label={tr("This group is a dealer level", "এই গ্রুপ একটি ডিলার লেভেল")}
        description={tr("The till keeps to the minimums below. A manager can allow an exception.", "কাউন্টার নিচের ন্যূনতম মেনে চলে। ম্যানেজার ব্যতিক্রম অনুমতি দিতে পারেন।")} />
      {d && (
        <>
          <MoneyInput label={tr("Least a sale must come to", "এক বিক্রির ন্যূনতম মোট")} paisa={d.minOrder} onChange={minOrder => onChange({ ...d, minOrder })} hint={tr("0: no minimum", "০: ন্যূনতম নেই")} />
          <div className="space-y-2">
            <span className="block text-[12.5px] font-semibold text-neutral-800">{tr("Least of a product", "পণ্যের ন্যূনতম পরিমাণ")}</span>
            {d.rules.length > 0 && (
              <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
                {d.rules.map((r, i) => {
                  const min = Number(r.min), step = Number(r.step) || undefined;
                  const after = step && min > 0 ? nextAllowedQty({ minQty: min, step }, min + step / 2) : 0;
                  return (
                    <li key={r.productId} className="space-y-2 p-3">
                      <div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{name(r.productId)}</span>
                        <button type="button" aria-label={tr("Remove {p}", "{p} সরান", { p: name(r.productId) })} onClick={() => onChange({ ...d, rules: d.rules.filter((_, j) => j !== i) })} className="p-1 text-neutral-400 hover:text-red-600"><Icon name="trash" size={15} /></button></div>
                      <div className="grid grid-cols-2 gap-2">
                        <TextInput label={tr("At least", "কমপক্ষে")} inputMode="decimal" value={r.min} placeholder="12" onChange={e => rule(i, { min: digits(e.target.value) })} />
                        <TextInput label={tr("Then in steps of", "তারপর ধাপ")} inputMode="decimal" value={r.step} placeholder={tr("any", "যেকোনো")} onChange={e => rule(i, { step: digits(e.target.value) })} />
                      </div>
                      {after > 0 && <p className="text-[12px] text-neutral-500">{num(min)}, {num(after)}, {num(after + step!)}…</p>}
                    </li>
                  );
                })}
              </ul>
            )}
            <SearchBox value={q} onChange={setQ} placeholder={tr("Add a product: name, SKU or barcode", "পণ্য যোগ: নাম, SKU বা বারকোড")} />
            {s && (found.length ? (
              <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
                {found.map(p => <li key={p.id}><button type="button" onClick={() => { onChange({ ...d, rules: [...d.rules, { productId: p.id, min: "", step: "" }] }); setQ(""); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] hover:bg-neutral-50"><Icon name="plus" size={14} /><span className="min-w-0 flex-1 truncate">{name(p.id)}</span>{p.kind === "variant_parent" && <span className="text-[12px] text-neutral-500">{tr("all variants together", "সব ভ্যারিয়েন্ট একসাথে")}</span>}</button></li>)}
              </ul>
            ) : <p className="text-[12.5px] text-neutral-500">{tr("No product matches", "কোনো পণ্য মেলেনি")}</p>)}
          </div>
          <Toggle checked={d.suggest} onChange={suggest => onChange({ ...d, suggest })} label={tr("Suggest this level to me", "এই লেভেল আমাকে প্রস্তাব করুন")} description={tr("When a customer has bought enough. You decide; nobody is moved by itself.", "গ্রাহক যথেষ্ট কিনলে। সিদ্ধান্ত আপনার; কেউ নিজে থেকে বদলায় না।")} />
          {d.suggest && (
            <div className="grid gap-2 sm:grid-cols-2">
              <TextInput label={tr("Months to look back", "কত মাসের কেনা")} inputMode="numeric" value={d.months} onChange={e => onChange({ ...d, months: toAsciiDigits(e.target.value).replace(/\D/g, "") })} />
              <MoneyInput label={tr("Bought at least", "কমপক্ষে কেনা")} paisa={d.spent} onChange={spent => onChange({ ...d, spent })} />
            </div>
          )}
          {wrong && <p className="text-[12.5px] text-neutral-500">{tr(...wrong)}</p>}
        </>
      )}
    </div>
  );
}

/** Customers whose purchases reached a higher level. */
export function LevelSuggestions() {
  const { tr, bn, num, money } = useLocale();
  const t = useShopTenant();
  const groups = useShop(d => d.customerGroups);
  const act = useMoneyActions();
  const toast = useToast();
  const [busy, saving] = useSaving();
  const [rows, setRows] = useState<LevelSuggestion[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setRows(await shopApi<LevelSuggestion[]>(t, "GET", "/customer-groups/suggestions")); } catch (e) { setError(errorText(e)); }
  }, [t]);
  // a level somebody just changed suggests other people
  const key = JSON.stringify(groups.map(g => [g.id, g.level?.suggest]));
  useEffect(() => { void load(); }, [load, key]);
  const name = (id: string | null) => { const g = groups.find(x => x.id === id); return g ? (bn && g.nameBn) || g.name : tr("no group", "গ্রুপ নেই"); };
  const move = (r: LevelSuggestion) => void saving(async () => {
    await act.moveToGroup(r.customerId, r.toGroupId);
    setRows(x => x?.filter(y => y.customerId !== r.customerId) ?? null);
    toast(tr("{c} is now in {g}", "{c} এখন {g}-এ", { c: r.name, g: name(r.toGroupId) }));
  });
  if (error) return <p role="alert" className="flex flex-wrap items-center gap-2 text-[12.5px] text-red-600">{error} <button type="button" className="font-semibold underline" onClick={() => void load()}>{tr("Try again", "আবার চেষ্টা")}</button></p>;
  if (!rows) return <p className="text-[12.5px] text-neutral-500">{tr("Checking who earned a higher level…", "কারা উপরের লেভেল পেতে পারে দেখা হচ্ছে…")}</p>;
  if (!rows.length) return null;
  return (
    <div className="rounded-2xl border border-neutral-200">
      <div className="px-3 pt-3 text-[13px] font-bold">{tr("{n} customers bought enough for a higher level", "{n} জন গ্রাহক উপরের লেভেলের মতো কিনেছেন", { n: num(rows.length) })}</div>
      <ul className="max-h-64 divide-y divide-neutral-100 overflow-y-auto">
        {rows.map(r => (
          <li key={r.customerId} className="flex items-center gap-3 px-3 py-2.5">
            <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold">{r.name}</span>
              <span className="block text-[12px] text-neutral-500">{tr("{a} in {n} months", "{n} মাসে {a}", { a: money(r.spent), n: num(r.months) })} · {name(r.groupId)} → {name(r.toGroupId)}</span></span>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => move(r)}>{tr("Move", "সরান")}</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
