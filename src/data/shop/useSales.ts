// Reading sales and cash sessions for a screen. In this browser they are all in the shop db; in connected mode the
// server sends the list a page at a time, and one sale or session when its page opens.
import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionView } from "@devengine/contracts/cash";
import type { SaleDetail, SalePage } from "@devengine/contracts/sales";
import { ApiError } from "../../api/client";
import type { Tenant } from "../types";
import { errorText } from "./actions";
import { patchShop, shopApi, shopConnected } from "./connected";
import { useOutbox } from "./outbox";
import { mergeById, toCustomer, toReturn, toSale, toSessions } from "./serverViews";
import { sessionSummary, type SessionSummary } from "./money";
import { shopStore, useShop, useShopTenant } from "./store";
import type { Customer, RegisterSession, Sale, SaleLine, SaleReturn, ShopDb } from "./types";

// ── the list ─────────────────────────────────────────────────────────────────────
export type SalesQuery = { q?: string; from?: string; to?: string; branchId?: string; status?: string; method?: string; cashierId?: string; customerId?: string; sessionId?: string; flagged?: boolean; limit?: number };
export type SalesPage = { rows: Sale[]; summary: SalePage["summary"]; loading: boolean; error: string; more: (() => void) | null; reload: () => void };

const path = (f: SalesQuery) => `/sales?${new URLSearchParams(Object.entries({ limit: 50, ...f }).flatMap(([k, v]) => (v === undefined || v === "" || v === false ? [] : [[k, String(v)]])))}`;
export const fetchSales = (t: Tenant, f: SalesQuery, cursor?: string | null) => shopApi<SalePage>(t, "GET", `${path(f)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);

/** Sales a return can start from, by invoice, receipt, phone, serial or TrxID. */
export const lookupSales = async (t: Tenant, q: string): Promise<Sale[]> => (await shopApi<SalePage["items"]>(t, "GET", `/sales/lookup?q=${encodeURIComponent(q)}`)).map(toSale);

/** The invoice each TrxID was used on before, in the same order. Connected mode asks the server; offline there is no answer. */
export function useTrxUsed(trxIds: string[]): (string | null)[] {
  const t = useShopTenant();
  const [known, setKnown] = useState<Record<string, string | null>>({});
  const tenant = useRef(t);
  tenant.current = t;
  const key = JSON.stringify(trxIds.map(x => x.trim().toUpperCase()).filter(x => x.length >= 4));
  useEffect(() => {
    const ids = shopConnected ? (JSON.parse(key) as string[]) : [];
    if (!ids.length) return;
    let live = true;
    const id = setTimeout(() => {
      for (const trx of ids) {
        void lookupSales(tenant.current, trx).then(rows => {
          const hit = rows.find(s => s.payments.some(p => p.trxId?.toUpperCase() === trx));
          if (live) setKnown(k => ({ ...k, [trx]: hit?.invoiceNo ?? null }));
        }).catch(() => undefined); // only a warning: the sale goes on without it
      }
    }, 400);
    return () => { live = false; clearTimeout(id); };
  }, [key]);
  return trxIds.map(x => known[x.trim().toUpperCase()] ?? null);
}

/** Connected mode only. Pass null to load nothing. */
export function useServerSales(f: SalesQuery | null): SalesPage {
  const t = useShopTenant();
  const changed = useShop(d => d.sales); // a sale was made, returned or voided here
  const [state, setState] = useState<{ rows: Sale[]; summary: SalePage["summary"]; next: string | null; loading: boolean; error: string }>({ rows: [], summary: null, next: null, loading: true, error: "" });
  const turn = useRef(0);
  const tenant = useRef(t);
  tenant.current = t;
  const key = f && JSON.stringify(f);
  const get = useCallback(async (cursor: string | null) => {
    if (!key) return;
    const mine = ++turn.current;
    setState(s => ({ ...s, loading: true, error: "" }));
    try {
      const page = await fetchSales(tenant.current, JSON.parse(key) as SalesQuery, cursor);
      if (mine !== turn.current) return;
      const rows = page.items.map(toSale);
      setState(s => ({ rows: cursor ? mergeById(s.rows, []).concat(rows) : rows, summary: cursor ? s.summary : page.summary, next: page.nextCursor, loading: false, error: "" }));
    } catch (e) {
      if (mine === turn.current) setState(s => ({ ...s, loading: false, error: errorText(e) }));
    }
  }, [key]);
  useEffect(() => {
    const id = setTimeout(() => void get(null), 250); // typing in the search box is one request
    return () => { clearTimeout(id); turn.current++; };
  }, [get, changed]);
  const next = state.next;
  return { rows: state.rows, summary: state.summary, loading: state.loading, error: state.error, more: next && !state.loading ? () => void get(next) : null, reload: () => void get(null) };
}

// ── one sale ─────────────────────────────────────────────────────────────────────
export type SaleInfo = {
  sale?: Sale; returns: SaleReturn[]; customer?: Customer; exchangeFrom: { id: string; invoiceNo: string } | null; exchangeSales: { id: string; invoiceNo: string }[]; loading: boolean; error: string;
};

function localInfo(db: ShopDb, id: string): SaleInfo {
  const sale = db.sales.find(s => s.id === id || s.invoiceNo === id);
  const from = sale?.exchangeOf ? db.sales.find(s => s.id === sale.exchangeOf) : undefined;
  return {
    sale, returns: sale ? db.returns.filter(r => r.saleId === sale.id) : [], customer: db.customers.find(c => c.id === sale?.customerId),
    exchangeFrom: from ? { id: from.id, invoiceNo: from.invoiceNo } : null, exchangeSales: sale ? db.sales.filter(s => s.exchangeOf === sale.id).map(s => ({ id: s.id, invoiceNo: s.invoiceNo })) : [], loading: false, error: "",
  };
}

/** One sale with its returns. The sale itself is read from the shop db, so a return or void here shows at once. */
export function useSale(id: string): SaleInfo {
  const t = useShopTenant();
  const db = useShop(d => d);
  const waiting = useOutbox(t).rows.find(r => r.id === id)?.sale;
  const [extra, setExtra] = useState<{ id: string; customer?: Customer; exchangeFrom: SaleInfo["exchangeFrom"]; exchangeSales: SaleInfo["exchangeSales"]; error: string } | null>(null);
  const tenant = useRef(t);
  tenant.current = t;
  const isWaiting = !!waiting;
  const returns = db.returns.length; // an exchange made a new invoice
  useEffect(() => {
    if (!shopConnected || isWaiting) return;
    let live = true;
    const none = { exchangeFrom: null, exchangeSales: [] };
    shopApi<SaleDetail>(tenant.current, "GET", `/sales/${encodeURIComponent(id)}`).then(d => {
      if (!live) return;
      patchShop(tenant.current, s => ({ sales: mergeById(s.sales, [toSale({ ...d.sale, customerName: d.customer?.nameEn ?? null })]), returns: mergeById(s.returns, d.returns.map(toReturn)) }));
      setExtra({ id, customer: d.customer ? toCustomer(tenant.current.id, d.customer) : undefined, exchangeFrom: d.exchangeFrom, exchangeSales: d.exchangeSales, error: "" });
    }).catch(e => { if (live) setExtra({ id, ...none, error: e instanceof ApiError && (e.status === 404 || e.status === 400) ? "" : errorText(e) }); });
    return () => { live = false; };
  }, [id, isWaiting, returns]);

  const local = localInfo(db, id);
  if (!shopConnected) return local;
  if (waiting) return { ...local, sale: waiting, returns: [], customer: db.customers.find(c => c.id === waiting.customerId) };
  const known = extra?.id === id ? extra : null;
  return { ...local, customer: known?.customer ?? local.customer, exchangeFrom: known?.exchangeFrom ?? null, exchangeSales: known?.exchangeSales ?? [], loading: !known && !local.sale, error: known?.error ?? "" };
}

// ── what a line was sold with ─────────────────────────────────────────────────────
/** The serial numbers of a sold line. On the server a sold serial leaves the stock list, so the sale keeps its number. */
export const lineSerials = (db: Pick<ShopDb, "serials">, l: Pick<SaleLine, "serialIds" | "serialNos">): { id: string; serial: string }[] =>
  (l.serialIds ?? []).map((id, i) => ({ id, serial: l.serialNos?.[i] || db.serials.find(s => s.id === id)?.serial || "" }));
/** Those that haven't come back yet. */
export function serialsOut(db: Pick<ShopDb, "serials" | "returns">, sale: Sale, l: SaleLine): { id: string; serial: string }[] {
  const back = new Set(db.returns.filter(r => r.saleId === sale.id).flatMap(r => r.lines.flatMap(x => x.serialIds ?? [])));
  return lineSerials(db, l).filter(s => !back.has(s.id));
}

// ── cash sessions ────────────────────────────────────────────────────────────────
/** The figures of a session; null for somebody who closes without seeing them, and until they are loaded. */
export const figuresOf = (db: ShopDb, s: RegisterSession): SessionSummary | null => (shopConnected ? s.summary ?? null : sessionSummary(db, s));

/** A session with its current figures. In connected mode they are read when the page opens and after each change here. */
export function useSession(id: string | undefined): { session?: RegisterSession; loading: boolean } {
  const t = useShopTenant();
  const session = useShop(d => d.sessions.find(s => s.id === id));
  const sales = useShop(d => d.sales);
  const returns = useShop(d => d.returns);
  const [tried, setTried] = useState<string | null>(null);
  const tenant = useRef(t);
  tenant.current = t;
  const closed = session?.status === "closed" && !!session.summary;
  useEffect(() => {
    if (!shopConnected || !id || closed) return;
    let live = true;
    void readSession(tenant.current, id).catch(() => undefined).finally(() => { if (live) setTried(id); });
    return () => { live = false; };
  }, [id, closed, sales, returns]);
  return { session, loading: shopConnected && !!id && !session && tried !== id };
}

export async function readSession(t: Tenant, id: string): Promise<void> {
  const v = await shopApi<SessionView>(t, "GET", `/register-sessions/${id}`);
  const { sessions, cashMovements } = toSessions([v], shopStore.get(t).sessions);
  patchShop(t, d => ({ sessions: mergeById(d.sessions, sessions).sort((a, b) => b.openedAt.localeCompare(a.openedAt)), cashMovements: [...d.cashMovements.filter(m => m.sessionId !== id), ...cashMovements] }));
}
