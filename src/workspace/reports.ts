// Billing reports (pure): each returns a ReportTable that export.ts turns into CSV or PDF.
import type { InvoiceView, PaymentView } from "@devengine/contracts/billing";
import type { MockDb, PlatformInvoice, PlatformPayment } from "../data/types";
import { tk, type InvoiceDoc, type ReportTable } from "./export";
import { tenantMrr } from "./logic";

export type PeriodKey = "this_month" | "last_month" | "3m" | "6m" | "ytd" | "all";
export const PERIODS: { value: PeriodKey; label: string }[] = [
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "3m", label: "Last 3 months" },
  { value: "6m", label: "Last 6 months" },
  { value: "ytd", label: "This year" },
  { value: "all", label: "All time" },
];
export type Period = { key: PeriodKey; from: Date | null; to: Date; label: string };

const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const iso = (s: string | null | undefined) => (s ? s.slice(0, 10) : "");

export function periodRange(key: PeriodKey, now: Date): Period {
  const y = now.getFullYear();
  const m = now.getMonth();
  const end = new Date(now.getTime() + 1);
  const r = (from: Date | null, to: Date): Period => ({ key, from, to, label: from ? `${day(from)} – ${day(new Date(to.getTime() - 1))}` : `All time to ${day(now)}` });
  switch (key) {
    case "this_month": return r(new Date(y, m, 1), end);
    case "last_month": return r(new Date(y, m - 1, 1), new Date(y, m, 1));
    case "3m": return r(new Date(y, m - 2, 1), end);
    case "6m": return r(new Date(y, m - 5, 1), end);
    case "ytd": return r(new Date(y, 0, 1), end);
    default: return r(null, end);
  }
}
export const inPeriod = (at: string | null | undefined, p: Period) => !!at && (!p.from || new Date(at) >= p.from) && new Date(at) < p.to;

type Db = Pick<MockDb, "tenants" | "plans" | "planVersions" | "addons" | "platform">;
const shopName = (db: Db, id: string) => db.tenants.find(t => t.id === id)?.name ?? id;
const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
const BILLED = (i: PlatformInvoice) => i.status !== "draft" && i.status !== "void";
export const METHOD: Record<PlatformPayment["method"], string> = { bkash: "bKash", nagad: "Nagad", rocket: "Rocket", card: "Card", sslcommerz: "Card (SSLCommerz)", bank: "Bank transfer", cash: "Cash", credit: "Account credit" };

/** Day an invoice counts for: when it was issued (the prototype keeps only the start of its period). */
const issued = (i: PlatformInvoice) => i.issuedAt ?? i.periodStart;
/** Money that came in. Credit a shop used was counted on the day it was paid in. */
export const cashIn = (p: PlatformPayment) => p.status === "succeeded" && p.method !== "credit";
export const cashBack = (p: PlatformPayment) => p.status === "refunded" && p.method !== "credit";

/** Months (first-of-month) covered by a period; "all" starts at the earliest invoice or payment. */
function monthsOf(db: Db, p: Period, now: Date): Date[] {
  const first = p.from ?? [...db.platform.invoices.map(issued), ...db.platform.payments.map(x => x.at)].map(s => new Date(s)).reduce((a, b) => (b < a ? b : a), now);
  const out: Date[] = [];
  for (let d = new Date(first.getFullYear(), first.getMonth(), 1); d < p.to && out.length < 120; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) out.push(d);
  return out;
}

// 1 ── revenue summary ───────────────────────────────────────────────────────────
export function revenueReport(db: Db, p: Period, now: Date): ReportTable {
  const months = monthsOf(db, p, now);
  const rows = months.map(m => {
    const mp: Period = { ...p, from: m, to: new Date(Math.min(new Date(m.getFullYear(), m.getMonth() + 1, 1).getTime(), p.to.getTime())) };
    const inv = db.platform.invoices.filter(i => BILLED(i) && inPeriod(issued(i), mp));
    const pay = db.platform.payments.filter(x => inPeriod(x.at, mp));
    return [
      m.toLocaleString("en-GB", { month: "short", year: "numeric" }),
      inv.length,
      sum(inv, i => i.subtotal),
      sum(inv, i => i.discount),
      sum(inv, i => i.vat),
      sum(inv, i => i.total),
      sum(pay.filter(cashIn), x => x.amount),
      sum(pay.filter(cashBack), x => -x.amount),
    ];
  });
  const col = (j: number) => sum(rows, r => r[j] as number);
  const invoiced = col(5);
  const collected = col(6) - col(7);
  const mrr = sum(db.tenants, t => tenantMrr(t, db));
  return {
    title: "Revenue summary",
    subtitle: p.label,
    summary: [["Invoiced", tk(invoiced, 0)], ["Net collected", tk(collected, 0)], ["Collection rate", invoiced ? `${Math.round((collected / invoiced) * 100)}%` : "-"], ["MRR today", tk(mrr, 0)]],
    columns: [{ header: "Month" }, { header: "Invoices", align: "right" }, { header: "Subtotal", money: true }, { header: "Discounts", money: true }, { header: "VAT", money: true }, { header: "Invoiced", money: true }, { header: "Collected", money: true }, { header: "Refunded", money: true }],
    rows,
    totals: ["Total", col(1), col(2), col(3), col(4), col(5), col(6), col(7)],
    note: "Invoiced counts every invoice by the day it was issued (voided ones left out). Collected and refunded count by payment date; credit that shops used counted when it was paid in.",
  };
}

// 2 ── invoice register ──────────────────────────────────────────────────────────
export function invoiceRegister(db: Db, p: Period, invoices = db.platform.invoices.filter(i => inPeriod(issued(i), p))): ReportTable {
  const list = [...invoices].sort((a, b) => issued(a).localeCompare(issued(b)) || a.number.localeCompare(b.number));
  const billed = list.filter(BILLED);
  return {
    title: "Invoice register",
    subtitle: p.label,
    summary: [["Invoices", String(list.length)], ["Billed total", tk(sum(billed, i => i.total), 0)], ["Paid", String(list.filter(i => i.status === "paid").length)], ["Open", String(list.filter(i => i.status === "open").length)]],
    columns: [{ header: "Invoice" }, { header: "Shop" }, { header: "Issued" }, { header: "Due" }, { header: "Subtotal", money: true }, { header: "Discount", money: true }, { header: "VAT", money: true }, { header: "Total", money: true }, { header: "Status" }, { header: "Paid on" }],
    rows: list.map(i => [i.number, shopName(db, i.tenantId), iso(issued(i)), iso(i.dueAt), i.subtotal, i.discount, i.vat, i.total, i.status, iso(i.paidAt)]),
    totals: ["Total (billed)", `${billed.length} invoices`, "", "", sum(billed, i => i.subtotal), sum(billed, i => i.discount), sum(billed, i => i.vat), sum(billed, i => i.total), "", ""],
  };
}

// 3 ── payments / collections ────────────────────────────────────────────────────
export function paymentsReport(db: Db, p: Period, payments = db.platform.payments.filter(x => inPeriod(x.at, p))): ReportTable {
  const list = [...payments].sort((a, b) => a.at.localeCompare(b.at));
  const ok = list.filter(cashIn);
  const byMethod = Object.entries(ok.reduce<Record<string, number>>((a, x) => ({ ...a, [METHOD[x.method]]: (a[METHOD[x.method]] ?? 0) + x.amount }), {})).sort((a, b) => b[1] - a[1]);
  return {
    title: "Payments & collections",
    subtitle: p.label,
    summary: [["Collected", tk(sum(ok, x => x.amount), 0)], ["Payments", String(ok.length)], ["Failed", String(list.filter(x => x.status === "failed").length)], ["Top method", byMethod[0] ? byMethod[0][0] : "-"]],
    columns: [{ header: "Date" }, { header: "Shop" }, { header: "Method" }, { header: "Reference" }, { header: "Invoice" }, { header: "Status" }, { header: "Amount", money: true }],
    rows: list.map(x => [iso(x.at), shopName(db, x.tenantId), METHOD[x.method], x.ref, db.platform.invoices.find(i => i.id === x.invoiceId)?.number ?? (x.invoiceId ? x.invoiceId : "Credit"), x.method === "credit" ? "from credit" : x.status, x.amount]),
    totals: ["Total received", "", "", "", "", `${ok.length}`, sum(ok, x => x.amount)],
    note: byMethod.length ? `By method: ${byMethod.map(([k, v]) => `${k} ${tk(v, 0)}`).join(" · ")}` : undefined,
  };
}

// 4 ── outstanding / aging ───────────────────────────────────────────────────────
export const AGING = ["Not yet due", "1–30 days", "31–60 days", "61–90 days", "90+ days"] as const;
export function agingBucket(dueAt: string, now: Date): number {
  const days = Math.floor((now.getTime() - new Date(dueAt).getTime()) / 86400000);
  return days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4;
}
export function agingReport(db: Db, now: Date): ReportTable {
  const open = db.platform.invoices.filter(i => i.status === "open").sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const byShop = new Map<string, number[]>();
  open.forEach(i => {
    const row = byShop.get(i.tenantId) ?? [0, 0, 0, 0, 0];
    row[agingBucket(i.dueAt, now)] += i.total;
    byShop.set(i.tenantId, row);
  });
  const rows = [...byShop.entries()].map(([id, b]) => {
    const t = db.tenants.find(x => x.id === id);
    return [t?.name ?? id, (t?.status ?? "").replace("_", " "), t?.ownerPhone ?? "", ...b, sum(b, x => x)];
  }).sort((a, b) => (b[8] as number) - (a[8] as number));
  const totals = [0, 1, 2, 3, 4].map(k => sum(rows, r => r[3 + k] as number));
  const all = sum(totals, x => x);
  const overdue = all - totals[0];
  return {
    title: "Outstanding & aging",
    subtitle: `Open invoices as of ${day(now)}`,
    summary: [["Outstanding", tk(all, 0)], ["Overdue", tk(overdue, 0)], ["Shops owing", String(rows.length)], ["Over 60 days", tk(totals[3] + totals[4], 0)]],
    columns: [{ header: "Shop" }, { header: "Status" }, { header: "Phone" }, ...AGING.map(h => ({ header: h, money: true })), { header: "Total", money: true }],
    rows,
    totals: ["Total", "", "", ...totals, all],
    note: "Days are counted past each invoice's due date. Shops move to restricted and then suspended per the dunning and lifecycle settings.",
  };
}

// 5 ── VAT (Mushak) ──────────────────────────────────────────────────────────────
export function vatReport(db: Db, p: Period): ReportTable {
  const tax = db.platform.settings.tax;
  const list = db.platform.invoices.filter(i => (i.status === "paid" || (i.status === "refunded" && !!i.closedAt)) && inPeriod(i.paidAt ?? i.periodStart, p)).sort((a, b) => (a.paidAt ?? "").localeCompare(b.paidAt ?? ""));
  const refunded = db.platform.invoices.filter(i => i.status === "refunded" && inPeriod(i.closedAt ?? i.paidAt ?? i.periodStart, p));
  const taxable = (i: PlatformInvoice) => i.subtotal - i.discount;
  return {
    title: "VAT report (Mushak)",
    subtitle: `${p.label} · Platform BIN ${tax.bin} · VAT ${tax.vatPct}%`,
    summary: [["Taxable value", tk(sum(list, taxable), 0)], ["Output VAT", tk(sum(list, i => i.vat), 0)], ["Invoices", String(list.length)], ["VAT on refunds", tk(sum(refunded, i => i.vat), 0)]],
    columns: [{ header: "Paid on" }, { header: "Invoice" }, { header: "Shop" }, { header: "Taxable value", money: true }, { header: `VAT ${tax.vatPct}%`, money: true }, { header: "Total", money: true }],
    rows: list.map(i => [iso(i.paidAt), i.number, shopName(db, i.tenantId), taxable(i), i.vat, i.total]),
    totals: ["Total", `${list.length} invoices`, "", sum(list, taxable), sum(list, i => i.vat), sum(list, i => i.total)],
    note: "Output VAT on subscription invoices paid in the period, for the Mushak-9.1 monthly return. Refunded invoices are listed in the summary for the adjustment line (Mushak-6.7 credit notes).",
  };
}

// 6 ── MRR by plan ───────────────────────────────────────────────────────────────
export function mrrByPlanReport(db: Db, now: Date): ReportTable {
  const rows = db.plans.map(plan => {
    const shops = db.tenants.filter(t => db.planVersions.find(v => v.id === t.planVersionId)?.planId === plan.id);
    const paying = shops.filter(t => tenantMrr(t, db) > 0);
    const mrr = sum(shops, t => tenantMrr(t, db));
    return { plan, shops: shops.length, paying: paying.length, trial: shops.filter(t => t.status === "trialing").length, yearly: paying.filter(t => t.billingCycle === "year").length, mrr };
  }).filter(r => r.shops > 0);
  const total = sum(rows, r => r.mrr);
  return {
    title: "MRR by plan",
    subtitle: `Snapshot as of ${day(now)}`,
    summary: [["MRR", tk(total, 0)], ["ARR", tk(total * 12, 0)], ["Paying shops", String(sum(rows, r => r.paying))], ["ARPA", tk(sum(rows, r => r.paying) ? Math.round(total / sum(rows, r => r.paying)) : 0, 0)]],
    columns: [{ header: "Plan" }, { header: "Shops", align: "right" }, { header: "Paying", align: "right" }, { header: "On trial", align: "right" }, { header: "Yearly", align: "right" }, { header: "MRR", money: true }, { header: "ARR", money: true }, { header: "Share", align: "right" }],
    rows: rows.sort((a, b) => b.mrr - a.mrr).map(r => [r.plan.nameEn, r.shops, r.paying, r.trial, r.yearly, r.mrr, r.mrr * 12, total ? `${((r.mrr / total) * 100).toFixed(1)}%` : "0%"]),
    totals: ["Total", sum(rows, r => r.shops), sum(rows, r => r.paying), sum(rows, r => r.trial), sum(rows, r => r.yearly), total, total * 12, "100%"],
    note: "MRR includes recurring add-ons; yearly plans and add-ons are counted at one twelfth per month. Trial, free, suspended and closed shops add nothing.",
  };
}

export const REPORTS = [
  { id: "revenue", title: "Revenue summary", body: "Invoiced, discounts, VAT, collected and refunds by month.", periodic: true },
  { id: "invoices", title: "Invoice register", body: "Every invoice issued in the period with tax and status.", periodic: true },
  { id: "payments", title: "Payments & collections", body: "Every payment received, by method and reference.", periodic: true },
  { id: "aging", title: "Outstanding & aging", body: "Open balances per shop, bucketed by days overdue.", periodic: false },
  { id: "vat", title: "VAT report (Mushak)", body: "Taxable value and output VAT for the monthly return.", periodic: true },
  { id: "mrr", title: "MRR by plan", body: "Recurring revenue, paying shops and share per plan.", periodic: false },
] as const;
export type ReportId = (typeof REPORTS)[number]["id"];

export function buildReport(id: ReportId, db: Db, p: Period, now: Date): ReportTable {
  switch (id) {
    case "revenue": return revenueReport(db, p, now);
    case "invoices": return invoiceRegister(db, p);
    case "payments": return paymentsReport(db, p);
    case "aging": return agingReport(db, now);
    case "vat": return vatReport(db, p);
    case "mrr": return mrrByPlanReport(db, now);
  }
}

/** The same document for the shop itself, from GET /t/:slug/billing. */
export const invoiceViewDoc = (i: InvoiceView, payments: PaymentView[]): InvoiceDoc => ({
  number: i.number, status: i.status,
  issuedTo: { name: i.billedTo.name, owner: i.billedTo.owner, phone: i.billedTo.phone, address: i.billedTo.district ? `${i.billedTo.district}, Bangladesh` : undefined },
  issuer: { ...i.issuer, address: i.issuer.address || "Bangladesh" },
  period: `${day(new Date(i.periodStart))} – ${day(new Date(i.periodEnd))}`, issued: day(new Date(i.issuedAt)), due: day(new Date(i.dueAt)), paid: i.paidAt ? day(new Date(i.paidAt)) : null,
  lines: i.lines, subtotal: i.subtotal, discount: i.discount, couponCode: i.couponCode ?? undefined, vatPct: i.vatPct, vat: i.vat, total: i.total,
  payments: payments.map(p => ({ date: day(new Date(p.at)), method: METHOD[p.method], ref: p.ref, amount: p.amount })),
});

// ── single invoice → printable document ─────────────────────────────────────────
export function invoiceDoc(db: Db, inv: PlatformInvoice): InvoiceDoc {
  const t = db.tenants.find(x => x.id === inv.tenantId);
  const g = db.platform.settings.general;
  return {
    number: inv.number,
    status: inv.status,
    issuedTo: inv.billedTo ? { name: inv.billedTo.name || (t?.slug ?? ""), owner: inv.billedTo.owner, phone: inv.billedTo.phone, address: inv.billedTo.district ? `${inv.billedTo.district}, Bangladesh` : undefined } : { name: t?.name ?? inv.tenantId, owner: t?.ownerName, phone: t?.ownerPhone, address: t ? `${t.branches[0]?.nameEn ? `${t.branches[0].nameEn}, ` : ""}${t.district}, Bangladesh` : undefined },
    issuer: inv.issuer ? { ...inv.issuer, address: inv.issuer.address || "Bangladesh" } : { name: g.name, bin: db.platform.settings.tax.bin, address: "Dhaka, Bangladesh", email: g.supportEmail },
    period: `${day(new Date(inv.periodStart))} – ${day(new Date(inv.periodEnd))}`,
    issued: day(new Date(issued(inv))),
    due: day(new Date(inv.dueAt)),
    paid: inv.paidAt ? day(new Date(inv.paidAt)) : null,
    lines: inv.lines,
    subtotal: inv.subtotal, discount: inv.discount, couponCode: inv.couponCode, vatPct: inv.vatPct ?? db.platform.settings.tax.vatPct, vat: inv.vat, total: inv.total,
    payments: db.platform.payments.filter(p => p.invoiceId === inv.id && p.status !== "failed").map(p => ({ date: day(new Date(p.at)), method: METHOD[p.method], ref: p.ref, amount: p.amount })),
  };
}
