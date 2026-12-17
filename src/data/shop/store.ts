// One browser-only database per shop: localStorage `devengine_shop_v1_<tenantId>`.
// Screens read through useShop(selector) and write through the actions in ./actions.ts.
import { createContext, createElement, useContext, useRef, useSyncExternalStore } from "react";
import { mockNow, mockStore } from "../mock/store";
import type { Tenant } from "../types";
import { countedProducts } from "./core";
import { smsUsedThisMonth } from "./ledger";
import { migrateShop } from "./migrate";
import { ordersThisMonth } from "./orders";
import { buildShopSeed, emptyShop } from "./seed";
import type { ShopDb, ShopSettings } from "./types";

const PREFIX = "devengine_shop_v1_";
/** Connected shops keep only this device's own things (held sales, printers): apart from the demo's data. */
const DEVICE_PREFIX = "devengine_device_v1_";
const keyOf = (id: string) => (connected.has(id) ? DEVICE_PREFIX : PREFIX) + id;

/**
 * `server`: the slices that come from the API in connected mode (see ./connected.ts). Settings are shared out: the
 * sections the server has (`serverSettings`) win, the ones about this device (printers, labels) stay here (`ownSettings`).
 */
type Entry = { db: ShopDb; listeners: Set<() => void>; server?: Partial<ShopDb>; serverSettings?: Partial<ShopSettings>; ownSettings?: ShopSettings };
const entries = new Map<string, Entry>();

/** Connected shops: what each server slice looks like before it has loaded. */
const connected = new Map<string, Partial<ShopDb>>();

function load(t: Tenant): ShopDb {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(keyOf(t.id));
    if (raw) {
      const parsed = migrateShop(JSON.parse(raw), { name: t.ownerName, phone: t.ownerPhone });
      if (parsed && parsed.tenantId === t.id) return { ...parsed, branchIds: t.branches.map(b => b.id) };
    }
  } catch {
    /* corrupted storage → reseed */
  }
  return freshShop(t);
}

/** What goes to localStorage: never the server's data. */
const local = (e: Entry): ShopDb => (e.server ? { ...e.db, ...connected.get(e.db.tenantId), settings: e.ownSettings ?? e.db.settings } : e.db);
const mergeSettings = (own: ShopSettings, server: Partial<ShopSettings> | undefined): ShopSettings =>
  server ? { ...own, ...server, versions: { ...own.versions, ...server.versions } } : own;

/** A new shop starts in the language Super Admin set under Settings → General. */
function freshShop(t: Tenant): ShopDb {
  if (connected.has(t.id)) return emptyShop(t);
  const db = buildShopSeed(t, mockNow());
  const lang = mockStore.get().platform.settings.general.defaultLang ?? "en";
  return { ...db, settings: { ...db.settings, language: { ...db.settings.language, uiLang: lang, uiDigits: lang } } };
}

function persist(id: string, db: ShopDb) {
  try {
    localStorage.setItem(keyOf(id), JSON.stringify(db));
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
    const server = connected.get(t.id);
    e = { db: { ...load(t), ...server }, listeners: new Set(), server };
    entries.set(t.id, e);
    persist(t.id, local(e));
    if (!server) queueMicrotask(() => syncUsage(t, e!.db));
  }
  return e;
}

export const shopStore = {
  get: (t: Tenant) => entry(t).db,
  /** Connected mode: from now on these slices come from the server only. Call before the first read. */
  connect(t: Tenant, empty: Partial<ShopDb>) {
    if (connected.has(t.id)) return;
    connected.set(t.id, empty);
    try { localStorage.removeItem(PREFIX + t.id); } catch { /* storage off */ } // browser-only data from before this shop was connected
    entries.delete(t.id);
  },
  /** Puts fresh server data in place. */
  setServer(t: Tenant, slices: Partial<ShopDb>) {
    const e = entry(t);
    e.server = { ...e.server, ...slices };
    e.db = { ...e.db, ...slices };
    e.listeners.forEach(l => l());
  },
  /** The settings sections the server has, over this device's own ones. */
  setServerSettings(t: Tenant, sections: Partial<ShopSettings>) {
    const e = entry(t);
    e.ownSettings ??= e.db.settings;
    e.serverSettings = sections;
    e.db = { ...e.db, settings: mergeSettings(e.ownSettings, sections) };
    e.listeners.forEach(l => l());
  },
  update(t: Tenant, fn: (db: ShopDb) => ShopDb) {
    const e = entry(t);
    const out = fn(e.db);
    if (out === e.db) return;
    let next = e.server ? { ...out, ...e.server } : out; // a browser-only action can't change server data
    if (e.ownSettings && out.settings !== e.db.settings) {
      const mine = Object.fromEntries(Object.entries(out.settings).filter(([k]) => k === "versions" || !(k in (e.serverSettings ?? {})))) as Partial<ShopSettings>;
      e.ownSettings = { ...e.ownSettings, ...mine };
      next = { ...next, settings: mergeSettings(e.ownSettings, e.serverSettings) };
    }
    const before = countedProducts(e.db);
    const prevMsgs = e.db.messages, prevOrders = e.db.orders, prevMembers = e.db.members;
    e.db = next;
    persist(t.id, local(e));
    e.listeners.forEach(l => l());
    if (!e.server && (countedProducts(next) !== before || next.messages !== prevMsgs || next.orders !== prevOrders || next.members !== prevMembers)) syncUsage(t, next);
  },
  subscribe(t: Tenant, l: () => void) {
    const e = entry(t);
    e.listeners.add(l);
    return () => { e.listeners.delete(l); };
  },
  reset(t: Tenant) {
    const e = entry(t);
    const fresh = freshShop(t);
    if (e.ownSettings) e.ownSettings = fresh.settings;
    e.db = { ...fresh, ...e.server, settings: mergeSettings(fresh.settings, e.serverSettings) };
    persist(t.id, local(e));
    e.listeners.forEach(l => l());
    if (!e.server) syncUsage(t, e.db);
  },
};

if (typeof window !== "undefined") {
  window.addEventListener("storage", ev => {
    const prefix = [PREFIX, DEVICE_PREFIX].find(p => ev.key?.startsWith(p));
    if (!prefix) return;
    const id = ev.key!.slice(prefix.length);
    const e = entries.get(id);
    if (!e || !ev.newValue || ev.key !== keyOf(id)) return;
    try {
      const parsed = migrateShop(JSON.parse(ev.newValue));
      if (!parsed) return;
      if (e.ownSettings) e.ownSettings = parsed.settings;
      e.db = { ...parsed, ...e.server, settings: mergeSettings(parsed.settings, e.serverSettings) };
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
