// Loads what a money screen shows when it opens (connected mode). Whole ledgers stay on the server: a customer's or a
// supplier's entries come when their page opens, all of them, so a running balance is never worked out from a part.
// The answers go into the same ShopDb slices the demo uses. In the demo every hook here is "ready" and loads nothing.
import { useCallback, useEffect, useState } from "react";
import type { CustomerDetail } from "@devengine/contracts/customers";
import type { ExpenseCategoryView, ExpensePage } from "@devengine/contracts/expenses";
import type { KhataEntryView, KhataOverview } from "@devengine/contracts/khata";
import type { SupplierEntryView } from "@devengine/contracts/purchases";
import type { GiftCardDetail, GiftCardPage, GiftCardView, LoyaltyOverview } from "@devengine/contracts/rewards";
import { apiBlob } from "../../api/client";
import type { Tenant } from "../types";
import { errorText } from "./actions";
import { patchShop, shopApi, shopConnected, shopTurn, useShopStatus } from "./connected";
import { lessWaiting } from "./localDb";
import { mergeById, toActivity, toCustomer, toKhata } from "./serverViews";
import { useShopTenant } from "./store";
import type { Customer, GiftCardTxn, ShopDb } from "./types";

export type Loading = { /** there is something to show */ ready: boolean; loading: boolean; error: string; reload: () => void };
const DEMO: Loading = { ready: true, loading: false, error: "", reload: () => undefined };

type Mounted = { tenantId: string; name: string; run: () => Promise<void> };
const mounted = new Set<Mounted>();
/** What was loaded since the person signed in: such a page opens at once and is refreshed behind it. */
const loadedOnce = new Set<string>();
/** Loads again what is on screen and starts with one of these names. */
export const reloadMoney = (t: Tenant, ...names: string[]) => Promise.all([...mounted].filter(m => m.tenantId === t.id && names.some(n => m.name.startsWith(n))).map(m => m.run())).then(() => undefined);

/** `name` null: nothing to load. */
function useLoad(name: string | null, load: (t: Tenant) => Promise<void>): Loading {
  const t = useShopTenant();
  const { loadedAt } = useShopStatus(t); // the shop was refreshed: so is this page
  const key = `${t.id}:${shopTurn(t)}:${name}`;
  const [state, setState] = useState({ key, loading: true, error: "" });
  const run = useCallback(async () => {
    if (!name) return;
    setState({ key, loading: true, error: "" });
    try {
      await load(t);
      loadedOnce.add(key);
      setState(s => (s.key === key ? { key, loading: false, error: "" } : s));
    } catch (e) {
      setState(s => (s.key === key ? { key, loading: false, error: errorText(e) } : s));
    }
    // `load` is made anew on every render; `name` says what it loads
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!name) return;
    const me: Mounted = { tenantId: t.id, name, run };
    mounted.add(me);
    void run();
    return () => { mounted.delete(me); };
  }, [run, loadedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!name) return DEMO;
  return { ready: loadedOnce.has(key), loading: state.key !== key || state.loading, error: state.key === key ? state.error : "", reload: () => void run() };
}

async function allPages<T>(t: Tenant, path: string, max = Infinity): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: T[]; nextCursor: string | null } = await shopApi(t, "GET", `${path}${path.includes("?") ? "&" : "?"}limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out;
}

// ── khata ────────────────────────────────────────────────────────────────────────
/** Who owes what and since when, today's entries, the reminders and the SMS of this month. */
export function useKhataOverview(on = true): Loading {
  return useLoad(shopConnected && on ? "khata" : null, async t => {
    const v = await shopApi<KhataOverview>(t, "GET", "/khata");
    const due = new Map(v.accounts.map(a => [a.customerId, a.due]));
    patchShop(t, d => ({
      figures: { ...d.figures, khata: Object.fromEntries(v.accounts.map(a => [a.customerId, { lastAt: a.lastAt, ageing: a.ageing }])), sms: v.sms },
      khata: mergeById(d.khata, [...v.today, ...v.recent.filter(e => !v.today.some(x => x.id === e.id))].map(toKhata)), reminders: v.reminders,
      messages: [...d.messages.filter(m => m.status !== "held_dnd"), ...v.held],
      customers: d.customers.map(c => { const now = lessWaiting.due(t.id, c.id, due.get(c.id) ?? 0); return c.due === now ? c : { ...c, due: now }; }),
    }));
  });
}

/** Everything on a customer's page except the ledger. `customer` also when they are archived, so not in the lists. */
export function useCustomerDetail(id: string | null): Loading & { customer: Customer | null; detail: CustomerDetail | null } {
  const [got, setGot] = useState<CustomerDetail | null>(null);
  const t = useShopTenant();
  const l = useLoad(shopConnected && id ? `customer:${id}:detail` : null, async () => {
    const v = await shopApi<CustomerDetail>(t, "GET", `/customers/${id}`);
    const { stats: _s, addresses, cards, loyalty, khata, activity, ...view } = v;
    const mine = { ...toCustomer(t.id, view), addresses };
    patchShop(t, d => ({
      ...(view.archivedAt ? {} : { customers: mergeById(d.customers, [mine]) }),
      giftCards: mergeById(d.giftCards, cards), loyaltyTxns: [...d.loyaltyTxns.filter(x => x.customerId !== id), ...loyalty],
      audit: [...activity.map(a => toActivity(a, view.id)), ...d.audit.filter(a => a.customerId !== id)],
      ...(khata ? {
        figures: { ...d.figures, khata: { ...d.figures?.khata, [view.id]: { lastAt: khata.lastAt, ageing: khata.ageing } } },
        reminders: [...d.reminders.filter(r => r.customerId !== id), ...(khata.reminder ? [khata.reminder] : [])],
        messages: [...khata.messages, ...d.messages.filter(m => m.customerId !== id)],
        shareLinks: [...khata.links.map(x => ({ ...x, kind: "statement" as const })), ...d.shareLinks.filter(x => x.customerId !== id)],
      } : {}),
    }));
    setGot(v);
  });
  const detail = got?.id === id ? got : null;
  return { ...l, ready: shopConnected && id ? !!detail : l.ready, detail, customer: detail ? { ...toCustomer(t.id, detail), addresses: detail.addresses } : null };
}

/** A customer's whole khata. */
export function useCustomerKhata(id: string | null): Loading {
  return useLoad(shopConnected && id ? `customer:${id}:khata` : null, async t => {
    const rows = await allPages<KhataEntryView>(t, `/customers/${id}/khata`);
    patchShop(t, d => ({ khata: [...d.khata.filter(e => e.customerId !== id), ...rows.map(toKhata)] }));
  });
}

/** A supplier's whole ledger. */
export function useSupplierLedger(id: string | null): Loading {
  return useLoad(shopConnected && id ? `supplier:${id}` : null, async t => {
    const rows = await allPages<SupplierEntryView>(t, `/suppliers/${id}/ledger`);
    patchShop(t, d => ({ supplierEntries: [...d.supplierEntries.filter(e => e.supplierId !== id), ...rows] }));
  });
}

// ── cards and points ─────────────────────────────────────────────────────────────
/** Cards that match, newest first, page by page. */
export function useGiftCards(q: string, kind: string): Loading & { cards: GiftCardView[]; more: (() => void) | null } {
  const t = useShopTenant();
  const [list, setList] = useState<{ for: string; cards: GiftCardView[]; next: string | null }>({ for: "", cards: [], next: null });
  const [typed, setTyped] = useState(q);
  useEffect(() => { const id = setTimeout(() => setTyped(q), 250); return () => clearTimeout(id); }, [q]);
  const query = new URLSearchParams({ limit: "100", ...(typed.trim() ? { q: typed.trim() } : {}), ...(kind !== "all" ? { kind } : {}) }).toString();
  const l = useLoad(shopConnected ? `cards:${query}` : null, async () => {
    const page = await shopApi<GiftCardPage>(t, "GET", `/gift-cards?${query}`);
    setList({ for: query, cards: page.items, next: page.nextCursor });
    patchShop(t, d => ({ giftCards: mergeById(d.giftCards, page.items), ...(page.totals ? { figures: { khata: {}, ...d.figures, cards: { ...page.totals, liability: page.liability ?? 0 } } } : {}) }));
  });
  const more = async () => {
    const page = await shopApi<GiftCardPage>(t, "GET", `/gift-cards?${query}&cursor=${encodeURIComponent(list.next!)}`);
    setList(x => (x.for === query ? { for: query, cards: [...x.cards, ...page.items], next: page.nextCursor } : x));
    patchShop(t, d => ({ giftCards: mergeById(d.giftCards, page.items) }));
  };
  return { ...l, ready: l.ready && list.for === query, cards: list.cards, more: list.next ? () => void more().catch(() => undefined) : null };
}

/** One card with its history. */
export function useGiftCard(code: string | null): Loading {
  return useLoad(shopConnected && code ? `cards:one:${code}` : null, async t => {
    const { card, txns } = await shopApi<GiftCardDetail>(t, "GET", `/gift-cards/${encodeURIComponent(code!)}`);
    patchShop(t, d => ({ giftCards: mergeById(d.giftCards, [card]), giftCardTxns: [...d.giftCardTxns.filter(x => x.cardId !== card.id), ...(txns as GiftCardTxn[])] }));
  });
}

export function useLoyalty(): Loading {
  return useLoad(shopConnected ? "loyalty" : null, async t => {
    const { txns, ...points } = await shopApi<LoyaltyOverview>(t, "GET", "/loyalty");
    patchShop(t, d => ({ figures: { khata: {}, ...d.figures, points }, loyaltyTxns: mergeById(d.loyaltyTxns, txns) }));
  });
}

// ── expenses ─────────────────────────────────────────────────────────────────────
/** `from`: YYYY-MM-DD, or null for all of them (the newest 5,000). */
export function useExpenses(from: string | null, on = true): Loading {
  return useLoad(shopConnected && on ? `expenses:${from ?? "all"}` : null, async t => {
    const [expenses, expenseCategories] = await Promise.all([allPages<ExpensePage["items"][number]>(t, `/expenses${from ? `?from=${from}` : ""}`, 5000), shopApi<ExpenseCategoryView[]>(t, "GET", "/expense-categories")]);
    // added to what is here: another screen may have read further back
    patchShop(t, d => ({ expenses: mergeById(d.expenses, expenses), expenseCategories }) satisfies Partial<ShopDb>);
  });
}

// ── private pictures ─────────────────────────────────────────────────────────────
/** A photo behind the sign-in, as an address an <img> can show. `path` null: none. */
export function usePrivateImage(path: string | null): { url: string | null; error: string } {
  const t = useShopTenant();
  const [state, setState] = useState<{ url: string | null; error: string }>({ url: null, error: "" });
  useEffect(() => {
    setState({ url: null, error: "" });
    if (!path) return;
    let url: string | null = null, gone = false;
    apiBlob(`/t/${encodeURIComponent(t.slug)}${path}`, "shop").then(b => { if (!gone) { url = URL.createObjectURL(b); setState({ url, error: "" }); } }, e => { if (!gone) setState({ url: null, error: errorText(e) }); });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [t.slug, path]);
  return state;
}
