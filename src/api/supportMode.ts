// DevEngine support inside a shop (API mode). Super Admin opens the shop in a new tab with the
// support session's id in the address; this tab then uses short support tokens, fetched with the
// staff member's own Super Admin sign-in, instead of a shop user's session. Closing the tab ends it here.
import type { SupportToken } from "@devengine/contracts/access";
import { api, isUnreachable, setRefresher, setToken } from "./client";

const KEY = "devengine_support_session";
const HASH = "#support=";

export const supportUrl = (slug: string, sessionId: string) => `/${slug}/admin/dashboard${HASH}${sessionId}`;

/** The support session this tab works in, if any (read once, when the app starts). */
export const supportSessionId: string | null = (() => {
  if (typeof window === "undefined") return null;
  const { hash, pathname, search } = window.location;
  if (hash.startsWith(HASH)) {
    sessionStorage.setItem(KEY, hash.slice(HASH.length));
    window.history.replaceState(window.history.state, "", pathname + search);
  }
  return sessionStorage.getItem(KEY);
})();

/** Makes shop requests use support tokens; a 401 fetches a new one while the session lasts. */
export function startSupportMode(id: string): void {
  setRefresher("shop", async () => {
    try {
      const t = await api<SupportToken>("POST", `/platform/support-sessions/${encodeURIComponent(id)}/token`, {}, "platform");
      setToken("shop", t.accessToken);
      return true;
    } catch (e) {
      if (isUnreachable(e)) throw e;
      return false;
    }
  });
}

/** Leaves the shop: the tab forgets the session and goes back to Super Admin. */
export function leaveSupportMode(): void {
  sessionStorage.removeItem(KEY);
  window.location.assign("/workspace/shops");
}
