// Every report DevEngine has: its name, its group, the plan feature it needs and its presenter.
import type { Facts, ReportKey } from "./facts.ts";
import { daysOf, dhakaDay, type Period, type ReportFeature, type ReportGroup, type ReportOut } from "./kit.ts";
import { byPayment, collections, couriers, discounts, duesAgeing, grossProfit, hourly, loyaltyLiability, payablesAgeing, profitByProduct, purchaseSummary, returnsReport, salesBy, salesSummary, staffRisk, staffSales, topCustomers } from "./sales.ts";
import { cashFlow, deadStock, expensesByCategory, expiring, lowStock, movements, serials, sessions, stockValue } from "./stock.ts";
import { loans, otherIncome } from "./money.ts";
import { serviceJobs } from "./service.ts";
import { bigInvoices, creditNotes, debitNotes, monthlyReturn, purchaseBook, salesBook, tradeBook, transferNotes, turnoverReport } from "./vat.ts";

export type ReportInfo = {
  key: ReportKey; group: ReportGroup; en: string; bn: string; descEn: string; descBn: string; feature: ReportFeature; icon: string;
  /** false: a snapshot as of now (stock value, dues): the date range is ignored */ ranged: boolean;
  /** shows profit or what goods cost, so the role needs this too */ permission?: "reports.profit.view";
  /** line by line, so on the screen at most this many days; an export covers any range */ maxDays?: number;
};
const COST_BOOKS: ReportKey[] = ["mushak-6.1", "mushak-6.2", "mushak-6.2.1"];
const D = (key: ReportKey, group: ReportGroup, en: string, bn: string, descEn: string, descBn: string, feature: ReportFeature, icon: string, ranged = true): ReportInfo => ({ key, group, en, bn, descEn, descBn, feature, icon, ranged, ...(group === "profit" || COST_BOOKS.includes(key) ? { permission: "reports.profit.view" } : {}), ...(COST_BOOKS.includes(key) ? { maxDays: 62 } : {}) });

export const REPORT_LIST: ReportInfo[] = [
  D("sales-summary", "sales", "Sales summary", "বিক্রির সারাংশ", "Day by day: invoices, discounts, VAT, returns and net sales.", "দিনভিত্তিক ইনভয়েস, ছাড়, ভ্যাট, ফেরত ও নিট বিক্রি।", "reports.basic", "sales"),
  D("sales-by-product", "sales", "Sales by product", "পণ্যভিত্তিক বিক্রি", "What sold, how many, and what each earned.", "কী বিক্রি হলো, কত পিস, কত আয়।", "reports.advanced", "products"),
  D("sales-by-category", "sales", "Sales by category", "ক্যাটাগরিভিত্তিক বিক্রি", "Sales and profit per category.", "ক্যাটাগরি অনুযায়ী বিক্রি ও লাভ।", "reports.advanced", "layers"),
  D("sales-by-brand", "sales", "Sales by brand", "ব্র্যান্ডভিত্তিক বিক্রি", "Sales and profit per brand.", "ব্র্যান্ড অনুযায়ী বিক্রি ও লাভ।", "reports.advanced", "tag"),
  D("sales-by-payment", "sales", "Payment methods", "পেমেন্ট মাধ্যম", "Cash, MFS and card takings with the MDR fee and net.", "নগদ, এমএফএস, কার্ড, এমডিআর ফি ও নিট।", "reports.advanced", "wallet"),
  D("sales-hourly", "sales", "Busy hours", "ব্যস্ত সময়", "Heatmap of sales by weekday and hour.", "সপ্তাহের দিন ও ঘণ্টা অনুযায়ী বিক্রি।", "reports.advanced", "clock"),
  D("returns", "sales", "Returns", "ফেরত", "Every return with its credit note, refund method and reason.", "প্রতিটি ফেরত, ক্রেডিট নোট ও কারণ।", "reports.advanced", "undo"),
  D("gross-profit", "profit", "Gross profit", "মোট লাভ", "Revenue ex-VAT minus the cost snapshot, day by day.", "ভ্যাট ছাড়া আয় বিয়োগ ক্রয়মূল্য।", "reports.advanced", "trendUp"),
  D("profit-by-product", "profit", "Profit by product", "পণ্যভিত্তিক লাভ", "Which products earn, and which sell below cost.", "কোন পণ্যে লাভ, কোনটি খরচের নিচে।", "reports.advanced", "finance"),
  D("discounts", "profit", "Discounts given", "দেওয়া ছাড়", "Manual, cart, promotion and group discounts.", "ম্যানুয়াল, কার্ট, প্রোমোশন ও গ্রুপ ছাড়।", "reports.advanced", "tag"),
  D("stock-value", "inventory", "Stock list & value", "স্টক তালিকা ও মূল্য", "What is on the shelf, at cost and at selling price.", "তাকে কী আছে, ক্রয় ও বিক্রয়মূল্যে।", "reports.basic", "inventory", false),
  D("low-stock", "inventory", "Low stock", "কম স্টক", "Below the reorder level, with a suggested order.", "রিঅর্ডার লেভেলের নিচে, অর্ডার প্রস্তাবসহ।", "reports.basic", "alertCircle", false),
  D("dead-stock", "inventory", "Dead stock", "অচল স্টক", "In stock but not sold in 90 days.", "৯০ দিনে বিক্রি হয়নি এমন স্টক।", "reports.advanced", "boxOpen", false),
  D("expiring", "inventory", "Expiring batches", "মেয়াদ শেষ হচ্ছে", "Batches expired or expiring within 90 days.", "৯০ দিনের মধ্যে মেয়াদ শেষ হওয়া ব্যাচ।", "reports.advanced", "calendar", false),
  D("serials", "inventory", "Serial / IMEI status", "সিরিয়াল / আইএমইআই", "Every serial: in stock, sold, defective, in transfer.", "প্রতিটি সিরিয়ালের অবস্থা।", "reports.advanced", "barcode", false),
  D("movements", "inventory", "Stock movements", "স্টক মুভমেন্ট", "Every unit in and out, with the reason.", "প্রতিটি ইন/আউট, কারণসহ।", "reports.advanced", "activity"),
  D("dues-ageing", "customers", "Dues ageing", "বাকির বয়স", "Who owes what, bucketed 0–30 / 31–60 / 61–90 / 90+ days.", "কার কত বাকি, কত দিনের।", "reports.basic", "book", false),
  D("top-customers", "customers", "Top customers", "শীর্ষ গ্রাহক", "Customers by spend in the period.", "সময়কালে সবচেয়ে বেশি কেনা গ্রাহক।", "reports.advanced", "star"),
  D("collections", "customers", "Due collections", "বাকি আদায়", "Khata payments received, by method.", "খাতায় আদায়, মাধ্যম অনুযায়ী।", "reports.advanced", "banknote"),
  D("loyalty-liability", "customers", "Loyalty & gift card liability", "লয়্যালটি ও গিফট কার্ড দায়", "Points and card balances the shop still owes.", "দোকানের পাওনা পয়েন্ট ও কার্ড ব্যালান্স।", "reports.advanced", "sparkle", false),
  D("payables-ageing", "suppliers", "Payables ageing", "দেনার বয়স", "What you owe each supplier, by age.", "কোন সরবরাহকারীকে কত দেনা।", "reports.advanced", "suppliers", false),
  D("purchase-summary", "suppliers", "Purchase summary", "ক্রয়ের সারাংশ", "Goods received and paid, per supplier.", "সরবরাহকারীভিত্তিক ক্রয় ও পরিশোধ।", "reports.advanced", "purchases"),
  D("register-sessions", "cash", "Register sessions", "রেজিস্টার সেশন", "Every drawer session with expected, counted and variance.", "প্রতিটি সেশনের প্রত্যাশিত, গণনা ও পার্থক্য।", "cash.register_reports", "pos"),
  D("expenses-by-category", "cash", "Expenses by category", "ক্যাটাগরিভিত্তিক খরচ", "Where the money went.", "টাকা কোথায় খরচ হলো।", "reports.basic", "expenses"),
  D("cash-flow", "cash", "Cash flow", "নগদ প্রবাহ", "Money in and out, day by day, across every channel.", "দিনভিত্তিক টাকা আসা-যাওয়া।", "reports.advanced", "activity"),
  D("other-income", "cash", "Other income", "অন্য আয়", "Rent, commission, scrap and other money that isn't a sale.", "ভাড়া, কমিশন, ভাঙারি ও বিক্রির বাইরের আয়।", "money.accounts", "banknote"),
  D("loans", "cash", "Loans", "ঋণ", "Money borrowed and lent: how much, paid back and still left.", "নেওয়া ও দেওয়া ঋণ: কত, কত শোধ হলো, কত বাকি।", "money.accounts", "bank", false),
  D("staff-sales", "staff", "Sales per staff", "কর্মীভিত্তিক বিক্রি", "Invoices, sales and basket size per cashier.", "ক্যাশিয়ার অনুযায়ী বিক্রি।", "reports.advanced", "employees"),
  D("staff-discounts-voids", "staff", "Discounts & voids per staff", "কর্মীভিত্তিক ছাড় ও বাতিল", "Fraud signals: manual discounts, voids, PIN approvals.", "জালিয়াতির সংকেত: ছাড়, বাতিল, পিন অনুমোদন।", "reports.advanced", "shield"),
  D("service-jobs", "staff", "Repairs and claims", "সার্ভিসিং ও ক্লেইম", "Jobs by state, and what each technician brought in.", "অবস্থা অনুযায়ী কাজ ও টেকনিশিয়ানের আয়।", "service.repairs", "settings"),
  D("couriers", "delivery", "Courier performance", "কুরিয়ার পারফরম্যান্স", "Success rate, return rate, speed and charges per courier.", "কুরিয়ারভিত্তিক সফলতা, ফেরত, গতি ও চার্জ।", "reports.advanced", "truck"),
  D("vat-9.1", "vat", "Monthly return workings (9.1 / 9.2)", "মাসিক দাখিলপত্রের হিসাব (৯.১ / ৯.২)", "VAT on sales less input credit, by the note numbers of the form, with the due date.", "ফরমের নোট নম্বর অনুযায়ী উৎপাদ কর বাদ রেয়াত, শেষ তারিখসহ।", "reports.vat_mushak", "receipt"),
  D("mushak-6.2.1", "vat", "Purchase-sales register (6.2.1)", "ক্রয়-বিক্রয় পুস্তক (৬.২.১)", "The book a shop that resells goods must keep: purchases, sales and stock.", "ব্যবসায়ীর বাধ্যতামূলক হিসাব: ক্রয়, বিক্রয় ও মজুদ।", "reports.vat_mushak", "layers"),
  D("mushak-6.1", "vat", "Purchase register (6.1)", "ক্রয় হিসাব পুস্তক (৬.১)", "For makers: every purchase with the supplier's BIN and the VAT paid.", "উৎপাদকের জন্য: প্রতিটি ক্রয়, বিআইএন ও উপকরণ করসহ।", "reports.vat_mushak", "purchases"),
  D("mushak-6.2", "vat", "Sales register (6.2)", "বিক্রয় হিসাব পুস্তক (৬.২)", "For makers: every sale with its value, SD and VAT.", "উৎপাদকের জন্য: প্রতিটি বিক্রয়, মূল্য ও ভ্যাটসহ।", "reports.vat_mushak", "sales"),
  D("mushak-6.10", "vat", "Invoices over ৳2 lakh (6.10)", "২ লাখের বেশি চালান (৬.১০)", "Sales and purchases above ৳2,00,000.", "২,০০,০০০ টাকার বেশি ক্রয়-বিক্রয়।", "reports.vat_mushak", "alertCircle"),
  D("mushak-6.7", "vat", "Credit notes (6.7)", "ক্রেডিট নোট (৬.৭)", "Returns, with the VAT reversed.", "ফেরত ও ফেরত ভ্যাট।", "reports.vat_mushak", "undo"),
  D("mushak-6.8", "vat", "Debit notes (6.8)", "ডেবিট নোট (৬.৮)", "Price increases after the invoice.", "চালানের পরে মূল্যবৃদ্ধি।", "reports.vat_mushak", "arrowUp"),
  D("mushak-6.5", "vat", "Transfer notes (6.5)", "স্থানান্তর পত্র (৬.৫)", "Goods moved between your branches.", "শাখার মধ্যে পণ্য স্থানান্তর।", "reports.vat_mushak", "truck"),
  D("turnover", "vat", "Turnover monitor", "টার্নওভার মনিটর", "Rolling 12-month turnover against ৳30 and ৳50 lakh.", "৩০ ও ৫০ লাখের বিপরীতে ১২ মাসের টার্নওভার।", "reports.basic", "trendUp", false),
];
export const reportInfo = (key: string): ReportInfo | undefined => REPORT_LIST.find((r) => r.key === key);
export const REPORT_GROUPS: { key: ReportGroup; en: string; bn: string }[] = [
  { key: "sales", en: "Sales", bn: "বিক্রি" }, { key: "profit", en: "Profit", bn: "লাভ" }, { key: "inventory", en: "Inventory", bn: "ইনভেন্টরি" },
  { key: "customers", en: "Customers", bn: "গ্রাহক" }, { key: "suppliers", en: "Suppliers", bn: "সরবরাহকারী" }, { key: "cash", en: "Cash", bn: "নগদ" },
  { key: "staff", en: "Staff", bn: "কর্মী" }, { key: "delivery", en: "Delivery", bn: "ডেলিভারি" }, { key: "vat", en: "VAT (Mushak)", bn: "ভ্যাট (মূসক)" },
];

const PRESENT: { [K in ReportKey]: (f: Facts[K], p: Period) => ReportOut } = {
  "sales-summary": salesSummary,
  "sales-by-product": salesBy("product"),
  "sales-by-category": salesBy("category"),
  "sales-by-brand": salesBy("brand"),
  "sales-by-payment": byPayment,
  "sales-hourly": hourly,
  "returns": returnsReport,
  "gross-profit": grossProfit,
  "profit-by-product": profitByProduct,
  "discounts": discounts,
  "stock-value": stockValue,
  "low-stock": lowStock,
  "dead-stock": deadStock,
  "expiring": expiring,
  "serials": serials,
  "movements": movements,
  "dues-ageing": duesAgeing,
  "top-customers": topCustomers,
  "collections": (f, p) => collections(f, daysOf(p), dhakaDay),
  "loyalty-liability": loyaltyLiability,
  "payables-ageing": payablesAgeing,
  "purchase-summary": purchaseSummary,
  "register-sessions": sessions,
  "expenses-by-category": expensesByCategory,
  "cash-flow": cashFlow,
  "other-income": otherIncome,
  "loans": loans,
  "staff-sales": staffSales,
  "staff-discounts-voids": staffRisk,
  "service-jobs": serviceJobs,
  "couriers": couriers,
  "vat-9.1": (f, p) => monthlyReturn(f, p.to),
  "mushak-6.1": purchaseBook,
  "mushak-6.2": salesBook,
  "mushak-6.2.1": tradeBook,
  "mushak-6.10": bigInvoices,
  "mushak-6.7": creditNotes,
  "mushak-6.8": debitNotes,
  "mushak-6.5": transferNotes,
  "turnover": turnoverReport,
};
export const present = <K extends ReportKey>(key: K, facts: Facts[K], p: Period): ReportOut => PRESENT[key](facts, p);
