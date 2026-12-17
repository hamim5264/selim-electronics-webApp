import type { XlsxCell, XlsxColumn } from "@devengine/core/xlsx";
import { xlsxFile, type SheetSource } from "../../common/xlsx.js";
import type { Tx } from "../../db/tenant-db.js";

/**
 * A shop's data as a person reads it: Excel files with names instead of ids, taka instead of paisa. The raw tables next
 * to them hold every detail; these hold what an owner looks for.
 */
export type Lang = "en" | "bn";
type Col = [en: string, bn: string, kind?: XlsxColumn["kind"], width?: number];
type Sheet = { name: [string, string]; cols: Col[]; rows: AsyncIterable<XlsxCell[][]> };
const PAGE = 1000;

const iso = (d: Date | null) => d?.toISOString() ?? null;
const num = (b: bigint | number | null | undefined) => (b === null || b === undefined ? null : Number(b));
/** Rows in the order they were made, a page at a time. */
async function* pages<T extends { id: string }>(read: (after: object) => Promise<T[]>, line: (t: T) => XlsxCell[] | XlsxCell[][]): AsyncGenerator<XlsxCell[][]> {
  for (let last: string | undefined; ; ) {
    const items = await read({ take: PAGE, orderBy: { id: "asc" as const }, ...(last ? { cursor: { id: last }, skip: 1 } : {}) });
    if (!items.length) return;
    yield items.flatMap((t) => { const r = line(t); return (r.length && !Array.isArray(r[0]) ? [r] : r) as XlsxCell[][]; });
    if (items.length < PAGE) return;
    last = items.at(-1)!.id;
  }
}
/** One record that fills several lines, or none. */
const lines = (rows: XlsxCell[][]): XlsxCell[][] => rows;

const WORDS: Record<string, [string, string]> = {
  sale: ["Sale on credit", "বাকিতে বিক্রি"], return: ["Return", "ফেরত"], void: ["Cancelled sale", "বাতিল বিক্রি"], collection: ["Payment", "আদায়"], manual: ["Entry by hand", "হাতে লেখা"], payment_link: ["Online payment", "অনলাইন পেমেন্ট"], opening: ["From before", "আগের হিসাব"],
  bill: ["Bill", "বিল"], payment: ["Payment", "পরিশোধ"], refund: ["Refund", "ফেরত দেওয়া টাকা"],
  completed: ["Completed", "সম্পন্ন"], partially_returned: ["Partly returned", "আংশিক ফেরত"], returned: ["Returned", "ফেরত এসেছে"],
  pending_payment: ["Waiting for payment", "পেমেন্টের অপেক্ষায়"], new: ["New", "নতুন"], confirmed: ["Confirmed", "নিশ্চিত"], packed: ["Packed", "প্যাক করা"], shipped: ["Shipped", "পাঠানো"], delivered: ["Delivered", "ডেলিভারি হয়েছে"], cancelled: ["Cancelled", "বাতিল"], on_hold: ["On hold", "স্থগিত"],
};
const word = (key: string, lang: Lang) => WORDS[key]?.[lang === "bn" ? 1 : 0] ?? key.replaceAll("_", " ");

const product = { category: { select: { nameEn: true, nameBn: true } }, brand: { select: { name: true } }, unit: { select: { name: true, nameBn: true } } } as const;

/** Every book of a shop, one file after the other. */
export async function* shopBooks(tx: Tx, lang: Lang): AsyncGenerator<{ file: string; bytes: Buffer; rows: number }> {
  const bn = lang === "bn", pick = (en: string, b: string | null) => (bn && b ? b : en);
  const branches = new Map((await tx.branch.findMany()).map((b) => [b.id, pick(b.nameEn, b.nameBn)]));
  const branch = (id: string | null) => (id ? (branches.get(id) ?? "") : "");
  const unitNames = new Map((await tx.unit.findMany()).map((u) => [u.id, pick(u.name, u.nameBn)]));
  const yes = (v: boolean) => (v ? (bn ? "হ্যাঁ" : "Yes") : bn ? "না" : "No");

  const book = async (file: string, sheets: Sheet[]) => {
    const made = await xlsxFile(sheets.map((s): SheetSource => ({ name: s.name[bn ? 1 : 0], columns: s.cols.map(([en, b, kind, width]) => ({ header: bn ? b : en, kind, width })), rows: s.rows })));
    return { file, ...made };
  };

  yield await book("products.xlsx", [{
    name: ["Products", "পণ্য"],
    cols: [["Name", "নাম"], ["Name in Bangla", "বাংলা নাম"], ["SKU", "এসকেইউ"], ["Barcode", "বারকোড"], ["Category", "ক্যাটাগরি"], ["Brand", "ব্র্যান্ড"], ["Unit", "একক"], ["Cost", "কেনা দাম", "money"], ["Price", "বিক্রির দাম", "money"], ["MRP", "এমআরপি", "money"], ["VAT %", "ভ্যাট %", "number"], ["Low stock level", "কম স্টকের সীমা", "number"], ["Stock, all branches", "মোট স্টক", "number"], ["Archived", "আর্কাইভ করা"]],
    rows: pages((o) => tx.product.findMany({ where: { kind: { not: "variant_parent" } }, include: { ...product, levels: { select: { onHand: true } } }, ...o }), (p) => [p.nameEn, p.nameBn, p.sku, p.barcode, p.category && pick(p.category.nameEn, p.category.nameBn), p.brand?.name ?? null, pick(p.unit.name, p.unit.nameBn), num(p.cost), num(p.price), num(p.mrp), Number(p.vatRate), p.reorderLevel === null ? null : Number(p.reorderLevel), p.trackStock ? p.levels.reduce((n, l) => n + Number(l.onHand) * 1000, 0) / 1000 : null, yes(!!p.archivedAt)]),
  }]);
  yield await book("stock.xlsx", [{
    name: ["Stock", "স্টক"],
    cols: [["Product", "পণ্য"], ["SKU", "এসকেইউ"], ["Branch", "শাখা"], ["On hand", "হাতে আছে", "number"], ["Held for orders", "অর্ডারের জন্য রাখা", "number"], ["Average cost", "গড় কেনা দাম", "money"], ["Value at cost", "কেনা দামে মূল্য", "money"]],
    rows: pages((o) => tx.product.findMany({ where: { levels: { some: {} } }, include: { levels: { orderBy: { branchId: "asc" } } }, ...o }), (p) => lines(p.levels.map((l) => [p.nameEn, p.sku, branch(l.branchId), Number(l.onHand), Number(l.reserved), num(l.avgCost), Math.round(Number(l.onHand) * Number(l.avgCost))]))),
  }]);
  yield await book("customers.xlsx", [{
    name: ["Customers", "কাস্টমার"],
    cols: [["Name", "নাম"], ["Name in Bangla", "বাংলা নাম"], ["Phone", "ফোন"], ["Email", "ইমেইল"], ["Due", "বাকি", "money"], ["Credit limit", "বাকির সীমা", "money"], ["Points", "পয়েন্ট", "number"], ["Tags", "ট্যাগ"], ["Notes", "নোট"], ["Customer since", "কবে থেকে", "date"], ["Archived", "আর্কাইভ করা"]],
    rows: pages((o) => tx.customer.findMany({ include: { balance: true }, ...o }), (c) => [c.nameEn, c.nameBn, c.phone, c.email, num(c.balance?.due ?? 0), num(c.creditLimit), c.balance?.points ?? 0, c.tags.join(", "), c.notes, iso(c.createdAt), yes(!!c.archivedAt)]),
  }]);
  yield await book("khata.xlsx", [{ name: ["Khata ledger", "খাতা"], cols: KHATA_COLS, rows: khataRows(tx, lang, branch) }]);
  yield await book("sales.xlsx", [
    { name: ["Sales", "বিক্রি"],
      cols: [["Invoice", "ইনভয়েস"], ["Date", "তারিখ", "date"], ["Branch", "শাখা"], ["Customer", "কাস্টমার"], ["Phone", "ফোন"], ["Discount", "ছাড়", "money"], ["VAT", "ভ্যাট", "money"], ["Delivery", "ডেলিভারি", "money"], ["Total", "মোট", "money"], ["Status", "অবস্থা"], ["Sold by", "বিক্রেতা"], ["Note", "নোট"]],
      rows: pages((o) => tx.sale.findMany({ include: { customer: { select: { nameEn: true, phone: true } } }, ...o }), (s) => [s.invoiceNo, iso(s.soldAt), branch(s.branchId), s.customer?.nameEn ?? null, s.customer?.phone ?? null, num(s.discountTotal), num(s.vatTotal), num(s.deliveryCharge), num(s.total), word(s.status, lang), s.cashierName, s.note]) },
    { name: ["Items sold", "বিক্রীত পণ্য"],
      cols: [["Invoice", "ইনভয়েস"], ["Date", "তারিখ", "date"], ["Product", "পণ্য"], ["SKU", "এসকেইউ"], ["Quantity", "পরিমাণ", "number"], ["Unit", "একক"], ["Price", "দাম", "money"], ["Discount", "ছাড়", "money"], ["VAT", "ভ্যাট", "money"], ["Total", "মোট", "money"], ["Cost per unit", "কেনা দাম (একক)", "money"], ["Returned", "ফেরত", "number"]],
      rows: pages((o) => tx.sale.findMany({ include: { lines: { orderBy: { pos: "asc" }, include: { product: { select: { sku: true } } } } }, ...o }), (s) => lines(s.lines.map((l) => [s.invoiceNo, iso(s.soldAt), l.name, l.product.sku, Number(l.qty), unitNames.get(l.unitId) ?? "", num(l.unitPrice), num(l.discount + l.cartDiscount + l.promoDiscount), num(l.vatAmount), num(l.total), num(l.cost), Number(l.returnedQty)]))) },
    { name: ["Payments", "পেমেন্ট"],
      cols: [["Invoice", "ইনভয়েস"], ["Date", "তারিখ", "date"], ["What", "কী"], ["Method", "মাধ্যম"], ["Amount", "টাকা", "money"], ["TrxID", "ট্রানজেকশন আইডি"]],
      rows: pages((o) => tx.salePayment.findMany({ include: { sale: { select: { invoiceNo: true } } }, ...o }), (p) => [p.sale.invoiceNo, iso(p.at), word(p.kind, lang), p.method.replaceAll("_", " "), num(p.amount), p.trxId]) },
    { name: ["Returns", "ফেরত"],
      cols: [["Number", "নম্বর"], ["Date", "তারিখ", "date"], ["Invoice", "ইনভয়েস"], ["Branch", "শাখা"], ["Total", "মোট", "money"], ["Reason", "কারণ"], ["By", "কে"]],
      rows: pages((o) => tx.saleReturn.findMany({ include: { sale: { select: { invoiceNo: true } } }, ...o }), (r) => [r.number, iso(r.at), r.sale.invoiceNo, branch(r.branchId), num(r.total), r.reason, r.byName]) },
  ]);
  yield await book("purchases.xlsx", [
    { name: ["Goods received", "মাল গ্রহণ"],
      cols: [["Number", "নম্বর"], ["Date", "তারিখ", "date"], ["Supplier", "সরবরাহকারী"], ["Branch", "শাখা"], ["Total", "মোট", "money"], ["VAT invoice", "ভ্যাট চালান"], ["Note", "নোট"], ["By", "কে"]],
      rows: pages((o) => tx.grn.findMany({ include: { supplier: { select: { name: true } } }, ...o }), (g) => [g.number, iso(g.at), g.supplier.name, branch(g.branchId), num(g.total), g.vatInvoiceNo, g.note, g.byName]) },
    { name: ["Items received", "গৃহীত পণ্য"],
      cols: [["Number", "নম্বর"], ["Date", "তারিখ", "date"], ["Product", "পণ্য"], ["SKU", "এসকেইউ"], ["Quantity", "পরিমাণ", "number"], ["Cost", "কেনা দাম", "money"], ["Cost with charges", "খরচসহ কেনা দাম", "money"], ["Batch", "ব্যাচ"], ["Expiry", "মেয়াদ", "date"]],
      rows: pages((o) => tx.grn.findMany({ include: { lines: { orderBy: { pos: "asc" }, include: { product: { select: { nameEn: true, sku: true } } } } }, ...o }), (g) => lines(g.lines.map((l) => [g.number, iso(g.at), l.product.nameEn, l.product.sku, Number(l.qty), num(l.cost), num(l.landedCost), l.batchNo, iso(l.expiryDate)]))) },
  ]);
  yield await book("suppliers.xlsx", [
    { name: ["Suppliers", "সরবরাহকারী"],
      cols: [["Name", "নাম"], ["Phone", "ফোন"], ["Contact", "যোগাযোগ"], ["Address", "ঠিকানা"], ["BIN", "বিআইএন"], ["Due to them", "পাওনা", "money"], ["Archived", "আর্কাইভ করা"]],
      rows: pages((o) => tx.supplier.findMany({ include: { balance: true }, ...o }), (s) => [s.name, s.phone, s.contact, s.address, s.bin, num(s.balance?.payable ?? 0), yes(!!s.archivedAt)]) },
    { name: ["Supplier ledger", "সরবরাহকারীর হিসাব"],
      cols: [["Date", "তারিখ", "date"], ["Supplier", "সরবরাহকারী"], ["What", "কী"], ["Bill", "বিল", "money"], ["Paid or returned", "পরিশোধ বা ফেরত", "money"], ["Method", "মাধ্যম"], ["Note", "নোট"], ["By", "কে"]],
      rows: pages((o) => tx.supplierEntry.findMany({ include: { supplier: { select: { name: true } } }, ...o }), (e) => { const more = e.kind === "opening" || e.kind === "bill"; return [iso(e.at), e.supplier.name, word(e.kind, lang), more ? num(e.amount) : null, more ? null : num(e.amount), e.method?.replaceAll("_", " ") ?? null, e.note ?? e.reason, e.byName]; }) },
  ]);
  yield await book("expenses.xlsx", [{
    name: ["Expenses", "খরচ"],
    cols: [["Number", "নম্বর"], ["Date", "তারিখ", "date"], ["Branch", "শাখা"], ["Category", "ধরন"], ["Amount", "টাকা", "money"], ["Method", "মাধ্যম"], ["Paid to", "কাকে"], ["Note", "নোট"], ["By", "কে"], ["Cancelled", "বাতিল"]],
    rows: pages((o) => tx.expense.findMany({ include: { category: true }, ...o }), (e) => [e.number, iso(e.at), branch(e.branchId), pick(e.category.nameEn, e.category.nameBn), num(e.amount), e.method.replaceAll("_", " "), e.vendor, e.note, e.byName, yes(!!e.voidedAt)]),
  }]);
  yield await book("orders.xlsx", [
    { name: ["Orders", "অর্ডার"],
      cols: [["Order", "অর্ডার"], ["Date", "তারিখ", "date"], ["From", "কোথা থেকে"], ["Name", "নাম"], ["Phone", "ফোন"], ["Address", "ঠিকানা"], ["Upazila", "উপজেলা"], ["District", "জেলা"], ["Goods", "পণ্যের দাম", "money"], ["Discount", "ছাড়", "money"], ["Delivery", "ডেলিভারি", "money"], ["Total", "মোট", "money"], ["Paid before", "অগ্রিম", "money"], ["Cash on delivery", "ক্যাশ অন ডেলিভারি", "money"], ["Status", "অবস্থা"], ["Branch", "শাখা"], ["Notes", "নোট"]],
      rows: pages((o) => tx.order.findMany(o), (o) => [o.orderNo, iso(o.createdAt), o.source.replaceAll("_", " "), o.name, o.phone, [o.line, o.area].filter(Boolean).join(", "), o.upazila, o.district, num(o.subtotal), num(o.discount), num(o.deliveryCharge), num(o.total), num(o.advance), num(o.codAmount), word(o.status, lang), branch(o.branchId), o.notes]) },
    { name: ["Items ordered", "অর্ডারের পণ্য"],
      cols: [["Order", "অর্ডার"], ["Date", "তারিখ", "date"], ["Product", "পণ্য"], ["SKU", "এসকেইউ"], ["Quantity", "পরিমাণ", "number"], ["Price", "দাম", "money"], ["Total", "মোট", "money"]],
      rows: pages((o) => tx.order.findMany({ include: { lines: { orderBy: { pos: "asc" }, include: { product: { select: { sku: true } } } } }, ...o }), (o) => lines(o.lines.map((l) => [o.orderNo, iso(o.createdAt), l.name, l.product.sku, Number(l.qty), num(l.unitPrice), num(l.total)]))) },
  ]);
}

const KHATA_COLS: Col[] = [["Date", "তারিখ", "date"], ["Customer", "কাস্টমার"], ["Phone", "ফোন"], ["What", "কী"], ["Gave (credit)", "দিলাম (বাকি)", "money"], ["Got (paid)", "পেলাম (জমা)", "money"], ["Method", "মাধ্যম"], ["Branch", "শাখা"], ["Note", "নোট"], ["By", "কে"]];
const khataRows = (tx: Tx, lang: Lang, branch: (id: string | null) => string) =>
  pages((o) => tx.khataEntry.findMany({ include: { customer: { select: { nameEn: true, nameBn: true, phone: true } } }, ...o }), (e) => [iso(e.at), (lang === "bn" && e.customer.nameBn) || e.customer.nameEn, e.customer.phone, word(e.refType, lang), e.kind === "gave" ? num(e.amount) : null, e.kind === "got" ? num(e.amount) : null, e.method?.replaceAll("_", " ") ?? null, branch(e.branchId), e.note ?? e.reason, e.byName]);

/** The khata alone: who owes what, and every entry. */
export async function khataBook(tx: Tx, lang: Lang, intro: XlsxCell[][], dues: XlsxCell[][], total: number): Promise<Buffer> {
  const bn = lang === "bn", branches = new Map((await tx.branch.findMany()).map((b) => [b.id, (bn && b.nameBn) || b.nameEn])), cols = (c: Col[]) => c.map(([en, b, kind, width]): XlsxColumn => ({ header: bn ? b : en, kind, width }));
  return (await xlsxFile([
    { name: bn ? "বাকির তালিকা" : "Dues", intro, columns: cols(DUES_COLS), rows: [dues], totals: [bn ? "মোট" : "Total", null, total] },
    { name: bn ? "খাতা" : "Khata ledger", columns: cols(KHATA_COLS), rows: khataRows(tx, lang, (id) => (id ? (branches.get(id) ?? "") : "")) },
  ])).bytes;
}
export const DUES_COLS: Col[] = [["Customer", "কাস্টমার"], ["Phone", "ফোন"], ["Due", "বাকি", "money"], ["Last entry", "শেষ লেনদেন", "date"]];
