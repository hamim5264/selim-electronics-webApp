// What the platform is called and how it looks, as Super Admin set it (Settings → Branding). The last known name and
// logos stay in the browser, so a page doesn't open with the old ones first. Texts in the code are written with
// "DevEngine" and pass through say(); tr() and t() do that by themselves.
import { useSyncExternalStore } from "react";
import type { BrandView } from "@devengine/contracts/pictures";
import { DEFAULT_PLATFORM_NAME, brandText, shortName } from "@devengine/core/platform/brand";
import { apiOn } from "./api/config";

const KEY = "devengine_brand_v1";
const PLAIN: BrandView = { name: DEFAULT_PLATFORM_NAME, logo: null, logoDark: null, icon: null };
const listeners = new Set<() => void>();
let view: BrandView = load();
/** the open shop's own tab icon comes before ours */
let shopIcon: string | null = null;

function load(): BrandView {
  if (!apiOn("platform")) return PLAIN;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as BrandView | null;
    return v?.name ? { ...PLAIN, ...v } : PLAIN;
  } catch {
    return PLAIN;
  }
}

export const brand = {
  get name() { return view.name; },
  /** without "POS", for sentences */
  get short() { return shortName(view.name); },
  get logo() { return view.logo; },
  get logoDark() { return view.logoDark; },
  get icon() { return view.icon; },
};
export const say = (text: string): string => brandText(text, view.name);

/** Where this is running, for addresses shown as an example. */
export const siteHost = typeof window === "undefined" ? "" : window.location.host;

export function setBrand(next: BrandView) {
  if (JSON.stringify(next) === JSON.stringify(view)) return;
  view = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private window */ }
  showIcon();
  listeners.forEach(l => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l); };
/** Draws the component again when the name or a logo changes. */
export const useBrand = (): BrandView => useSyncExternalStore(subscribe, () => view);

let plainIcons: { el: HTMLLinkElement; href: string; type: string }[] | null = null;
function showIcon() {
  if (typeof document === "undefined") return;
  plainIcons ??= [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')].map(el => ({ el, href: el.href, type: el.type }));
  const own = shopIcon ?? view.icon;
  if (own && !plainIcons.length) {
    const el = document.head.appendChild(Object.assign(document.createElement("link"), { rel: "icon" }));
    plainIcons = [{ el, href: "data:,", type: "" }];
  }
  for (const p of plainIcons) {
    p.el.href = own ?? p.href;
    if (own) p.el.type = "image/png"; else if (p.type) p.el.type = p.type; else p.el.removeAttribute("type");
  }
}
/** null: the platform's own icon again. */
export function setShopIcon(url: string | null) {
  if (url === shopIcon) return;
  shopIcon = url;
  showIcon();
}
if (view.icon) showIcon();
