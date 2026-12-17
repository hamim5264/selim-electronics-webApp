// Money no other screen knows: transfers, other income, the owner's money, loans, and a corrected balance.
import { useState } from "react";
import type { AccountsView, AccountView, EntryInput } from "@devengine/contracts/accounts";
import { INCOME_CATEGORIES } from "@devengine/core/accounts";
import { addEntry, said } from "../../data/shop/useBooks";
import { mockNow } from "../../data/mock/store";
import { useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { MoneyInput, Select, TextInput } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { AmountField, dhakaToday } from "../money/shared";
import { SignedAmount } from "./SignedAmount";

export type EntryType = EntryInput["type"];
const OTHER = "other-words";

export function EntryForm({ start, view, onClose }: { start: { type: EntryType; from?: string; drawerOut?: string; loan?: string }; view: AccountsView; onClose: () => void }) {
  const { tr, bn, money } = useLocale();
  const t = useShopTenant(), toast = useToast(), can = useCan();
  const live = view.accounts.filter(a => !a.archivedAt), out = view.drawerOuts.find(d => d.id === start.drawerOut);
  const cashFor = (branch?: string) => live.find(a => a.branchId === branch && a.methods.includes("cash")) ?? live.find(a => !a.branchId && a.methods.includes("cash"));
  const [type, setType] = useState<EntryType>(start.type);
  const [from, setFrom] = useState(start.from ?? (out ? cashFor(out.branchId)?.id : undefined) ?? live[0].id), [to, setTo] = useState(live.find(a => a.id !== from)?.id ?? "");
  const [amount, setAmount] = useState(out?.amount ?? 0), [fee, setFee] = useState(0), [note, setNote] = useState(out?.note ?? ""), [day, setDay] = useState(dhakaToday(mockNow()));
  const [category, setCategory] = useState(Object.keys(INCOME_CATEGORIES)[0]), [own, setOwn] = useState("");
  const [direction, setDirection] = useState<"taken" | "given">("taken"), [loanId, setLoanId] = useState(start.loan ?? "new"), [party, setParty] = useState(""), [phone, setPhone] = useState("");
  const [counted, setCounted] = useState(() => live.find(a => a.id === from)?.balance ?? 0), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const loans = view.loans.filter(l => l.left > 0 || l.id === start.loan), loan = view.loans.find(l => l.id === loanId), account = live.find(a => a.id === from), label = (a: AccountView) => `${a.name}${a.digits ? ` ··${a.digits}` : ""} · ${money(a.balance)}`;
  const options = live.map(a => ({ value: a.id, label: label(a) }));
  const TYPES: [EntryType, string][] = [
    ["transfer", tr("Transfer between accounts", "হিসাব থেকে হিসাবে")], ["income", tr("Other income", "অন্য আয়")], ["capital", tr("Owner puts money in", "মালিক টাকা দিলেন")], ["drawing", tr("Owner takes money", "মালিক টাকা নিলেন")],
    ["loan", tr("Loan taken or given", "ঋণ নেওয়া বা দেওয়া")], ...(loans.length ? [["loan_back", tr("Loan paid back", "ঋণ শোধ")] as [EntryType, string]] : []), ...(can("accounts.edit", { write: true }) ? [["correction", tr("Correct the balance", "ব্যালান্স ঠিক করুন")] as [EntryType, string]] : []),
  ];
  const pick = (v: string) => { setType(v as EntryType); setError(""); if (v === "loan") setLoanId("new"); if (v === "loan_back") setLoanId(l => (l === "new" ? loans[0].id : l)); };
  const pickAccount = (id: string) => { setFrom(id); if (to === id) setTo(live.find(a => a.id !== id)?.id ?? ""); setCounted(live.find(a => a.id === id)?.balance ?? 0); };
  const body = (): EntryInput | null => {
    const base = { accountId: from, amount, date: out ? undefined : day, note: note.trim() || undefined };
    if (type === "correction") return note.trim().length >= 3 ? { type, accountId: from, counted, reason: note.trim() } : null;
    if (!(amount > 0)) return null;
    if (type === "transfer") return to ? { type, ...base, toId: to, fee, cashMoveId: out?.id } : null;
    if (type === "income") { const c = category === OTHER ? own.trim() : category; return c ? { type, ...base, category: c } : null; }
    if (type === "capital") return { type, ...base };
    if (type === "drawing") return { type, ...base, cashMoveId: out?.id };
    if (type === "loan") return loanId === "new" ? (party.trim() ? { type, ...base, direction, party: party.trim(), phone: phone.trim() || undefined } : null) : loan ? { type, ...base, direction: loan.direction, loanId, party: undefined, phone: undefined } : null;
    return loan ? { type, ...base, loanId: loan.id, fee: loan.direction === "taken" ? fee : 0 } : null;
  };
  const ready = body();
  const save = async () => {
    if (!ready || busy) return;
    setBusy(true); setError("");
    try { const r = await addEntry(t, ready); toast(tr("Written down as {n}", "{n} নম্বরে লেখা হয়েছে", { n: r.number })); onClose(); } catch (e) { setError(said(e)); } finally { setBusy(false); }
  };
  const gap = account ? counted - account.balance : 0;
  return (
    <Sheet open onClose={onClose} title={tr("Write down money", "টাকার হিসাব লিখুন")} width={480}
      footer={<div className="flex w-full justify-end gap-2"><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!ready} onClick={() => void save()}>{tr("Save", "সংরক্ষণ")}</Button></div>}>
      <div className="space-y-4">
        {out ? <p className="rounded-xl bg-neutral-50 px-3 py-2.5 text-[13px] text-neutral-700">{out.reason === "bank_deposit" ? tr("Cash from the drawer to the bank. The amount is what was taken out.", "ড্রয়ারের নগদ ব্যাংকে। ড্রয়ার থেকে যত নেওয়া হয়েছে তত।") : tr("Cash the owner took from the drawer.", "মালিক ড্রয়ার থেকে যে নগদ নিয়েছেন।")}</p>
          : <Select label={tr("What happened", "কী হয়েছে")} value={type} onChange={pick} options={TYPES.map(([value, l]) => ({ value, label: l }))} />}
        {type === "loan" && <>
          <Select label={tr("Which way", "কোন দিকে")} value={loan?.direction ?? direction} onChange={v => { setDirection(v as "taken"); setLoanId("new"); }} options={[{ value: "taken", label: tr("The shop borrowed money", "দোকান টাকা ধার নিয়েছে") }, { value: "given", label: tr("The shop lent money", "দোকান টাকা ধার দিয়েছে") }]} />
          {loans.some(l => l.direction === direction) && <Select label={tr("Loan", "ঋণ")} value={loanId} onChange={setLoanId} options={[{ value: "new", label: tr("A new loan", "নতুন ঋণ") }, ...loans.filter(l => l.direction === direction).map(l => ({ value: l.id, label: tr("More on {p} ({n})", "{p}-এর সাথে আরও ({n})", { p: l.party, n: l.number }) }))]} />}
          {loanId === "new" && <div className="grid gap-3 sm:grid-cols-2"><TextInput label={direction === "taken" ? tr("From whom (bank or person)", "কার কাছ থেকে (ব্যাংক বা ব্যক্তি)") : tr("To whom", "কাকে")} value={party} maxLength={120} onChange={e => setParty(e.target.value)} /><TextInput label={tr("Phone (optional)", "ফোন (ঐচ্ছিক)")} value={phone} inputMode="tel" maxLength={30} onChange={e => setPhone(e.target.value)} /></div>}
        </>}
        {type === "loan_back" && <Select label={tr("Loan", "ঋণ")} value={loanId} onChange={setLoanId} options={loans.map(l => ({ value: l.id, label: `${l.party} · ${tr("{m} left", "বাকি {m}", { m: money(l.left) })}` }))} />}
        <Select label={type === "transfer" ? tr("From", "যেখান থেকে") : tr("Account", "হিসাব")} value={from} onChange={pickAccount} options={options} />
        {type === "transfer" && (options.length > 1 ? <Select label={tr("To", "যেখানে")} value={to} onChange={setTo} options={options.filter(o => o.value !== from)} /> : <p className="text-[13px] text-amber-800">{tr("Add a second account first.", "আগে আরেকটি হিসাব যোগ করুন।")}</p>)}
        {type === "correction" ? <>
          <SignedAmount key={from} label={tr("What is really in it now", "এখন আসলে যত আছে")} paisa={counted} onChange={setCounted} />
          <p className="text-[13px] text-neutral-600">{gap === 0 ? tr("That is the balance already.", "ব্যালান্স এটাই আছে।") : gap > 0 ? tr("{m} more than the records say.", "হিসাবের চেয়ে {m} বেশি।", { m: money(gap) }) : tr("{m} less than the records say.", "হিসাবের চেয়ে {m} কম।", { m: money(-gap) })}{view.openDrawers > 0 && account?.methods.includes("cash") ? ` ${tr("Close the registers first: cash can only be corrected then.", "আগে রেজিস্টার বন্ধ করুন: তারপরই ক্যাশ ঠিক করা যাবে।")}` : ""}</p>
        </> : out ? <p className="text-[26px] font-bold tabular-nums">{money(amount)}</p> : <AmountField label={tr("Amount", "পরিমাণ")} paisa={amount} onChange={setAmount} autoFocus />}
        {type === "income" && <>
          <Select label={tr("Kind of income", "আয়ের ধরন")} value={category} onChange={setCategory} options={[...Object.entries(INCOME_CATEGORIES).map(([value, l]) => ({ value, label: l[bn ? 1 : 0] })), { value: OTHER, label: tr("Something else", "অন্য কিছু") }]} />
          {category === OTHER && <TextInput label={tr("Name it", "নাম দিন")} value={own} maxLength={60} onChange={e => setOwn(e.target.value)} />}
        </>}
        {(type === "transfer" || (type === "loan_back" && loan?.direction === "taken")) && <MoneyInput label={type === "transfer" ? tr("Charge on top (optional)", "বাড়তি চার্জ (ঐচ্ছিক)") : tr("Interest or charge on top (optional)", "সুদ বা চার্জ (ঐচ্ছিক)")} paisa={fee} onChange={setFee} hint={tr("Counted once, as an expense.", "খরচ হিসেবে একবারই ধরা হবে।")} />}
        {type !== "correction" && !out && <TextInput label={tr("Date", "তারিখ")} type="date" value={day} max={dhakaToday(mockNow())} onChange={e => setDay(e.target.value)} />}
        <TextInput label={type === "correction" ? tr("Reason (needed)", "কারণ (লাগবে)") : tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} maxLength={300} onChange={e => setNote(e.target.value)} />
        {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}
