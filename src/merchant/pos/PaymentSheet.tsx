// Payment sheet (docs/phase-C §3.2): tenders, quick cash, TrxID, split tender, large change display.
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { cardKey } from "@devengine/core/rewards";
import { useOnline } from "../../api/online";
import { errorText } from "../../data/shop/actions";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { mockNow } from "../../data/mock/store";
import { trxSeen, type SaleFeatures } from "../../data/shop/core";
import { cardProblem, findCard, pointsFor, pointsValue } from "../../data/shop/money";
import { quickCash, settle } from "../../data/shop/posMath";
import { shopConnected } from "../../data/shop/connected";
import { useShop } from "../../data/shop/store";
import { useTrxUsed } from "../../data/shop/useSales";
import type { Customer, SalePayment, Tender } from "../../data/shop/types";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { tenderLabel } from "../sales/Receipt";

type Row = { method: Tender; amount: string; trxId: string; code?: string };
const ORDER: Tender[] = ["cash", "bkash", "nagad", "rocket", "upay", "card", "bangla_qr", "khata"];
const ICON: Record<string, string> = { cash: "banknote", bkash: "phone", nagad: "phone", rocket: "phone", upay: "phone", card: "card", bangla_qr: "grid", khata: "book", gift_card: "gift", loyalty: "star" };
const NEEDS_TRX: Tender[] = ["bkash", "nagad", "rocket", "upay", "card", "bangla_qr"];
const toPaisa = (s: string) => Math.round((Number(toAsciiDigits(s).replace(/[^0-9.]/g, "")) || 0) * 100);
const toTaka = (p: number) => (p / 100).toFixed(p % 100 ? 2 : 0);

export default function PaymentSheet({ open, onClose, total, hasCustomer, canSplit, splitNote, busy, onComplete, customer = null, features = {}, credit = true, onShow }: {
  open: boolean; onClose: () => void; total: number; hasCustomer: boolean; canSplit: boolean; splitNote: string; busy: boolean;
  /** phase D: gift card and points tenders, and the credit-limit warning */ customer?: Customer | null; features?: SaleFeatures; /** may be sold on khata */ credit?: boolean;
  onComplete: (payments: SalePayment[]) => void;
  /** what is being chosen, for the customer's screen */ onShow?: (p: { payments: SalePayment[]; change: number } | null) => void;
}) {
  const { tr, bn, money, num } = useLocale();
  const settings = useShop(d => d.settings.payments);
  const pay = useShop(d => d.settings.pay);
  const db = useShop(d => d);
  const [rows, setRows] = useState<Row[]>([]);
  const [active, setActive] = useState(0);
  const amountRef = useRef<HTMLInputElement>(null);
  const loyaltyCfg = db.settings.loyalty;
  const online = useOnline() || !shopConnected;
  // a card's or a customer's balance can't be checked without a connection
  const loyaltyOn = !!features.loyalty && loyaltyCfg.enabled && online;
  const tenders: Tender[] = [...(shopConnected ? [...new Set([...pay.order, ...ORDER])].filter(m => ORDER.includes(m)) : ORDER).filter(m => m === "khata" ? credit : (settings as unknown as Record<string, boolean>)[m]),
    ...(features.giftCards && online ? ["gift_card" as Tender] : []), ...(loyaltyOn ? ["loyalty" as Tender] : [])];

  // a typed card is looked up on the server: its balance now, whatever this till last saw
  const { findCard: lookUp } = useMoneyActions();
  const [looked, setLooked] = useState<Record<string, string>>({}); // card → "" found or not found, else what went wrong
  const keys = [...new Set(rows.filter(r => r.method === "gift_card").map(r => cardKey(r.code ?? "")).filter(k => k.length >= 10))].join();
  useEffect(() => { if (open) setLooked({}); }, [open]);
  useEffect(() => {
    if (!open || !shopConnected || !keys) return;
    let live = true;
    const id = setTimeout(() => {
      for (const k of keys.split(",")) void lookUp(k).then(() => "", errorText).then(why => { if (live) setLooked(m => ({ ...m, [k]: why })); });
    }, 300);
    return () => { live = false; clearTimeout(id); };
  }, [open, keys, lookUp]);

  const first = tenders.includes("cash") ? "cash" : tenders[0] ?? "cash"; // a shop can switch cash off

  useEffect(() => {
    if (open) { setRows([{ method: first, amount: toTaka(total), trxId: "" }]); setActive(0); }
  }, [open, total, first]);

  const payments = useMemo(() => rows.map(r => {
    const p: SalePayment = { method: r.method, amount: toPaisa(r.amount), trxId: r.trxId.trim() || undefined };
    if (r.method === "gift_card") p.giftCardId = findCard(db, r.code ?? "")?.id;
    if (r.method === "loyalty") p.points = pointsFor(p.amount, loyaltyCfg.redeemValuePerPoint);
    return p;
  }), [rows, db, loyaltyCfg.redeemValuePerPoint]);
  const s = settle(total, payments);
  const row = rows[active];
  const showRef = useRef(onShow);
  showRef.current = onShow;
  useEffect(() => { showRef.current?.(open ? { payments, change: Math.max(0, s.change) } : null); }, [open, payments, s.change]);
  const missingTrx = payments.some(p => NEEDS_TRX.includes(p.method) && !p.trxId);
  const khataNoCustomer = payments.some(p => p.method === "khata" && p.amount > 0) && !hasCustomer;
  const zero = payments.some(p => p.amount <= 0);
  const now = mockNow();
  // gift cards: the code must be live and each card covers at most its balance
  const cardIssue = (i: number): string | null => {
    const r = rows[i];
    if (r.method !== "gift_card") return null;
    const card = findCard(db, r.code ?? "");
    if (!r.code?.trim()) return tr("Enter the card code", "কার্ড কোড দিন");
    const known = shopConnected ? looked[cardKey(r.code)] : "";
    if (shopConnected && cardKey(r.code).length < 10) return tr("Enter the whole code", "পুরো কোড দিন");
    if (known === undefined) return tr("Checking the card…", "কার্ড দেখা হচ্ছে…");
    if (known) return known;
    const why = cardProblem(card, now);
    if (why) return why;
    const used = rows.reduce((sum, x, j) => (x.method === "gift_card" && findCard(db, x.code ?? "")?.id === card!.id ? sum + payments[j].amount : sum), 0);
    return used > card!.balance ? tr("Card has only {a}", "কার্ডে মাত্র {a}", { a: money(card!.balance) }) : null;
  };
  const pointsUsed = payments.filter(p => p.method === "loyalty").reduce((sum, p) => sum + (p.points ?? 0), 0);
  const loyaltyIssue = !payments.some(p => p.method === "loyalty" && p.amount > 0) ? null
    : !customer ? tr("Points need a customer", "পয়েন্টের জন্য গ্রাহক লাগবে")
    : pointsUsed < loyaltyCfg.minRedeem ? tr("Use at least {n} points", "কমপক্ষে {n} পয়েন্ট", { n: num(loyaltyCfg.minRedeem) })
    : pointsUsed > customer.loyaltyPoints ? tr("Only {n} points available", "মাত্র {n} পয়েন্ট আছে", { n: num(customer.loyaltyPoints) }) : null;
  const anyCardIssue = rows.some((_, i) => cardIssue(i));
  const khataAmt = payments.filter(p => p.method === "khata").reduce((sum, p) => sum + p.amount, 0);
  const overLimit = !!features.creditLimits && !!customer && customer.creditLimit != null && khataAmt > 0 && customer.due + khataAmt > customer.creditLimit;
  const ready = s.valid && !missingTrx && !khataNoCustomer && !zero && !busy && !anyCardIssue && !loyaltyIssue;

  const patch = (i: number, p: Partial<Row>) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const remainingExcept = (i: number) => Math.max(0, total - payments.reduce((sum, p, j) => (j === i ? sum : sum + p.amount), 0));
  const pickTender = (m: Tender) => {
    // one tender: switch it; split: change the active row
    const rem = remainingExcept(active);
    const amt = m === "loyalty" && customer ? Math.min(rem, pointsValue(customer.loyaltyPoints, loyaltyCfg.redeemValuePerPoint)) : rem;
    patch(active, { method: m, trxId: "", code: "", amount: toTaka(amt) });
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

  const used = useTrxUsed(open ? rows.map(r => r.trxId) : []);

  if (!open || !row) return null;
  const dup = rows.map((r, i) => (r.trxId.trim().length >= 4 ? used[i] ?? trxSeen(db, r.trxId, now)?.invoiceNo : undefined));
  const wallet = (m: Tender) => (shopConnected ? (pay.wallets as Record<string, { number: string } | undefined>)[m]?.number : settings.walletNumber);

  return (
    <Dialog open={open} onClose={onClose} title={tr("Payment", "পেমেন্ট")} size="lg"
      footer={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 text-[12.5px] text-neutral-500">{loyaltyIssue ? <span className="font-medium text-amber-700">{loyaltyIssue}</span> : overLimit ? <span className="font-medium text-amber-700">{tr("Over {name}'s credit limit of {limit}: a manager PIN will be asked.", "{name}-এর বাকির সীমা {limit} ছাড়িয়েছে: ম্যানেজার পিন লাগবে।", { name: customer!.nameEn, limit: money(customer!.creditLimit ?? 0) })}</span> : khataNoCustomer ? <span className="font-medium text-amber-700">{tr("Credit (khata) needs a customer. Choose one first (F2).", "বাকির জন্য গ্রাহক লাগবে (F2)।")}</span> : missingTrx ? <span className="font-medium text-amber-700">{tr("Enter the TrxID or last 4 digits", "TrxID বা শেষ ৪ সংখ্যা দিন")}</span> : tr("Press Enter to complete", "সম্পন্ন করতে Enter চাপুন")}</div>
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
        <div className={`grid grid-cols-4 gap-2 ${tenders.length > 8 ? "sm:grid-cols-5" : "sm:grid-cols-8"}`}>
          {tenders.map(m => {
            const on = row.method === m;
            const off = (m === "khata" || m === "loyalty") && !hasCustomer;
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
                    {dup[i] && <p className="mt-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-amber-700"><Icon name="alertCircle" size={14} />{tr("This TrxID was already used on {inv}. Check before completing.", "এই TrxID {inv} তে ব্যবহৃত হয়েছে। যাচাই করুন।", { inv: dup[i]! })}</p>}
                    {r.method !== "card" && wallet(r.method) && <p className="mt-1.5 text-[12px] text-neutral-500">{tr("Merchant number", "মার্চেন্ট নম্বর")}: <span className="font-mono font-medium text-black">{wallet(r.method)}</span></p>}
                  </div>
                )}
                {r.method === "gift_card" && (() => {
                  const card = findCard(db, r.code ?? "");
                  const issue = cardIssue(i);
                  return (
                    <div className="mt-2">
                      <input value={r.code ?? ""} onChange={e => patch(i, { code: e.target.value.toUpperCase().replace(/\s/g, "") })} onFocus={() => setActive(i)}
                        placeholder={tr("Gift card code", "গিফট কার্ড কোড")} aria-label={tr("Gift card code", "গিফট কার্ড কোড")} className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 font-mono text-[14px] uppercase focus:border-black focus:outline-none" />
                      {r.code && (issue ? <p className={`mt-1.5 text-[12.5px] font-medium ${shopConnected && looked[cardKey(r.code)] === undefined ? "text-neutral-500" : "text-red-600"}`}>{issue}</p>
                        : card && <p className="mt-1.5 text-[12.5px] font-medium text-cyan-700">{tr("Balance {a}", "ব্যালেন্স {a}", { a: money(card.balance) })}</p>)}
                    </div>
                  );
                })()}
                {r.method === "loyalty" && customer && (
                  <p className="mt-2 text-[12.5px] text-neutral-600">{tr("Uses {p} of {n} points (1 point = {v})", "{n} পয়েন্টের মধ্যে {p} ব্যবহার (১ পয়েন্ট = {v})", { p: num(payments[i].points ?? 0), n: num(customer.loyaltyPoints), v: money(loyaltyCfg.redeemValuePerPoint) })}</p>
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
