// Sales (docs/phase-C §5.3): the invoice list with filters and export, and one invoice with reprint,
// A4 tax invoice, share, return/exchange and void.
import { useMemo, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import { mockNow } from "../../data/mock/store";
import { ApiError } from "../../api/client";
import { errorText } from "../../data/shop/actions";
import { shopApi, shopConnected } from "../../data/shop/connected";
import { toCustomer } from "../../data/shop/serverViews";
import type { CustomerDetail } from "@devengine/contracts/customers";
import type { Approved } from "../../data/shop/outbox";
import { useTillActions } from "../../data/shop/tillActions";
import { lineSerials, useSale } from "../../data/shop/useSales";
import { drawerSession } from "../../data/shop/money";
import { useShop } from "../../data/shop/store";
import type { SaleFlag } from "@devengine/core/sales";
import type { Sale, SaleStatus } from "../../data/shop/types";
import { exportTables, type ReportTable } from "../../workspace/export";
import Button from "../../ui/Button";
import { SegmentedControl, StatCard, StatusBadge } from "../../ui/Display";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { Card, ExportMenu, FilterSelect, KV, Page, PinDialog, PlanNote, SearchBox, branchLabel, printNode, productName, useMerchantNav, useWritable } from "../kit";
import { SaleChallans } from "../quotations/Challans";
import { useQtyText } from "../PackQty";
import ReturnFlow from "./ReturnFlow";
import { useActor, useCan } from "../access";
import { LineJobs, useKistiFor } from "../service/SaleActions";
import { CreditNoteView, ReceiptView, cashierName, sellerName, tenderLabel, usePrintReceipt } from "./Receipt";
import SalesTable, { itemsOf } from "./SalesTable";
import ServerSalesList from "./ServerSalesList";
import TaxInvoice from "./TaxInvoice";
import { SALE_STATUS, SaleStatusBadge, TenderChip } from "./shared";

/** What was different when a sale made without a connection reached the server. */
const FLAG: Record<SaleFlag, { en: string; bn: string }> = {
  stock: { en: "There was less stock than was sold: count these items.", bn: "যত বিক্রি হয়েছে স্টকে তত ছিল না: পণ্যগুলো গুনে দেখুন।" },
  price: { en: "A price or tax rate had changed before it arrived.", bn: "পৌঁছানোর আগেই দাম বা করের হার বদলেছিল।" },
  approval: { en: "It had a discount or price that needs a manager's approval.", bn: "এতে এমন ছাড় বা দাম আছে যার জন্য ম্যানেজারের অনুমোদন লাগে।" },
  serial: { en: "A serial number had already been sold or moved.", bn: "একটি সিরিয়াল নম্বর আগেই বিক্রি বা স্থানান্তর হয়েছিল।" },
  session: { en: "Its cash session was already closed, so it isn't in that session's figures.", bn: "এর ক্যাশ সেশন আগেই বন্ধ হয়েছিল, তাই ওই সেশনের হিসাবে নেই।" },
  credit_limit: { en: "The customer's khata went over their credit limit.", bn: "গ্রাহকের খাতা বাকির সীমা ছাড়িয়ে গেছে।" },
};

export default function SalesModule({ sub }: { sub: string[] }) {
  return sub[0] ? <InvoiceDetail key={sub[0]} id={sub[0]} /> : shopConnected ? <ServerSalesList /> : <SalesList />;
}

type Range = "today" | "7d" | "30d" | "all";
const DAY = 86400000;

// ── list ────────────────────────────────────────────────────────────────────────
function SalesList() {
  const { tr, bn, money, num } = useLocale();
  const { branchId, branches } = useMerchantNav();
  const allSales = useShop(d => d.sales);
  const members = useShop(d => d.members);
  const staffDb = { members };
  const canSee = useCan();
  const { member: me } = useActor();
  // cashiers see their own sales only (sales.view_all)
  const mine = !canSee("sales.view_all");
  const sales = useMemo(() => (mine ? allSales.filter(s => s.cashierId === me.id) : allSales), [allSales, mine, me.id]);
  const returns = useShop(d => d.returns);
  const customers = useShop(d => d.customers);
  const [range, setRange] = useState<Range>("30d");
  const [status, setStatus] = useState("all");
  const [method, setMethod] = useState("all");
  const [cashier, setCashier] = useState("all");
  const [q, setQ] = useState("");

  const custOf = (id?: string | null) => customers.find(c => c.id === id);
  const custName = (id?: string | null) => { const c = custOf(id); return c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : tr("Walk-in", "সাধারণ গ্রাহক"); };
  const cashiers = useMemo(() => [...new Set(sales.map(s => s.cashierId))], [sales]);
  const methods = useMemo(() => [...new Set(sales.flatMap(s => s.payments.map(p => p.method)))], [sales]);

  const rows = useMemo(() => {
    const now = mockNow();
    const from = range === "today" ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() : range === "7d" ? now.getTime() - 7 * DAY : range === "30d" ? now.getTime() - 30 * DAY : 0;
    const s = toAsciiDigits(q).trim().toLowerCase();
    const digits = s.replace(/\D/g, "");
    return sales
      .filter(x => new Date(x.createdAt).getTime() >= from)
      .filter(x => branchId === "all" || x.branchId === branchId)
      .filter(x => status === "all" || x.status === status)
      .filter(x => method === "all" || x.payments.some(p => p.method === method))
      .filter(x => cashier === "all" || x.cashierId === cashier)
      .filter(x => {
        if (!s) return true;
        if (x.invoiceNo.toLowerCase().includes(s)) return true;
        const c = custOf(x.customerId);
        if (!c) return false;
        return `${c.nameEn} ${c.nameBn ?? ""}`.toLowerCase().includes(s) || (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits));
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sales, customers, range, branchId, status, method, cashier, q]);

  const ids = new Set(rows.map(r => r.id));
  const live = rows.filter(r => r.status !== "void");
  const gross = live.reduce((s, r) => s + r.total, 0);
  const returned = returns.filter(r => ids.has(r.saleId)).reduce((s, r) => s + r.total, 0);
  const net = gross - returned;
  const avg = live.length ? Math.round(gross / live.length / 100) * 100 : 0;

  const onExport = async (format: "csv" | "pdf" | "xlsx") => {
    const table: ReportTable = {
      title: "Sales",
      subtitle: `${{ today: "Today", "7d": "Last 7 days", "30d": "Last 30 days", all: "All time" }[range]} · ${branchId === "all" ? "All branches" : branches.find(b => b.id === branchId)?.nameEn ?? ""}`,
      columns: [{ header: "Invoice" }, { header: "Date" }, { header: "Customer" }, { header: "Cashier" }, { header: "Items", align: "right" }, { header: "Payment" }, { header: "Status" }, { header: "Total", align: "right", money: true }],
      rows: rows.map(r => [r.invoiceNo, new Date(r.createdAt).toLocaleString("en-GB"), custOf(r.customerId)?.nameEn ?? "Walk-in", cashierName(r.cashierId, staffDb), itemsOf(r), r.payments.map(p => tenderLabel(p.method, false)).join(" + "), SALE_STATUS[r.status].en, r.total]),
      totals: ["Total", "", "", "", "", "", "", gross],
      summary: [["Invoices", String(rows.length)], ["Gross", `Tk ${(gross / 100).toFixed(2)}`], ["Returns", `Tk ${(returned / 100).toFixed(2)}`], ["Net", `Tk ${(net / 100).toFixed(2)}`]],
    };
    await exportTables(format, `sales-${range}`, [table], { kicker: "Sales", landscape: true, now: mockNow() });
  };

  return (
    <Page title={tr("Sales", "বিক্রি")} subtitle={tr("Every invoice, with returns, exchanges and voids.", "সব চালান: ফেরত, এক্সচেঞ্জ ও বাতিলসহ।")}
      actions={<ExportMenu onExport={onExport} disabled={!rows.length} />}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label={tr("Invoices", "চালান")} value={num(rows.length)} />
        <StatCard label={tr("Gross", "মোট বিক্রি")} value={money(gross)} />
        <StatCard label={tr("Returns", "ফেরত")} value={money(returned)} />
        <StatCard label={tr("Net", "নিট")} value={money(net)} />
        <div className="col-span-2 lg:col-span-1"><StatCard label={tr("Average ticket", "গড় বিল")} value={money(avg)} /></div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl<Range> size="sm" value={range} onChange={setRange} options={[
          { value: "today", label: tr("Today", "আজ") }, { value: "7d", label: tr("7 days", "৭ দিন") }, { value: "30d", label: tr("30 days", "৩০ দিন") }, { value: "all", label: tr("All", "সব") },
        ]} />
        <SearchBox value={q} onChange={setQ} placeholder={tr("Invoice, customer or phone", "চালান, গ্রাহক বা ফোন")} />
        <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto">
          <FilterSelect label={tr("Status", "অবস্থা")} value={status} onChange={setStatus} options={[{ value: "all", label: tr("All statuses", "সব অবস্থা") }, ...(Object.keys(SALE_STATUS) as SaleStatus[]).map(k => ({ value: k, label: tr(SALE_STATUS[k].en, SALE_STATUS[k].bn) }))]} />
          <FilterSelect label={tr("Payment", "পেমেন্ট")} value={method} onChange={setMethod} options={[{ value: "all", label: tr("All payments", "সব পেমেন্ট") }, ...methods.map(m => ({ value: m, label: tenderLabel(m, bn) }))]} />
          <FilterSelect label={tr("Cashier", "ক্যাশিয়ার")} value={cashier} onChange={setCashier} options={[{ value: "all", label: tr("All cashiers", "সব ক্যাশিয়ার") }, ...cashiers.map(c => ({ value: c, label: cashierName(c, staffDb) }))]} />
        </div>
      </div>

      <SalesTable rows={rows} customerName={r => custName(r.customerId)} />
    </Page>
  );
}

// ── invoice detail ──────────────────────────────────────────────────────────────
function InvoiceDetail({ id }: { id: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const qtyText = useQtyText();
  const { go } = useMerchantNav();
  const { tenant, can } = useEntitlement();
  const writable = useWritable();
  const db = useShop(d => d);
  const actions = useTillActions();
  const toast = useToast();
  const canDo = useCan();
  const { member: actor } = useActor();
  const printReceipt = usePrintReceipt();
  const [width, setWidth] = useState<58 | 80>(db.settings.receipt.width);
  const [returnOpen, setReturnOpen] = useState(false);
  const kistiFor = useKistiFor();
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [pinOpen, setPinOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const { sale, returns: rets, customer, exchangeFrom, exchangeSales: exchangeTo, loading, error } = useSale(id);
  if (!sale && (loading || error)) {
    return (
      <Page title={tr("Invoice", "চালান")} back={{ label: tr("Sales", "বিক্রি"), to: "sales" }}>
        {error ? <ErrorState message={error} onRetry={() => go("sales")} /> : <Skeleton className="h-64 w-full" />}
      </Page>
    );
  }
  if (!sale) {
    return (
      <Page title={tr("Invoice not found", "চালান পাওয়া যায়নি")} back={{ label: tr("Sales", "বিক্রি"), to: "sales" }}>
        <EmptyState icon="receipt" title={tr("This invoice does not exist", "এই চালান নেই")} action={<Button onClick={() => go("sales")}>{tr("Back to sales", "বিক্রিতে ফিরুন")}</Button>} />
      </Page>
    );
  }
  const branch = [...tenant.branches, ...(tenant.closedBranches ?? [])].find(b => b.id === sale.branchId);
  const canReturn = writable && !sale.pending && (!shopConnected || canDo("pos.create")) && can("pos.returns") && (sale.status === "completed" || sale.status === "partially_returned");
  // void: roles with sales.void do it themselves; anyone else needs an approver's PIN (pos.manager_pin)
  const needPin = !canDo("sales.void");
  // the new invoice of an exchange is tied to its return: it can't be voided on its own
  const canVoid = writable && !sale.pending && !(shopConnected && (sale.exchangeOf || sale.orderId)) && sale.status === "completed" && rets.length === 0 && (!needPin || can("pos.manager_pin"));
  const receiptProps = { sale, db, settings: db.settings, branchName: branchLabel(branch, bn), cashier: sellerName(sale, db) };

  const doVoid = async (approver: string, approval?: Approved) => {
    setBusy(true);
    try {
      await actions.voidSale({ saleId: sale.id, reason: voidReason.trim(), sessionId: drawerSession(db, sale.branchId)?.id ?? null, approvals: approval ? [approval] : [], approvedBy: approver });
      toast(tr("Invoice {n} voided", "চালান {n} বাতিল হয়েছে", { n: sale.invoiceNo }));
      setVoidOpen(false);
      setVoidReason("");
    } catch (e) {
      if (e instanceof ApiError && e.code === "approval_required") { setVoidOpen(false); setPinOpen(true); }
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };
  const looked = async () => {
    setBusy(true);
    try { await actions.review(sale.id); toast(tr("Marked as checked", "দেখা হয়েছে")); } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  const share = async () => {
    const url = window.location.href;
    try { await navigator.clipboard.writeText(url); toast(tr("Link copied", "লিংক কপি হয়েছে")); } catch { toast(url, "info"); }
  };
  const printA4 = async () => {
    let { db } = receiptProps;
    if (shopConnected && sale.customerId) {
      // the form wants the buyer's BIN and address, which lists don't carry; the invoice prints without them when they can't be read
      const full = await shopApi<CustomerDetail>(tenant, "GET", `/customers/${sale.customerId}`).catch(() => null);
      if (full) db = { ...db, customers: [{ ...toCustomer(tenant.id, full), addresses: full.addresses }] };
    }
    printNode(<TaxInvoice {...receiptProps} db={db} />, "A4", "12mm");
  };

  return (
    <Page
      title={sale.invoiceNo}
      back={{ label: tr("Sales", "বিক্রি"), to: "sales" }}
      subtitle={<span className="inline-flex flex-wrap items-center gap-2">{date(sale.createdAt, true)} · {branchLabel(branch, bn)} {sale.pending ? <StatusBadge tone="warning">{tr("Waiting to send", "পাঠানো বাকি")}</StatusBadge> : <SaleStatusBadge status={sale.status} />}</span>}
      actions={<>
        <Button variant="secondary" icon="printer" onClick={() => printReceipt(sale, { copy: true, width })}>{tr("Reprint", "আবার প্রিন্ট")}</Button>
        {!sale.pending && <Button variant="secondary" icon="receipt" onClick={() => void printA4()}>{tr("A4 tax invoice", "A4 ট্যাক্স চালান")}</Button>}
        {!shopConnected && <Button variant="secondary" icon="send" onClick={share}>{tr("Share", "শেয়ার")}</Button>}
        {kistiFor(sale) && <Button variant="secondary" icon="calendar" onClick={() => go(`kisti/new/${sale.id}`)}>{tr("Kisti", "কিস্তি")}</Button>}
        {writable && can("pos.returns") && canReturn && <Button icon="undo" onClick={() => setReturnOpen(true)}>{tr("Return / exchange", "ফেরত / এক্সচেঞ্জ")}</Button>}
        {writable && !can("pos.returns") && <PlanNote>{tr("Returns need a higher plan", "ফেরতের জন্য উচ্চতর প্ল্যান লাগবে")}</PlanNote>}
        {canVoid && <Button variant="danger" icon="x" onClick={() => setVoidOpen(true)}>{tr("Void", "বাতিল")}</Button>}
      </>}
    >
      {sale.status === "void" && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-800">
          <b>{tr("Voided", "বাতিল")}</b>{sale.voidedAt ? ` · ${date(sale.voidedAt, true)}` : ""} · {sale.voidReason}{sale.approvedBy ? ` · ${tr("approved by", "অনুমোদন")} ${sale.approvedBy}` : ""}
        </div>
      )}
      {sale.pending && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">
          {tr("Sold without a connection: it waits on this device and gets its invoice number when it is sent. It can be returned or voided after that.", "সংযোগ ছাড়া বিক্রি: এই ডিভাইসে রাখা আছে, পাঠানো হলে চালান নম্বর পাবে। তারপর ফেরত বা বাতিল করা যাবে।")}
        </div>
      )}
      {!!sale.flags?.length && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">
          <div><b>{tr("Sold without a connection. Please check:", "সংযোগ ছাড়া বিক্রি হয়েছে। দেখে নিন:")}</b><ul className="mt-1 list-disc pl-5">{sale.flags.map(f => <li key={f}>{tr(FLAG[f].en, FLAG[f].bn)}</li>)}</ul></div>
          {writable && canDo("sales.void") && <Button size="sm" variant="secondary" icon="check" loading={busy} onClick={() => void looked()}>{tr("I checked it", "দেখেছি")}</Button>}
        </div>
      )}
      {(exchangeFrom || exchangeTo.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-[13.5px]">
          <span className="font-semibold">{tr("Exchange", "এক্সচেঞ্জ")}:</span>
          {exchangeFrom && <button onClick={() => go(`sales/${exchangeFrom.id}`)} className="font-mono font-semibold underline underline-offset-2">{tr("from", "আগের")} {exchangeFrom.invoiceNo}</button>}
          {exchangeTo.map(s => <button key={s.id} onClick={() => go(`sales/${s.id}`)} className="font-mono font-semibold underline underline-offset-2">{tr("new invoice", "নতুন চালান")} {s.invoiceNo}</button>)}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card title={tr("Items", "পণ্য")} pad={false}>
            <ul className="divide-y divide-neutral-100">
              {sale.lines.map((l, i) => {
                const p = db.products.find(x => x.id === l.productId);
                const serials = lineSerials(db, l).map(s => s.serial).filter(Boolean);
                const batches = (l.batchAllocations ?? []).map(a => ({ a, b: db.batches.find(b => b.id === a.batchId) }));
                return (
                  <li key={i} className="px-4 py-3 sm:px-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-black">{p ? productName(db, p, bn) : l.nameSnapshot}</div>
                        <div className="mt-0.5 text-[12.5px] text-neutral-500">
                          {qtyText(l)} × {money(l.pack?.price ?? l.unitPrice)}
                          {l.discount + l.cartDiscount > 0 && <> · {tr("discount", "ছাড়")} {money(l.discount + l.cartDiscount)}</>}
                          {l.vatAmount > 0 && <> · {tr("VAT", "ভ্যাট")} {num(l.vatRate)}% {money(l.vatAmount)}</>}
                          {l.sdAmount > 0 && <> · SD {money(l.sdAmount)}</>}
                        </div>
                        {serials.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{serials.map(s => <span key={s} className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] text-neutral-700">{s}</span>)}</div>}
                        {batches.length > 0 && <div className="mt-1 text-[12px] text-neutral-600">{batches.map(({ a, b }) => `${tr("Batch", "ব্যাচ")} ${b?.batchNo ?? a.batchNo ?? "—"} (${num(a.qty)})${b?.expiryDate ? ` · ${tr("exp", "মেয়াদ")} ${date(b.expiryDate)}` : ""}`).join(" · ")}</div>}
                        {(l.returnedQty ?? 0) > 0 && <div className="mt-1 text-[12px] font-semibold text-amber-700">{tr("Returned", "ফেরত")}: {num(l.returnedQty ?? 0)}</div>}
                        <LineJobs sale={sale} line={l} index={i} />
                      </div>
                      <div className="shrink-0 text-right text-[14px] font-semibold tabular-nums">{money(l.total)}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="space-y-1 border-t border-neutral-200 px-4 py-3 text-[13.5px] sm:px-5">
              <Row a={tr("Subtotal", "সাবটোটাল")} b={money(sale.subtotal)} />
              {sale.discountTotal > 0 && <Row a={tr("Discount", "ছাড়")} b={`-${money(sale.discountTotal)}`} />}
              {sale.sdTotal > 0 && <Row a={tr("Supplementary duty", "সম্পূরক শুল্ক")} b={money(sale.sdTotal)} />}
              {sale.vatTotal > 0 && <Row a={tr("VAT", "ভ্যাট")} b={money(sale.vatTotal)} />}
              {!!sale.deliveryCharge && <Row a={tr("Delivery charge", "ডেলিভারি চার্জ")} b={money(sale.deliveryCharge)} />}
              {sale.rounding !== 0 && <Row a={tr("Rounding", "রাউন্ডিং")} b={money(sale.rounding)} />}
              <Row a={tr("Total", "মোট")} b={money(sale.total)} strong />
            </div>
          </Card>

          <Card title={tr("Payments", "পেমেন্ট")}>
            <ul className="space-y-2">
              {sale.payments.map((p, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
                  <span className="flex flex-wrap items-center gap-2"><TenderChip method={p.method} />{p.trxId && <span className="font-mono text-[12px] text-neutral-500">TrxID {p.trxId}</span>}</span>
                  <span className="text-right tabular-nums">
                    <b>{money(p.amount)}</b>
                    {p.tendered ? <span className="block text-[12px] text-neutral-500">{tr("tendered", "প্রদত্ত")} {money(p.tendered)} · {tr("change", "ফেরত")} {money(p.change ?? 0)}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          </Card>

          {shopConnected && !sale.pending && <SaleChallans saleId={sale.id} open={sale.status !== "void" && sale.status !== "returned"} />}

          {rets.length > 0 && (
            <Card title={tr("Returns and credit notes", "ফেরত ও ক্রেডিট নোট")} pad={false}>
              <ul className="divide-y divide-neutral-100">
                {rets.map(r => (
                  <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 sm:px-5">
                    <div className="min-w-0">
                      <div className="font-mono text-[13px] font-semibold">{r.number}</div>
                      <div className="text-[12.5px] text-neutral-500">{date(r.at, true)} · {r.reason}{r.approvedBy ? ` · ${tr("approved by", "অনুমোদন")} ${r.approvedBy}` : ""}</div>
                      <div className="mt-1 text-[12.5px] text-neutral-700">{r.lines.map(l => `${db.products.some(p => p.id === l.productId) ? productName(db, db.products.find(p => p.id === l.productId), bn) : sale.lines.find(x => x.productId === l.productId)?.nameSnapshot ?? ""} × ${num(l.qty)}${l.restock ? "" : ` (${tr("defective", "ত্রুটিপূর্ণ")})`}`).join(", ")}</div>
                      <div className="mt-1 flex flex-wrap gap-1">{r.refunds.map((f, i) => <span key={i} className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11.5px] font-semibold">{tenderLabel(f.method, bn)} {money(f.amount)}</span>)}</div>
                      {r.exchangeSaleId && <button onClick={() => go(`sales/${r.exchangeSaleId}`)} className="mt-1 text-[12.5px] font-semibold underline underline-offset-2">{tr("Exchange invoice", "এক্সচেঞ্জ চালান")} {(exchangeTo.find(s => s.id === r.exchangeSaleId) ?? db.sales.find(s => s.id === r.exchangeSaleId))?.invoiceNo}</button>}
                    </div>
                    <div className="flex items-center gap-2">
                      <b className="tabular-nums">{money(r.total)}</b>
                      <Button size="sm" variant="ghost" icon="printer" aria-label={tr("Print credit note", "ক্রেডিট নোট প্রিন্ট")}
                        onClick={() => printNode(<CreditNoteView ret={r} sale={sale} settings={db.settings} db={db} />, `${db.settings.receipt.width}mm auto`)} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <Card title={tr("Details", "বিস্তারিত")}>
            <div className="divide-y divide-neutral-100">
              <KV k={tr("Customer", "গ্রাহক")} v={customer ? <span>{bn && customer.nameBn ? customer.nameBn : customer.nameEn}<span className="block text-[12px] font-normal text-neutral-500">{customer.phone}</span></span> : sale.customerName || tr("Walk-in", "সাধারণ গ্রাহক")} />
              <KV k={tr("Cashier", "ক্যাশিয়ার")} v={sellerName(sale, db)} />
              <KV k={tr("Branch", "শাখা")} v={branchLabel(branch, bn)} />
              <KV k={tr("Register", "রেজিস্টার")} v={tenant.registers.find(r => r.id === sale.registerId)?.name ?? (sale.registerId === "online" ? tr("Online order", "অনলাইন অর্ডার") : sale.registerId)} />
              {sale.receiptNo && sale.receiptNo !== sale.invoiceNo && <KV k={tr("Offline receipt", "অফলাইন রসিদ")} v={<span className="font-mono">{sale.receiptNo}</span>} />}
              {sale.approvedBy && sale.status !== "void" && <KV k={tr("Approved by", "অনুমোদন")} v={sale.approvedBy} />}
              {sale.note && <KV k={tr("Note", "নোট")} v={sale.note} />}
            </div>
          </Card>
          <Card title={tr("Receipt", "রসিদ")} actions={<SegmentedControl<"58" | "80"> size="sm" value={String(width) as "58" | "80"} onChange={v => setWidth(Number(v) as 58 | 80)} options={[{ value: "58", label: "58 mm" }, { value: "80", label: "80 mm" }]} />}>
            <div className="flex justify-center overflow-x-auto rounded-xl bg-neutral-100 p-3">
              <div className="shadow-sm"><ReceiptView {...receiptProps} width={width} /></div>
            </div>
          </Card>
        </div>
      </div>

      <ReturnFlow open={returnOpen} onClose={() => setReturnOpen(false)} saleId={sale.id} />

      <Dialog open={voidOpen} onClose={() => setVoidOpen(false)} title={tr("Void {n}", "{n} বাতিল", { n: sale.invoiceNo })} size="sm"
        footer={<div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setVoidOpen(false)}>{tr("Cancel", "বাতিল")}</Button>
          <Button variant="danger" loading={busy} disabled={voidReason.trim().length < 5} onClick={() => { if (needPin) { setVoidOpen(false); setPinOpen(true); } else void doVoid(actor.name); }}>{needPin ? tr("Continue to PIN", "পিনে যান") : tr("Void invoice", "চালান বাতিল")}</Button>
        </div>}>
        <div className="space-y-3">
          <p className="text-[13.5px] text-neutral-600">{shopConnected ? tr("The stock and serial numbers go back, and the money is given back the way it was paid. The invoice number stays in the books as void.", "স্টক ও সিরিয়াল ফেরত যাবে, টাকা যেভাবে দেওয়া হয়েছে সেভাবে ফেরত যাবে। চালান নম্বরটি বাতিল হিসেবে থাকবে।") : tr("Stock goes back, serials return to stock and any khata due is reversed. The invoice number stays in the books as void.", "স্টক ফেরত যাবে, সিরিয়াল স্টকে ফিরবে, বাকি মুছে যাবে। চালান নম্বরটি বাতিল হিসেবে থাকবে।")}</p>
          <label className="block">
            <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Reason", "কারণ")}</span>
            <textarea data-autofocus rows={3} value={voidReason} onChange={e => setVoidReason(e.target.value)} className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-[14px] focus:border-black focus:outline-none" placeholder={tr("At least 5 characters", "অন্তত ৫ অক্ষর")} />
          </label>
        </div>
      </Dialog>
      <PinDialog open={pinOpen} onClose={() => setPinOpen(false)} reason={tr("Void invoice {n} ({a})", "চালান {n} বাতিল ({a})", { n: sale.invoiceNo, a: money(sale.total) })} permission="sales.void" onApprove={(by, a) => void doVoid(by, a)} />
    </Page>
  );
}

function Row({ a, b, strong }: { a: string; b: string; strong?: boolean }) {
  return <div className={`flex justify-between gap-3 ${strong ? "pt-1 text-[16px] font-bold text-black" : "text-neutral-600"}`}><span>{a}</span><span className="tabular-nums">{b}</span></div>;
}
