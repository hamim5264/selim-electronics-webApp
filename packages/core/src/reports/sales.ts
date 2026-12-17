// Sales, profit, customers, suppliers, staff and delivery: from facts to figures, chart and table.
import type { DayFact, DueFact, Facts, ItemFact } from "./facts.ts";
import { TENDER_LABEL, pct, round3, shortDay, sumBy, type Kpi, type RCell, type RCol, type ReportOut } from "./kit.ts";

const money = (en: string, bn: string, value: number, more: Partial<Kpi> = {}): Kpi => ({ en, bn, value, kind: "money", ...more });
const num = (en: string, bn: string, value: number, more: Partial<Kpi> = {}): Kpi => ({ en, bn, value, kind: "num", ...more });
const share = (en: string, bn: string, value: number, more: Partial<Kpi> = {}): Kpi => ({ en, bn, value, kind: "pct", ...more });
const col = (en: string, bn: string, kind?: RCol["kind"], more: Partial<RCol> = {}): RCol => ({ en, bn, ...(kind ? { kind } : {}), ...more });
const byAmount = <T extends { amount: number }>(xs: T[]) => [...xs].sort((a, b) => b.amount - a.amount);

export function salesSummary({ days }: Facts["sales-summary"]): ReportOut {
  const T = (k: Exclude<keyof DayFact, "day">) => sumBy(days, (d) => d[k]);
  const total = T("total"), returned = T("returned"), count = T("count");
  return {
    kpis: [money("Net sales", "নিট বিক্রি", total - returned), num("Invoices", "ইনভয়েস", count), money("Average basket", "গড় বিল", count ? Math.round(total / count) : 0), money("Returns", "ফেরত", returned, returned ? { tone: "warning" } : {})],
    chart: { kind: "line", money: true, points: days.map((d) => ({ label: shortDay(d.day), value: d.total - d.returned })) },
    cols: [col("Date", "তারিখ", "date"), col("Invoices", "ইনভয়েস", "num"), col("Gross", "মোট", "money"), col("Discounts", "ছাড়", "money"), col("VAT", "ভ্যাট", "money"), col("Sales", "বিক্রি", "money"), col("Returns", "ফেরত", "money"), col("Net", "নিট", "money")],
    rows: [...days].reverse().map((d) => [d.day, d.count, d.subtotal, d.discount, d.vat, d.total, d.returned, d.total - d.returned]),
    totals: ["Total", count, T("subtotal"), T("discount"), T("vat"), total, returned, total - returned],
  };
}

const DIM = { product: ["Product", "পণ্য", "Products sold", "বিক্রিত পণ্য"], category: ["Category", "ক্যাটাগরি", "Categories", "ক্যাটাগরি"], brand: ["Brand", "ব্র্যান্ড", "Brands", "ব্র্যান্ড"] } as const;
export const salesBy = (dim: keyof typeof DIM) => ({ items }: { items: ItemFact[] }): ReportOut => {
  const rows = [...items].sort((a, b) => b.revenue - a.revenue), total = sumBy(rows, (r) => r.revenue), units = round3(sumBy(rows, (r) => r.qty)), [en, bn, many, manyBn] = DIM[dim];
  return {
    kpis: [money("Sales less returns", "ফেরত বাদে বিক্রি", total), num(many, manyBn, rows.length), num("Units", "ইউনিট", units)],
    chart: { kind: "bar", money: true, points: rows.slice(0, 10).map((r) => ({ label: r.label, value: r.revenue })) },
    cols: [col(en, bn), col("Qty", "পরিমাণ", "num"), col("Sales", "বিক্রি", "money"), col("Share", "অংশ", "pct"), col("Gross profit", "মোট লাভ", "money", { need: "profit" })],
    rows: rows.map((r) => [r.label, r.qty, r.revenue, pct(r.revenue, total), r.base - r.cost]),
    totals: ["Total", units, total, total ? 100 : 0, sumBy(rows, (r) => r.base - r.cost)],
  };
};

export function byPayment({ tenders }: Facts["sales-by-payment"]): ReportOut {
  const rows = byAmount(tenders).map((t) => ({ ...t, fee: Math.round((t.amount * t.mdr) / 100) }));
  const total = sumBy(rows, (r) => r.amount), fees = sumBy(rows, (r) => r.fee);
  return {
    kpis: [money("Collected", "আদায়", total), money("MDR fees", "এমডিআর ফি", fees, { tone: "warning" }), money("Net of fees", "ফি বাদে", total - fees)],
    chart: { kind: "bar", money: true, points: rows.map((r) => ({ label: TENDER_LABEL[r.method][0], value: r.amount })) },
    cols: [col("Method", "মাধ্যম"), col("Payments", "পেমেন্ট", "num"), col("Amount", "পরিমাণ", "money"), col("MDR %", "এমডিআর %", "pct"), col("Fee", "ফি", "money"), col("Net", "নিট", "money")],
    rows: rows.map((r) => [TENDER_LABEL[r.method][0], r.n, r.amount, r.mdr, r.fee, r.amount - r.fee]),
    totals: ["Total", sumBy(rows, (r) => r.n), total, null, fees, total - fees],
    note: { en: "The MDR rates are the ones in your payment settings. Khata, gift cards and points carry no fee.", bn: "এমডিআর হার আপনার পেমেন্ট সেটিং থেকে। খাতা, গিফট কার্ড ও পয়েন্টে ফি নেই।" },
  };
}

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function hourly({ hours }: Facts["sales-hourly"]): ReportOut {
  const cells = WEEK.map(() => Array(24).fill(0) as number[]);
  const byHour = Array.from({ length: 24 }, () => ({ n: 0, amount: 0 }));
  for (const h of hours) {
    cells[h.dow][h.hour] += h.amount;
    byHour[h.hour].n += h.n;
    byHour[h.hour].amount += h.amount;
  }
  const used = byHour.flatMap((h, i) => (h.n ? [i] : []));
  const lo = Math.min(9, ...used), hi = Math.max(21, ...used);
  const shown = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const peak = byHour.reduce((b, h, i) => (h.amount > byHour[b].amount ? i : b), 0);
  const two = (h: number) => `${String(h).padStart(2, "0")}:00`;
  return {
    kpis: [num("Busiest hour", "ব্যস্ততম সময়", peak), money("Sales that hour", "সে ঘণ্টায় বিক্রি", byHour[peak].amount)],
    chart: { kind: "heat", rows: WEEK, cols: shown.map(String), cells: cells.map((r) => shown.map((h) => r[h])) },
    cols: [col("Hour", "সময়"), col("Invoices", "ইনভয়েস", "num"), col("Sales", "বিক্রি", "money"), col("Average", "গড়", "money")],
    rows: shown.map((h) => [`${two(h)}–${two(h + 1)}`, byHour[h].n, byHour[h].amount, byHour[h].n ? Math.round(byHour[h].amount / byHour[h].n) : 0]),
  };
}

const refundName = (m: string) => (m === "store_credit" ? "Store credit" : (TENDER_LABEL[m as keyof typeof TENDER_LABEL]?.[0] ?? m));
export function returnsReport({ rows, sold }: Facts["returns"]): ReportOut {
  const total = sumBy(rows, (r) => r.total);
  return {
    kpis: [money("Returned", "ফেরত", total, { tone: "warning" }), num("Returns", "ফেরত সংখ্যা", rows.length), share("Return rate", "ফেরতের হার", pct(total, sold))],
    cols: [col("Credit note", "ক্রেডিট নোট"), col("Date", "তারিখ", "datetime"), col("Invoice", "ইনভয়েস"), col("Items", "পণ্য"), col("Refund", "ফেরত মাধ্যম"), col("Reason", "কারণ"), col("Amount", "পরিমাণ", "money")],
    rows: rows.map((r) => [r.number, r.at, r.invoiceNo, r.items, r.refunds.map(refundName).join(" + "), r.reason, r.total]),
    totals: ["Total", null, null, null, null, null, total],
  };
}

// ── profit ───────────────────────────────────────────────────────────────────────
export function grossProfit({ days }: Facts["gross-profit"]): ReportOut {
  const rows = days.map((d) => { const revenue = d.base - d.returnBase, cost = d.cost - d.returnCost; return { day: d.day, revenue, cost, profit: revenue - cost }; });
  const revenue = sumBy(rows, (r) => r.revenue), cost = sumBy(rows, (r) => r.cost), profit = revenue - cost;
  return {
    kpis: [money("Revenue (ex VAT)", "আয় (ভ্যাট ছাড়া)", revenue), money("Cost of goods", "পণ্যের খরচ", cost), money("Gross profit", "মোট লাভ", profit, { tone: profit >= 0 ? "success" : "danger" }), share("Margin", "মার্জিন", pct(profit, revenue))],
    chart: { kind: "line", money: true, points: rows.map((r) => ({ label: shortDay(r.day), value: r.profit })) },
    cols: [col("Date", "তারিখ", "date"), col("Revenue", "আয়", "money"), col("Cost", "খরচ", "money"), col("Profit", "লাভ", "money"), col("Margin", "মার্জিন", "pct")],
    rows: [...rows].reverse().map((r) => [r.day, r.revenue, r.cost, r.profit, pct(r.profit, r.revenue)]),
    totals: ["Total", revenue, cost, profit, pct(profit, revenue)],
    note: { en: "Cost is the average cost kept with each sale at the moment it was made.", bn: "খরচ = বিক্রির সময়ের গড় ক্রয়মূল্য।" },
  };
}
export function profitByProduct({ items }: Facts["profit-by-product"]): ReportOut {
  const rows = items.map((a) => ({ ...a, profit: a.base - a.cost })).sort((a, b) => b.profit - a.profit);
  const profit = sumBy(rows, (r) => r.profit), base = sumBy(rows, (r) => r.base), below = rows.filter((r) => r.profit < 0).length;
  return {
    kpis: [money("Gross profit", "মোট লাভ", profit, { tone: profit >= 0 ? "success" : "danger" }), share("Margin", "মার্জিন", pct(profit, base)), num("Sold below cost", "খরচের নিচে বিক্রি", below, below ? { tone: "danger" } : {})],
    chart: { kind: "bar", money: true, points: rows.slice(0, 10).map((r) => ({ label: r.label, value: r.profit })) },
    cols: [col("Product", "পণ্য"), col("Qty", "পরিমাণ", "num"), col("Revenue", "আয়", "money"), col("Cost", "খরচ", "money"), col("Profit", "লাভ", "money"), col("Margin", "মার্জিন", "pct")],
    rows: rows.map((r) => [r.label, r.qty, r.base, r.cost, r.profit, pct(r.profit, r.base)]),
    totals: ["Total", round3(sumBy(rows, (r) => r.qty)), base, sumBy(rows, (r) => r.cost), profit, pct(profit, base)],
  };
}
export function discounts({ rows: list, gross, sales }: Facts["discounts"]): ReportOut {
  const rows = byAmount(list), total = sumBy(rows, (r) => r.amount);
  return {
    kpis: [money("Discounts given", "মোট ছাড়", total, { tone: "warning" }), share("Of gross sales", "মোট বিক্রির", pct(total, gross)), num("Sales with a discount", "ছাড়সহ বিক্রি", sales)],
    chart: { kind: "bar", money: true, points: rows.map((r) => ({ label: r.label, value: r.amount })) },
    cols: [col("Source", "উৎস"), col("Times", "বার", "num"), col("Amount", "পরিমাণ", "money")],
    rows: rows.map((r) => [r.label, r.n, r.amount]), totals: ["Total", sumBy(rows, (r) => r.n), total],
  };
}

// ── customers and suppliers ──────────────────────────────────────────────────────
const AGE: [string, string][] = [["0–30", "০–৩০"], ["31–60", "৩১–৬০"], ["61–90", "৬১–৯০"], ["90+", "৯০+"]];
const KEYS = ["b0", "b30", "b60", "b90"] as const;
function ageing(list: DueFact[]) {
  const rows = [...list].sort((a, b) => b.due - a.due), sums = KEYS.map((k) => sumBy(rows, (r) => r.ageing[k]));
  return { rows, sums, total: sumBy(rows, (r) => r.due), chart: { kind: "bar" as const, money: true, points: AGE.map(([label], i) => ({ label, value: sums[i] })) }, cols: AGE.map(([en, bn]) => col(en, bn, "money")) };
}
export function duesAgeing({ rows: list }: Facts["dues-ageing"]): ReportOut {
  const { rows, sums, total, chart, cols } = ageing(list);
  return {
    kpis: [money("You will get", "পাবেন", total, { tone: "success" }), num("Customers owing", "বাকিদার", rows.length), money("Over 90 days", "৯০ দিনের বেশি", sums[3], sums[3] ? { tone: "danger" } : {})],
    chart, cols: [col("Customer", "গ্রাহক"), col("Phone", "ফোন"), ...cols, col("Total due", "মোট বাকি", "money"), col("Oldest (days)", "পুরোনো (দিন)", "num")],
    rows: rows.map((r) => [r.name, r.phone, ...KEYS.map((k) => r.ageing[k]), r.due, r.ageing.oldestDays]), totals: ["Total", null, ...sums, total, null],
  };
}
export function payablesAgeing({ rows: list }: Facts["payables-ageing"]): ReportOut {
  const { rows, sums, total, chart, cols } = ageing(list);
  return {
    kpis: [money("You will give", "দেবেন", total, { tone: "danger" }), num("Suppliers owed", "পাওনাদার", rows.length), money("Over 60 days", "৬০ দিনের বেশি", sums[2] + sums[3])],
    chart, cols: [col("Supplier", "সরবরাহকারী"), ...cols, col("Total", "মোট", "money")],
    rows: rows.map((r) => [r.name, ...KEYS.map((k) => r.ageing[k]), r.due]), totals: ["Total", ...sums, total],
  };
}
export function topCustomers({ rows: list, all }: Facts["top-customers"]): ReportOut {
  const rows = byAmount(list), total = sumBy(rows, (r) => r.amount);
  return {
    kpis: [money("Known-customer sales", "পরিচিত গ্রাহকের বিক্রি", total), share("Of all sales", "সব বিক্রির", pct(total, all)), num("Customers", "গ্রাহক", rows.length)],
    chart: { kind: "bar", money: true, points: rows.slice(0, 10).map((r) => ({ label: r.name, value: r.amount })) },
    cols: [col("Customer", "গ্রাহক"), col("Invoices", "ইনভয়েস", "num"), col("Spent", "খরচ করেছেন", "money"), col("Average", "গড়", "money"), col("Last visit", "শেষ কেনা", "date"), col("Due now", "বর্তমান বাকি", "money")],
    rows: rows.map((r) => [r.name, r.n, r.amount, Math.round(r.amount / r.n), r.last, r.due]),
  };
}
const METHOD: Record<string, string> = { cash: "Cash", bank: "Bank", bkash: "bKash", nagad: "Nagad", rocket: "Rocket", upay: "Upay", card: "Card", cheque: "Cheque" };
const SOURCE: Record<string, string> = { payment_link: "Pay link", collection: "POS" };
export function collections({ rows }: Facts["collections"], days: string[], dayOf: (iso: string) => string): ReportOut {
  const total = sumBy(rows, (r) => r.amount), per = new Map<string, number>();
  for (const r of rows) per.set(dayOf(r.at), (per.get(dayOf(r.at)) ?? 0) + r.amount);
  return {
    kpis: [money("Collected", "আদায়", total, { tone: "success" }), num("Payments", "পেমেন্ট", rows.length), money("Through pay links", "পে লিংকে", sumBy(rows.filter((r) => r.source === "payment_link"), (r) => r.amount))],
    chart: { kind: "bar", money: true, points: days.map((d) => ({ label: shortDay(d), value: per.get(d) ?? 0 })) },
    cols: [col("When", "সময়", "datetime"), col("Customer", "গ্রাহক"), col("Method", "মাধ্যম"), col("Reference", "রেফারেন্স"), col("Source", "উৎস"), col("Amount", "পরিমাণ", "money")],
    rows: rows.map((r) => [r.at, r.customer, METHOD[r.method] ?? r.method, r.ref, SOURCE[r.source] ?? "Khata", r.amount]), totals: ["Total", null, null, null, null, total],
  };
}
export function loyaltyLiability(f: Facts["loyalty-liability"]): ReportOut {
  const points = [...f.holders].sort((a, b) => b.points - a.points).map((h): RCell[] => [h.name, "Loyalty points", h.points, h.points * f.perPoint]);
  const owedPoints = sumBy(f.holders, (h) => h.points) * f.perPoint, owedCards = sumBy(f.cards, (c) => c.balance);
  return {
    kpis: [money("Points liability", "পয়েন্ট দায়", owedPoints, { tone: "warning" }), money("Gift card & store credit liability", "গিফট কার্ড ও স্টোর ক্রেডিট দায়", owedCards, { tone: "warning" }), num("Points earned (30 days)", "অর্জিত পয়েন্ট (৩০ দিন)", f.earned), num("Points redeemed (30 days)", "ব্যবহৃত পয়েন্ট (৩০ দিন)", f.redeemed)],
    cols: [col("Holder", "ধারক"), col("Kind", "ধরন"), col("Points", "পয়েন্ট", "num"), col("Liability", "দায়", "money")],
    rows: [...points, ...f.cards.map((c): RCell[] => [c.label, c.kind === "store_credit" ? "Store credit" : "Gift card", null, c.balance])],
    totals: ["Total", null, sumBy(f.holders, (h) => h.points), owedPoints + owedCards],
    note: { en: "Unused points and card balances are owed to customers: they are not revenue until used.", bn: "ব্যবহার না হওয়া পয়েন্ট ও কার্ড ব্যালান্স গ্রাহকের পাওনা: ব্যবহারের আগে আয় নয়।" },
  };
}
export function purchaseSummary({ rows: list, payable }: Facts["purchase-summary"]): ReportOut {
  const rows = [...list].sort((a, b) => b.bought - a.bought), bought = sumBy(rows, (r) => r.bought), paid = sumBy(rows, (r) => r.paid), n = sumBy(rows, (r) => r.n);
  return {
    kpis: [money("Purchased", "ক্রয়", bought), money("Paid to suppliers", "পরিশোধ", paid), num("Goods receipts", "জিআরএন", n)],
    chart: { kind: "bar", money: true, points: rows.slice(0, 8).map((r) => ({ label: r.name, value: r.bought })) },
    cols: [col("Supplier", "সরবরাহকারী"), col("GRNs", "জিআরএন", "num"), col("Units", "ইউনিট", "num"), col("Purchased", "ক্রয়", "money"), col("Paid", "পরিশোধ", "money"), col("Payable now", "বর্তমান দেনা", "money")],
    rows: rows.map((r) => [r.name, r.n, r.units, r.bought, r.paid, r.payable]), totals: ["Total", n, null, bought, paid, payable],
    note: { en: "The payable total counts every supplier, also those with nothing in this period.", bn: "মোট দেনায় সব সরবরাহকারী গণ্য, এই সময়ে লেনদেন না থাকলেও।" },
  };
}

// ── staff and delivery ───────────────────────────────────────────────────────────
export function staffSales({ rows: list }: Facts["staff-sales"]): ReportOut {
  const rows = byAmount(list);
  return {
    kpis: [num("Staff selling", "বিক্রয়কর্মী", rows.length), money("Top seller's sales", "শীর্ষ বিক্রেতা", rows[0]?.amount ?? 0)],
    chart: { kind: "bar", money: true, points: rows.map((r) => ({ label: r.name, value: r.amount })) },
    cols: [col("Staff", "কর্মী"), col("Invoices", "ইনভয়েস", "num"), col("Sales", "বিক্রি", "money"), col("Average basket", "গড় বিল", "money"), col("Lines per sale", "প্রতি বিলে লাইন", "num")],
    rows: rows.map((r) => [r.name, r.n, r.amount, Math.round(r.amount / r.n), Math.round((r.items / r.n) * 10) / 10]),
  };
}
export function staffRisk({ rows: list, capPct }: Facts["staff-discounts-voids"]): ReportOut {
  const rows = list.map((r) => ({ ...r, rate: pct(r.manual, r.gross) })).sort((a, b) => b.rate - a.rate || b.manual - a.manual), top = rows[0]?.rate ?? 0;
  return {
    kpis: [money("Manual discounts", "ম্যানুয়াল ছাড়", sumBy(rows, (r) => r.manual)), num("Voids", "বাতিল", sumBy(rows, (r) => r.voids), { tone: "warning" }), share("Highest discount rate", "সর্বোচ্চ ছাড়ের হার", top, top > capPct ? { tone: "danger" } : {})],
    cols: [col("Staff", "কর্মী"), col("Sales", "বিক্রি", "num"), col("Manual discounts", "ম্যানুয়াল ছাড়", "money"), col("Discount %", "ছাড় %", "pct"), col("Voids", "বাতিল", "num"), col("Voided value", "বাতিল মূল্য", "money"), col("PIN approvals", "পিন অনুমোদন", "num"), col("Returns", "ফেরত", "num")],
    rows: rows.map((r) => [r.name, r.live, r.manual, r.rate, r.voids, r.voided, r.approved, r.returns]),
    note: { en: "A discount rate well above the others, or many voids, is a reason to look closer, not proof.", bn: "অন্যদের চেয়ে অনেক বেশি ছাড় বা বাতিল খতিয়ে দেখার কারণ, প্রমাণ নয়।" },
  };
}
export function couriers({ rows: list }: Facts["couriers"]): ReportOut {
  const rows = [...list].sort((a, b) => b.shipped - a.shipped), T = (k: "shipped" | "delivered" | "returned" | "inTransit" | "charges" | "codCollected") => sumBy(rows, (r) => r[k]);
  const rate = pct(T("delivered"), T("delivered") + T("returned"));
  return {
    kpis: [num("Parcels shipped", "পাঠানো পার্সেল", T("shipped")), share("Delivery success", "ডেলিভারি সফলতা", rate, { tone: "success" }), num("Returned (RTO)", "ফেরত (আরটিও)", T("returned"), T("returned") ? { tone: "warning" } : {}), money("Courier charges", "কুরিয়ার চার্জ", T("charges"))],
    chart: { kind: "bar", money: false, points: rows.map((r) => ({ label: r.name, value: r.successPct })) },
    cols: [col("Courier", "কুরিয়ার"), col("Shipped", "পাঠানো", "num"), col("Delivered", "ডেলিভারড", "num"), col("Returned", "ফেরত", "num"), col("In transit", "পথে", "num"), col("Success", "সফলতা", "pct"), col("Avg days", "গড় দিন", "num"), col("Charges", "চার্জ", "money"), col("COD collected", "সিওডি আদায়", "money")],
    rows: rows.map((r) => [r.name, r.shipped, r.delivered, r.returned, r.inTransit, r.successPct, r.avgDays, r.charges, r.codCollected]),
    totals: ["Total", T("shipped"), T("delivered"), T("returned"), T("inTransit"), rate, null, T("charges"), T("codCollected")],
    note: { en: "Parcels booked in the period. Success = delivered ÷ (delivered + returned).", bn: "সময়কালে বুক করা পার্সেল। সফলতা = ডেলিভারড ÷ (ডেলিভারড + ফেরত)।" },
  };
}
