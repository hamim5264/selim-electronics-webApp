// Shared pieces for the phase-D money screens: names, payment methods, the amount field, the
// denomination counter, plan features for a sale and the public statement URL.
import { useEffect, useMemo, useRef, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { BASE_PATH } from "../../router/legacyRoute";
import type { SaleFeatures } from "../../data/shop/core";
import { DENOMINATIONS, denomTotal } from "../../data/shop/money";
import type { Loading } from "../../data/shop/useMoney";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { Denoms, PayMethod } from "../../data/shop/types";
import { cashierName } from "../sales/Receipt";
import Icon from "../../ui/Icon";
import { ErrorState, Skeleton } from "../../ui/States";

export const PAY_METHODS: { value: PayMethod; en: string; bn: string }[] = [
  { value: "cash", en: "Cash", bn: "নগদ" }, { value: "bkash", en: "bKash", bn: "বিকাশ" }, { value: "nagad", en: "Nagad", bn: "নগদ (মোবাইল)" },
  { value: "rocket", en: "Rocket", bn: "রকেট" }, { value: "bank", en: "Bank", bn: "ব্যাংক" }, { value: "card", en: "Card", bn: "কার্ড" }, { value: "cheque", en: "Cheque", bn: "চেক" },
];
export const methodLabel = (m: string | null | undefined, bn: boolean) => { const x = PAY_METHODS.find(p => p.value === m); return x ? (bn ? x.bn : x.en) : m ?? ""; };
/** methods that need a transaction id or reference */
export const NEEDS_REF: PayMethod[] = ["bkash", "nagad", "rocket", "bank", "card", "cheque"];

/** Names the shop db doesn't hold (tenant branches and registers, staff). */
export function useNames() {
  const t = useShopTenant();
  const { bn } = useLocale();
  const members = useShop(d => d.members);
  return useMemo(() => ({
    branch: (id: string) => { const b = [...t.branches, ...(t.closedBranches ?? [])].find(x => x.id === id); return b ? (bn ? b.nameBn : b.nameEn) : id; },
    register: (id: string) => t.registers.find(r => r.id === id)?.name ?? id,
    staff: (id: string) => cashierName(id, { members }),
  }), [t, bn, members]);
}

/** What the plan switches on for a POS sale (completeSaleTx re-checks the same flags). */
export function useSaleFeatures(): SaleFeatures {
  const { can } = useEntitlement();
  return {
    promotions: can("promo.discount_rules"), coupons: can("promo.coupons"), groups: can("customers.groups"), loyalty: can("promo.loyalty"),
    giftCards: can("promo.gift_cards"), creditLimits: can("khata.credit_limits"), requireSession: can("pos.register_sessions"),
  };
}
/** The plan's SMS parts per month (-1 = unlimited, as the ledger expects). */
export function useSmsLimit(): number {
  const { limit } = useEntitlement();
  const l = limit("limit.sms_month");
  return l.unlimited ? -1 : l.max;
}
export function statementUrl(slug: string, token: string) {
  return `${typeof window === "undefined" ? "" : window.location.origin}${BASE_PATH}/${slug}/s/${token}`;
}
export const waLink = (phone: string, text: string) => `https://wa.me/88${phone.replace(/\D/g, "").replace(/^88/, "")}?text=${encodeURIComponent(text)}`;

/** Waits for what a money screen reads from the server (the demo is ready at once), and says so when it didn't come. */
export function WhenLoaded({ of, children }: { of: Loading[]; children: React.ReactNode }) {
  const { tr } = useLocale();
  const failed = of.find(l => l.error && !l.loading);
  const retry = () => of.forEach(l => { if (l.error) l.reload(); });
  if (of.some(l => !l.ready)) {
    if (failed) return <ErrorState message={failed.error} onRetry={retry} />;
    return <div className="space-y-3" role="status" aria-label={tr("Loading", "লোড হচ্ছে")}><Skeleton className="h-24 w-full" /><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>;
  }
  return (
    <>
      {failed && <p role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-800">{tr("These figures may be old: {e}", "এই হিসাব পুরোনো হতে পারে: {e}", { e: failed.error })}<button onClick={retry} className="font-semibold underline">{tr("Try again", "আবার চেষ্টা")}</button></p>}
      {children}
    </>
  );
}

/** Big amount field for one-handed entry: autofocus, numeric keypad, quick amounts. */
export function AmountField({ paisa, onChange, label, quick = [], autoFocus, tone = "neutral" }: {
  paisa: number; onChange: (p: number) => void; label: string; quick?: number[]; autoFocus?: boolean; tone?: "got" | "gave" | "neutral";
}) {
  const { num, money } = useLocale();
  const [text, setText] = useState(paisa ? String(paisa / 100) : "");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (Math.round(Number(text || 0) * 100) !== paisa) setText(paisa ? String(paisa / 100) : ""); }, [paisa]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (autoFocus) setTimeout(() => ref.current?.focus(), 60); }, [autoFocus]);
  const color = tone === "got" ? "text-cyan-700" : tone === "gave" ? "text-red-600" : "text-black";
  return (
    <div>
      <label className="block">
        <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{label}</span>
        <span className="flex h-16 items-center rounded-2xl border border-neutral-200 bg-white px-4 focus-within:border-black focus-within:ring-4 focus-within:ring-black/5">
          <span className={`text-[26px] font-bold ${color}`}>৳</span>
          <input ref={ref} data-autofocus={autoFocus || undefined} inputMode="decimal" aria-label={label} value={text} placeholder="0"
            onChange={e => { const v = toAsciiDigits(e.target.value).replace(/[^0-9.]/g, ""); setText(v); const n = Number(v); onChange(v === "" || Number.isNaN(n) ? 0 : Math.round(n * 100)); }}
            className={`w-full min-w-0 bg-transparent pl-2 text-[30px] font-bold tabular-nums outline-none placeholder:text-neutral-300 ${color}`} />
        </span>
      </label>
      {quick.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {quick.map(q => (
            <button key={q} type="button" onClick={() => { onChange(q); setText(String(q / 100)); }} className="h-9 rounded-xl border border-neutral-200 px-3 text-[13px] font-semibold tabular-nums hover:border-black">
              {q % 100 === 0 ? `৳${num(q / 100)}` : money(q)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Payment-method chips. */
export function MethodChips({ value, onChange, options = PAY_METHODS.map(p => p.value) }: { value: PayMethod; onChange: (m: PayMethod) => void; options?: PayMethod[] }) {
  const { bn } = useLocale();
  return (
    <div role="radiogroup" className="flex flex-wrap gap-1.5">
      {options.map(m => (
        <button key={m} type="button" role="radio" aria-checked={value === m} onClick={() => onChange(m)}
          className={`h-10 rounded-xl border px-3.5 text-[13px] font-semibold ${value === m ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700 hover:border-black"}`}>
          {methodLabel(m, bn)}
        </button>
      ))}
    </div>
  );
}

/** Count notes and coins: ৳1000 … ৳1. */
export function DenominationCounter({ value, onChange }: { value: Denoms; onChange: (d: Denoms) => void }) {
  const { tr, money, num } = useLocale();
  const set = (v: number, n: number) => onChange({ ...value, [String(v)]: Math.max(0, Math.floor(n)) });
  return (
    <div className="rounded-2xl border border-neutral-200">
      <div className="grid grid-cols-1 divide-y divide-neutral-100 sm:grid-cols-2 sm:divide-y-0">
        {DENOMINATIONS.map(v => {
          const n = value[String(v)] ?? 0;
          return (
            <div key={v} className="flex items-center gap-2 px-3 py-2 sm:border-b sm:border-neutral-100">
              <span className={`w-16 shrink-0 rounded-lg px-2 py-1 text-center text-[13px] font-bold tabular-nums ${v >= 10 ? "bg-cyan-50 text-cyan-800" : "bg-neutral-100 text-neutral-700"}`}>৳{num(v)}</span>
              <span className="text-neutral-400">×</span>
              <button type="button" aria-label={tr("Less", "কম")} onClick={() => set(v, n - 1)} className="grid h-9 w-9 place-items-center rounded-lg border border-neutral-200 hover:border-black"><Icon name="minus" size={14} /></button>
              <input inputMode="numeric" aria-label={`৳${v}`} value={n || ""} placeholder="0"
                onChange={e => set(v, Number(toAsciiDigits(e.target.value).replace(/\D/g, "") || 0))}
                className="h-9 w-14 rounded-lg border border-neutral-200 text-center text-[14px] font-semibold tabular-nums outline-none focus:border-black" />
              <button type="button" aria-label={tr("More", "বেশি")} onClick={() => set(v, n + 1)} className="grid h-9 w-9 place-items-center rounded-lg border border-neutral-200 hover:border-black"><Icon name="plus" size={14} /></button>
              <span className="ml-auto text-right text-[13px] tabular-nums text-neutral-600">{money(v * 100 * n, { decimals: 0 })}</span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between rounded-b-2xl bg-neutral-50 px-4 py-3">
        <span className="text-[13px] font-semibold text-neutral-600">{tr("Total counted", "মোট গণনা")}</span>
        <span className="text-[20px] font-bold tabular-nums text-black">{money(denomTotal(value))}</span>
      </div>
    </div>
  );
}

/** Dhaka "today" as YYYY-MM-DD. */
export const dhakaToday = (now: Date) => new Date(now.getTime() + 6 * 3600000).toISOString().slice(0, 10);

/** A tone and label for a running balance: positive = they owe the shop. */
export function BalanceText({ paisa, className = "" }: { paisa: number; className?: string }) {
  const { money, tr } = useLocale();
  if (paisa === 0) return <span className={`text-neutral-500 ${className}`}>{tr("Settled", "পরিশোধিত")}</span>;
  return <span className={`font-semibold tabular-nums ${paisa > 0 ? "text-red-600" : "text-cyan-700"} ${className}`}>{money(Math.abs(paisa))}{paisa < 0 ? ` ${tr("advance", "অগ্রিম")}` : ""}</span>;
}
