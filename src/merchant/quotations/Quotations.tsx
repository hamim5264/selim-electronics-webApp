// Quotations and delivery challans. Routes after /quotations: [] · new · :id · :id/edit · :id/copy · challans ·
// challans/:id · challans/new/sale/:saleId · challans/new/quotation/:id
import { useState } from "react";
import type { QuotationView } from "@devengine/contracts/quotations";
import { QUOTE_STATUS } from "@devengine/core/quotes";
import { useQuotations } from "../../data/shop/useBooks";
import { mockNow } from "../../data/mock/store";
import { useLocale } from "../../i18n";
import { exportTables } from "../../workspace/export";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { useCan } from "../access";
import { ExportMenu, FilterSelect, Page, SearchBox, branchLabel, useMerchantNav, useWritable } from "../kit";
import { ChallanDetail, ChallanEditor, ChallanList } from "./Challans";
import QuoteDetail from "./QuoteDetail";
import QuoteEditor from "./QuoteEditor";
import { QUOTE_LABEL, QuoteBadge, QuoteTabs, useTyped } from "./shared";

export default function Quotations({ sub }: { sub: string[] }) {
  const [a, b, c, d] = sub;
  if (!a) return <QuoteList />;
  if (a === "new") return <QuoteEditor key="new" />;
  if (a === "challans") return !b ? <ChallanList /> : b === "new" && d ? <ChallanEditor key={d} from={c === "sale" ? { saleId: d } : { quotationId: d }} /> : <ChallanDetail key={b} id={b} />;
  if (b === "edit" || b === "copy") return <QuoteEditor key={`${a}${b}`} from={a} copy={b === "copy"} />;
  return <QuoteDetail key={a} id={a} />;
}

function QuoteList() {
  const { tr, bn, money, num, date } = useLocale();
  const { go, branchId, branchOf } = useMerchantNav();
  const can = useCan(), create = useWritable() && can("quotations.create", { write: true });
  const [q, setQ] = useState(""), [status, setStatus] = useState("all"), typed = useTyped(q);
  const { data, items, more, loading, error, reload } = useQuotations({ q: typed || undefined, status: status === "all" ? undefined : status, branchId: branchId === "all" ? undefined : branchId });
  const s = data?.summary;
  const columns: Column<QuotationView>[] = [
    { key: "n", header: tr("Number", "নম্বর"), render: x => <span className="font-mono text-[12.5px] font-semibold text-black">{x.number}</span> },
    { key: "c", header: tr("Customer", "গ্রাহক"), render: x => <span><span className="font-medium text-black">{x.name}</span>{x.phone && <span className="block text-[12px] text-neutral-500">{x.phone}</span>}</span> },
    ...(branchId === "all" ? [{ key: "b", header: tr("Branch", "শাখা"), hideMd: true, render: (x: QuotationView) => branchLabel(branchOf(x.branchId), bn) }] : []),
    { key: "d", header: tr("Made", "তৈরি"), hideMd: true, render: x => <span className="whitespace-nowrap text-neutral-600">{date(x.createdAt)}</span> },
    { key: "v", header: tr("Valid until", "মেয়াদ"), render: x => <span className="whitespace-nowrap text-neutral-600">{date(x.validUntil)}</span> },
    { key: "t", header: tr("Total", "মোট"), align: "right", render: x => money(x.total) },
    { key: "s", header: tr("Status", "অবস্থা"), render: x => <QuoteBadge status={x.status} /> },
  ];
  const onExport = (f: "csv" | "pdf" | "xlsx") => exportTables(f, "quotations", [{
    title: "Quotations", subtitle: `${items.length} quotations`, columns: [{ header: "No." }, { header: "Date" }, { header: "Customer" }, { header: "Phone" }, { header: "Valid until" }, { header: "Status" }, { header: "Total", align: "right", money: true }],
    rows: items.map(x => [x.number, x.createdAt.slice(0, 10), x.name, x.phone, x.validUntil, QUOTE_LABEL[x.status][0], x.total]), totals: ["Total", "", "", "", "", "", items.reduce((n, x) => n + x.total, 0)],
  }], { kicker: "Quotations", now: mockNow() });
  return (
    <Page title={tr("Quotations", "কোটেশন")} subtitle={tr("Price offers that turn into a sale, and the papers that go with the goods", "দামের প্রস্তাব থেকে বিক্রি, আর পণ্যের সাথে যাওয়া চালান")} tabs={<QuoteTabs value="quotations" />}
      actions={<><ExportMenu onExport={onExport} disabled={!items.length} />{create && <Button icon="plus" onClick={() => go("quotations/new")}>{tr("New quotation", "নতুন কোটেশন")}</Button>}</>}>
      {s && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Open", "খোলা")} value={num(s.open)} sub={money(s.openValue)} icon="receipt" /><StatCard label={tr("Accepted, not sold yet", "গৃহীত, বিক্রি বাকি")} value={num(s.accepted)} icon="checkCircle" />
        <StatCard label={tr("Sold", "বিক্রি হয়েছে")} value={num(s.converted)} icon="sales" /><StatCard label={tr("Expired", "মেয়াদ শেষ")} value={num(s.expired)} icon="clock" />
      </div>}
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Number, name or phone", "নম্বর, নাম বা ফোন")} />
        <FilterSelect label={tr("Status", "অবস্থা")} value={status} onChange={setStatus} options={[{ value: "all", label: tr("All statuses", "সব অবস্থা") }, ...QUOTE_STATUS.map(k => ({ value: k, label: QUOTE_LABEL[k][bn ? 1 : 0] }))]} />
      </div>
      <DataView rows={data ? items : undefined} loading={loading} error={data ? null : error || null} onRetry={reload} columns={columns} rowKey={x => x.id} onRowClick={x => go(`quotations/${x.id}`)}
        empty={<EmptyState icon="receipt" title={typed || status !== "all" ? tr("Nothing matches", "কিছু মেলেনি") : tr("No quotations yet", "এখনো কোনো কোটেশন নেই")} body={typed || status !== "all" ? undefined : tr("Write a price offer, send it, and turn it into a sale with one press.", "দামের প্রস্তাব লিখুন, পাঠান, আর এক চাপেই বিক্রিতে রূপ দিন।")} action={create && !typed && status === "all" ? <Button icon="plus" onClick={() => go("quotations/new")}>{tr("New quotation", "নতুন কোটেশন")}</Button> : undefined} />}
        renderCard={x => (
          <div className="space-y-1.5 text-[13.5px]">
            <div className="flex items-center justify-between gap-2"><span className="font-mono text-[12.5px] font-semibold text-black">{x.number}</span><QuoteBadge status={x.status} /></div>
            <div className="flex items-center justify-between gap-2"><span className="min-w-0 truncate font-medium text-black">{x.name}</span><b className="tabular-nums">{money(x.total)}</b></div>
            <div className="text-[12px] text-neutral-500">{tr("Valid until {d}", "মেয়াদ {d}", { d: date(x.validUntil) })}</div>
          </div>
        )} />
      {more && <div className="text-center"><Button variant="secondary" onClick={more}>{tr("Show more", "আরও দেখুন")}</Button></div>}
    </Page>
  );
}
