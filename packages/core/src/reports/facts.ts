// What each report needs from the shop's ledgers. Money in paisa, days as Dhaka days, names already looked up.
import type { Tender } from "../sales.ts";
import type { Buckets } from "../khata.ts";
import type { NoCredit, Turnover, VatStatus } from "../vat.ts";

/** One Dhaka day. Cancelled sales are left out; a return counts on the day it was made. base = without VAT and SD. */
export type DayFact = {
  day: string; count: number; subtotal: number; discount: number; vat: number; total: number; base: number; cost: number;
  returns: number; returned: number; returnBase: number; returnCost: number;
};
/** Sales less returns of one product, category or brand. */
export type ItemFact = { label: string; qty: number; revenue: number; base: number; cost: number };
export type CashDay = { day: string; salesIn: number; collected: number; cards: number; cod: number; refunds: number; expenses: number; suppliers: number; /** from the accounts: other income, the owner's money, loans */ otherIn?: number; otherOut?: number };
export type DueFact = { name: string; phone: string | null; due: number; ageing: Buckets };
export type StockFact = { name: string; sku: string; category: string; qty: number; value: number; retail: number };
export type SaleRateFact = { rate: number; value: number; sd: number; vat: number };
export type PurchaseFact = { value: number; vat: number; credit: number; reason: NoCredit | null };

/** One line of goods in, sold or otherwise moved, for the registers 6.1, 6.2 and 6.2.1. */
export type BookEntry = {
  at: string; kind: "purchase" | "sale" | "other"; productId: string; product: string;
  /** what it did to the stock, at cost; null: goods that aren't kept in stock */ stock: { qty: number; value: number } | null;
  /** on the document: quantity, value without tax, SD, VAT */ qty: number; value: number; sd: number; vat: number;
  party: { name: string; address: string; id: string }; doc: string; docAt: string; remark: string;
};
/** opening: per product id */
export type BookFact = { opening: Record<string, { qty: number; value: number }>; entries: BookEntry[] };

export type Facts = {
  "sales-summary": { days: DayFact[] };
  "sales-by-product": { items: ItemFact[] }; "sales-by-category": { items: ItemFact[] }; "sales-by-brand": { items: ItemFact[] };
  "sales-by-payment": { tenders: { method: Tender; n: number; amount: number; mdr: number }[] };
  "sales-hourly": { hours: { dow: number; hour: number; n: number; amount: number }[] };
  returns: { sold: number; rows: { id: string; number: string; at: string; invoiceNo: string; items: string; refunds: string[]; reason: string; total: number }[] };
  "gross-profit": { days: DayFact[] }; "profit-by-product": { items: ItemFact[] };
  discounts: { gross: number; sales: number; rows: { label: string; n: number; amount: number }[] };
  "stock-value": { rows: StockFact[] };
  "low-stock": { rows: { name: string; sku: string; qty: number; reorder: number; cost: number }[] };
  "dead-stock": { rows: { name: string; qty: number; value: number; last: string | null }[] };
  expiring: { rows: { name: string; batch: string; branch: string; expiry: string; days: number; qty: number; value: number }[] };
  serials: { counts: Record<string, number>; rows: { serial: string; name: string; status: string; branch: string; invoiceNo: string; warranty: string | null }[]; more?: number };
  movements: { count: number; unitsIn: number; unitsOut: number; rows: { at: string; name: string; branch: string; reason: string; qty: number; cost: number; by: string }[] };
  "dues-ageing": { rows: DueFact[] };
  "top-customers": { all: number; rows: { name: string; n: number; amount: number; last: string; due: number }[] };
  collections: { rows: { at: string; customer: string; method: string; ref: string; source: string; amount: number }[] };
  "loyalty-liability": { perPoint: number; holders: { name: string; points: number }[]; cards: { label: string; kind: string; balance: number }[]; earned: number; redeemed: number };
  "payables-ageing": { rows: DueFact[] };
  "purchase-summary": { payable: number; rows: { name: string; n: number; units: number; bought: number; paid: number; payable: number }[] };
  "register-sessions": { rows: { number: string; register: string; openedAt: string; closedAt: string | null; sales: number; expected: number; counted: number | null; variance: number | null; note: string | null; open: boolean }[] };
  "expenses-by-category": { rows: { en: string; bn: string; n: number; amount: number; drawer: number }[] };
  "cash-flow": { days: CashDay[] };
  "staff-sales": { rows: { name: string; n: number; amount: number; items: number }[] };
  "staff-discounts-voids": { capPct: number; rows: { name: string; live: number; manual: number; gross: number; voids: number; voided: number; approved: number; returns: number }[] };
  "other-income": { rows: { at: string; number: string; account: string; category: string; note: string; amount: number }[] };
  loans: { rows: { number: string; party: string; direction: "taken" | "given"; at: string; amount: number; back: number; left: number; last: string }[] };
  /** status: jobs taken in during the period, by where they are now */ "service-jobs": { status: Record<string, number>; rows: { name: string; open: number; delivered: number; service: number; parts: number }[] };
  couriers: { rows: { name: string; shipped: number; delivered: number; returned: number; inTransit: number; successPct: number; avgDays: number | null; charges: number; codCollected: number }[] };
  "vat-9.1": { status: VatStatus; sales: SaleRateFact[]; credit: { value: number; sd: number; vat: number }; debit: { value: number; vat: number }; purchases: PurchaseFact[] };
  "mushak-6.2.1": BookFact; "mushak-6.1": BookFact; "mushak-6.2": BookFact;
  "mushak-6.10": { rows: { side: "purchase" | "sale"; doc: string; at: string; value: number; party: { name: string; address: string; id: string } }[] };
  "mushak-6.7": { rows: { id: string; number: string; at: string; invoiceNo: string; buyer: string; value: number; sd: number; vat: number; total: number; reason: string }[] };
  "mushak-6.8": { rows: { id: string; number: string; at: string; invoiceNo: string; buyer: string; amount: number; vat: number; reason: string }[] };
  "mushak-6.5": { rows: { id: string; number: string; at: string; from: string; to: string; items: string; value: number; status: string }[] };
  turnover: { status: VatStatus; turnover: Turnover };
};
export type ReportKey = keyof Facts;

/** The Finance page (docs/phase-D §6): profit and loss, cash flow, and what the shop is owed and owes. */
export type FinanceView = {
  revenue: number; cost: number; expenses: { en: string; bn: string; amount: number }[]; flow: CashDay[];
  receivable: { get: number; give: number; owing: number }; payable: number; cards: number; /** other income of the period by category (money.accounts) */ otherIncome?: { category: string; amount: number }[];
};
