// Every write of the till, sales, cash and customers screens, in one place (like ./shopActions.ts for products and
// stock): the prototype's transactions in this browser, or the API. Without a connection only a sale goes on: it
// waits in the outbox (./outbox.ts). Everything else says that it needs the server.
import { useMemo } from "react";
import type { CashMoveInput, RegisterView, SessionCloseInput, SessionView } from "@devengine/contracts/cash";
import type { CustomerInput, CustomerView } from "@devengine/contracts/customers";
import type { ApprovalView, ExchangeDone, ReturnDone, SaleDone, SaleView, StockChange } from "@devengine/contracts/sales";
import type { GiftCardView } from "@devengine/contracts/rewards";
import type { SettingsSection, ShopSettingsView } from "@devengine/contracts/shop-settings";
import { isUnreachable } from "../../api/client";
import { isOnline } from "../../api/online";
import type { Tenant } from "../types";
import { actorName, runShop } from "./actions";
import { applyCustomer, applyStock, countUses, patchShop, refreshAfter, reloadContext, shopApi, shopConnected, showSettings } from "./connected";
import { completeSaleTx, exchangeTx, fail, returnSaleTx, saveCustomerTx, voidSaleTx, type Ctx } from "./core";
import { outboxOf } from "./localDb";
import { cashMoveTx, closeSessionTx, denomTotal, openSessionTx } from "./money";
import { lineBody, paymentBody, queueSale, saleBody, type Approved, type NewSale } from "./outbox";
import { postOnce } from "./once";
import { mergeById, toCustomer, toReturn, toSale, toSessions } from "./serverViews";
import { shopStore, useShopTenant } from "./store";
import type { CartLine, CashMoveReason, Customer, Denoms, Permission, RefundMethod, RegisterSession, Sale, SalePayment, SaleReturn, ShopDb } from "./types";

export type ReturnIn = {
  saleId: string; lines: { index: number; qty: number; restock: boolean; serialIds?: string[] }[]; reason: string; sessionId: string | null; approvals: Approved[]; approvedBy: string | null;
};
export type ExchangeIn = ReturnIn & {
  /** made once per exchange: pressing the button again is the same one */ id: string; registerId: string; newLines: CartLine[]; newTotal: number; payments: SalePayment[]; refundMethod: RefundMethod; refundTrxId?: string;
};
export type CustomerIn = Partial<Omit<Customer, "due" | "loyaltyPoints">> & { nameEn: string; phone: string };

export interface TillActions {
  completeSale(s: NewSale): Promise<Sale>;
  giveBack(r: ReturnIn & { refunds: { method: RefundMethod; amount: number; trxId?: string }[] }): Promise<{ ret: SaleReturn }>;
  exchange(x: ExchangeIn): Promise<{ ret: SaleReturn; sale: Sale }>;
  voidSale(v: { saleId: string; reason: string; sessionId: string | null; approvals: Approved[]; approvedBy: string }): Promise<void>;
  /** An offline sale with flags was looked at. */
  review(saleId: string): Promise<void>;
  /** A PIN of somebody with the permission, good for one action. */
  approve(permission: Permission, pin: string, reason: string): Promise<Approved>;

  openSession(s: { registerId: string; branchId: string; denoms?: Denoms; float?: number }): Promise<RegisterSession>;
  moveCash(m: { sessionId: string; kind: "cash_in" | "cash_out"; reason: CashMoveReason; amount: number; note?: string }): Promise<void>;
  closeSession(c: { sessionId: string; denoms?: Denoms; counted?: number; note?: string; discardHeld?: boolean }): Promise<RegisterSession>;

  saveCustomer(c: CustomerIn, openingDue?: number): Promise<Customer>;
  /** `archived: false` brings a removed customer back (connected mode only). */
  archiveCustomer(id: string, archived?: boolean): Promise<void>;
}

// ── in this browser (the prototype) ──────────────────────────────────────────────
function localActions(t: Tenant): TillActions {
  const run = <T extends ShopDb | { db: ShopDb }>(fn: (d: ShopDb, ctx: Ctx) => T) => runShop(t, actorName(t), fn);
  return {
    async completeSale(s) {
      return run((d, ctx) => completeSaleTx(d, {
        idempotencyKey: s.id, branchId: s.branchId, registerId: s.registerId, cashierId: s.cashier.id, customerId: s.customerId, lines: s.lines, cartDiscount: s.cartDiscount, payments: s.payments,
        approvedBy: s.approvedBy, discountCapPct: s.capPct, sessionId: s.sessionId, couponCode: s.couponCode || null, features: s.features, note: s.note,
      }, ctx)).sale;
    },
    async giveBack(r) { return { ret: run((d, ctx) => returnSaleTx(d, r, ctx)).ret }; },
    async exchange(x) {
      const { saleId, lines, reason, approvedBy, sessionId } = x;
      const r = run((d, ctx) => {
        const from = d.sales.find(s => s.id === saleId) ?? fail("not_found", "Sale not found");
        return exchangeTx(d, { saleId, lines, reason, approvedBy, sessionId }, { idempotencyKey: x.id, branchId: from.branchId, registerId: x.registerId, cashierId: from.cashierId, customerId: from.customerId, lines: x.newLines, payments: x.payments, approvedBy, sessionId }, x.refundMethod, ctx);
      });
      return { ret: r.ret, sale: r.sale };
    },
    async voidSale(v) { run((d, ctx) => voidSaleTx(d, v.saleId, v.reason, v.approvedBy, ctx, { sessionId: v.sessionId })); },
    async review() { /* only offline sales on the server have flags */ },
    async approve() { return fail("invalid", "PINs are checked in this browser in the demo"); },
    async openSession(s) { return run((d, ctx) => openSessionTx(d, s, ctx)).session; },
    async moveCash(m) { run((d, ctx) => cashMoveTx(d, m, ctx)); },
    async closeSession(c) { return run((d, ctx) => closeSessionTx(d, c, ctx)).session; },
    async saveCustomer(c, openingDue) { return run((d, ctx) => saveCustomerTx(d, c, ctx, { openingDue })).customer; },
    async archiveCustomer(id) { run(d => ({ ...d, customers: d.customers.filter(c => c.id !== id) })); },
  };
}

// ── on the server ────────────────────────────────────────────────────────────────
/** A customer waits at the till: after this long the sale goes on without the server. */
const SALE_TIMEOUT_MS = 12_000;

function serverActions(t: Tenant): TillActions {
  const get = () => shopStore.get(t);
  const once = <T>(path: string, body: unknown, timeoutMs?: number) => postOnce<T>(t, path, body, timeoutMs);
  const ids = (a: Approved[]) => a.flatMap(x => x.id ?? []);
  const stock = (c: StockChange) => { if (c.levels.length || c.batches.length) applyStock(t, c); };
  const showSales = (...views: SaleView[]) => {
    const rows = views.map(v => toSale({ ...v, customerName: get().sales.find(s => s.id === v.id)?.customerName ?? get().customers.find(c => c.id === v.customerId)?.nameEn ?? null }));
    patchShop(t, d => ({ sales: mergeById(d.sales, rows) }));
    return rows;
  };
  const showReturn = (v: ReturnDone["ret"]) => {
    const ret = toReturn(v);
    patchShop(t, d => ({ returns: mergeById(d.returns, [ret]) }));
    return ret;
  };
  const showSession = (v: SessionView) => {
    const { sessions, cashMovements } = toSessions([v], get().sessions);
    patchShop(t, d => ({ sessions: mergeById(d.sessions, sessions).sort((a, b) => b.openedAt.localeCompare(a.openedAt)), cashMovements: [...d.cashMovements.filter(m => m.sessionId !== v.id), ...cashMovements] }));
    return sessions[0];
  };
  /** Serials that left or came back aren't in the answer: take the sold ones off, read the list again for the others. */
  const sold = (lines: CartLine[]) => {
    const gone = new Set(lines.flatMap(l => l.serialIds ?? []));
    if (gone.size) patchShop(t, d => ({ serials: d.serials.filter(s => !gone.has(s.id)) }));
  };
  const back = (serials: boolean) => { if (serials) void refreshAfter(t, ["stock"]); };
  /** What a sale, return or void did to balances: dues and points, cards, uses of offers. */
  const showCredit = (c: GiftCardView | null) => { if (c) patchShop(t, d => ({ giftCards: mergeById(d.giftCards, [c]) })); };
  const spentOnCards = (ps: SalePayment[]) => {
    const spent = new Map<string, number>();
    for (const p of ps) if (p.giftCardId) spent.set(p.giftCardId, (spent.get(p.giftCardId) ?? 0) + p.amount);
    if (spent.size) patchShop(t, d => ({ giftCards: d.giftCards.map(g => (spent.has(g.id) ? { ...g, balance: g.balance - spent.get(g.id)! } : g)) }));
  };
  const hasSerials = (s?: Sale) => !!s?.lines.some(l => l.serialIds?.length);

  return {
    async completeSale(s) {
      const waiting = outboxOf(t.id).rows.find(r => r.id === s.id);
      if (waiting) return waiting.sale;
      // The server has to see that a quotation is still open: such a sale never waits here.
      if (!isOnline()) return s.quotationId ? fail("offline", "A quotation can only be sold with a connection.") : queueSale(t, s);
      try {
        const done = await once<SaleDone>("/sales", saleBody(s), SALE_TIMEOUT_MS);
        sold(s.lines);
        stock(done.stock);
        applyCustomer(t, done.customer);
        spentOnCards(s.payments);
        countUses(t, done.sale);
        return showSales(done.sale)[0];
      } catch (e) {
        // it may have arrived: the outbox sends the same id, so it can't become two sales
        if (isUnreachable(e) && !s.quotationId) return queueSale(t, s);
        throw e;
      }
    },
    async giveBack({ saleId, refunds, lines, reason, sessionId, approvals }) {
      const done = await once<ReturnDone>(`/sales/${saleId}/returns`, { lines, reason, sessionId, approvalIds: ids(approvals), refunds: refunds.map(r => ({ method: r.method, amount: r.amount, trxId: r.trxId || undefined })) });
      showSales(done.sale);
      stock(done.stock);
      back(lines.some(l => l.serialIds?.length));
      applyCustomer(t, done.customer);
      showCredit(done.storeCredit);
      return { ret: showReturn(done.ret) };
    },
    async exchange(x) {
      const from = get().sales.find(s => s.id === x.saleId);
      const done = await once<ExchangeDone>(`/sales/${x.saleId}/exchange`, {
        lines: x.lines, reason: x.reason, sessionId: x.sessionId, approvalIds: ids(x.approvals), refundMethod: x.refundMethod, refundTrxId: x.refundTrxId || undefined,
        sale: { id: x.id, branchId: from?.branchId, registerId: x.registerId, customerId: from?.customerId ?? null, lines: lineBody(x.newLines), cartDiscount: { kind: "fixed", value: 0 }, payments: paymentBody(x.payments), total: x.newTotal },
      });
      sold(x.newLines);
      stock(done.stock);
      back(x.lines.some(l => l.serialIds?.length));
      applyCustomer(t, done.customer);
      showCredit(done.storeCredit);
      spentOnCards(x.payments);
      countUses(t, done.sale);
      const [, sale] = showSales(done.original, done.sale);
      return { ret: showReturn(done.ret), sale };
    },
    async voidSale(v) {
      const before = get().sales.find(s => s.id === v.saleId);
      const done = await once<SaleDone>(`/sales/${v.saleId}/void`, { reason: v.reason, sessionId: v.sessionId, approvalIds: ids(v.approvals) });
      showSales(done.sale);
      stock(done.stock);
      back(hasSerials(before));
      applyCustomer(t, done.customer);
      countUses(t, done.sale, -1);
    },
    async review(id) { showSales(await shopApi<SaleView>(t, "POST", `/sales/${id}/review`, {})); },
    async approve(permission, pin, reason) {
      const a = await shopApi<ApprovalView>(t, "POST", "/approvals", { permission, pin, reason: reason.slice(0, 200) });
      return { permission, by: a.approver, id: a.id };
    },

    async openSession(s) {
      const v = await once<SessionView>("/register-sessions", { registerId: s.registerId, float: s.denoms ? denomTotal(s.denoms) : Math.round(s.float ?? 0), floatDenoms: s.denoms });
      return showSession(v);
    },
    async moveCash({ sessionId, ...m }) { showSession(await once<SessionView>(`/register-sessions/${sessionId}/cash`, { ...m, note: m.note } satisfies CashMoveInput)); },
    async closeSession({ sessionId, denoms, counted, note }) {
      const registerId = get().sessions.find(s => s.id === sessionId)?.registerId;
      // closing first would count a drawer without the sales that are still on this device
      if (outboxOf(t.id).rows.some(r => r.sale.registerId === registerId)) fail("offline", "Sales made offline are still waiting to be sent. Close the register after they arrive.");
      const v = await once<SessionView>(`/register-sessions/${sessionId}/close`, {
        counted: denoms ? denomTotal(denoms) : Math.round(counted ?? 0), countedDenoms: denoms, note,
      } satisfies SessionCloseInput);
      return showSession(v);
    },

    async saveCustomer(c, openingDue) {
      const body: CustomerInput = {
        nameEn: c.nameEn, nameBn: c.nameBn, phone: c.phone, email: c.email, priceListId: c.priceListId ?? null, creditLimit: c.creditLimit ?? null, optInSms: c.optInSms ?? true, noOffers: c.noOffers, tags: c.tags ?? [], notes: c.notes, groupId: c.groupId ?? null, taxId: c.taxId, ...(c.id ? {} : { openingDue }),
      };
      const v = c.id ? await shopApi<CustomerView>(t, "PUT", `/customers/${c.id}`, body) : await once<CustomerView>("/customers", body);
      applyCustomer(t, v);
      return toCustomer(t.id, v);
    },
    async archiveCustomer(id, archived = true) {
      const c = await shopApi<CustomerView>(t, "POST", `/customers/${id}/archive`, { archived });
      applyCustomer(t, c);
    },
  };
}

export function useTillActions(): TillActions {
  const t = useShopTenant();
  return useMemo(() => (shopConnected ? serverActions(t) : localActions(t)), [t]);
}

// ── settings and registers (connected mode only: the demo saves its own sections) ───────
/** Saves one section with the version it was loaded at, so two people can't overwrite each other. */
export async function saveSection(t: Tenant, section: SettingsSection, value: unknown, version: number): Promise<void> {
  showSettings(t, await shopApi<ShopSettingsView>(t, "PUT", `/settings/${section}`, value, { "if-match": String(version) }));
  if (section === "business") reloadContext(); // the shop's name, logo and tab icon
}
export async function saveRegister(t: Tenant, r: { id?: string; name: string; branchId: string }, key: string): Promise<void> {
  const body = { name: r.name, branchId: r.branchId };
  if (r.id) await shopApi<RegisterView>(t, "PUT", `/registers/${r.id}`, body);
  else await shopApi<RegisterView>(t, "POST", "/registers", body, { "idempotency-key": key });
  reloadContext();
}
export async function archiveRegister(t: Tenant, id: string, archived: boolean): Promise<void> {
  await shopApi<RegisterView>(t, "POST", `/registers/${id}/archive`, { archived });
  reloadContext();
}
