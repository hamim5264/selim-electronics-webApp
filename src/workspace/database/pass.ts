// The key that opens rows for half an hour. It lives only in memory: a new page load asks for the password again.
import { useSyncExternalStore } from "react";
import { DATABASE_KEY_HEADER, type RowFilter, type Unlocked } from "@devengine/contracts/database";
import { api, apiBlob, ApiError } from "../../api/client";

type State = { pass: Unlocked | null; asking: boolean; shop: string | null };
let state: State = { pass: null, asking: false, shop: null };
let timer: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>(), waiting = new Set<(ok: boolean) => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach(f => f()); };

export const usePass = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => state);
export const chooseShop = (shop: string | null) => set({ shop });

export function opened(pass: Unlocked) {
  clearTimeout(timer);
  timer = setTimeout(lock, Math.max(0, Date.parse(pass.until) - Date.now()));
  set({ pass, asking: false });
  waiting.forEach(f => f(true));
  waiting.clear();
}
export function lock() {
  clearTimeout(timer);
  set({ pass: null });
}
/** Shows the password dialog. True once it is open. */
export function ask(): Promise<boolean> {
  if (state.pass) return Promise.resolve(true);
  set({ asking: true });
  return new Promise(r => waiting.add(r));
}
export function giveUp() {
  set({ asking: false });
  waiting.forEach(f => f(false));
  waiting.clear();
}

const headers = () => ({ [DATABASE_KEY_HEADER]: state.pass?.key ?? "" });
const watch = (e: unknown): never => {
  if (e instanceof ApiError && (e.details as { reason?: string } | undefined)?.reason === "database_locked") lock();
  throw e;
};
export const dbPost = <T,>(path: string, body: unknown) => api<T>("POST", `/platform/database/${path}`, body, "platform", headers()).catch(watch);
export const dbGet = <T,>(path: string) => api<T>("GET", `/platform/database/${path}`, undefined, "platform", headers()).catch(watch);
export const dbFile = (path: string, body: unknown) => apiBlob(`/platform/database/${path}`, "platform", { body, headers: headers(), timeoutMs: 15 * 60_000 }).catch(watch);

/** What the next table should show first, when a link leads to it. Not in the address: it can be somebody's phone number. */
let next: { table: string; filters?: RowFilter[]; key?: string[] } | null = null;
export const lead = (to: NonNullable<typeof next>) => { next = to; };
export const led = (table: string) => (next?.table === table ? next : null);
export const arrived = () => { next = null; };
