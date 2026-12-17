// VAT registers and forms. Columns follow the official NBR forms one by one (read on 16 Dec 2026 from the PDFs on
// nbr.gov.bd; 6.7 and 6.8 from a published copy of the same forms, as NBR's own file could not be found).
import { NO_CREDIT, VAT_RULES, returnDue, type Turnover } from "../vat.ts";
import type { BookEntry, BookFact, Facts, PurchaseFact } from "./facts.ts";
import { round3, sumBy, type MushakForm, type RCell, type RCol, type ReportOut } from "./kit.ts";

type Two = [string, string];
const c = (en: string, bn: string, kind?: RCol["kind"], group?: Two): RCol => ({ en, bn, ...(kind ? { kind } : {}), ...(group ? { group } : {}) });
const nz = (n: number) => n || null;

// ── the monthly return: workings for Mushak-9.1, or 9.2 for turnover tax ─────────
/** Where a purchase goes in part 4 of the 9.1, split when only a part of its VAT is creditable. */
function purchaseNotes(p: PurchaseFact): { note: number; value: number; vat: number }[] {
  if (p.reason === "no_bin") return [{ note: 21, value: p.value, vat: p.vat }];
  if (p.reason === "no_invoice" || p.reason === "not_bank") return [{ note: 22, value: p.value, vat: p.vat }];
  if (!p.vat) return [{ note: 12, value: p.value, vat: 0 }];
  const part = Math.round((p.value * p.credit) / p.vat), standard = p.vat / Math.max(1, p.value) > 0.145;
  return [{ note: standard ? 14 : 16, value: part, vat: p.credit }, { note: 22, value: p.value - part, vat: p.vat - p.credit }].filter((x) => x.value || x.vat);
}
export type VatSummary = { salesValue: number; output: number; sd: number; credit: number; debit: number; input: number; creditable: number; net: number; turnoverTax: number; due: string };
export function vatSummary(f: Facts["vat-9.1"], to: Date): VatSummary {
  const salesValue = sumBy(f.sales, (s) => s.value), output = sumBy(f.sales, (s) => s.vat), creditable = sumBy(f.purchases, (p) => p.credit);
  return {
    salesValue, output, sd: sumBy(f.sales, (s) => s.sd) - f.credit.sd, credit: f.credit.vat, debit: f.debit.vat, input: sumBy(f.purchases, (p) => p.vat), creditable, net: output - creditable + f.debit.vat - f.credit.vat,
    turnoverTax: Math.max(0, Math.round(((salesValue - f.credit.value + f.debit.value) * VAT_RULES.turnoverTaxPct) / 100)), due: returnDue(to),
  };
}
const NOTE: Record<number, Two> = {
  3: ["Exempt goods and services", "অব্যাহতিপ্রাপ্ত পণ্য/সেবা"], 4: ["Standard rate (15%)", "আদর্শ হারের পণ্য/সেবা"], 8: ["Retail, wholesale and trade (below 15%)", "খুচরা/পাইকারী ভিত্তিক সরবরাহ"], 9: ["Total sales and tax", "মোট বিক্রয়মূল্য ও মোট প্রদেয় কর"],
  12: ["Exempt purchases (local)", "অব্যাহতিপ্রাপ্ত পণ্য/সেবা (স্থানীয়)"], 14: ["Standard-rate purchases (local)", "আদর্শ হারের পণ্য/সেবা (স্থানীয়)"], 16: ["Purchases at other rates (local)", "আদর্শ হার ব্যতীত অন্যান্য হার (স্থানীয়)"],
  21: ["Not creditable: unregistered suppliers", "রেয়াতযোগ্য নয়: অনিবন্ধিত প্রতিষ্ঠান হইতে"], 22: ["Not creditable: for sales below 15%, or papers missing", "রেয়াতযোগ্য নয়: ১৫%-এর কম হারে বিক্রি বা কাগজ নেই"], 24: ["Total input tax credit", "মোট উপকরণ কর রেয়াত"],
  27: ["Debit notes", "ডেবিট নোটের জন্য"], 29: ["Total increasing adjustment", "মোট বৃদ্ধিকারী সমন্বয়"], 33: ["Credit notes", "ক্রেডিট নোট ইস্যুর জন্য"], 35: ["Total decreasing adjustment", "মোট হ্রাসকারী সমন্বয়"],
  36: ["VAT payable this period (9 − 24 + 29 − 35)", "বর্তমান করমেয়াদে প্রদেয় মোট মূসক (৯খ−২৪খ+২৯−৩৫)"], 38: ["Supplementary duty payable this period", "বর্তমান করমেয়াদে প্রদেয় মোট সম্পূরক শুল্ক"],
};
export function monthlyReturn(f: Facts["vat-9.1"], to: Date): ReportOut {
  const s = vatSummary(f, to);
  if (f.status === "turnover") return turnoverReturn(f, s);
  const sale = (want: (rate: number) => boolean) => { const xs = f.sales.filter((x) => want(x.rate)); return { value: sumBy(xs, (x) => x.value), vat: sumBy(xs, (x) => x.vat), sd: sumBy(xs, (x) => x.sd) }; };
  const buys = new Map<number, { value: number; vat: number }>();
  for (const x of f.purchases.flatMap(purchaseNotes)) { const a = buys.get(x.note) ?? { value: 0, vat: 0 }; buys.set(x.note, { value: a.value + x.value, vat: a.vat + x.vat }); }
  const row = (note: number, value: number | null, vat: number | null, sd: number | null = null): RCell[] => [note, NOTE[note][0], NOTE[note][1], value, vat, sd];
  const line = (note: number, x: { value: number; vat: number; sd: number }) => row(note, x.value, x.vat, x.sd);
  const reasons = new Map<string, number>();
  for (const p of f.purchases) if (p.reason && p.vat > p.credit) reasons.set(NO_CREDIT[p.reason][0], (reasons.get(NO_CREDIT[p.reason][0]) ?? 0) + p.vat - p.credit);
  const left = [...reasons].map(([why, vat]) => `${why}: Tk ${(vat / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`).join("; ");
  return {
    kpis: [
      { en: "VAT on sales, adjusted", bn: "উৎপাদ কর (সমন্বিত)", value: s.output - s.credit + s.debit, kind: "money" }, { en: "Input credit", bn: "উপকরণ কর রেয়াত", value: s.creditable, kind: "money" },
      s.net >= 0 ? { en: "VAT payable", bn: "প্রদেয় মূসক", value: s.net, kind: "money", tone: "danger" } : { en: "Carried to next month", bn: "পরবর্তী মাসে জের", value: -s.net, kind: "money", tone: "success" },
    ],
    cols: [c("Note", "নোট", "num"), c("Line", "বিবরণ (ইংরেজি)"), c("Line (Bangla)", "বিবরণ"), c("Value", "মূল্য (ক)", "money"), c("VAT", "মূসক (খ)", "money"), c("SD", "এসডি (গ)", "money")],
    rows: [
      line(3, sale((r) => r === 0)), line(4, sale((r) => r >= 15)), line(8, sale((r) => r > 0 && r < 15)), row(9, s.salesValue, s.output, sumBy(f.sales, (x) => x.sd)),
      ...[12, 14, 16, 21, 22].map((n) => row(n, buys.get(n)?.value ?? 0, buys.get(n)?.vat ?? 0)), row(24, null, s.creditable),
      row(27, null, s.debit), row(29, null, s.debit), row(33, null, s.credit), row(35, null, s.credit), row(36, null, s.net), row(38, null, null, s.sd),
    ],
    form: { no: "৯.১", title: ["Workings for the VAT return", "মূল্য সংযোজন কর দাখিলপত্রের কার্যপত্র"], rule: "বিধি ৪৭ এর উপ-বিধি (১) দ্রষ্টব্য" },
    note: {
      en: `The figures for your Mushak-9.1, by its note numbers. Due by ${s.due} (the next working day if that is a holiday); you file it yourself on the NBR e-VAT site. Exports, imports, tax withheld at source, the balance brought forward and treasury deposits are not in DevEngine: add them when you file.${left ? ` VAT left out of the credit: ${left}.` : ""}`,
      bn: `মূসক-৯.১ এর নোট নম্বর অনুযায়ী হিসাব। শেষ তারিখ ${s.due} (ছুটির দিন হলে পরের কার্যদিবস)। এনবিআরের ই-ভ্যাট সাইটে নিজে দাখিল করুন। রপ্তানি, আমদানি, উৎসে কর্তন, আগের জের ও ট্রেজারি জমা এখানে নেই: দাখিলের সময় যোগ করুন।`,
    },
  };
}
function turnoverReturn(f: Facts["vat-9.1"], s: VatSummary): ReportOut {
  const net = s.salesValue - f.credit.value + f.debit.value;
  return {
    kpis: [{ en: "Turnover this month", bn: "এ মাসের টার্নওভার", value: net, kind: "money" }, { en: "Turnover tax (4%)", bn: "টার্নওভার কর (৪%)", value: s.turnoverTax, kind: "money", tone: "danger" }],
    cols: [c("Note", "নোট", "num"), c("Line", "বিবরণ (ইংরেজি)"), c("Line (Bangla)", "বিবরণ"), c("Value", "মূল্য (ক)", "money"), c("Turnover tax", "টার্নওভার কর (খ)", "money")],
    rows: [
      [4, "Sales, less returns", "আদর্শ হারের পণ্য/সেবা (ফেরত বাদে)", net, s.turnoverTax], [5, "Total sales and turnover tax", "মোট বিক্রয়মূল্য ও মোট টার্নওভার কর", net, s.turnoverTax],
      [11, "Total purchases", "মোট উপকরণ ক্রয় মূল্য ও কর", sumBy(f.purchases, (p) => p.value), s.input], [12, "Tax payable this period", "বর্তমান করমেয়াদে প্রদেয় মোট কর (৫খ)", null, s.turnoverTax],
    ],
    form: { no: "৯.২", title: ["Workings for the turnover tax return", "টার্নওভার কর দাখিলপত্রের কার্যপত্র"], rule: "বিধি ৪৭ এর উপ-বিধি (১) দ্রষ্টব্য" },
    note: {
      en: `The figures for your Mushak-9.2. Due by ${s.due} (the next working day if that is a holiday). 4% applies until the government gazettes a fixed amount for your trade and area (at most ৳2 lakh). Exempt goods belong in note 3: move them when you file. Nothing paid on purchases can be deducted.`,
      bn: `মূসক-৯.২ এর হিসাব। শেষ তারিখ ${s.due} (ছুটির দিন হলে পরের কার্যদিবস)। আপনার খাত ও অঞ্চলের নির্দিষ্ট পরিমাণ (সর্বোচ্চ ২ লাখ টাকা) প্রজ্ঞাপন না হওয়া পর্যন্ত ৪%। ক্রয়ের কর রেয়াত নেওয়া যায় না।`,
    },
  };
}

// ── registers 6.1, 6.2 and 6.2.1 ─────────────────────────────────────────────────
type Running = { entry: BookEntry; open: { qty: number; value: number } | null; close: { qty: number; value: number } | null };
/** Each product's goods in order of time, with its balance before and after. */
function running(f: BookFact): Running[] {
  const now = new Map(Object.entries(f.opening).map(([k, v]) => [k, { ...v }]));
  return [...f.entries].sort((a, b) => a.product.localeCompare(b.product) || a.productId.localeCompare(b.productId) || a.at.localeCompare(b.at)).map((entry) => {
    if (!entry.stock) return { entry, open: null, close: null };
    const open = now.get(entry.productId) ?? { qty: 0, value: 0 };
    const close = { qty: round3(open.qty + entry.stock.qty), value: open.value + entry.stock.value };
    now.set(entry.productId, close);
    return { entry, open, close };
  });
}
const FOOT = "* যেই ক্ষেত্রে অনিবন্ধিত ব্যক্তির নিকট হইতে পণ্য ক্রয় বা অনিবন্ধিত ব্যক্তির নিকট পণ্য বিক্রয় করা হইবে সেইক্ষেত্রে উক্ত ব্যক্তির পূর্ণাঙ্গ নাম, ঠিকানা ও জাতীয় পরিচয়পত্র নম্বর উল্লেখ করিতে হইবে।";
const OPEN: Two = ["Opening stock", "প্রারম্ভিক জের"], CLOSE: Two = ["Closing stock", "প্রান্তিক জের"], SELLER: Two = ["Seller", "বিক্রেতার তথ্য"], BUYER: Two = ["Buyer", "ক্রেতার তথ্য"];
const qty = (g?: Two) => c("Quantity", "পরিমাণ (একক)", "num", g), value = (g?: Two) => c("Value (without tax)", "মূল্য (সকল প্রকার কর ব্যতীত)", "money", g);
const party = (g: Two) => [c("Name", "নাম", undefined, g), c("Address", "ঠিকানা", undefined, g), c("BIN / NID", "নিবন্ধন/তালিকাভুক্তি/জাতীয় পরিচয়পত্র নং", undefined, g)];
const doc = (g: Two) => [c("Number", "নম্বর", undefined, g), c("Date", "তারিখ", "date", g)];
const who = (e: BookEntry): RCell[] => [e.party.name, e.party.address, e.party.id];
const stockNote = { en: "Stock balances are at cost. Each product is followed through the month; goods moved for another reason (a return, a transfer, a count) are in the remarks.", bn: "মজুদের মূল্য ক্রয়মূল্যে। প্রতিটি পণ্য আলাদাভাবে দেখানো; ফেরত, স্থানান্তর বা গণনার পরিবর্তন মন্তব্যে।" };

/** The book of a shop that resells goods: purchases and sales together (rule 40(1)(khakha)). */
export function tradeBook(f: BookFact): ReportOut {
  const rows = running(f), bought = f.entries.filter((e) => e.kind === "purchase"), sold = f.entries.filter((e) => e.kind === "sale");
  const buy: Two = ["Purchase", "ক্রয়"], all: Two = ["Total goods", "মোট পণ্য"], goods: Two = ["Goods sold", "বিক্রিত/সরবরাহকৃত পণ্যের বিবরণ"];
  return {
    kpis: [{ en: "Purchases (ex VAT)", bn: "ক্রয় (ভ্যাট ছাড়া)", value: sumBy(bought, (e) => e.value), kind: "money" }, { en: "Sales (ex VAT)", bn: "বিক্রয় (ভ্যাট ছাড়া)", value: sumBy(sold, (e) => e.value), kind: "money" }, { en: "VAT on sales", bn: "বিক্রয়ের মূসক", value: sumBy(sold, (e) => e.vat), kind: "money" }],
    cols: [
      c("No.", "ক্রমিক সংখ্যা", "num"), c("Date", "তারিখ", "date"), qty(OPEN), value(OPEN), qty(buy), value(buy), qty(all), value(all), ...party(SELLER), ...doc(["Purchase invoice / bill of entry", "ক্রয় চালানপত্র/বিল অব এন্ট্রি"]),
      c("Description", "বিবরণ", undefined, goods), qty(goods), c("Taxable value", "করযোগ্য মূল্য", "money", goods), c("SD", "সম্পূরক শুল্ক", "money", goods), c("VAT", "মূসক", "money", goods), ...party(BUYER), ...doc(["Sales invoice", "বিক্রয় চালানপত্র"]), qty(CLOSE), value(CLOSE), c("Remarks", "মন্তব্য"),
    ],
    rows: rows.map(({ entry: e, open, close }, i): RCell[] => {
      const b = e.kind === "purchase", s = e.kind === "sale", none = [null, null, null];
      return [
        i + 1, e.at, open?.qty ?? null, open?.value ?? null, b ? e.qty : null, b ? e.value : null, open && b ? round3(open.qty + e.qty) : (open?.qty ?? null), open && b ? open.value + e.value : (open?.value ?? null),
        ...(b ? who(e) : none), b ? e.doc : null, b ? e.docAt : null, e.product, s ? e.qty : null, s ? e.value : null, s ? nz(e.sd) : null, s ? e.vat : null, ...(s ? who(e) : none), s ? e.doc : null, s ? e.docAt : null, close?.qty ?? null, close?.value ?? null, e.remark,
      ];
    }),
    form: { no: "৬.২.১", title: ["Purchase and sales book (for traders)", "ক্রয়-বিক্রয় হিসাব (পণ্য বা সেবা প্রক্রিয়াকরণে সম্পৃক্ত নয় (ব্যবসায়ী) এমন নিবন্ধিত বা তালিকাভুক্ত ব্যক্তির জন্য প্রযোজ্য)"], rule: "বিধি ৪০ এর উপ-বিধি (১) এর দফা (খখ) ও বিধি ৪১(ক) দ্রষ্টব্য", foot: FOOT },
    note: stockNote,
  };
}
const makers = { en: "For shops that make or process goods. A shop that only resells keeps the 6.2.1 book instead.", bn: "যারা পণ্য উৎপাদন বা প্রক্রিয়াকরণ করেন তাদের জন্য। শুধু কেনাবেচা করলে ৬.২.১ রাখুন।" };
export function purchaseBook(f: BookFact): ReportOut {
  const rows = running(f).filter((r) => r.entry.kind === "purchase"), all = rows.map((r) => r.entry), goods: Two = ["Goods bought", "ক্রয়কৃত উপকরণ"];
  return {
    kpis: [{ en: "Purchases (ex VAT)", bn: "ক্রয় (ভ্যাট ছাড়া)", value: sumBy(all, (e) => e.value), kind: "money" }, { en: "VAT paid on them", bn: "উপকরণ কর", value: sumBy(all, (e) => e.vat), kind: "money" }],
    cols: [
      c("No.", "ক্রমিক সংখ্যা", "num"), c("Date", "তারিখ", "date"), qty(OPEN), value(OPEN), ...doc(["Invoice / bill of entry", "চালানপত্র/বিল অব এন্ট্রি"]), ...party(SELLER), c("Description", "বিবরণ", undefined, goods), qty(goods), value(goods), c("SD", "সম্পূরক শুল্ক", "money", goods), c("VAT", "মূসক", "money", goods),
      qty(["Used in production", "উৎপাদনে ব্যবহার"]), value(["Used in production", "উৎপাদনে ব্যবহার"]), qty(CLOSE), value(CLOSE), c("Remarks", "মন্তব্য"),
    ],
    rows: rows.map(({ entry: e, open, close }, i): RCell[] => [i + 1, e.at, open?.qty ?? null, open?.value ?? null, e.doc, e.docAt, ...who(e), e.product, e.qty, e.value, nz(e.sd), e.vat, null, null, close?.qty ?? null, close?.value ?? null, e.remark]),
    form: { no: "৬.১", title: ["Purchase book", "ক্রয় হিসাব পুস্তক"], rule: "বিধি ৪০ এর উপ-বিধি (১) এর দফা (ক) এবং বিধি ৪১ এর দফা (ক) দ্রষ্টব্য", foot: FOOT }, note: makers,
  };
}
export function salesBook(f: BookFact): ReportOut {
  const rows = running(f).filter((r) => r.entry.kind === "sale"), all = rows.map((r) => r.entry), goods: Two = ["Goods sold", "বিক্রিত পণ্যের বিবরণ"], made: Two = ["Production", "উৎপাদন"];
  return {
    kpis: [{ en: "Taxable value", bn: "করযোগ্য মূল্য", value: sumBy(all, (e) => e.value), kind: "money" }, { en: "VAT on sales", bn: "উৎপাদ কর", value: sumBy(all, (e) => e.vat), kind: "money" }, { en: "Invoices", bn: "চালান", value: new Set(all.map((e) => e.doc)).size, kind: "num" }],
    cols: [
      c("No.", "ক্রমিক সংখ্যা", "num"), c("Date", "তারিখ", "date"), qty(OPEN), value(OPEN), qty(made), value(made), ...party(BUYER), ...doc(["Sales invoice", "চালানপত্রের বিবরণ"]), c("Description", "বিবরণ", undefined, goods), qty(goods), c("Taxable value", "করযোগ্য মূল্য", "money", goods), c("SD", "সম্পূরক শুল্ক", "money", goods),
      c("VAT", "মূসক", "money", goods), qty(CLOSE), value(CLOSE), c("Remarks", "মন্তব্য"),
    ],
    rows: rows.map(({ entry: e, open, close }, i): RCell[] => [i + 1, e.at, open?.qty ?? null, open?.value ?? null, null, null, ...who(e), e.doc, e.docAt, e.product, e.qty, e.value, nz(e.sd), e.vat, close?.qty ?? null, close?.value ?? null, e.remark]),
    form: { no: "৬.২", title: ["Sales book", "বিক্রয় হিসাব পুস্তক"], rule: "বিধি ৪০ এর উপ-বিধি (১) এর দফা (খ) এবং বিধি ৪১ এর দফা (ক) দ্রষ্টব্য", foot: FOOT }, note: makers,
  };
}

// ── lists of documents ───────────────────────────────────────────────────────────
export function bigInvoices({ rows }: Facts["mushak-6.10"]): ReportOut {
  const of = (side: "purchase" | "sale") => rows.filter((r) => r.side === side).sort((a, b) => a.at.localeCompare(b.at));
  const buys = of("purchase"), sales = of("sale"), list = (xs: typeof rows, part: string) => xs.map((r, i): RCell[] => [part, i + 1, r.doc, r.at, r.value, r.party.name, r.party.address, r.party.id]);
  const missing = rows.filter((r) => !r.party.id).length;
  return {
    kpis: [{ en: "Purchases over ৳2 lakh", bn: "২ লাখের বেশি ক্রয়", value: buys.length, kind: "num" }, { en: "Sales over ৳2 lakh", bn: "২ লাখের বেশি বিক্রয়", value: sales.length, kind: "num" }, { en: "Without a BIN or NID", bn: "বিআইএন/এনআইডি নেই", value: missing, kind: "num", ...(missing ? { tone: "danger" as const } : {}) }],
    cols: [c("Part", "অংশ"), c("No.", "ক্রমিক নং", "num"), c("Invoice no.", "চালানপত্র নং"), c("Issued", "ইস্যুর তারিখ", "date"), c("Value", "মূল্য", "money"), c("Name", "ক্রেতা/বিক্রেতার নাম"), c("Address", "ঠিকানা"), c("BIN / NID", "বিআইএন/জাতীয় পরিচয়পত্র নং")],
    rows: [...list(buys, "ক: ক্রয়"), ...list(sales, "খ: বিক্রয়")],
    form: { no: "৬.১০", title: ["Invoices above Tk 2 lakh", "২ (দুই) লক্ষ টাকার অধিক মূল্যমানের ক্রয়-বিক্রয় চালানপত্রের তথ্য"], rule: "বিধি ৪২ এর উপ-বিধি (১) দ্রষ্টব্য" },
    note: { en: "Filed together with the monthly return. Every line needs the other side's BIN, or their NID when they have none.", bn: "মাসিক দাখিলপত্রের সাথে জমা দিতে হয়। প্রতিটি লাইনে অপর পক্ষের বিআইএন বা এনআইডি লাগে।" },
  };
}
export function creditNotes({ rows }: Facts["mushak-6.7"]): ReportOut {
  const T = (k: "value" | "sd" | "vat" | "total") => sumBy(rows, (r) => r[k]);
  return {
    kpis: [{ en: "Credit notes", bn: "ক্রেডিট নোট", value: rows.length, kind: "num" }, { en: "VAT taken back", bn: "ফেরত ভ্যাট", value: T("vat"), kind: "money" }],
    cols: [c("Credit note", "ক্রেডিট নোট"), c("Date", "তারিখ", "datetime"), c("Original invoice", "মূল চালান"), c("Buyer", "ক্রেতা"), c("Value ex VAT", "মূল্য", "money"), c("SD", "সম্পূরক শুল্ক", "money"), c("VAT", "ভ্যাট", "money"), c("Total", "মোট", "money"), c("Reason", "কারণ")],
    rows: rows.map((r) => [r.number, r.at, r.invoiceNo, r.buyer, r.value, r.sd, r.vat, r.total, r.reason]), totals: ["Total", null, null, null, T("value"), T("sd"), T("vat"), T("total"), null], ids: rows.map((r) => r.id),
    note: { en: "One credit note per return. Print form puts it on the Mushak-6.7 form.", bn: "প্রতিটি ফেরতের একটি ক্রেডিট নোট। মূসক-৬.৭ ফরমে ছাপতে ‘ফরম প্রিন্ট’ চাপুন।" },
  };
}
export function debitNotes({ rows }: Facts["mushak-6.8"]): ReportOut {
  const amount = sumBy(rows, (r) => r.amount), vat = sumBy(rows, (r) => r.vat);
  return {
    kpis: [{ en: "Debit notes", bn: "ডেবিট নোট", value: rows.length, kind: "num" }, { en: "Extra VAT", bn: "অতিরিক্ত ভ্যাট", value: vat, kind: "money" }],
    cols: [c("Debit note", "ডেবিট নোট"), c("Date", "তারিখ", "datetime"), c("Original invoice", "মূল চালান"), c("Buyer", "ক্রেতা"), c("Amount", "পরিমাণ", "money"), c("VAT", "ভ্যাট", "money"), c("Reason", "কারণ")],
    rows: rows.map((r) => [r.number, r.at, r.invoiceNo, r.buyer, r.amount, r.vat, r.reason]), totals: ["Total", null, null, null, amount, vat, null], ids: rows.map((r) => r.id),
    note: { en: "Issued when a price goes up after the invoice. It corrects the VAT only: take the extra money through the customer's khata. Print form puts it on the Mushak-6.8 form.", bn: "চালানের পরে দাম বাড়লে। এটি শুধু ভ্যাট ঠিক করে: বাড়তি টাকা গ্রাহকের খাতায় নিন। মূসক-৬.৮ ফরমে ছাপতে ‘ফরম প্রিন্ট’ চাপুন।" },
  };
}
export function transferNotes({ rows }: Facts["mushak-6.5"]): ReportOut {
  const cost = { need: "cost" as const };
  return {
    kpis: [{ en: "Transfer notes", bn: "স্থানান্তর পত্র", value: rows.length, kind: "num" }, { en: "Value at cost", bn: "ক্রয়মূল্যে", value: sumBy(rows, (r) => r.value), kind: "money", ...cost }],
    cols: [c("Transfer", "স্থানান্তর"), c("Sent", "প্রেরণ", "datetime"), c("From", "থেকে"), c("To", "প্রতি"), c("Items", "পণ্য"), { ...c("Value", "মূল্য", "money"), ...cost }, c("Status", "অবস্থা")],
    rows: rows.map((r) => [r.number, r.at, r.from, r.to, r.items, r.value, r.status.replace(/_/g, " ")]), ids: rows.map((r) => r.id),
    note: { en: "Goods moved between the shop's own branches. Print form puts it on the Mushak-6.5 form.", bn: "নিজস্ব শাখার মধ্যে পণ্য স্থানান্তর। মূসক-৬.৫ ফরমে ছাপতে ‘ফরম প্রিন্ট’ চাপুন।" },
  };
}

export function turnoverReport({ turnover: t, status }: { turnover: Turnover; status: Facts["turnover"]["status"] }): ReportOut {
  return {
    kpis: [
      { en: "Turnover of 12 months", bn: "১২ মাসের টার্নওভার", value: t.total, kind: "money", ...(status !== "vat" && t.near ? { tone: "warning" as const } : status !== "vat" && t.crossed.length ? { tone: "danger" as const } : {}) },
      { en: t.next ? "Of the next limit" : "Above ৳50 lakh", bn: t.next ? "পরবর্তী সীমার" : "৫০ লাখের ওপরে", value: t.pctOfNext, kind: "pct" },
    ],
    chart: { kind: "bar", money: true, points: t.months.map((m) => ({ label: `${m.month.slice(5)}/${m.month.slice(2, 4)}`, value: m.total })) },
    cols: [c("Month", "মাস"), c("On DevEngine", "ডেভইঞ্জিনে", "money"), c("Before DevEngine", "আগের হিসাব", "money"), c("Turnover", "টার্নওভার", "money")],
    rows: [...t.months].reverse().map((m) => [m.month, m.sales, m.before, m.total]), totals: ["12 months", sumBy(t.months, (m) => m.sales), sumBy(t.months, (m) => m.before), t.total],
    note: {
      en: "Above ৳30 lakh in 12 months a business enlists for turnover tax; above ৳50 lakh it registers for VAT. The law leaves out exempt goods: this figure counts every sale, so it warns early.",
      bn: "১২ মাসে ৩০ লাখের বেশি হলে টার্নওভার করে তালিকাভুক্তি, ৫০ লাখের বেশি হলে ভ্যাট নিবন্ধন। আইনে অব্যাহতিপ্রাপ্ত পণ্য বাদ: এখানে সব বিক্রি গণ্য, তাই সতর্কতা আগে আসে।",
    },
  };
}

// ── one document on its own form ─────────────────────────────────────────────────
export type MushakSide = { name: string; bin: string; address: string };
export type MushakDoc = {
  form: MushakForm; number: string; at: string; head: { bn: string; en: string; value: string }[]; cols: RCol[]; rows: RCell[][]; totals?: RCell[];
};
export type NoteFact = {
  kind: "credit" | "debit"; number: string; at: string; seller: MushakSide; buyer: MushakSide; invoice: { no: string; at: string }; reason: string;
  /** the invoice's own figures for these goods, and the change */ supply: { qty: number | null; value: number; vat: number; sd: number }; change: { qty: number | null; value: number; vat: number; sd: number };
};
const day = (iso: string) => new Date(new Date(iso).getTime() + 6 * 3_600_000).toISOString().slice(0, 10).split("-").reverse().join("/");
export function noteForm(n: NoteFact): MushakDoc {
  const credit = n.kind === "credit", inv: Two = ["Supply on the invoice", "চালানপত্রে উল্লিখিত সরবরাহ"], adj: Two = credit ? ["Decreasing adjustment", "হ্রাসকারী সমন্বয়ের সহিত সংশ্লিষ্ট"] : ["Increasing adjustment", "বৃদ্ধিকারী সমন্বয়ের সহিত সংশ্লিষ্ট"];
  const four = (g: Two) => [c("Value ¹", "মূল্য ১", "money", g), c("Quantity", "পরিমাণ", "num", g), c("VAT", "মূসকের পরিমাণ", "money", g), c("SD", "সম্পূরক শুল্কের পরিমাণ", "money", g)];
  const cells = (x: NoteFact["supply"]): RCell[] => [x.value, x.qty, x.vat, x.sd];
  return {
    form: { no: credit ? "৬.৭" : "৬.৮", title: credit ? ["Credit note", "ক্রেডিট নোট"] : ["Debit note", "ডেবিট নোট"], rule: "বিধি ৪০ এর উপ-বিধি (১) এর দফা (ছ) দ্রষ্টব্য", foot: "১ সকল প্রকার কর ব্যতীত মূল্য।" },
    number: n.number, at: n.at,
    head: [
      { en: "Registered person", bn: "নিবন্ধিত ব্যক্তির নাম", value: n.seller.name }, { en: "BIN", bn: "নিবন্ধিত ব্যক্তির বিআইএন", value: n.seller.bin }, { en: "Address", bn: "নিবন্ধিত ব্যক্তির ঠিকানা", value: n.seller.address },
      { en: "Buyer", bn: "ক্রেতা/গ্রহীতার নাম", value: n.buyer.name }, { en: "Buyer's BIN", bn: "ক্রেতা/গ্রহীতার বিআইএন", value: n.buyer.bin }, { en: "Buyer's address", bn: "ঠিকানা", value: n.buyer.address }, { en: "Vehicle", bn: "যানবাহনের প্রকৃতি ও নম্বর", value: "" },
    ],
    cols: [c("No.", "ক্রমিক নং", "num"), c("Tax invoice no. and date", "কর চালানপত্রের নম্বর ও তারিখ"), c("Reason", credit ? "ক্রেডিট নোট ইস্যুর কারণ" : "ডেবিট নোট ইস্যুর কারণ"), ...four(inv), ...four(adj)],
    rows: [[1, `${n.invoice.no}, ${day(n.invoice.at)}`, n.reason, ...cells(n.supply), ...cells(n.change)]],
  };
}
export type TransferFact = { number: string; at: string; owner: MushakSide; from: { name: string; address: string }; to: { name: string; address: string }; lines: { name: string; qty: number; value: number; tax: number; remark: string }[] };
export function transferForm(t: TransferFact): MushakDoc {
  return {
    form: { no: "৬.৫", title: ["Transfer of goods between branches", "কেন্দ্রীয় নিবন্ধিত প্রতিষ্ঠানের পণ্য স্থানান্তর চালানপত্র"], rule: "বিধি ৪০ এর উপ-বিধি (১) এর দফা (ঙ) দ্রষ্টব্য" }, number: t.number, at: t.at,
    head: [
      { en: "Registered person", bn: "নিবন্ধিত ব্যক্তির নাম", value: t.owner.name }, { en: "BIN", bn: "নিবন্ধিত ব্যক্তির বিআইএন", value: t.owner.bin },
      { en: "From", bn: "প্রেরণকারী ইউনিট/শাখার নাম ও ঠিকানা", value: [t.from.name, t.from.address].filter(Boolean).join(", ") }, { en: "To", bn: "গ্রহীতা ইউনিট/শাখার নাম ও ঠিকানা", value: [t.to.name, t.to.address].filter(Boolean).join(", ") },
    ],
    cols: [c("No.", "ক্রমিক নং", "num"), c("Description", "পণ্যের বিবরণ"), c("Quantity", "পরিমাণ", "num"), c("Value (without tax)", "কর ব্যতীত মূল্য", "money"), c("Tax", "প্রযোজ্য করের পরিমাণ", "money"), c("Remarks", "মন্তব্য")],
    rows: t.lines.map((l, i) => [i + 1, l.name, l.qty, l.value, l.tax, l.remark]), totals: ["", "মোট", round3(sumBy(t.lines, (l) => l.qty)), sumBy(t.lines, (l) => l.value), sumBy(t.lines, (l) => l.tax), ""],
  };
}
