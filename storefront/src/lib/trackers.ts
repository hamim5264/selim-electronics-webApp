// The shop's own Facebook Pixel, TikTok Pixel and Google Analytics, when it typed their ids in. They learn what is
// looked at and bought, never who the customer is. A shop that also tells the networks from the server (Conversions API,
// Events API) gives both the same event id, so nothing is counted twice.
import type { AdClick, StoreEventInput } from "@devengine/contracts/growth";
import { newId, type StoreEvent } from "@devengine/storefront-ui/store";

type Fn = ((...a: unknown[]) => void) & { queue?: unknown[][]; callMethod?: (...a: unknown[]) => void; loaded?: boolean; version?: string; push?: unknown };
type Ttq = unknown[] & { methods: string[]; setAndDefer: (t: Record<string, unknown>, m: string) => void; load: (id: string) => void; page: () => void; track: (name: string, props: object, o?: { event_id: string }) => void; _i?: Record<string, unknown>; _t?: Record<string, number>; _o?: Record<string, unknown> };
type W = Window & { ttq?: Ttq; TiktokAnalyticsObject?: string; fbq?: Fn; _fbq?: Fn; dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void };
const load = (src: string) => { const s = document.createElement("script"); s.async = true; s.src = src; document.head.append(s); };

/** TikTok's own start code: calls wait in a list until its script is there. */
function startTiktok(w: W, id: string) {
  w.TiktokAnalyticsObject = "ttq";
  const ttq = [] as unknown as Ttq;
  ttq.methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie"];
  ttq.setAndDefer = (t, m) => { t[m] = (...a: unknown[]) => { (t as unknown as unknown[][]).push([m, ...a]); }; };
  for (const m of ttq.methods) ttq.setAndDefer(ttq as unknown as Record<string, unknown>, m);
  const url = "https://analytics.tiktok.com/i18n/pixel/events.js";
  ttq.load = code => {
    const one = [] as unknown[] & { _u?: string };
    one._u = url;
    ttq._i = { ...ttq._i, [code]: one }; ttq._t = { ...ttq._t, [code]: Date.now() }; ttq._o = { ...ttq._o, [code]: {} };
    load(`${url}?sdkid=${encodeURIComponent(code)}&lib=ttq`);
  };
  w.ttq = ttq;
  ttq.load(id);
}
export function startTrackers(ids: { pixelId: string; ga4Id: string; tiktokId?: string }) {
  const w = window as W;
  if (ids.tiktokId && !w.ttq) startTiktok(w, ids.tiktokId);
  if (ids.pixelId && !w.fbq) {
    const fbq: Fn = (...a) => { if (fbq.callMethod) fbq.callMethod(...a); else fbq.queue!.push(a); };
    Object.assign(fbq, { queue: [], loaded: true, version: "2.0", push: fbq });
    w.fbq = w._fbq = fbq;
    load("https://connect.facebook.net/en_US/fbevents.js");
    fbq("init", ids.pixelId);
  }
  if (ids.ga4Id && !w.gtag) {
    w.dataLayer = [];
    w.gtag = function gtag() { w.dataLayer!.push(arguments); }; // Google's script wants the arguments object itself
    load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids.ga4Id)}`);
    w.gtag("js", new Date());
    w.gtag("config", ids.ga4Id, { send_page_view: false });
  }
}
export function trackPage() {
  const w = window as W;
  w.fbq?.("track", "PageView");
  w.ttq?.page();
  w.gtag?.("event", "page_view", { page_location: location.origin + location.pathname.replace(/\/order\/.+/, "/order") }); // an order's link is a secret
}
const FB = { view_item: "ViewContent", add_to_cart: "AddToCart", begin_checkout: "InitiateCheckout", purchase: "Purchase" } as const;
type How = { shop: string; /** the same is told from the server */ server: boolean; /** when a purchase counts */ purchase: "placed" | "confirmed" };
export function trackEvent(e: StoreEvent, how: How) {
  const w = window as W, value = (e.value ?? 0) / 100, name = FB[e.name], eventId = e.order ?? newId();
  // A shop that counts confirmed orders only hears of a purchase from the server: this browser can't know.
  if (!(name === "Purchase" && how.server && how.purchase === "confirmed")) {
    const kind = e.group ? "product_group" : "product";
    w.fbq?.("track", name, { value, currency: "BDT", ...(e.id ? { content_ids: [e.id], content_type: kind, content_name: e.title } : {}) }, { eventID: eventId });
    w.ttq?.track(name, { value, currency: "BDT", ...(e.id ? { contents: [{ content_id: e.id, content_type: kind, content_name: e.title }] } : {}) }, { event_id: eventId });
  }
  w.gtag?.("event", e.name, { value, currency: "BDT", ...(e.order ? { transaction_id: e.order } : {}), ...(e.id ? { items: [{ item_id: e.id, item_name: e.title }] } : {}) });
  if (!how.server || name === "Purchase") return; // the order itself tells the server about a purchase
  const body: StoreEventInput = { name, eventId, productId: e.id, value: e.value === undefined ? undefined : Math.round(e.value), ...adClick() };
  void fetch(`/api/v1/store/${how.shop}/events`, { method: "POST", credentials: "same-origin", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => undefined);
}

// ── which advert brought them ──
const cookie = (name: string) => document.cookie.split("; ").find(c => c.startsWith(`${name}=`))?.slice(name.length + 1);
const WEEK = 7 * 86_400;
/** The click's own number is only in the first address; the networks' scripts keep it too, when they aren't blocked. */
export function rememberClick() {
  const q = new URLSearchParams(location.search), tt = q.get("ttclid"), fb = q.get("fbclid");
  if (tt && /^[\w.-]{1,500}$/.test(tt)) document.cookie = `ttclid=${tt}; path=/; max-age=${WEEK}; samesite=lax`;
  if (fb && /^[\w.-]{1,250}$/.test(fb) && !cookie("_fbc")?.endsWith(fb)) document.cookie = `_fbc=fb.1.${Date.now()}.${fb}; path=/; max-age=${WEEK}; samesite=lax`;
}
export function adClick(): AdClick {
  return { fbp: cookie("_fbp"), fbc: cookie("_fbc"), ttp: cookie("_ttp"), ttclid: cookie("ttclid"), url: (location.origin + location.pathname.replace(/\/order\/.+/, "/order")).slice(0, 600) };
}
