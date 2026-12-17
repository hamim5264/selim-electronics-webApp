// The shop's activity log in plain sentences: "Voided invoice INV-12 · ৳1,250". Built from the audit log, which keeps a
// word for the action ("sale.void") and a few facts about it. A new word is never a blank line: what isn't listed here
// is put together from its two halves. Pure: no I/O.
import { MORE_SAID } from "./activityWords.ts";
import { formatMoney, toBnDigits } from "./format.ts";

export const ACTIVITY_AREAS = ["sales", "products", "customers", "suppliers", "orders", "money", "staff", "settings", "data"] as const;
export type ActivityArea = (typeof ACTIVITY_AREAS)[number];
export const AREA_TEXT: Record<ActivityArea, { en: string; bn: string }> = {
  sales: { en: "Sales", bn: "বিক্রি" }, products: { en: "Products and stock", bn: "পণ্য ও স্টক" }, customers: { en: "Customers and khata", bn: "গ্রাহক ও খাতা" }, suppliers: { en: "Suppliers and buying", bn: "সাপ্লায়ার ও ক্রয়" },
  orders: { en: "Orders and delivery", bn: "অর্ডার ও ডেলিভারি" }, money: { en: "Cash and expenses", bn: "ক্যাশ ও খরচ" }, staff: { en: "Staff and pay", bn: "স্টাফ ও বেতন" }, settings: { en: "Settings and website", bn: "সেটিংস ও ওয়েবসাইট" }, data: { en: "Files, API and support", bn: "ফাইল, API ও সাপোর্ট" },
};
type Noun = [area: ActivityArea, en: string, bn: string];
/** The first half of the word. */
const NOUNS: Record<string, Noun> = {
  challan: ["sales", "a delivery challan", "ডেলিভারি চালান"], used: ["sales", "a used item", "পুরোনো পণ্য"], review: ["orders", "a review", "রিভিউ"], enquiry: ["orders", "a website message", "ওয়েবসাইটের বার্তা"], sales_page: ["orders", "a sales page", "সেলস পেজ"], unfinished: ["orders", "an unfinished order", "অসমাপ্ত অর্ডার"], growth: ["orders", "the website's growth tools", "ওয়েবসাইটের টুল"], whatsapp: ["settings", "WhatsApp", "হোয়াটসঅ্যাপ"], size_chart: ["products", "a size chart", "সাইজ চার্ট"],
  sale: ["sales", "a sale", "বিক্রি"], quotation: ["sales", "a quotation", "কোটেশন"], installment: ["sales", "a kisti plan", "কিস্তি"], kisti: ["sales", "a kisti plan", "কিস্তি"], service: ["sales", "a service job", "সার্ভিসের কাজ"], repair: ["sales", "a repair", "মেরামত"], claim: ["sales", "a claim", "ক্লেইম"],
  approval: ["sales", "an approval", "অনুমোদন"], vat: ["sales", "a VAT paper", "ভ্যাটের কাগজ"], promo: ["sales", "an offer", "অফার"], giftcard: ["sales", "a gift card", "গিফট কার্ড"], campaign: ["sales", "an SMS campaign", "এসএমএস ক্যাম্পেইন"],
  product: ["products", "a product", "পণ্য"], stock: ["products", "stock", "স্টক"], price_list: ["products", "a price list", "দামের তালিকা"], category: ["products", "a category", "ক্যাটাগরি"], brand: ["products", "a brand", "ব্র্যান্ড"], used_goods: ["products", "used goods", "পুরোনো পণ্য"],
  customer: ["customers", "a customer", "গ্রাহক"], customer_group: ["customers", "a customer group", "গ্রাহক গ্রুপ"], khata: ["customers", "the khata", "খাতা"], loyalty: ["customers", "loyalty points", "লয়্যালটি পয়েন্ট"],
  supplier: ["suppliers", "a supplier", "সাপ্লায়ার"], purchase: ["suppliers", "a purchase", "ক্রয়"],
  order: ["orders", "an order", "অর্ডার"], courier: ["orders", "a courier", "কুরিয়ার"], payout: ["orders", "a courier payout", "কুরিয়ার পেআউট"], dispute: ["orders", "a courier dispute", "কুরিয়ার আপত্তি"], zone: ["orders", "a delivery area", "ডেলিভারি এলাকা"], blocklist: ["orders", "the block list", "ব্লক তালিকা"],
  cash: ["money", "the cash drawer", "ক্যাশ ড্রয়ার"], expense: ["money", "an expense", "খরচ"], account: ["money", "an account", "হিসাব"],
  staff: ["staff", "a staff member", "স্টাফ"], role: ["staff", "a role", "রোল"], hr: ["staff", "staff records", "স্টাফের রেকর্ড"], pin: ["staff", "a PIN", "পিন"],
  settings: ["settings", "settings", "সেটিংস"], branch: ["settings", "a branch", "শাখা"], register: ["settings", "a register", "কাউন্টার"], device: ["settings", "a till device", "টিল ডিভাইস"], store: ["settings", "the online store", "অনলাইন স্টোর"], design: ["settings", "the website design", "ওয়েবসাইটের ডিজাইন"],
  report: ["data", "a report", "রিপোর্ট"], data: ["data", "shop data", "দোকানের ডেটা"], import: ["data", "an import", "ইমপোর্ট"], api: ["data", "the API", "API"], webhook: ["data", "a webhook", "ওয়েবহুক"], support: ["data", "DevEngine support", "DevEngine সাপোর্ট"], ticket: ["data", "a support question", "সাপোর্টের প্রশ্ন"],
};
/** The second half. {n} is what it is about. */
const VERBS: Record<string, [string, string]> = {
  create: ["Added {n}", "{n} যোগ করেছেন"], add: ["Added {n}", "{n} যোগ করেছেন"], update: ["Changed {n}", "{n} বদলেছেন"], edit: ["Changed {n}", "{n} বদলেছেন"], save: ["Changed {n}", "{n} বদলেছেন"], delete: ["Removed {n}", "{n} মুছেছেন"], remove: ["Removed {n}", "{n} মুছেছেন"],
  archive: ["Archived {n}", "{n} আর্কাইভ করেছেন"], restore: ["Brought back {n}", "{n} ফিরিয়ে এনেছেন"], void: ["Voided {n}", "{n} বাতিল করেছেন"], cancel: ["Cancelled {n}", "{n} বাতিল করেছেন"], cancelled: ["Cancelled {n}", "{n} বাতিল করেছেন"], open: ["Opened {n}", "{n} খুলেছেন"], close: ["Closed {n}", "{n} বন্ধ করেছেন"],
  send: ["Sent {n}", "{n} পাঠিয়েছেন"], accept: ["Accepted {n}", "{n} গ্রহণ করেছেন"], reject: ["Rejected {n}", "{n} ফিরিয়ে দিয়েছেন"], pay: ["Took a payment for {n}", "{n}-এর টাকা নিয়েছেন"], pause: ["Paused {n}", "{n} থামিয়েছেন"], resume: ["Started {n} again", "{n} আবার চালু করেছেন"], connect: ["Connected {n}", "{n} যুক্ত করেছেন"], disconnect: ["Disconnected {n}", "{n} বিচ্ছিন্ন করেছেন"],
  export: ["Exported {n}", "{n} এক্সপোর্ট করেছেন"], import: ["Imported {n}", "{n} ইমপোর্ট করেছেন"], revoke: ["Took back {n}", "{n} বাতিল করেছেন"],
};
/** Whole sentences. {x} is the number or name from the details. */
const SAID: Record<string, [string, string]> = {
  ...MORE_SAID,
  "sale.complete": ["Sold {x}", "বিক্রি করেছেন {x}"], "sale.offline_sync": ["Sent an offline sale {x}", "অফলাইন বিক্রি পাঠিয়েছেন {x}"], "sale.order_invoice": ["Made invoice {x} for an order", "অর্ডারের চালান {x} করেছেন"], "sale.void": ["Voided invoice {x}", "চালান {x} বাতিল করেছেন"], "sale.return": ["Took goods back, {x}", "ফেরত নিয়েছেন, {x}"], "sale.exchange": ["Exchanged goods, {x}", "পণ্য বদলে দিয়েছেন, {x}"], "sale.review": ["Checked an offline sale", "অফলাইন বিক্রি যাচাই করেছেন"],
  "approval.give": ["Approved something with a PIN", "পিন দিয়ে অনুমোদন দিয়েছেন"], "vat.debit_note": ["Issued debit note {x}", "ডেবিট নোট {x} দিয়েছেন"], "giftcard.topup": ["Added money to a gift card", "গিফট কার্ডে টাকা যোগ করেছেন"], "giftcard.issue": ["Sold a gift card", "গিফট কার্ড বিক্রি করেছেন"],
  "product.create": ["Added product {x}", "পণ্য {x} যোগ করেছেন"], "product.update": ["Changed a product", "পণ্য বদলেছেন"], "product.import": ["Imported products", "পণ্য ইমপোর্ট করেছেন"], "stock.adjust": ["Adjusted stock, {x}", "স্টক সমন্বয় করেছেন, {x}"], "stock.count_approve": ["Approved stock count {x}", "স্টক গণনা {x} অনুমোদন করেছেন"], "stock.transfer_send": ["Sent transfer {x}", "ট্রান্সফার {x} পাঠিয়েছেন"], "stock.transfer_receive": ["Received transfer {x}", "ট্রান্সফার {x} গ্রহণ করেছেন"],
  "khata.got": ["Took a khata payment", "খাতার টাকা পেয়েছেন"], "khata.gave": ["Added a due to a khata", "খাতায় বাকি লিখেছেন"], "khata.reverse": ["Reversed a khata entry", "খাতার এন্ট্রি উল্টেছেন"], "khata.remind_sms": ["Sent a due reminder by SMS", "এসএমএসে বাকির কথা মনে করিয়েছেন"], "khata.remind_whatsapp": ["Sent a due reminder on WhatsApp", "হোয়াটসঅ্যাপে বাকির কথা মনে করিয়েছেন"], "khata.reminder_schedule": ["Set up reminders for a customer", "গ্রাহকের রিমাইন্ডার চালু করেছেন"], "khata.reminder_stop": ["Stopped reminders for a customer", "গ্রাহকের রিমাইন্ডার বন্ধ করেছেন"],
  "khata.share_link": ["Made a khata link", "খাতার লিংক বানিয়েছেন"], "khata.share_link_revoke": ["Took back a khata link", "খাতার লিংক বাতিল করেছেন"], "loyalty.adjust": ["Changed loyalty points", "লয়্যালটি পয়েন্ট বদলেছেন"],
  "supplier.opening": ["Added a supplier's old due", "সাপ্লায়ারের আগের দেনা যোগ করেছেন"], "supplier.payment": ["Paid a supplier, {x}", "সাপ্লায়ারকে টাকা দিয়েছেন, {x}"], "supplier.payment_reverse": ["Reversed a supplier payment, {x}", "সাপ্লায়ারের পেমেন্ট উল্টেছেন, {x}"], "supplier.return": ["Sent goods back to a supplier, {x}", "সাপ্লায়ারকে মাল ফেরত দিয়েছেন, {x}"],
  "purchase.receive": ["Received goods, {x}", "মাল গ্রহণ করেছেন, {x}"], "purchase.ordered": ["Sent purchase order {x}", "ক্রয় অর্ডার {x} পাঠিয়েছেন"], "purchase.closed": ["Closed purchase order {x}", "ক্রয় অর্ডার {x} বন্ধ করেছেন"], "purchase.cancelled": ["Cancelled purchase order {x}", "ক্রয় অর্ডার {x} বাতিল করেছেন"], "purchase.vat_invoice": ["Saved a supplier's VAT invoice, {x}", "সাপ্লায়ারের ভ্যাট চালান সেভ করেছেন, {x}"],
  "order.create": ["Added order {x}", "অর্ডার {x} যোগ করেছেন"], "order.edit": ["Changed order {x}", "অর্ডার {x} বদলেছেন"], "order.confirmed": ["Confirmed order {x}", "অর্ডার {x} কনফার্ম করেছেন"], "order.packed": ["Packed order {x}", "অর্ডার {x} প্যাক করেছেন"], "order.shipped": ["Shipped order {x}", "অর্ডার {x} পাঠিয়েছেন"], "order.delivered": ["Order {x} was delivered", "অর্ডার {x} পৌঁছেছে"], "order.cancelled": ["Cancelled order {x}", "অর্ডার {x} বাতিল করেছেন"], "order.on_hold": ["Put order {x} on hold", "অর্ডার {x} আটকে রেখেছেন"],
  "order.returned": ["Order {x} came back", "অর্ডার {x} ফেরত এসেছে"], "order.paid": ["Took a payment for order {x}", "অর্ডার {x}-এর টাকা নিয়েছেন"], "order.refunded": ["Refunded order {x}", "অর্ডার {x}-এর টাকা ফেরত দিয়েছেন"], "order.return_receive": ["Took back the goods of order {x}", "অর্ডার {x}-এর মাল ফেরত নিয়েছেন"], "order.booking_failed": ["Booking a courier failed for order {x}", "অর্ডার {x}-এর কুরিয়ার বুকিং হয়নি"], "payout.import": ["Imported a courier payout, {x}", "কুরিয়ার পেআউট ইমপোর্ট করেছেন, {x}"],
  "courier.active": ["Turned a courier on or off", "কুরিয়ার চালু বা বন্ধ করেছেন"], "courier.default": ["Chose the usual courier", "নিয়মিত কুরিয়ার বেছেছেন"], "blocklist.add": ["Blocked a phone number", "একটি নম্বর ব্লক করেছেন"], "blocklist.remove": ["Unblocked a phone number", "একটি নম্বর আনব্লক করেছেন"],
  "cash.session_open": ["Opened the register, {x}", "কাউন্টার খুলেছেন, {x}"], "cash.session_close": ["Closed the register, {x}", "কাউন্টার বন্ধ করেছেন, {x}"], "cash.in": ["Put cash in the drawer", "ড্রয়ারে টাকা রেখেছেন"], "cash.out": ["Took cash out of the drawer", "ড্রয়ার থেকে টাকা নিয়েছেন"], "expense.add": ["Added expense {x}", "খরচ {x} যোগ করেছেন"], "expense.void": ["Voided expense {x}", "খরচ {x} বাতিল করেছেন"],
  "staff.invite": ["Invited somebody to the team", "টিমে একজনকে আমন্ত্রণ করেছেন"], "staff.invite_again": ["Sent an invitation again", "আবার আমন্ত্রণ পাঠিয়েছেন"], "staff.invite_revoke": ["Took back an invitation", "আমন্ত্রণ বাতিল করেছেন"], "staff.joined": ["Joined the team", "টিমে যোগ দিয়েছেন"], "staff.update": ["Changed somebody's role or branches", "একজনের রোল বা শাখা বদলেছেন"], "staff.deactivate": ["Turned off a team member's access", "একজনের প্রবেশ বন্ধ করেছেন"], "staff.reactivate": ["Turned a team member's access back on", "একজনের প্রবেশ আবার চালু করেছেন"],
  "role.create": ["Added the role {x}", "রোল {x} যোগ করেছেন"], "role.update": ["Changed the role {x}", "রোল {x} বদলেছেন"], "role.delete": ["Removed the role {x}", "রোল {x} মুছেছেন"], "pin.set": ["Set their own PIN", "নিজের পিন দিয়েছেন"], "pin.reset": ["Reset a team member's PIN", "একজনের পিন রিসেট করেছেন"], "pin.switch": ["Signed in at a till with a PIN", "পিন দিয়ে টিলে ঢুকেছেন"], "pin.locked": ["A PIN was locked after wrong tries", "ভুল চেষ্টায় একটি পিন লক হয়েছে"],
  "hr.clock_in": ["Clocked in", "হাজিরা দিয়েছেন"], "hr.clock_out": ["Clocked out", "কাজ শেষ করেছেন"], "hr.attendance_edit": ["Changed attendance", "হাজিরা বদলেছেন"], "hr.leave_request": ["Asked for leave", "ছুটি চেয়েছেন"], "hr.leave_approved": ["Approved leave", "ছুটি অনুমোদন করেছেন"], "hr.leave_rejected": ["Turned down leave", "ছুটি নাকচ করেছেন"], "hr.salary": ["Changed somebody's salary", "একজনের বেতন বদলেছেন"], "hr.advance": ["Gave a salary advance", "বেতনের অগ্রিম দিয়েছেন"], "hr.advance_cancel": ["Cancelled a salary advance", "বেতনের অগ্রিম বাতিল করেছেন"],
  "hr.payroll_create": ["Started payroll {x}", "পেরোল {x} শুরু করেছেন"], "hr.payroll_adjust": ["Changed payroll {x}", "পেরোল {x} বদলেছেন"], "hr.payroll_recalculate": ["Worked out payroll {x} again", "পেরোল {x} আবার হিসাব করেছেন"], "hr.payroll_final": ["Finalised payroll {x}", "পেরোল {x} চূড়ান্ত করেছেন"], "hr.payroll_paid": ["Paid payroll {x}", "পেরোল {x}-এর বেতন দিয়েছেন"], "hr.payroll_delete": ["Deleted payroll {x}", "পেরোল {x} মুছেছেন"],
  "branch.create": ["Added the branch {x}", "শাখা {x} যোগ করেছেন"], "branch.update": ["Changed the branch {x}", "শাখা {x} বদলেছেন"], "branch.archive": ["Closed the branch {x}", "শাখা {x} বন্ধ করেছেন"], "branch.restore": ["Opened the branch {x} again", "শাখা {x} আবার খুলেছেন"], "register.create": ["Added the register {x}", "কাউন্টার {x} যোগ করেছেন"], "register.update": ["Changed the register {x}", "কাউন্টার {x} বদলেছেন"], "device.register": ["Registered a till, {x}", "টিল যুক্ত করেছেন, {x}"], "device.revoke": ["Removed a till", "টিল সরিয়েছেন"],
  "store.publish": ["Published the website", "ওয়েবসাইট প্রকাশ করেছেন"], "store.unpublish": ["Took the website offline", "ওয়েবসাইট বন্ধ করেছেন"], "store.settings": ["Changed the website settings", "ওয়েবসাইটের সেটিংস বদলেছেন"], "store.domain_add": ["Added a domain", "ডোমেইন যোগ করেছেন"], "store.domain_remove": ["Removed a domain", "ডোমেইন সরিয়েছেন"], "store.gateway_connect": ["Connected online payments", "অনলাইন পেমেন্ট যুক্ত করেছেন"], "store.gateway_disconnect": ["Disconnected online payments", "অনলাইন পেমেন্ট বিচ্ছিন্ন করেছেন"],
  "report.export": ["Exported a report", "রিপোর্ট এক্সপোর্ট করেছেন"], "data.copy": ["Asked for a copy of all the shop's data", "দোকানের সব ডেটার কপি চেয়েছেন"], "data.copy_download": ["Downloaded a copy of all the shop's data", "দোকানের সব ডেটার কপি ডাউনলোড করেছেন"], "data.khata_download": ["Downloaded the khata", "খাতা ডাউনলোড করেছেন"], "import.start": ["Imported old data: {x}", "পুরোনো ডেটা এনেছেন: {x}"], "import.undo": ["Took back an import: {x}", "ইমপোর্ট ফিরিয়ে নিয়েছেন: {x}"],
  "api.key_create": ["Made the API key {x}", "API কী {x} বানিয়েছেন"], "api.key_revoke": ["Switched off the API key {x}", "API কী {x} বন্ধ করেছেন"], "webhook.create": ["Added a webhook address", "ওয়েবহুকের ঠিকানা যোগ করেছেন"], "webhook.update": ["Changed a webhook address", "ওয়েবহুকের ঠিকানা বদলেছেন"], "webhook.remove": ["Removed a webhook address", "ওয়েবহুকের ঠিকানা সরিয়েছেন"], "webhook.secret": ["Made a new webhook secret", "ওয়েবহুকের নতুন গোপন কী বানিয়েছেন"], "webhook.off": ["A webhook was switched off after failing", "ব্যর্থ হওয়ায় একটি ওয়েবহুক বন্ধ হয়েছে"],
  "support.request": ["DevEngine support opened a page", "DevEngine সাপোর্ট একটি পেজ খুলেছে"], "support.session.request": ["DevEngine support asked to come in", "DevEngine সাপোর্ট ঢুকতে চেয়েছে"], "support.session.approve": ["Let DevEngine support in", "DevEngine সাপোর্টকে ঢুকতে দিয়েছেন"], "support.session.decline": ["Turned down DevEngine support", "DevEngine সাপোর্টকে না করেছেন"], "support.session.end": ["Ended the support session", "সাপোর্ট সেশন শেষ করেছেন"], "support.session.emergency": ["DevEngine support came in for an emergency", "জরুরি কারণে DevEngine সাপোর্ট ঢুকেছে"],
  "ticket.open": ["Asked DevEngine support, {x}", "DevEngine সাপোর্টে লিখেছেন, {x}"], "ticket.close": ["Closed support question {x}", "সাপোর্টের প্রশ্ন {x} বন্ধ করেছেন"],
};
const SECTIONS: Record<string, [string, string]> = {
  business: ["business profile", "ব্যবসার তথ্য"], tax: ["tax and VAT", "কর ও ভ্যাট"], payments: ["payment methods", "পেমেন্ট পদ্ধতি"], receipts: ["receipts", "রসিদ"], language: ["language", "ভাষা"], selling: ["selling rules", "বিক্রির নিয়ম"], khata: ["khata rules", "খাতার নিয়ম"], loyalty: ["loyalty rules", "লয়্যালটির নিয়ম"], orders: ["order rules", "অর্ডারের নিয়ম"],
  notifications: ["notifications", "নোটিফিকেশন"], sms: ["SMS texts", "এসএমএসের লেখা"], printers: ["printers", "প্রিন্টার"], labels: ["labels", "লেবেল"], barcode: ["barcodes", "বারকোড"], hr: ["work rules", "কাজের নিয়ম"], turnover: ["earlier sales for VAT", "ভ্যাটের আগের বিক্রি"], menu: ["the menu", "মেনু"],
};

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const nounOf = (action: string): [key: string, noun: Noun | undefined, rest: string] => {
  const [key, ...rest] = action.split(".");
  return [key, has(NOUNS, key) ? NOUNS[key] : undefined, rest.join(".")];
};
export const areaOf = (action: string): ActivityArea => nounOf(action)[1]?.[0] ?? "data";
/** The words an area's actions start with: "sale.", "quotation." … */
export const areaPrefixes = (area: ActivityArea): string[] => Object.entries(NOUNS).filter(([, n]) => n[0] === area).map(([k]) => `${k}.`);

/** The facts a line may show. Everything else in the log stays in the log: who may see a salary or a cost isn't everybody. */
export const SHOWN = ["number", "invoiceNo", "orderNo", "name", "sku", "amount", "total", "price", "method", "reason", "rows", "lines", "kind", "section", "format", "points", "count", "product"] as const;
export type ActivityFacts = Partial<Record<(typeof SHOWN)[number], string | number>>;
export function factsOf(action: string, target: string | null, details: unknown): ActivityFacts {
  const d = (details && typeof details === "object" ? details : {}) as Record<string, unknown>, out: ActivityFacts = {};
  for (const k of SHOWN) { const v = d[k]; if (typeof v === "string" ? v !== "" : typeof v === "number") out[k] = typeof v === "string" ? v.slice(0, 120) : v as number; }
  const to = d.to as { price?: unknown } | undefined;
  if (action === "product.update" && typeof to?.price === "number") out.price = to.price;
  if (action.startsWith("settings.") && target?.startsWith("settings:")) out.section = target.slice(9);
  return out;
}

/** One sentence, then the facts worth reading with it. */
export function activityText(action: string, facts: ActivityFacts, bn: boolean): { text: string; more: string } {
  const i = bn ? 1 : 0, digits = bn ? "bn" as const : "en" as const, x = facts.invoiceNo ?? facts.orderNo ?? facts.number ?? facts.name ?? facts.sku ?? "";
  const [key, noun, rest] = nounOf(action);
  let text: string;
  if (facts.section && action === "settings.update") text = [`Changed ${SECTIONS[facts.section]?.[0] ?? "settings"}`, `${SECTIONS[facts.section]?.[1] ?? "সেটিংস"} বদলেছেন`][i];
  else if (SAID[action]) text = SAID[action][i].replace("{x}", String(x)).replace(/[\s,:]+$/, "").replace(/\s+/g, " ");
  else {
    const last = rest.split(/[._]/).at(-1) ?? "", verb = has(VERBS, rest) ? VERBS[rest] : has(VERBS, last) ? VERBS[last] : undefined, n = noun ? noun[bn ? 2 : 1] : key.replace(/_/g, " ");
    text = verb ? verb[i].replace("{n}", n) : `${n.replace(/^an? |^the /, "").replace(/^./, c => c.toUpperCase())}: ${rest.replace(/[._]/g, " ")}`;
    if (x) text += ` ${x}`;
  }
  const money = facts.amount ?? facts.total ?? facts.price, more: string[] = [];
  if (typeof money === "number") more.push(formatMoney(money, { digits }));
  if (typeof facts.rows === "number") more.push(bn ? `${toBnDigits(String(facts.rows))} সারি` : `${facts.rows} rows`);
  if (typeof facts.points === "number") more.push(bn ? `${toBnDigits(String(facts.points))} পয়েন্ট` : `${facts.points} points`);
  if (facts.format) more.push(String(facts.format).toUpperCase());
  if (facts.reason) more.push(String(facts.reason));
  return { text, more: more.join(" · ") };
}
