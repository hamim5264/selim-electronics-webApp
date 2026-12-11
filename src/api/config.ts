// Which features talk to the real backend. Set VITE_API_MODULES (comma-separated) when starting
// Vite, e.g. `npm run dev:connected` sets "auth,platform". Empty = the prototype (browser data).
// A feature in API mode shows only real data from the server: never the mock seed.

export type ApiModule = "auth" | "platform";

const raw = String(import.meta.env.VITE_API_MODULES ?? "");
const modules = new Set(raw.split(",").map(s => s.trim()).filter(Boolean));

export const apiOn = (m: ApiModule) => modules.has(m);
export const anyApi = () => modules.size > 0;

/** Same-origin in development (Vite proxies /api to the backend), so refresh cookies just work. */
export const API_BASE = String(import.meta.env.VITE_API_BASE ?? "/api/v1");
