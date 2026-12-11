// One browser-only database per shop: localStorage `devengine_shop_v1_<tenantId>`.
// Screens read through useShop(selector) and write through the actions in ./actions.ts.
import { createContext, createElement, useContext, useRef, useSyncExternalStore } from "react";
import { mockNow, mockStore } from "../mock/store";
import type { Tenant } from "../types";
import { countedProducts } from "./core";
import { smsUsedThisMonth } from "./ledger";
import { migrateShop } from "./migrate";
import { ordersThisMonth } from "./orders";
import { buildShopSeed } from "./seed";
import type { ShopDb } from "./types";

const PREFIX = "devengine_shop_v1_";

type Entry = { db: ShopDb; listeners: Set<() => void> };
const entries = new Map<string, Entry>();

function load(t: Tenant): ShopDb {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(PREFIX + t.id);
    if (raw) {
      const parsed = migrateShop(JSON.parse(raw), { name: t.ownerName, phone: t.ownerPhone });
      if (parsed && parsed.tenantId === t.id) return { ...parsed, branchIds: t.branches.map(b => b.id) };
    }
  } catch {
    /* corrupted storage → reseed */
  }
  return freshShop(t);
}

/** A new shop starts in the language Super Admin set under Settings → General. */
function freshShop(t: Tenant): ShopDb {
  const db = buildShopSeed(t, mockNow());
  const lang = mockStore.get().platform.settings.general.defaultLang ?? "en";
  return { ...db, settings: { ...db.settings, language: { ...db.settings.language, uiLang: lang, uiDigits: lang } } };
}

function persist(id: string, db: ShopDb) {
  try {
    localStorage.setItem(PREFIX + id, JSON.stringify(db));
  } catch {
    /* quota or private mode: keep in memory */
  }
}

/** Keep the Super Admin usage meters honest: products counted toward the plan, SMS parts used this month. */
function syncUsage(t: Tenant, db: ShopDb) {
  const n = countedProducts(db);
  const sms = smsUsedThisMonth(db, mockNow());
  const orders = ordersThisMonth(db, mockNow());
  const staff = (db.members ?? []).filter(m => m.status !== "deactivated").length;
  const row = mockStore.get().tenants.find(x => x.id === t.id);
  const want = { "limit.products": n, "limit.sms_month": sms, "limit.orders_month": orders, "limit.staff": staff, "limit.branches": row?.branches.length ?? 0, "limit.registers": row?.registers.length ?? 0 };
  if (row && Object.entries(want).some(([k, v]) => (row.usage[k as keyof typeof want] ?? 0) !== v)) {
    mockStore.updateTenant(t.slug, x => ({ ...x, usage: { ...x.usage, ...want } }));
  }
}

function entry(t: Tenant): Entry {
  let e = entries.get(t.id);
  if (!e) {
    e = { db: load(t), listeners: new Set() };
    entries.set(t.id, e);
    persist(t.id, e.db);
    queueMicrotask(() => syncUsage(t, e!.db));
  }
  return e;
}

export const shopStore = {
  get: (t: Tenant) => entry(t).db,
  update(t: Tenant, fn: (db: ShopDb) => ShopDb) {
    const e = entry(t);
    const next = fn(e.db);
    if (next === e.db) return;
    const before = countedProducts(e.db);
    const prevMsgs = e.db.messages, prevOrders = e.db.orders, prevMembers = e.db.members;
    e.db = next;
    persist(t.id, next);
    e.listeners.forEach(l => l());
    if (countedProducts(next) !== before || next.messages !== prevMsgs || next.orders !== prevOrders || next.members !== prevMembers) syncUsage(t, next);
  },
  subscribe(t: Tenant, l: () => void) {
    const e = entry(t);
    e.listeners.add(l);
    return () => { e.listeners.delete(l); };
  },
  reset(t: Tenant) {
    const e = entry(t);
    e.db = freshShop(t);
    persist(t.id, e.db);
    e.listeners.forEach(l => l());
    syncUsage(t, e.db);
  },
};

if (typeof window !== "undefined") {
  window.addEventListener("storage", ev => {
    if (!ev.key?.startsWith(PREFIX)) return;
    const id = ev.key.slice(PREFIX.length);
    const e = entries.get(id);
    if (!e || !ev.newValue) return;
    try {
      const parsed = migrateShop(JSON.parse(ev.newValue));
      if (!parsed) return;
      e.db = parsed;
      e.listeners.forEach(l => l());
    } catch { /* ignore */ }
  });
}

// ── React ────────────────────────────────────────────────────────────────────────
const ShopCtx = createContext<Tenant | null>(null);
export function ShopProvider({ tenant, children }: { tenant: Tenant; children: React.ReactNode }) {
  return createElement(ShopCtx.Provider, { value: tenant }, children);
}
export function useShopTenant(): Tenant {
  const t = useContext(ShopCtx);
  if (!t) throw new Error("useShop must be used inside <ShopProvider>");
  return t;
}

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  if (Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Subscribe to a slice of the current shop's db (shallow-equal results are reused). */
export function useShop<T>(select: (db: ShopDb) => T): T {
  const t = useShopTenant();
  // cache per (db, selector): selectors may close over props, so a new selector re-selects
  const last = useRef<{ db: ShopDb; sel: unknown; v: T } | null>(null);
  const get = () => {
    const db = shopStore.get(t);
    if (last.current?.db === db && last.current.sel === select) return last.current.v;
    const v = select(db);
    if (last.current && shallowEqual(last.current.v, v)) { last.current = { db, sel: select, v: last.current.v }; return last.current.v; }
    last.current = { db, sel: select, v };
    return v;
  };
  return useSyncExternalStore(l => shopStore.subscribe(t, l), get, get);
}
