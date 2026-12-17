// What the API sends → the shapes the screens already use (./types.ts). Pure: no requests, no state.
// Stock comes out with this device's waiting sales already taken off (see ./localDb.ts).
import type { SessionView } from "@devengine/contracts/cash";
import type { ProductView } from "@devengine/contracts/catalogue";
import { takaText } from "@devengine/core/khata";
import type { CourierView } from "@devengine/contracts/delivery";
import type { OrderView } from "@devengine/contracts/orders";
import type { CustomerDetail, CustomerView } from "@devengine/contracts/customers";
import type { HrView } from "@devengine/contracts/hr";
import type { KhataEntryView } from "@devengine/contracts/khata";
import type { NoticePage } from "@devengine/contracts/notices";
import type { PurchasesView } from "@devengine/contracts/purchases";
import type { ReturnView, SaleView } from "@devengine/contracts/sales";
import { roundingStep, type ShopSettingsView } from "@devengine/contracts/shop-settings";
import type { MemberView } from "@devengine/contracts/staff";
import type { BatchView, LevelView, StockView } from "@devengine/contracts/stock";
import { dayKey } from "@devengine/core/hr";
import { lessWaiting } from "./localDb";
import { levelKey } from "./stock";
import type { Batch, CashMovement, CourierAccount, Customer, KhataEntry, Member, Notice, Order, Product, RegisterSession, Sale, SalePayment, SaleReturn, Serial, ShopAudit, ShopDb, ShopPromotion, ShopSettings, Supplier } from "./types";

/** `fresh` over `list`: known rows are replaced where they are, new ones go in front. */
export function mergeById<T extends { id: string }>(list: T[], fresh: T[]): T[] {
  if (!fresh.length) return list;
  const by = new Map(fresh.map(x => [x.id, x]));
  const known = new Set(list.map(x => x.id));
  return [...fresh.filter(x => !known.has(x.id)), ...list.map(x => by.get(x.id) ?? x)];
}

export const toProduct = (v: ProductView): Product => {
  const { cost, image, ...rest } = v;
  return { ...rest, cost: cost ?? 0, img: image?.md };
};
export const toSuppliers = (v: PurchasesView["suppliers"]): Supplier[] => v;
/** Credit given in sales that still wait on this device is counted in, like the stock they took. Addresses come with the customer's own page. */
export const toCustomer = (tenantId: string, { archivedAt: _, updatedAt: _u, points, ...c }: CustomerView): Customer => ({ ...c, due: lessWaiting.due(tenantId, c.id, c.due), loyaltyPoints: points });
/** What a till knows goes over the full list: its answer has who used what, but only the offers that can run. */
export function withTill(all: ShopPromotion[], till: ShopPromotion[]): ShopPromotion[] {
  const by = new Map(till.map(p => [p.id, p]));
  const known = new Set(all.map(p => p.id));
  return [...till.filter(p => !known.has(p.id)), ...all.map(p => ({ ...p, ...by.get(p.id) }))];
}

// ── stock ────────────────────────────────────────────────────────────────────────
export const toLevels = (tenantId: string, rows: LevelView[]): ShopDb["levels"] => Object.fromEntries(rows.map(l => {
  const key = levelKey(l.productId, l.branchId);
  return [key, { onHand: lessWaiting.level(tenantId, key, l.onHand), avgCost: l.avgCost ?? 0, reserved: l.reserved }];
}));
/** Usable until the end of the expiry day in Dhaka, as the server counts it. */
export const toBatch = (tenantId: string, b: BatchView): Batch => ({ ...b, qty: lessWaiting.batch(tenantId, b.id, b.qty), expiryDate: `${b.expiryDate.slice(0, 10)}T23:59:59.999+06:00` });
export const toSerials = (tenantId: string, rows: StockView["serials"]): Serial[] =>
  rows.filter(s => (s.status === "in_stock" || s.status === "in_transfer") && !lessWaiting.serialSold(tenantId, s.id)) as Serial[];

// ── settings ─────────────────────────────────────────────────────────────────────
const NO_GATEWAY: ShopSettings["pay"]["gateway"] = { storeId: "", mode: "sandbox", secretSet: false, secretLast4: "", updatedAt: null };
/** The sections of Settings that are on the server. What is about this device only isn't in here. */
export function toSettings(v: ShopSettingsView): Partial<ShopSettings> {
  const step = roundingStep(v.language.value);
  const { receipt, receiptX, receiptVersions } = v.receipts.value;
  return {
    ...v.business.value, ...v.tax.value, ...v.payments.value, receipt, receiptX, receiptVersions, ...v.language.value, ...v.selling.value, ...v.khata.value, ...v.kisti.value, ...v.loyalty.value,
    orders: { ...v.orders.value.orders, defaultCourier: null },
    logo: v.business.value.logo, favicon: v.business.value.favicon, pay: { ...v.payments.value.pay, gateway: NO_GATEWAY }, rounding: step > 0, roundingStep: step === 5 ? 5 : 1,
    notify: v.notifications.value.notify, sms: { sender: "shared", maskingId: "", maskingStatus: "none", templates: v.sms.value.sms.templates }, // the sender name comes from GET /billing (SenderName.tsx)
    menu: v.menu?.value.menu, // a copy kept on this device before there was a menu has none
    ...v.printers.value, ...v.labels.value, ...v.barcode.value,
    versions: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.version])),
  };
}

// ── khata ────────────────────────────────────────────────────────────────────────
export const toKhata = ({ balance: _, ...e }: KhataEntryView): KhataEntry => e;
/** What an audit line says about itself, for people to read. */
export function auditDetail(d: Record<string, unknown>): string {
  const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
  return [text(d.name), text(d.month), text(d.number), typeof d.amount === "number" ? takaText(d.amount) : "", typeof d.points === "number" ? `${d.points} points` : "", text(d.kind), text(d.method), text(d.channel), text(d.status).replace(/_/g, " ")].filter(Boolean).join(" · ");
}
/** A line of the audit log on a customer's page. */
export function toActivity(a: CustomerDetail["activity"][number], customerId: string): ShopAudit {
  return { id: a.id, at: a.at, by: a.by, action: a.action, target: "", detail: auditDetail(a.details) || undefined, customerId };
}

// ── online orders ────────────────────────────────────────────────────────────────
export const toOrder = (v: OrderView): Order => ({ ...v, idempotencyKey: v.id });
/** The accounts as the demo's screens know them; the forms work with CourierView itself. */
export const toAccounts = (list: CourierView[]): CourierAccount[] => list.flatMap(c => (c.account
  ? [{ id: c.key, courier: c.key, pickupStore: c.account.storeName ?? "", isDefault: c.account.isDefault, status: c.account.status, maskedKey: "", connectedAt: c.account.connectedAt }] : []));

// ── sales and cash ───────────────────────────────────────────────────────────────
export const toSale = (v: SaleView & { customerName?: string | null }): Sale => ({
  ...v, idempotencyKey: v.id, payments: v.payments as SalePayment[], lines: v.lines.map(l => ({ ...l, costSnapshot: l.costSnapshot ?? 0 })),
});
export const toReturn = (v: ReturnView): SaleReturn => ({ ...v, refunds: v.refunds as SaleReturn["refunds"] });

export const toSession = ({ moves: _, summary, ...s }: SessionView): RegisterSession => ({ ...s, summary: summary ?? undefined });
/** `before`: figures of an open session that were read for its page stay until it is read again. */
export function toSessions(rows: SessionView[], before: RegisterSession[]): { sessions: RegisterSession[]; cashMovements: CashMovement[] } {
  const old = new Map(before.map(s => [s.id, s]));
  return {
    sessions: rows.map(v => ({ ...toSession(v), summary: v.summary ?? (v.status === "open" ? old.get(v.id)?.summary : undefined) })).sort((a, b) => b.openedAt.localeCompare(a.openedAt)),
    cashMovements: rows.flatMap(v => v.moves),
  };
}

// ── staff, HR, notifications ─────────────────────────────────────────────────────
export const toMember = (m: MemberView): Member => ({
  id: m.id, userId: m.userId ?? undefined, name: m.name, avatar: m.avatar, phone: m.phone, email: m.email ?? undefined, roleId: m.roleId, branchIds: m.branchIds, status: m.status, pin: "", hasPin: m.hasPin,
  owner: m.owner, lastActiveAt: m.lastActiveAt, createdAt: m.createdAt, invitedBy: m.invitedBy ?? undefined, expiresAt: m.expiresAt,
});

/** One month of HR over what is already here: its days (and today's) are replaced, other opened months stay. */
export function toHr(db: Pick<ShopDb, "hr" | "hrServer">, v: HrView, now = new Date()): Pick<ShopDb, "hr" | "hrServer"> {
  const today = dayKey(now);
  const before = db.hrServer ?? { people: [], months: {} };
  return {
    hr: {
      settings: v.settings, since: v.since ?? undefined, joined: { ...db.hr.joined, ...v.joined },
      attendance: [...v.attendance, ...db.hr.attendance.filter(a => !a.date.startsWith(v.month) && a.date !== today)],
      leaves: mergeById(db.hr.leaves, v.leaves), profiles: v.profiles, advances: v.advances, payroll: v.payroll,
    },
    hrServer: { people: mergeById(before.people, v.people), months: { ...before.months, [v.month]: { ids: v.people.map(p => p.id), locked: v.locked } } },
  };
}

/** The newest notices over the ones on screen, or (`older`) the next page under them. */
export function toNotices(db: Pick<ShopDb, "notices" | "noticePage">, v: NoticePage, older = false): Pick<ShopDb, "notices" | "noticePage"> {
  const known = new Set(db.notices.map(n => n.id));
  // nothing in common: more arrived than one page holds, so the list starts again
  const joins = older || v.items.some(n => known.has(n.id));
  const notices = joins ? mergeById(db.notices, v.items as Notice[]).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)) : (v.items as Notice[]);
  return { notices, noticePage: { next: older || !joins || !db.noticePage ? v.nextCursor : db.noticePage.next, unread: v.unread } };
}
