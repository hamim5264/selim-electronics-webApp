// VAT and Mushak (docs/phase-D §5.5): registers built from sales, GRNs, returns and transfers, the monthly
// 9.1 working summary, debit notes and the rolling 12-month turnover monitor.
// Form layouts and thresholds are UNVERIFIED (§9): an accountant must check them before go-live.
import { audit, branchCode, fail, nextNo, uid, type Ctx } from "./base";
import {
  R, custName, daysOf, dhakaDay, inBranch, inRange, lineBase, pname, returnParts, returnsIn, salesIn, sumBy,
  type RCell, type ReportDef, type ReportOut, type ReportParams,
} from "./reportKit";
import type { DebitNote, Grn, ShopDb } from "./types";

const LAKH = 100000 * 100;
export const VAT_THRESHOLDS = [30 * LAKH, 50 * LAKH];
/** Mushak-6.10: invoices above ৳2,00,000 */
export const BIG_INVOICE = 2 * LAKH;
/** input VAT on a purchase over ৳1 lakh is creditable only when it was paid through a bank channel */
export const BANK_RULE = 1 * LAKH;
export const TURNOVER_TAX_PCT = 4;

// ── purchases (input VAT) ────────────────────────────────────────────────────────
/** GRN costs are what the supplier billed (VAT inclusive); the VAT share is estimated from each product's rate. */
export function grnVat(db: ShopDb, g: Grn) {
  let value = 0, vat = 0;
  for (const l of g.lines) {
    const p = db.products.find(x => x.id === l.productId);
    const gross = Math.round(l.cost * l.qty);
    const v = p?.vatRate ? Math.round((gross * p.vatRate) / (100 + p.vatRate)) : 0;
    value += gross - v; vat += v;
  }
  const s = db.suppliers.find(x => x.id === g.supplierId);
  const bank = db.supplierEntries.some(e => e.supplierId === g.supplierId && e.kind === "payment" && !e.reversedBy && !e.reverses && (e.method === "bank" || e.method === "cheque"));
  const reason = !s?.bin ? "no supplier BIN" : g.total > BANK_RULE && !bank ? "over ৳1 lakh not paid by bank" : null;
  return { value, vat, eligible: reason ? 0 : vat, reason, bin: s?.bin ?? "", supplier: s?.name ?? "—" };
}

// ── the monthly summary (Mushak-9.1 working) ─────────────────────────────────────
export function vatSummary(db: ShopDb, p: ReportParams) {
  const sales = salesIn(db, p), rets = returnsIn(db, p).map(r => ({ r, ...returnParts(db, r) }));
  const grns = db.grns.filter(g => inRange(g.at, p) && inBranch(g.branchId, p)).map(g => ({ g, ...grnVat(db, g) }));
  const debit = db.debitNotes.filter(n => inRange(n.at, p) && inBranch(db.sales.find(s => s.id === n.saleId)?.branchId, p));
  const salesValue = sumBy(sales, s => sumBy(s.lines, lineBase));
  const output = sumBy(sales, s => s.vatTotal), sd = sumBy(sales, s => s.sdTotal);
  const creditVat = sumBy(rets, r => r.vat), debitVat = sumBy(debit, n => n.vat);
  const input = sumBy(grns, g => g.vat), eligible = sumBy(grns, g => g.eligible);
  const net = output - creditVat + debitVat - eligible;
  const end = new Date(p.to.getTime() - 1 + 6 * 3600000);
  const due = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 15));
  return { salesValue, output, sd, creditVat, debitVat, input, eligible, ineligible: input - eligible, net, due: due.toISOString().slice(0, 10), grns, rets, sales, debit };
}

// ── turnover monitor ─────────────────────────────────────────────────────────────
const monthKey = (d: Date) => new Date(d.getTime() + 6 * 3600000).toISOString().slice(0, 7);
/** The rolling 12 months ending this month: Σ sales − returns, plus the turnover brought from before DevEngine. */
export function rollingTurnover(db: ShopDb, now: Date) {
  const cur = monthKey(now);
  const months: string[] = [];
  for (let k = 11; k >= 0; k--) months.push(new Date(Date.UTC(Number(cur.slice(0, 4)), Number(cur.slice(5, 7)) - 1 - k, 15)).toISOString().slice(0, 7));
  const byMonth = months.map(m => {
    const sales = sumBy(db.sales.filter(s => s.status !== "void" && monthKey(new Date(s.createdAt)) === m), s => s.total);
    const rets = sumBy(db.returns.filter(r => monthKey(new Date(r.at)) === m), r => r.total);
    const before = db.turnoverBefore[m] ?? 0;
    return { month: m, sales: sales - rets, before, total: sales - rets + before };
  });
  const total = sumBy(byMonth, m => m.total);
  const next = VAT_THRESHOLDS.find(t => total < t) ?? null;
  const crossed = VAT_THRESHOLDS.filter(t => total >= t);
  const near = next != null && total >= next * 0.9;
  return { months: byMonth, total, next, crossed, near, pctOfNext: next ? Math.round((total / next) * 1000) / 10 : 100 };
}
/** What Home shows: only for shops not yet VAT registered (§5.5). */
export function turnoverAlert(db: ShopDb, now: Date): null | { level: "near" | "over"; total: number; threshold: number } {
  if (db.settings.vat.status === "vat") return null;
  const t = rollingTurnover(db, now);
  if (t.near && t.next) return { level: "near", total: t.total, threshold: t.next };
  if (db.settings.vat.status === "none" && t.crossed.length) return { level: "over", total: t.total, threshold: t.crossed[t.crossed.length - 1] };
  return null;
}

// ── debit note (Mushak-6.8) ──────────────────────────────────────────────────────
/** The price of a sale went up after the invoice: a debit note for the extra (VAT inclusive) amount. */
export function debitNoteTx(db: ShopDb, n: { saleId: string; amount: number; reason: string }, ctx: Ctx): { db: ShopDb; note: DebitNote } {
  const sale = db.sales.find(s => s.id === n.saleId) ?? fail("not_found", "Sale not found");
  if (sale.status === "void") fail("state", "This sale was voided");
  const amount = Math.round(n.amount);
  if (!(amount > 0)) fail("invalid", "Enter the extra amount");
  if (n.reason.trim().length < 3) fail("invalid", "Give a reason");
  const d: ShopDb = { ...db, seq: { ...db.seq } };
  const vat = sale.total ? Math.round((amount * sale.vatTotal) / sale.total) : 0;
  const note: DebitNote = { id: uid("dn"), number: nextNo(d, sale.branchId, "debit", ctx.now, `DN${branchCode(d, sale.branchId, d.branchIds).slice(2)}`), saleId: sale.id, amount, vat, reason: n.reason.trim(), at: ctx.now.toISOString(), by: ctx.by };
  d.debitNotes = [note, ...d.debitNotes];
  audit(d, ctx, "vat.debit_note", note.number, { detail: `${sale.invoiceNo} +৳${(amount / 100).toFixed(2)} · ${note.reason}`, customerId: sale.customerId ?? null });
  return { db: d, note };
}

// ── registers ────────────────────────────────────────────────────────────────────
function m61(db: ShopDb, p: ReportParams): ReportOut {
  const s = vatSummary(db, p);
  const rows = s.grns.sort((a, b) => a.g.at.localeCompare(b.g.at)).map(({ g, value, vat, eligible, reason, bin, supplier }) =>
    [g.at, g.number, supplier, bin || "—", value, vat, eligible, reason ?? "Creditable"] as RCell[]);
  return {
    kpis: [{ en: "Purchases (ex VAT)", bn: "ক্রয় (ভ্যাট ছাড়া)", value: sumBy(s.grns, g => g.value), kind: "money" }, { en: "Input VAT", bn: "উপকরণ কর", value: s.input, kind: "money" }, { en: "Creditable", bn: "রেয়াতযোগ্য", value: s.eligible, kind: "money", tone: "success" }],
    cols: [{ en: "Date", bn: "তারিখ", kind: "date" }, { en: "GRN", bn: "জিআরএন" }, { en: "Supplier", bn: "সরবরাহকারী" }, { en: "Supplier BIN", bn: "বিআইএন" }, { en: "Value", bn: "মূল্য", kind: "money" }, { en: "Input VAT", bn: "উপকরণ কর", kind: "money" }, { en: "Creditable", bn: "রেয়াতযোগ্য", kind: "money" }, { en: "Status", bn: "অবস্থা" }],
    rows, totals: ["Total", null, null, null, sumBy(s.grns, g => g.value), s.input, s.eligible, null],
    note: { en: "Mushak-6.1 purchase register. Input VAT is estimated from product VAT rates; layout unverified.", bn: "মূসক-৬.১ ক্রয় হিসাব পুস্তক। উপকরণ কর পণ্যের হার থেকে আনুমানিক।" },
  };
}
function m62(db: ShopDb, p: ReportParams): ReportOut {
  const sales = salesIn(db, p).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const rows = sales.map(s => [s.createdAt, s.invoiceNo, custName(db, s.customerId), sumBy(s.lines, l => l.qty), sumBy(s.lines, lineBase), s.sdTotal, s.vatTotal, s.total] as RCell[]);
  const base = sumBy(sales, s => sumBy(s.lines, lineBase));
  return {
    kpis: [{ en: "Taxable value", bn: "করযোগ্য মূল্য", value: base, kind: "money" }, { en: "Output VAT", bn: "উৎপাদ কর", value: sumBy(sales, s => s.vatTotal), kind: "money" }, { en: "Invoices", bn: "চালান", value: sales.length, kind: "num" }],
    cols: [{ en: "Date & time", bn: "তারিখ ও সময়", kind: "datetime" }, { en: "Invoice", bn: "চালান" }, { en: "Buyer", bn: "ক্রেতা" }, { en: "Qty", bn: "পরিমাণ", kind: "num" }, { en: "Value ex VAT", bn: "মূল্য (ভ্যাট ছাড়া)", kind: "money" }, { en: "SD", bn: "সম্পূরক শুল্ক", kind: "money" }, { en: "VAT", bn: "ভ্যাট", kind: "money" }, { en: "Total", bn: "মোট", kind: "money" }],
    rows, totals: ["Total", null, null, null, base, sumBy(sales, s => s.sdTotal), sumBy(sales, s => s.vatTotal), sumBy(sales, s => s.total)],
    note: { en: "Mushak-6.2 sales register (layout unverified).", bn: "মূসক-৬.২ বিক্রয় হিসাব পুস্তক।" },
  };
}
function m621(db: ShopDb, p: ReportParams): ReportOut {
  const s = vatSummary(db, p);
  const branch = (b: string) => inBranch(b, p);
  let stock = sumBy(db.movements.filter(m => new Date(m.at) < p.from && branch(m.branchId)), m => Math.round(m.qty * m.unitCost));
  const rows = daysOf(p).map(day => {
    const g = s.grns.filter(x => dhakaDay(x.g.at) === day), sl = s.sales.filter(x => dhakaDay(x.createdAt) === day);
    stock += sumBy(db.movements.filter(m => dhakaDay(m.at) === day && inRange(m.at, p) && branch(m.branchId)), m => Math.round(m.qty * m.unitCost));
    return [day, sumBy(g, x => x.value), sumBy(g, x => x.vat), sumBy(sl, x => sumBy(x.lines, lineBase)), sumBy(sl, x => x.vatTotal), stock] as RCell[];
  }).filter((r, i, all) => (r[1] as number) || (r[3] as number) || i === all.length - 1);
  return {
    kpis: [{ en: "Purchases", bn: "ক্রয়", value: sumBy(s.grns, g => g.value), kind: "money" }, { en: "Sales", bn: "বিক্রয়", value: s.salesValue, kind: "money" }, { en: "Closing stock (cost)", bn: "সমাপনী মজুদ", value: stock, kind: "money" }],
    cols: [{ en: "Date", bn: "তারিখ", kind: "date" }, { en: "Purchase value", bn: "ক্রয় মূল্য", kind: "money" }, { en: "Input VAT", bn: "উপকরণ কর", kind: "money" }, { en: "Sales value", bn: "বিক্রয় মূল্য", kind: "money" }, { en: "Output VAT", bn: "উৎপাদ কর", kind: "money" }, { en: "Stock balance", bn: "মজুদ স্থিতি", kind: "money" }],
    rows, totals: ["Total", sumBy(s.grns, g => g.value), s.input, s.salesValue, s.output, stock],
    note: { en: "Mushak-6.2.1 combined purchase-sales register for traders; stock at cost (layout unverified).", bn: "মূসক-৬.২.১ ক্রয়-বিক্রয় হিসাব পুস্তক (ব্যবসায়ী)।" },
  };
}
function m610(db: ShopDb, p: ReportParams): ReportOut {
  const sales = salesIn(db, p).filter(s => s.total > BIG_INVOICE).map(s => [s.createdAt, "Sale", s.invoiceNo, custName(db, s.customerId), "", s.total, s.vatTotal] as RCell[]);
  const buys = db.grns.filter(g => inRange(g.at, p) && inBranch(g.branchId, p) && g.total > BIG_INVOICE).map(g => { const v = grnVat(db, g); return [g.at, "Purchase", g.number, v.supplier, v.bin || "—", g.total, v.vat] as RCell[]; });
  const rows = [...sales, ...buys].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return {
    kpis: [{ en: "Sales over ৳2 lakh", bn: "২ লাখের বেশি বিক্রয়", value: sales.length, kind: "num" }, { en: "Purchases over ৳2 lakh", bn: "২ লাখের বেশি ক্রয়", value: buys.length, kind: "num" }],
    cols: [{ en: "Date", bn: "তারিখ", kind: "datetime" }, { en: "Type", bn: "ধরন" }, { en: "Document", bn: "দলিল" }, { en: "Party", bn: "পক্ষ" }, { en: "BIN", bn: "বিআইএন" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }, { en: "VAT", bn: "ভ্যাট", kind: "money" }],
    rows, note: { en: "Mushak-6.10: every invoice above ৳2,00,000 in the period (layout unverified).", bn: "মূসক-৬.১০: ২,০০,০০০ টাকার বেশি চালান।" },
  };
}
function m91(db: ShopDb, p: ReportParams): ReportOut {
  const s = vatSummary(db, p);
  const turnoverTax = db.settings.vat.status === "turnover" ? Math.round((sumBy(s.sales, x => x.total) - sumBy(s.rets, r => r.r.total)) * TURNOVER_TAX_PCT / 100) : 0;
  const rows: RCell[][] = [
    ["Sales value (ex VAT)", "বিক্রয় মূল্য", s.salesValue],
    ["Output VAT", "উৎপাদ কর", s.output],
    ["Supplementary duty", "সম্পূরক শুল্ক", s.sd],
    ["− Credit notes (6.7)", "− ক্রেডিট নোট", -s.creditVat],
    ["+ Debit notes (6.8)", "+ ডেবিট নোট", s.debitVat],
    ["Input VAT on purchases", "উপকরণ কর", s.input],
    ["− Not creditable", "− অযোগ্য", -s.ineligible],
    ["Creditable input VAT", "রেয়াতযোগ্য উপকরণ কর", s.eligible],
    ["Net VAT payable", "নিট প্রদেয় ভ্যাট", s.net],
    ...(db.settings.vat.status === "turnover" ? [["Turnover tax (4%)", "টার্নওভার কর (৪%)", turnoverTax] as RCell[]] : []),
  ];
  return {
    kpis: [
      { en: "Output VAT", bn: "উৎপাদ কর", value: s.output - s.creditVat + s.debitVat, kind: "money" },
      { en: "Creditable input", bn: "রেয়াতযোগ্য উপকরণ", value: s.eligible, kind: "money" },
      { en: db.settings.vat.status === "turnover" ? "Turnover tax due" : "Net payable", bn: db.settings.vat.status === "turnover" ? "প্রদেয় টার্নওভার কর" : "নিট প্রদেয়", value: db.settings.vat.status === "turnover" ? turnoverTax : s.net, kind: "money", tone: "danger" },
    ],
    cols: [{ en: "Line", bn: "বিবরণ" }, { en: "Line (bn)", bn: "বিবরণ (বাংলা)" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }],
    rows,
    note: { en: `Mushak-9.1 working summary. Return due by ${s.due} (15th of the next month). File on iVAS: this is a working, not the return.`, bn: `মূসক-৯.১ কার্যপত্র। দাখিলের শেষ তারিখ ${s.due}। iVAS-এ দাখিল করুন।` },
  };
}
function m67(db: ShopDb, p: ReportParams): ReportOut {
  const rets = returnsIn(db, p).map(r => ({ r, ...returnParts(db, r) }));
  return {
    kpis: [{ en: "Credit notes", bn: "ক্রেডিট নোট", value: rets.length, kind: "num" }, { en: "VAT reversed", bn: "ফেরত ভ্যাট", value: sumBy(rets, r => r.vat), kind: "money" }],
    cols: [{ en: "Credit note", bn: "ক্রেডিট নোট" }, { en: "Date", bn: "তারিখ", kind: "datetime" }, { en: "Original invoice", bn: "মূল চালান" }, { en: "Buyer", bn: "ক্রেতা" }, { en: "Value ex VAT", bn: "মূল্য", kind: "money" }, { en: "VAT", bn: "ভ্যাট", kind: "money" }, { en: "Total", bn: "মোট", kind: "money" }, { en: "Reason", bn: "কারণ" }],
    rows: rets.map(({ r, base, vat }) => { const s = db.sales.find(x => x.id === r.saleId); return [r.number, r.at, s?.invoiceNo ?? "—", custName(db, s?.customerId), base, vat, r.total, r.reason]; }),
    totals: ["Total", null, null, null, sumBy(rets, r => r.base), sumBy(rets, r => r.vat), sumBy(rets, r => r.r.total), null],
    note: { en: "Mushak-6.7: one credit note per return, linked to the original invoice (numbering unverified).", bn: "মূসক-৬.৭: প্রতিটি ফেরতের ক্রেডিট নোট।" },
  };
}
function m68(db: ShopDb, p: ReportParams): ReportOut {
  const notes = db.debitNotes.filter(n => inRange(n.at, p) && inBranch(db.sales.find(s => s.id === n.saleId)?.branchId, p));
  return {
    kpis: [{ en: "Debit notes", bn: "ডেবিট নোট", value: notes.length, kind: "num" }, { en: "Extra VAT", bn: "অতিরিক্ত ভ্যাট", value: sumBy(notes, n => n.vat), kind: "money" }],
    cols: [{ en: "Debit note", bn: "ডেবিট নোট" }, { en: "Date", bn: "তারিখ", kind: "datetime" }, { en: "Original invoice", bn: "মূল চালান" }, { en: "Amount", bn: "পরিমাণ", kind: "money" }, { en: "VAT", bn: "ভ্যাট", kind: "money" }, { en: "Reason", bn: "কারণ" }],
    rows: notes.map(n => [n.number, n.at, db.sales.find(s => s.id === n.saleId)?.invoiceNo ?? "—", n.amount, n.vat, n.reason]),
    totals: ["Total", null, null, sumBy(notes, n => n.amount), sumBy(notes, n => n.vat), null],
    note: { en: "Mushak-6.8: issued when a price goes up after the invoice (numbering unverified).", bn: "মূসক-৬.৮: চালানের পরে দাম বাড়লে।" },
  };
}
function m65(db: ShopDb, p: ReportParams): ReportOut {
  const list = db.transfers.filter(t => t.sentAt && inRange(t.sentAt, p) && (p.branchId === "all" || t.fromBranchId === p.branchId || t.toBranchId === p.branchId));
  const value = (t: (typeof list)[number]) => sumBy(t.lines, l => Math.round(l.qty * (db.levels[`${l.productId}|${t.fromBranchId}`]?.avgCost ?? db.products.find(x => x.id === l.productId)?.cost ?? 0)));
  return {
    kpis: [{ en: "Transfer notes", bn: "স্থানান্তর পত্র", value: list.length, kind: "num" }, { en: "Value at cost", bn: "ক্রয়মূল্যে", value: sumBy(list, value), kind: "money" }],
    cols: [{ en: "Transfer", bn: "স্থানান্তর" }, { en: "Sent", bn: "প্রেরণ", kind: "datetime" }, { en: "From", bn: "থেকে" }, { en: "To", bn: "প্রতি" }, { en: "Items", bn: "পণ্য" }, { en: "Value", bn: "মূল্য", kind: "money" }, { en: "Status", bn: "অবস্থা" }],
    rows: list.map(t => [t.number, t.sentAt!, p.names.branch(t.fromBranchId), p.names.branch(t.toBranchId), t.lines.map(l => `${pname(db, l.productId)} ×${l.qty}`).join(", "), value(t), t.status.replace(/_/g, " ")]),
    note: { en: "Mushak-6.5: transfer of goods between the shop's own branches (layout unverified).", bn: "মূসক-৬.৫: নিজস্ব শাখার মধ্যে পণ্য স্থানান্তর।" },
  };
}
function turnover(db: ShopDb, p: ReportParams): ReportOut {
  const t = rollingTurnover(db, p.now);
  const status = db.settings.vat.status;
  return {
    kpis: [
      { en: "Rolling 12-month turnover", bn: "১২ মাসের টার্নওভার", value: t.total, kind: "money", tone: t.near ? "warning" : t.crossed.length && status !== "vat" ? "danger" : undefined },
      { en: t.next ? "Of the next threshold" : "Above ৳50 lakh", bn: t.next ? "পরবর্তী সীমার" : "৫০ লাখের ওপরে", value: t.pctOfNext, kind: "pct" },
      ...(status === "turnover" ? [{ en: "Turnover tax (4%) on 12 months", bn: "১২ মাসের টার্নওভার কর (৪%)", value: Math.round(t.total * TURNOVER_TAX_PCT / 100), kind: "money" as const }] : []),
    ],
    chart: { kind: "bar", money: true, points: t.months.map(m => ({ label: m.month.slice(5) + "/" + m.month.slice(2, 4), value: m.total })) },
    cols: [{ en: "Month", bn: "মাস" }, { en: "On DevEngine", bn: "ডেভইঞ্জিনে", kind: "money" }, { en: "Brought forward", bn: "আগের হিসাব", kind: "money" }, { en: "Turnover", bn: "টার্নওভার", kind: "money" }],
    rows: [...t.months].reverse().map(m => [m.month, m.sales, m.before, m.total]),
    totals: ["12 months", sumBy(t.months, m => m.sales), sumBy(t.months, m => m.before), t.total],
    note: { en: "Markers at ৳30 lakh and ৳50 lakh. Home warns at 90% of a threshold. Thresholds unverified: check with an accountant.", bn: "৩০ লাখ ও ৫০ লাখে সীমা। ৯০%-এ সতর্কতা। সীমা যাচাই করা হয়নি।" },
  };
}

export const VAT_REPORTS: ReportDef[] = [
  R("vat-9.1", "vat", "Monthly VAT summary (9.1)", "মাসিক ভ্যাট সারাংশ (৯.১)", "Output VAT − creditable input VAT = net payable, with the due date.", "উৎপাদ কর − রেয়াত = নিট প্রদেয়।", "reports.vat_mushak", "receipt", m91),
  R("mushak-6.1", "vat", "Purchase register (6.1)", "ক্রয় হিসাব পুস্তক (৬.১)", "Every goods receipt with supplier BIN and input VAT.", "প্রতিটি ক্রয়, বিআইএন ও উপকরণ করসহ।", "reports.vat_mushak", "purchases", m61),
  R("mushak-6.2", "vat", "Sales register (6.2)", "বিক্রয় হিসাব পুস্তক (৬.২)", "Every invoice with value, SD and VAT.", "প্রতিটি চালান, মূল্য ও ভ্যাটসহ।", "reports.vat_mushak", "sales", m62),
  R("mushak-6.2.1", "vat", "Purchase-sales register (6.2.1)", "ক্রয়-বিক্রয় পুস্তক (৬.২.১)", "Day by day for traders, with the stock balance.", "ব্যবসায়ীর দৈনিক হিসাব, মজুদসহ।", "reports.vat_mushak", "layers", m621),
  R("mushak-6.10", "vat", "Invoices over ৳2 lakh (6.10)", "২ লাখের বেশি চালান (৬.১০)", "Sales and purchases above ৳2,00,000.", "২,০০,০০০ টাকার বেশি ক্রয়-বিক্রয়।", "reports.vat_mushak", "alertCircle", m610),
  R("mushak-6.7", "vat", "Credit notes (6.7)", "ক্রেডিট নোট (৬.৭)", "Returns, with the VAT reversed.", "ফেরত ও ফেরত ভ্যাট।", "reports.vat_mushak", "undo", m67),
  R("mushak-6.8", "vat", "Debit notes (6.8)", "ডেবিট নোট (৬.৮)", "Price increases after the invoice.", "চালানের পরে মূল্যবৃদ্ধি।", "reports.vat_mushak", "arrowUp", m68),
  R("mushak-6.5", "vat", "Transfer notes (6.5)", "স্থানান্তর পত্র (৬.৫)", "Goods moved between your branches.", "শাখার মধ্যে পণ্য স্থানান্তর।", "reports.vat_mushak", "truck", m65),
  R("turnover", "vat", "Turnover monitor", "টার্নওভার মনিটর", "Rolling 12-month turnover against ৳30 and ৳50 lakh.", "৩০ ও ৫০ লাখের বিপরীতে ১২ মাসের টার্নওভার।", "reports.basic", "trendUp", turnover, false),
];
