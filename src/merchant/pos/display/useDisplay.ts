// The till's side of the customer's screen: opens it on the second monitor when the browser allows, and keeps it fed.
import { useCallback, useEffect, useRef, useState } from "react";
import type { StoreInfo } from "@devengine/contracts/storefront";
import { api } from "../../../api/client";
import { shopConnected } from "../../../data/shop/connected";
import { BASE_PATH } from "../../../router/legacyRoute";
import { DisplaySender, hasChannel, type DisplayState } from "./channel";
import { bannersOf } from "./shown";

type Screens = { screens: { availLeft: number; availTop: number; availWidth: number; availHeight: number; isPrimary: boolean }[]; currentScreen: unknown };
export const displayPath = (slug: string, registerId: string) => `${BASE_PATH}/${slug}/admin/customer-screen?r=${encodeURIComponent(registerId)}`;

/** Chrome and Edge can put the window on the other monitor once the cashier agrees; elsewhere it is dragged there. */
async function place(win: Window): Promise<void> {
  const ask = (window as unknown as { getScreenDetails?: () => Promise<Screens> }).getScreenDetails;
  if (!ask || !(window.screen as unknown as { isExtended?: boolean }).isExtended) return;
  try {
    const s = await ask.call(window);
    const other = s.screens.find(x => x !== s.currentScreen);
    if (!other) return;
    win.moveTo(other.availLeft, other.availTop);
    win.resizeTo(other.availWidth, other.availHeight);
  } catch { /* not allowed: the window stays where it opened */ }
}

/** Remembered, so the screen carries on after the till's page is reloaded. */
const onKey = (slug: string) => `devengine_display_on:${slug}`;

/**
 * `state` is sent whenever it changes, but only while this till has a screen. Pictures of the shop's website are shown
 * when nothing is being sold.
 */
export function useDisplay(slug: string, registerId: string, enabled: boolean, state: Omit<DisplayState, "slides">, hasStore: boolean) {
  const can = enabled && hasChannel();
  const [on, setOn] = useState(() => { try { return can && sessionStorage.getItem(onKey(slug)) === "1"; } catch { return false; } });
  const [slides, setSlides] = useState<string[]>([]);
  const sender = useRef<DisplaySender | null>(null);
  const live = can && on;
  useEffect(() => {
    if (!live) return;
    const s = new DisplaySender(slug, registerId);
    sender.current = s;
    return () => { sender.current = null; s.close(); };
  }, [live, slug, registerId]);
  useEffect(() => {
    if (!live || !shopConnected || !hasStore) return;
    let here = true;
    // without a connection, or with the website off, the logo alone is shown
    api<StoreInfo>("GET", `/store/${encodeURIComponent(slug)}/info`).then(i => { if (here && i.status === "live") setSlides(bannersOf(i.theme)); }, () => undefined);
    return () => { here = false; };
  }, [live, slug, hasStore]);
  const text = JSON.stringify({ ...state, slides });
  useEffect(() => { if (live) sender.current?.send(JSON.parse(text) as DisplayState); }, [live, text, registerId]);
  const open = useCallback((): boolean => {
    const win = window.open(displayPath(slug, registerId), `devengine_display_${registerId}`, "popup,width=1024,height=720");
    if (!win) return false;
    try { sessionStorage.setItem(onKey(slug), "1"); } catch { /* it just won't come back after a reload */ }
    setOn(true);
    void place(win);
    return true;
  }, [slug, registerId]);
  return { can, open };
}
