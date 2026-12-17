// Every write of the money screens (khata, groups, cards, points, offers, expenses, suppliers) in one place, like
// ./tillActions.ts for the till: the prototype's transactions in this browser, or the API.
import { useMemo } from "react";
import type { AddressView, CustomerGroupView } from "@devengine/contracts/customers";
import type { ExpenseCategoryView, ExpenseView } from "@devengine/contracts/expenses";
import type { Balance, KhataDone, MessageDone, ReminderView, ShareLinkView } from "@devengine/contracts/khata";
import type { PromotionView } from "@devengine/contracts/promotions";
import type { SupplierEntryDone, SupplierReturnDone } from "@devengine/contracts/purchases";
import type { GiftCardDetail, GiftCardView } from "@devengine/contracts/rewards";
import { mockNow } from "../mock/store";
import type { Tenant } from "../types";
import { actorName, runShop } from "./actions";
import { fail, uid, type Ctx } from "./base";
import { patchShop, refreshAfter, shopApi, shopConnected } from "./connected";
import { saveCustomerTx, supplierReturnTx } from "./core";
import {
  createShareLinkTx, khataEntryTx, queueMessageTx, reminderText, reverseKhataTx, reverseSupplierPaymentTx, revokeShareLinkTx, setReminderTx, supplierPaymentTx,
  type KhataInput, type MessageInput, type SupplierPaymentInput,
} from "./ledger";
import {
  addExpenseTx, adjustPointsTx, drawerSession, findCard, issueGiftCardTx, saveExpenseCategoryTx, topUpGiftCardTx, voidExpenseTx, voidGiftCardTx, type ExpenseInput, type IssueCardInput,
} from "./money";
import { postOnce } from "./once";
import { mergeById, toKhata } from "./serverViews";
import { deleteCustomerGroupTx, saveCashSettingsTx, saveCustomerGroupTx, saveKhataSettingsTx, saveLoyaltyTx, savePromotionTx, setPromotionStateTx, type PromotionInput } from "./setup";
import { shopStore, useShopTenant } from "./store";
import { saveSection } from "./tillActions";
import type {
  Address, Customer, CustomerGroup, Expense, ExpenseCategory, GiftCard, KhataEntry, LoyaltyConfig, Message, ShareLink, ShopDb, ShopSettings, SupplierEntry, SupplierReturn,
} from "./types";
import { reloadMoney } from "./useMoney";

type SupplierReturnIn = Parameters<typeof supplierReturnTx>[1];
export interface MoneyActions {
  addKhata(i: KhataInput): Promise<KhataEntry>;
  reverseKhata(e: KhataEntry, reason: string): Promise<void>;
  setReminder(r: { customerId: string; channel: "sms" | "whatsapp"; everyDays: number }): Promise<void>;
  /** `smsLimit`: the plan's (the server knows it by itself). */
  send(m: MessageInput, smsLimit: number): Promise<Message>;
  /** Reminds a customer of their due, with a link to their statement (a new one when none is live). */
  remind(r: { customer: Customer; channel: "sms" | "whatsapp"; bn: boolean; url: (token: string) => string; smsLimit: number }): Promise<Message>;
  createLink(customerId: string, days: number): Promise<ShareLink>;
  revokeLink(token: string): Promise<void>;
  saveAddress(customer: Customer, a: Address): Promise<void>;
  removeAddress(customer: Customer, id: string): Promise<void>;
  saveGroup(g: Omit<CustomerGroup, "id" | "level"> & { id?: string; /** left out: as it was; null: no dealer level */ level?: CustomerGroup["level"] | null }): Promise<void>;
  removeGroup(id: string): Promise<void>;
  /** puts one customer in a group (a dealer level) */ moveToGroup(customerId: string, groupId: string | null): Promise<void>;
  saveKhataSettings(k: ShopSettings["khata"], varianceReasonOver: number): Promise<void>;

  issueCard(i: IssueCardInput): Promise<GiftCard>;
  topUpCard(id: string, i: Omit<IssueCardInput, "customerId" | "expiresAt">): Promise<GiftCard>;
  voidCard(id: string, reason: string): Promise<void>;
  /** A card by the code somebody typed or scanned at the till. Null: no such card. */
  findCard(code: string): Promise<GiftCard | null>;
  adjustPoints(customerId: string, points: number, note: string): Promise<void>;
  saveLoyalty(cfg: LoyaltyConfig): Promise<void>;
  savePromotion(p: PromotionInput): Promise<void>;
  setPromotionState(id: string, to: { active?: boolean; archived?: boolean }): Promise<void>;

  addExpense(e: ExpenseInput): Promise<Expense>;
  voidExpense(e: Expense, reason: string): Promise<void>;
  saveExpenseCategory(c: { id?: string; nameEn: string; nameBn?: string; icon?: string; archived?: boolean }): Promise<void>;
  paySupplier(p: SupplierPaymentInput): Promise<SupplierEntry>;
  reverseSupplierPayment(e: SupplierEntry, reason: string): Promise<void>;
  returnToSupplier(r: SupplierReturnIn): Promise<SupplierReturn>;
}

const liveLink = (d: Pick<ShopDb, "shareLinks">, customerId: string, now: Date) => d.shareLinks.find(l => l.customerId === customerId && !l.revokedAt && new Date(l.expiresAt) > now);

// ── in this browser (the prototype) ──────────────────────────────────────────────
function localActions(t: Tenant): MoneyActions {
  const run = <T extends ShopDb | { db: ShopDb }>(fn: (d: ShopDb, ctx: Ctx) => T) => runShop(t, actorName(t), fn);
  return {
    async addKhata(i) { return run((d, ctx) => khataEntryTx(d, i, ctx)).entry; },
    async reverseKhata(e, reason) { run((d, ctx) => reverseKhataTx(d, e.id, reason, ctx)); },
    async setReminder(r) { run((d, ctx) => setReminderTx(d, r, ctx)); },
    async send(m, smsLimit) { return run((d, ctx) => queueMessageTx(d, m, ctx, { smsLimit })).message; },
    async remind({ customer: c, channel, bn, url, smsLimit }) {
      return run((d, ctx) => {
        const live = liveLink(d, c.id, ctx.now);
        const l = live ? { db: d, link: live } : createShareLinkTx(d, c.id, ctx);
        return queueMessageTx(l.db, { channel, to: c.phone, customerId: c.id, kind: "reminder", body: reminderText(l.db, c, url(l.link.token), bn) }, ctx, { smsLimit });
      }).message;
    },
    async createLink(customerId, days) { return run((d, ctx) => createShareLinkTx(d, customerId, ctx, days)).link; },
    async revokeLink(token) { run((d, ctx) => revokeShareLinkTx(d, token, ctx)); },
    async saveAddress(c, a) {
      const list = c.addresses ?? [];
      const row = a.id ? a : { ...a, id: uid("ad") };
      run((d, ctx) => saveCustomerTx(d, { ...c, addresses: list.some(x => x.id === row.id) ? list.map(x => (x.id === row.id ? row : x)) : [...list, row] }, ctx));
    },
    async removeAddress(c, id) { run((d, ctx) => saveCustomerTx(d, { ...c, addresses: (c.addresses ?? []).filter(x => x.id !== id) }, ctx)); },
    async saveGroup({ level: _, ...g }) { run((d, ctx) => saveCustomerGroupTx(d, g, ctx)); },
    async removeGroup(id) { run((d, ctx) => deleteCustomerGroupTx(d, id, ctx)); },
    async moveToGroup(customerId, groupId) { run((d, ctx) => saveCustomerTx(d, { ...d.customers.find(c => c.id === customerId)!, groupId }, ctx)); },
    async saveKhataSettings(k, varianceReasonOver) { run((d, ctx) => saveCashSettingsTx(saveKhataSettingsTx(d, k, ctx), { varianceReasonOver }, ctx)); },

    async issueCard(i) { return run((d, ctx) => issueGiftCardTx(d, i, ctx)).card; },
    async topUpCard(id, i) { return run((d, ctx) => topUpGiftCardTx(d, id, i, ctx)).card; },
    async voidCard(id, reason) { run((d, ctx) => voidGiftCardTx(d, id, reason, ctx)); },
    async findCard(code) { return findCard(shopStore.get(t), code) ?? null; },
    async adjustPoints(customerId, points, note) { run((d, ctx) => adjustPointsTx(d, customerId, points, note, ctx)); },
    async saveLoyalty(cfg) { run((d, ctx) => saveLoyaltyTx(d, cfg, ctx)); },
    async savePromotion(p) { run((d, ctx) => savePromotionTx(d, p, ctx)); },
    async setPromotionState(id, to) { run((d, ctx) => setPromotionStateTx(d, id, to, ctx)); },

    async addExpense(e) { return run((d, ctx) => addExpenseTx(d, e, ctx)).expense; },
    async voidExpense(e, reason) { run((d, ctx) => voidExpenseTx(d, e.id, reason, ctx)); },
    async saveExpenseCategory(c) { run((d, ctx) => saveExpenseCategoryTx(d, c, ctx)); },
    async paySupplier(p) { return run((d, ctx) => supplierPaymentTx(d, p, ctx)).entry; },
    async reverseSupplierPayment(e, reason) { run((d, ctx) => reverseSupplierPaymentTx(d, e.id, reason, ctx)); },
    async returnToSupplier(r) { return run((d, ctx) => supplierReturnTx(d, r, ctx)).ret; },
  };
}

// ── on the server ────────────────────────────────────────────────────────────────
function serverActions(t: Tenant): MoneyActions {
  const get = () => shopStore.get(t);
  const once = <T>(path: string, body: unknown) => postOnce<T>(t, path, body);
  const showBalance = (b: Balance) => patchShop(t, d => ({ customers: d.customers.map(c => (c.id === b.customerId ? { ...c, due: b.due, loyaltyPoints: b.points } : c)) }));
  /** The drawer open at that branch now: cash that went through a drawer which is closed since comes out of this one. */
  const openDrawer = (e: { sessionId?: string | null; branchId?: string | null }) => (e.sessionId && e.branchId ? drawerSession(get(), e.branchId)?.id ?? null : null);
  const withReversal = <T extends { id: string; reversedBy?: string | null }>(list: T[], e: T, reversal: T) => mergeById(list.map(x => (x.id === e.id ? { ...x, reversedBy: reversal.id } : x)), [reversal]);
  const showCard = ({ card, txns }: GiftCardDetail) => {
    patchShop(t, d => ({ giftCards: mergeById(d.giftCards, [card]), giftCardTxns: [...d.giftCardTxns.filter(x => x.cardId !== card.id), ...txns] as ShopDb["giftCardTxns"] }));
    reloadMoney(t, "cards", "customer:");
    return card;
  };
  const cardMoney = (i: Omit<IssueCardInput, "customerId" | "expiresAt">) => ({ amount: i.amount, method: i.method, trxId: i.trxId?.trim() || undefined, branchId: i.branchId, sessionId: i.sessionId ?? null, note: i.note || undefined });
  const showDrawer = (sessionId?: string | null) => { if (sessionId) void refreshAfter(t, ["sessions"]); };
  const showMessage = ({ message, sms }: MessageDone): Message => {
    patchShop(t, d => ({ messages: mergeById(d.messages, [message]), figures: { khata: {}, ...d.figures, sms } }));
    return message;
  };
  const link = async (customerId: string, days?: number): Promise<ShareLink> => {
    const v: ShareLink = { ...(await shopApi<ShareLinkView>(t, "POST", `/customers/${customerId}/statement-links`, { days })), kind: "statement" };
    patchShop(t, d => ({ shareLinks: [v, ...d.shareLinks] }));
    return v;
  };
  const showPromotion = (v: PromotionView) => patchShop(t, d => ({ promotions: mergeById(d.promotions, [{ ...v, usedBy: d.promotions.find(p => p.id === v.id)?.usedBy }]) }));
  const showSupplier = (s: SupplierEntryDone["supplier"]) => patchShop(t, d => ({ suppliers: mergeById(d.suppliers, [s]) }));
  const showExpense = (v: ExpenseView): Expense => { patchShop(t, d => ({ expenses: mergeById(d.expenses, [v]) })); reloadMoney(t, "expenses"); return v; };

  return {
    async addKhata({ customerId, ...i }) {
      const done = await once<KhataDone>(`/customers/${customerId}/khata`, { ...i, sessionId: i.sessionId ?? null });
      const entry = toKhata(done.entry);
      patchShop(t, d => ({ khata: mergeById(d.khata, [entry]) }));
      showBalance(done.balance);
      reloadMoney(t, "khata", "customer:");
      showDrawer(i.sessionId);
      return entry;
    },
    async reverseKhata(e, reason) {
      const done = await once<KhataDone>(`/khata/${e.id}/reverse`, { reason, sessionId: openDrawer(e) });
      patchShop(t, d => ({ khata: withReversal(d.khata, e, toKhata(done.entry)) }));
      showBalance(done.balance);
      reloadMoney(t, "khata", "customer:");
      showDrawer(e.sessionId);
    },
    async setReminder({ customerId, ...r }) {
      const v = await shopApi<ReminderView | null>(t, "PUT", `/customers/${customerId}/reminder`, r);
      patchShop(t, d => ({ reminders: [...d.reminders.filter(x => x.customerId !== customerId), ...(v ? [v] : [])] }));
    },
    async send(m) { return showMessage(await once<MessageDone>("/messages", { channel: m.channel, kind: m.kind, body: m.body, to: m.to, customerId: m.customerId ?? undefined })); },
    async remind({ customer: c, channel, bn, url }) {
      const l = liveLink(get(), c.id, mockNow()) ?? (await link(c.id));
      return this.send({ channel, to: c.phone, customerId: c.id, kind: "reminder", body: reminderText(get(), c, url(l.token), bn) }, -1);
    },
    createLink: (customerId, days) => link(customerId, days),
    async revokeLink(token) {
      await shopApi<unknown>(t, "POST", `/statement-links/${token}/revoke`, {});
      patchShop(t, d => ({ shareLinks: d.shareLinks.map(l => (l.token === token ? { ...l, revokedAt: new Date().toISOString() } : l)) }));
    },
    async saveAddress(c, { id, ...a }) {
      await shopApi<AddressView[]>(t, id ? "PUT" : "POST", `/customers/${c.id}/addresses${id ? `/${id}` : ""}`, a);
      await reloadMoney(t, `customer:${c.id}`);
    },
    async removeAddress(c, id) {
      await shopApi<AddressView[]>(t, "DELETE", `/customers/${c.id}/addresses/${id}`);
      await reloadMoney(t, `customer:${c.id}`);
    },
    async saveGroup({ id, ...g }) {
      const v = await shopApi<CustomerGroupView>(t, id ? "PUT" : "POST", `/customer-groups${id ? `/${id}` : ""}`, { name: g.name, nameBn: g.nameBn, priceListId: g.priceListId ?? null, discountPct: g.discountPct ?? 0, level: g.level });
      patchShop(t, d => ({ customerGroups: d.customerGroups.some(x => x.id === v.id) ? d.customerGroups.map(x => (x.id === v.id ? v : x)) : [...d.customerGroups, v] }));
    },
    async moveToGroup(customerId, groupId) {
      await shopApi<unknown>(t, "PUT", `/customer-groups/members/${customerId}`, { groupId });
      patchShop(t, d => ({ customers: d.customers.map(c => (c.id === customerId ? { ...c, groupId } : c)) }));
      void reloadMoney(t, `customer:${customerId}`);
    },
    async removeGroup(id) {
      const groups = await shopApi<CustomerGroupView[]>(t, "DELETE", `/customer-groups/${id}`);
      patchShop(t, d => ({ customerGroups: groups, customers: d.customers.map(c => (c.groupId === id ? { ...c, groupId: null } : c)) }));
    },
    async saveKhataSettings(k, varianceReasonOver) {
      const s = get().settings;
      const version = (section: string) => s.versions?.[section as keyof typeof s.versions] ?? 0;
      await saveSection(t, "khata", { khata: k }, version("khata"));
      if (varianceReasonOver !== s.cash.varianceReasonOver) await saveSection(t, "selling", { allowNegativeStock: s.allowNegativeStock, returnWindowDays: s.returnWindowDays, cash: { varianceReasonOver }, heldDays: s.heldDays }, version("selling"));
    },

    async issueCard(i) {
      const card = showCard(await once<GiftCardDetail>("/gift-cards", { ...cardMoney(i), customerId: i.customerId ?? null, expiresAt: i.expiresAt ?? null }));
      showDrawer(i.sessionId);
      return card;
    },
    async topUpCard(id, i) {
      const card = showCard(await once<GiftCardDetail>(`/gift-cards/${id}/topup`, cardMoney(i)));
      showDrawer(i.sessionId);
      return card;
    },
    async voidCard(id, reason) { showCard(await once<GiftCardDetail>(`/gift-cards/${id}/void`, { reason })); },
    async findCard(code) {
      const card = await shopApi<GiftCardView | null>(t, "POST", "/gift-cards/lookup", { code });
      if (card) patchShop(t, d => ({ giftCards: mergeById(d.giftCards, [card]) }));
      return card;
    },
    async adjustPoints(customerId, points, note) {
      showBalance(await once<Balance>("/loyalty/adjust", { customerId, points, note }));
      reloadMoney(t, "customer:", "loyalty");
    },
    async saveLoyalty(cfg) { await saveSection(t, "loyalty", { loyalty: cfg }, get().settings.versions?.loyalty ?? 0); },
    async savePromotion({ id, ...p }) {
      const { name, nameBn, type, scope, value, applyTo, minQty, minAmount, buyQty, getQty, getPercentOff, bundleQty, tiers, channels, customerGroupIds, startsAt, endsAt, daysOfWeek, hours, priority, stackable, allowBelowMin, couponCode, usageLimit, perCustomerLimit, active } = p;
      const body = { name, nameBn, type, scope, value, applyTo, minQty, minAmount, buyQty, getQty, getPercentOff, bundleQty, tiers, channels, customerGroupIds, startsAt, endsAt, daysOfWeek, hours, priority, stackable, allowBelowMin, couponCode, usageLimit, perCustomerLimit, active };
      showPromotion(await shopApi<PromotionView>(t, id ? "PUT" : "POST", `/promotions${id ? `/${id}` : ""}`, body));
    },
    async setPromotionState(id, to) { showPromotion(await shopApi<PromotionView>(t, "POST", `/promotions/${id}/state`, to)); },

    async addExpense({ fromDrawer, sessionId, ...e }) {
      const drawer = fromDrawer ? sessionId ?? null : null;
      const v = showExpense(await once<ExpenseView>("/expenses", { ...e, sessionId: drawer }));
      showDrawer(drawer);
      return v;
    },
    async voidExpense(e, reason) { showExpense(await once<ExpenseView>(`/expenses/${e.id}/void`, { reason })); showDrawer(e.sessionId); },
    async saveExpenseCategory({ id, nameEn, nameBn, icon, archived }) {
      const v: ExpenseCategory = await shopApi<ExpenseCategoryView>(t, id ? "PUT" : "POST", `/expense-categories${id ? `/${id}` : ""}`, { nameEn, nameBn, icon, archived });
      patchShop(t, d => ({ expenseCategories: d.expenseCategories.some(c => c.id === v.id) ? d.expenseCategories.map(c => (c.id === v.id ? v : c)) : [...d.expenseCategories, v] }));
    },
    async paySupplier({ supplierId, ...p }) {
      const done = await once<SupplierEntryDone>(`/suppliers/${supplierId}/payments`, { ...p, reference: p.method === "cash" ? undefined : p.reference?.trim() || undefined, note: p.note?.trim() || undefined, sessionId: p.sessionId ?? null });
      patchShop(t, d => ({ supplierEntries: mergeById(d.supplierEntries, [done.entry]) }));
      showSupplier(done.supplier);
      showDrawer(p.sessionId);
      return done.entry;
    },
    async reverseSupplierPayment(e, reason) {
      const done = await once<SupplierEntryDone>(`/supplier-entries/${e.id}/reverse`, { reason, sessionId: openDrawer(e) });
      patchShop(t, d => ({ supplierEntries: withReversal<SupplierEntry>(d.supplierEntries, e, done.entry) }));
      showSupplier(done.supplier);
      showDrawer(e.sessionId);
    },
    async returnToSupplier({ supplierId, ...r }) {
      const lines = r.lines.filter(l => l.qty > 0);
      if (!lines.length) fail("invalid", "Enter how many go back");
      const done = await once<SupplierReturnDone>(`/suppliers/${supplierId}/returns`, { ...r, lines });
      showSupplier(done.supplier);
      reloadMoney(t, `supplier:${supplierId}`);
      await refreshAfter(t, ["stock"]);
      return done.ret;
    },
  };
}

export function useMoneyActions(): MoneyActions {
  const t = useShopTenant();
  return useMemo(() => (shopConnected ? serverActions(t) : localActions(t)), [t]);
}
