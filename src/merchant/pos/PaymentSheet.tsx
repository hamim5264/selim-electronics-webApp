// Payment sheet (docs/phase-C §3.2): tenders, quick cash, TrxID, split tender, large change display.
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { mockNow } from "../../data/mock/store";
import { trxSeen } from "../../data/shop/core";
import { quickCash, settle } from "../../data/shop/posMath";
import { useShop } from "../../data/shop/store";
import type { SalePayment, Tender } from "../../data/shop/types";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { tenderLabel } from "../sales/Receipt";

type Row = { method: Tender; amount: string; trxId: string };
const ORDER: Tender[] = ["cash", "bkash", "nagad", "rocket", "upay", "card", "bangla_qr", "khata"];
const ICON: Record<string, string> = { cash: "banknote", bkash: "phone", nagad: "phone", rocket: "phone", upay: "phone", card: "card", bangla_qr: "grid", khata: "book" };
const NEEDS_TRX: Tender[] = ["bkash", "nagad", "rocket", "upay", "card", "bangla_qr"];
const toPaisa = (s: string) => Math.round((Number(toAsciiDigits(s).replace(/[^0-9.]/g, "")) || 0) * 100);
const toTaka = (p: number) => (p / 100).toFixed(p % 100 ? 2 : 0);

export default function PaymentSheet({ open, onClose, total, hasCustomer, canSplit, splitNote, busy, onComplete }: {
  open: boolean; onClose: () => void; total: number; hasCustomer: boolean; canSplit: boolean; splitNote: string; busy: boolean;
  onComplete: (payments: SalePayment[]) => void;
}) {
  const { tr, bn, money, num } = useLocale();
  const settings = useShop(d => d.settings.payments);
  const db = useShop(d => d);
  const [rows, setRows] = useState<Row[]>([]);
  const [active, setActive] = useState(0);
  const amountRef = useRef<HTMLInputElement>(null);
  const tenders = ORDER.filter(m => m === "khata" || (settings as unknown as Record<string, boolean>)[m]);

  useEffect(() => {
    if (open) { setRows([{ method: "cash", amount: toTaka(total), trxId: "" }]); setActive(0); }
  }, [open, total]);

  const payments = useMemo(() => rows.map(r => ({ method: r.method, amount: toPaisa(r.amount), trxId: r.trxId.trim() || undefined })), [rows]);
  const s = settle(total, payments);
  const row = rows[active];
  const missingTrx = payments.some(p => NEEDS_TRX.includes(p.method) && !p.trxId);
  const khataNoCustomer = payments.some(p => p.method === "khata" && p.amount > 0) && !hasCustomer;
  const zero = payments.some(p => p.amount <= 0);
  const ready = s.valid && !missingTrx && !khataNoCustomer && !zero && !busy;
  const now = mockNow();

  const patch = (i: number, p: Partial<Row>) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const remainingExcept = (i: number) => Math.max(0, total - payments.reduce((sum, p, j) => (j === i ? sum : sum + p.amount), 0));
  const pickTender = (m: Tender) => {
    // one tender: switch it; split: change the active row
    patch(active, { method: m, trxId: "", amount: toTaka(remainingExcept(active)) });
    setTimeout(() => amountRef.current?.focus(), 0);
  };
  const addRow = () => {
    const rem = s.remaining;
    const used = new Set(rows.map(r => r.method));
    const next = tenders.find(m => !used.has(m) && m !== "khata") ?? "cash";
    setRows(rs => [...rs, { method: next, amount: toTaka(rem), trxId: "" }]);
    setActive(rows.length);
  };
  const complete = () => { if (ready) onComplete(payments.filter(p => p.amount > 0)); };

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); complete(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  if (!open || !row) return null;
  const dup = rows.map(r => (r.trxId.trim().length >= 4 ? trxSeen(db, r.trxId, now) : undefined));

  return (
    <Dialog open={open} onClose={onClose} title={tr("Payment", "পেমেন্ট")} size="lg"
      footer={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 text-[12.5px] text-neutral-500">{khataNoCustomer ? <span className="font-medium text-amber-700">{tr("Credit (khata) needs a customer. Choose one first (F2).", "বাকির জন্য গ্রাহক লাগবে (F2)।")}</span> : missingTrx ? <span className="font-medium text-amber-700">{tr("Enter the TrxID or last 4 digits", "TrxID বা শেষ ৪ সংখ্যা দিন")}</span> : tr("Press Enter to complete", "সম্পন্ন করতে Enter চাপুন")}</div>
          <Button size="lg" icon="check" disabled={!ready} loading={busy} onClick={complete}>{tr("Complete sale", "বিক্রি সম্পন্ন")}</Button>
        </div>
      }>
      <div className="space-y-4">
        {/* due + change */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-neutral-100 px-4 py-3">
            <div className="text-[12px] font-medium uppercase tracking-[0.08em] text-neutral-500">{tr("Amount due", "পরিশোধযোগ্য")}</div>
            <div className="mt-0.5 text-[26px] font-bold tabular-nums">{money(total)}</div>
          </div>
          <div className={`rounded-2xl px-4 py-3 ${s.change > 0 ? "bg-black text-white" : s.remaining > 0 ? "bg-amber-50" : "bg-neutral-100"}`}>
            <div className={`text-[12px] font-medium uppercase tracking-[0.08em] ${s.change > 0 ? "text-brand" : s.remaining > 0 ? "text-amber-700" : "text-neutral-500"}`}>{s.change > 0 ? tr("Change due", "ফেরত দিন") : s.remaining > 0 ? tr("Remaining", "বাকি আছে") : tr("Paid in full", "সম্পূর্ণ পরিশোধ")}</div>
            <div data-testid="change" className={`mt-0.5 text-[30px] font-bold leading-tight tabular-nums ${s.remaining > 0 ? "text-amber-800" : ""}`}>{money(s.change > 0 ? s.change : s.remaining)}</div>
          </div>
        </div>

        {/* tenders */}
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {tenders.map(m => {
            const on = row.method === m;
            const off = m === "khata" && !hasCustomer;
            return (
              <button key={m} onClick={() => pickTender(m)} aria-pressed={on} title={off ? tr("Choose a customer first", "আগে গ্রাহক বাছুন") : undefined}
                className={`flex h-[68px] flex-col items-center justify-center gap-1 rounded-xl border text-[11.5px] font-semibold leading-tight transition-colors ${on ? "border-black bg-black text-white" : "border-neutral-200 hover:border-black"} ${off ? "opacity-45" : ""}`}>
                <Icon name={ICON[m]} size={18} className={on ? "text-brand" : "text-neutral-600"} />
                <span className="px-1 text-center">{tenderLabel(m, bn)}</span>
              </button>
            );
          })}
        </div>

        {/* rows (split tender) */}
        <div className="space-y-2">
          {rows.map((r, i) => {
            const isActive = i === active;
            const needsTrx = NEEDS_TRX.includes(r.method);
            return (
              <div key={i} onClick={() => setActive(i)} className={`rounded-2xl border p-3 ${isActive ? "border-black" : "border-neutral-200"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-9 items-center gap-2 rounded-lg bg-neutral-100 px-2.5 text-[13px] font-semibold"><Icon name={ICON[r.method] ?? "wallet"} size={15} />{tenderLabel(r.method, bn)}</span>
                  <label className="flex h-11 min-w-[150px] flex-1 items-center gap-1.5 rounded-xl border border-neutral-200 px-3 focus-within:border-black">
                    <span className="text-[15px] text-neutral-500">৳</span>
                    <input ref={isActive ? amountRef : undefined} data-autofocus={i === 0 ? true : undefined} inputMode="decimal" aria-label={tr("Amount", "পরিমাণ")} value={r.amount}
                      onFocus={e => { setActive(i); e.currentTarget.select(); }} onChange={e => patch(i, { amount: toAsciiDigits(e.target.value).replace(/[^0-9.]/g, "") })}
                      className="h-full min-w-0 flex-1 bg-transparent text-right text-[18px] font-semibold tabular-nums outline-none" />
                  </label>
                  {rows.length > 1 && <button onClick={e => { e.stopPropagation(); setRows(rs => rs.filter((_, j) => j !== i)); setActive(0); }} aria-label={tr("Remove payment", "পেমেন্ট সরান")} className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-500 hover:bg-red-50 hover:text-red-600"><Icon name="x" size={15} /></button>}
                </div>
                {needsTrx && (
                  <div className="mt-2">
                    <input value={r.trxId} onChange={e => patch(i, { trxId: toAsciiDigits(e.target.value).toUpperCase().slice(0, 24) })} onFocus={() => setActive(i)}
                      placeholder={r.method === "card" ? tr("Card approval code or last 4 digits", "কার্ড অনুমোদন কোড বা শেষ ৪ সংখ্যা") : tr("TrxID or last 4 digits", "TrxID বা শেষ ৪ সংখ্যা")}
                      aria-label="TrxID" className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 font-mono text-[14px] uppercase focus:border-black focus:outline-none" />
                    {dup[i] && <p className="mt-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-amber-700"><Icon name="alertCircle" size={14} />{tr("This TrxID was already used on {inv}. Check before completing.", "এই TrxID {inv} তে ব্যবহৃত হয়েছে। যাচাই করুন।", { inv: dup[i]!.invoiceNo })}</p>}
                    {r.method !== "card" && settings.walletNumber && <p className="mt-1.5 text-[12px] text-neutral-500">{tr("Merchant number", "মার্চেন্ট নম্বর")}: <span className="font-mono font-medium text-black">{settings.walletNumber}</span></p>}
                  </div>
                )}
                {r.method === "cash" && isActive && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button onClick={() => patch(i, { amount: toTaka(remainingExcept(i)) })} className="rounded-lg bg-black px-3 py-1.5 text-[13px] font-semibold text-white">{tr("Exact", "ঠিক")}</button>
                    {quickCash(remainingExcept(i)).filter(v => v !== remainingExcept(i)).slice(0, 5).map(v => (
                      <button key={v} onClick={() => patch(i, { amount: toTaka(v) })} className="rounded-lg bg-neutral-100 px-3 py-1.5 text-[13px] font-semibold tabular-nums hover:bg-neutral-200">{money(v)}</button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {canSplit ? (
            s.remaining > 0 && rows.length < 4 && <button onClick={addRow} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 text-[13.5px] font-semibold text-neutral-700 hover:border-black hover:text-black"><Icon name="plus" size={15} />{tr("Split: add another payment ({amount} left)", "ভাগ করুন: আরেকটি পেমেন্ট ({amount} বাকি)", { amount: money(s.remaining) })}</button>
          ) : (
            <p className="text-[12px] text-neutral-500">{splitNote}.</p>
          )}
          {s.paid > total && payments.some(p => p.method !== "cash" && p.amount > 0) && !s.valid && <p className="text-[12.5px] font-medium text-red-600">{tr("Only cash can be more than the amount due.", "শুধু নগদ পরিশোধযোগ্যের বেশি হতে পারে।")}</p>}
          {rows.length > 1 && <p className="text-[12px] text-neutral-500">{tr("{n} payments", "{n}টি পেমেন্ট", { n: num(rows.length) })} · {tr("paid", "পরিশোধ")} {money(s.paid)}</p>}
        </div>
      </div>
    </Dialog>
  );
}
