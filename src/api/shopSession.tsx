// The signed-in shop user (owner or staff) in API mode: who they are, their shops and their
// shop applications. Restored from the refresh cookie on page load.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ApplicationInput, ApplicationView } from "@devengine/contracts/applications";
import type { AuthResponse, MembershipView, OtpSendResponse, UserView } from "@devengine/contracts/auth";
import { api, onSignedOut, refresh, remember, setToken } from "./client";

export type Me = { user: UserView; memberships: MembershipView[]; applications: ApplicationView[] };
type Status = "loading" | "signedOut" | "signedIn";

type Ctx = {
  status: Status;
  me: Me | null;
  sendOtp: (phone: string, purpose: "signup" | "reset") => Promise<OtpSendResponse>;
  signup: (input: { phone: string; code: string; name: string; email?: string; password: string }) => Promise<Me>;
  login: (identifier: string, password: string) => Promise<Me>;
  resetPassword: (input: { phone: string; code: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  reload: () => Promise<Me | null>;
  apply: (input: ApplicationInput) => Promise<ApplicationView>;
};

const SessionCtx = createContext<Ctx | null>(null);

export function ShopSessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [me, setMe] = useState<Me | null>(null);

  const reload = useCallback(async () => {
    try {
      const next = await api<Me>("GET", "/me", undefined, "shop");
      setMe(next);
      setStatus("signedIn");
      return next;
    } catch {
      setMe(null);
      setStatus("signedOut");
      return null;
    }
  }, []);

  useEffect(() => {
    onSignedOut("shop", () => {
      setMe(null);
      setStatus("signedOut");
    });
    void refresh("shop").then(ok => {
      if (ok) void reload();
      else setStatus("signedOut");
    });
    return () => onSignedOut("shop", null);
  }, [reload]);

  const value = useMemo<Ctx>(() => {
    const signedIn = async (body: AuthResponse) => {
      remember("shop", body);
      const next = await reload();
      if (!next) throw new Error("Signed in, but your account could not be loaded.");
      return next;
    };
    return {
      status,
      me,
      sendOtp: (phone, purpose) => api<OtpSendResponse>("POST", "/auth/otp/send", { phone, purpose }),
      signup: async input => signedIn(await api<AuthResponse>("POST", "/auth/signup", input)),
      login: async (identifier, password) => signedIn(await api<AuthResponse>("POST", "/auth/login", { identifier, password })),
      resetPassword: input => api<void>("POST", "/auth/password/reset", input),
      logout: async () => {
        await api<void>("POST", "/auth/logout").catch(() => undefined);
        setToken("shop", null);
        setMe(null);
        setStatus("signedOut");
      },
      reload,
      apply: async input => {
        const app = await api<ApplicationView>("POST", "/applications", input, "shop");
        await reload();
        return app;
      },
    };
  }, [status, me, reload]);

  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useShopSession(): Ctx {
  const ctx = useContext(SessionCtx);
  if (!ctx) throw new Error("useShopSession needs <ShopSessionProvider> (API mode only)");
  return ctx;
}
