// The notification centre (docs/phase-G §3.12): which events tell whom, and what the notice says. Shared by the web app
// and the backend. Pure: no I/O. `key` makes every event one notice.
import { DAY_MS, dhakaDay, dhakaMonth } from "./time.ts";

export const NOTICE_KINDS = ["online_order", "low_stock", "large_discount", "void", "khata_due", "session_variance", "plan_usage", "leave_request"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
/** Notices from DevEngine about the shop's own bill: always on, for owners only, so they aren't among the shop's choices. */
export const BILLING_NOTICE = "billing";
/** DevEngine answered a ticket: always on, for whoever asked and for owners. */
export const SUPPORT_NOTICE = "support";
/** The owner's own data: their copy is ready, or a webhook was switched off. Always on, for owners. */
export const DATA_NOTICE = "data";
export type AnyNoticeKind = NoticeKind | typeof BILLING_NOTICE | typeof SUPPORT_NOTICE | typeof DATA_NOTICE;
const ownKind = (kind: AnyNoticeKind): kind is typeof BILLING_NOTICE | typeof SUPPORT_NOTICE | typeof DATA_NOTICE => kind === BILLING_NOTICE || kind === SUPPORT_NOTICE || kind === DATA_NOTICE;
export type NoticeChannel = "in_app" | "sms" | "email" | "push";
export type NoticePrefs = { largeDiscountPct: number; rules: Record<NoticeKind, { to: ("owner" | "manager")[]; channels: NoticeChannel[] }> };
export const DEFAULT_NOTICE_PREFS: NoticePrefs = {
  largeDiscountPct: 15,
  rules: {
    online_order: { to: ["owner", "manager"], channels: ["in_app", "push"] },
    low_stock: { to: ["owner", "manager"], channels: ["in_app"] },
    large_discount: { to: ["owner"], channels: ["in_app"] },
    void: { to: ["owner", "manager"], channels: ["in_app"] },
    khata_due: { to: ["owner"], channels: ["in_app"] },
    session_variance: { to: ["owner"], channels: ["in_app", "sms"] },
    leave_request: { to: ["owner", "manager"], channels: ["in_app"] },
    plan_usage: { to: ["owner"], channels: ["in_app", "email"] },
  },
};

export type NoticeAudience = "owner" | "manager" | "none";
/** Managers are the manager role and anybody who may change the shop's settings. */
export const audienceOf = (m: { owner: boolean; roleId: string; can: (permission: string) => boolean }): NoticeAudience =>
  m.owner ? "owner" : m.roleId === "role_manager" || m.can("settings.manage") ? "manager" : "none";
/** Which notices a person sees: owners get "owner" rules, everyone else with manager-level access gets "manager" rules. */
export const noticeAudience = (prefs: NoticePrefs, kind: AnyNoticeKind, who: NoticeAudience): boolean => (ownKind(kind) ? who === "owner" : who !== "none" && !!prefs.rules[kind]?.to.includes(who));
export const noticeOn = (prefs: NoticePrefs, kind: AnyNoticeKind): boolean => ownKind(kind) || !!prefs.rules[kind] && prefs.rules[kind].channels.includes("in_app") && prefs.rules[kind].to.length > 0;

/** `link`: the admin path after /:shop/admin/ */
export type NoticeText = { kind: AnyNoticeKind; key: string; link: string; title: string; titleBn: string; body: string; bodyBn: string };
const tk = (p: number) => `৳${Math.round(p / 100).toLocaleString("en-IN")}`;

export const orderNotice = (o: { id: string; orderNo: string; name: string; total: number }): NoticeText =>
  ({ kind: "online_order", key: `order:${o.id}`, link: `orders/${o.id}`, title: `New online order ${o.orderNo}`, titleBn: `নতুন অনলাইন অর্ডার ${o.orderNo}`, body: `${o.name} · ${tk(o.total)}`, bodyBn: `${o.name} · ${tk(o.total)}` });
/** Goes to the people who hear about online orders: it is a customer waiting too. */
export const enquiryNotice = (e: { id: string; name: string; phone: string; about: string }): NoticeText =>
  ({ kind: "online_order", key: `ask:${e.id}`, link: "online-store/enquiries", title: `${e.name} sent a message from your website`, titleBn: `${e.name} ওয়েবসাইট থেকে বার্তা পাঠিয়েছেন`, body: [e.phone, e.about].filter(Boolean).join(" · "), bodyBn: [e.phone, e.about].filter(Boolean).join(" · ") });
export const ticketNotice = (t: { messageId: string; number: string; subject: string; body: string }): NoticeText => ({
  kind: SUPPORT_NOTICE, key: `ticket:${t.messageId}`, link: "help", title: `DevEngine answered ${t.number}`, titleBn: `${t.number}-এর উত্তর এসেছে`,
  body: `${t.subject}: ${t.body}`.slice(0, 200), bodyBn: `${t.subject}: ${t.body}`.slice(0, 200),
});
export const voidNotice = (s: { id: string; invoiceNo: string; total: number; reason?: string | null }): NoticeText =>
  ({ kind: "void", key: `void:${s.id}`, link: `sales/${s.id}`, title: `Invoice ${s.invoiceNo} voided`, titleBn: `চালান ${s.invoiceNo} বাতিল`, body: `${tk(s.total)} · ${s.reason ?? ""}`, bodyBn: `${tk(s.total)} · ${s.reason ?? ""}` });
/** The discount in whole percent when it is big enough to tell somebody, else 0. */
export const bigDiscount = (prefs: NoticePrefs, s: { subtotal: number; discount: number }): number =>
  s.subtotal > 0 && s.discount > 0 && (s.discount / s.subtotal) * 100 >= prefs.largeDiscountPct ? Math.max(1, Math.round((s.discount / s.subtotal) * 100)) : 0;
export const discountNotice = (s: { id: string; invoiceNo: string; discount: number; pct: number; approvedBy?: string | null }): NoticeText => ({
  kind: "large_discount", key: `disc:${s.id}`, link: `sales/${s.id}`, title: `${s.pct}% discount on ${s.invoiceNo}`, titleBn: `${s.invoiceNo}-এ ${s.pct}% ছাড়`,
  body: `${tk(s.discount)} off${s.approvedBy ? ` · approved by ${s.approvedBy}` : ""}`, bodyBn: `${tk(s.discount)} ছাড়`,
});
export const varianceNotice = (x: { id: string; number: string; variance: number; closedBy?: string | null }): NoticeText => ({
  kind: "session_variance", key: `var:${x.id}`, link: `cash/sessions/${x.id}`, title: `Cash ${x.variance > 0 ? "over" : "short"} by ${tk(Math.abs(x.variance))}`, titleBn: `ক্যাশ ${tk(Math.abs(x.variance))} ${x.variance > 0 ? "বেশি" : "কম"}`,
  body: `Session ${x.number} · closed by ${x.closedBy ?? ""}`, bodyBn: `সেশন ${x.number}`,
});
/** Once a day. */
export const lowStockNotice = (count: number, names: { en: string; bn?: string | null }[], now: Date): NoticeText => ({
  kind: "low_stock", key: `low:${dhakaDay(now)}`, link: "inventory", title: count === 1 ? "1 product is low on stock" : `${count} products are low on stock`, titleBn: `${count}টি পণ্যের স্টক কম`,
  body: names.slice(0, 3).map(n => n.en).join(", "), bodyBn: names.slice(0, 3).map(n => n.bn || n.en).join(", "),
});
/** Once a week. */
export const khataDueNotice = (count: number, due: number, overdueDays: number, now: Date): NoticeText => ({
  kind: "khata_due", key: `due:${Math.floor(now.getTime() / (7 * DAY_MS))}`, link: "khata", title: count === 1 ? "1 customer is overdue" : `${count} customers are overdue`, titleBn: `${count} জন গ্রাহকের বাকি মেয়াদোত্তীর্ণ`,
  body: `${tk(due)} waiting over ${overdueDays} days`, bodyBn: `${tk(due)} বাকি`,
});
/** Once a day while any kisti is late. Goes to the people who hear about overdue khata: it is the same money. */
export const kistiLateNotice = (count: number, late: number, now: Date): NoticeText => ({
  kind: "khata_due", key: `kisti:${dhakaDay(now)}`, link: "kisti/late", title: count === 1 ? "1 kisti is late" : `${count} kisti are late`, titleBn: `${count}টি কিস্তি বকেয়া`,
  body: `${tk(late)} should have come in`, bodyBn: `${tk(late)} আসার কথা ছিল`,
});
export const leaveNotice = (l: { id: string; name: string; from: string; to: string; days: number; reason: string }): NoticeText => ({
  kind: "leave_request", key: `leave:${l.id}`, link: "staff/leave", title: `${l.name} asked for leave`, titleBn: `${l.name} ছুটির আবেদন করেছেন`,
  body: `${l.from}${l.to !== l.from ? ` to ${l.to}` : ""} · ${l.days} day${l.days === 1 ? "" : "s"} · ${l.reason}`, bodyBn: `${l.from}${l.to !== l.from ? ` থেকে ${l.to}` : ""} · ${l.days} দিন`,
});
export type UsageAlert = { key: string; label: string; labelBn: string; used: number; max: number };
/** At 80% and at the limit, once each a month. */
export const usageNotice = (u: UsageAlert, now: Date): NoticeText => {
  const step = u.used >= u.max ? 100 : 80;
  return {
    kind: "plan_usage", key: `use:${u.key}:${step}:${dhakaMonth(now)}`, link: "billing", title: step === 100 ? `${u.label}: limit reached` : `${u.label}: 80% used`, titleBn: step === 100 ? `${u.labelBn}: সীমা শেষ` : `${u.labelBn}: ৮০% ব্যবহৃত`,
    body: `${u.used} of ${u.max}`, bodyBn: `${u.max}-এর মধ্যে ${u.used}`,
  };
};
export const dataCopyNotice = (id: string, days: number): NoticeText =>
  ({ kind: DATA_NOTICE, key: `copy:${id}`, link: "settings/data", title: "The copy of your shop's data is ready", titleBn: "আপনার দোকানের ডেটার কপি তৈরি", body: `Download it within ${days} days, in Settings.`, bodyBn: `${days} দিনের মধ্যে সেটিংস থেকে ডাউনলোড করুন।` });
export const webhookOffNotice = (id: string, host: string, now: Date): NoticeText =>
  ({ kind: DATA_NOTICE, key: `hook:${id}:${now.getTime()}`, link: "settings/api", title: "A webhook was switched off", titleBn: "একটি ওয়েবহুক বন্ধ হয়েছে", body: `${host} didn't answer for a long time. Check it and turn it on again.`, bodyBn: `${host} অনেকক্ষণ সাড়া দেয়নি। দেখে আবার চালু করুন।` });
