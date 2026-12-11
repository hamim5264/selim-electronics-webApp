// Storefront context: the shop's live data, the theme being shown (published, or the editor's draft), the cart
// (localStorage per shop), the signed-in customer (per shop) and navigation inside the store.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { mockNow, mockStore } from "../data/mock/store";
import { runShop } from "../data/shop/actions";
import { shopStore } from "../data/shop/store";
import { storePrice, validateCart, type CartItem, type CartLineView } from "../data/shop/storefront";
import { lookOf } from "../data/shop/themes";
import type { ShopDb, ThemeDoc } from "../data/shop/types";
import type { Tenant } from "../data/types";

export type StoreCtx = {
  tenant: Tenant; slug: string; db: ShopDb; theme: ThemeDoc;
  /** the editor's preview: links do nothing, nothing is written */ preview: boolean;
  go: (path: string) => void; href: (path: string) => string;
  cart: CartItem[]; cartLines: CartLineView[]; cartCount: number;
  addToCart: (productId: string, qty?: number) => void; setQty: (productId: string, qty: number) => void; clearCart: () => void;
  cartOpen: boolean; setCartOpen: (v: boolean) => void;
  session: string | null; setSession: (phone: string | null) => void;
  run: <T extends ShopDb | { db: ShopDb }>(fn: (db: ShopDb, ctx: { now: Date; by: string }) => T) => T;
};
const Ctx = createContext<StoreCtx | null>(null);
export function useStore(): StoreCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore outside the storefront");
  return v;
}

const cartKey = (t: string) => `devengine_cart_${t}`;
const sessionKey = (t: string) => `devengine_store_session_${t}`;
const read = <T,>(k: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? "") as T; } catch { return fallback; } };

export function useShopDb(tenant: Tenant): ShopDb {
  return useSyncExternalStore(l => shopStore.subscribe(tenant, l), () => shopStore.get(tenant), () => shopStore.get(tenant));
}

export function StoreProvider({ slug, theme, preview = false, onNavigate, children }: { slug: string; theme?: ThemeDoc; preview?: boolean; onNavigate?: (path: string) => void; children: React.ReactNode }) {
  const tenant = useMemo(() => mockStore.tenantBySlug(slug), [slug]);
  const db = useShopDb(tenant);
  const [cart, setCart] = useState<CartItem[]>(() => (preview ? [] : read(cartKey(tenant.id), [])));
  const [session, setSessionState] = useState<string | null>(() => (preview ? null : read(sessionKey(tenant.id), null)));
  const [cartOpen, setCartOpen] = useState(false);
  useEffect(() => { if (!preview) localStorage.setItem(cartKey(tenant.id), JSON.stringify(cart)); }, [cart, preview, tenant.id]);
  const setSession = useCallback((p: string | null) => { setSessionState(p); if (p) localStorage.setItem(sessionKey(tenant.id), JSON.stringify(p)); else localStorage.removeItem(sessionKey(tenant.id)); }, [tenant.id]);
  const cartLines = useMemo(() => validateCart(db, cart, mockNow()), [db, cart]);
  const value = useMemo<StoreCtx>(() => ({
    tenant, slug, db, theme: theme ?? db.store.published ?? db.store.draft, preview,
    href: path => `/${slug}${path ? `/${path}` : ""}`,
    go: path => { if (preview) return; onNavigate?.(`/${slug}${path ? `/${path}` : ""}`); window.scrollTo({ top: 0 }); },
    cart, cartLines, cartCount: cart.reduce((t, c) => t + c.qty, 0),
    addToCart: (productId, qty = 1) => {
      if (preview) return;
      const p = db.products.find(x => x.id === productId);
      if (!p) return;
      setCart(c => (c.some(x => x.productId === productId) ? c.map(x => (x.productId === productId ? { ...x, qty: x.qty + qty, price: storePrice(db, p) } : x)) : [...c, { productId, qty, price: storePrice(db, p) }]));
      setCartOpen(true);
    },
    setQty: (productId, qty) => setCart(c => (qty <= 0 ? c.filter(x => x.productId !== productId) : c.map(x => (x.productId === productId ? { ...x, qty } : x)))),
    clearCart: () => setCart([]),
    cartOpen, setCartOpen, session, setSession,
    run: fn => (preview ? fn(db, { now: mockNow(), by: "preview" }) : runShop(tenant, "storefront", fn)),
  }), [tenant, slug, db, theme, preview, onNavigate, cart, cartLines, cartOpen, session, setSession]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const FONTS = {
  sans: "var(--font-inter), 'Noto Sans Bengali', sans-serif",
  serif: "Georgia, 'Iowan Old Style', 'Noto Serif Bengali', 'Noto Sans Bengali', serif",
  rounded: "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Noto Sans Bengali', system-ui, sans-serif",
};
/** The look as data attributes on the store's root (index.css draws cards, buttons and the header from them). */
export function themeAttrs(t: ThemeDoc) {
  const l = lookOf(t);
  return { "data-sf-card": l.card, "data-sf-btn": l.button, "data-sf-header": l.header };
}
const lum = (hex: string) => {
  const h = hex.replace("#", ""); const n = h.length === 3 ? h.split("").map(x => x + x).join("") : h.slice(0, 6);
  return [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
};
const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** The accent darkened (or lightened on dark backgrounds) until text in it reaches WCAG AA (4.5:1) on the store background. */
export function accentInk(accent: string, bg: string): string {
  if (!/^#[0-9a-f]{3,8}$/i.test(accent) || !/^#[0-9a-f]{3,8}$/i.test(bg)) return accent;
  const dark = lum(bg) > 0.4;
  const n = accent.length === 4 ? "#" + accent.slice(1).split("").map(x => x + x).join("") : accent.slice(0, 7);
  const rgb = [1, 3, 5].map(i => parseInt(n.slice(i, i + 2), 16));
  for (let k = 0; k <= 1.0001; k += 0.05) {
    const c = "#" + rgb.map(v => Math.round(dark ? v * (1 - k) : v + (255 - v) * k).toString(16).padStart(2, "0")).join("");
    if (ratio(c, bg) >= 4.5) return c;
  }
  return dark ? "#000000" : "#ffffff";
}
/** CSS variables for the theme tokens (used as bg-[var(--sf-primary)] etc.). */
export function themeVars(t: ThemeDoc): React.CSSProperties {
  return {
    ["--sf-font" as string]: FONTS[lookOf(t).font],
    ["--sf-primary" as string]: t.tokens.primary, ["--sf-accent" as string]: t.tokens.accent, ["--sf-accent-ink" as string]: accentInk(t.tokens.accent, t.tokens.bg), ["--sf-bg" as string]: t.tokens.bg,
    ["--sf-text" as string]: t.tokens.text, ["--sf-radius" as string]: `${t.tokens.radius}px`, fontSize: `${16 * t.tokens.fontScale}px`,
    background: t.tokens.bg, color: t.tokens.text,
  };
}
