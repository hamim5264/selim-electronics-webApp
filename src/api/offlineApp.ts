// Registers public/sw.js, so a connected till that is reloaded without a connection still opens. Only in the built
// app: the dev server's files change all the time.
import { useSyncExternalStore } from "react";
import { apiOn } from "./config";

const CACHE = "devengine-app-v1"; // as in public/sw.js

let newer = false;
const listeners = new Set<() => void>();
/** A newer version of the app is on the server than the one on screen. */
export const useNewVersion = (): boolean => useSyncExternalStore(l => { listeners.add(l); return () => void listeners.delete(l); }, () => newer);

/** `mine`: the files this page was built from that it has loaded. Built files have their content's hash in the name. */
export const isNewer = (mine: string[], now: string[]): boolean => mine.length > 0 && !mine.every(f => now.includes(f));

const LOOK_MS = 30 * 60_000;
/** Looks when the app comes back to the front and every half hour. */
function watchVersion(base: string, worker: ServiceWorkerRegistration) {
  const mine = [...document.querySelectorAll<HTMLScriptElement>("script[type=module][src]")].map(s => s.src).filter(s => s.startsWith(`${base}assets/`)).map(s => s.slice(base.length));
  let last = Date.now();
  const look = async () => {
    if (newer || document.hidden || !navigator.onLine || Date.now() - last < 60_000) return;
    last = Date.now();
    try {
      void worker.update().catch(() => undefined);
      const res = await fetch(`${base}build-files.json`, { cache: "no-store" });
      if (res.ok && isNewer(mine, (await res.json()) as string[])) { newer = true; listeners.forEach(l => l()); }
    } catch { /* no connection: next time */ }
  };
  document.addEventListener("visibilitychange", () => void look());
  setInterval(() => void look(), LOOK_MS);
}

export function keepAppOffline() {
  if (!import.meta.env.PROD || !apiOn("sales") || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => void (async () => {
    try {
      const base = new URL(import.meta.env.BASE_URL, location.origin).href;
      watchVersion(base, await navigator.serviceWorker.register(`${base}sw.js`, { scope: base }));
      const cache = await caches.open(CACHE);
      const keep = async (url: string) => { if (!(await cache.match(url, { ignoreVary: true }))) await cache.add(url).catch(() => undefined); };
      await keep(base);
      // every file this page has loaded and will load: the first ones came before the worker did
      new PerformanceObserver(list => {
        for (const { name } of list.getEntries()) if (name.startsWith(`${base}assets/`)) void keep(name);
      }).observe({ type: "resource", buffered: true });
      // files of older versions aren't asked for any more
      const res = await fetch(`${base}build-files.json`, { cache: "no-store" });
      if (!res.ok) return;
      const now = new Set(((await res.json()) as string[]).map(f => base + f));
      for (const r of await cache.keys()) if (r.url.startsWith(`${base}assets/`) && !now.has(r.url)) await cache.delete(r);
    } catch { /* no worker here, or no connection: the app works as before */ }
  })());
}
