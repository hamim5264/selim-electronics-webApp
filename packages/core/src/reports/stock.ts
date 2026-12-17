// Stock and cash reports: from facts to figures, chart and table.
import type { CashDay, Facts } from "./facts.ts";
import { pct, round3, shortDay, sumBy, type ReportOut } from "./kit.ts";

export const DEAD_DAYS = 90;
export const EXPIRY_DAYS = 90;
const cost = { need: "cost" as const };

export function stockValue({ rows: list }: Facts["stock-value"]): ReportOut {
  const rows = [...list].sort((a, b) => b.value - a.value), value = sumBy(rows, (r) => r.value), retail = sumBy(rows, (r) => r.retail);
  const per = new Map<string, number>();
  for (const r of rows) per.set(r.category, (per.get(r.category) ?? 0) + r.value);
  return {
    kpis: [{ en: "Stock at cost", bn: "ক্রয়মূল্যে স্টক", value, kind: "money", ...cost }, { en: "At selling price", bn: "বিক্রয়মূল্যে", value: retail, kind: "money" }, { en: "Products in stock", bn: "স্টকে পণ্য", value: rows.length, kind: "num" }],
    chart: { kind: "bar", money: true, points: [...per].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, v]) => ({ label, value: v })), ...cost },
    cols: [{ en: "Product", bn: "পণ্য" }, { en: "SKU", bn: "এসকেইউ" }, { en: "On hand", bn: "মজুদ", kind: "num" }, { en: "Avg cost", bn: "গড় খরচ", kind: "money", ...cost }, { en: "Value", bn: "মূল্য", kind: "money", ...cost }, { en: "Retail value", bn: "বিক্রয়মূল্য", kind: "money" }],
    rows: rows.map((r) => [r.name, r.sku, r.qty, r.qty ? Math.round(r.value / r.qty) : 0, r.value, r.retail]),
    totals: ["Total", null, round3(sumBy(rows, (r) => r.qty)), null, value, retail],
  };
}
export function lowStock({ rows: list }: Facts["low-stock"]): ReportOut {
  const rows = [...list].sort((a, b) => a.qty - b.qty), out = rows.filter((r) => r.qty <= 0).length;
  return {
    kpis: [{ en: "Below reorder level", bn: "রিঅর্ডার লেভেলের নিচে", value: rows.length, kind: "num", tone: rows.length ? "warning" : "success" }, { en: "Out of stock", bn: "স্টক শেষ", value: out, kind: "num", ...(out ? { tone: "danger" as const } : {}) }],
    cols: [{ en: "Product", bn: "পণ্য" }, { en: "SKU", bn: "এসকেইউ" }, { en: "On hand", bn: "মজুদ", kind: "num" }, { en: "Reorder at", bn: "রিঅর্ডার", kind: "num" }, { en: "Suggested order", bn: "অর্ডার প্রস্তাব", kind: "num" }, { en: "Est. cost", bn: "আনুমানিক খরচ", kind: "money", ...cost }],
    rows: rows.map((r) => { const order = round3(Math.max(0, r.reorder * 2 - r.qty)); return [r.name, r.sku, r.qty, r.reorder, order, Math.round(order * r.cost)]; }),
  };
}
export function deadStock({ rows: list }: Facts["dead-stock"]): ReportOut {
  const rows = [...list].sort((a, b) => b.value - a.value), value = sumBy(rows, (r) => r.value);
  return {
    kpis: [{ en: `No sale in ${DEAD_DAYS} days`, bn: "৯০ দিনে বিক্রি নেই", value: rows.length, kind: "num", tone: rows.length ? "warning" : "success" }, { en: "Money tied up", bn: "আটকে থাকা টাকা", value, kind: "money", ...cost }],
    cols: [{ en: "Product", bn: "পণ্য" }, { en: "On hand", bn: "মজুদ", kind: "num" }, { en: "Value", bn: "মূল্য", kind: "money", ...cost }, { en: "Last sold", bn: "শেষ বিক্রি", kind: "date" }],
    rows: rows.map((r) => [r.name, r.qty, r.value, r.last]), totals: ["Total", round3(sumBy(rows, (r) => r.qty)), value, null],
  };
}
export function expiring({ rows: list }: Facts["expiring"]): ReportOut {
  const rows = [...list].sort((a, b) => a.days - b.days), gone = rows.filter((r) => r.days < 0).length;
  return {
    kpis: [{ en: "Expired", bn: "মেয়াদোত্তীর্ণ", value: gone, kind: "num", ...(gone ? { tone: "danger" as const } : {}) }, { en: "Within 90 days", bn: "৯০ দিনের মধ্যে", value: rows.length - gone, kind: "num", tone: "warning" }, { en: "Value at risk", bn: "ঝুঁকিতে মূল্য", value: sumBy(rows, (r) => r.value), kind: "money", ...cost }],
    cols: [{ en: "Product", bn: "পণ্য" }, { en: "Batch", bn: "ব্যাচ" }, { en: "Branch", bn: "শাখা" }, { en: "Expiry", bn: "মেয়াদ", kind: "date" }, { en: "Days left", bn: "বাকি দিন", kind: "num" }, { en: "Qty", bn: "পরিমাণ", kind: "num" }, { en: "Value", bn: "মূল্য", kind: "money", ...cost }],
    rows: rows.map((r) => [r.name, r.batch, r.branch, r.expiry, r.days, r.qty, r.value]),
  };
}
const plain = (s: string) => s.replace(/_/g, " ");
export function serials({ counts, rows, more }: Facts["serials"]): ReportOut {
  const n = (k: string) => counts[k] ?? 0;
  return {
    kpis: [{ en: "In stock", bn: "স্টকে", value: n("in_stock"), kind: "num" }, { en: "Sold", bn: "বিক্রিত", value: n("sold"), kind: "num" }, { en: "Defective", bn: "ত্রুটিপূর্ণ", value: n("defective"), kind: "num", ...(n("defective") ? { tone: "danger" as const } : {}) }, { en: "In transfer", bn: "ট্রান্সফারে", value: n("in_transfer"), kind: "num" }],
    cols: [{ en: "Serial / IMEI", bn: "সিরিয়াল / আইএমইআই" }, { en: "Product", bn: "পণ্য" }, { en: "Status", bn: "অবস্থা" }, { en: "Branch", bn: "শাখা" }, { en: "Invoice", bn: "ইনভয়েস" }, { en: "Warranty until", bn: "ওয়ারেন্টি", kind: "date" }],
    rows: rows.map((s) => [s.serial, s.name, plain(s.status), s.branch, s.invoiceNo, s.warranty]), ...(more ? { more } : {}),
  };
}
export function movements(f: Facts["movements"]): ReportOut {
  return {
    kpis: [{ en: "Movements", bn: "মুভমেন্ট", value: f.count, kind: "num" }, { en: "Units in", bn: "ইন", value: f.unitsIn, kind: "num" }, { en: "Units out", bn: "আউট", value: f.unitsOut, kind: "num" }],
    cols: [{ en: "When", bn: "সময়", kind: "datetime" }, { en: "Product", bn: "পণ্য" }, { en: "Branch", bn: "শাখা" }, { en: "Reason", bn: "কারণ" }, { en: "Qty", bn: "পরিমাণ", kind: "num" }, { en: "Unit cost", bn: "একক খরচ", kind: "money", ...cost }, { en: "By", bn: "করেছেন" }],
    rows: f.rows.map((m) => [m.at, m.name, m.branch, plain(m.reason), m.qty, m.cost, m.by]), ...(f.count > f.rows.length ? { more: f.count - f.rows.length } : {}),
  };
}

// ── cash ─────────────────────────────────────────────────────────────────────────
export function sessions({ rows }: Facts["register-sessions"]): ReportOut {
  const closed = rows.filter((s) => !s.open), v = (s: (typeof rows)[number]) => s.variance ?? 0, need = { need: "expected" as const };
  const short = sumBy(closed, (s) => Math.min(0, v(s))), over = sumBy(closed, (s) => Math.max(0, v(s)));
  return {
    kpis: [{ en: "Sessions", bn: "সেশন", value: rows.length, kind: "num" }, { en: "Short", bn: "কম", value: short, kind: "money", ...need, ...(short ? { tone: "danger" as const } : {}) }, { en: "Over", bn: "বেশি", value: over, kind: "money", ...need, ...(over ? { tone: "warning" as const } : {}) }],
    chart: { kind: "bar", money: true, points: [...closed].reverse().map((s) => ({ label: s.number, value: v(s) })), ...need },
    cols: [{ en: "Session", bn: "সেশন" }, { en: "Register", bn: "রেজিস্টার" }, { en: "Opened", bn: "খোলা", kind: "datetime" }, { en: "Closed", bn: "বন্ধ", kind: "datetime" }, { en: "Sales", bn: "বিক্রি", kind: "money", ...need }, { en: "Expected", bn: "প্রত্যাশিত", kind: "money", ...need }, { en: "Counted", bn: "গণনা", kind: "money" }, { en: "Variance", bn: "পার্থক্য", kind: "money", ...need }, { en: "Note", bn: "নোট" }],
    rows: rows.map((s) => [s.number, s.register, s.openedAt, s.closedAt, s.sales, s.expected, s.counted, s.variance, s.note ?? (s.open ? "Open" : "")]),
  };
}
export function expensesByCategory({ rows: list }: Facts["expenses-by-category"]): ReportOut {
  const rows = [...list].sort((a, b) => b.amount - a.amount), total = sumBy(rows, (r) => r.amount), n = sumBy(rows, (r) => r.n), drawer = sumBy(rows, (r) => r.drawer);
  return {
    kpis: [{ en: "Expenses", bn: "খরচ", value: total, kind: "money", tone: "danger" }, { en: "Entries", bn: "এন্ট্রি", value: n, kind: "num" }, { en: "Paid from the drawer", bn: "ড্রয়ার থেকে", value: drawer, kind: "money" }],
    chart: { kind: "bar", money: true, points: rows.map((r) => ({ label: r.en, value: r.amount })) },
    cols: [{ en: "Category", bn: "ক্যাটাগরি" }, { en: "Entries", bn: "এন্ট্রি", kind: "num" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }, { en: "From drawer", bn: "ড্রয়ার থেকে", kind: "money" }, { en: "Share", bn: "অংশ", kind: "pct" }],
    rows: rows.map((r) => [r.en, r.n, r.amount, r.drawer, pct(r.amount, total)]), totals: ["Total", n, total, drawer, total ? 100 : 0],
  };
}
export const moneyIn = (d: CashDay) => d.salesIn + d.collected + d.cards + d.cod + (d.otherIn ?? 0);
export const moneyOut = (d: CashDay) => d.refunds + d.expenses + d.suppliers + (d.otherOut ?? 0);
export function cashFlow({ days }: Facts["cash-flow"]): ReportOut {
  const T = (k: Exclude<keyof CashDay, "day">) => sumBy(days, (d) => d[k] ?? 0), into = sumBy(days, moneyIn), out = sumBy(days, moneyOut), net = (d: CashDay) => moneyIn(d) - moneyOut(d);
  // only shops that keep accounts have these
  const other = days.some((d) => d.otherIn || d.otherOut), own = (x: number, y: number) => (other ? [x, y] : []);
  const line = (d: CashDay) => [d.salesIn, d.collected, d.cards, d.cod, d.refunds, d.expenses, d.suppliers, ...own(d.otherIn ?? 0, d.otherOut ?? 0), net(d)];
  return {
    kpis: [{ en: "Money in", bn: "টাকা এসেছে", value: into, kind: "money", tone: "success" }, { en: "Money out", bn: "টাকা গেছে", value: out, kind: "money", tone: "danger" }, { en: "Net cash flow", bn: "নিট নগদ প্রবাহ", value: into - out, kind: "money" }],
    chart: { kind: "line", money: true, points: days.map((d) => ({ label: shortDay(d.day), value: net(d) })) },
    cols: [{ en: "Date", bn: "তারিখ", kind: "date" }, { en: "Sales received", bn: "বিক্রি আদায়", kind: "money" }, { en: "Dues collected", bn: "বাকি আদায়", kind: "money" }, { en: "Gift cards sold", bn: "গিফট কার্ড বিক্রি", kind: "money" }, { en: "COD payouts", bn: "সিওডি পেআউট", kind: "money" }, { en: "Refunds", bn: "ফেরত", kind: "money" }, { en: "Expenses", bn: "খরচ", kind: "money" }, { en: "Supplier payments", bn: "সরবরাহকারী পরিশোধ", kind: "money" }, ...(other ? [{ en: "Other income, loans, owner: in", bn: "অন্য আয়, ঋণ, মালিক: আসা", kind: "money" as const }, { en: "Loans, owner: out", bn: "ঋণ, মালিক: যাওয়া", kind: "money" as const }] : []), { en: "Net", bn: "নিট", kind: "money" }],
    rows: [...days].reverse().map((d) => [d.day, ...line(d)]), totals: ["Total", T("salesIn"), T("collected"), T("cards"), T("cod"), T("refunds"), T("expenses"), T("suppliers"), ...own(T("otherIn"), T("otherOut")), into - out],
    note: { en: "Every channel: cash, mobile money, card and bank. Credit sales, gift cards and points are not money in until collected; COD counts when the courier pays out.", bn: "সব মাধ্যম (নগদ, এমএফএস, কার্ড, ব্যাংক)। বাকি বিক্রি আদায়ের আগে টাকা নয়; সিওডি কুরিয়ার পেআউটে গণ্য।" },
  };
}
