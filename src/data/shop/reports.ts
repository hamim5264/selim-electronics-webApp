// Phase D reports (docs/phase-D §3.3). Pure builders over the shop db: the same code becomes the phase-H
// `rpc_report(key, params)` functions. Every report returns headline figures, a chart and one table; money
// cells hold paisa, so the screen formats them and the CSV/PDF export writes taka.
import { customerAgeing, supplierAgeing } from "./ledger";
import { giftCardLiability, loyaltyLiability, pointsValue, sessionSummary } from "./money";
import {
  DAY, DHAKA, R, TENDER_LABEL, brandName, catName, custName, daysOf, dhakaDay, inBranch, inRange, lineBase, pct, pname, returnParts, returnsIn, salesIn, shortDay, sumBy,
  type RCell, type ReportDef, type ReportGroup, type ReportOut, type ReportParams,
} from "./reportKit";
import { batchQty, onHand, round3 } from "./stock";
import { VAT_REPORTS } from "./vat";
import { courierPerformance } from "./delivery";
import { courierMeta } from "./couriers";
import type { Product, Sale, ShopDb, Tender } from "./types";

export * from "./reportKit";

// ── sales ────────────────────────────────────────────────────────────────────────
function salesSummary(db: ShopDb, p: ReportParams): ReportOut {
  const sales = salesIn(db, p), rets = returnsIn(db, p);
  const rows = daysOf(p).map(day => {
    const s = sales.filter(x => dhakaDay(x.createdAt) === day), r = rets.filter(x => dhakaDay(x.at) === day);
    const gross = sumBy(s, x => x.subtotal), disc = sumBy(s, x => x.discountTotal), vat = sumBy(s, x => x.vatTotal), total = sumBy(s, x => x.total), ret = sumBy(r, x => x.total);
    return [day, s.length, gross, disc, vat, total, ret, total - ret] as RCell[];
  });
  const total = sumBy(sales, s => s.total), ret = sumBy(rets, r => r.total);
  return {
    kpis: [
      { en: "Net sales", bn: "নিট বিক্রি", value: total - ret, kind: "money" },
      { en: "Invoices", bn: "ইনভয়েস", value: sales.length, kind: "num" },
      { en: "Average basket", bn: "গড় বিল", value: sales.length ? Math.round(total / sales.length) : 0, kind: "money" },
      { en: "Returns", bn: "ফেরত", value: ret, kind: "money", tone: ret ? "warning" : undefined },
    ],
    chart: { kind: "line", money: true, points: rows.map(r => ({ label: shortDay(r[0] as string), value: r[7] as number })) },
    cols: [{ en: "Date", bn: "তারিখ", kind: "date" }, { en: "Invoices", bn: "ইনভয়েস", kind: "num" }, { en: "Gross", bn: "মোট", kind: "money" }, { en: "Discounts", bn: "ছাড়", kind: "money" }, { en: "VAT", bn: "ভ্যাট", kind: "money" }, { en: "Sales", bn: "বিক্রি", kind: "money" }, { en: "Returns", bn: "ফেরত", kind: "money" }, { en: "Net", bn: "নিট", kind: "money" }],
    rows: [...rows].reverse(),
    totals: ["Total", sales.length, sumBy(sales, s => s.subtotal), sumBy(sales, s => s.discountTotal), sumBy(sales, s => s.vatTotal), total, ret, total - ret],
  };
}

type Agg = { key: string; label: string; qty: number; revenue: number; base: number; cost: number; count: number };
function aggregateLines(db: ShopDb, p: ReportParams, keyOf: (l: Sale["lines"][number], pr?: Product) => [string, string]) {
  const m = new Map<string, Agg>();
  for (const s of salesIn(db, p)) for (const l of s.lines) {
    const pr = db.products.find(x => x.id === l.productId);
    const [key, label] = keyOf(l, pr);
    const a = m.get(key) ?? { key, label, qty: 0, revenue: 0, base: 0, cost: 0, count: 0 };
    a.qty = round3(a.qty + l.qty); a.revenue += l.total; a.base += lineBase(l); a.cost += Math.round(l.costSnapshot * l.qty); a.count++;
    m.set(key, a);
  }
  for (const r of returnsIn(db, p)) {
    const sale = db.sales.find(s => s.id === r.saleId);
    for (const rl of r.lines) {
      const l = sale?.lines.find(x => x.productId === rl.productId);
      if (!l) continue;
      const [key] = keyOf(l, db.products.find(x => x.id === l.productId));
      const a = m.get(key);
      if (!a) continue;
      a.qty = round3(a.qty - rl.qty); a.revenue -= rl.amount;
      a.base -= l.total ? Math.round((lineBase(l) * rl.amount) / l.total) : rl.amount;
      if (rl.restock) a.cost -= Math.round(l.costSnapshot * rl.qty);
    }
  }
  return [...m.values()].sort((a, b) => b.revenue - a.revenue);
}
function byDimension(dim: "product" | "category" | "brand") {
  return (db: ShopDb, p: ReportParams): ReportOut => {
    const rows = aggregateLines(db, p, (l, pr) => {
      if (dim === "product") return [l.productId, l.nameSnapshot];
      const parent = pr?.parentId ? db.products.find(x => x.id === pr.parentId) : undefined;
      if (dim === "category") { const id = l.categoryId ?? pr?.categoryId ?? parent?.categoryId ?? "none"; return [id, catName(db, id)]; }
      const id = l.brandId ?? pr?.brandId ?? parent?.brandId ?? "none"; return [id, brandName(db, id)];
    });
    const total = sumBy(rows, r => r.revenue);
    return {
      kpis: [
        { en: "Sales", bn: "বিক্রি", value: total, kind: "money" },
        { en: dim === "product" ? "Products sold" : dim === "category" ? "Categories" : "Brands", bn: dim === "product" ? "বিক্রিত পণ্য" : dim === "category" ? "ক্যাটাগরি" : "ব্র্যান্ড", value: rows.length, kind: "num" },
        { en: "Units", bn: "ইউনিট", value: round3(sumBy(rows, r => r.qty)), kind: "num" },
      ],
      chart: { kind: "bar", money: true, points: rows.slice(0, 10).map(r => ({ label: r.label, value: r.revenue })) },
      cols: [{ en: dim === "product" ? "Product" : dim === "category" ? "Category" : "Brand", bn: dim === "product" ? "পণ্য" : dim === "category" ? "ক্যাটাগরি" : "ব্র্যান্ড" }, { en: "Qty", bn: "পরিমাণ", kind: "num" }, { en: "Sales", bn: "বিক্রি", kind: "money" }, { en: "Share", bn: "অংশ", kind: "pct" }, { en: "Gross profit", bn: "মোট লাভ", kind: "money" }],
      rows: rows.map(r => [r.label, r.qty, r.revenue, pct(r.revenue, total), r.base - r.cost]),
      totals: ["Total", round3(sumBy(rows, r => r.qty)), total, total ? 100 : 0, sumBy(rows, r => r.base - r.cost)],
    };
  };
}

function byPayment(db: ShopDb, p: ReportParams): ReportOut {
  const m = new Map<Tender, { n: number; amount: number }>();
  for (const s of salesIn(db, p)) for (const pay of s.payments) {
    const a = m.get(pay.method) ?? { n: 0, amount: 0 };
    a.n++; a.amount += pay.amount; m.set(pay.method, a);
  }
  const rows = [...m.entries()].sort((a, b) => b[1].amount - a[1].amount).map(([t, a]) => {
    const rate = db.settings.mdr[t] ?? 0;
    const fee = Math.round((a.amount * rate) / 100);
    return [TENDER_LABEL[t][0], a.n, a.amount, rate, fee, a.amount - fee] as RCell[];
  });
  const fees = sumBy(rows, r => r[4] as number), total = sumBy(rows, r => r[2] as number);
  return {
    kpis: [{ en: "Collected", bn: "আদায়", value: total, kind: "money" }, { en: "MDR fees", bn: "এমডিআর ফি", value: fees, kind: "money", tone: "warning" }, { en: "Net of fees", bn: "ফি বাদে", value: total - fees, kind: "money" }],
    chart: { kind: "bar", money: true, points: rows.map(r => ({ label: r[0] as string, value: r[2] as number })) },
    cols: [{ en: "Method", bn: "মাধ্যম" }, { en: "Payments", bn: "পেমেন্ট", kind: "num" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }, { en: "MDR %", bn: "এমডিআর %", kind: "pct" }, { en: "Fee", bn: "ফি", kind: "money" }, { en: "Net", bn: "নিট", kind: "money" }],
    rows, totals: ["Total", sumBy(rows, r => r[1] as number), total, null, fees, total - fees],
    note: { en: "MDR rates are the shop's settings (defaults unverified). Khata, gift cards and points carry no fee.", bn: "এমডিআর হার দোকানের সেটিং থেকে (ডিফল্ট যাচাই করা হয়নি)।" },
  };
}

const WEEK = [["Sun", "রবি"], ["Mon", "সোম"], ["Tue", "মঙ্গল"], ["Wed", "বুধ"], ["Thu", "বৃহঃ"], ["Fri", "শুক্র"], ["Sat", "শনি"]];
function hourly(db: ShopDb, p: ReportParams): ReportOut {
  const cells = WEEK.map(() => Array(24).fill(0) as number[]);
  const byHour = Array.from({ length: 24 }, () => ({ n: 0, amount: 0 }));
  for (const s of salesIn(db, p)) {
    const t = new Date(new Date(s.createdAt).getTime() + DHAKA);
    cells[t.getUTCDay()][t.getUTCHours()] += s.total;
    byHour[t.getUTCHours()].n++; byHour[t.getUTCHours()].amount += s.total;
  }
  const used = byHour.map((h, i) => (h.n ? i : -1)).filter(i => i >= 0);
  const lo = Math.min(9, ...used), hi = Math.max(21, ...used);
  const hours = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const peak = byHour.reduce((b, h, i) => (h.amount > byHour[b].amount ? i : b), 0);
  return {
    kpis: [{ en: "Busiest hour", bn: "ব্যস্ততম সময়", value: peak, kind: "num" }, { en: "Sales that hour", bn: "সে ঘণ্টায় বিক্রি", value: byHour[peak].amount, kind: "money" }],
    chart: { kind: "heat", rows: WEEK.map(w => w[0]), cols: hours.map(h => `${h}`), cells: cells.map(r => hours.map(h => r[h])) },
    cols: [{ en: "Hour", bn: "সময়" }, { en: "Invoices", bn: "ইনভয়েস", kind: "num" }, { en: "Sales", bn: "বিক্রি", kind: "money" }, { en: "Average", bn: "গড়", kind: "money" }],
    rows: hours.map(h => [`${String(h).padStart(2, "0")}:00–${String(h + 1).padStart(2, "0")}:00`, byHour[h].n, byHour[h].amount, byHour[h].n ? Math.round(byHour[h].amount / byHour[h].n) : 0]),
  };
}

function returnsReport(db: ShopDb, p: ReportParams): ReportOut {
  const rets = returnsIn(db, p);
  const rows = rets.map(r => {
    const sale = db.sales.find(s => s.id === r.saleId);
    return [r.number, r.at, sale?.invoiceNo ?? "—", r.lines.map(l => `${pname(db, l.productId)} ×${l.qty}`).join(", "), r.refunds.map(x => (x.method === "store_credit" ? "Store credit" : TENDER_LABEL[x.method][0])).join(" + "), r.reason, r.total] as RCell[];
  });
  const sold = sumBy(salesIn(db, p), s => s.total), total = sumBy(rets, r => r.total);
  return {
    kpis: [{ en: "Returned", bn: "ফেরত", value: total, kind: "money", tone: "warning" }, { en: "Returns", bn: "ফেরত সংখ্যা", value: rets.length, kind: "num" }, { en: "Return rate", bn: "ফেরতের হার", value: pct(total, sold), kind: "pct" }],
    cols: [{ en: "Credit note", bn: "ক্রেডিট নোট" }, { en: "Date", bn: "তারিখ", kind: "datetime" }, { en: "Invoice", bn: "ইনভয়েস" }, { en: "Items", bn: "পণ্য" }, { en: "Refund", bn: "ফেরত মাধ্যম" }, { en: "Reason", bn: "কারণ" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }],
    rows, totals: ["Total", null, null, null, null, null, total],
  };
}

// ── profit ───────────────────────────────────────────────────────────────────────
function grossProfit(db: ShopDb, p: ReportParams): ReportOut {
  const sales = salesIn(db, p), rets = returnsIn(db, p);
  const rows = daysOf(p).map(day => {
    const s = sales.filter(x => dhakaDay(x.createdAt) === day), r = rets.filter(x => dhakaDay(x.at) === day).map(x => returnParts(db, x));
    const revenue = sumBy(s, x => sumBy(x.lines, lineBase)) - sumBy(r, x => x.base);
    const cost = sumBy(s, x => sumBy(x.lines, l => Math.round(l.costSnapshot * l.qty))) - sumBy(r, x => x.cost);
    return [day, revenue, cost, revenue - cost, pct(revenue - cost, revenue)] as RCell[];
  });
  const rev = sumBy(rows, r => r[1] as number), cost = sumBy(rows, r => r[2] as number);
  return {
    kpis: [{ en: "Revenue (ex VAT)", bn: "আয় (ভ্যাট ছাড়া)", value: rev, kind: "money" }, { en: "Cost of goods", bn: "পণ্যের খরচ", value: cost, kind: "money" }, { en: "Gross profit", bn: "মোট লাভ", value: rev - cost, kind: "money", tone: rev - cost >= 0 ? "success" : "danger" }, { en: "Margin", bn: "মার্জিন", value: pct(rev - cost, rev), kind: "pct" }],
    chart: { kind: "line", money: true, points: rows.map(r => ({ label: shortDay(r[0] as string), value: r[3] as number })) },
    cols: [{ en: "Date", bn: "তারিখ", kind: "date" }, { en: "Revenue", bn: "আয়", kind: "money" }, { en: "Cost", bn: "খরচ", kind: "money" }, { en: "Profit", bn: "লাভ", kind: "money" }, { en: "Margin", bn: "মার্জিন", kind: "pct" }],
    rows: [...rows].reverse(), totals: ["Total", rev, cost, rev - cost, pct(rev - cost, rev)],
    note: { en: "Cost is the average cost snapshot taken at the moment of sale.", bn: "খরচ = বিক্রির সময়ের গড় ক্রয়মূল্য।" },
  };
}
function profitByProduct(db: ShopDb, p: ReportParams): ReportOut {
  const rows = aggregateLines(db, p, l => [l.productId, l.nameSnapshot]).map(a => ({ ...a, profit: a.base - a.cost })).sort((a, b) => b.profit - a.profit);
  const profit = sumBy(rows, r => r.profit), base = sumBy(rows, r => r.base);
  return {
    kpis: [{ en: "Gross profit", bn: "মোট লাভ", value: profit, kind: "money", tone: "success" }, { en: "Margin", bn: "মার্জিন", value: pct(profit, base), kind: "pct" }, { en: "Sold below cost", bn: "খরচের নিচে বিক্রি", value: rows.filter(r => r.profit < 0).length, kind: "num", tone: rows.some(r => r.profit < 0) ? "danger" : undefined }],
    chart: { kind: "bar", money: true, points: rows.slice(0, 10).map(r => ({ label: r.label, value: r.profit })) },
    cols: [{ en: "Product", bn: "পণ্য" }, { en: "Qty", bn: "পরিমাণ", kind: "num" }, { en: "Revenue", bn: "আয়", kind: "money" }, { en: "Cost", bn: "খরচ", kind: "money" }, { en: "Profit", bn: "লাভ", kind: "money" }, { en: "Margin", bn: "মার্জিন", kind: "pct" }],
    rows: rows.map(r => [r.label, r.qty, r.base, r.cost, r.profit, pct(r.profit, r.base)]),
    totals: ["Total", round3(sumBy(rows, r => r.qty)), base, sumBy(rows, r => r.cost), profit, pct(profit, base)],
  };
}
function discounts(db: ShopDb, p: ReportParams): ReportOut {
  const sales = salesIn(db, p);
  const m = new Map<string, { label: string; n: number; amount: number }>();
  const add = (k: string, label: string, amount: number) => { if (!amount) return; const a = m.get(k) ?? { label, n: 0, amount: 0 }; a.n++; a.amount += amount; m.set(k, a); };
  for (const s of sales) {
    add("manual", "Manual line discounts", sumBy(s.lines, l => l.discount));
    add("cart", "Cart discounts", sumBy(s.lines, l => l.cartDiscount));
    for (const pr of s.promotions ?? []) add(pr.id, pr.id.startsWith("group:") ? `Group price: ${pr.name}` : `Promotion: ${pr.name}`, pr.amount);
  }
  const rows = [...m.values()].sort((a, b) => b.amount - a.amount);
  const total = sumBy(rows, r => r.amount), gross = sumBy(sales, s => s.subtotal);
  return {
    kpis: [{ en: "Discounts given", bn: "মোট ছাড়", value: total, kind: "money", tone: "warning" }, { en: "Of gross sales", bn: "মোট বিক্রির", value: pct(total, gross), kind: "pct" }, { en: "Sales with a discount", bn: "ছাড়সহ বিক্রি", value: sales.filter(s => s.discountTotal > 0).length, kind: "num" }],
    chart: { kind: "bar", money: true, points: rows.map(r => ({ label: r.label, value: r.amount })) },
    cols: [{ en: "Source", bn: "উৎস" }, { en: "Times", bn: "বার", kind: "num" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }],
    rows: rows.map(r => [r.label, r.n, r.amount]), totals: ["Total", sumBy(rows, r => r.n), total],
  };
}

// ── inventory (snapshots) ────────────────────────────────────────────────────────
const stockProducts = (db: ShopDb) => db.products.filter(p => !p.archivedAt && p.trackStock && p.kind !== "variant_parent" && p.kind !== "service" && p.kind !== "bundle");
const branchesOf = (db: ShopDb, p: ReportParams) => (p.branchId === "all" ? db.branchIds : [p.branchId]);
function stockValue(db: ShopDb, p: ReportParams): ReportOut {
  const rows = stockProducts(db).map(pr => {
    let qty = 0, value = 0;
    for (const b of branchesOf(db, p)) { const l = db.levels[`${pr.id}|${b}`]; if (!l) continue; qty += l.onHand; value += Math.round(l.onHand * l.avgCost); }
    return { pr, qty: round3(qty), value, retail: Math.round(qty * pr.price) };
  }).filter(r => r.qty !== 0).sort((a, b) => b.value - a.value);
  const value = sumBy(rows, r => r.value), retail = sumBy(rows, r => r.retail);
  return {
    kpis: [{ en: "Stock at cost", bn: "ক্রয়মূল্যে স্টক", value, kind: "money" }, { en: "At selling price", bn: "বিক্রয়মূল্যে", value: retail, kind: "money" }, { en: "Products in stock", bn: "স্টকে পণ্য", value: rows.length, kind: "num" }],
    chart: { kind: "bar", money: true, points: Object.entries(rows.reduce<Record<string, number>>((m, r) => { const k = catName(db, r.pr.categoryId ?? db.products.find(x => x.id === r.pr.parentId)?.categoryId); m[k] = (m[k] ?? 0) + r.value; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, v]) => ({ label, value: v })) },
    cols: [{ en: "Product", bn: "পণ্য" }, { en: "SKU", bn: "এসকেইউ" }, { en: "On hand", bn: "মজুদ", kind: "num" }, { en: "Avg cost", bn: "গড় খরচ", kind: "money" }, { en: "Value", bn: "মূল্য", kind: "money" }, { en: "Retail value", bn: "বিক্রয়মূল্য", kind: "money" }],
    rows: rows.map(r => [pname(db, r.pr.id), r.pr.sku, r.qty, r.qty ? Math.round(r.value / r.qty) : 0, r.value, r.retail]),
    totals: ["Total", null, round3(sumBy(rows, r => r.qty)), null, value, retail],
  };
}
function lowStockReport(db: ShopDb, p: ReportParams): ReportOut {
  const rows = stockProducts(db).filter(pr => pr.reorderLevel != null).map(pr => ({ pr, qty: onHand(db, pr.id, p.branchId === "all" ? "all" : p.branchId, db.branchIds) }))
    .filter(r => r.qty <= (r.pr.reorderLevel ?? 0)).sort((a, b) => a.qty - b.qty);
  return {
    kpis: [{ en: "Below reorder level", bn: "রিঅর্ডার লেভেলের নিচে", value: rows.length, kind: "num", tone: rows.length ? "warning" : "success" }, { en: "Out of stock", bn: "স্টক শেষ", value: rows.filter(r => r.qty <= 0).length, kind: "num", tone: "danger" }],
    cols: [{ en: "Product", bn: "পণ্য" }, { en: "SKU", bn: "এসকেইউ" }, { en: "On hand", bn: "মজুদ", kind: "num" }, { en: "Reorder at", bn: "রিঅর্ডার", kind: "num" }, { en: "Suggested order", bn: "অর্ডার প্রস্তাব", kind: "num" }, { en: "Est. cost", bn: "আনুমানিক খরচ", kind: "money" }],
    rows: rows.map(r => { const sug = Math.max(0, (r.pr.reorderLevel ?? 0) * 2 - r.qty); return [pname(db, r.pr.id), r.pr.sku, r.qty, r.pr.reorderLevel ?? 0, sug, Math.round(sug * r.pr.cost)]; }),
  };
}
function deadStock(db: ShopDb, p: ReportParams): ReportOut {
  const days = 90, since = p.now.getTime() - days * DAY;
  const last = new Map<string, number>();
  for (const s of db.sales) if (s.status !== "void" && inBranch(s.branchId, p)) for (const l of s.lines) last.set(l.productId, Math.max(last.get(l.productId) ?? 0, new Date(s.createdAt).getTime()));
  const rows = stockProducts(db).map(pr => {
    let qty = 0, value = 0;
    for (const b of branchesOf(db, p)) { const l = db.levels[`${pr.id}|${b}`]; if (l) { qty += l.onHand; value += Math.round(l.onHand * l.avgCost); } }
    return { pr, qty: round3(qty), value, last: last.get(pr.id) ?? 0 };
  }).filter(r => r.qty > 0 && r.last < since).sort((a, b) => b.value - a.value);
  const value = sumBy(rows, r => r.value);
  return {
    kpis: [{ en: `No sale in ${days} days`, bn: `${days} দিনে বিক্রি নেই`, value: rows.length, kind: "num", tone: rows.length ? "warning" : "success" }, { en: "Money tied up", bn: "আটকে থাকা টাকা", value, kind: "money" }],
    cols: [{ en: "Product", bn: "পণ্য" }, { en: "On hand", bn: "মজুদ", kind: "num" }, { en: "Value", bn: "মূল্য", kind: "money" }, { en: "Last sold", bn: "শেষ বিক্রি", kind: "date" }],
    rows: rows.map(r => [pname(db, r.pr.id), r.qty, r.value, r.last ? new Date(r.last).toISOString() : null]),
    totals: ["Total", round3(sumBy(rows, r => r.qty)), value, null],
  };
}
function expiringReport(db: ShopDb, p: ReportParams): ReportOut {
  const rows = db.batches.filter(b => inBranch(b.branchId, p)).map(b => ({ b, qty: batchQty(db.movements, b.id), days: Math.floor((new Date(b.expiryDate).getTime() - p.now.getTime()) / DAY) }))
    .filter(r => r.qty > 0 && r.days <= 90).sort((a, b) => a.days - b.days);
  const value = (r: (typeof rows)[number]) => Math.round(r.qty * (db.levels[`${r.b.productId}|${r.b.branchId}`]?.avgCost ?? 0));
  return {
    kpis: [{ en: "Expired", bn: "মেয়াদোত্তীর্ণ", value: rows.filter(r => r.days < 0).length, kind: "num", tone: "danger" }, { en: "Within 90 days", bn: "৯০ দিনের মধ্যে", value: rows.filter(r => r.days >= 0).length, kind: "num", tone: "warning" }, { en: "Value at risk", bn: "ঝুঁকিতে মূল্য", value: sumBy(rows, value), kind: "money" }],
    cols: [{ en: "Product", bn: "পণ্য" }, { en: "Batch", bn: "ব্যাচ" }, { en: "Branch", bn: "শাখা" }, { en: "Expiry", bn: "মেয়াদ", kind: "date" }, { en: "Days left", bn: "বাকি দিন", kind: "num" }, { en: "Qty", bn: "পরিমাণ", kind: "num" }, { en: "Value", bn: "মূল্য", kind: "money" }],
    rows: rows.map(r => [pname(db, r.b.productId), r.b.batchNo, p.names.branch(r.b.branchId), r.b.expiryDate, r.days, r.qty, value(r)]),
  };
}
function serialReport(db: ShopDb, p: ReportParams): ReportOut {
  const list = db.serials.filter(s => inBranch(s.branchId, p));
  const count = (st: string) => list.filter(s => s.status === st).length;
  return {
    kpis: [{ en: "In stock", bn: "স্টকে", value: count("in_stock"), kind: "num" }, { en: "Sold", bn: "বিক্রিত", value: count("sold"), kind: "num" }, { en: "Defective", bn: "ত্রুটিপূর্ণ", value: count("defective"), kind: "num", tone: count("defective") ? "danger" : undefined }, { en: "In transfer", bn: "ট্রান্সফারে", value: count("in_transfer"), kind: "num" }],
    cols: [{ en: "Serial / IMEI", bn: "সিরিয়াল / আইএমইআই" }, { en: "Product", bn: "পণ্য" }, { en: "Status", bn: "অবস্থা" }, { en: "Branch", bn: "শাখা" }, { en: "Invoice", bn: "ইনভয়েস" }, { en: "Warranty until", bn: "ওয়ারেন্টি", kind: "date" }],
    rows: list.map(s => [s.serial, pname(db, s.productId), s.status.replace(/_/g, " "), p.names.branch(s.branchId), s.saleId ? db.sales.find(x => x.id === s.saleId)?.invoiceNo ?? "" : "", s.warrantyUntil ?? null]),
  };
}
function movementsReport(db: ShopDb, p: ReportParams): ReportOut {
  const list = db.movements.filter(m => inRange(m.at, p) && inBranch(m.branchId, p)).sort((a, b) => b.at.localeCompare(a.at));
  return {
    kpis: [{ en: "Movements", bn: "মুভমেন্ট", value: list.length, kind: "num" }, { en: "Units in", bn: "ইন", value: round3(sumBy(list.filter(m => m.qty > 0), m => m.qty)), kind: "num" }, { en: "Units out", bn: "আউট", value: round3(-sumBy(list.filter(m => m.qty < 0), m => m.qty)), kind: "num" }],
    cols: [{ en: "When", bn: "সময়", kind: "datetime" }, { en: "Product", bn: "পণ্য" }, { en: "Branch", bn: "শাখা" }, { en: "Reason", bn: "কারণ" }, { en: "Qty", bn: "পরিমাণ", kind: "num" }, { en: "Unit cost", bn: "একক খরচ", kind: "money" }, { en: "By", bn: "করেছেন" }],
    rows: list.slice(0, 2000).map(m => [m.at, pname(db, m.productId), p.names.branch(m.branchId), m.reason.replace(/_/g, " "), m.qty, m.unitCost, p.names.staff(m.by)]),
  };
}

// ── customers and suppliers ──────────────────────────────────────────────────────
function duesAgeing(db: ShopDb, p: ReportParams): ReportOut {
  const rows = db.customers.filter(c => c.due > 0).map(c => ({ c, a: customerAgeing(db, c.id, p.now) })).sort((a, b) => b.c.due - a.c.due);
  const t = (k: "b0" | "b30" | "b60" | "b90") => sumBy(rows, r => r.a[k]);
  const total = sumBy(rows, r => r.c.due);
  return {
    kpis: [{ en: "You will get", bn: "পাবেন", value: total, kind: "money", tone: "success" }, { en: "Customers owing", bn: "বাকিদার", value: rows.length, kind: "num" }, { en: "Over 90 days", bn: "৯০ দিনের বেশি", value: t("b90"), kind: "money", tone: t("b90") ? "danger" : undefined }],
    chart: { kind: "bar", money: true, points: [{ label: "0–30", value: t("b0") }, { label: "31–60", value: t("b30") }, { label: "61–90", value: t("b60") }, { label: "90+", value: t("b90") }] },
    cols: [{ en: "Customer", bn: "গ্রাহক" }, { en: "Phone", bn: "ফোন" }, { en: "0–30", bn: "০–৩০", kind: "money" }, { en: "31–60", bn: "৩১–৬০", kind: "money" }, { en: "61–90", bn: "৬১–৯০", kind: "money" }, { en: "90+", bn: "৯০+", kind: "money" }, { en: "Total due", bn: "মোট বাকি", kind: "money" }, { en: "Oldest (days)", bn: "পুরোনো (দিন)", kind: "num" }],
    rows: rows.map(r => [r.c.nameEn, r.c.phone, r.a.b0, r.a.b30, r.a.b60, r.a.b90, r.c.due, r.a.oldestDays]),
    totals: ["Total", null, t("b0"), t("b30"), t("b60"), t("b90"), total, null],
  };
}
function topCustomers(db: ShopDb, p: ReportParams): ReportOut {
  const m = new Map<string, { n: number; amount: number; last: string }>();
  for (const s of salesIn(db, p)) if (s.customerId) { const a = m.get(s.customerId) ?? { n: 0, amount: 0, last: s.createdAt }; a.n++; a.amount += s.total; if (s.createdAt > a.last) a.last = s.createdAt; m.set(s.customerId, a); }
  const rows = [...m.entries()].sort((a, b) => b[1].amount - a[1].amount);
  const total = sumBy(rows, r => r[1].amount), all = sumBy(salesIn(db, p), s => s.total);
  return {
    kpis: [{ en: "Known-customer sales", bn: "পরিচিত গ্রাহকের বিক্রি", value: total, kind: "money" }, { en: "Of all sales", bn: "সব বিক্রির", value: pct(total, all), kind: "pct" }, { en: "Customers", bn: "গ্রাহক", value: rows.length, kind: "num" }],
    chart: { kind: "bar", money: true, points: rows.slice(0, 10).map(([id, a]) => ({ label: custName(db, id), value: a.amount })) },
    cols: [{ en: "Customer", bn: "গ্রাহক" }, { en: "Invoices", bn: "ইনভয়েস", kind: "num" }, { en: "Spent", bn: "খরচ করেছেন", kind: "money" }, { en: "Average", bn: "গড়", kind: "money" }, { en: "Last visit", bn: "শেষ কেনা", kind: "date" }, { en: "Due now", bn: "বর্তমান বাকি", kind: "money" }],
    rows: rows.map(([id, a]) => [custName(db, id), a.n, a.amount, Math.round(a.amount / a.n), a.last, db.customers.find(c => c.id === id)?.due ?? 0]),
  };
}
const METHOD: Record<string, string> = { cash: "Cash", bank: "Bank", bkash: "bKash", nagad: "Nagad", rocket: "Rocket", card: "Card", cheque: "Cheque" };
function collections(db: ShopDb, p: ReportParams): ReportOut {
  const list = db.khata.filter(e => e.kind === "got" && !e.reverses && !e.reversedBy && ["collection", "manual", "payment_link"].includes(e.refType) && inRange(e.at, p) && (p.branchId === "all" || !e.branchId || e.branchId === p.branchId))
    .sort((a, b) => b.at.localeCompare(a.at));
  const total = sumBy(list, e => e.amount), byLink = sumBy(list.filter(e => e.refType === "payment_link"), e => e.amount);
  const days = daysOf(p);
  return {
    kpis: [{ en: "Collected", bn: "আদায়", value: total, kind: "money", tone: "success" }, { en: "Payments", bn: "পেমেন্ট", value: list.length, kind: "num" }, { en: "Through pay links", bn: "পে লিংকে", value: byLink, kind: "money" }],
    chart: { kind: "bar", money: true, points: days.map(d => ({ label: shortDay(d), value: sumBy(list.filter(e => dhakaDay(e.at) === d), e => e.amount) })) },
    cols: [{ en: "When", bn: "সময়", kind: "datetime" }, { en: "Customer", bn: "গ্রাহক" }, { en: "Method", bn: "মাধ্যম" }, { en: "Reference", bn: "রেফারেন্স" }, { en: "Source", bn: "উৎস" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }],
    rows: list.map(e => [e.at, custName(db, e.customerId), METHOD[e.method ?? "cash"] ?? "Cash", e.trxId ?? "", e.refType === "payment_link" ? "Pay link" : e.refType === "collection" ? "POS" : "Khata", e.amount]),
    totals: ["Total", null, null, null, null, total],
  };
}
function loyaltyReport(db: ShopDb, p: ReportParams): ReportOut {
  const cfg = db.settings.loyalty;
  const rows = db.customers.filter(c => c.loyaltyPoints > 0).sort((a, b) => b.loyaltyPoints - a.loyaltyPoints);
  const txns = db.loyaltyTxns.filter(t => inRange(t.at, p));
  const cards = db.giftCards.filter(g => g.status === "active" && g.balance > 0);
  return {
    kpis: [
      { en: "Points liability", bn: "পয়েন্ট দায়", value: loyaltyLiability(db), kind: "money", tone: "warning" },
      { en: "Gift card & store credit liability", bn: "গিফট কার্ড ও স্টোর ক্রেডিট দায়", value: giftCardLiability(db, p.now), kind: "money", tone: "warning" },
      { en: "Points earned (period)", bn: "অর্জিত পয়েন্ট", value: sumBy(txns.filter(t => t.kind === "earn"), t => t.points), kind: "num" },
      { en: "Points redeemed (period)", bn: "ব্যবহৃত পয়েন্ট", value: -sumBy(txns.filter(t => t.kind === "redeem"), t => t.points), kind: "num" },
    ],
    cols: [{ en: "Holder", bn: "ধারক" }, { en: "Kind", bn: "ধরন" }, { en: "Points", bn: "পয়েন্ট", kind: "num" }, { en: "Liability", bn: "দায়", kind: "money" }],
    rows: [
      ...rows.map(c => [c.nameEn, "Loyalty points", c.loyaltyPoints, pointsValue(c.loyaltyPoints, cfg.redeemValuePerPoint)] as RCell[]),
      ...cards.map(g => [`${g.code}${g.customerId ? ` · ${custName(db, g.customerId)}` : ""}`, g.kind === "store_credit" ? "Store credit" : "Gift card", null, g.balance] as RCell[]),
    ],
    totals: ["Total", null, sumBy(rows, c => c.loyaltyPoints), loyaltyLiability(db) + giftCardLiability(db, p.now)],
    note: { en: "Unredeemed points and card balances are owed to customers: they are not revenue until used.", bn: "ব্যবহার না হওয়া পয়েন্ট ও কার্ড ব্যালান্স গ্রাহকের পাওনা: ব্যবহারের আগে আয় নয়।" },
  };
}
function payablesAgeing(db: ShopDb, p: ReportParams): ReportOut {
  const rows = db.suppliers.filter(s => s.payable > 0).map(s => ({ s, a: supplierAgeing(db, s.id, p.now) })).sort((a, b) => b.s.payable - a.s.payable);
  const t = (k: "b0" | "b30" | "b60" | "b90") => sumBy(rows, r => r.a[k]);
  const total = sumBy(rows, r => r.s.payable);
  return {
    kpis: [{ en: "You will give", bn: "দেবেন", value: total, kind: "money", tone: "danger" }, { en: "Suppliers owed", bn: "পাওনাদার", value: rows.length, kind: "num" }, { en: "Over 60 days", bn: "৬০ দিনের বেশি", value: t("b60") + t("b90"), kind: "money" }],
    chart: { kind: "bar", money: true, points: [{ label: "0–30", value: t("b0") }, { label: "31–60", value: t("b30") }, { label: "61–90", value: t("b60") }, { label: "90+", value: t("b90") }] },
    cols: [{ en: "Supplier", bn: "সরবরাহকারী" }, { en: "0–30", bn: "০–৩০", kind: "money" }, { en: "31–60", bn: "৩১–৬০", kind: "money" }, { en: "61–90", bn: "৬১–৯০", kind: "money" }, { en: "90+", bn: "৯০+", kind: "money" }, { en: "Total", bn: "মোট", kind: "money" }],
    rows: rows.map(r => [r.s.name, r.a.b0, r.a.b30, r.a.b60, r.a.b90, r.s.payable]),
    totals: ["Total", t("b0"), t("b30"), t("b60"), t("b90"), total],
  };
}
function purchaseSummary(db: ShopDb, p: ReportParams): ReportOut {
  const grns = db.grns.filter(g => inRange(g.at, p) && inBranch(g.branchId, p));
  const pays = db.supplierEntries.filter(e => e.kind === "payment" && !e.reverses && !e.reversedBy && inRange(e.at, p));
  const rows = db.suppliers.map(s => {
    const g = grns.filter(x => x.supplierId === s.id);
    return [s.name, g.length, round3(sumBy(g, x => sumBy(x.lines, l => l.qty))), sumBy(g, x => x.total), sumBy(pays.filter(x => x.supplierId === s.id), x => x.amount), s.payable] as RCell[];
  }).filter(r => (r[1] as number) > 0 || (r[4] as number) > 0).sort((a, b) => (b[3] as number) - (a[3] as number));
  const bought = sumBy(grns, g => g.total), paid = sumBy(pays, e => e.amount);
  return {
    kpis: [{ en: "Purchased", bn: "ক্রয়", value: bought, kind: "money" }, { en: "Paid to suppliers", bn: "পরিশোধ", value: paid, kind: "money" }, { en: "Goods receipts", bn: "জিআরএন", value: grns.length, kind: "num" }],
    chart: { kind: "bar", money: true, points: rows.slice(0, 8).map(r => ({ label: r[0] as string, value: r[3] as number })) },
    cols: [{ en: "Supplier", bn: "সরবরাহকারী" }, { en: "GRNs", bn: "জিআরএন", kind: "num" }, { en: "Units", bn: "ইউনিট", kind: "num" }, { en: "Purchased", bn: "ক্রয়", kind: "money" }, { en: "Paid", bn: "পরিশোধ", kind: "money" }, { en: "Payable now", bn: "বর্তমান দেনা", kind: "money" }],
    rows, totals: ["Total", grns.length, null, bought, paid, sumBy(db.suppliers, s => s.payable)],
  };
}

// ── cash ─────────────────────────────────────────────────────────────────────────
function sessionsReport(db: ShopDb, p: ReportParams): ReportOut {
  const list = db.sessions.filter(s => inRange(s.openedAt, p) && inBranch(s.branchId, p)).sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  const closed = list.filter(s => s.status === "closed");
  const short = sumBy(closed.filter(s => (s.variance ?? 0) < 0), s => s.variance ?? 0), over = sumBy(closed.filter(s => (s.variance ?? 0) > 0), s => s.variance ?? 0);
  return {
    kpis: [{ en: "Sessions", bn: "সেশন", value: list.length, kind: "num" }, { en: "Short", bn: "কম", value: short, kind: "money", tone: short ? "danger" : undefined }, { en: "Over", bn: "বেশি", value: over, kind: "money", tone: over ? "warning" : undefined }],
    chart: { kind: "bar", money: true, points: [...closed].reverse().map(s => ({ label: s.number, value: s.variance ?? 0 })) },
    cols: [{ en: "Session", bn: "সেশন" }, { en: "Register", bn: "রেজিস্টার" }, { en: "Opened", bn: "খোলা", kind: "datetime" }, { en: "Closed", bn: "বন্ধ", kind: "datetime" }, { en: "Sales", bn: "বিক্রি", kind: "money" }, { en: "Expected", bn: "প্রত্যাশিত", kind: "money" }, { en: "Counted", bn: "গণনা", kind: "money" }, { en: "Variance", bn: "পার্থক্য", kind: "money" }, { en: "Note", bn: "নোট" }],
    rows: list.map(s => { const sm = sessionSummary(db, s); return [s.number, p.names.register(s.registerId), s.openedAt, s.closedAt ?? null, sm.salesTotal, s.status === "closed" ? s.expected ?? 0 : sm.expected, s.counted ?? null, s.variance ?? null, s.note ?? (s.status === "open" ? "Open" : "")]; }),
  };
}
function expensesByCategory(db: ShopDb, p: ReportParams): ReportOut {
  const list = db.expenses.filter(e => !e.voidedAt && inRange(e.at, p) && inBranch(e.branchId, p));
  const rows = db.expenseCategories.map(c => { const xs = list.filter(e => e.categoryId === c.id); return [c.nameEn, xs.length, sumBy(xs, e => e.amount), sumBy(xs.filter(e => e.fromDrawer), e => e.amount)] as RCell[]; })
    .filter(r => (r[1] as number) > 0).sort((a, b) => (b[2] as number) - (a[2] as number));
  const total = sumBy(list, e => e.amount);
  return {
    kpis: [{ en: "Expenses", bn: "খরচ", value: total, kind: "money", tone: "danger" }, { en: "Entries", bn: "এন্ট্রি", value: list.length, kind: "num" }, { en: "Paid from the drawer", bn: "ড্রয়ার থেকে", value: sumBy(list.filter(e => e.fromDrawer), e => e.amount), kind: "money" }],
    chart: { kind: "bar", money: true, points: rows.map(r => ({ label: r[0] as string, value: r[2] as number })) },
    cols: [{ en: "Category", bn: "ক্যাটাগরি" }, { en: "Entries", bn: "এন্ট্রি", kind: "num" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }, { en: "From drawer", bn: "ড্রয়ার থেকে", kind: "money" }, { en: "Share", bn: "অংশ", kind: "pct" }],
    rows: rows.map(r => [...r, pct(r[2] as number, total)]), totals: ["Total", list.length, total, sumBy(list.filter(e => e.fromDrawer), e => e.amount), total ? 100 : 0],
  };
}
const NON_MONEY: Tender[] = ["khata", "gift_card", "loyalty", "exchange", "cod"];
export function cashFlowDays(db: ShopDb, p: ReportParams) {
  return daysOf(p).map(day => {
    const on = (iso: string) => dhakaDay(iso) === day && inRange(iso, p);
    const sales = db.sales.filter(s => s.status !== "void" && on(s.createdAt) && inBranch(s.branchId, p));
    const salesIn = sumBy(sales, s => sumBy(s.payments.filter(x => !NON_MONEY.includes(x.method)), x => x.amount));
    const collected = sumBy(db.khata.filter(e => e.kind === "got" && !e.reverses && !e.reversedBy && ["collection", "manual", "payment_link", "opening"].includes(e.refType) && e.refType !== "opening" && on(e.at) && (p.branchId === "all" || !e.branchId || e.branchId === p.branchId)), e => e.amount);
    const cards = sumBy(db.giftCardTxns.filter(t => t.kind === "issue" && t.method && on(t.at) && (p.branchId === "all" || t.branchId === p.branchId)), t => t.amount);
    const refunds = sumBy(db.returns.filter(r => on(r.at) && inBranch(r.branchId, p)), r => sumBy(r.refunds.filter(x => x.method !== "store_credit" && !NON_MONEY.includes(x.method as Tender)), x => x.amount))
      + sumBy(db.sales.filter(s => s.status === "void" && s.voidedAt && on(s.voidedAt) && inBranch(s.branchId, p)), s => sumBy(s.payments.filter(x => !NON_MONEY.includes(x.method)), x => x.amount));
    const expenses = sumBy(db.expenses.filter(e => !e.voidedAt && on(e.at) && inBranch(e.branchId, p)), e => e.amount);
    const suppliers = sumBy(db.supplierEntries.filter(e => !e.reverses && !e.reversedBy && e.kind === "payment" && on(e.at) && (p.branchId === "all" || !e.branchId || e.branchId === p.branchId)), e => e.amount);
    // COD arrives with the courier's payout (gross collected; the courier's fees are already an expense)
    const cod = sumBy(db.payouts.filter(x => on(x.receivedAt)), x => sumBy(x.lines, l => l.collected));
    const moneyIn = salesIn + collected + cards + cod, out = refunds + expenses + suppliers;
    return { day, salesIn, collected, cards, cod, refunds, expenses, suppliers, moneyIn, out, net: moneyIn - out };
  });
}
function cashFlow(db: ShopDb, p: ReportParams): ReportOut {
  const days = cashFlowDays(db, p);
  const T = (k: keyof (typeof days)[number]) => sumBy(days, d => d[k] as number);
  return {
    kpis: [{ en: "Money in", bn: "টাকা এসেছে", value: T("moneyIn"), kind: "money", tone: "success" }, { en: "Money out", bn: "টাকা গেছে", value: T("out"), kind: "money", tone: "danger" }, { en: "Net cash flow", bn: "নিট নগদ প্রবাহ", value: T("net"), kind: "money" }],
    chart: { kind: "line", money: true, points: days.map(d => ({ label: shortDay(d.day), value: d.net })) },
    cols: [{ en: "Date", bn: "তারিখ", kind: "date" }, { en: "Sales received", bn: "বিক্রি আদায়", kind: "money" }, { en: "Dues collected", bn: "বাকি আদায়", kind: "money" }, { en: "Gift cards sold", bn: "গিফট কার্ড বিক্রি", kind: "money" }, { en: "COD payouts", bn: "সিওডি পেআউট", kind: "money" }, { en: "Refunds", bn: "ফেরত", kind: "money" }, { en: "Expenses", bn: "খরচ", kind: "money" }, { en: "Supplier payments", bn: "সরবরাহকারী পরিশোধ", kind: "money" }, { en: "Net", bn: "নিট", kind: "money" }],
    rows: [...days].reverse().map(d => [d.day, d.salesIn, d.collected, d.cards, d.cod, d.refunds, d.expenses, d.suppliers, d.net]),
    totals: ["Total", T("salesIn"), T("collected"), T("cards"), T("cod"), T("refunds"), T("expenses"), T("suppliers"), T("net")],
    note: { en: "All money channels (cash, MFS, card, bank). Credit sales, gift-card and points tenders are not money in until collected; COD counts when the courier pays out.", bn: "সব মাধ্যম (নগদ, এমএফএস, কার্ড, ব্যাংক)। বাকি বিক্রি আদায়ের আগে টাকা নয়; সিওডি কুরিয়ার পেআউটে গণ্য।" },
  };
}

// ── staff ────────────────────────────────────────────────────────────────────────
function staffSales(db: ShopDb, p: ReportParams): ReportOut {
  const m = new Map<string, { n: number; amount: number; items: number }>();
  for (const s of salesIn(db, p)) { const a = m.get(s.cashierId) ?? { n: 0, amount: 0, items: 0 }; a.n++; a.amount += s.total; a.items += s.lines.length; m.set(s.cashierId, a); }
  const rows = [...m.entries()].sort((a, b) => b[1].amount - a[1].amount);
  return {
    kpis: [{ en: "Staff selling", bn: "বিক্রয়কর্মী", value: rows.length, kind: "num" }, { en: "Top seller's sales", bn: "শীর্ষ বিক্রেতা", value: rows[0]?.[1].amount ?? 0, kind: "money" }],
    chart: { kind: "bar", money: true, points: rows.map(([id, a]) => ({ label: p.names.staff(id), value: a.amount })) },
    cols: [{ en: "Staff", bn: "কর্মী" }, { en: "Invoices", bn: "ইনভয়েস", kind: "num" }, { en: "Sales", bn: "বিক্রি", kind: "money" }, { en: "Average basket", bn: "গড় বিল", kind: "money" }, { en: "Lines per sale", bn: "প্রতি বিলে লাইন", kind: "num" }],
    rows: rows.map(([id, a]) => [p.names.staff(id), a.n, a.amount, Math.round(a.amount / a.n), Math.round((a.items / a.n) * 10) / 10]),
  };
}
function staffRisk(db: ShopDb, p: ReportParams): ReportOut {
  const all = db.sales.filter(s => inRange(s.createdAt, p) && inBranch(s.branchId, p));
  const ids = [...new Set(all.map(s => s.cashierId))];
  const rows = ids.map(id => {
    const mine = all.filter(s => s.cashierId === id), live = mine.filter(s => s.status !== "void"), voids = mine.filter(s => s.status === "void");
    const manual = sumBy(live, s => sumBy(s.lines, l => l.discount + l.cartDiscount)), gross = sumBy(live, s => s.subtotal);
    const rets = db.returns.filter(r => r.by === id && inRange(r.at, p) && inBranch(r.branchId, p));
    return [p.names.staff(id), live.length, manual, pct(manual, gross), voids.length, sumBy(voids, s => s.total), live.filter(s => s.approvedBy).length, rets.length] as RCell[];
  }).sort((a, b) => (b[3] as number) - (a[3] as number));
  const worst = rows[0];
  return {
    kpis: [{ en: "Manual discounts", bn: "ম্যানুয়াল ছাড়", value: sumBy(rows, r => r[2] as number), kind: "money" }, { en: "Voids", bn: "বাতিল", value: sumBy(rows, r => r[4] as number), kind: "num", tone: "warning" }, { en: "Highest discount rate", bn: "সর্বোচ্চ ছাড়ের হার", value: (worst?.[3] as number) ?? 0, kind: "pct", tone: ((worst?.[3] as number) ?? 0) > db.settings.cashierDiscountCapPct ? "danger" : undefined }],
    cols: [{ en: "Staff", bn: "কর্মী" }, { en: "Sales", bn: "বিক্রি", kind: "num" }, { en: "Manual discounts", bn: "ম্যানুয়াল ছাড়", kind: "money" }, { en: "Discount %", bn: "ছাড় %", kind: "pct" }, { en: "Voids", bn: "বাতিল", kind: "num" }, { en: "Voided value", bn: "বাতিল মূল্য", kind: "money" }, { en: "PIN approvals", bn: "পিন অনুমোদন", kind: "num" }, { en: "Returns", bn: "ফেরত", kind: "num" }],
    rows,
    note: { en: "A discount rate well above the others, or many voids, is a signal to look closer, not proof.", bn: "অন্যদের চেয়ে অনেক বেশি ছাড় বা বাতিল খতিয়ে দেখার সংকেত, প্রমাণ নয়।" },
  };
}

// ── delivery ─────────────────────────────────────────────────────────────────────
function couriers(db: ShopDb, p: ReportParams): ReportOut {
  const rows = courierPerformance(db, p.from, p.to);
  const shipped = sumBy(rows, r => r.shipped), delivered = sumBy(rows, r => r.delivered), returned = sumBy(rows, r => r.returned);
  return {
    kpis: [{ en: "Parcels shipped", bn: "পাঠানো পার্সেল", value: shipped, kind: "num" }, { en: "Delivery success", bn: "ডেলিভারি সফলতা", value: pct(delivered, delivered + returned), kind: "pct", tone: "success" }, { en: "Returned (RTO)", bn: "ফেরত (আরটিও)", value: returned, kind: "num", tone: returned ? "warning" : undefined }, { en: "Courier charges", bn: "কুরিয়ার চার্জ", value: sumBy(rows, r => r.charges), kind: "money" }],
    chart: { kind: "bar", money: false, points: rows.map(r => ({ label: courierMeta(r.courier).name, value: r.successPct })) },
    cols: [{ en: "Courier", bn: "কুরিয়ার" }, { en: "Shipped", bn: "পাঠানো", kind: "num" }, { en: "Delivered", bn: "ডেলিভারড", kind: "num" }, { en: "Returned", bn: "ফেরত", kind: "num" }, { en: "In transit", bn: "পথে", kind: "num" }, { en: "Success", bn: "সফলতা", kind: "pct" }, { en: "Avg days", bn: "গড় দিন", kind: "num" }, { en: "Charges", bn: "চার্জ", kind: "money" }, { en: "COD collected", bn: "সিওডি আদায়", kind: "money" }],
    rows: rows.map(r => [courierMeta(r.courier).name, r.shipped, r.delivered, r.returned, r.inTransit, r.successPct, r.avgDays ?? 0, r.charges, r.codCollected]),
    totals: ["Total", shipped, delivered, returned, sumBy(rows, r => r.inTransit), pct(delivered, delivered + returned), 0, sumBy(rows, r => r.charges), sumBy(rows, r => r.codCollected)],
    note: { en: "Parcels booked in the period. Success = delivered ÷ (delivered + returned).", bn: "সময়কালে বুক করা পার্সেল। সফলতা = ডেলিভারড ÷ (ডেলিভারড + ফেরত)।" },
  };
}

// ── catalogue ────────────────────────────────────────────────────────────────────
export const REPORTS: ReportDef[] = [
  R("sales-summary", "sales", "Sales summary", "বিক্রির সারাংশ", "Day by day: invoices, discounts, VAT, returns and net sales.", "দিনভিত্তিক ইনভয়েস, ছাড়, ভ্যাট, ফেরত ও নিট বিক্রি।", "reports.basic", "sales", salesSummary),
  R("sales-by-product", "sales", "Sales by product", "পণ্যভিত্তিক বিক্রি", "What sold, how many, and what each earned.", "কী বিক্রি হলো, কত পিস, কত আয়।", "reports.advanced", "products", byDimension("product")),
  R("sales-by-category", "sales", "Sales by category", "ক্যাটাগরিভিত্তিক বিক্রি", "Sales and profit per category.", "ক্যাটাগরি অনুযায়ী বিক্রি ও লাভ।", "reports.advanced", "layers", byDimension("category")),
  R("sales-by-brand", "sales", "Sales by brand", "ব্র্যান্ডভিত্তিক বিক্রি", "Sales and profit per brand.", "ব্র্যান্ড অনুযায়ী বিক্রি ও লাভ।", "reports.advanced", "tag", byDimension("brand")),
  R("sales-by-payment", "sales", "Payment methods", "পেমেন্ট মাধ্যম", "Cash, MFS and card takings with the MDR fee and net.", "নগদ, এমএফএস, কার্ড, এমডিআর ফি ও নিট।", "reports.advanced", "wallet", byPayment),
  R("sales-hourly", "sales", "Busy hours", "ব্যস্ত সময়", "Heatmap of sales by weekday and hour.", "সপ্তাহের দিন ও ঘণ্টা অনুযায়ী বিক্রি।", "reports.advanced", "clock", hourly),
  R("returns", "sales", "Returns", "ফেরত", "Every return with its credit note, refund method and reason.", "প্রতিটি ফেরত, ক্রেডিট নোট ও কারণ।", "reports.advanced", "undo", returnsReport),
  R("gross-profit", "profit", "Gross profit", "মোট লাভ", "Revenue ex-VAT minus the cost snapshot, day by day.", "ভ্যাট ছাড়া আয় বিয়োগ ক্রয়মূল্য।", "reports.advanced", "trendUp", grossProfit),
  R("profit-by-product", "profit", "Profit by product", "পণ্যভিত্তিক লাভ", "Which products earn, and which sell below cost.", "কোন পণ্যে লাভ, কোনটি খরচের নিচে।", "reports.advanced", "finance", profitByProduct),
  R("discounts", "profit", "Discounts given", "দেওয়া ছাড়", "Manual, cart, promotion and group discounts.", "ম্যানুয়াল, কার্ট, প্রোমোশন ও গ্রুপ ছাড়।", "reports.advanced", "tag", discounts),
  R("stock-value", "inventory", "Stock list & value", "স্টক তালিকা ও মূল্য", "What is on the shelf, at cost and at selling price.", "তাকে কী আছে, ক্রয় ও বিক্রয়মূল্যে।", "reports.basic", "inventory", stockValue, false),
  R("low-stock", "inventory", "Low stock", "কম স্টক", "Below the reorder level, with a suggested order.", "রিঅর্ডার লেভেলের নিচে, অর্ডার প্রস্তাবসহ।", "reports.basic", "alertCircle", lowStockReport, false),
  R("dead-stock", "inventory", "Dead stock", "অচল স্টক", "In stock but not sold in 90 days.", "৯০ দিনে বিক্রি হয়নি এমন স্টক।", "reports.advanced", "boxOpen", deadStock, false),
  R("expiring", "inventory", "Expiring batches", "মেয়াদ শেষ হচ্ছে", "Batches expired or expiring within 90 days.", "৯০ দিনের মধ্যে মেয়াদ শেষ হওয়া ব্যাচ।", "reports.advanced", "calendar", expiringReport, false),
  R("serials", "inventory", "Serial / IMEI status", "সিরিয়াল / আইএমইআই", "Every serial: in stock, sold, defective, in transfer.", "প্রতিটি সিরিয়ালের অবস্থা।", "reports.advanced", "barcode", serialReport, false),
  R("movements", "inventory", "Stock movements", "স্টক মুভমেন্ট", "Every unit in and out, with the reason.", "প্রতিটি ইন/আউট, কারণসহ।", "reports.advanced", "activity", movementsReport),
  R("dues-ageing", "customers", "Dues ageing", "বাকির বয়স", "Who owes what, bucketed 0–30 / 31–60 / 61–90 / 90+ days.", "কার কত বাকি, কত দিনের।", "reports.basic", "book", duesAgeing, false),
  R("top-customers", "customers", "Top customers", "শীর্ষ গ্রাহক", "Customers by spend in the period.", "সময়কালে সবচেয়ে বেশি কেনা গ্রাহক।", "reports.advanced", "star", topCustomers),
  R("collections", "customers", "Due collections", "বাকি আদায়", "Khata payments received, by method.", "খাতায় আদায়, মাধ্যম অনুযায়ী।", "reports.advanced", "banknote", collections),
  R("loyalty-liability", "customers", "Loyalty & gift card liability", "লয়্যালটি ও গিফট কার্ড দায়", "Points and card balances the shop still owes.", "দোকানের পাওনা পয়েন্ট ও কার্ড ব্যালান্স।", "reports.advanced", "sparkle", loyaltyReport, false),
  R("payables-ageing", "suppliers", "Payables ageing", "দেনার বয়স", "What you owe each supplier, by age.", "কোন সরবরাহকারীকে কত দেনা।", "reports.advanced", "suppliers", payablesAgeing, false),
  R("purchase-summary", "suppliers", "Purchase summary", "ক্রয়ের সারাংশ", "Goods received and paid, per supplier.", "সরবরাহকারীভিত্তিক ক্রয় ও পরিশোধ।", "reports.advanced", "purchases", purchaseSummary),
  R("register-sessions", "cash", "Register sessions", "রেজিস্টার সেশন", "Every drawer session with expected, counted and variance.", "প্রতিটি সেশনের প্রত্যাশিত, গণনা ও পার্থক্য।", "cash.register_reports", "pos", sessionsReport),
  R("expenses-by-category", "cash", "Expenses by category", "ক্যাটাগরিভিত্তিক খরচ", "Where the money went.", "টাকা কোথায় খরচ হলো।", "reports.basic", "expenses", expensesByCategory),
  R("cash-flow", "cash", "Cash flow", "নগদ প্রবাহ", "Money in and out, day by day, across every channel.", "দিনভিত্তিক টাকা আসা-যাওয়া।", "reports.advanced", "activity", cashFlow),
  R("staff-sales", "staff", "Sales per staff", "কর্মীভিত্তিক বিক্রি", "Invoices, sales and basket size per cashier.", "ক্যাশিয়ার অনুযায়ী বিক্রি।", "reports.advanced", "employees", staffSales),
  R("staff-discounts-voids", "staff", "Discounts & voids per staff", "কর্মীভিত্তিক ছাড় ও বাতিল", "Fraud signals: manual discounts, voids, PIN approvals.", "জালিয়াতির সংকেত: ছাড়, বাতিল, পিন অনুমোদন।", "reports.advanced", "shield", staffRisk),
  R("couriers", "delivery", "Courier performance", "কুরিয়ার পারফরম্যান্স", "Success rate, return rate, speed and charges per courier.", "কুরিয়ারভিত্তিক সফলতা, ফেরত, গতি ও চার্জ।", "reports.advanced", "truck", couriers),
  ...VAT_REPORTS,
];
export const reportByKey = (key: string) => REPORTS.find(r => r.key === key);
export const REPORT_GROUPS: { key: ReportGroup; en: string; bn: string }[] = [
  { key: "sales", en: "Sales", bn: "বিক্রি" }, { key: "profit", en: "Profit", bn: "লাভ" }, { key: "inventory", en: "Inventory", bn: "ইনভেন্টরি" },
  { key: "customers", en: "Customers", bn: "গ্রাহক" }, { key: "suppliers", en: "Suppliers", bn: "সরবরাহকারী" }, { key: "cash", en: "Cash", bn: "নগদ" },
  { key: "staff", en: "Staff", bn: "কর্মী" }, { key: "delivery", en: "Delivery", bn: "ডেলিভারি" }, { key: "vat", en: "VAT (Mushak)", bn: "ভ্যাট (মূসক)" },
];
