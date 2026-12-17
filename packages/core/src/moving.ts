// Moving in: customers with their dues, suppliers, products and stock from a list somebody kept in Excel or on paper.
// Guessing the columns, reading numbers in both scripts, and what can be wrong with a row. Shared by the page and the
// backend. Pure: no I/O.
import { toAsciiDigits } from "./format.ts";
import { normPhone } from "./team/permissions.ts";

export const MOVING_KINDS = ["customers", "suppliers", "products", "stock"] as const;
export type MovingKind = (typeof MOVING_KINDS)[number];

export type MovingField = { key: string; en: string; bn: string; type: "text" | "phone" | "money" | "number" | "code"; required?: boolean; /** headings that mean this, in lower case */ match: string[] };
const f = (key: string, en: string, bn: string, type: MovingField["type"], match: string[], required?: boolean): MovingField => ({ key, en, bn, type, match, ...(required ? { required } : {}) });
const NAME_WORDS = ["name", "full name", "নাম"], PHONE_WORDS = ["phone", "mobile", "phone number", "mobile number", "mobile no", "phone no", "contact number", "cell", "number", "মোবাইল", "মোবাইল নম্বর", "ফোন", "ফোন নম্বর", "মোবাইল নং", "ফোন নং", "নম্বর"], ADDRESS_WORDS = ["address", "location", "area", "ঠিকানা", "এলাকা", "গ্রাম"];
const COST_WORDS = ["cost", "cost price", "purchase price", "buy price", "buying price", "unit cost", "ক্রয়মূল্য", "ক্রয় মূল্য", "কেনা দাম", "কেনা", "ক্রয় দর"];
const CODES = [f("sku", "SKU or code", "SKU বা কোড", "code", ["sku", "code", "item code", "product code", "কোড", "পণ্য কোড"]), f("barcode", "Barcode", "বারকোড", "code", ["barcode", "bar code", "ean", "upc", "বারকোড"])];

export const MOVING_FIELDS: Record<MovingKind, MovingField[]> = {
  customers: [
    f("name", "Name", "নাম", "text", [...NAME_WORDS, "customer", "customer name", "party", "party name", "গ্রাহক", "গ্রাহকের নাম", "কাস্টমার", "ক্রেতার নাম"], true),
    f("phone", "Phone", "মোবাইল", "phone", PHONE_WORDS, true),
    f("due", "They owe you", "আপনি পাবেন", "money", ["due", "dues", "balance", "opening due", "opening balance", "current due", "total due", "baki", "receivable", "will get", "you will get", "you'll get", "বাকি", "মোট বাকি", "পাওনা", "পাবো", "পাব", "পাবেন", "জের"]),
    f("advance", "You owe them", "আপনি দেবেন", "money", ["advance", "credit", "deposit", "will give", "you will give", "you'll give", "jama", "জমা", "অগ্রিম", "দেবো", "দেব", "দেবেন"]),
    f("creditLimit", "Credit limit", "বাকির সীমা", "money", ["credit limit", "limit", "বাকির সীমা"]),
    f("address", "Address", "ঠিকানা", "text", ADDRESS_WORDS), f("email", "Email", "ইমেইল", "text", ["email", "e-mail", "mail", "ইমেইল"]), f("notes", "Note", "নোট", "text", ["note", "notes", "remarks", "comment", "মন্তব্য", "নোট"]),
  ],
  suppliers: [
    f("name", "Name", "নাম", "text", [...NAME_WORDS, "supplier", "supplier name", "company", "vendor", "party", "party name", "সরবরাহকারী", "সাপ্লায়ার", "মহাজন", "কোম্পানি"], true),
    f("phone", "Phone", "মোবাইল", "phone", PHONE_WORDS, true),
    f("payable", "You owe them", "আপনার দেনা", "money", ["payable", "due", "dues", "balance", "opening balance", "opening due", "we owe", "will give", "you will give", "দেনা", "বাকি", "মোট বাকি", "দেবো", "দেব", "জের"]),
    f("contact", "Contact person", "যোগাযোগের ব্যক্তি", "text", ["contact", "contact person", "person", "প্রতিনিধি", "যোগাযোগ"]),
    f("address", "Address", "ঠিকানা", "text", ADDRESS_WORDS), f("bin", "BIN", "BIN", "code", ["bin", "vat no", "বিন"]),
  ],
  products: [
    f("name", "Name", "নাম", "text", [...NAME_WORDS, "name en", "product", "product name", "item", "item name", "description", "পণ্য", "পণ্যের নাম", "মালের নাম"]),
    f("nameBn", "Bangla name", "বাংলা নাম", "text", ["name bn", "bangla", "bangla name", "বাংলা নাম"]), ...CODES,
    f("category", "Category", "ক্যাটাগরি", "text", ["category", "group", "type", "ক্যাটাগরি", "ধরন"]), f("brand", "Brand", "ব্র্যান্ড", "text", ["brand", "company", "ব্র্যান্ড", "কোম্পানি"]), f("unit", "Unit", "একক", "text", ["unit", "uom", "একক"]),
    f("price", "Selling price", "বিক্রয়মূল্য", "money", ["price", "selling price", "sale price", "sales price", "sell price", "rate", "retail price", "unit price", "দাম", "মূল্য", "বিক্রয়মূল্য", "বিক্রয় মূল্য", "বিক্রি দাম", "দর"]),
    f("cost", "Cost price", "ক্রয়মূল্য", "money", COST_WORDS), f("mrp", "MRP", "এমআরপি", "money", ["mrp", "এমআরপি"]), f("vat", "VAT %", "ভ্যাট %", "number", ["vat", "vat %", "vat rate", "tax", "ভ্যাট"]),
    f("reorder", "Reorder level", "রি-অর্ডার লেভেল", "number", ["reorder", "reorder level", "min stock", "minimum stock", "alert quantity"]),
    f("qty", "Stock on the shelf", "হাতে থাকা স্টক", "number", ["qty", "quantity", "stock", "opening", "opening stock", "on hand", "current stock", "পরিমাণ", "স্টক", "মজুদ"]),
  ],
  stock: [
    ...CODES, f("name", "Name", "নাম", "text", [...NAME_WORDS, "product", "product name", "item", "item name", "পণ্য", "পণ্যের নাম"]),
    f("qty", "Quantity", "পরিমাণ", "number", ["qty", "quantity", "stock", "opening", "opening stock", "on hand", "current stock", "পরিমাণ", "স্টক", "মজুদ"], true), f("cost", "Cost price", "ক্রয়মূল্য", "money", COST_WORDS),
  ],
};

/** Rows to start from, with made-up people and goods. */
export const MOVING_EXAMPLES: Record<MovingKind, { en: string[][]; bn: string[][] }> = {
  customers: { en: [["Name", "Phone", "Due", "Advance", "Address"], ["Example Customer", "01700000001", "1250", "", "Mirpur 10"], ["Second Example", "01700000002", "", "300", ""]], bn: [["নাম", "মোবাইল", "বাকি", "জমা", "ঠিকানা"], ["উদাহরণ গ্রাহক", "০১৭০০০০০০০১", "১২৫০", "", "মিরপুর ১০"], ["আরেকজন গ্রাহক", "০১৭০০০০০০০২", "", "৩০০", ""]] },
  suppliers: { en: [["Name", "Phone", "Payable", "Address"], ["Example Traders", "01800000001", "45000", "Chawkbazar"]], bn: [["নাম", "মোবাইল", "দেনা", "ঠিকানা"], ["উদাহরণ ট্রেডার্স", "০১৮০০০০০০০১", "৪৫০০০", "চকবাজার"]] },
  products: { en: [["Name", "Bangla name", "SKU", "Barcode", "Category", "Brand", "Unit", "Price", "Cost", "MRP", "VAT", "Reorder", "Qty"], ["LED Bulb 12W", "এলইডি বাল্ব ১২ ওয়াট", "LED-12W", "8941100500123", "Lighting", "", "", "180", "135", "200", "0", "10", "50"]], bn: [["নাম", "বাংলা নাম", "কোড", "বারকোড", "ক্যাটাগরি", "ব্র্যান্ড", "একক", "দাম", "ক্রয়মূল্য", "MRP", "ভ্যাট", "Reorder", "স্টক"], ["LED Bulb 12W", "এলইডি বাল্ব ১২ ওয়াট", "LED-12W", "8941100500123", "লাইটিং", "", "", "১৮০", "১৩৫", "২০০", "০", "১০", "৫০"]] },
  stock: { en: [["SKU", "Name", "Qty", "Cost"], ["LED-12W", "LED Bulb 12W", "50", "135"]], bn: [["কোড", "নাম", "পরিমাণ", "ক্রয়মূল্য"], ["LED-12W", "LED Bulb 12W", "৫০", "১৩৫"]] },
};

// য় and ড় exist as one character and as two: the same word must match either way
const heading = (s: string) => s.normalize("NFC").replace(/য়/g, "য়").replace(/ড়/g, "ড়").replace(/ঢ়/g, "ঢ়").toLowerCase().replace(/\(.*?\)|[৳:*#.]/g, " ").replace(/[_\-/]+/g, " ").replace(/\b(tk|bdt|taka)\b|টাকা/g, " ").replace(/\s+/g, " ").trim();
/** Which column holds which field, as far as the headings tell; -1: none. A column is used once. */
export function guessColumns(kind: MovingKind, header: string[]): Record<string, number> {
  const heads = header.map(heading), used = new Set<number>(), out: Record<string, number> = {};
  const take = (key: string, hit: (h: string, words: string[]) => boolean, words: string[]) => {
    const i = heads.findIndex((h, n) => !!h && !used.has(n) && hit(h, words));
    if (i >= 0) { used.add(i); out[key] = i; }
  };
  const fields = MOVING_FIELDS[kind].map(x => ({ key: x.key, words: x.match.map(heading) }));
  for (const x of fields) take(x.key, (h, w) => w.includes(h), x.words);
  // "Customer Name *", "Mobile No. 1": whole words inside a longer heading, the longest word first
  for (const x of fields) if (out[x.key] === undefined) take(x.key, (h, w) => w.some(y => y.length > 2 && ` ${h} `.includes(` ${y} `)), [...x.words].sort((a, b) => b.length - a.length));
  for (const x of fields) out[x.key] ??= -1;
  return out;
}

/** "৳১,২৫০/-", "1,250.50 Tk", "(300)" → a number. null: the cell is empty. NaN: not a number. */
export function readNumber(text: string): number | null {
  let t = toAsciiDigits(text).replace(/[৳,\s ]|tk\.?|bdt|taka|টাকা/gi, "").replace(/\/[-=]$/, "").replace(/[−–]/g, "-");
  if (t === "" || /^-+$/.test(t)) return null;
  if (/^\(.+\)$/.test(t)) t = `-${t.slice(1, -1)}`;
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? Number(t) : NaN;
}
/** A mobile number as +8801…, also when Excel dropped the first 0 or two are in one cell (then the first). null: not one. */
export function readPhone(text: string): string | null {
  for (const part of toAsciiDigits(text).split(/[,;/|\n]|\bor\b/i)) {
    const t = part.replace(/[^\d+]/g, "");
    const hit = normPhone(t) ?? (/^1[3-9]\d{8}$/.test(t) ? normPhone(`0${t}`) : null);
    if (hit) return hit;
  }
  return null;
}

// ── what can be wrong ────────────────────────────────────────────────────────────
export const MOVING_PROBLEMS = {
  name_missing: ["The name is missing", "নাম নেই"], phone_missing: ["The phone number is missing", "মোবাইল নম্বর নেই"], phone_bad: ["\"{v}\" isn't a Bangladesh mobile number", "\"{v}\" বাংলাদেশের মোবাইল নম্বর নয়"], phone_repeats: ["The same phone is in row {v}", "একই নম্বর সারি {v}-এ আছে"],
  number_bad: ["\"{v}\" isn't a number", "\"{v}\" সংখ্যা নয়"], below_zero: ["An amount can't be below zero", "শূন্যের কম হতে পারে না"], too_big: ["The amount is too big", "সংখ্যাটি অনেক বড়"], email_bad: ["The email isn't right", "ইমেইল ঠিক নেই"],
  price_missing: ["A new product needs a price", "নতুন পণ্যের দাম লাগবে"], code_missing: ["Give the SKU, the barcode or the name", "SKU, বারকোড বা নাম দিন"], code_repeats: ["The same product is in row {v}", "একই পণ্য সারি {v}-এ আছে"],
  unit_unknown: ["There is no unit \"{v}\" in the shop", "\"{v}\" নামে কোনো একক নেই"], vat_bad: ["This isn't a VAT rate", "ভ্যাটের হার ঠিক নেই"], qty_missing: ["The quantity is missing", "পরিমাণ নেই"],
  product_unknown: ["No product in the shop matches", "দোকানে এই পণ্য নেই"], product_many: ["More than one product has this name: give the SKU", "এই নামে একাধিক পণ্য আছে: SKU দিন"], no_stock_kept: ["This product doesn't keep stock of its own", "এই পণ্যের নিজের স্টক রাখা হয় না"],
  tracked: ["This product has serial numbers or batches: receive it in Purchases", "এই পণ্যের সিরিয়াল বা ব্যাচ আছে: ক্রয় থেকে গ্রহণ করুন"], stock_reserved: ["Online orders have promised more than this", "অনলাইন অর্ডারে এর চেয়ে বেশি রাখা আছে"],
  has_khata: ["They already have a khata here, so the due wasn't added", "তাঁর খাতা আগে থেকেই আছে, তাই বাকি যোগ হয়নি"], has_ledger: ["This supplier already has a ledger here, so the due wasn't added", "তাঁর হিসাব আগে থেকেই আছে, তাই দেনা যোগ হয়নি"],
  exists: ["Already in the shop", "আগে থেকেই আছে"], same: ["Nothing to change", "বদলানোর কিছু নেই"], plan_limit: ["Your plan's limit is reached", "আপনার প্ল্যানের সীমা শেষ"], other: ["{v}", "{v}"],
  // why a line of an import couldn't be taken back
  used_since: ["It was used after the import", "ইমপোর্টের পরে ব্যবহার হয়েছে"], changed_since: ["It was changed after the import", "ইমপোর্টের পরে বদলানো হয়েছে"],
} as const satisfies Record<string, readonly [string, string]>;
export type MovingProblem = keyof typeof MOVING_PROBLEMS;
export type Problem = { code: MovingProblem; v?: string };
export const problemText = (p: Problem, bn: boolean): string => (MOVING_PROBLEMS[p.code] ?? MOVING_PROBLEMS.other)[bn ? 1 : 0].replace("{v}", p.v ?? "");

// ── one row of the file → what is sent ───────────────────────────────────────────
export type CustomerRow = { line: number; name: string; phone: string; /** paisa; below 0: the shop owes them */ due?: number; creditLimit?: number; address?: string; email?: string; notes?: string };
export type SupplierRow = { line: number; name: string; phone: string; payable?: number; contact?: string; address?: string; bin?: string };
export type ProductRow = { line: number; name?: string; nameBn?: string; sku?: string; barcode?: string; category?: string; brand?: string; unit?: string; price?: number; cost?: number; mrp?: number; vatRate?: number; reorderLevel?: number; qty?: number };
export type StockRow = { line: number; sku?: string; barcode?: string; name?: string; qty: number; cost?: number };
export type MovingRow = { customers: CustomerRow; suppliers: SupplierRow; products: ProductRow; stock: StockRow };
export type ReadRow<K extends MovingKind = MovingKind> = { line: number; title: string; row: MovingRow[K] | null; problems: Problem[] };

const MAX_PAISA = 100_000_000_000, MAX_QTY = 10_000_000;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
/** The rows under the headings. Only what a row says by itself is checked here; the server compares it with the shop. */
export function readRows<K extends MovingKind>(kind: K, rows: string[][], map: Record<string, number>, /** the number of the first row in the file */ first = 2): ReadRow<K>[] {
  const seen = new Map<string, number>();
  return rows.map((cells, i) => {
    const line = i + first, problems: Problem[] = [], row: Record<string, unknown> = { line };
    const raw = (key: string) => ((map[key] ?? -1) >= 0 ? (cells[map[key]] ?? "").trim() : "");
    const bad = (code: MovingProblem, v?: string) => { problems.push(v === undefined ? { code } : { code, v }); };
    for (const x of MOVING_FIELDS[kind]) {
      const v = raw(x.key);
      if (!v) continue;
      if (x.type === "text") row[x.key] = v.slice(0, x.key === "notes" ? 2000 : x.key === "address" ? 300 : 160);
      else if (x.type === "code") row[x.key] = toAsciiDigits(v).replace(/\s+/g, x.key === "barcode" ? "" : " ").slice(0, 60);
      else if (x.type === "phone") { const p = readPhone(v); if (p) row.phone = p; else bad("phone_bad", v.slice(0, 40)); }
      else {
        const n = readNumber(v);
        if (n === null) continue;
        if (Number.isNaN(n)) bad("number_bad", v.slice(0, 40));
        else if (n < 0 && x.key !== "due") bad("below_zero");
        else if (Math.abs(x.type === "money" ? n * 100 : n) > (x.type === "money" ? MAX_PAISA : MAX_QTY)) bad("too_big");
        else row[x.key] = x.type === "money" ? Math.round(n * 100) : round3(n);
      }
    }
    const repeat = (code: MovingProblem, key: string | undefined) => {
      if (!key) return;
      const first = seen.get(key.toLowerCase());
      if (first) bad(code, String(first)); else seen.set(key.toLowerCase(), line);
    };
    if (kind === "customers" || kind === "suppliers") {
      if (!row.name) bad("name_missing");
      if (!row.phone && !raw("phone")) bad("phone_missing");
      repeat("phone_repeats", row.phone as string | undefined);
    }
    if (kind === "customers") {
      const due = ((row.due as number | undefined) ?? 0) - ((row.advance as number | undefined) ?? 0);
      delete row.advance; delete row.due;
      if (due) row.due = due;
      if (row.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email as string)) bad("email_bad");
    }
    if (kind === "products") {
      if (row.vat !== undefined) { if ((row.vat as number) > 100) bad("vat_bad"); else row.vatRate = row.vat; delete row.vat; }
      if (row.reorder !== undefined) { row.reorderLevel = row.reorder; delete row.reorder; }
      if (!row.sku && !row.barcode && !row.name) bad("code_missing");
    }
    if (kind === "stock") {
      if (!row.sku && !row.barcode && !row.name) bad("code_missing");
      if (row.qty === undefined && !raw("qty")) bad("qty_missing");
    }
    if (kind === "products" || kind === "stock") repeat("code_repeats", row.sku ? `s:${row.sku}` : row.barcode ? `b:${row.barcode}` : row.name && kind === "stock" ? `n:${row.name}` : undefined);
    const title = raw("name") || raw("sku") || raw("barcode") || raw("phone");
    return { line, title, row: problems.length ? null : (row as unknown as MovingRow[K]), problems };
  });
}
