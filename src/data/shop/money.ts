// Phase D money (docs/phase-D §5.3–5.4): gift cards and store credit, loyalty points, register sessions
// (cash drawer) and expenses. Pure transactions over the shop db, like core.ts and ledger.ts.
import { audit, fail, nextNo, sum, uid, type Ctx } from "./base";
import type {
  CashMoveReason, CashMovement, Denoms, Expense, ExpenseCategory, GiftCard, GiftCardTxn, LoyaltyTxn, PayMethod, RegisterSession, Sale, ShopDb,
} from "./types";

const iso = (d: Date) => d.toISOString();
const DAY = 86400000;

// ── gift cards and store credit ──────────────────────────────────────────────────
/** Append a card transaction and keep the cached balance in step. */
export function postCard(d: ShopDb, t: Omit<GiftCardTxn, "id">): GiftCardTxn {
  const txn: GiftCardTxn = { ...t, id: uid("gt") };
  d.giftCardTxns = [...d.giftCardTxns, txn];
  d.giftCards = d.giftCards.map(g => (g.id === t.cardId ? { ...g, balance: g.balance + t.amount } : g));
  return txn;
}
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCardCode(prefix: "GC" | "SC", taken: Set<string>): string {
  for (;;) {
    const part = () => Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
    const code = `${prefix}-${part()}-${part()}`;
    if (!taken.has(code)) return code;
  }
}
export const findCard = (db: Pick<ShopDb, "giftCards">, code: string) => {
  const c = code.trim().toUpperCase().replace(/\s+/g, "");
  return db.giftCards.find(g => g.code.replace(/-/g, "") === c.replace(/-/g, ""));
};
/** Why a card can't pay right now (null = it can). */
export function cardProblem(g: GiftCard | undefined, now: Date): string | null {
  if (!g) return "No card with this code";
  if (g.status === "void") return "This card was cancelled";
  if (g.expiresAt && new Date(g.expiresAt).getTime() <= now.getTime()) return "This card has expired";
  if (g.balance <= 0) return "Nothing left on this card";
  return null;
}

export type IssueCardInput = { amount: number; customerId?: string | null; expiresAt?: string | null; method: PayMethod; trxId?: string; branchId: string; sessionId?: string | null; note?: string };
/** Selling a gift card is not revenue: the money is a liability until the card is spent. */
export function issueGiftCardTx(db: ShopDb, input: IssueCardInput, ctx: Ctx): { db: ShopDb; card: GiftCard } {
  if (!(input.amount >= 10000)) fail("invalid", "A gift card is at least ৳100");
  if (input.amount > 10000000) fail("invalid", "A gift card can't be more than ৳1,00,000");
  if (input.customerId && !db.customers.some(c => c.id === input.customerId)) fail("not_found", "Customer not found");
  if (input.expiresAt && new Date(input.expiresAt).getTime() <= ctx.now.getTime()) fail("invalid", "The expiry date is in the past");
  if (input.method !== "cash" && !input.trxId?.trim()) fail("trx", "Enter the payment reference");
  if (input.sessionId && input.method !== "cash") fail("invalid", "Only cash goes into the drawer");
  const d = { ...db };
  const card: GiftCard = { id: uid("gc"), code: newCardCode("GC", new Set(db.giftCards.map(g => g.code))), kind: "gift", initial: Math.round(input.amount), balance: 0, customerId: input.customerId ?? null, expiresAt: input.expiresAt ?? null, status: "active", createdAt: iso(ctx.now), by: ctx.by };
  d.giftCards = [card, ...d.giftCards];
  postCard(d, { cardId: card.id, kind: "issue", amount: card.initial, method: input.method, trxId: input.trxId?.trim() || undefined, branchId: input.branchId, sessionId: input.sessionId ?? null, at: iso(ctx.now), by: ctx.by, note: input.note });
  audit(d, ctx, "giftcard.issue", card.code, { detail: `৳${(card.initial / 100).toFixed(2)} · ${input.method}`, customerId: card.customerId ?? null });
  return { db: d, card: d.giftCards.find(g => g.id === card.id)! };
}
/** Store credit lives on one card per customer (created on first use, topped up afterwards). */
export function addStoreCredit(d: ShopDb, customerId: string, amount: number, ref: { saleId?: string; returnId?: string; branchId?: string }, ctx: Ctx): GiftCard {
  let card = d.giftCards.find(g => g.kind === "store_credit" && g.customerId === customerId && g.status === "active");
  if (!card) {
    card = { id: uid("gc"), code: newCardCode("SC", new Set(d.giftCards.map(g => g.code))), kind: "store_credit", initial: 0, balance: 0, customerId, expiresAt: null, status: "active", createdAt: iso(ctx.now), by: ctx.by };
    d.giftCards = [card, ...d.giftCards];
  }
  postCard(d, { cardId: card.id, kind: "refund", amount: Math.round(amount), saleId: ref.saleId ?? null, returnId: ref.returnId ?? null, branchId: ref.branchId ?? null, at: iso(ctx.now), by: ctx.by });
  return d.giftCards.find(g => g.id === card!.id)!;
}
export function voidGiftCardTx(db: ShopDb, id: string, reason: string, ctx: Ctx): ShopDb {
  const g = db.giftCards.find(x => x.id === id) ?? fail("not_found", "Card not found");
  if (g.status === "void") fail("state", "Already cancelled");
  if (reason.trim().length < 3) fail("invalid", "Give a reason");
  const d = { ...db };
  if (g.balance > 0) postCard(d, { cardId: g.id, kind: "void", amount: -g.balance, at: iso(ctx.now), by: ctx.by, note: reason.trim() });
  d.giftCards = d.giftCards.map(x => (x.id === id ? { ...x, status: "void" } : x));
  audit(d, ctx, "giftcard.void", g.code, { detail: reason.trim(), customerId: g.customerId ?? null });
  return d;
}
/** Outstanding balance on active, unexpired cards: money the shop owes in goods. */
export const giftCardLiability = (db: Pick<ShopDb, "giftCards">, now: Date) =>
  sum(db.giftCards.filter(g => g.status === "active" && (!g.expiresAt || new Date(g.expiresAt).getTime() > now.getTime())), g => g.balance);

// ── loyalty ──────────────────────────────────────────────────────────────────────
export function postPoints(d: ShopDb, t: Omit<LoyaltyTxn, "id">): LoyaltyTxn {
  const txn: LoyaltyTxn = { ...t, id: uid("lt") };
  d.loyaltyTxns = [...d.loyaltyTxns, txn];
  d.customers = d.customers.map(c => (c.id === t.customerId ? { ...c, loyaltyPoints: c.loyaltyPoints + t.points } : c));
  return txn;
}
/** floor(net / ৳100) × earnPer100. Net is after loyalty redemptions; promo items are left out if the programme says so. */
export function pointsToEarn(db: Pick<ShopDb, "settings">, sale: Pick<Sale, "total" | "lines" | "payments">): number {
  const cfg = db.settings.loyalty;
  if (!cfg.enabled || cfg.earnPer100 <= 0) return 0;
  const redeemed = sum(sale.payments.filter(p => p.method === "loyalty"), p => p.amount);
  const promoItems = cfg.excludePromoItems ? sum(sale.lines.filter(l => (l.promoDiscount ?? 0) > 0), l => l.total) : 0;
  const net = Math.max(0, sale.total - redeemed - promoItems);
  return Math.floor(net / 10000) * cfg.earnPer100;
}
/** Points needed to pay `amount` (rounded up), and the most a balance can pay. */
export const pointsFor = (amount: number, valuePerPoint: number) => (valuePerPoint > 0 ? Math.ceil(amount / valuePerPoint) : Infinity);
export const pointsValue = (points: number, valuePerPoint: number) => Math.max(0, points) * valuePerPoint;

export function adjustPointsTx(db: ShopDb, customerId: string, points: number, note: string, ctx: Ctx): ShopDb {
  const c = db.customers.find(x => x.id === customerId) ?? fail("not_found", "Customer not found");
  if (!Number.isInteger(points) || points === 0) fail("invalid", "Enter whole points");
  if (c.loyaltyPoints + points < 0) fail("invalid", `${c.nameEn} has only ${c.loyaltyPoints} points`);
  if (note.trim().length < 3) fail("invalid", "Give a reason");
  const d = { ...db };
  postPoints(d, { customerId, kind: "adjust", points, note: note.trim(), at: iso(ctx.now), by: ctx.by });
  audit(d, ctx, "loyalty.adjust", c.nameEn, { detail: `${points > 0 ? "+" : ""}${points} · ${note.trim()}`, customerId });
  return d;
}
/**
 * The nightly `loyalty.expire` job. Points are used oldest first, so whatever was earned before the cutoff and
 * hasn't been used or expired yet is what expires now.
 */
export function expirePointsTx(db: ShopDb, ctx: Ctx): { db: ShopDb; expired: number; customers: number } {
  const months = db.settings.loyalty.expiryMonths;
  if (!months) return { db, expired: 0, customers: 0 };
  const cutoff = new Date(ctx.now);
  cutoff.setMonth(cutoff.getMonth() - months);
  const d = { ...db };
  let expired = 0, n = 0;
  for (const c of db.customers) {
    const mine = db.loyaltyTxns.filter(t => t.customerId === c.id);
    const earnedOld = sum(mine.filter(t => t.points > 0 && new Date(t.at) < cutoff), t => t.points);
    const used = -sum(mine.filter(t => t.points < 0), t => t.points);
    const toExpire = Math.min(c.loyaltyPoints, earnedOld - used);
    if (toExpire > 0) {
      postPoints(d, { customerId: c.id, kind: "expire", points: -toExpire, note: `Earned before ${cutoff.toISOString().slice(0, 10)}`, at: iso(ctx.now), by: "system" });
      expired += toExpire;
      n++;
    }
  }
  if (n) audit(d, ctx, "loyalty.expire", `${n} customers`, { detail: `${expired} points` });
  return { db: d, expired, customers: n };
}
/** Value of every unexpired point: what the shop owes in rewards. */
export const loyaltyLiability = (db: Pick<ShopDb, "customers" | "settings">) => sum(db.customers, c => pointsValue(c.loyaltyPoints, db.settings.loyalty.redeemValuePerPoint));

// ── register sessions ────────────────────────────────────────────────────────────
export const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
export const denomTotal = (d: Denoms | undefined) => sum(Object.entries(d ?? {}), ([v, n]) => Number(v) * 100 * (n || 0));
export const currentSession = (db: Pick<ShopDb, "sessions">, registerId: string) => db.sessions.find(s => s.registerId === registerId && s.status === "open");
/** Where cash taken at a branch goes: the given register's open session, or any open session at the branch. */
export function drawerSession(db: Pick<ShopDb, "sessions">, branchId: string, registerId?: string | null) {
  return (registerId ? currentSession(db, registerId) : undefined) ?? db.sessions.find(s => s.branchId === branchId && s.status === "open");
}

export function openSessionTx(db: ShopDb, s: { registerId: string; branchId: string; denoms?: Denoms; float?: number }, ctx: Ctx): { db: ShopDb; session: RegisterSession } {
  if (!s.registerId) fail("invalid", "Pick a register");
  if (currentSession(db, s.registerId)) fail("state", "This register is already open");
  const float = s.denoms ? denomTotal(s.denoms) : Math.round(s.float ?? 0);
  if (float < 0) fail("invalid", "The float can't be negative");
  const d = { ...db, seq: { ...db.seq } };
  const session: RegisterSession = { id: uid("ses"), number: nextNo(d, s.branchId, "session", ctx.now, "Z", 5), registerId: s.registerId, branchId: s.branchId, status: "open", openedBy: ctx.by, openedAt: iso(ctx.now), float, floatDenoms: s.denoms };
  d.sessions = [session, ...d.sessions];
  audit(d, ctx, "cash.open", session.number, { detail: `float ৳${(float / 100).toFixed(2)}` });
  return { db: d, session };
}

export const CASH_REASONS: CashMoveReason[] = ["bank_deposit", "petty_expense", "owner_withdrawal", "change_float", "other"];
export function cashMoveTx(db: ShopDb, m: { sessionId: string; kind: "cash_in" | "cash_out"; reason: CashMoveReason; amount: number; note?: string }, ctx: Ctx): { db: ShopDb; move: CashMovement } {
  const s = db.sessions.find(x => x.id === m.sessionId) ?? fail("not_found", "Session not found");
  if (s.status !== "open") fail("state", "This session is closed");
  if (!(m.amount > 0)) fail("invalid", "Enter an amount");
  if ((m.reason === "other" || m.reason === "petty_expense") && !(m.note ?? "").trim()) fail("invalid", "Say what it was for");
  if (m.kind === "cash_out") {
    const exp = sessionSummary(db, s).expected;
    if (m.amount > exp) fail("invalid", `Only ৳${(exp / 100).toLocaleString("en-IN")} should be in the drawer`);
  }
  const d = { ...db };
  const move: CashMovement = { id: uid("cm"), sessionId: s.id, kind: m.kind, reason: m.reason, amount: Math.round(m.amount), note: m.note?.trim() || undefined, at: iso(ctx.now), by: ctx.by };
  d.cashMovements = [...d.cashMovements, move];
  audit(d, ctx, `cash.${m.kind}`, s.number, { detail: `৳${(move.amount / 100).toFixed(2)} · ${m.reason.replace(/_/g, " ")}${move.note ? ` · ${move.note}` : ""}` });
  return { db: d, move };
}

export type SessionSummary = {
  float: number; cashSales: number; cashRefunds: number; voidRefunds: number; collections: number; giftCardCash: number;
  cashIn: number; cashOut: number; expenses: number; supplierPayments: number; expected: number;
  salesCount: number; salesTotal: number; byTender: Record<string, number>; returnsCount: number; returnsTotal: number;
  discounts: number; vat: number; sd: number; voids: number; voidsCount: number;
};
/**
 * Expected cash = float + Σ cash sales − Σ cash refunds + khata cash collected + gift cards sold for cash
 *                 + Σ cash in − Σ cash out − Σ expenses paid from the drawer − Σ suppliers paid from the drawer.
 * Each figure comes from its source document (sale, return, entry), so nothing is counted twice.
 */
export function sessionSummary(db: Pick<ShopDb, "sales" | "returns" | "khata" | "giftCardTxns" | "cashMovements" | "expenses" | "supplierEntries">, s: RegisterSession): SessionSummary {
  const sales = db.sales.filter(x => x.sessionId === s.id);
  const cash = (x: Sale) => sum(x.payments.filter(p => p.method === "cash"), p => p.amount);
  const byTender: Record<string, number> = {};
  sales.forEach(x => x.payments.forEach(p => { byTender[p.method] = (byTender[p.method] ?? 0) + p.amount; }));
  const voided = db.sales.filter(x => x.voidSessionId === s.id && x.status === "void");
  const rets = db.returns.filter(r => r.sessionId === s.id);
  const cashRefunds = sum(rets, r => sum(r.refunds.filter(x => x.method === "cash"), x => x.amount));
  const voidRefunds = sum(voided, cash);
  const collections = sum(db.khata.filter(e => e.sessionId === s.id), e => (e.kind === "got" ? e.amount : -e.amount));
  const giftCardCash = sum(db.giftCardTxns.filter(t => t.sessionId === s.id && t.kind === "issue"), t => t.amount);
  const moves = db.cashMovements.filter(m => m.sessionId === s.id);
  const cashIn = sum(moves.filter(m => m.kind === "cash_in"), m => m.amount);
  const cashOut = sum(moves.filter(m => m.kind === "cash_out"), m => m.amount);
  const expenses = sum(db.expenses.filter(e => e.sessionId === s.id && !e.voidedAt), e => e.amount);
  const supplierPayments = sum(db.supplierEntries.filter(e => e.sessionId === s.id), e => (e.kind === "payment" ? e.amount : -e.amount));
  const cashSales = sum(sales, cash);
  const expected = s.float + cashSales - cashRefunds - voidRefunds + collections + giftCardCash + cashIn - cashOut - expenses - supplierPayments;
  const live = sales.filter(x => x.status !== "void");
  return {
    float: s.float, cashSales, cashRefunds, voidRefunds, collections, giftCardCash, cashIn, cashOut, expenses, supplierPayments, expected,
    salesCount: live.length, salesTotal: sum(live, x => x.total), byTender, returnsCount: rets.length, returnsTotal: sum(rets, r => r.total),
    discounts: sum(live, x => x.discountTotal), vat: sum(live, x => x.vatTotal), sd: sum(live, x => x.sdTotal),
    voids: sum(voided, x => x.total), voidsCount: voided.length,
  };
}

export type CloseInput = { sessionId: string; denoms?: Denoms; counted?: number; note?: string; discardHeld?: boolean };
/** Close: count the drawer, compare with expected. A variance over the setting needs a reason; held sales must be dealt with first. */
export function closeSessionTx(db: ShopDb, c: CloseInput, ctx: Ctx): { db: ShopDb; session: RegisterSession } {
  const s = db.sessions.find(x => x.id === c.sessionId) ?? fail("not_found", "Session not found");
  if (s.status !== "open") fail("state", "Already closed");
  const held = db.held.filter(h => h.registerId === s.registerId);
  if (held.length && !c.discardHeld) fail("state", `${held.length} held sale(s) on this register: resume or discard them first`);
  const counted = c.denoms ? denomTotal(c.denoms) : Math.round(c.counted ?? NaN);
  if (!Number.isFinite(counted) || counted < 0) fail("invalid", "Count the cash in the drawer");
  const { expected } = sessionSummary(db, s);
  const variance = counted - expected;
  if (Math.abs(variance) > db.settings.cash.varianceReasonOver && (c.note ?? "").trim().length < 5) fail("approval", `The drawer is ${variance > 0 ? "over" : "short"} by ৳${(Math.abs(variance) / 100).toLocaleString("en-IN")}: give a reason`);
  const d = { ...db };
  if (held.length) d.held = d.held.filter(h => h.registerId !== s.registerId);
  const session: RegisterSession = { ...s, status: "closed", closedBy: ctx.by, closedAt: iso(ctx.now), counted, countedDenoms: c.denoms, expected, variance, note: c.note?.trim() || undefined, heldDiscarded: held.length || undefined };
  d.sessions = d.sessions.map(x => (x.id === s.id ? session : x));
  audit(d, ctx, "cash.close", s.number, { detail: `expected ৳${(expected / 100).toFixed(2)}, counted ৳${(counted / 100).toFixed(2)}, variance ৳${(variance / 100).toFixed(2)}${session.note ? ` · ${session.note}` : ""}` });
  return { db: d, session };
}

// ── expenses ─────────────────────────────────────────────────────────────────────
export const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { id: "ec_rent", nameEn: "Rent", nameBn: "ভাড়া", icon: "store" },
  { id: "ec_salary", nameEn: "Salaries", nameBn: "বেতন", icon: "employees" },
  { id: "ec_power", nameEn: "Electricity", nameBn: "বিদ্যুৎ", icon: "zap" },
  { id: "ec_net", nameEn: "Internet & phone", nameBn: "ইন্টারনেট ও ফোন", icon: "globe" },
  { id: "ec_transport", nameEn: "Transport & delivery", nameBn: "পরিবহন", icon: "truck" },
  { id: "ec_supplies", nameEn: "Shop supplies", nameBn: "দোকানের সরঞ্জাম", icon: "package" },
  { id: "ec_tea", nameEn: "Tea & snacks", nameBn: "চা-নাস্তা", icon: "star" },
  { id: "ec_repair", nameEn: "Repairs", nameBn: "মেরামত", icon: "settings" },
  { id: "ec_marketing", nameEn: "Marketing", nameBn: "মার্কেটিং", icon: "sparkle" },
  { id: "ec_other", nameEn: "Other", nameBn: "অন্যান্য", icon: "tag" },
];

export type ExpenseInput = { branchId: string; categoryId: string; amount: number; method: PayMethod; fromDrawer?: boolean; sessionId?: string | null; vendor?: string; note?: string; receipt?: string; date?: string };
export function addExpenseTx(db: ShopDb, e: ExpenseInput, ctx: Ctx): { db: ShopDb; expense: Expense } {
  const cat = db.expenseCategories.find(c => c.id === e.categoryId && !c.archivedAt) ?? fail("invalid", "Pick a category");
  if (!(e.amount > 0)) fail("invalid", "Enter an amount");
  if (e.fromDrawer && (e.method !== "cash" || !e.sessionId)) fail("state", "Open the register to pay from the drawer");
  if (e.fromDrawer) {
    const s = db.sessions.find(x => x.id === e.sessionId && x.status === "open") ?? fail("state", "That register session is closed");
    const left = sessionSummary(db, s).expected;
    if (e.amount > left) fail("invalid", `Only ৳${(left / 100).toLocaleString("en-IN")} should be in the drawer`);
  }
  let at = ctx.now;
  if (e.date) {
    const day = new Date(`${e.date}T12:00:00+06:00`);
    if (Number.isNaN(day.getTime()) || day.getTime() > ctx.now.getTime() + DAY / 2) fail("invalid", "The date can't be in the future");
    if (e.date !== new Date(ctx.now.getTime() + 6 * 3600000).toISOString().slice(0, 10)) at = day;
  }
  if (e.receipt && e.receipt.length > 400000) fail("invalid", "The receipt photo is too large");
  const d = { ...db, seq: { ...db.seq } };
  const expense: Expense = {
    id: uid("exp"), number: nextNo(d, e.branchId, "exp", ctx.now, "EXP", 4), branchId: e.branchId, categoryId: cat.id, amount: Math.round(e.amount), method: e.method,
    fromDrawer: !!e.fromDrawer, sessionId: e.fromDrawer ? e.sessionId ?? null : null, vendor: e.vendor?.trim() || undefined, note: e.note?.trim() || undefined, receipt: e.receipt, at: iso(at), by: ctx.by,
  };
  d.expenses = [expense, ...d.expenses];
  audit(d, ctx, "expense.add", expense.number, { detail: `${cat.nameEn} · ৳${(expense.amount / 100).toFixed(2)}${expense.fromDrawer ? " · from drawer" : ""}` });
  return { db: d, expense };
}
export function voidExpenseTx(db: ShopDb, id: string, reason: string, ctx: Ctx): ShopDb {
  const e = db.expenses.find(x => x.id === id) ?? fail("not_found", "Expense not found");
  if (e.voidedAt) fail("state", "Already cancelled");
  if (reason.trim().length < 3) fail("invalid", "Give a reason");
  if (e.sessionId && db.sessions.find(s => s.id === e.sessionId)?.status === "closed") fail("state", "Its register session is closed: record a cash-in instead");
  const d = { ...db, expenses: db.expenses.map(x => (x.id === id ? { ...x, voidedAt: iso(ctx.now), voidReason: reason.trim() } : x)) };
  audit(d, ctx, "expense.void", e.number, { detail: reason.trim() });
  return d;
}
export function saveExpenseCategoryTx(db: ShopDb, c: { id?: string; nameEn: string; nameBn?: string; icon?: string; archived?: boolean }, ctx: Ctx): ShopDb {
  if (!c.nameEn.trim()) fail("invalid", "Name is required");
  if (db.expenseCategories.some(x => x.id !== c.id && !x.archivedAt && x.nameEn.toLowerCase() === c.nameEn.trim().toLowerCase())) fail("duplicate", "That category exists");
  const existing = c.id ? db.expenseCategories.find(x => x.id === c.id) : undefined;
  const row: ExpenseCategory = { id: existing?.id ?? uid("ec"), nameEn: c.nameEn.trim(), nameBn: c.nameBn?.trim() || c.nameEn.trim(), icon: c.icon ?? existing?.icon ?? "tag", archivedAt: c.archived ? iso(ctx.now) : null };
  return { ...db, expenseCategories: existing ? db.expenseCategories.map(x => (x.id === row.id ? row : x)) : [...db.expenseCategories, row] };
}
