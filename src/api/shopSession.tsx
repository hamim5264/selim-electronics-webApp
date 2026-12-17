// The signed-in shop user (owner or staff) in API mode: who they are, their shops and their
// shop applications. Restored from the refresh cookie on page load; without a connection from what this device
// remembers, so the till still opens. On a registered till the PIN decides who it is instead (./till.ts).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ApplicationInput, ApplicationView } from "@devengine/contracts/applications";
import type { AcceptInput } from "@devengine/contracts/staff";
import { OFFLINE_LIMIT_MS } from "@devengine/core/sales";
import type { AuthResponse, MembershipView, OtpSendResponse, UserView } from "@devengine/contracts/auth";
import { clearCache, readCache, writeCache } from "../data/shop/localDb";
import { api, currentToken, isBusy, isUnreachable, onSignedOut, refresh, remember, setToken } from "./client";
import { isOnline, onOnlineChange } from "./online";
import { leaveSupportMode, startSupportMode, supportSessionId } from "./supportMode";
import { enterTillMode, leaveTillMode, lockTill, tillMembers, tillMode, tillPerson, unlockTill } from "./till";

export type Me = { user: UserView; memberships: MembershipView[]; applications: ApplicationView[] };
/** locked: a till waiting for somebody's PIN */
type Status = "loading" | "signedOut" | "signedIn" | "locked";
const ME = "me";
/** Without a connection the last sign-in counts this long, as long as the till may sell offline. */
const REMEMBER_MS = OFFLINE_LIMIT_MS;

type Ctx = {
  status: Status;
  /** null while signed out, and in support mode (DevEngine staff have no shop account) */
  me: Me | null;
  sendOtp: (phone: string, purpose: "signup" | "reset", via?: "sms" | "email") => Promise<OtpSendResponse>;
  signup: (input: { phone: string; code: string; name: string; email?: string; password: string }) => Promise<Me>;
  login: (identifier: string, password: string) => Promise<Me>;
  /** Joins the shop an invitation link is for; returns the shop's slug. */
  acceptInvitation: (token: string, input: AcceptInput) => Promise<string>;
  resetPassword: (input: { phone: string; code: string; password: string }) => Promise<void>;
  /** On a till: back to the PIN pad. */
  logout: () => Promise<void>;
  /** The shop whose till this browser is right now. */
  till: string | null;
  lock: (slug: string) => Promise<void>;
  unlock: (slug: string, memberId: string, pin: string) => Promise<void>;
  /** Out of the PIN pad: the password page comes back. */
  leaveTill: () => void;
  reload: () => Promise<Me | null>;
  apply: (input: ApplicationInput) => Promise<ApplicationView>;
};

const SessionCtx = createContext<Ctx | null>(null);

export function ShopSessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [me, setMe] = useState<Me | null>(null);

  const [till, setTill] = useState<string | null>(tillMode);

  const show = useCallback((next: Me | null, then: Status) => {
    setMe(next);
    setStatus(then);
  }, []);

  /** Throws when the server is out of reach: the person stays signed in. */
  const load = useCallback(async () => {
    const next = await api<Me>("GET", "/me", undefined, "shop");
    void writeCache(ME, next);
    show(next, "signedIn");
    return next;
  }, [show]);

  const reload = useCallback(async () => {
    try {
      return await load();
    } catch (e) {
      if (!isUnreachable(e) && !isBusy(e)) show(null, tillMode() ? "locked" : "signedOut");
      return null;
    }
  }, [load, show]);

  useEffect(() => {
    onSignedOut("shop", () => show(null, tillMode() ? "locked" : "signedOut"));
    if (supportSessionId) startSupportMode(supportSessionId);
    const slug = supportSessionId ? null : tillMode();
    if (slug) enterTillMode(slug);

    const fromDevice = async () => {
      const kept = await readCache<Me>(ME);
      const known = kept && Date.now() - kept.at < REMEMBER_MS && (!slug || tillPerson(slug)) ? kept.value : null;
      show(known, known ? "signedIn" : slug ? "locked" : "signedOut");
    };
    let again: ReturnType<typeof setTimeout> | undefined;
    const start = async () => {
      clearTimeout(again);
      try {
        if (slug && !currentToken("shop")) {
          await tillMembers(slug); // only to see whether the server is there: a reload asks for the PIN again
          return show(null, "locked");
        }
        if (!(await refresh("shop"))) return show(null, slug ? "locked" : "signedOut");
        if (supportSessionId) setStatus("signedIn");
        else await load();
      } catch (e) {
        if (isBusy(e)) again = setTimeout(() => void start(), Math.min(60, e.retryAfter ?? 5) * 1000);
        if ((isUnreachable(e) || isBusy(e)) && !supportSessionId) await fromDevice();
        else show(null, slug ? "locked" : "signedOut");
      }
    };
    void start();
    // opened from this device's memory: sign in for real as soon as the server is back
    const stop = onOnlineChange(() => { if (isOnline() && !currentToken("shop") && !(tillMode() && !tillPerson(tillMode()!))) void start(); });
    return () => { stop(); clearTimeout(again); onSignedOut("shop", null); };
  }, [load, show]);

  const value = useMemo<Ctx>(() => {
    const signedIn = async (body: AuthResponse) => {
      remember("shop", body);
      leaveTillMode();
      setTill(null);
      const next = await reload();
      if (!next) throw new Error("Signed in, but your account could not be loaded.");
      return next;
    };
    const lock = async (slug: string) => {
      // the full account leaves this browser, its cookie too: while that can't be done the till stays open
      if (!tillMode()) await api<void>("POST", "/auth/logout");
      lockTill(slug);
      setTill(slug);
      show(null, "locked");
    };
    return {
      status,
      me,
      sendOtp: (phone, purpose, via) => api<OtpSendResponse>("POST", "/auth/otp/send", { phone, purpose, via }),
      signup: async input => signedIn(await api<AuthResponse>("POST", "/auth/signup", input)),
      login: async (identifier, password) => signedIn(await api<AuthResponse>("POST", "/auth/login", { identifier, password })),
      acceptInvitation: async (token, input) => {
        const r = await api<AuthResponse & { slug: string }>("POST", `/invitations/${encodeURIComponent(token)}/accept`, input);
        await signedIn(r);
        return r.slug;
      },
      resetPassword: input => api<void>("POST", "/auth/password/reset", input),
      logout: async () => {
        if (supportSessionId) return leaveSupportMode();
        const slug = tillMode();
        if (slug) return lock(slug);
        await api<void>("POST", "/auth/logout").catch(() => undefined);
        setToken("shop", null);
        await clearCache(); // sales that still wait to be sent stay
        show(null, "signedOut");
      },
      till, lock,
      unlock: async (slug, memberId, pin) => {
        await unlockTill(slug, memberId, pin);
        setTill(slug);
        await load();
      },
      leaveTill: () => {
        leaveTillMode();
        setToken("shop", null);
        setTill(null);
        show(null, "signedOut");
      },
      reload,
      apply: async input => {
        const app = await api<ApplicationView>("POST", "/applications", input, "shop");
        await reload();
        return app;
      },
    };
  }, [status, me, till, reload, load, show]);

  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

/** For parts that also show in demo mode, where there is no session: null there. */
export const useShopSessionIfAny = (): Ctx | null => useContext(SessionCtx);

export function useShopSession(): Ctx {
  const ctx = useContext(SessionCtx);
  if (!ctx) throw new Error("useShopSession needs <ShopSessionProvider> (API mode only)");
  return ctx;
}
