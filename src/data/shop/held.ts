// Held sales on every counter (pos.hold_resume). With a connection they are on the server: any counter of the branch
// sees them and only one gets each. Without one they stay on this device (the shop's device storage, as before) and
// go up later with the same id, so sending one twice changes nothing.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import type { HeldView, HoldInput } from "@devengine/contracts/held";
import { ApiError, isUnreachable } from "../../api/client";
import { isOnline, onOnlineChange } from "../../api/online";
import type { Tenant } from "../types";
import { actorName, runShop } from "./actions";
import { shopApi, shopConnected } from "./connected";
import { fail, holdTx } from "./core";
import { shopStore, useShop } from "./store";
import type { CartLine, HeldSale } from "./types";
import type { Discount } from "./posMath";

/** What the till puts aside. `total`: what it shows now; it is worked out again when somebody takes the sale. */
export type HoldIn = { id: string; branchId: string; registerId: string; customerId: string | null; lines: CartLine[]; cartDiscount: Discount; note: string; total: number };

const TIMEOUT_MS = 8_000;
const EVERY_MS = 30_000;
const lists = new Map<string, HeldSale[]>();
const listeners = new Set<() => void>();
const NONE: HeldSale[] = [];
const key = (t: Tenant, branchId: string) => `${t.id}|${branchId}`;
const put = (k: string, list: HeldSale[]) => { lists.set(k, list); listeners.forEach(l => l()); };

const fromServer = (h: HeldView): HeldSale => ({
  id: h.id, registerId: h.registerId ?? "", lines: h.cart.lines as CartLine[], cartDiscount: h.cart.cartDiscount, customerId: h.customerId, at: h.at, note: h.label || undefined, by: h.by, branchId: h.branchId, total: h.total, onServer: true, expiresAt: h.expiresAt,
});
const line = (l: CartLine): HoldInput["cart"]["lines"][number] => ({
  key: l.key, productId: l.productId, qty: l.qty, unitPrice: l.unitPrice, discount: { kind: l.discount.kind, value: l.discount.value }, serialIds: l.serialIds?.length ? l.serialIds : undefined, priceListId: l.priceListId, priceOverride: l.priceOverride, listPrice: l.listPrice, pack: l.pack,
});
const isUuid = (id: string) => /^[0-9a-f]{8}-/.test(id);
/** The body of a hold: also for one that waited on this device. */
export const holdBody = (h: HeldSale, t: Pick<Tenant, "registers">, at?: string): HoldInput => {
  const register = t.registers.find(r => r.id === h.registerId);
  return {
    id: h.id, branchId: h.branchId ?? register?.branchId ?? "", registerId: register?.id ?? null, customerId: h.customerId ?? null, label: (h.note ?? "").slice(0, 80),
    cart: { lines: h.lines.map(line), cartDiscount: { kind: h.cartDiscount.kind, value: h.cartDiscount.value } }, total: h.total ?? Math.round(h.lines.reduce((s, l) => s + (l.pack ? l.pack.qty * l.pack.price : l.qty * l.unitPrice), 0)), at,
  };
};

export async function loadHeld(t: Tenant, branchId: string): Promise<void> {
  const rows = await shopApi<HeldView[]>(t, "GET", `/held-sales?branchId=${branchId}`);
  put(key(t, branchId), rows.map(fromServer));
}

/** Trouble on the way, not with the sale: try again later. */
const later = (e: unknown) => !(e instanceof ApiError) || e.unreachable || e.status === 401 || e.status === 429 || e.status >= 500;

/** Puts the sale aside. True when every counter can see it, false when it waits on this device. */
export async function holdSale(t: Tenant, h: HoldIn): Promise<boolean> {
  const here: HeldSale = { ...h, at: new Date().toISOString(), by: actorName(t) };
  const keepHere = (tried = false) => { runShop(t, actorName(t), (d, ctx) => holdTx(d, { ...here, tried }, ctx)); return false; };
  if (!shopConnected || !isOnline()) return keepHere();
  try {
    const v = fromServer(await shopApi<HeldView>(t, "POST", "/held-sales", holdBody(here, t), undefined, TIMEOUT_MS));
    const k = key(t, h.branchId);
    put(k, [v, ...(lists.get(k) ?? []).filter(x => x.id !== v.id)]);
    return true;
  } catch (e) {
    if (isUnreachable(e)) return keepHere(true); // it may have arrived: the same id goes up again later
    throw e;
  }
}

// Sales taken here without a connection that the server may also have: they are removed there as soon as it answers.
const goneKey = (t: Tenant) => `devengine_held_gone_${t.id}`;
const gone = (t: Tenant): string[] => { try { return JSON.parse(localStorage.getItem(goneKey(t)) ?? "[]") as string[]; } catch { return []; } };
const setGone = (t: Tenant, ids: string[]) => { try { if (ids.length) localStorage.setItem(goneKey(t), JSON.stringify(ids)); else localStorage.removeItem(goneKey(t)); } catch { /* no storage */ } };

const dropHere = (t: Tenant, id: string) => shopStore.update(t, d => ({ ...d, held: d.held.filter(x => x.id !== id) }));
/** Being sent right now: taking it must wait for the answer, or it would come back as a second one. */
const going = new Map<string, Promise<unknown>>();

/** Takes a held sale for this counter. On the server only one counter gets it; the others are told who has it. */
export async function takeHeld(t: Tenant, h: HeldSale, registerId: string): Promise<HeldSale> {
  const sending = going.get(h.id);
  if (sending) await sending.catch(() => undefined);
  const register = t.registers.some(r => r.id === registerId) ? registerId : null;
  const here = h.onServer ? undefined : shopStore.get(t).held.find(x => x.id === h.id);
  if (here) {
    if (here.tried) {
      // the server may have it already: then it decides who gets it
      try {
        await shopApi<HeldView>(t, "POST", `/held-sales/${h.id}/take`, { registerId: register }, undefined, TIMEOUT_MS);
      } catch (e) {
        if (isUnreachable(e)) setGone(t, [...gone(t), h.id]);
        else if (!(e instanceof ApiError && e.status === 404)) { dropHere(t, h.id); throw e; }
      }
    }
    dropHere(t, h.id);
    return here;
  }
  try {
    return fromServer(await shopApi<HeldView>(t, "POST", `/held-sales/${h.id}/take`, { registerId: register }, undefined, TIMEOUT_MS));
  } catch (e) {
    if (isUnreachable(e)) return fail("offline", "This sale is on the server. Connect to the internet to take it.");
    throw e;
  } finally {
    if (h.branchId) void loadHeld(t, h.branchId).catch(() => undefined);
  }
}
export async function removeHeld(t: Tenant, h: HeldSale): Promise<void> {
  if (!h.onServer) {
    if (h.tried) setGone(t, [...gone(t), h.id]);
    dropHere(t, h.id);
    return;
  }
  await shopApi<void>(t, "DELETE", `/held-sales/${h.id}`);
  const k = key(t, h.branchId ?? "");
  put(k, (lists.get(k) ?? []).filter(x => x.id !== h.id));
}

/** Sends what waits on this device. One the server refuses stays here, where it can still be resumed. */
export async function uploadHeld(t: Tenant): Promise<number> {
  let sent = 0;
  for (const id of gone(t)) {
    try { await shopApi<void>(t, "DELETE", `/held-sales/${id}`, undefined, undefined, TIMEOUT_MS); } catch (e) { if (later(e)) return 0; }
    setGone(t, gone(t).filter(x => x !== id));
  }
  for (const h of [...shopStore.get(t).held].reverse()) {
    if (going.has(h.id)) continue;
    const id = isUuid(h.id) ? h.id : crypto.randomUUID();
    // held before they had their own long id: the new one is kept first, so a lost answer can't make two
    if (id !== h.id) shopStore.update(t, d => ({ ...d, held: d.held.map(x => (x.id === h.id ? { ...x, id } : x)) }));
    const body = holdBody({ ...h, id }, t, h.at);
    if (!body.branchId) continue;
    const job = shopApi<HeldView>(t, "POST", "/held-sales", body, undefined, TIMEOUT_MS);
    going.set(id, job);
    try {
      await job;
      dropHere(t, id);
      sent++;
    } catch (e) {
      if (later(e)) {
        shopStore.update(t, d => ({ ...d, held: d.held.map(x => (x.id === id ? { ...x, tried: true } : x)) }));
        break;
      }
      // already there under somebody else's name (a shared till): the server has it
      if ((e as ApiError).code === "version_conflict") { dropHere(t, id); sent++; }
    } finally {
      going.delete(id);
    }
  }
  return sent;
}

/** The held sales of this branch, newest first: the server's and the ones waiting here. Keeps both moving while the till is open. */
export function useHeld(t: Tenant, branchId: string, on: boolean): { list: HeldSale[]; reload: () => Promise<void> } {
  const k = key(t, branchId);
  const server = useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, () => lists.get(k) ?? NONE);
  const here = useShop(d => d.held);
  const live = shopConnected && on;
  const reload = useCallback(async () => {
    if (!live || !isOnline()) return;
    await uploadHeld(t);
    await loadHeld(t, branchId);
  }, [live, t, branchId]);
  useEffect(() => {
    if (!live) return;
    const go = () => { if (document.visibilityState === "visible") void reload().catch(() => undefined); };
    go();
    const id = setInterval(go, EVERY_MS);
    const stop = onOnlineChange(go);
    document.addEventListener("visibilitychange", go);
    return () => { clearInterval(id); stop(); document.removeEventListener("visibilitychange", go); };
  }, [live, reload]);
  const list = useMemo(() => {
    const local = shopConnected ? here.filter(h => !h.branchId || h.branchId === branchId) : here;
    return [...local, ...(live ? server.filter(h => !local.some(x => x.id === h.id)) : [])].sort((a, b) => b.at.localeCompare(a.at));
  }, [here, server, live, branchId]);
  return { list, reload };
}
