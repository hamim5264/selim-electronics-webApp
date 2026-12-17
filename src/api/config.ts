// Which features talk to the real backend. Set VITE_API_MODULES (comma-separated) when starting
// Vite, e.g. `npm run dev:connected` sets every module that is on the server. Empty = the prototype (browser data).
// A feature in API mode shows only real data from the server: never the mock seed.

/**
 * "catalogue" covers products, stock and purchases; "sales" the till, sales, returns, cash, customers and the settings
 * they need. Modules that share data connect together: "sales" needs "catalogue".
 */
export type ApiModule = "auth" | "platform" | "catalogue" | "sales";

const raw = String(import.meta.env.VITE_API_MODULES ?? "");
const modules = new Set(raw.split(",").map(s => s.trim()).filter(Boolean));

export const apiOn = (m: ApiModule) => modules.has(m);
export const anyApi = () => modules.size > 0;

/** Same-origin in development (Vite proxies /api to the backend), so refresh cookies just work. */
export const API_BASE = String(import.meta.env.VITE_API_BASE ?? "/api/v1");

/** The address of a shop's website (storefront/), as STORE_URL of the backend has it: `{slug}` is the shop. */
const STORE = String(import.meta.env.VITE_STOREFRONT_URL || "http://localhost:3001/{slug}");
export const storefrontUrl = (slug: string) => STORE.replace("{slug}", encodeURIComponent(slug)).replace(/\/+$/, "");
