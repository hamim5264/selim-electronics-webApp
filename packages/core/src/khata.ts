// Credit given to customers and owed to suppliers, and the messages about it (docs/phase-D §5.1), shared by the web app
// and the backend. Pure: no I/O.
import { DAY_MS, DHAKA_MS, dhakaParts } from "./time.ts";

/** How money moves outside a sale: supplier payments, expenses, khata collections, gift card sales. */
export const PAY_METHODS = ["cash", "bank", "bkash", "nagad", "rocket", "card", "cheque"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
/** A payment to a supplier by one of these needs its reference: the TrxID, cheque or transfer number. */
export const SUPPLIER_REF_NEEDED: readonly PayMethod[] = ["bank", "cheque", "bkash", "nagad", "rocket"];

export const KHATA_REFS = ["sale", "return", "void", "collection", "manual", "payment_link", "opening"] as const;
export type KhataRef = (typeof KHATA_REFS)[number];
/** Entries made by hand can be reversed by hand. The others belong to a sale: void or return that instead. */
export const REVERSIBLE: readonly KhataRef[] = ["manual", "collection", "payment_link", "opening"];
/** What an entry adds to what the customer owes. */
export const khataDelta = (e: { kind: string; amount: number }) => (e.kind === "gave" ? e.amount : -e.amount);

export const SUPPLIER_KINDS = ["opening", "bill", "payment", "return"] as const;
export type SupplierEntryKind = (typeof SUPPLIER_KINDS)[number];
/** What an entry adds to what the shop owes the supplier. */
export const supplierDelta = (e: { kind: string; amount: number }) => (e.kind === "bill" || e.kind === "opening" ? e.amount : -e.amount);

// ── ageing (first in, first out) ─────────────────────────────────────────────────
export type Buckets = { b0: number; b30: number; b60: number; b90: number; total: number; oldestDays: number };
/** `amount` > 0 is a debit (they owe more), < 0 a credit. Credits pay the oldest debits first. */
export function ageItems(items: { at: string; amount: number }[], now: Date): Buckets {
  const debits: { at: string; left: number }[] = [];
  let credit = 0;
  for (const it of items.slice().sort((a, b) => a.at.localeCompare(b.at))) {
    if (it.amount > 0) debits.push({ at: it.at, left: it.amount });
    else credit += -it.amount;
  }
  for (const d of debits) {
    if (credit <= 0) break;
    const take = Math.min(d.left, credit);
    d.left -= take;
    credit -= take;
  }
  const out: Buckets = { b0: 0, b30: 0, b60: 0, b90: 0, total: 0, oldestDays: 0 };
  for (const d of debits) {
    if (d.left <= 0) continue;
    const days = Math.floor((now.getTime() - new Date(d.at).getTime()) / DAY_MS);
    if (days <= 30) out.b0 += d.left; else if (days <= 60) out.b30 += d.left; else if (days <= 90) out.b60 += d.left; else out.b90 += d.left;
    out.total += d.left;
    out.oldestDays = Math.max(out.oldestDays, days);
  }
  return out;
}

// ── messages ─────────────────────────────────────────────────────────────────────
/** GSM text: 160 chars, 153 per part. Bangla (Unicode): 70 chars, 67 per part. */
export function smsSegments(body: string): number {
  const unicode = /[^\x00-\x7F]/.test(body);
  const len = [...body].length;
  if (unicode) return len <= 70 ? 1 : Math.ceil(len / 67);
  return len <= 160 ? 1 : Math.ceil(len / 153);
}
export type QuietHours = { dndStart: number; dndEnd: number };
export function inDnd(at: Date, s: QuietHours): boolean {
  const { hour } = dhakaParts(at);
  return s.dndStart > s.dndEnd ? hour >= s.dndStart || hour < s.dndEnd : hour >= s.dndStart && hour < s.dndEnd;
}
/** The first moment after `at` outside the quiet hours (dndEnd:00 in Dhaka). */
export function nextSendTime(at: Date, s: QuietHours): Date {
  if (!inDnd(at, s)) return at;
  const local = new Date(at.getTime() + DHAKA_MS);
  let t = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), s.dndEnd) - DHAKA_MS;
  if (t <= at.getTime()) t += DAY_MS;
  return new Date(t);
}
/** Reminders go out in the morning run. */
export const REMIND_HOUR = 10;
/** `days` from now, at the hour the reminders go out. */
export function nextReminderAt(now: Date, days: number): Date {
  const local = new Date(now.getTime() + DHAKA_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + days, REMIND_HOUR) - DHAKA_MS);
}
export const renderTemplate = (tpl: string, vars: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? vars[k] : all));
export const takaText = (paisa: number) => `৳${(paisa / 100).toLocaleString("en-IN", { minimumFractionDigits: paisa % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export type KhataSettings = { reminderTemplate: string; dndStart: number; dndEnd: number; statementDays: number; overdueDays: number };
export const DEFAULT_KHATA: KhataSettings = {
  reminderTemplate: "Dear {customer}, {amount} is due at {shop}. Please pay: {pay_link}", dndStart: 21, dndEnd: 9, statementDays: 14, overdueDays: 30,
};

// ── message templates ──
export type SmsTemplate = { id: string; name: string; en: string; bn: string };
export const DEFAULT_SMS_TEMPLATES: SmsTemplate[] = [
  { id: "tpl_receipt", name: "Receipt", en: "Thanks for shopping at {shop}! Invoice {invoice}: {amount}. View: {link}", bn: "{shop}-এ কেনাকাটার জন্য ধন্যবাদ! চালান {invoice}: {amount}। দেখুন: {link}" },
  { id: "tpl_due", name: "Due reminder", en: "Dear {customer}, {amount} is due at {shop}. Pay here: {pay_link}", bn: "প্রিয় {customer}, {shop}-এ আপনার {amount} বাকি। পরিশোধ করুন: {pay_link}" },
  { id: "tpl_order", name: "Order confirmed", en: "{shop}: order {order} confirmed. Total {amount}. Track: {link}", bn: "{shop}: অর্ডার {order} নিশ্চিত। মোট {amount}। ট্র্যাক: {link}" },
  { id: "tpl_offer", name: "Offer", en: "{shop}: {offer} Valid till {date}. Reply STOP to opt out.", bn: "{shop}: {offer} {date} পর্যন্ত। বন্ধ করতে STOP লিখুন।" },
];
