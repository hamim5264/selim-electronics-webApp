// Browser-only mock database. Screens never touch this directly: they go through
// src/data/source.ts (DataSource) or the hooks in src/data/hooks.ts.

import { anyApi } from "../../api/config";
import { useRef, useSyncExternalStore } from "react";
import type { MockDb, Tenant } from "../types";
import { FEATURE_KEYS, type FeatureKey } from "../../entitlements/catalogue";
import { SEED_ADDONS, SEED_PLAN_VERSIONS, buildSeed, fallbackTenant } from "./seed";

/**
 * Features added after a database was saved (e.g. staff management) go into the plan versions the seed gives
 * them to, once. Features Super Admin removed earlier stay removed, because they were already "seen".
 */
/** Feature keys Super Admin has paused for every shop. */
export function pausedFeatures(db: MockDb): FeatureKey[] {
  return Object.entries(db.platform.catalogue).filter(([, e]) => e?.paused).map(([k]) => k as FeatureKey);
}

export function addNewFeatures(db: MockDb): MockDb {
  const seen = new Set(db.featureKeysSeen ?? FEATURE_KEYS.filter(k => !k.startsWith("hr.")));
  const fresh = FEATURE_KEYS.filter(k => !seen.has(k));
  if (!fresh.length && db.featureKeysSeen) return db;
  const planVersions = db.planVersions.map(v => {
    const seedV = SEED_PLAN_VERSIONS.find(x => x.id === v.id);
    const add = fresh.filter(k => seedV?.features.includes(k) && !v.features.includes(k));
    return add.length ? { ...v, features: [...v.features, ...add] } : v;
  });
  // add-ons that sell the new features arrive with them
  const addons = [...db.addons, ...SEED_ADDONS.filter(a => !db.addons.some(x => x.id === a.id) && a.grantsFeatures.some(k => fresh.includes(k)))];
  return { ...db, planVersions, addons, featureKeysSeen: [...FEATURE_KEYS] };
}

/** English became the default language for new shops (Dec 2026); databases saved before that switch once. */
function englishDefault(db: MockDb): MockDb {
  if (db.langDefaultV === 2) return db;
  const general = { ...db.platform.settings.general, defaultLang: "en" as const };
  return { ...db, langDefaultV: 2, platform: { ...db.platform, settings: { ...db.platform.settings, general } } };
}

const KEY = "devengine_mock_v3";

function load(): MockDb {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockDb;
      if (parsed.schema === 3) return englishDefault(addNewFeatures(parsed));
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

export function shallowEqual(a: unknown, b: unknown): boolean {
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
  return new Date(Date.now() + (anyApi() ? 0 : db.settings.clockOffsetDays * 86400000)); // connected: the real clock
}
