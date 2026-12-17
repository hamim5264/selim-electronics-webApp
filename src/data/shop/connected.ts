// Connected mode: the shop's data comes from the API instead of the browser's demo data. The views (./serverViews.ts)
// become the same ShopDb slices the screens already read through useShop. Writes live in ./shopActions.ts and
// ./tillActions.ts; they call reloadShop() for the slices they changed. The last answer is kept on this device
// (./localDb.ts), so the till opens and sells without a connection; sales made then wait in the outbox (./outbox.ts).
import { useEffect, useSyncExternalStore } from "react";
import type { SessionPage, SessionView } from "@devengine/contracts/cash";
import type { CatalogueSetup, ProductPage } from "@devengine/contracts/catalogue";
import type { ContextResponse } from "@devengine/contracts/context";
import type { CustomerGroupView, CustomerPage, CustomerView } from "@devengine/contracts/customers";
import type { DeliverySetup } from "@devengine/contracts/delivery";
import type { HrView } from "@devengine/contracts/hr";
import type { NoticePage } from "@devengine/contracts/notices";
import type { PromotionView } from "@devengine/contracts/promotions";
import type { PurchasesView, SupplierView } from "@devengine/contracts/purchases";
import type { Bootstrap, StockChange } from "@devengine/contracts/sales";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import type { StaffView } from "@devengine/contracts/staff";
import type { AdjustmentView, CountView, StockView, TransferView } from "@devengine/contracts/stock";
import { emptyHr } from "@devengine/core/hr";
import { ApiError, api, isUnreachable, type ApiHeaders } from "../../api/client";
import { apiOn } from "../../api/config";
import { isOnline, onOnlineChange } from "../../api/online";
import type { Tenant } from "../types";
import { outboxOf, raiseReceipts, readCache, readOutbox, takeOff, writeCache } from "./localDb";
import { mergeById, toAccounts, toBatch, toCustomer, toHr, toLevels, toMember, toNotices, toProduct, toSerials, toSessions, toSettings, toSuppliers, withTill } from "./serverViews";
import { knowCouriers } from "./couriers";
import { shopStore } from "./store";
import { ALL_PERMISSIONS, systemRoles } from "./team";
import type { Customer, Member, Product, Role, ShopDb, ShopPromotion, ShopSettings } from "./types";

export { toProduct };

/** The shop runs on the server in this build: products, stock, purchases, the till, sales, cash and customers. */
export const shopConnected = apiOn("catalogue") && apiOn("sales");

/** The parts of a shop that load (and reload) together. */
export type Part = "setup" | "products" | "stock" | "customers" | "settings" | "sessions" | "adjustments" | "counts" | "transfers" | "suppliers" | "purchases" | "promotions" | "delivery" | "team" | "hr" | "notices";
const PARTS: Part[] = ["setup", "products", "stock", "customers", "settings", "sessions", "adjustments", "counts", "transfers", "suppliers", "purchases", "promotions", "delivery", "team", "hr", "notices"];
/** "" = everyone who works at the shop. */
const NEEDS: Record<Part, string> = {
  setup: "products.view", products: "products.view", stock: "stock.view", customers: "customers.view", settings: "", sessions: "cash.view",
  adjustments: "stock.view", counts: "stock.view", transfers: "stock.view", suppliers: "suppliers.view", purchases: "purchases.view", promotions: "promotions.view", delivery: "orders.view", team: "staff.view", hr: "", notices: "",
};
const HR_FEATURES = ["hr.attendance", "hr.leave", "hr.payroll"];
const mayLoad = (s: Shop, p: Part) => (!NEEDS[p] || s.permissions.has(NEEDS[p])) && (p !== "hr" || HR_FEATURES.some(f => s.features.has(f)));
/** What a till needs to sell: one request for all of it, and only the changes after the first time. */
const TILL_PARTS: Part[] = ["setup", "products", "stock", "customers", "settings"];
const atTill = (s: Shop) => s.permissions.has("pos.view") && s.features.has("pos.core");

/** Every slice a connected shop doesn't fill itself starts (and stays) empty: what isn't on the server yet shows nothing, never demo data. */
const EMPTY: Partial<ShopDb> = {
  products: [], categories: [], brands: [], units: [], sizeCharts: [], priceLists: [], levels: {}, movements: [], serials: [], batches: [],
  suppliers: [], purchaseOrders: [], grns: [], transfers: [], counts: [], adjustments: [],
  sales: [], returns: [], customers: [], sessions: [], cashMovements: [],
  khata: [], customerGroups: [], supplierEntries: [], supplierReturns: [], messages: [], reminders: [], shareLinks: [], promotions: [], promoRedemptions: [],
  giftCards: [], giftCardTxns: [], loyaltyTxns: [], expenses: [], expenseCategories: [], debitNotes: [], audit: [], orders: [], zones: [], couriers: [], courierAccounts: [], payouts: [], disputes: [], blocklist: [], smsCredits: [], notices: [], noticePage: undefined, hr: emptyHr(), hrServer: { people: [], months: {} }, figures: { khata: {} },
};
/** Kept on this device for opening without a connection. Sales aren't: they are read from the server, or wait in the outbox. */
const CACHED = ["products", "categories", "brands", "units", "sizeCharts", "priceLists", "levels", "serials", "batches", "customers", "sessions", "cashMovements", "suppliers", "customerGroups", "promotions"] as const;
type Cached = { slices: Partial<ShopDb>; settings: Partial<ShopSettings>; /** waiting sales already taken off this stock */ counted: string[] };

export type ShopStatus = { state: "loading" | "ready" | "error"; error: string; loadedAt: number; /** when the data on screen left the server */ syncedAt: number };
type Shop = {
  tenant: Tenant; memberId: string; /** the whole staff list is here */ team: boolean; permissions: Set<string>; features: Set<string>; status: ShopStatus; loading: Promise<void> | null; /** the newest load of each part */ newest: Map<Part, Promise<void>>;
  /** `at` of the last till answer: the next one asks only for what changed since */ since: string | null; settings: Partial<ShopSettings>;
};
const shops = new Map<string, Shop>();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const setStatus = (s: Shop, next: Partial<ShopStatus>) => { s.status = { ...s.status, ...next }; listeners.forEach(l => l()); };

/** Calls the shop's own API: shopApi(t, "POST", "/stock/adjustments", body). */
export const shopApi = <T>(t: Tenant, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, headers?: ApiHeaders, timeoutMs?: number) =>
  api<T>(method, `/t/${encodeURIComponent(t.slug)}${path}`, body, "shop", headers, timeoutMs);

/** The owner's role comes as "*": every permission. */
export const permissionsOf = (ctx: Pick<ContextResponse, "permissions">): string[] => (ctx.permissions.includes("*") ? ALL_PERMISSIONS : ctx.permissions);

/** The signed-in person and their role, as the server sees them. Who may see the staff list gets everybody with the "team" part. */
function people(ctx: ContextResponse, name: string, avatar?: string | null): Pick<ShopDb, "members" | "roles" | "me" | "myRole"> {
  const system = systemRoles();
  const r = ctx.role ?? { id: ctx.member.roleId, name: "", nameBn: "", discountLimitPct: 0 }; // a context kept on this device before roles were in it
  const role: Role = {
    id: r.id, name: r.name || "Staff", nameBn: r.nameBn || r.name || "স্টাফ", system: system.some(x => x.id === r.id), discountLimitPct: r.discountLimitPct, permissions: permissionsOf(ctx),
  };
  const me: Member = {
    id: ctx.member.id, userId: ctx.member.userId, name, avatar, phone: "", roleId: role.id, branchIds: ctx.member.branchIds ?? [], status: "active", pin: "",
    owner: ctx.member.isOwner && !ctx.viaSupport, createdAt: ctx.tenant.createdAt,
  };
  // DevEngine support isn't one of the shop's people
  return { me, myRole: role, members: ctx.viaSupport ? [] : [me], roles: [role, ...system.filter(r => r.id !== role.id)] };
}

/** Switches a shop to server data. Safe to call on every render: only changes are applied. */
export function connectShop(t: Tenant, ctx: ContextResponse, personName: string, avatar?: string | null) {
  const who = people(ctx, personName, avatar);
  const known = shops.get(t.id);
  if (!known) {
    shopStore.connect(t, { ...EMPTY, ...who, website: ctx.store });
    shops.set(t.id, {
      tenant: t, memberId: ctx.member.id, team: false, permissions: new Set(permissionsOf(ctx)), features: new Set(ctx.effective.features), status: { state: "loading", error: "", loadedAt: 0, syncedAt: 0 },
      loading: null, newest: new Map(), since: null, settings: {},
    });
    return;
  }
  known.tenant = t;
  known.features = new Set(ctx.effective.features);
  if (known.memberId !== ctx.member.id) forget(known, ctx, who);
}

/** Changes whenever everything loaded so far is thrown away. */
export const shopTurn = (t: Tenant) => turns.get(t.id) ?? 0;
const turns = new Map<string, number>();
/** Somebody else signed in on this device: nothing the last person could see stays. */
function forget(s: Shop, ctx: ContextResponse, who: Partial<ShopDb>) {
  turns.set(s.tenant.id, (turns.get(s.tenant.id) ?? 0) + 1);
  Object.assign(s, { memberId: ctx.member.id, team: false, permissions: new Set(permissionsOf(ctx)), status: { state: "loading", error: "", loadedAt: 0, syncedAt: 0 }, loading: null, newest: new Map(), since: null, settings: {} });
  queueMicrotask(() => shopStore.setServer(s.tenant, { ...EMPTY, ...who }));
}

/** A role or name change reaches the screens with the next context refresh. */
export function syncPerson(t: Tenant, ctx: ContextResponse, personName: string, avatar?: string | null) {
  const s = shops.get(t.id);
  if (!s) return;
  const who = people(ctx, personName, avatar);
  const db = shopStore.get(t);
  if (s.team && !ctx.permissions.includes("*") && !ctx.permissions.includes(NEEDS.team)) s.team = false; // no longer theirs to see
  const { me, myRole } = who;
  if (JSON.stringify([db.me, db.myRole]) !== JSON.stringify([me, myRole])) shopStore.setServer(t, { me, myRole });
  if (!s.team && JSON.stringify([db.members, db.roles]) !== JSON.stringify([who.members, who.roles])) shopStore.setServer(t, { members: who.members, roles: who.roles });
  if (ctx.store && JSON.stringify(db.website) !== JSON.stringify(ctx.store)) shopStore.setServer(t, { website: ctx.store });
  if ([...s.permissions].sort().join() !== [...new Set(permissionsOf(ctx))].sort().join()) {
    s.permissions = new Set(permissionsOf(ctx));
    s.since = null;
    void reloadShop(t).catch(() => undefined);
  }
}

// ── loading ──────────────────────────────────────────────────────────────────────
async function products(t: Tenant): Promise<Product[]> {
  const out: Product[] = [];
  let cursor: string | null = null;
  do {
    const page: ProductPage = await shopApi<ProductPage>(t, "GET", `/products?limit=500&archived=all${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    out.push(...page.items.map(toProduct));
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

async function customers(t: Tenant): Promise<Pick<ShopDb, "customers" | "customerGroups">> {
  const groups = shopApi<CustomerGroupView[]>(t, "GET", "/customer-groups");
  const out: Customer[] = [];
  let cursor: string | null = null;
  do {
    const page: CustomerPage = await shopApi<CustomerPage>(t, "GET", `/customers?limit=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    out.push(...page.items.map(c => toCustomer(t.id, c)));
    cursor = page.nextCursor;
  } while (cursor);
  return { customers: out, customerGroups: await groups };
}

type Loaded = Partial<ShopDb> & { wholeTeam?: boolean; serverSettings?: Partial<ShopSettings>; tillPromotions?: ShopPromotion[] };

/** The till's parts in one answer. After the first one only what changed comes, and goes over what is already here. */
async function till(t: Tenant, s: Shop): Promise<Loaded> {
  const since = s.since;
  const b = await shopApi<Bootstrap>(t, "GET", `/pos/bootstrap${since ? `?since=${encodeURIComponent(since)}` : ""}`);
  const now = b.full ? null : shopStore.get(t);
  const customersNow = b.customers.filter(c => !c.archivedAt).map(c => toCustomer(t.id, c));
  const serials = toSerials(t.id, b.stock.serials);
  const batches = b.stock.batches.map(x => toBatch(t.id, x));
  s.since = b.at;
  await raiseReceipts(t.id, b.receipts);
  // who may see the cash drawer loads the sessions with their history; a till needs only the open ones
  const open = s.permissions.has("cash.view") ? {} : toSessions(b.sessions, shopStore.get(t).sessions);
  return {
    ...open,
    ...b.setup, serverSettings: toSettings(b.settings), customerGroups: b.groups, tillPromotions: b.promotions,
    products: now ? mergeById(now.products, b.products.map(toProduct)) : b.products.map(toProduct),
    levels: { ...now?.levels, ...toLevels(t.id, b.stock.levels) },
    batches: (now ? mergeById(now.batches, batches) : batches).filter(x => (x.qty ?? 0) > 0),
    // a serial that was sold or written off since leaves the list
    serials: now ? mergeById(now.serials.filter(x => !b.stock.serials.some(y => y.id === x.id)), serials) : serials,
    customers: now ? mergeById(now.customers.filter(x => !b.customers.some(y => y.id === x.id)), customersNow) : customersNow,
  };
}

/** The longest period the cash page shows. */
const SESSION_DAYS = 90;

async function load(t: Tenant, part: Part): Promise<Loaded> {
  switch (part) {
    case "customers": return customers(t);
    case "settings": return { serverSettings: toSettings(await shopApi<ShopSettingsView>(t, "GET", "/settings")) };
    case "sessions": {
      // every open one, however old, and the history the cash page can show
      const open = await shopApi<SessionPage>(t, "GET", "/register-sessions?status=open&limit=100");
      const since = new Date(Date.now() - SESSION_DAYS * 86_400_000).toISOString();
      const rows: SessionView[] = [];
      let cursor: string | null = null;
      do {
        const page: SessionPage = await shopApi<SessionPage>(t, "GET", `/register-sessions?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        rows.push(...page.items);
        cursor = page.nextCursor;
      } while (cursor && rows[rows.length - 1].openedAt > since);
      return toSessions(mergeById(rows, open.items), shopStore.get(t).sessions);
    }
    case "setup": return shopApi<CatalogueSetup>(t, "GET", "/catalogue/setup");
    case "products": return { products: await products(t) };
    case "stock": {
      const s = await shopApi<StockView>(t, "GET", "/stock");
      return { levels: toLevels(t.id, s.levels), batches: s.batches.map(b => toBatch(t.id, b)), serials: toSerials(t.id, s.serials) };
    }
    case "adjustments": return { adjustments: await shopApi<AdjustmentView[]>(t, "GET", "/stock/adjustments") };
    case "counts": return { counts: await shopApi<CountView[]>(t, "GET", "/stock/counts") };
    case "transfers": return { transfers: await shopApi<TransferView[]>(t, "GET", "/transfers") };
    case "suppliers": return { suppliers: toSuppliers(await shopApi<SupplierView[]>(t, "GET", "/suppliers")) };
    case "delivery": {
      const d = await shopApi<DeliverySetup>(t, "GET", "/delivery");
      knowCouriers(d.couriers);
      return { zones: d.zones, couriers: d.couriers, courierAccounts: toAccounts(d.couriers), blocklist: d.blocklist };
    }
    case "promotions": return { promotions: await shopApi<PromotionView[]>(t, "GET", "/promotions") };
    case "team": {
      const v = await shopApi<StaffView>(t, "GET", "/staff");
      return { members: v.members.map(toMember), roles: v.roles, wholeTeam: true };
    }
    case "hr": return toHr(shopStore.get(t), await shopApi<HrView>(t, "GET", "/hr"));
    case "notices": return toNotices(shopStore.get(t), await shopApi<NoticePage>(t, "GET", "/notices?limit=50"));
    case "purchases": {
      const p = await shopApi<PurchasesView>(t, "GET", "/purchases");
      return { suppliers: toSuppliers(p.suppliers), purchaseOrders: p.orders, grns: p.grns };
    }
  }
}

/** Loads parts again and puts them on screen together. When two loads overlap, the later one wins and both wait for it. */
export async function reloadShop(t: Tenant, parts: Part[] = PARTS): Promise<void> {
  const s = shops.get(t.id);
  if (!s) return;
  const wanted = parts.filter(p => mayLoad(s, p));
  if (!wanted.length) return;
  const asTill = atTill(s) && TILL_PARTS.every(p => parts.includes(p));
  const who = s.memberId;
  const mine: Promise<void> = (async () => {
    const jobs: { parts: Part[]; run: Promise<Loaded> }[] = [
      ...(asTill ? [{ parts: TILL_PARTS.filter(p => wanted.includes(p)), run: till(t, s) }] : []),
      ...wanted.filter(p => !asTill || !TILL_PARTS.includes(p)).map(p => ({ parts: [p], run: load(t, p) })),
    ];
    const got = await Promise.all(jobs.map(j => j.run));
    if (s.memberId !== who) return; // somebody else signed in meanwhile
    // the till's answer holds changes, so it counts even when a single part was loaded again since
    const fresh = got.filter((_, i) => (asTill && i === 0) || jobs[i].parts.some(p => s.newest.get(p) === mine));
    if (fresh.length) show(t, s, Object.assign({}, ...fresh) as Loaded);
  })();
  wanted.forEach(p => s.newest.set(p, mine));
  await mine;
  const newer = new Set(wanted.map(p => s.newest.get(p)!).filter(p => p !== mine));
  if (newer.size) await Promise.all(newer);
}

function show(t: Tenant, s: Shop, { serverSettings, tillPromotions, wholeTeam, ...slices }: Loaded) {
  if (wholeTeam) s.team = true;
  if (tillPromotions || slices.promotions) {
    const now = shopStore.get(t).promotions;
    const all = slices.promotions ?? (s.permissions.has("promotions.view") ? now : []); // others only get what the till may use
    slices.promotions = withTill(all, tillPromotions ?? now.filter(p => p.usedBy && all.some(x => x.id === p.id)).map(p => ({ ...all.find(x => x.id === p.id)!, usedBy: p.usedBy })));
  }
  if (serverSettings) {
    s.settings = serverSettings;
    shopStore.setServerSettings(t, serverSettings);
  }
  if (Object.keys(slices).length) shopStore.setServer(t, slices);
  keepSoon(t, s);
}
export function showSettings(t: Tenant, v: ShopSettingsView) {
  const s = shops.get(t.id);
  if (s) show(t, s, { serverSettings: toSettings(v) });
}

/** After a save: the change is on the server either way, so a failed reload is not a failed save. */
export const refreshAfter = (t: Tenant, parts: Part[]) => reloadShop(t, parts).catch(() => setStatus(shops.get(t.id)!, { loadedAt: 0 }));

/** The HR screens of one month; the others that were opened stay as they are. */
export async function loadHr(t: Tenant, month: string): Promise<void> {
  const s = shops.get(t.id);
  if (!s || !mayLoad(s, "hr")) return;
  const who = s.memberId;
  const v = await shopApi<HrView>(t, "GET", `/hr?month=${month}`);
  if (s.memberId === who) shopStore.setServer(t, toHr(shopStore.get(t), v));
}
/** Older notifications than the ones on screen. */
export async function moreNotices(t: Tenant): Promise<void> {
  const next = shopStore.get(t).noticePage?.next;
  if (!next) return;
  const v = await shopApi<NoticePage>(t, "GET", `/notices?limit=50&cursor=${encodeURIComponent(next)}`);
  shopStore.setServer(t, toNotices(shopStore.get(t), v, true));
}
/** Puts one changed record on screen without loading the whole list. */
export function patchShop(t: Tenant, fn: (db: ShopDb) => Partial<ShopDb>) {
  shopStore.setServer(t, fn(shopStore.get(t)));
  const s = shops.get(t.id);
  if (s) keepSoon(t, s);
}

/** A customer as an answer brought them, with what they owe and their points now. */
export const applyCustomer = (t: Tenant, c: CustomerView | null) => {
  if (c) patchShop(t, d => ({ customers: c.archivedAt ? d.customers.filter(x => x.id !== c.id) : mergeById(d.customers, [toCustomer(t.id, c)]) }));
};
/** Offers a sale used (or gave back, when it is voided): the limits are counted on here until the next load. */
export function countUses(t: Tenant, sale: { promotions?: { id: string; amount: number }[]; customerId?: string | null }, by: 1 | -1 = 1) {
  const used = new Map((sale.promotions ?? []).map(p => [p.id, p.amount]));
  if (!used.size) return;
  patchShop(t, d => ({ promotions: d.promotions.map(p => {
    const amount = used.get(p.id);
    if (amount === undefined) return p;
    const add = (x?: { used: number; given: number }) => ({ used: (x?.used ?? 0) + by, given: (x?.given ?? 0) + by * amount });
    const c = sale.customerId;
    return { ...p, ...add({ used: p.used ?? 0, given: p.given ?? 0 }), month: add(p.month), usedBy: p.usedBy && c ? { ...p.usedBy, [c]: (p.usedBy[c] ?? 0) + by } : p.usedBy };
  }) }));
}

/** The stock a sale, return or void left behind, as the server answered it. */
export const applyStock = (t: Tenant, c: StockChange) => patchShop(t, d => ({
  levels: { ...d.levels, ...toLevels(t.id, c.levels) },
  batches: mergeById(d.batches, c.batches.map(b => toBatch(t.id, b))).filter(b => (b.qty ?? 0) > 0),
}));

// ── the copy on this device ────────────────────────────────────────────────────────
const cacheKey = (s: Shop) => `shop:${s.tenant.id}:${s.memberId}`;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
function keepSoon(t: Tenant, s: Shop) {
  const old = timers.get(t.id);
  if (old) clearTimeout(old);
  timers.set(t.id, setTimeout(() => keep(t, s), 1500));
}
function keep(t: Tenant, s: Shop) {
  if (s.status.state !== "ready" || !s.status.syncedAt) return;
  const db = shopStore.get(t);
  const value: Cached = { slices: Object.fromEntries(CACHED.map(k => [k, db[k]])), settings: s.settings, counted: outboxOf(t.id).rows.map(r => r.id) };
  void writeCache(cacheKey(s), value, s.status.syncedAt);
}
/** Opens the shop from this device. False when it was never opened here. */
async function restore(t: Tenant, s: Shop): Promise<boolean> {
  const kept = await readCache<Cached>(cacheKey(s));
  if (!kept) return false;
  const { slices, settings, counted } = kept.value;
  const later = outboxOf(t.id).rows.filter(r => !counted.includes(r.id));
  s.settings = settings;
  shopStore.setServerSettings(t, settings);
  shopStore.setServer(t, later.reduce<Partial<ShopDb>>((d, r) => takeOff(d, r.taken), slices));
  setStatus(s, { state: "ready", error: "", loadedAt: 0, syncedAt: kept.at });
  return true;
}

export function openShop(t: Tenant): Promise<void> {
  const s = shops.get(t.id);
  if (!s) return Promise.resolve();
  s.loading ??= (async () => {
    if (s.status.state === "error") setStatus(s, { state: "loading", error: "" });
    const who = s.memberId;
    try {
      await readOutbox(t.id);
      const at = Date.now();
      await reloadShop(t);
      if (s.memberId === who) setStatus(s, { state: "ready", error: "", loadedAt: Date.now(), syncedAt: at });
    } catch (e) {
      if (s.memberId !== who) return;
      // data already on screen stays there; without a connection the copy on this device opens
      if (s.status.state !== "ready" && isUnreachable(e) && (await restore(t, s))) return;
      if (s.status.state !== "ready") setStatus(s, { state: "error", error: e instanceof ApiError ? e.message : "Couldn't load the shop's data." });
    } finally {
      s.loading = null;
    }
  })();
  return s.loading;
}

const READY: ShopStatus = { state: "ready", error: "", loadedAt: 0, syncedAt: 0 };
const STALE_MS = 60_000;
const REFRESH_MS = 5 * 60_000;
export const shopStatus = (t: Tenant): ShopStatus => shops.get(t.id)?.status ?? READY;
/** The status alone; useShopData also keeps the data fresh. */
export const useShopStatus = (t: Tenant): ShopStatus => useSyncExternalStore(subscribe, () => shopStatus(t));

/** Loads the shop's data, and again when the person comes back to the tab, opens another page after a minute, every 5 minutes, and when the connection is back. */
export function useShopData(t: Tenant, page: string): ShopStatus {
  const on = shops.has(t.id);
  const status = useSyncExternalStore(subscribe, () => shops.get(t.id)?.status ?? READY);
  useEffect(() => {
    if (!on) return;
    const s = shops.get(t.id)!;
    const check = () => { if (document.visibilityState === "visible" && s.status.state !== "error" && Date.now() - s.status.loadedAt > STALE_MS && (isOnline() || s.status.state === "loading")) void openShop(t); };
    check();
    const id = setInterval(() => { if (isOnline() && s.status.state === "ready") void openShop(t); }, REFRESH_MS);
    const stop = onOnlineChange(() => { if (isOnline()) void openShop(t); });
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => { clearInterval(id); stop(); document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); };
  }, [on, t, page]);
  return on ? status : READY;
}

/** Counters, branches or the plan's usage changed: the shell gets the shop's context again. */
let contextChanged: (() => void) | null = null;
export const onContextChange = (fn: (() => void) | null) => { contextChanged = fn; };
export const reloadContext = () => contextChanged?.();
