// Phase G settings (docs/phase-G §3, §5.2): defaults, versioned section saves, VAT status history,
// receipt template versions, SMS credits and the notification centre.
import { audit, fail, sum, uid, type Ctx } from "./base";
import { overdueCustomers } from "./ledger";
import { lowStock } from "./stock";
import type { Notice, NoticeKind, NoticePrefs, ShopDb, ShopSettings, SmsTemplate, Tender, VatStatus } from "./types";

export type GSettings = Pick<ShopSettings,
  "roundingStep" | "business" | "tax" | "pay" | "receiptX" | "receiptVersions" | "printers" | "labels" | "barcode" | "notify" | "sms" | "language" | "data" | "developer" | "versions">;

export const NOTICE_KINDS: NoticeKind[] = ["online_order", "low_stock", "large_discount", "void", "khata_due", "session_variance", "plan_usage", "leave_request"];

export const DEFAULT_SMS_TEMPLATES: SmsTemplate[] = [
  { id: "tpl_receipt", name: "Receipt", en: "Thanks for shopping at {shop}! Invoice {invoice}: {amount}. View: {link}", bn: "{shop}-এ কেনাকাটার জন্য ধন্যবাদ! চালান {invoice}: {amount}। দেখুন: {link}" },
  { id: "tpl_due", name: "Due reminder", en: "Dear {customer}, {amount} is due at {shop}. Pay here: {pay_link}", bn: "প্রিয় {customer}, {shop}-এ আপনার {amount} বাকি। পরিশোধ করুন: {pay_link}" },
  { id: "tpl_order", name: "Order confirmed", en: "{shop}: order {order} confirmed. Total {amount}. Track: {link}", bn: "{shop}: অর্ডার {order} নিশ্চিত। মোট {amount}। ট্র্যাক: {link}" },
  { id: "tpl_offer", name: "Offer", en: "{shop}: {offer} Valid till {date}. Reply STOP to opt out.", bn: "{shop}: {offer} {date} পর্যন্ত। বন্ধ করতে STOP লিখুন।" },
];

export function phaseGSettings(s: Pick<ShopSettings, "nameEn" | "receipt" | "vat" | "payments" | "rounding">, owner: { name: string; phone: string }, now: string, branchRegisters: string[] = []): GSettings {
  const order: Tender[] = ["cash", "bkash", "nagad", "card", "rocket", "upay", "bangla_qr"];
  const receiptX = { paper: s.receipt.width, showLogo: true, header: "", headerBn: "", footerBn: "ধন্যবাদ, আবার আসবেন", showBin: true, mushak63: s.vat.status === "vat", qr: true, digits: "en" as const, returnPolicy: "Returns within 7 days with this receipt.", version: 1 };
  return {
    roundingStep: 1,
    business: {
      legalName: s.nameEn, tradeLicence: "", ownerName: owner.name, email: "",
      hours: [0, 1, 2, 3, 4, 5, 6].map(day => ({ day, open: "10:00", close: "21:00", closed: day === 5 })),
    },
    tax: { circle: "", division: "", sdRate: 0, efdMode: "none", history: [{ status: s.vat.status, from: now, at: now, by: owner.name }] },
    pay: {
      order,
      wallets: { bkash: { number: s.payments.walletNumber || "", type: "merchant" }, nagad: { number: s.payments.walletNumber || "", type: "personal" }, rocket: { number: "", type: "personal" }, upay: { number: "", type: "personal" } },
      cardBank: "", requireTrx: { bkash: true, nagad: true, rocket: true, upay: true },
      gateway: { storeId: "", mode: "sandbox", secretSet: false, secretLast4: "", updatedAt: null },
    },
    receiptX,
    receiptVersions: [{ version: 1, at: now, by: owner.name, receipt: s.receipt, extra: receiptX }],
    printers: [{ id: "prn_1", name: "Counter printer", registerId: branchRegisters[0] ?? null, connection: "dialog", paper: s.receipt.width, bangla: "raster", autoCut: true, drawerKick: true, copies: 1 }],
    labels: { size: "38x25", barcode: "code128", language: "browser", fields: { name: true, price: true, sku: false, barcode: true, shop: true, mrp: false } },
    barcode: { internalPrefix: "29", nextNumber: 1 },
    notify: {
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
    },
    sms: { sender: "shared", maskingId: "", maskingStatus: "none", templates: DEFAULT_SMS_TEMPLATES.map(t => ({ ...t })) },
    language: { uiLang: "en", uiDigits: "en", receiptDigits: "en", dateFormat: "d_mon_y", bnCalendar: false, rounding: s.rounding ? "1" : "none" },
    data: { backupEmail: "", backupEvery: "off", closureRequestedAt: null },
    developer: { offline: false },
    versions: {},
  };
}

// ── versioned saves ──────────────────────────────────────────────────────────────
/** Stale-edit guard (phase H: If-Match → 409). `base` is the version the form loaded. */
function bump(db: ShopDb, section: string, base: number | undefined): Record<string, number> {
  const cur = db.settings.versions?.[section] ?? 0;
  if (base !== undefined && base !== cur) fail("state", "Someone else saved these settings while you were editing. Reload to see their changes.");
  return { ...db.settings.versions, [section]: cur + 1 };
}
export const sectionVersion = (db: Pick<ShopDb, "settings">, section: string) => db.settings.versions?.[section] ?? 0;

/** Save a patch of ShopSettings under one section's version. */
export function saveSettingsTx(db: ShopDb, section: string, patch: Partial<ShopSettings>, base: number | undefined, ctx: Ctx): ShopDb {
  const versions = bump(db, section, base);
  const d = { ...db, settings: { ...db.settings, ...patch, versions } };
  audit(d, ctx, "settings.update", section);
  return d;
}

export const BIN_RE = /^\d{13}$/;
export const VAT_RATES = [15, 10, 7.5, 5, 2.4, 2, 1.5, 0];

/** Tax section: a VAT status change asks for the date it took effect; reports split there. */
export function saveTaxTx(db: ShopDb, input: { vat: ShopSettings["vat"]; tax: Omit<ShopSettings["tax"], "history">; buyerInfoThreshold: number; effectiveFrom?: string }, base: number | undefined, ctx: Ctx): ShopDb {
  const { vat, tax } = input;
  if (vat.status === "vat" && !BIN_RE.test(vat.bin ?? "")) fail("invalid", "A VAT-registered shop needs its 13-digit BIN");
  if (!VAT_RATES.includes(vat.defaultRate)) fail("invalid", "Choose a VAT rate from the list");
  if (tax.sdRate < 0 || tax.sdRate > 500) fail("invalid", "Check the SD rate");
  let history = db.settings.tax.history;
  if (vat.status !== db.settings.vat.status) {
    if (!input.effectiveFrom) fail("invalid", "Pick the date the new VAT status takes effect");
    history = [...history, { status: vat.status as VatStatus, from: input.effectiveFrom!, at: ctx.now.toISOString(), by: ctx.by }];
  }
  const d = saveSettingsTx(db, "tax", { vat, tax: { ...tax, history }, buyerInfoThreshold: input.buyerInfoThreshold }, base, ctx);
  if (vat.status !== db.settings.vat.status) audit(d, ctx, "settings.vat_status", `${db.settings.vat.status} → ${vat.status}`, { detail: `from ${input.effectiveFrom}` });
  return d;
}
/** VAT status in force on a date (reports split at each change). */
export function vatStatusOn(db: Pick<ShopDb, "settings">, at: string): VatStatus {
  const h = [...db.settings.tax.history].sort((a, b) => a.from.localeCompare(b.from));
  let s = h[0]?.status ?? db.settings.vat.status;
  for (const x of h) if (x.from <= at) s = x.status;
  return s;
}

/** Receipts: every save is a new template version; issued sales keep theirs (§5.2). */
export function saveReceiptTx(db: ShopDb, receipt: ShopSettings["receipt"], extra: ShopSettings["receiptX"], base: number | undefined, ctx: Ctx): ShopDb {
  if (receipt.footer.length > 300 || extra.footerBn.length > 300) fail("invalid", "Keep the footer under 300 characters");
  const version = Math.max(0, ...db.settings.receiptVersions.map(v => v.version)) + 1;
  const x = { ...extra, version };
  const r = { ...receipt, width: extra.paper === "a4" ? receipt.width : extra.paper };
  return saveSettingsTx(db, "receipts", {
    receipt: r, receiptX: x,
    receiptVersions: [...db.settings.receiptVersions, { version, at: ctx.now.toISOString(), by: ctx.by, receipt: r, extra: x }].slice(-30),
  }, base, ctx);
}
/** Template a sale was issued under (falls back to the current one for sales before phase G). */
export function receiptTemplateFor(s: Pick<ShopSettings, "receipt" | "receiptX" | "receiptVersions">, version?: number) {
  const v = version ? s.receiptVersions.find(x => x.version === version) : undefined;
  return v ? { receipt: v.receipt, extra: v.extra } : { receipt: s.receipt, extra: s.receiptX };
}

/** Payments: the gateway secret is write-only. The UI sends a new secret or nothing; only "is set" and the last 4 are kept. */
export function savePaymentsTx(db: ShopDb, input: { payments: ShopSettings["payments"]; pay: ShopSettings["pay"]; mdr: ShopSettings["mdr"]; newSecret?: string }, base: number | undefined, ctx: Ctx): ShopDb {
  const { pay } = input;
  for (const [k, w] of Object.entries(pay.wallets)) {
    if (input.payments[k as keyof ShopSettings["payments"]] && w.number && !/^01[3-9]\d{8}$/.test(w.number)) fail("invalid", `Check the ${k} number (01XXXXXXXXX)`);
  }
  for (const [k, v] of Object.entries(input.mdr)) if ((v ?? 0) < 0 || (v ?? 0) > 10) fail("invalid", `MDR for ${k} must be 0 to 10%`);
  if (!Object.entries(input.payments).some(([k, v]) => k !== "walletNumber" && k !== "qrImage" && v === true)) fail("invalid", "Keep at least one payment method on");
  let gateway = pay.gateway;
  if (input.newSecret !== undefined && input.newSecret !== "") {
    if (input.newSecret.length < 8) fail("invalid", "That doesn't look like a store password");
    gateway = { ...gateway, secretSet: true, secretLast4: input.newSecret.slice(-4), updatedAt: ctx.now.toISOString() };
  }
  const d = saveSettingsTx(db, "payments", { payments: input.payments, pay: { ...pay, gateway }, mdr: input.mdr }, base, ctx);
  if (gateway !== pay.gateway) audit(d, ctx, "settings.secret_set", "sslcommerz.store_password");
  return d;
}

// ── SMS credits ──────────────────────────────────────────────────────────────────
export const smsCreditBalance = (db: Pick<ShopDb, "smsCredits">) => sum(db.smsCredits ?? [], c => c.delta);
export const SMS_PACKS = [{ credits: 500, price: 25000 }, { credits: 1000, price: 45000 }, { credits: 5000, price: 200000 }];
export function buySmsTx(db: ShopDb, credits: number, ctx: Ctx): ShopDb {
  const pack = SMS_PACKS.find(p => p.credits === credits) ?? fail("invalid", "Choose a pack");
  const d = { ...db, smsCredits: [{ id: uid("smc"), delta: pack.credits, reason: "purchase" as const, note: `৳${pack.price / 100}`, at: ctx.now.toISOString(), by: ctx.by }, ...db.smsCredits] };
  audit(d, ctx, "sms.buy_credits", `${pack.credits} credits`);
  return d;
}
export function requestMaskingTx(db: ShopDb, senderId: string, ctx: Ctx): ShopDb {
  const id = senderId.trim();
  if (!/^[A-Za-z0-9 .-]{3,11}$/.test(id)) fail("invalid", "A sender ID is 3 to 11 letters or digits");
  const d = { ...db, settings: { ...db.settings, sms: { ...db.settings.sms, sender: "masking" as const, maskingId: id, maskingStatus: "requested" as const } } };
  audit(d, ctx, "sms.masking_request", id);
  return d;
}

// ── notifications ────────────────────────────────────────────────────────────────
type Draft = Omit<Notice, "id" | "readAt">;
const DAY = 86400000;
export type UsageAlert = { key: string; label: string; labelBn: string; used: number; max: number };

/**
 * Turn what happened since the last scan into notices (one per event, de-duplicated by key).
 * Runs on shell load, every minute, and from "Run scheduled jobs". Phase H raises them from the jobs that cause them.
 */
export function scanNoticesTx(db: ShopDb, ctx: Ctx, usage: UsageAlert[] = []): { db: ShopDb; added: number } {
  const since = ctx.now.getTime() - 14 * DAY;
  const seen = new Set(db.notices.map(n => n.key));
  const out: Draft[] = [];
  const at = (iso: string) => new Date(iso).getTime() >= since;
  const push = (n: Draft) => { if (!seen.has(n.key)) { seen.add(n.key); out.push(n); } };
  const tk = (p: number) => `৳${Math.round(p / 100).toLocaleString("en-IN")}`;
  const rules = db.settings.notify.rules;
  const on = (k: NoticeKind) => !!rules[k] && rules[k].channels.includes("in_app") && rules[k].to.length > 0;

  if (on("online_order")) for (const o of db.orders.filter(o => o.status === "new" && at(o.createdAt))) {
    push({ kind: "online_order", key: `order:${o.id}`, at: o.createdAt, link: `orders/${o.id}`, title: `New online order ${o.orderNo}`, titleBn: `নতুন অনলাইন অর্ডার ${o.orderNo}`, body: `${o.shipTo.name} · ${tk(o.total)}`, bodyBn: `${o.shipTo.name} · ${tk(o.total)}` });
  }
  if (on("void")) for (const s of db.sales.filter(s => s.status === "void" && s.voidedAt && at(s.voidedAt))) {
    push({ kind: "void", key: `void:${s.id}`, at: s.voidedAt!, link: `sales/${s.id}`, title: `Invoice ${s.invoiceNo} voided`, titleBn: `চালান ${s.invoiceNo} বাতিল`, body: `${tk(s.total)} · ${s.voidReason ?? ""}`, bodyBn: `${tk(s.total)} · ${s.voidReason ?? ""}` });
  }
  if (on("large_discount")) for (const s of db.sales.filter(s => s.status !== "void" && at(s.createdAt) && s.subtotal > 0 && (s.discountTotal / s.subtotal) * 100 >= db.settings.notify.largeDiscountPct)) {
    const pct = Math.round((s.discountTotal / s.subtotal) * 100);
    push({ kind: "large_discount", key: `disc:${s.id}`, at: s.createdAt, link: `sales/${s.id}`, title: `${pct}% discount on ${s.invoiceNo}`, titleBn: `${s.invoiceNo}-এ ${pct}% ছাড়`, body: `${tk(s.discountTotal)} off${s.approvedBy ? ` · approved by ${s.approvedBy}` : ""}`, bodyBn: `${tk(s.discountTotal)} ছাড়` });
  }
  if (on("session_variance")) for (const x of db.sessions.filter(x => x.status === "closed" && x.closedAt && at(x.closedAt) && (x.variance ?? 0) !== 0)) {
    const v = x.variance ?? 0;
    push({ kind: "session_variance", key: `var:${x.id}`, at: x.closedAt!, link: `cash/sessions/${x.id}`, title: `Cash ${v > 0 ? "over" : "short"} by ${tk(Math.abs(v))}`, titleBn: `ক্যাশ ${tk(Math.abs(v))} ${v > 0 ? "বেশি" : "কম"}`, body: `Session ${x.number} · closed by ${x.closedBy ?? ""}`, bodyBn: `সেশন ${x.number}` });
  }
  if (on("low_stock")) {
    const low = lowStock(db, db.branchIds);
    const day = new Date(ctx.now.getTime() + 6 * 3600000).toISOString().slice(0, 10);
    if (low.length) push({ kind: "low_stock", key: `low:${day}`, at: ctx.now.toISOString(), link: "inventory", title: `${low.length} products are low on stock`, titleBn: `${low.length}টি পণ্যের স্টক কম`, body: low.slice(0, 3).map(x => x.product.nameEn).join(", "), bodyBn: low.slice(0, 3).map(x => x.product.nameBn || x.product.nameEn).join(", ") });
  }
  if (on("khata_due")) {
    const due = overdueCustomers(db, ctx.now);
    const week = Math.floor(ctx.now.getTime() / (7 * DAY));
    if (due.length) push({ kind: "khata_due", key: `due:${week}`, at: ctx.now.toISOString(), link: "khata", title: `${due.length} customers are overdue`, titleBn: `${due.length} জন গ্রাহকের বাকি মেয়াদোত্তীর্ণ`, body: `${tk(sum(due, x => x.customer.due))} waiting over ${db.settings.khata.overdueDays} days`, bodyBn: `${tk(sum(due, x => x.customer.due))} বাকি` });
  }
  if (on("leave_request")) for (const l of (db.hr?.leaves ?? []).filter(l => l.status === "pending" && at(l.at))) {
    const who = db.members.find(m => m.id === l.memberId)?.name ?? "";
    push({ kind: "leave_request", key: `leave:${l.id}`, at: l.at, link: "staff/leave", title: `${who} asked for leave`, titleBn: `${who} ছুটির আবেদন করেছেন`, body: `${l.from}${l.to !== l.from ? ` to ${l.to}` : ""} · ${l.days} days · ${l.reason}`, bodyBn: `${l.from}${l.to !== l.from ? ` থেকে ${l.to}` : ""} · ${l.days} দিন` });
  }
  if (on("plan_usage")) for (const u of usage) {
    const step = u.used >= u.max ? 100 : 80;
    const month = new Date(ctx.now.getTime() + 6 * 3600000).toISOString().slice(0, 7);
    push({ kind: "plan_usage", key: `use:${u.key}:${step}:${month}`, at: ctx.now.toISOString(), link: "billing", title: step === 100 ? `${u.label}: limit reached` : `${u.label}: 80% used`, titleBn: step === 100 ? `${u.labelBn}: সীমা শেষ` : `${u.labelBn}: ৮০% ব্যবহৃত`, body: `${u.used} of ${u.max}`, bodyBn: `${u.max}-এর মধ্যে ${u.used}` });
  }
  if (!out.length) return { db, added: 0 };
  const rows: Notice[] = out.map(n => ({ ...n, id: uid("ntc"), readAt: null }));
  const notices = [...rows, ...db.notices].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 300);
  return { db: { ...db, notices }, added: rows.length };
}

/** Which notices a member sees: owners get "owner" rules, everyone else with manager-level access gets "manager" rules. */
export function noticeAudience(prefs: NoticePrefs, kind: NoticeKind, who: "owner" | "manager" | "none") {
  return who !== "none" && !!prefs.rules[kind]?.to.includes(who);
}
export function markNoticesTx(db: ShopDb, ids: string[] | "all", ctx: Ctx): ShopDb {
  const now = ctx.now.toISOString();
  return { ...db, notices: db.notices.map(n => (!n.readAt && (ids === "all" || ids.includes(n.id)) ? { ...n, readAt: now } : n)) };
}

// ── data export (CSV) ────────────────────────────────────────────────────────────
const cell = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (head: string[], rows: unknown[][]) => "﻿" + [head, ...rows].map(r => r.map(cell).join(",")).join("\n");
export function exportCsv(db: ShopDb, kind: "products" | "customers" | "sales" | "khata"): string {
  const tk = (p: number) => (p / 100).toFixed(2);
  if (kind === "products") return toCsv(["sku", "name_en", "name_bn", "barcode", "price", "cost", "vat_rate", "archived"], db.products.filter(p => p.kind !== "variant_parent").map(p => [p.sku, p.nameEn, p.nameBn, p.barcode, tk(p.price), tk(p.cost), p.vatRate, p.archivedAt ? "yes" : ""]));
  if (kind === "customers") return toCsv(["name_en", "name_bn", "phone", "due", "credit_limit", "created"], db.customers.map(c => [c.nameEn, c.nameBn, c.phone, tk(c.due), tk(c.creditLimit ?? 0), c.createdAt.slice(0, 10)]));
  if (kind === "sales") return toCsv(["invoice", "date", "branch", "cashier", "customer", "subtotal", "discount", "vat", "total", "status"], db.sales.map(s => [s.invoiceNo, s.createdAt, s.branchId, s.cashierId, s.customerId, tk(s.subtotal), tk(s.discountTotal), tk(s.vatTotal), tk(s.total), s.status]));
  return toCsv(["date", "customer", "kind", "amount", "ref", "note", "by"], db.khata.map(k => [k.at, db.customers.find(c => c.id === k.customerId)?.nameEn ?? k.customerId, k.kind, tk(k.amount), k.refType, k.note, k.by]));
}
export function requestClosureTx(db: ShopDb, reason: string, ctx: Ctx): ShopDb {
  if (reason.trim().length < 3) fail("invalid", "Tell us briefly why you're closing");
  const d = { ...db, settings: { ...db.settings, data: { ...db.settings.data, closureRequestedAt: ctx.now.toISOString(), closureReason: reason.trim() } } };
  audit(d, ctx, "shop.closure_requested", reason.trim());
  return d;
}
