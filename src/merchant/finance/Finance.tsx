// Finance overview (docs/phase-D §6): a simple profit and loss, cash flow, and what the shop is owed and owes.
// Every figure comes from the same builders as the reports, so the two never disagree.
import { useMemo } from "react";
import { useEntitlement } from "../../entitlements";
import { mockNow } from "../../data/mock/store";
import { khataTotals } from "../../data/shop/ledger";
import { giftCardLiability } from "../../data/shop/money";
import { cashFlowDays, dayStart, DAY, reportByKey, shortDay, sumBy, type ReportParams } from "../../data/shop/reports";
import { useShop } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatCard } from "../../ui/Display";
import { BarList, LineChart } from "../../workspace/kit";
import { Card, KV, Page, useMerchantNav } from "../kit";
import { useNames } from "../money/shared";
import { RangeBar, useRange } from "../reports/shared";

export default function Finance() {
  const { tr, bn, money } = useLocale();
  const { can } = useEntitlement();
  const { go, branchId } = useMerchantNav();
  const names = useNames();
  const db = useShop(d => d);
  const { range, setRange, pick } = useRange("month");

  const f = useMemo(() => {
    const now = mockNow();
    const p: ReportParams = { from: dayStart(range.from), to: new Date(dayStart(range.to).getTime() + DAY), branchId, now, names };
    const gp = reportByKey("gross-profit")!.build(db, p);
    const k = (en: string) => gp.kpis.find(x => x.en === en)?.value ?? 0;
    const revenue = k("Revenue (ex VAT)"), cogs = k("Cost of goods");
    const exp = db.expenses.filter(e => !e.voidedAt && new Date(e.at) >= p.from && new Date(e.at) < p.to && (branchId === "all" || e.branchId === branchId));
    const byCat = db.expenseCategories.map(c => ({ label: bn ? c.nameBn : c.nameEn, value: sumBy(exp.filter(e => e.categoryId === c.id), e => e.amount) })).filter(x => x.value > 0).sort((a, b) => b.value - a.value);
    const expenses = sumBy(exp, e => e.amount);
    const flow = cashFlowDays(db, p);
    const receivable = khataTotals(db);
    const payable = sumBy(db.suppliers.filter(s => s.payable > 0), s => s.payable);
    const cards = giftCardLiability(db, now);
    return { revenue, cogs, gross: revenue - cogs, expenses, net: revenue - cogs - expenses, byCat, flow, receivable, payable, cards,
      moneyIn: sumBy(flow, d => d.moneyIn), moneyOut: sumBy(flow, d => d.out) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, branchId, range.from, range.to, bn]);

  const margin = f.revenue ? Math.round((f.net / f.revenue) * 1000) / 10 : 0;
  return (
    <Page title={tr("Finance", "আর্থিক হিসাব")} subtitle={tr("Profit, cash and balances for the period", "এই সময়ের লাভ, নগদ ও পাওনা-দেনা")}
      actions={<>
        <Button variant="secondary" icon="expenses" onClick={() => go("expenses")}>{tr("Expenses", "খরচ")}</Button>
        <Button variant="secondary" icon="reports" onClick={() => go("reports")}>{tr("Reports", "রিপোর্ট")}</Button>
      </>}>
      <RangeBar range={range} setRange={setRange} pick={pick} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Revenue (ex VAT)", "আয় (ভ্যাট ছাড়া)")} value={money(f.revenue, { decimals: 0 })} icon="trendUp" />
        <StatCard label={tr("Gross profit", "মোট লাভ")} value={money(f.gross, { decimals: 0 })} icon="layers" />
        <StatCard label={tr("Expenses", "খরচ")} value={money(f.expenses, { decimals: 0 })} icon="expenses" />
        <StatCard label={tr("Net profit", "নিট লাভ")} value={<span className={f.net < 0 ? "text-red-600" : ""}>{money(f.net, { decimals: 0 })}</span>} sub={`${margin}%`} trend={f.net >= 0 ? "up" : "down"} icon="banknote" />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card title={tr("Profit and loss", "লাভ-ক্ষতি")}>
          <div className="space-y-1.5 text-[13.5px]">
            <KV k={tr("Sales, less returns (ex VAT)", "বিক্রি, ফেরত বাদে (ভ্যাট ছাড়া)")} v={money(f.revenue)} />
            <KV k={tr("Cost of goods sold", "বিক্রীত পণ্যের খরচ")} v={`− ${money(f.cogs)}`} />
            <div className="flex justify-between border-t border-neutral-100 pt-1.5 font-semibold"><span>{tr("Gross profit", "মোট লাভ")}</span><span className="tabular-nums">{money(f.gross)}</span></div>
            <KV k={tr("Operating expenses", "পরিচালন খরচ")} v={`− ${money(f.expenses)}`} />
            <div className="flex justify-between border-t border-neutral-200 pt-2 text-[16px] font-bold"><span>{tr("Net profit", "নিট লাভ")}</span><span className={`tabular-nums ${f.net < 0 ? "text-red-600" : "text-cyan-700"}`}>{money(f.net)}</span></div>
          </div>
          <p className="mt-3 text-[11.5px] text-neutral-500">{tr("A management view, not audited accounts. VAT collected is not revenue; gift cards sold are a liability until spent.", "ব্যবস্থাপনার হিসাব, নিরীক্ষিত নয়। ভ্যাট আয় নয়; গিফট কার্ড ব্যবহারের আগে দায়।")}</p>
        </Card>
        <Card title={tr("Expenses by category", "খাতভিত্তিক খরচ")} actions={<Button size="sm" variant="ghost" onClick={() => go("reports/expenses-by-category")}>{tr("Report", "রিপোর্ট")}</Button>}>
          {f.byCat.length ? <BarList rows={f.byCat} format={v => money(v, { decimals: 0 })} /> : <p className="text-[13px] text-neutral-500">{tr("No expenses in this period", "এই সময়ে কোনো খরচ নেই")}</p>}
        </Card>
      </div>

      <Card title={tr("Cash flow", "নগদ প্রবাহ")} subtitle={tr(`In ${money(f.moneyIn, { decimals: 0 })} · out ${money(f.moneyOut, { decimals: 0 })}`, `এসেছে ${money(f.moneyIn, { decimals: 0 })} · গেছে ${money(f.moneyOut, { decimals: 0 })}`)}
        actions={can("reports.advanced") ? <Button size="sm" variant="ghost" onClick={() => go("reports/cash-flow")}>{tr("Day by day", "দিনভিত্তিক")}</Button> : undefined}>
        {f.flow.length > 1 ? <LineChart points={f.flow.map(d => ({ label: shortDay(d.day), value: d.net }))} format={v => money(v, { decimals: 0 })} height={170} />
          : <div className="grid grid-cols-2 gap-3 text-[13.5px]"><KV k={tr("Money in", "টাকা এসেছে")} v={money(f.moneyIn)} /><KV k={tr("Money out", "টাকা গেছে")} v={money(f.moneyOut)} /></div>}
      </Card>

      <div className="grid gap-3 md:grid-cols-3">
        <BalanceCard label={tr("Customers owe you", "গ্রাহকের কাছে পাওনা")} value={money(f.receivable.get)} sub={tr(`${f.receivable.owing} customers · advances ${money(f.receivable.give)}`, `${f.receivable.owing} জন · অগ্রিম ${money(f.receivable.give)}`)} onClick={() => go("khata")} tone="red" />
        <BalanceCard label={tr("You owe suppliers", "সরবরাহকারীর পাওনা")} value={money(f.payable)} sub={tr("Open the payables list", "দেনার তালিকা দেখুন")} onClick={() => go("supplier-payables")} tone="neutral" />
        <BalanceCard label={tr("Gift card balances", "গিফট কার্ডের ব্যালেন্স")} value={money(f.cards)} sub={tr("Owed to card holders", "কার্ডধারীদের পাওনা")} onClick={can("promo.gift_cards") ? () => go("gift-cards") : undefined} tone="neutral" />
      </div>
    </Page>
  );
}

function BalanceCard({ label, value, sub, onClick, tone }: { label: string; value: string; sub: string; onClick?: () => void; tone: "red" | "neutral" }) {
  const body = (
    <>
      <div className="text-[12.5px] font-medium text-neutral-500">{label}</div>
      <div className={`mt-1 text-[22px] font-bold tabular-nums ${tone === "red" ? "text-red-600" : "text-black"}`}>{value}</div>
      <div className="mt-0.5 text-[12px] text-neutral-500">{sub}</div>
    </>
  );
  return onClick ? <button type="button" onClick={onClick} className="rounded-2xl border border-neutral-200 bg-white p-4 text-left hover:border-black">{body}</button>
    : <div className="rounded-2xl border border-neutral-200 bg-white p-4">{body}</div>;
}
