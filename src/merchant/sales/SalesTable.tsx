// The invoice table, shared by the demo list, the server list and a cash session's sales.
import { useLocale } from "../../i18n";
import type { Sale } from "../../data/shop/types";
import DataView from "../../ui/DataView";
import { StatusBadge } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { useMerchantNav } from "../kit";
import { SaleStatusBadge, TenderChip } from "./shared";

export const itemsOf = (x: Sale) => Math.round(x.lines.reduce((s, l) => s + l.qty, 0) * 1000) / 1000;

export default function SalesTable({ rows, customerName, loading, error, onRetry }: { rows: Sale[] | undefined; customerName: (s: Sale) => string; loading?: boolean; error?: string | null; onRetry?: () => void }) {
  const { tr, money, num, date } = useLocale();
  const { go } = useMerchantNav();
  const status = (r: Sale) => (
    <span className="inline-flex flex-wrap items-center justify-end gap-1">
      {r.pending ? <StatusBadge tone="warning">{tr("Waiting to send", "পাঠানো বাকি")}</StatusBadge> : <SaleStatusBadge status={r.status} />}
      {!!r.flags?.length && <StatusBadge tone="warning">{tr("Check", "দেখুন")}</StatusBadge>}
    </span>
  );
  return (
    <DataView<Sale>
      rows={rows} loading={loading} error={error} onRetry={onRetry}
      rowKey={r => r.id}
      onRowClick={r => go(`sales/${r.id}`)}
      empty={<EmptyState icon="receipt" title={tr("No sales match", "কোনো বিক্রি মেলেনি")} body={tr("Try a wider date range or clear the filters.", "তারিখের পরিসর বাড়ান বা ফিল্টার মুছুন।")} />}
      columns={[
        { key: "inv", header: tr("Invoice", "চালান"), render: r => <span className="font-mono text-[12.5px] font-semibold">{r.invoiceNo}</span> },
        { key: "time", header: tr("Time", "সময়"), render: r => <span className="whitespace-nowrap text-neutral-600">{date(r.createdAt, true)}</span> },
        { key: "cust", header: tr("Customer", "গ্রাহক"), render: customerName },
        { key: "items", header: tr("Items", "পণ্য"), align: "right", hideMd: true, render: r => num(itemsOf(r)) },
        { key: "pay", header: tr("Payment", "পেমেন্ট"), hideMd: true, render: r => <span className="flex flex-wrap gap-1">{r.payments.map((p, i) => <TenderChip key={i} method={p.method} />)}</span> },
        { key: "status", header: tr("Status", "অবস্থা"), render: status },
        { key: "total", header: tr("Total", "মোট"), align: "right", render: r => <span className={`font-semibold tabular-nums ${r.status === "void" ? "text-neutral-400 line-through" : ""}`}>{money(r.total)}</span> },
      ]}
      renderCard={r => (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="font-mono text-[13px] font-semibold">{r.invoiceNo}</div>
            <div className="truncate text-[12.5px] text-neutral-500">{date(r.createdAt, true)} · {customerName(r)}</div>
            <div className="mt-1.5 flex flex-wrap gap-1">{r.payments.map((p, i) => <TenderChip key={i} method={p.method} />)}</div>
          </div>
          <div className="shrink-0 text-right">
            <div className={`text-[15px] font-bold tabular-nums ${r.status === "void" ? "text-neutral-400 line-through" : ""}`}>{money(r.total)}</div>
            <div className="mt-1">{status(r)}</div>
          </div>
        </div>
      )}
    />
  );
}
