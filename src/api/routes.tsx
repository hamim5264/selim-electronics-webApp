// API-mode screens for App.tsx: sign-in, sign-up and the shop gate, each bound to the session.
import { lazy, useEffect, useState } from "react";
import { ApiError } from "./client";
import { lastShop } from "./installApp";
import { useShopSession, type Me } from "./shopSession";

const TenantWorkspaceSignInV2 = lazy(() => import("../marketing/auth").then(m => ({ default: m.TenantWorkspaceSignInV2 })));
const ConnectedSignup = lazy(() => import("../marketing/connected").then(m => ({ default: m.ConnectedSignup })));
const InvitePage = lazy(() => import("../marketing/InvitePage"));
const ConnectedPasswordReset = lazy(() => import("../marketing/connected").then(m => ({ default: m.ConnectedPasswordReset })));

/** Where a signed-in person goes: the shop they asked for, else their first shop, else their application. */
export function destination(me: Me, wanted?: string): string {
  const shop = me.memberships.find(m => m.slug === wanted) ?? me.memberships[0];
  return shop ? `/${shop.slug}/admin/dashboard` : "/signup";
}

export function ConnectedSignInRoute({ tenant, navigate }: { tenant: string; navigate: (path: string) => void }) {
  const session = useShopSession();
  const [reset, setReset] = useState(false);
  // the installed app starts here: somebody who is signed in goes straight to their shop
  const { status, me } = session;
  useEffect(() => {
    if (status === "signedIn" && me && new URLSearchParams(window.location.search).has("app")) navigate(destination(me, lastShop()));
  }, [status, me]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <TenantWorkspaceSignInV2
        tenant={tenant}
        onSuccess={() => undefined}
        onBack={() => navigate("/")}
        onRegister={() => navigate("/signup")}
        onForgot={() => setReset(true)}
        onSignIn={async (identifier, password) => {
          try {
            const me = await session.login(identifier, password);
            navigate(destination(me, tenant));
          } catch (e) {
            throw new Error(e instanceof ApiError ? e.message : "Sign-in failed. Try again.");
          }
        }}
      />
      {reset && <ConnectedPasswordReset open onClose={() => setReset(false)} />}
    </>
  );
}

export function ConnectedInviteRoute({ token, navigate }: { token: string; navigate: (path: string) => void }) {
  const [reset, setReset] = useState(false);
  return (
    <>
      <InvitePage key={token} token={token} onHome={() => navigate("/")} onSignIn={slug => navigate(`/${slug}/login`)} onOpenShop={slug => navigate(`/${slug}/admin/dashboard`)} onForgot={() => setReset(true)} />
      {reset && <ConnectedPasswordReset open onClose={() => setReset(false)} />}
    </>
  );
}

export function ConnectedSignupRoute({ navigate }: { navigate: (path: string) => void }) {
  const plan = new URLSearchParams(window.location.search).get("plan") ?? undefined;
  return <ConnectedSignup initialPlan={plan} onBack={() => navigate("/")} onSignIn={() => navigate("/signin")} onOpenShop={slug => navigate(`/${slug}/admin/dashboard`)} />;
}

/** Render-prop access to sign-out, for screens App.tsx renders outside a session hook. */
export function WithShopSignOut({ children }: { children: (signOut: () => Promise<void>) => React.ReactNode }) {
  const session = useShopSession();
  return <>{children(session.logout)}</>;
}
