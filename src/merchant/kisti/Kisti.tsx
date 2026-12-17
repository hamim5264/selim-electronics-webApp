// Kisti: who should pay today, who is late. Routes (after /kisti): [] · today · late · running · finished · new/<sale id> · <plan id>
import { useState } from "react";
import { KISTI_TABS, type KistiPage, type KistiRow, type KistiTab } from "@devengine/contracts/kisti";
import { useServerList, useTyped, withQuery } from "../../data/shop/serverList";
import { useServerSales } from "../../data/shop/useSales";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard } from "../../ui/Display";
import { Dialog } from "../../ui/Sheet";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useCan } from "../access";
import { Page, SearchBox, Tabs, useMerchantNav } from "../kit";
import KistiPlan from "./KistiPlan";
import KistiSettings from "./KistiSettings";
import KistiStart from "./KistiStart";
import { PlanBadge, asDay } from "./shared";

const isTab = (s: string | undefined): s is KistiTab => !!s && (KISTI_TABS as readonly string[]).includes(s);

export default function Kisti({ sub }: { sub: string[] }) {
  const [head, sale] = sub;
  if (head && head !== "new" && !isTab(head)) return <KistiPlan key={head} id={head} />;
  return <KistiList tab={isTab(head) ? head : "today"} sale={head === "new" ? sale ?? null : null} />;
}

const TAB: Record<KistiTab, [string, string]> = { today: ["Due today", "আজ"], late: ["Late", "বকেয়া"], running: ["Running", "চলছে"], finished: ["Finished", "শেষ"] };

function KistiList({ tab, sale }: { tab: KistiTab; sale: string | null }) {
  const { tr, money, num, date } = useLocale();
  const { go, branchId } = useMerchantNav();
  const can = useCan();
  const [q, setQ] = useState(""), [settings, setSettings] = useState(false), [finding, setFinding] = useState(false);
  const typed = useTyped(toAsciiDigits(q));
  const list = useServerList<KistiPage>(withQuery("/kisti", { limit: 50, tab, q: typed, branchId: branchId === "all" ? "" : branchId }));
  const s = list.first?.summary;
  const plans = (n: number) => (n === 1 ? tr("1 customer", "১ জন") : tr("{n} customers", "{n} জন", { n: num(n) }));
  const makes = can("installments.create", { write: true });
  const columns: Column<KistiRow>[] = [
    { key: "c", header: tr("Customer", "গ্রাহক"), render: k => <span><span className="block font-semibold text-black">{k.name}</span><span className="text-[12px] tabular-nums text-neutral-500">{k.phone.replace("+880", "0")}</span></span> },
    { key: "n", header: tr("Plan", "কিস্তি"), hideMd: true, render: k => <span><span className="block font-mono text-[12.5px]">{k.number}</span><span className="text-[12px] text-neutral-500">{k.invoiceNo}</span></span> },
    { key: "d", header: tr("Next", "পরের কিস্তি"), render: k => (k.nextDue ? <span>{date(asDay(k.nextDue))}<span className="block text-[12px] tabular-nums text-neutral-500">{money(k.nextAmount)}</span></span> : <span className="text-neutral-400">—</span>) },
    { key: "a", header: tr("Should be in", "আসার কথা"), align: "right", render: k => (k.late + k.dueToday > 0 ? <span className={`font-semibold tabular-nums ${k.late ? "text-red-600" : ""}`}>{money(k.late + k.dueToday)}</span> : <span className="text-neutral-400">—</span>) },
    { key: "l", header: tr("Left", "বাকি"), align: "right", render: k => <span><span className="block font-semibold tabular-nums">{money(k.left)}</span><span className="text-[12px] tabular-nums text-neutral-500">{tr("of {a}", "{a} এর মধ্যে", { a: money(k.total) })}</span></span> },
    { key: "s", header: tr("Status", "অবস্থা"), render: k => <PlanBadge k={k} /> },
  ];
  return (
    <Page title={tr("Kisti", "কিস্তি")} subtitle={tr("The debt stays in the khata. Here you see when each part should come in.", "বাকি খাতাতেই থাকে। এখানে দেখবেন কোন অংশ কবে আসার কথা।")}
      tabs={<Tabs value={tab} onChange={v => go(`kisti/${v}`)} tabs={KISTI_TABS.map(v => ({ value: v, label: tr(...TAB[v]), ...(v === "today" || v === "late" ? { count: s?.[v].plans } : {}) }))} />}
      actions={<>{can("settings.manage", { write: true }) && <Button variant="secondary" icon="settings" onClick={() => setSettings(true)}>{tr("Settings", "সেটিংস")}</Button>}{makes && <Button icon="plus" onClick={() => setFinding(true)}>{tr("New kisti", "নতুন কিস্তি")}</Button>}</>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label={tr("Due today", "আজ আসার কথা")} value={s ? money(s.today.amount) : "…"} sub={s && plans(s.today.plans)} />
        <StatCard label={tr("Late", "বকেয়া")} value={s ? money(s.late.amount) : "…"} sub={s && plans(s.late.plans)} />
        <StatCard label={tr("Still to come in", "মোট বাকি")} value={s ? money(s.running.amount) : "…"} sub={s && (s.running.plans === 1 ? tr("1 plan", "১টি কিস্তি") : tr("{n} plans", "{n}টি কিস্তি", { n: num(s.running.plans) }))} />
      </div>
      <SearchBox value={q} onChange={setQ} placeholder={tr("Name, phone, invoice or kisti number", "নাম, ফোন, চালান বা কিস্তি নম্বর")} />
      <DataView rows={list.rows} loading={list.loading && !list.rows} error={list.rows ? null : list.error || null} onRetry={list.reload} columns={columns} rowKey={k => k.id} onRowClick={k => go(`kisti/${k.id}`)}
        empty={<EmptyState icon="calendar" title={typed ? tr("No kisti matches", "কোনো কিস্তি মেলেনি") : tab === "today" ? tr("Nothing is due today", "আজ কোনো কিস্তি নেই") : tab === "late" ? tr("Nobody is late", "কারো কিস্তি বকেয়া নেই") : tab === "running" ? tr("No running kisti", "চলমান কিস্তি নেই") : tr("No finished kisti", "শেষ হওয়া কিস্তি নেই")}
          body={tr("Sell on khata, then choose Kisti at the till or on the sale's page.", "খাতায় বিক্রি করুন, তারপর ক্যাশ কাউন্টার বা বিক্রির পাতা থেকে কিস্তি বাছুন।")} />}
        renderCard={k => (
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0"><span className="block truncate text-[14px] font-semibold text-black">{k.name}</span><span className="block text-[12.5px] tabular-nums text-neutral-600">{k.phone.replace("+880", "0")}</span>{k.nextDue && <span className="block text-[12.5px] text-neutral-500">{tr("Next {d}", "পরের {d}", { d: date(asDay(k.nextDue)) })}</span>}</span>
            <span className="shrink-0 space-y-1 text-right"><span className="block text-[15px] font-bold tabular-nums">{money(k.late + k.dueToday || k.left)}</span><PlanBadge k={k} /></span>
          </div>
        )} />
      {list.error && list.rows && <p role="alert" className="text-[13px] text-red-600">{list.error}</p>}
      {list.more && <div className="flex justify-center"><Button variant="secondary" onClick={list.more}>{tr("Show more", "আরও দেখান")}</Button></div>}
      {sale && <KistiStart saleId={sale} onClose={() => go("kisti")} onMade={k => go(`kisti/${k.id}`)} />}
      {settings && <KistiSettings onClose={() => setSettings(false)} />}
      {finding && <FindSale onClose={() => setFinding(false)} onPick={id => { setFinding(false); go(`kisti/new/${id}`); }} />}
    </Page>
  );
}

/** A plan is made from a sale on khata. */
function FindSale({ onClose, onPick }: { onClose: () => void; onPick: (saleId: string) => void }) {
  const { tr, money, date } = useLocale();
  const [q, setQ] = useState(""), typed = useTyped(toAsciiDigits(q));
  const sales = useServerSales({ method: "khata", status: "completed", q: typed || undefined, limit: 20 });
  return (
    <Dialog open onClose={onClose} title={tr("Which sale?", "কোন বিক্রি?")}>
      <div className="space-y-3">
        <input data-autofocus value={q} onChange={e => setQ(e.target.value)} aria-label={tr("Invoice or phone", "চালান বা ফোন")} placeholder={tr("Invoice or phone", "চালান বা ফোন")} className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 text-[14px] focus:border-black focus:outline-none" />
        {sales.error ? <ErrorState message={sales.error} onRetry={sales.reload} /> : sales.loading && !sales.rows.length ? <Skeleton className="h-32 w-full" /> : sales.rows.length ? (
          <ul className="max-h-[50dvh] divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
            {sales.rows.map(x => <li key={x.id}><button onClick={() => onPick(x.id)} className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-neutral-50"><span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold text-black">{x.customerName}</span><span className="text-[12px] text-neutral-500"><span className="font-mono">{x.invoiceNo}</span> · {date(x.createdAt)}</span></span><span className="text-right text-[13.5px] font-semibold tabular-nums">{money(x.payments.filter(p => p.method === "khata").reduce((s, p) => s + p.amount, 0))}<span className="block text-[12px] font-normal text-neutral-500">{tr("on khata", "খাতায়")}</span></span></button></li>)}
          </ul>
        ) : <EmptyState icon="receipt" title={tr("No sales on khata found", "খাতায় কোনো বিক্রি পাওয়া যায়নি")} />}
      </div>
    </Dialog>
  );
}
