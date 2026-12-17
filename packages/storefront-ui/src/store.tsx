"use client";
// What every part of a store can reach: the shop, the cart (kept on this device), the customer who is signed in, and
// how to move between pages. Where data comes from is the StoreClient's business.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { CartLine, PublicProduct, StoreAccount, StoreInfo } from "@devengine/contracts/storefront";
import { MAX_QTY, checkCartLine, type CartIssue, type CartItem, type SectionInstance } from "@devengine/core/storefront";
import { sayError, type StoreClient } from "./client";
import { useLocale } from "./locale";

export type CartView = { item: CartItem; product: CartLine["product"]; unitPrice: number; qty: number; max: number; issue: CartIssue | null };
export type LinkProps = { href: string; className?: string; children: React.ReactNode; onClick?: () => void };
export type StoreNav = { /** inside the store ("p/fan") → an address */ href: (path: string) => string; go: (path: string) => void; /** the app's own link, if it has a better one than <a> */ Link?: React.ComponentType<LinkProps> };
/** Told to the shop's own Pixel or Analytics, when it has them. Never who the customer is. */
export type StoreEvent = { name: "view_item" | "add_to_cart" | "begin_checkout" | "purchase"; id?: string; title?: string; /** paisa */ value?: number; order?: string; /** sizes or colours to choose from: not one thing to buy yet */ group?: boolean };
type Note = { id: number; kind: "success" | "error" | "info"; text: string };

export type StoreCtx = StoreNav & {
  info: StoreInfo; client: StoreClient; /** the editor's preview: links do nothing, nothing is written */ preview: boolean;
  cart: CartItem[]; cartCount: number; /** checked against today's price and stock; null = not yet */ lines: CartView[] | null; /** why they couldn't be checked */ cartError: string; needLines: () => void; recheck: () => void;
  addToCart: (p: { id: string; price: number; title?: string }, qty?: number) => void; setQty: (productId: string, qty: number) => void; clearCart: () => void; /** false until the cart of this device is read */ cartReady: boolean;
  cartOpen: boolean; setCartOpen: (v: boolean) => void;
  /** undefined = not known yet, null = nobody */ account: StoreAccount | null | undefined; loadAccount: () => Promise<void>; signOut: () => Promise<void>; wish: (p: PublicProduct, on: boolean) => Promise<void>;
  notify: (text: string, kind?: Note["kind"]) => void; notes: Note[]; fail: (e: unknown) => void;
  event: (e: StoreEvent) => void;
  /** what the visitor pressed "ask about this" on */ asking: string; setAsking: (about: string) => void; /** the editor's preview: what an unfilled section could look like */ samples?: SampleOf;
};
export type SampleOf = (s: SectionInstance) => Record<string, unknown> | null;
const Ctx = createContext<StoreCtx | null>(null);
export function useStore(): StoreCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStore outside the store");
  return v;
}

export const keep = {
  read: <T,>(k: string, fallback: T): T => { try { return (JSON.parse(localStorage.getItem(k) ?? "") as T) ?? fallback; } catch { return fallback; } },
  write: (k: string, v: unknown) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: it lasts as long as the page */ } },
};
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); // http on a local network has no randomUUID
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + x.toString(16).padStart(2, "0")).join("");
}
const isItem = (x: unknown): x is CartItem => { const i = x as CartItem; return !!i && typeof i.productId === "string" && Number.isInteger(i.qty) && i.qty > 0 && Number.isFinite(i.price); };

type Props = { info: StoreInfo; client: StoreClient; nav: StoreNav; preview?: boolean; /** one shop's things on this device: carts of two shops on one address never mix */ scope?: string; onEvent?: (e: StoreEvent) => void; samples?: SampleOf; children: React.ReactNode };
export function StoreProvider({ info, client, nav, preview = false, scope, onEvent, samples, children }: Props) {
  const { bn } = useLocale();
  const me = scope ?? info.slug, cartKey = `devengine_cart_${me}`, knownKey = `devengine_store_in_${me}`;
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartReady, setReady] = useState(false);
  const [checked, setChecked] = useState<CartLine[] | null>(null);
  const [wanted, setWanted] = useState(0);
  const [cartError, setCartError] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [asking, setAsking] = useState("");
  const [account, setAccount] = useState<StoreAccount | null | undefined>(undefined);
  const [notes, setNotes] = useState<Note[]>([]);
  const bnNow = useRef(bn); bnNow.current = bn;

  const notify = useCallback((text: string, kind: Note["kind"] = "success") => {
    const id = Date.now() + Math.random();
    setNotes(n => [...n.slice(-2), { id, kind, text }]);
    setTimeout(() => setNotes(n => n.filter(x => x.id !== id)), kind === "error" ? 6000 : 4000);
  }, []);
  const fail = useCallback((e: unknown) => notify(sayError(e, bnNow.current), "error"), [notify]);

  // The cart is read after the first paint, because the server that drew the page doesn't know it.
  useEffect(() => {
    if (preview) { setReady(true); return; }
    const load = () => { const v = keep.read<unknown>(cartKey, []); setCart(Array.isArray(v) ? v.filter(isItem).slice(0, 50) : []); };
    load(); setReady(true);
    const other = (e: StorageEvent) => { if (e.key === cartKey) load(); };
    window.addEventListener("storage", other);
    return () => window.removeEventListener("storage", other);
  }, [preview, cartKey]);
  const change = useCallback((f: (c: CartItem[]) => CartItem[]) => setCart(c => { const next = f(c); if (!preview) keep.write(cartKey, next.length ? next : null); return next; }), [preview, cartKey]);

  // Prices and stock are asked for only where the cart is looked at.
  const ids = cart.map(c => `${c.productId}:${c.qty}`).join();
  useEffect(() => {
    if (!wanted || preview) return;
    if (!cart.length) { setChecked([]); return; }
    let live = true;
    const t = setTimeout(() => client.cart(cart).then(l => { if (live) { setChecked(l); setCartError(""); } }, (e: unknown) => { if (live) setCartError(sayError(e, bnNow.current)); }), checked ? 300 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [ids, wanted, client, preview]); // eslint-disable-line react-hooks/exhaustive-deps
  const needLines = useCallback(() => setWanted(w => w || 1), []);
  const recheck = useCallback(() => setWanted(w => w + 1), []);
  const lines = useMemo<CartView[] | null>(() => {
    if (!cart.length) return [];
    if (!checked) return null;
    const out = cart.map(item => {
      const l = checked.find(x => x.productId === item.productId);
      return l && { item, product: l.product, ...checkCartLine(item, l.product ? { price: l.unitPrice, free: l.max } : null) };
    });
    return out.every(Boolean) ? (out as CartView[]) : null;
  }, [cart, checked]);

  const loadAccount = useCallback(async () => {
    const a = await client.account();
    setAccount(a); keep.write(knownKey, a ? 1 : null);
  }, [client, knownKey]);
  // Only a device that signed in before asks who is here.
  useEffect(() => {
    if (preview || !info.settings.accounts || !keep.read(knownKey, 0)) { setAccount(null); return; }
    loadAccount().catch(() => setAccount(null));
  }, [preview, info.settings.accounts, knownKey, loadAccount]);
  const signOut = useCallback(async () => { await client.logout(); setAccount(null); keep.write(knownKey, null); }, [client, knownKey]);
  const wish = useCallback(async (p: PublicProduct, on: boolean) => {
    await client.wish(p.id, on);
    setAccount(a => a && { ...a, wishlist: on ? [p, ...a.wishlist.filter(x => x.id !== p.id)] : a.wishlist.filter(x => x.id !== p.id) });
  }, [client]);

  const event = useCallback((e: StoreEvent) => { if (!preview) try { onEvent?.(e); } catch { /* a blocked tracker never stops a sale */ } }, [preview, onEvent]);
  const value = useMemo<StoreCtx>(() => ({
    info, client, preview, href: nav.href, Link: preview ? undefined : nav.Link, go: p => { if (!preview) nav.go(p); },
    cart, cartCount: cart.reduce((t, c) => t + c.qty, 0), cartReady, lines, cartError, needLines, recheck,
    addToCart: (p, qty = 1) => {
      if (preview) return;
      change(c => (c.some(x => x.productId === p.id) ? c.map(x => (x.productId === p.id ? { ...x, qty: Math.min(MAX_QTY, x.qty + qty), price: p.price } : x)) : [...c, { productId: p.id, qty, price: p.price }]));
      event({ name: "add_to_cart", id: p.id, title: p.title, value: p.price * qty });
      needLines(); setCartOpen(true);
    },
    setQty: (productId, qty) => change(c => (qty <= 0 ? c.filter(x => x.productId !== productId) : c.map(x => (x.productId === productId ? { ...x, qty } : x)))),
    clearCart: () => change(() => []), cartOpen, setCartOpen: v => { if (v) needLines(); setCartOpen(v); },
    account, loadAccount, signOut, wish, notify, notes, fail, event, asking, setAsking, samples,
  }), [info, client, preview, nav, cart, cartReady, lines, cartError, needLines, recheck, change, cartOpen, account, loadAccount, signOut, wish, notify, notes, fail, event, asking, samples]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
