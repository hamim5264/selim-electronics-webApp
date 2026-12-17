// The invoice list of a connected shop: searched, filtered, added up and paged by the server. Sales that still wait
// on this device stand on top, so a cashier sees them too.
import { useRef, useState } from "react";
import type { SalePage } from "@devengine/contracts/sales";
import { useLocale } from "../../i18n";
import { errorText } from "../../data/shop/actions";
import { useOutbox } from "../../data/shop/outbox";
import { toSale } from "../../data/shop/serverViews";
import { useShopTenant } from "../../data/shop/store";
import type { Sale, SaleStatus } from "../../data/shop/types";
import { fetchSales, useServerSales, type SalesQuery } from "../../data/shop/useSales";
import { exportTables } from "../../workspace/export";
import Button from "../../ui/Button";
import { SegmentedControl, StatCard } from "../../ui/Display";
import { useToast } from "../../ui/Toast";
import { ExportMenu, FilterSelect, Page, SearchBox, useMerchantNav } from "../kit";
import { tenderLabel } from "./Receipt";
import SalesTable, { itemsOf } from "./SalesTable";
import { SALE_STATUS } from "./shared";

type Range = "today" | "7d" | "30d" | "all";
const METHODS = ["cash", "bkash", "nagad", "rocket", "upay", "card", "bangla_qr", "khata", "gift_card", "loyalty", "exchange"];
/** A file with more rows than this is no use to anyone, and would keep the till busy. */
const EXPORT_MAX = 5000;
export const dhakaDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(d);
const daysAgo = (n: number) => dhakaDay(new Date(Date.now() - n * 86_400_000));

export default function ServerSalesList() {
  const { tr, bn, money, num } = useLocale();
  const { branchId, branches } = useMerchantNav();
  const tenant = useShopTenant();
  const toast = useToast();
  const outbox = useOutbox(tenant);
  const [range, setRange] = useState<Range>("30d");
  const [status, setStatus] = useState("all");
  const [method, setMethod] = useState("all");
  const [cashier, setCashier] = useState("all");
  const [flagged, setFlagged] = useState(false);
  const [q, setQ] = useState("");
  const [exporting, setExporting] = useState(false);

  const query: SalesQuery = {
    q: q.trim() || undefined, from: range === "today" ? daysAgo(0) : range === "7d" ? daysAgo(6) : range === "30d" ? daysAgo(29) : undefined,
    branchId: branchId === "all" ? undefined : branchId, status: status === "all" ? undefined : status, method: method === "all" ? undefined : method,
    cashierId: cashier === "all" ? undefined : cashier, flagged: flagged || undefined,
  };
  const page = useServerSales(query);
  const sum = page.summary;
  const plain = !q.trim() && status === "all" && method === "all" && cashier === "all" && !flagged;
  const waiting = plain ? outbox.rows.filter(r => branchId === "all" || r.sale.branchId === branchId).map(r => r.sale).reverse() : [];
  const name = (s: Pick<Sale, "customerName">) => s.customerName || tr("Walk-in", "সাধারণ গ্রাহক");
  // everyone seen in the list so far can be chosen
  const seen = useRef(new Map<string, string>());
  for (const r of page.rows) if (r.cashierName) seen.current.set(r.cashierId, r.cashierName);

  const onExport = async (format: "csv" | "pdf" | "xlsx") => {
    setExporting(true);
    try {
      const rows: Sale[] = [];
      let cursor: string | null = null;
      let all: SalePage["summary"] = null;
      do {
        const p: SalePage = await fetchSales(tenant, { ...query, limit: 100 }, cursor);
        all = all ?? p.summary;
        rows.push(...p.items.map(toSale));
        cursor = p.nextCursor;
      } while (cursor && rows.length < EXPORT_MAX);
      if (cursor) toast(tr("Only the first {n} invoices are in the file. Choose a shorter period for the rest.", "ফাইলে প্রথম {n}টি চালান আছে। বাকিগুলোর জন্য ছোট সময় বাছুন।", { n: num(rows.length) }), "info");
      const gross = rows.filter(r => r.status !== "void").reduce((s, r) => s + r.total, 0);
      await exportTables(format, `sales-${range}`, [{
        title: "Sales",
        subtitle: `${{ today: "Today", "7d": "Last 7 days", "30d": "Last 30 days", all: "All time" }[range]} · ${branchId === "all" ? "All branches" : branches.find(b => b.id === branchId)?.nameEn ?? ""}`,
        columns: [{ header: "Invoice" }, { header: "Date" }, { header: "Customer" }, { header: "Cashier" }, { header: "Items", align: "right" }, { header: "Payment" }, { header: "Status" }, { header: "Total", align: "right", money: true }],
        rows: rows.map(r => [r.invoiceNo, new Date(r.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" }), r.customerName ?? "Walk-in", r.cashierName ?? "", itemsOf(r), r.payments.map(p => tenderLabel(p.method, false)).join(" + "), SALE_STATUS[r.status].en, r.total]),
        totals: ["Total (without voided)", "", "", "", "", "", "", gross],
        summary: all ? [["Invoices", String(all.count)], ["Gross", `Tk ${(all.total / 100).toFixed(2)}`], ["Returns", `Tk ${(all.refunded / 100).toFixed(2)}`], ["Net", `Tk ${((all.total - all.refunded) / 100).toFixed(2)}`]] : [],
      }], { kicker: "Sales", landscape: true, now: new Date() });
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setExporting(false);
    }
  };

  const shown = (v: number | undefined, f: (n: number) => string) => (v === undefined ? "…" : f(v));
  return (
    <Page title={tr("Sales", "বিক্রি")} subtitle={tr("Every invoice, with returns, exchanges and voids.", "সব চালান: ফেরত, এক্সচেঞ্জ ও বাতিলসহ।")}
      actions={<ExportMenu onExport={onExport} disabled={!page.rows.length || exporting} />}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label={tr("Invoices", "চালান")} value={shown(sum?.count, num)} />
        <StatCard label={tr("Gross", "মোট বিক্রি")} value={shown(sum?.total, money)} />
        <StatCard label={tr("Returns", "ফেরত")} value={shown(sum?.refunded, money)} />
        <StatCard label={tr("Net", "নিট")} value={shown(sum ? sum.total - sum.refunded : undefined, money)} />
        <div className="col-span-2 lg:col-span-1"><StatCard label={tr("Average ticket", "গড় বিল")} value={shown(sum ? (sum.count ? Math.round(sum.total / sum.count / 100) * 100 : 0) : undefined, money)} /></div>
      </div>

      {!!sum?.flagged && !flagged && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">
          <span>{tr(sum.flagged === 1 ? "{n} sale made without a connection needs a look." : "{n} sales made without a connection need a look.", "সংযোগ ছাড়া করা {n}টি বিক্রি দেখা দরকার।", { n: num(sum.flagged) })}</span>
          <Button size="sm" variant="secondary" onClick={() => setFlagged(true)}>{tr("Show them", "দেখান")}</Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl<Range> size="sm" value={range} onChange={setRange} options={[
          { value: "today", label: tr("Today", "আজ") }, { value: "7d", label: tr("7 days", "৭ দিন") }, { value: "30d", label: tr("30 days", "৩০ দিন") }, { value: "all", label: tr("All", "সব") },
        ]} />
        <SearchBox value={q} onChange={setQ} placeholder={tr("Invoice, phone, IMEI or TrxID", "চালান, ফোন, IMEI বা TrxID")} />
        <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto">
          <FilterSelect label={tr("Status", "অবস্থা")} value={flagged ? "flagged" : status} onChange={v => { setFlagged(v === "flagged"); setStatus(v === "flagged" ? "all" : v); }} options={[
            { value: "all", label: tr("All statuses", "সব অবস্থা") }, ...(Object.keys(SALE_STATUS) as SaleStatus[]).map(k => ({ value: k, label: tr(SALE_STATUS[k].en, SALE_STATUS[k].bn) })), { value: "flagged", label: tr("Needs a look", "দেখা দরকার") },
          ]} />
          <FilterSelect label={tr("Payment", "পেমেন্ট")} value={method} onChange={setMethod} options={[{ value: "all", label: tr("All payments", "সব পেমেন্ট") }, ...METHODS.map(m => ({ value: m, label: tenderLabel(m, bn) }))]} />
          <FilterSelect label={tr("Cashier", "ক্যাশিয়ার")} value={cashier} onChange={setCashier} options={[{ value: "all", label: tr("All cashiers", "সব ক্যাশিয়ার") }, ...[...seen.current].map(([value, label]) => ({ value, label }))]} />
        </div>
      </div>

      <SalesTable rows={page.loading && !page.rows.length && !waiting.length ? undefined : [...waiting, ...page.rows]} loading={page.loading} error={waiting.length || page.rows.length ? null : page.error || null} onRetry={page.reload} customerName={name} />
      {page.error && (waiting.length > 0 || page.rows.length > 0) && <p role="alert" className="text-[13px] text-red-600">{page.error}</p>}
      {page.more && <div className="flex justify-center"><Button variant="secondary" onClick={page.more}>{tr("Show more", "আরও দেখান")}</Button></div>}
    </Page>
  );
}
