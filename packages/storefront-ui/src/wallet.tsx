"use client";
// Money sent to the shop's own bKash or Nagad number, and the mark a half-filled checkout is kept under.
import type { WalletNumber } from "@devengine/contracts/growth";
import { normalTrx, type WalletMethod } from "@devengine/core/growth";
import { useLocale } from "./locale";
import { Label, btn2, field } from "./parts";
import { keep, newId, useStore } from "./store";

/** One per cart of this device, and one per sales page. It says nothing about who the visitor is. */
const visitorKey = (slug: string, page?: string) => `devengine_visitor_${slug}${page ? `_${page}` : ""}`;
const short = new Map<string, string>(); // a browser that keeps nothing still has one draft per visit
export const draftVisitor = {
  of(slug: string, page?: string): string {
    const k = visitorKey(slug, page), id = keep.read(k, "") || short.get(k) || newId();
    short.set(k, id); keep.write(k, id);
    return id;
  },
  known: (slug: string, page?: string): string | undefined => keep.read(visitorKey(slug, page), "") || short.get(visitorKey(slug, page)),
  done(slug: string, page?: string) { short.delete(visitorKey(slug, page)); keep.write(visitorKey(slug, page), null); },
};

export type WalletTyped = { method: WalletMethod; trxId: string; sender: string };
const NAMES: Record<WalletMethod, [string, string]> = { bkash: ["bKash", "বিকাশ"], nagad: ["Nagad", "নগদ"], rocket: ["Rocket", "রকেট"] };
const KIND: Record<string, [string, string]> = { merchant: ["Merchant: use Payment", "মার্চেন্ট: পেমেন্ট করুন"], personal: ["Personal: use Send Money", "পার্সোনাল: সেন্ড মানি করুন"] };
const digits = (s: string) => s.replace(/[০-৯]/g, d => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/\D/g, "").slice(0, 11);

/** `amount`: null until it is known (the delivery charge needs a district). */
export function WalletPay({ wallets, amount, value, onChange }: { wallets: WalletNumber[]; amount: number | null; value: WalletTyped; onChange: (v: WalletTyped) => void }) {
  const { tr, bn, money } = useLocale();
  const { notify } = useStore();
  const at = wallets.find(w => w.method === value.method) ?? wallets[0];
  if (!at) return null;
  const copy = () => { navigator.clipboard?.writeText(at.number).then(() => notify(tr("Number copied", "নম্বর কপি হয়েছে")), () => undefined); };
  return (
    <div className="space-y-3 rounded-[var(--sf-radius)] border border-black/10 p-4">
      {wallets.length > 1 && <div role="group" aria-label={tr("Send with", "যেভাবে পাঠাবেন")} className="flex flex-wrap gap-2">{wallets.map(w => <button type="button" key={w.method} aria-pressed={w.method === at.method} onClick={() => onChange({ ...value, method: w.method })} className={`rounded-[var(--sf-radius)] border px-3.5 py-2 text-[0.88em] font-medium ${w.method === at.method ? "border-[var(--sf-primary)] bg-[var(--sf-primary)] text-white" : "border-black/15 bg-white text-black"}`}>{NAMES[w.method][bn ? 1 : 0]}</button>)}</div>}
      <p className="text-[0.9em]">{amount === null ? tr("Choose your district first, then send the money to", "আগে জেলা বাছুন, তারপর টাকা পাঠান এই নম্বরে") : tr(`Send ${money(amount)} with ${NAMES[at.method][0]} to`, `${NAMES[at.method][1]} থেকে ${money(amount)} পাঠান এই নম্বরে`)}</p>
      <div className="flex flex-wrap items-center gap-3"><span className="font-mono text-[1.2em] font-bold tracking-wide">{at.number}</span>{KIND[at.type] && <span className="text-[0.8em] text-neutral-600">{KIND[at.type][bn ? 1 : 0]}</span>}<button type="button" className={`${btn2} !px-3 !py-1.5`} onClick={copy}>{tr("Copy", "কপি")}</button></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><Label>{tr("TrxID from the message", "মেসেজের TrxID")}</Label><input className={`${field} font-mono uppercase`} maxLength={40} autoCapitalize="characters" autoComplete="off" spellCheck={false} value={value.trxId} onChange={e => onChange({ ...value, trxId: e.target.value })} aria-invalid={value.trxId.trim().length > 5 && !normalTrx(value.trxId)} /></label>
        <label className="block"><Label>{tr("Last 4 digits of your number", "আপনার নম্বরের শেষ ৪ ডিজিট")}</Label><input className={field} inputMode="numeric" autoComplete="off" value={value.sender} onChange={e => onChange({ ...value, sender: digits(e.target.value) })} /></label>
      </div>
      <p className="text-[0.8em] text-neutral-600">{tr("We check the payment by hand, then confirm your order.", "আমরা পেমেন্ট দেখে অর্ডার কনফার্ম করব।")}</p>
    </div>
  );
}
