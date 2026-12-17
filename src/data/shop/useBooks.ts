// Accounts, quotations, challans, targets and reorder (connected mode only): what their screens read and write.
import { useState } from "react";
import type { AccountInput, AccountsView, AccountView, BalanceOverviewView, EntryDone, EntryInput, StatementPage, StatementRow } from "@devengine/contracts/accounts";
import type { PurchaseView } from "@devengine/contracts/purchases";
import type { ChallanInput, ChallanPage, ChallanSource, ChallanView, QuotationInput, QuotationPage, QuotationView } from "@devengine/contracts/quotations";
import type { ReorderCreate, ReorderView } from "@devengine/contracts/reorder";
import type { MyTarget, TargetInput, TargetsView } from "@devengine/contracts/targets";
import { ApiError } from "../../api/client";
import { useToast } from "../../ui/Toast";
import type { Tenant } from "../types";
import { errorText } from "./actions";
import { refreshAfter, shopApi } from "./connected";
import { postOnce } from "./once";
import { useShopTenant } from "./store";
import { reloadReports, useAnswer, type Answer } from "./useReports";

type Body<T> = { [K in keyof T]: T[K] };
type Page<T> = { items: T[]; nextCursor: string | null };
export type Pages<P, T> = Answer<P> & { items: T[]; more: (() => void) | null };

const useAsk = <T,>(path: string | null): Answer<T> => useAnswer<T>(path, () => null);
/** A list that comes page by page; changing the path starts again. */
function usePages<T, P extends Page<T>>(path: string | null): Pages<P, T> {
  const t = useShopTenant(), first = useAnswer<P>(path, () => null), toast = useToast();
  const [rest, setRest] = useState<{ of: P | null; items: T[]; next: string | null }>({ of: null, items: [], next: null });
  const mine = rest.of === first.data ? rest : { of: first.data, items: [], next: first.data?.nextCursor ?? null };
  const more = async () => {
    try {
      const page = await shopApi<P>(t, "GET", `${path}${path!.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(mine.next!)}`);
      setRest({ of: first.data, items: [...mine.items, ...page.items], next: page.nextCursor });
    } catch (e) {
      toast(said(e), "error");
    }
  };
  return { ...first, items: [...(first.data?.items ?? []), ...mine.items], more: mine.next && first.data ? () => void more() : null };
}
export const queryOf = (q: Record<string, string | number | null | undefined>) => {
  const s = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v === null || v === undefined || v === "" ? [] : [[k, String(v)]]))).toString();
  return s ? `?${s}` : "";
};
/** The sentence the server wrote for people; the list of fields only when there is no better one. */
export const said = (e: unknown): string => (e instanceof ApiError && !/^Some fields/.test(e.message) ? e.message : errorText(e));

// ── accounts ─────────────────────────────────────────────────────────────────────
export const useAccounts = (on = true): Answer<AccountsView> => useAsk(on ? "/accounts" : null);
export const useStatement = (id: string, q: Record<string, string | undefined>): Pages<StatementPage, StatementRow> => usePages(`/accounts/${id}/statement${queryOf({ limit: 100, ...q })}`);
export const fetchStatement = async (t: Tenant, id: string, q: Record<string, string | undefined>): Promise<StatementRow[]> => {
  const out: StatementRow[] = [];
  for (let cursor: string | null = ""; cursor !== null;) {
    const p: StatementPage = await shopApi(t, "GET", `/accounts/${id}/statement${queryOf({ limit: 5000, ...q, cursor })}`, undefined, undefined, 60_000);
    out.push(...p.items);
    cursor = p.nextCursor;
  }
  return out;
};
export const useBalance = (on: boolean): Answer<BalanceOverviewView> => useAsk(on ? "/finance/balance" : null);

const after = async <T>(p: Promise<T>): Promise<T> => { const out = await p; reloadReports(); return out; };
export const saveAccount = (t: Tenant, a: Body<AccountInput>, id?: string) => after(id ? shopApi<AccountView>(t, "PUT", `/accounts/${id}`, a) : postOnce<AccountView>(t, "/accounts", a));
export const closeAccount = (t: Tenant, id: string, close: boolean) => after(shopApi<AccountView>(t, "POST", `/accounts/${id}/${close ? "close" : "reopen"}`));
export const addEntry = (t: Tenant, e: EntryInput) => after(postOnce<EntryDone>(t, "/account-entries", e));
export const undoEntry = (t: Tenant, groupId: string, reason: string) => after(postOnce<EntryDone>(t, `/account-entries/${groupId}/reverse`, { reason }));

// ── quotations and challans ──────────────────────────────────────────────────────
export const useQuotations = (q: Record<string, string | undefined>): Pages<QuotationPage, QuotationView> => usePages(`/quotations${queryOf({ limit: 50, ...q })}`);
export const useQuotation = (id: string | null): Answer<QuotationView> => useAsk(id ? `/quotations/${id}` : null);
export const saveQuotation = (t: Tenant, q: Body<QuotationInput>, id?: string) => after(id ? shopApi<QuotationView>(t, "PUT", `/quotations/${id}`, q) : postOnce<QuotationView>(t, "/quotations", q));
export const answerQuotation = (t: Tenant, id: string, to: "sent" | "accepted" | "refused") => after(shopApi<QuotationView>(t, "POST", `/quotations/${id}/status`, { to }));
export const pickQuoteProduct = (t: Tenant, id: string, pos: number, productId: string) => after(shopApi<QuotationView>(t, "PUT", `/quotations/${id}/lines/${pos}/product`, { productId }));
export const useChallans = (q: Record<string, string | undefined>, on = true): Pages<ChallanPage, ChallanView> => usePages(on ? `/challans${queryOf({ limit: 50, ...q })}` : null);
export const useChallan = (id: string): Answer<ChallanView> => useAsk(`/challans/${id}`);
export const useChallanSource = (from: { saleId?: string; quotationId?: string }): Answer<ChallanSource> => useAsk(`/challans/source${queryOf(from)}`);
export const sendChallan = (t: Tenant, c: Body<ChallanInput>) => after(postOnce<ChallanView>(t, "/challans", c));
export const cancelChallan = (t: Tenant, id: string, reason: string) => after(shopApi<ChallanView>(t, "POST", `/challans/${id}/cancel`, { reason }));

// ── targets and reorder ──────────────────────────────────────────────────────────
export const useTargets = (month: string, on = true): Answer<TargetsView> => useAsk(on ? `/staff-targets?month=${month}` : null);
export const useMyTarget = (on: boolean): Answer<MyTarget> => useAsk(on ? "/me/target" : null);
export const saveTarget = (t: Tenant, r: TargetInput) => after(shopApi<void>(t, "PUT", "/staff-targets", r));
export const useReorder = (branchId: string, window: number, days: number): Answer<ReorderView> => useAsk(`/reorder${queryOf({ branchId, window, days })}`);
export async function orderAll(t: Tenant, b: ReorderCreate): Promise<PurchaseView[]> {
  const { orders } = await after(postOnce<{ orders: PurchaseView[] }>(t, "/reorder/orders", b));
  await refreshAfter(t, ["purchases"]).catch(() => undefined);
  return orders;
}
