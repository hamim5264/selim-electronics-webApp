// Bank, wallet and cash accounts: /:shop/admin/accounts (all of them, loans) and /accounts/:id (one statement).
import { useState } from "react";
import type { AccountView } from "@devengine/contracts/accounts";
import { ACCOUNT_KIND_LABEL, METHOD_LABEL, type MoneyMethod } from "@devengine/core/accounts";
import { closeAccount, said, useAccounts } from "../../data/shop/useBooks";
import { useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatCard, StatusBadge } from "../../ui/Display";
import { useConfirm } from "../../ui/Confirm";
import Icon from "../../ui/Icon";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { Card, Page, branchLabel, useMerchantNav, useWritable } from "../kit";
import { AccountForm } from "./AccountForm";
import { EntryForm, type EntryType } from "./EntryForm";
import Statement from "./Statement";

const KIND_ICON: Record<AccountView["kind"], string> = { cash: "banknote", bank: "bank", wallet: "wallet", other: "layers" };
/** One account's methods in words. */
export const methodsText = (ms: string[], bn: boolean) => ms.map(m => METHOD_LABEL[m as MoneyMethod]?.[bn ? 1 : 0] ?? m).join(", ");

export default function Accounts({ sub }: { sub: string[] }) {
  return sub[0] ? <Statement key={sub[0]} id={sub[0]} /> : <Overview />;
}

function Overview() {
  const { tr, bn, money, date, num } = useLocale();
  const { go, branchId, branchOf } = useMerchantNav();
  const t = useShopTenant(), can = useCan(), writable = useWritable(), confirm = useConfirm(), toast = useToast();
  const { data, loading, error, reload } = useAccounts();
  const [editing, setEditing] = useState<AccountView | "new" | null>(null);
  const [entry, setEntry] = useState<{ type: EntryType; from?: string; drawerOut?: string; loan?: string } | null>(null);
  const [closed, setClosed] = useState(false);
  const create = writable && can("accounts.create", { write: true }), edit = writable && can("accounts.edit", { write: true });
  const all = data?.accounts.filter(a => branchId === "all" || !a.branchId || a.branchId === branchId) ?? [], live = all.filter(a => !a.archivedAt), shut = all.filter(a => a.archivedAt);
  const reopen = async (a: AccountView) => {
    if (!(await confirm({ title: tr("Open {n} again?", "{n} আবার চালু করবেন?", { n: a.name }) }))) return;
    try { await closeAccount(t, a.id, false); toast(tr("Account is open again", "হিসাব আবার চালু হয়েছে")); } catch (e) { toast(said(e), "error"); }
  };
  return (
    <Page title={tr("Bank and wallet accounts", "ব্যাংক ও ওয়ালেট হিসাব")} subtitle={tr("Where the shop's money is now", "দোকানের টাকা এখন কোথায় আছে")}
      actions={create && <>
        <Button variant="secondary" icon="plus" onClick={() => setEditing("new")}>{tr("New account", "নতুন হিসাব")}</Button>
        {live.length > 0 && <Button icon="banknote" onClick={() => setEntry({ type: "transfer" })}>{tr("Write down money", "টাকার হিসাব লিখুন")}</Button>}
      </>}>
      {!data ? (loading ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label={tr("Loading", "লোড হচ্ছে")}>{[1, 2, 3].map(i => <Skeleton key={i} className="h-36 w-full" />)}</div> : <ErrorState message={error} onRetry={reload} />)
        : !data.accounts.length ? (
          <EmptyState icon="bank" title={tr("No accounts yet", "এখনো কোনো হিসাব নেই")} body={tr("Add your cash, your bank account and your bKash or Nagad. Say which payments go where, and the balances keep themselves.", "ক্যাশ, ব্যাংক ও বিকাশ বা নগদের হিসাব যোগ করুন। কোন পেমেন্ট কোথায় যায় বলে দিন, ব্যালান্স নিজে থেকেই মিলবে।")}
            action={create ? <Button icon="plus" onClick={() => setEditing("new")}>{tr("New account", "নতুন হিসাব")}</Button> : undefined} />
        ) : (
          <div className={`space-y-4 ${loading ? "opacity-60 transition-opacity" : ""}`} aria-busy={loading}>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label={tr("All accounts together", "সব হিসাব মিলিয়ে")} value={money(live.reduce((s, a) => s + a.balance, 0))} icon="wallet" />
              <StatCard label={tr("Loans to pay back", "শোধ করার ঋণ")} value={money(data.loans.filter(l => l.direction === "taken").reduce((s, l) => s + l.left, 0))} icon="trendDown" />
            </div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {live.map(a => (
                <li key={a.id} className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-4">
                  <button type="button" onClick={() => go(`accounts/${a.id}`)} className="flex-1 text-left">
                    <span className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100"><Icon name={KIND_ICON[a.kind]} size={17} /></span>
                      <span className="min-w-0"><span className="block truncate text-[14.5px] font-semibold text-black">{a.name}{a.digits ? ` ··${a.digits}` : ""}</span>
                        <span className="block truncate text-[12px] text-neutral-500">{ACCOUNT_KIND_LABEL[a.kind][bn ? 1 : 0]} · {a.branchId ? branchLabel(branchOf(a.branchId), bn) : tr("Whole shop", "পুরো দোকান")}</span></span>
                    </span>
                    <span className={`mt-3 block text-[24px] font-bold tabular-nums ${a.balance < 0 ? "text-red-600" : "text-black"}`}>{money(a.balance)}</span>
                    {a.inDrawers !== null && <span className="mt-0.5 block text-[12.5px] text-neutral-600">{tr("{a} of it should be in open drawers, {b} in the safe", "এর {a} খোলা ড্রয়ারে, {b} সিন্দুকে থাকার কথা", { a: money(a.inDrawers), b: money(a.balance - a.inDrawers) })}</span>}
                    <span className="mt-1 block text-[12px] text-neutral-500">{a.methods.length ? tr("Takes: {m}", "আসে: {m}", { m: methodsText(a.methods, bn) }) : tr("No payments come here by themselves", "এখানে নিজে থেকে কোনো পেমেন্ট আসে না")}</span>
                  </button>
                  <span className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => go(`accounts/${a.id}`)}>{tr("Statement", "বিবরণী")}</Button>
                    {create && <Button size="sm" variant="ghost" onClick={() => setEntry({ type: "transfer", from: a.id })}>{tr("Transfer", "ট্রান্সফার")}</Button>}
                    {edit && <Button size="sm" variant="ghost" onClick={() => setEditing(a)}>{tr("Edit", "সম্পাদনা")}</Button>}
                  </span>
                </li>
              ))}
            </ul>
            {live.some(a => a.kind === "cash" || a.methods.includes("cash")) && (
              <p className="rounded-xl bg-neutral-50 px-3.5 py-2.5 text-[12.5px] text-neutral-600">{tr("How cash is counted: a cash account is all the cash of the branch, in the drawers and in the safe together. Putting a float in a drawer or moving cash between drawer and safe changes nothing here. Cash that went to the bank or to the owner is written down here once.", "ক্যাশ যেভাবে গোনা হয়: ক্যাশ হিসাব মানে শাখার সব নগদ টাকা, ড্রয়ার ও সিন্দুক মিলিয়ে। ড্রয়ারে শুরুর টাকা দিলে বা ড্রয়ার ও সিন্দুকের মধ্যে সরালে এখানে কিছু বদলায় না। ব্যাংকে বা মালিকের কাছে যাওয়া টাকা এখানে একবারই লেখা হয়।")}</p>
            )}

            {data.drawerOuts.length > 0 && create && (
              <Card title={tr("Cash taken out of a drawer, not written down here yet", "ড্রয়ার থেকে নেওয়া টাকা, এখানে এখনো লেখা হয়নি")}>
                <ul className="divide-y divide-neutral-100">
                  {data.drawerOuts.map(d => (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13.5px]">
                      <span><b className="tabular-nums">{money(d.amount)}</b> · {d.reason === "bank_deposit" ? tr("to the bank", "ব্যাংকে জমা") : tr("taken by the owner", "মালিক নিয়েছেন")} · <span className="text-neutral-500">{date(d.at, true)} · {d.by}{d.note ? ` · ${d.note}` : ""}</span></span>
                      <Button size="sm" variant="secondary" onClick={() => setEntry({ type: d.reason === "bank_deposit" ? "transfer" : "drawing", drawerOut: d.id })}>{tr("Write it down", "লিখে রাখুন")}</Button>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            {data.unlinked.length > 0 && (
              <Card title={tr("Money that goes to no account", "যে টাকা কোনো হিসাবে যায় না")} subtitle={tr("Choose an account for these payments: Edit on the account, then tick them.", "এই পেমেন্টগুলোর জন্য হিসাব ঠিক করুন: হিসাবের সম্পাদনায় গিয়ে টিক দিন।")}>
                <ul className="divide-y divide-neutral-100 text-[13.5px]">
                  {data.unlinked.map(u => <li key={`${u.method}${u.branchId}`} className="flex justify-between gap-2 py-2"><span>{methodsText([u.method], bn)}{u.branchId ? ` · ${branchLabel(branchOf(u.branchId), bn)}` : ""} · <span className="text-neutral-500">{tr(u.count === 1 ? "{n} payment" : "{n} payments", "{n}টি পেমেন্ট", { n: num(u.count) })}</span></span><b className="tabular-nums">{money(u.amount)}</b></li>)}
                </ul>
              </Card>
            )}

            <Card title={tr("Loans", "ঋণ")} actions={create && live.length > 0 ? <Button size="sm" variant="secondary" icon="plus" onClick={() => setEntry({ type: "loan" })}>{tr("New loan", "নতুন ঋণ")}</Button> : undefined}>
              {!data.loans.length ? <p className="text-[13px] text-neutral-500">{tr("No loans taken or given.", "কোনো ঋণ নেওয়া বা দেওয়া নেই।")}</p> : (
                <ul className="divide-y divide-neutral-100">
                  {data.loans.map(l => (
                    <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 text-[13.5px]">
                      <span className="min-w-0 flex-1"><b className="text-black">{l.party}</b>{l.phone ? ` · ${l.phone}` : ""}<span className="block text-[12px] text-neutral-500">{l.number} · {l.direction === "taken" ? tr("we borrowed", "আমরা নিয়েছি") : tr("we lent", "আমরা দিয়েছি")} {money(l.amount)} · {date(l.at)}{l.back ? ` · ${tr("paid back", "শোধ")} ${money(l.back)}` : ""}</span></span>
                      {l.left > 0 ? <b className={`tabular-nums ${l.direction === "taken" ? "text-red-600" : "text-cyan-700"}`}>{tr("{m} left", "বাকি {m}", { m: money(l.left) })}</b> : <StatusBadge tone="success">{tr("Paid back", "শোধ হয়েছে")}</StatusBadge>}
                      {create && l.left > 0 && <Button size="sm" variant="secondary" onClick={() => setEntry({ type: "loan_back", loan: l.id })}>{l.direction === "taken" ? tr("Pay back", "শোধ করুন") : tr("Got money back", "ফেরত পেয়েছি")}</Button>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            {shut.length > 0 && (
              <div>
                <button type="button" aria-expanded={closed} onClick={() => setClosed(x => !x)} className="text-[13px] font-semibold text-neutral-600 underline">{tr("Closed accounts ({n})", "বন্ধ হিসাব ({n})", { n: num(shut.length) })}</button>
                {closed && <ul className="mt-2 divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white px-4">
                  {shut.map(a => <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13.5px]"><button type="button" onClick={() => go(`accounts/${a.id}`)} className="font-medium underline-offset-2 hover:underline">{a.name}{a.digits ? ` ··${a.digits}` : ""}</button>{edit && <Button size="sm" variant="ghost" onClick={() => void reopen(a)}>{tr("Open again", "আবার চালু")}</Button>}</li>)}
                </ul>}
              </div>
            )}
          </div>
        )}
      {editing && <AccountForm account={editing === "new" ? null : editing} others={data?.accounts ?? []} onClose={() => setEditing(null)} />}
      {entry && data && <EntryForm start={entry} view={data} onClose={() => setEntry(null)} />}
    </Page>
  );
}
