// Which shop is this? <shop>.<our domain> and a shop's own domain are one shop each; on a shared host name (localhost)
// the first part of the path says it. The answer goes into the path the pages are drawn from.
import { NextResponse, type NextRequest } from "next/server";
import { LANG_COOKIE, viewKey } from "./lib/view";

const API = process.env.API_URL || "http://127.0.0.1:3000";
const SHARED = new Set((process.env.STORE_PATH_HOSTS ?? "localhost,127.0.0.1").split(",").map(h => h.trim().toLowerCase()).filter(Boolean));
const KNOWN_MS = 60_000, UNKNOWN_MS = 15_000, MOST = 5_000;
const hosts = new Map<string, { shop: string | null; until: number }>();

async function shopOfHost(host: string): Promise<string | null> {
  const kept = hosts.get(host);
  if (kept && kept.until > Date.now()) return kept.shop;
  try {
    const res = await fetch(`${API}/api/v1/store/resolve?host=${encodeURIComponent(host)}`, { headers: process.env.STOREFRONT_KEY ? { "x-storefront-key": process.env.STOREFRONT_KEY } : {}, signal: AbortSignal.timeout(5_000), cache: "no-store" });
    if (!res.ok && res.status !== 404) throw new Error(String(res.status));
    const shop = res.ok ? ((await res.json()) as { slug: string }).slug : null;
    if (hosts.size >= MOST) hosts.clear();
    hosts.set(host, { shop, until: Date.now() + (shop ? KNOWN_MS : UNKNOWN_MS) });
    return shop;
  } catch (e) {
    if (kept?.shop) return kept.shop; // the backend is away for a moment: what it said last still holds
    throw e;
  }
}
const say = (status: number, title: string, text: string) => new NextResponse(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${title}</title><body style="font:16px/1.6 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center"><main><h1 style="font-size:22px">${title}</h1><p style="color:#555">${text}</p></main>`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

export async function proxy(req: NextRequest) {
  // Shops' pages call the API on their own address, so a customer's sign-in cookie belongs to the shop's site. In
  // production the web server in front (Caddy) sends /api/v1 straight to the backend and this never runs.
  if (req.nextUrl.pathname.startsWith("/api/v1/")) return NextResponse.rewrite(new URL(`${req.nextUrl.pathname}${req.nextUrl.search}`, API));
  const url = req.nextUrl.clone(), host = (req.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, ""), shared = SHARED.has(host);
  let parts = url.pathname.split("/").filter(Boolean), shop: string | null;
  if (shared) {
    shop = parts[0]?.toLowerCase() ?? null;
    parts = parts.slice(1);
    if (!shop || !/^[a-z0-9-]{1,60}$/.test(shop)) return say(404, "No shop here", "Open a shop's own address, like /my-shop.");
  } else {
    try { shop = await shopOfHost(host); } catch { return say(503, "Back in a moment", "Please try again in a minute."); }
    if (!shop) return say(404, "No shop here", "No shop uses this address.");
  }
  if (parts[0] === "track" && parts[1]?.length >= 16) { // links from before shops had this website
    url.pathname = `${shared ? `/${shop}` : ""}/order/${parts[1]}`;
    return NextResponse.redirect(url, 308);
  }
  const asked = url.searchParams.get("lang"), kept = req.cookies.get(LANG_COOKIE)?.value;
  const lang = asked === "bn" || asked === "en" ? asked : kept === "bn" || kept === "en" ? kept : /^bn\b/i.test(req.headers.get("accept-language") ?? "") ? "bn" : "en";
  if (parts.length === 1 && parts[0] === "sitemap.xml") parts = ["site-map"]; // Next gives files with that name a meaning of its own
  url.pathname = `/${viewKey(lang, shared)}/${shop}${parts.length ? `/${parts.join("/")}` : ""}`;
  const res = NextResponse.rewrite(url);
  if (asked === lang && kept !== lang) res.cookies.set(LANG_COOKIE, lang, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  return res;
}
export const config = { matcher: ["/api/v1/:path*", "/((?!api/|_next/|favicon\\.ico$).*)"] };
