// What the shop has and what it owes today. A view for running the shop, not a balance sheet.
import type { BalanceLine } from "@devengine/core/accounts";
import { useBalance } from "../../data/shop/useBooks";
import { useLocale } from "../../i18n";
import { ErrorState, Skeleton } from "../../ui/States";
import { Card, KV } from "../kit";

const LABEL: Record<BalanceLine["key"], [string, string]> = {
  accounts: ["Money in the accounts", "হিসাবে থাকা টাকা"], stock: ["Stock, at cost", "স্টক, কেনা দামে"], dues: ["Customers owe you", "গ্রাহকের কাছে পাওনা"], supplierAdvance: ["Paid to suppliers in advance", "সরবরাহকারীকে অগ্রিম"], loansGiven: ["Loans you gave", "ধার দিয়েছেন"],
  suppliers: ["You owe suppliers", "সরবরাহকারীর পাওনা"], loansTaken: ["Loans you took", "ধার নিয়েছেন"], customerAdvance: ["Customers' advances", "গ্রাহকের অগ্রিম"], cards: ["Gift cards not spent yet", "অব্যবহৃত গিফট কার্ড"],
};
export function BalanceOverview() {
  const { tr, bn, money } = useLocale(), { data, loading, error, reload } = useBalance(true);
  const side = (title: string, lines: BalanceLine[], total: number) => <div className="space-y-1.5 text-[13.5px]"><b className="text-[13px] text-black">{title}</b>{lines.map(l => <KV key={l.key} k={LABEL[l.key][bn ? 1 : 0]} v={money(l.amount)} />)}<div className="flex justify-between border-t border-neutral-200 pt-1.5 font-semibold"><span>{tr("Together", "মোট")}</span><span className="tabular-nums">{money(total)}</span></div></div>;
  return (
    <Card title={tr("Balance overview", "মোট হিসাব")} subtitle={tr("The whole shop as it is now, not for the dates above", "পুরো দোকানের এখনকার অবস্থা, উপরের তারিখের নয়")}>
      {!data ? (loading ? <Skeleton className="h-40 w-full" /> : <ErrorState message={error} onRetry={reload} />) : <>
        <div className="grid gap-5 md:grid-cols-2">{side(tr("What you have", "যা আছে"), data.have, data.haveTotal)}{side(tr("What you owe", "যা দিতে হবে"), data.owe, data.oweTotal)}</div>
        <div className="mt-4 flex justify-between border-t border-neutral-200 pt-3 text-[16px] font-bold"><span>{tr("The difference", "পার্থক্য")}</span><span className={`tabular-nums ${data.net < 0 ? "text-red-600" : "text-black"}`}>{money(data.net)}</span></div>
        <p className="mt-3 text-[11.5px] text-neutral-500">{tr("A management view, not a balance sheet: shop fittings, rent deposits, tax and unpaid salaries are not in it. Only money since each account's starting day is counted.", "ব্যবস্থাপনার হিসাব, ব্যালান্স শিট নয়: আসবাব, ভাড়ার জামানত, কর ও বকেয়া বেতন এতে নেই। প্রতিটি হিসাব শুরুর দিন থেকে গোনা।")}</p>
      </>}
    </Card>
  );
}
