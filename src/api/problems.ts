// Tells the server when a screen of the app crashes (API mode), for Super Admin → Settings → Problems. Only the error
// and the kind of page go out: no ids, no names, nothing that was typed. The server cleans it once more.
import { anyApi, API_BASE } from "./config";
import { ApiError } from "./client";

/** "/rahim-electronics/admin/orders/01a2…" → the shop and "/:shop/admin/orders/:id" */
export function pageOf(path: string): { page: string; shop?: string } {
  const parts = path.split("/").filter(Boolean).slice(0, 8).map(p => (/^[a-z-]{1,24}$/i.test(p) ? p : ":id"));
  const raw = path.split("/").filter(Boolean);
  const inShop = raw[1] === "admin" || raw[1] === "login";
  return { page: `/${(inShop ? [":shop", ...parts.slice(1)] : parts).join("/")}`, shop: inShop ? raw[0] : undefined };
}

/** Not a fault of the app: the server already wrote its own errors down, and a connection that drops is nobody's bug. */
const ignored = (e: unknown) =>
  e instanceof ApiError || (e instanceof DOMException && ["AbortError", "TimeoutError", "NotAllowedError"].includes(e.name)) ||
  (e instanceof Error && /dynamically imported module|Importing a module script|Failed to fetch|Load failed|NetworkError|ResizeObserver loop/i.test(e.message));

const told = new Set<string>();
export function reportCrash(e: unknown) {
  if (!anyApi() || !(e instanceof Error) || ignored(e)) return;
  const key = `${e.name}:${e.message}`;
  if (told.has(key) || told.size >= 10) return; // once per visit
  told.add(key);
  const body = JSON.stringify({ name: e.name, message: e.message.slice(0, 1000), stack: (e.stack ?? "").slice(0, 8000), ...pageOf(window.location.pathname) });
  void fetch(`${API_BASE}/problems/screen`, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => undefined);
}

export function watchCrashes() {
  if (!anyApi()) return;
  window.addEventListener("error", e => reportCrash(e.error));
  window.addEventListener("unhandledrejection", e => reportCrash(e.reason));
}
