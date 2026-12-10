// Browser-only mock database. Screens never touch this directly: they go through
// src/data/source.ts (DataSource) or the hooks in src/data/hooks.ts.

import { useRef, useSyncExternalStore } from "react";
import type { MockDb, Tenant } from "../types";
import { buildSeed, fallbackTenant } from "./seed";

const KEY = "devengine_mock_v3";

function load(): MockDb {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockDb;
      if (parsed.schema === 3) return parsed;
    }
  } catch {
    /* corrupted storage → reseed */
  }
  return buildSeed();
}

let db: MockDb = typeof localStorage === "undefined" ? buildSeed() : load();
const listeners = new Set<() => void>();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* quota or private mode: keep in memory */
  }
}

export const mockStore = {
  get: (): MockDb => db,
  /** Immutable update. Always return a new object for the parts you change. */
  update(fn: (prev: MockDb) => MockDb) {
    db = fn(db);
    persist();
    listeners.forEach(l => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  reset() {
    db = buildSeed();
    persist();
    listeners.forEach(l => l());
  },
  tenantBySlug(slug: string): Tenant {
    return db.tenants.find(t => t.slug === slug) ?? fallbackTenant(slug);
  },
  updateTenant(slug: string, fn: (t: Tenant) => Tenant) {
    mockStore.update(prev => {
      const exists = prev.tenants.some(t => t.slug === slug);
      const base = exists ? prev.tenants : [...prev.tenants, fallbackTenant(slug)];
      return { ...prev, tenants: base.map(t => (t.slug === slug ? fn(t) : t)) };
    });
  },
};

// Keep tabs in sync (Super Admin in one tab, shop admin in another).
if (typeof window !== "undefined") {
  window.addEventListener("storage", e => {
    if (e.key === KEY) {
      db = load();
      listeners.forEach(l => l());
    }
  });
}

function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  if (Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Subscribe to a slice of the mock db. Selectors may build new arrays/objects (e.g. `.filter()`):
 *  a shallow-equal result is reused so useSyncExternalStore sees a stable snapshot. */
export function useMockDb<T>(select: (db: MockDb) => T): T {
  const last = useRef<{ v: T } | null>(null);
  const get = () => {
    const v = select(mockStore.get());
    if (last.current && shallowEqual(last.current.v, v)) return last.current.v;
    last.current = { v };
    return v;
  };
  return useSyncExternalStore(mockStore.subscribe, get, get);
}

/** "Now" including the developer clock offset (used to demo trials and expiries). */
export function mockNow(): Date {
  return new Date(Date.now() + db.settings.clockOffsetDays * 86400000);
}
