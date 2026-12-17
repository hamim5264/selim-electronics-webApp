// The signed-in Super Admin (DevEngine staff) in API mode. Sign-in is two steps: email +
// password, then a 6-digit code from an authenticator app (scanned on the first sign-in).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { PlatformAuthResponse, PlatformLoginResponse, PlatformUserView } from "@devengine/contracts/auth";
import { api, onSignedOut, refresh, remember, setToken } from "./client";

type Status = "loading" | "signedOut" | "signedIn";
type Ctx = {
  status: Status;
  user: PlatformUserView | null;
  login: (email: string, password: string) => Promise<PlatformLoginResponse>;
  verify: (ticket: string, code: string) => Promise<PlatformUserView>;
  logout: () => Promise<void>;
  /** after a change of the own name */
  reload: () => Promise<void>;
};

const PlatformCtx = createContext<Ctx | null>(null);

export function PlatformSessionProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<PlatformUserView | null>(null);

  const load = useCallback(async () => {
    try {
      setUser(await api<PlatformUserView>("GET", "/platform/me", undefined, "platform"));
      setStatus("signedIn");
    } catch {
      setUser(null);
      setStatus("signedOut");
    }
  }, []);

  useEffect(() => {
    onSignedOut("platform", () => {
      setUser(null);
      setStatus("signedOut");
    });
    void refresh("platform").catch(() => false).then(ok => {
      if (ok) void load();
      else setStatus("signedOut");
    });
    return () => onSignedOut("platform", null);
  }, [load]);

  const value = useMemo<Ctx>(
    () => ({
      status,
      user,
      login: (email, password) => api<PlatformLoginResponse>("POST", "/platform/auth/login", { email, password }),
      verify: async (ticket, code) => {
        const body = remember("platform", await api<PlatformAuthResponse>("POST", "/platform/auth/totp", { ticket, code }));
        setUser(body.user);
        setStatus("signedIn");
        return body.user;
      },
      reload: load,
      logout: async () => {
        await api<void>("POST", "/platform/auth/logout").catch(() => undefined);
        setToken("platform", null);
        setUser(null);
        setStatus("signedOut");
      },
    }),
    [status, user, load],
  );

  return <PlatformCtx.Provider value={value}>{children}</PlatformCtx.Provider>;
}

export function usePlatformSession(): Ctx {
  const ctx = useContext(PlatformCtx);
  if (!ctx) throw new Error("usePlatformSession needs <PlatformSessionProvider> (API mode only)");
  return ctx;
}
