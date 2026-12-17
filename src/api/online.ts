// Is the server in reach? The till keeps selling when it isn't (docs/phase-H §9.3), so this is decided by real
// answers, not only by the browser's own "online" flag: Wi-Fi can be up while the server or the line is down.
import { useSyncExternalStore } from "react";
import { API_BASE } from "./config";

const PROBE_MS = 10_000;
let online = typeof navigator === "undefined" || navigator.onLine !== false;
let probe: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

export const isOnline = () => online;
/** Called when the connection comes or goes. Returns the way to stop listening. */
export function onOnlineChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Every request reports here: an answer means the server is in reach. */
export function reached(ok: boolean) {
  if (!ok && !probe && typeof window !== "undefined") probe = setInterval(() => void ask(), PROBE_MS);
  if (ok && probe) { clearInterval(probe); probe = null; }
  if (ok === online) return;
  online = ok;
  listeners.forEach(l => l());
}

async function ask() {
  try {
    const res = await fetch(`${API_BASE}/health/live`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (res.ok) reached(true);
  } catch { /* still away */ }
}

if (typeof window !== "undefined") {
  window.addEventListener("offline", () => reached(false));
  window.addEventListener("online", () => void ask());
  if (!online) { online = true; reached(false); } // opened without a connection: start asking
}

export const useOnline = () => useSyncExternalStore(onOnlineChange, isOnline, isOnline);
