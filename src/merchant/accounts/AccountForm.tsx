// One account: what it is, what it started with, and which payments go into it.
import { useState } from "react";
import type { AccountView } from "@devengine/contracts/accounts";
import { ACCOUNT_KINDS, ACCOUNT_KIND_LABEL, METHOD_LABEL, MONEY_METHODS, USUAL_METHODS, type AccountKind, type MoneyMethod } from "@devengine/core/accounts";
import { closeAccount, said, saveAccount } from "../../data/shop/useBooks";
import { mockNow } from "../../data/mock/store";
import { memberBranches } from "../../data/shop/team";
import { useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { Select, TextInput } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { useActor } from "../access";
import { branchLabel, useMerchantNav } from "../kit";
import { SignedAmount } from "./SignedAmount";
import { dhakaToday } from "../money/shared";

const SHOP = "shop";
export function AccountForm({ account, others, onClose }: { account: AccountView | null; others: AccountView[]; onClose: () => void }) {
  const { tr, bn } = useLocale();
  const t = useShopTenant(), toast = useToast(), confirm = useConfirm(), { branches } = useMerchantNav(), { member } = useActor();
  const mine = memberBranches(member, branches.map(b => b.id)), whole = mine.length === branches.length;
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? "bank"), [name, setName] = useState(account?.name ?? ""), [digits, setDigits] = useState(account?.digits ?? "");
  const [branch, setBranch] = useState(account ? account.branchId ?? SHOP : whole ? SHOP : mine[0]);
  const [opening, setOpening] = useState(account?.opening ?? 0), [start, setStart] = useState(account?.startDay ?? dhakaToday(mockNow()));
  const [methods, setMethods] = useState<string[]>(account?.methods ?? USUAL_METHODS.bank);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const at = branch === SHOP ? null : branch, ownerOf = (m: string) => others.find(a => a.id !== account?.id && !a.archivedAt && a.branchId === at && a.methods.includes(m));
  const pickKind = (k: AccountKind) => { setKind(k); if (!account) { setMethods(USUAL_METHODS[k].filter(m => !ownerOf(m))); if (!name.trim() || ACCOUNT_KINDS.some(x => ACCOUNT_KIND_LABEL[x].includes(name))) setName(k === "cash" ? ACCOUNT_KIND_LABEL.cash[bn ? 1 : 0] : ""); } };
  const toggle = (m: string) => setMethods(ms => (ms.includes(m) ? ms.filter(x => x !== m) : [...ms, m]));
  const act = async (fn: () => Promise<unknown>, done: string) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await fn(); toast(done); onClose(); } catch (e) { setError(said(e)); } finally { setBusy(false); }
  };
  const save = () => act(() => saveAccount(t, { kind, name: name.trim(), digits: digits.trim() || null, branchId: at, opening, startDay: start, methods: methods as MoneyMethod[] }, account?.id), tr("Account saved", "হিসাব সংরক্ষণ হয়েছে"));
  const close = async () => {
    if (await confirm({ title: tr("Close {n}?", "{n} বন্ধ করবেন?", { n: account!.name }), body: tr("Its statement stays. Payments that went into it will go to no account until you choose another one.", "এর বিবরণী থাকবে। এতে যে পেমেন্ট আসত, অন্য হিসাব ঠিক না করা পর্যন্ত তা কোনো হিসাবে যাবে না।"), confirmLabel: tr("Close account", "হিসাব বন্ধ করুন"), tone: "danger" })) await act(() => closeAccount(t, account!.id, true), tr("Account closed", "হিসাব বন্ধ হয়েছে"));
  };
  return (
    <Sheet open onClose={onClose} title={account ? tr("Edit account", "হিসাব সম্পাদনা") : tr("New account", "নতুন হিসাব")} width={480}
      footer={<div className="flex w-full flex-wrap justify-between gap-2">{account ? <Button variant="ghost" disabled={busy} onClick={() => void close()}>{tr("Close account", "হিসাব বন্ধ করুন")}</Button> : <Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button>}<Button loading={busy} disabled={!name.trim() || !start} onClick={() => void save()}>{tr("Save", "সংরক্ষণ")}</Button></div>}>
      <div className="space-y-4">
        <Select label={tr("Kind", "ধরন")} value={kind} onChange={v => pickKind(v as AccountKind)} options={ACCOUNT_KINDS.map(k => ({ value: k, label: ACCOUNT_KIND_LABEL[k][bn ? 1 : 0] }))} />
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <TextInput label={tr("Name", "নাম")} value={name} maxLength={80} placeholder={kind === "wallet" ? tr("bKash merchant", "বিকাশ মার্চেন্ট") : kind === "bank" ? tr("Bank and branch", "ব্যাংক ও শাখা") : ""} onChange={e => setName(e.target.value)} />
          <TextInput label={tr("Last digits", "শেষ কয়েক সংখ্যা")} value={digits} maxLength={12} inputMode="numeric" onChange={e => setDigits(e.target.value)} />
        </div>
        {!account && branches.length > 1 && <Select label={tr("Belongs to", "কার হিসাব")} value={branch} onChange={setBranch} options={[...(whole ? [{ value: SHOP, label: tr("Whole shop", "পুরো দোকান") }] : []), ...branches.filter(b => mine.includes(b.id)).map(b => ({ value: b.id, label: branchLabel(b, bn) }))]} hint={tr("A branch's own account goes before the shop's: give each branch its own cash.", "শাখার নিজের হিসাব আগে ধরা হয়: প্রতি শাখার ক্যাশ আলাদা রাখুন।")} />}
        {account?.used ? <p className="rounded-xl bg-neutral-50 px-3 py-2.5 text-[12.5px] text-neutral-600">{tr("This account has entries, so its starting balance stays. If the balance is wrong, use “Correct the balance”.", "এই হিসাবে লেখা আছে, তাই শুরুর ব্যালান্স বদলাবে না। ব্যালান্স ভুল হলে “ব্যালান্স ঠিক করুন” ব্যবহার করুন।")}</p> : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SignedAmount label={tr("Money in it that morning", "ওই দিন সকালে যত ছিল")} paisa={opening} onChange={setOpening} />
            <TextInput label={tr("Count from", "যেদিন থেকে হিসাব")} type="date" value={start} max={dhakaToday(mockNow())} onChange={e => setStart(e.target.value)} />
          </div>
        )}
        <fieldset>
          <legend className="text-[12.5px] font-semibold text-neutral-800">{tr("Payments that go into it", "যে পেমেন্ট এতে আসে")}</legend>
          <p className="mb-2 mt-0.5 text-[12px] text-neutral-500">{tr("Sales, refunds, khata, expenses, salaries and supplier payments by these methods are counted here by themselves.", "এই মাধ্যমের বিক্রি, ফেরত, বাকি আদায়, খরচ, বেতন ও সরবরাহকারীর টাকা নিজে থেকেই এখানে গোনা হবে।")}</p>
          <div className="grid grid-cols-2 gap-2">
            {MONEY_METHODS.map(m => {
              const other = ownerOf(m), on = methods.includes(m);
              return (
                <label key={m} className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-[13.5px] ${on ? "border-black" : "border-neutral-200"}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(m)} className="h-4 w-4 accent-black" />
                  <span className="min-w-0"><span className="block font-medium">{METHOD_LABEL[m][bn ? 1 : 0]}</span>{other && <span className="block truncate text-[11.5px] text-neutral-500">{on ? tr("moves from {a}", "{a} থেকে সরবে", { a: other.name }) : tr("now in {a}", "এখন {a}-তে", { a: other.name })}</span>}</span>
                </label>
              );
            })}
          </div>
          {account && <p className="mt-2 text-[12px] text-neutral-500">{tr("A change counts from now on. Money counted before stays where it was.", "পরিবর্তন এখন থেকে ধরা হবে। আগের টাকা যেখানে ছিল সেখানেই থাকবে।")}</p>}
        </fieldset>
        {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}
