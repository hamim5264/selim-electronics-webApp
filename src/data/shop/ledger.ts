// Phase D ledgers (docs/phase-D §5.1): khata (customer credit) and the supplier ledger, both append-only,
// plus due reminders, SMS/WhatsApp messages and public statement links. Pure transactions like core.ts:
// phase H runs them as Postgres functions (khata_entries, supplier_entries, reminders, share_links).
import { audit, fail, nextNo, sum, uid, type Ctx } from "./base";
import { dhakaParts } from "./promotions";
import type { Customer, KhataEntry, KhataRef, Message, PayMethod, Reminder, ShareLink, ShopDb, SupplierEntry } from "./types";

const DAY = 86400000;
const iso = (d: Date) => d.toISOString();

// ── khata ───────────────────────────────────────────────────────────────────────
/** Append an entry and keep the cached customer balance in step (the phase-H `customer_balances` view). */
export function postKhata(d: ShopDb, e: Omit<KhataEntry, "id">): KhataEntry {
  if (!(e.amount > 0) || !Number.isInteger(e.amount)) fail("invalid", "Amount must be more than 0");
  const entry: KhataEntry = { ...e, id: uid("kh") };
  d.khata = [...d.khata, entry];
  const delta = e.kind === "gave" ? e.amount : -e.amount;
  d.customers = d.customers.map(c => (c.id === e.customerId ? { ...c, due: c.due + delta } : c));
  return entry;
}

const customer = (db: ShopDb, id: string): Customer => db.customers.find(c => c.id === id) ?? fail("not_found", "Customer not found");

export type KhataInput = {
  customerId: string; kind: "gave" | "got"; amount: number; note?: string; photo?: string;
  /** backdated entry (YYYY-MM-DD); never in the future */ date?: string;
  method?: PayMethod | null; trxId?: string; branchId?: string | null; sessionId?: string | null;
};
/** Got (money received) or Gave (credit given / goods on credit). */
export function khataEntryTx(db: ShopDb, input: KhataInput, ctx: Ctx): { db: ShopDb; entry: KhataEntry } {
  const c = customer(db, input.customerId);
  if (!(input.amount > 0)) fail("invalid", "Enter an amount");
  if ((input.note ?? "").length > 200) fail("invalid", "Keep the note under 200 characters");
  let at = ctx.now;
  if (input.date) {
    const day = new Date(`${input.date}T12:00:00+06:00`);
    if (Number.isNaN(day.getTime())) fail("invalid", "Pick a valid date");
    if (day.getTime() > ctx.now.getTime() + DAY / 2) fail("invalid", "The date can't be in the future");
    if (input.date !== new Date(ctx.now.getTime() + 6 * 3600000).toISOString().slice(0, 10)) at = day;
  }
  if (input.sessionId && input.method !== "cash") fail("invalid", "Only cash goes into the drawer");
  const d = { ...db };
  const refType: KhataRef = input.kind === "got" && input.method ? "collection" : "manual";
  const entry = postKhata(d, {
    customerId: c.id, kind: input.kind, amount: Math.round(input.amount), refType, note: input.note?.trim() || undefined, photo: input.photo,
    method: input.kind === "got" ? input.method ?? null : null, trxId: input.trxId?.trim() || undefined, branchId: input.branchId ?? null,
    sessionId: input.sessionId ?? null, at: iso(at), by: ctx.by,
  });
  audit(d, ctx, input.kind === "got" ? "khata.got" : "khata.gave", c.nameEn, { detail: `৳${(entry.amount / 100).toFixed(2)}${entry.note ? ` · ${entry.note}` : ""}`, customerId: c.id });
  return { db: d, entry };
}

const REVERSIBLE: KhataRef[] = ["manual", "collection", "payment_link", "opening"];
/** "Delete" = a reversal entry of the opposite kind. Sale-linked entries are reversed by voiding or returning the sale. */
export function reverseKhataTx(db: ShopDb, entryId: string, reason: string, ctx: Ctx): ShopDb {
  const e = db.khata.find(x => x.id === entryId) ?? fail("not_found", "Entry not found");
  if (e.reversedBy) fail("state", "Already reversed");
  if (e.reverses) fail("state", "A reversal can't be reversed: add a new entry instead");
  if (!REVERSIBLE.includes(e.refType)) fail("state", "This entry belongs to a sale: void or return the sale instead");
  if (reason.trim().length < 3) fail("invalid", "Give a reason");
  const d = { ...db };
  const rev = postKhata(d, {
    customerId: e.customerId, kind: e.kind === "gave" ? "got" : "gave", amount: e.amount, refType: e.refType, refId: e.refId ?? null,
    method: e.method ?? null, branchId: e.branchId ?? null, note: e.note, at: iso(ctx.now), by: ctx.by, reverses: e.id, reason: reason.trim(),
    // a reversed drawer collection takes the cash back out of the session it went into
    sessionId: e.sessionId ?? null,
  });
  d.khata = d.khata.map(x => (x.id === e.id ? { ...x, reversedBy: rev.id } : x));
  const c = d.customers.find(x => x.id === e.customerId);
  audit(d, ctx, "khata.reverse", c?.nameEn ?? e.customerId, { detail: `${e.kind} ৳${(e.amount / 100).toFixed(2)} · ${reason.trim()}`, customerId: e.customerId });
  return d;
}

const byTime = <T extends { at: string }>(a: T, b: T) => a.at.localeCompare(b.at);
/** Chronological ledger with the running balance after each row. */
export function khataLedger(db: Pick<ShopDb, "khata">, customerId: string) {
  let bal = 0;
  return db.khata.filter(e => e.customerId === customerId).slice().sort(byTime).map(entry => {
    bal += entry.kind === "gave" ? entry.amount : -entry.amount;
    return { entry, balance: bal };
  });
}
/** "You will get" (customers who owe the shop) and "You will give" (customers the shop owes: advances, credit). */
export function khataTotals(db: Pick<ShopDb, "customers">) {
  return {
    get: sum(db.customers.filter(c => c.due > 0), c => c.due),
    give: sum(db.customers.filter(c => c.due < 0), c => -c.due),
    owing: db.customers.filter(c => c.due > 0).length,
  };
}
export function lastKhataActivity(db: Pick<ShopDb, "khata">, customerId: string): string | null {
  let last: string | null = null;
  for (const e of db.khata) if (e.customerId === customerId && (!last || e.at > last)) last = e.at;
  return last;
}

// ── ageing (first in, first out) ─────────────────────────────────────────────────
export type Buckets = { b0: number; b30: number; b60: number; b90: number; total: number; oldestDays: number };
/** `amount` > 0 is a debit (they owe more), < 0 a credit. Credits pay the oldest debits first. */
export function ageItems(items: { at: string; amount: number }[], now: Date): Buckets {
  const debits: { at: string; left: number }[] = [];
  let credit = 0;
  for (const it of items.slice().sort(byTime)) {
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
    const days = Math.floor((now.getTime() - new Date(d.at).getTime()) / DAY);
    if (days <= 30) out.b0 += d.left; else if (days <= 60) out.b30 += d.left; else if (days <= 90) out.b60 += d.left; else out.b90 += d.left;
    out.total += d.left;
    out.oldestDays = Math.max(out.oldestDays, days);
  }
  return out;
}
export const customerAgeing = (db: Pick<ShopDb, "khata">, customerId: string, now: Date) =>
  ageItems(db.khata.filter(e => e.customerId === customerId).map(e => ({ at: e.at, amount: e.kind === "gave" ? e.amount : -e.amount })), now);
export const supplierAgeing = (db: Pick<ShopDb, "supplierEntries">, supplierId: string, now: Date) =>
  ageItems(db.supplierEntries.filter(e => e.supplierId === supplierId).map(e => ({ at: e.at, amount: e.kind === "bill" || e.kind === "opening" ? e.amount : -e.amount })), now);
/** Customers whose oldest unpaid credit is older than the overdue setting. */
export function overdueCustomers(db: ShopDb, now: Date) {
  return db.customers
    .filter(c => c.due > 0)
    .map(c => ({ customer: c, ageing: customerAgeing(db, c.id, now) }))
    .filter(x => x.ageing.oldestDays >= db.settings.khata.overdueDays)
    .sort((a, b) => b.customer.due - a.customer.due);
}

// ── supplier ledger ──────────────────────────────────────────────────────────────
/** Append an entry and keep the cached payable in step. */
export function postSupplier(d: ShopDb, e: Omit<SupplierEntry, "id">): SupplierEntry {
  if (!(e.amount > 0) || !Number.isInteger(e.amount)) fail("invalid", "Amount must be more than 0");
  const entry: SupplierEntry = { ...e, id: uid("se") };
  d.supplierEntries = [...d.supplierEntries, entry];
  const delta = e.kind === "bill" || e.kind === "opening" ? e.amount : -e.amount;
  d.suppliers = d.suppliers.map(s => (s.id === e.supplierId ? { ...s, payable: s.payable + delta } : s));
  return entry;
}
export type SupplierPaymentInput = { supplierId: string; amount: number; method: PayMethod; reference?: string; note?: string; branchId: string; sessionId?: string | null };
export function supplierPaymentTx(db: ShopDb, input: SupplierPaymentInput, ctx: Ctx): { db: ShopDb; entry: SupplierEntry } {
  const s = db.suppliers.find(x => x.id === input.supplierId) ?? fail("not_found", "Supplier not found");
  if (!(input.amount > 0)) fail("invalid", "Enter an amount");
  if (input.amount > s.payable) fail("invalid", `You owe ${s.name} only ৳${(s.payable / 100).toLocaleString("en-IN")}`);
  if (["bank", "cheque", "bkash", "nagad", "rocket"].includes(input.method) && !input.reference?.trim()) fail("trx", input.method === "cheque" ? "Enter the cheque number" : "Enter the transaction reference");
  if (input.sessionId && input.method !== "cash") fail("invalid", "Only cash comes out of the drawer");
  const d = { ...db, seq: { ...db.seq } };
  const entry = postSupplier(d, {
    supplierId: s.id, kind: "payment", amount: Math.round(input.amount), method: input.method, reference: input.reference?.trim() || undefined,
    note: input.note?.trim() || undefined, branchId: input.branchId, sessionId: input.sessionId ?? null, at: iso(ctx.now), by: ctx.by,
    number: nextNo(d, input.branchId, "spay", ctx.now, "SP", 4),
  });
  audit(d, ctx, "supplier.payment", s.name, { detail: `${entry.number} · ৳${(entry.amount / 100).toFixed(2)} · ${input.method}`, supplierId: s.id });
  return { db: d, entry };
}
export function reverseSupplierPaymentTx(db: ShopDb, entryId: string, reason: string, ctx: Ctx): ShopDb {
  const e = db.supplierEntries.find(x => x.id === entryId) ?? fail("not_found", "Entry not found");
  if (e.kind !== "payment") fail("state", "Only payments can be reversed here");
  if (e.reversedBy || e.reverses) fail("state", "Already reversed");
  if (reason.trim().length < 3) fail("invalid", "Give a reason");
  const d = { ...db };
  // a reversed payment is money the supplier gives back: a bill-side entry of the same amount
  const rev = postSupplier(d, { supplierId: e.supplierId, kind: "bill", amount: e.amount, refId: e.id, method: e.method, branchId: e.branchId, sessionId: e.sessionId ?? null, note: `Reversal of ${e.number ?? "payment"}`, at: iso(ctx.now), by: ctx.by, reverses: e.id, reason: reason.trim() });
  d.supplierEntries = d.supplierEntries.map(x => (x.id === e.id ? { ...x, reversedBy: rev.id } : x));
  const s = d.suppliers.find(x => x.id === e.supplierId);
  audit(d, ctx, "supplier.payment_reverse", s?.name ?? e.supplierId, { detail: `${e.number ?? ""} · ${reason.trim()}`, supplierId: e.supplierId });
  return d;
}
export function supplierLedger(db: Pick<ShopDb, "supplierEntries">, supplierId: string) {
  let bal = 0;
  return db.supplierEntries.filter(e => e.supplierId === supplierId).slice().sort(byTime).map(entry => {
    bal += entry.kind === "bill" || entry.kind === "opening" ? entry.amount : -entry.amount;
    return { entry, balance: bal };
  });
}

// ── messages: SMS (counted against limit.sms_month) and WhatsApp (click-to-chat, free) ───────────
/** GSM text: 160 chars, 153 per part. Bangla (Unicode): 70 chars, 67 per part. */
export function smsSegments(body: string): number {
  const unicode = /[^\x00-\x7F]/.test(body);
  const len = [...body].length;
  if (unicode) return len <= 70 ? 1 : Math.ceil(len / 67);
  return len <= 160 ? 1 : Math.ceil(len / 153);
}
export function inDnd(at: Date, s: { dndStart: number; dndEnd: number }): boolean {
  const { hour } = dhakaParts(at);
  return s.dndStart > s.dndEnd ? hour >= s.dndStart || hour < s.dndEnd : hour >= s.dndStart && hour < s.dndEnd;
}
/** The first moment after `at` outside the DND window (dndEnd:00 Bangladesh time). */
export function nextSendTime(at: Date, s: { dndStart: number; dndEnd: number }): Date {
  if (!inDnd(at, s)) return at;
  const local = new Date(at.getTime() + 6 * 3600000);
  const target = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), s.dndEnd, 0, 0));
  let t = target.getTime() - 6 * 3600000;
  if (t <= at.getTime()) t += DAY;
  return new Date(t);
}
export const dhakaMonth = (d: Date) => new Date(d.getTime() + 6 * 3600000).toISOString().slice(0, 7);
/** SMS parts used this calendar month (sent and waiting for the DND window to end). */
export function smsUsedThisMonth(db: Pick<ShopDb, "messages">, now: Date): number {
  const m = dhakaMonth(now);
  return sum(db.messages.filter(x => x.channel === "sms" && (x.status === "sent" || x.status === "held_dnd") && dhakaMonth(new Date(x.at)) === m), x => x.segments);
}
/** SMS parts paid from bought credits this month (they extend this month's allowance). */
const paidThisMonth = (db: Pick<ShopDb, "smsCredits">, now: Date) => { const m = dhakaMonth(now); return -sum((db.smsCredits ?? []).filter(c => c.reason === "send" && dhakaMonth(new Date(c.at)) === m), c => c.delta); };
export const renderTemplate = (tpl: string, vars: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? vars[k] : all));

export type MessageInput = { channel: "sms" | "whatsapp"; to: string; customerId?: string | null; kind: Message["kind"]; body: string };
/** smsLimit: the plan's limit.sms_month (-1 = unlimited). Reminders respect opt-out; every SMS respects DND hours. */
export function queueMessageTx(db: ShopDb, m: MessageInput, ctx: Ctx, opts: { smsLimit: number }): { db: ShopDb; message: Message } {
  if (!m.body.trim()) fail("invalid", "The message is empty");
  if (!/^(\+?880|0)1[3-9]\d{8}$/.test(m.to.replace(/[\s-]/g, ""))) fail("invalid", "Not a Bangladesh mobile number");
  const c = m.customerId ? db.customers.find(x => x.id === m.customerId) : undefined;
  const segments = m.channel === "sms" ? smsSegments(m.body) : 0;
  let status: Message["status"] = "sent";
  let sendAt = ctx.now;
  let paid = 0;
  if (m.channel === "sms") {
    if (m.kind === "reminder" && c && !c.optInSms) status = "blocked_opt_out";
    else if (opts.smsLimit !== -1 && smsUsedThisMonth(db, ctx.now) + segments > opts.smsLimit + paidThisMonth(db, ctx.now)) {
      // over the plan's monthly allowance: bought credits cover it, else the message is blocked
      if (sum(db.smsCredits ?? [], c => c.delta) >= segments) paid = segments; else status = "blocked_limit";
    }
    else if (inDnd(ctx.now, db.settings.khata)) { status = "held_dnd"; sendAt = nextSendTime(ctx.now, db.settings.khata); }
  }
  const message: Message = {
    id: uid("msg"), channel: m.channel, to: m.to, customerId: m.customerId ?? null, kind: m.kind, body: m.body, segments, status,
    at: iso(ctx.now), sendAt: iso(sendAt), sentAt: status === "sent" ? iso(ctx.now) : null, by: ctx.by,
  };
  const d = { ...db, messages: [message, ...db.messages].slice(0, 2000) };
  if (paid) d.smsCredits = [{ id: uid("smc"), delta: -paid, reason: "send", note: message.id, at: iso(ctx.now), by: ctx.by }, ...(db.smsCredits ?? [])];
  if (m.kind === "reminder") audit(d, ctx, `khata.remind_${m.channel}`, c?.nameEn ?? m.to, { detail: status.replace(/_/g, " "), customerId: m.customerId ?? null });
  return { db: d, message };
}

export function reminderText(db: ShopDb, c: Customer, payLink: string, bn = false) {
  const shop = bn ? db.settings.nameBn || db.settings.nameEn : db.settings.nameEn;
  return renderTemplate(db.settings.khata.reminderTemplate, {
    customer: bn && c.nameBn ? c.nameBn : c.nameEn, shop, amount: `৳${(c.due / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`, pay_link: payLink,
  });
}

/** Schedule "every N days until paid" (0 stops it). */
export function setReminderTx(db: ShopDb, r: { customerId: string; channel: "sms" | "whatsapp"; everyDays: number }, ctx: Ctx): ShopDb {
  const c = customer(db, r.customerId);
  const existing = db.reminders.find(x => x.customerId === r.customerId);
  if (r.everyDays <= 0) {
    if (!existing) return db;
    const d = { ...db, reminders: db.reminders.map(x => (x.id === existing.id ? { ...x, active: false } : x)) };
    audit(d, ctx, "khata.reminder_stop", c.nameEn, { customerId: c.id });
    return d;
  }
  if (r.everyDays > 60) fail("invalid", "Remind at least every 60 days");
  const next: Reminder = { id: existing?.id ?? uid("rm"), customerId: c.id, channel: r.channel, everyDays: Math.round(r.everyDays), nextAt: iso(nextSendTime(new Date(ctx.now.getTime() + Math.round(r.everyDays) * DAY), db.settings.khata)), active: true, createdAt: existing?.createdAt ?? iso(ctx.now), by: ctx.by };
  const d = { ...db, reminders: existing ? db.reminders.map(x => (x.id === existing.id ? next : x)) : [...db.reminders, next] };
  audit(d, ctx, "khata.reminder_schedule", c.nameEn, { detail: `every ${next.everyDays} days by ${r.channel}`, customerId: c.id });
  return d;
}

/**
 * The `reminders.dispatch` job (every 15 minutes in phase H): release SMS held for the DND window and send
 * scheduled reminders that are due. A customer who has paid up has their reminder switched off.
 */
export function dispatchDueTx(db: ShopDb, ctx: Ctx, opts: { smsLimit: number; payLink: (c: Customer) => string }): { db: ShopDb; released: number; reminded: number } {
  let d: ShopDb = { ...db };
  let released = 0, reminded = 0;
  if (!inDnd(ctx.now, d.settings.khata)) {
    d.messages = d.messages.map(m => {
      if (m.status !== "held_dnd" || new Date(m.sendAt).getTime() > ctx.now.getTime()) return m;
      released++;
      return { ...m, status: "sent", sentAt: iso(ctx.now) };
    });
  }
  for (const r of db.reminders) {
    if (!r.active || new Date(r.nextAt).getTime() > ctx.now.getTime()) continue;
    const c = d.customers.find(x => x.id === r.customerId);
    if (!c || c.due <= 0) { d.reminders = d.reminders.map(x => (x.id === r.id ? { ...x, active: false } : x)); continue; }
    const body = reminderText(d, c, opts.payLink(c));
    if (r.channel === "sms") { d = queueMessageTx(d, { channel: "sms", to: c.phone, customerId: c.id, kind: "reminder", body }, ctx, opts).db; reminded++; }
    d.reminders = d.reminders.map(x => (x.id === r.id ? { ...x, nextAt: iso(nextSendTime(new Date(ctx.now.getTime() + r.everyDays * DAY), d.settings.khata)) } : x));
  }
  return { db: d, released, reminded };
}

// ── share links: /:shop/s/:token ─────────────────────────────────────────────────
const token = () => Array.from({ length: 12 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(Math.random() * 31)]).join("");
export function createShareLinkTx(db: ShopDb, customerId: string, ctx: Ctx, days = db.settings.khata.statementDays): { db: ShopDb; link: ShareLink } {
  const c = customer(db, customerId);
  if (days < 1 || days > 90) fail("invalid", "A link can last 1 to 90 days");
  const link: ShareLink = { token: token(), kind: "statement", customerId: c.id, createdAt: iso(ctx.now), expiresAt: iso(new Date(ctx.now.getTime() + days * DAY)), views: 0, by: ctx.by };
  const d = { ...db, shareLinks: [link, ...db.shareLinks] };
  audit(d, ctx, "khata.share_link", c.nameEn, { detail: `expires in ${days} days`, customerId: c.id });
  return { db: d, link };
}
export function revokeShareLinkTx(db: ShopDb, tok: string, ctx: Ctx): ShopDb {
  const l = db.shareLinks.find(x => x.token === tok) ?? fail("not_found", "Link not found");
  const d = { ...db, shareLinks: db.shareLinks.map(x => (x.token === tok ? { ...x, revokedAt: iso(ctx.now) } : x)) };
  audit(d, ctx, "khata.share_link_revoke", d.customers.find(c => c.id === l.customerId)?.nameEn ?? "", { customerId: l.customerId });
  return d;
}
export type LinkState = { status: "ok"; link: ShareLink; customer: Customer } | { status: "expired" | "revoked" | "not_found"; link?: ShareLink };
export function readShareLink(db: Pick<ShopDb, "shareLinks" | "customers">, tok: string, now: Date): LinkState {
  const link = db.shareLinks.find(x => x.token === tok);
  if (!link) return { status: "not_found" };
  if (link.revokedAt) return { status: "revoked", link };
  if (new Date(link.expiresAt).getTime() <= now.getTime()) return { status: "expired", link };
  const c = db.customers.find(x => x.id === link.customerId);
  return c ? { status: "ok", link, customer: c } : { status: "not_found" };
}
export const countLinkViewTx = (db: ShopDb, tok: string): ShopDb => ({ ...db, shareLinks: db.shareLinks.map(x => (x.token === tok ? { ...x, views: x.views + 1 } : x)) });
/** The statement page's pay button (gateway mocked): a verified payment writes a `got` entry. */
export function payByLinkTx(db: ShopDb, tok: string, p: { amount: number; method: "bkash" | "nagad" | "card"; trxId: string }, ctx: Ctx): { db: ShopDb; entry: KhataEntry } {
  const st = readShareLink(db, tok, ctx.now);
  if (st.status !== "ok") fail("state", st.status === "expired" ? "This link has expired" : "This link is no longer valid");
  const c = (st as { customer: Customer }).customer;
  if (!(p.amount > 0)) fail("invalid", "Enter an amount");
  if (p.amount > c.due) fail("invalid", "That's more than the amount due");
  if (!p.trxId.trim()) fail("trx", "Payment reference missing");
  const d = { ...db };
  const entry = postKhata(d, { customerId: c.id, kind: "got", amount: Math.round(p.amount), refType: "payment_link", refId: tok, method: p.method === "card" ? "card" : p.method, trxId: p.trxId.trim(), note: "Paid from the statement link", at: iso(ctx.now), by: "customer" });
  audit(d, { ...ctx, by: "customer" }, "khata.pay_link", c.nameEn, { detail: `৳${(entry.amount / 100).toFixed(2)} · ${p.method} ${p.trxId}`, customerId: c.id });
  return { db: d, entry };
}

// ── integrity ────────────────────────────────────────────────────────────────────
/** Every cached balance equals the sum of its ledger (the phase-H views make this true by construction). */
export function verifyLedgers(db: ShopDb): { ok: boolean; checked: number; problems: string[] } {
  const problems: string[] = [];
  for (const c of db.customers) {
    const k = sum(db.khata.filter(e => e.customerId === c.id), e => (e.kind === "gave" ? e.amount : -e.amount));
    if (k !== c.due) problems.push(`Khata of ${c.nameEn}: cached ${c.due}, ledger ${k}`);
    const pts = sum(db.loyaltyTxns.filter(t => t.customerId === c.id), t => t.points);
    if (pts !== c.loyaltyPoints) problems.push(`Points of ${c.nameEn}: cached ${c.loyaltyPoints}, ledger ${pts}`);
  }
  for (const s of db.suppliers) {
    const v = sum(db.supplierEntries.filter(e => e.supplierId === s.id), e => (e.kind === "bill" || e.kind === "opening" ? e.amount : -e.amount));
    if (v !== s.payable) problems.push(`Supplier ${s.name}: cached ${s.payable}, ledger ${v}`);
  }
  for (const g of db.giftCards) {
    const v = sum(db.giftCardTxns.filter(t => t.cardId === g.id), t => t.amount);
    if (v !== g.balance) problems.push(`Gift card ${g.code}: cached ${g.balance}, ledger ${v}`);
    if (g.balance < 0) problems.push(`Gift card ${g.code} is below zero`);
  }
  return { ok: problems.length === 0, checked: db.customers.length + db.suppliers.length + db.giftCards.length, problems };
}
