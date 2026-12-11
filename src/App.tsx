import { LocaleProvider } from "./i18n";
import { ConfirmProvider } from "./ui/Confirm";
import { ToastProvider } from "./ui/Toast";
import { AuditCategory, AuditEntry, PlatformState, clearPlatformState, loadPlatformState, savePlatformState } from "./platform/platformState";
import { BASE_PATH, DEFAULT_TENANT, RouteState, getAppPath, readRoute, setPageMetadata } from "./router/legacyRoute";
import { GuestAppConfig } from "./marketing/brand";
import { Fragment, Suspense, lazy, useEffect, useState } from "react";
import { apiOn } from "./api/config";
import { ShopSessionProvider } from "./api/shopSession";
import { PlatformSessionProvider } from "./api/platformSession";
import { ConnectedSignInRoute, ConnectedSignupRoute, WithShopSignOut } from "./api/routes";

// Code-split the three big surfaces so the marketing site stays light.
const MerchantShell = lazy(() => import("./merchant/shell/MerchantShell"));
const ConnectedShop = lazy(() => import("./merchant/shell/ConnectedShop"));
const WorkspaceApp = lazy(() => import("./workspace/WorkspaceApp"));
const StatementPage = lazy(() => import("./storefront/StatementPage"));
const StorefrontApp = lazy(() => import("./storefront/StorefrontApp"));
// The marketing pages load on their own too, so a shop's storefront visitors don't download them.
const LandingPage = lazy(() => import("./marketing/LandingPage").then(m => ({ default: m.LandingPage })));
const PublicInfoPage = lazy(() => import("./marketing/LandingPage").then(m => ({ default: m.PublicInfoPage })));
const PasswordRecoveryFlow = lazy(() => import("./marketing/PasswordRecoveryFlow").then(m => ({ default: m.PasswordRecoveryFlow })));
const StartTrialPage = lazy(() => import("./marketing/registration").then(m => ({ default: m.StartTrialPage })));
const TenantWorkspaceSignInV2 = lazy(() => import("./marketing/auth").then(m => ({ default: m.TenantWorkspaceSignInV2 })));

function ScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-white">
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-black border-t-brand" aria-label="Loading" />
    </div>
  );
}

// API mode (VITE_API_MODULES): sessions restored from the refresh cookie; otherwise plain fragments.
const ShopSession = apiOn("auth") ? ShopSessionProvider : Fragment;
const PlatformSession = apiOn("platform") ? PlatformSessionProvider : Fragment;

export default function App() {
  const [route, setRoute] = useState<RouteState>(() => readRoute());
  const [platformState, setPlatformState] = useState<PlatformState>(() => loadPlatformState());
  const [impersonatingTenant, setImpersonatingTenant] = useState<string | null>(null);
  const [passwordRecoveryOpen, setPasswordRecoveryOpen] = useState(false);

  useEffect(() => {
    savePlatformState(platformState);
  }, [platformState]);

  const updatePlatformState = (
    updater: (prev: PlatformState) => PlatformState,
    noticeText: string,
    category: AuditCategory = "Security",
    target = "Platform"
  ) => {
    setPlatformState(prev => {
      const next = updater(prev);
      const entry: AuditEntry = {
        id: `AUD-${Date.now().toString().slice(-5)}`,
        actor: next.profile.name,
        category,
        action: noticeText,
        target,
        time: "Just now",
      };
      return {
        ...next,
        audit: [entry, ...next.audit].slice(0, 80),
      };
    });
  };

  const resetPlatformState = () => {
    clearPlatformState();
    setPlatformState(loadPlatformState());
  };

  const syncRoute = () => {
    const next = readRoute();
    setRoute(next);
    setPageMetadata(next);
  };
  const navigateTo = (path: string) => {
    const normalizedPath = path;
    const targetPath = `${BASE_PATH}${normalizedPath}`;
    if (window.location.pathname !== targetPath) window.history.pushState({}, "", targetPath);
    syncRoute();
  };

  useEffect(() => {
    syncRoute();
    window.addEventListener("popstate", syncRoute);
    return () => window.removeEventListener("popstate", syncRoute);
  }, []);

  useEffect(() => {
    const openRecovery = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest("button");
      if (button?.textContent?.trim() === "Forgot password?") {
        event.preventDefault();
        setPasswordRecoveryOpen(true);
      }
    };
    document.addEventListener("click", openRecovery);
    return () => document.removeEventListener("click", openRecovery);
  }, []);

  const guestApp = platformState.content.guestApp;
  const setGuestApp = (next: GuestAppConfig) => {
    updatePlatformState(
      prev => ({
        ...prev,
        content: { ...prev.content, guestApp: next },
      }),
      "Updated branded guest app configuration",
      "Content",
      "Guest App"
    );
  };
  const matchedTenant =
    platformState.tenants.find(t => t.slug === route.tenant) ||
    (route.tenant === DEFAULT_TENANT ? platformState.tenants.find(t => t.id === "selim") : undefined);
  const disabledPaymentChannels = platformState.gateway.channels.filter(c => !c.enabled).map(c => c.id);

  return (
    <LocaleProvider>
    <ShopSession>
    <PlatformSession>
    <ToastProvider>
    <ConfirmProvider>
    <Suspense fallback={<ScreenLoader />}>
    <div className={route.view === "landing" || route.view === "public" ? "landing-canvas" : "min-h-dvh"} style={{ fontFamily: "var(--font-inter)" }}>
      {route.view === "landing" && (
        <LandingPage
          onContinue={() => navigateTo("/signin")}
          onOpenPage={(page) => navigateTo(`/${page}`)}
          onStartTrial={(plan) => navigateTo(`/signup${plan ? `?plan=${plan}` : ""}`)}
          guestApp={guestApp}
          platformContent={platformState.content}
          platformPlans={platformState.plans}
          disabledPaymentChannels={disabledPaymentChannels}
          paymentEnvironment={platformState.gateway.environment}
        />
      )}
      {route.view === "public" && <PublicInfoPage page={route.publicPage} onBack={() => navigateTo("/")} onContinue={() => navigateTo("/signin")} />}
      {route.view === "auth" && apiOn("auth") && <ConnectedSignInRoute tenant={route.tenant} navigate={navigateTo} />}
      {route.view === "auth" && !apiOn("auth") && <TenantWorkspaceSignInV2 tenant={route.tenant} onSuccess={() => navigateTo(`/${route.tenant}/admin/dashboard`)} onBack={() => navigateTo("/")} onRegister={() => navigateTo("/signup")} />}
      {route.view === "signup" && apiOn("auth") && <ConnectedSignupRoute navigate={navigateTo} />}
      {route.view === "signup" && !apiOn("auth") && (
        <StartTrialPage
          onBack={() => navigateTo("/")}
          onContinue={(slug) => navigateTo(`/${slug}/login?pending=true`)}
          livePlans={platformState.plans}
          onRegisterTenant={(createdTenant) => {
            // phase B: the application lands in the Super Admin verification queue
            void import("./workspace/actions").then(({ submitApplication }) => submitApplication({ businessName: createdTenant.name, slug: createdTenant.slug, ownerName: createdTenant.owner, phone: createdTenant.phone, email: createdTenant.email, address: createdTenant.city, planId: `plan_${String(createdTenant.plan ?? "growth").toLowerCase()}` }));
            updatePlatformState(
              prev => ({
                ...prev,
                tenants: [createdTenant, ...prev.tenants],
              }),
              `Submitted registration for ${createdTenant.name} (/${createdTenant.slug})`,
              "KYC",
              createdTenant.name
            );
          }}
        />
      )}
      {route.view === "app" && apiOn("auth") && (
        <ConnectedShop slug={route.tenant} onSignIn={() => navigateTo(`/${route.tenant}/login`)} onHome={() => navigateTo("/")} onOpen={slug => navigateTo(`/${slug}/admin/dashboard`)}>
          {ctx => (
            <WithShopSignOut>
              {signOut => (
                <MerchantShell
                  key={ctx.tenant.id}
                  remote={ctx}
                  onSignOut={() => { void signOut().then(() => navigateTo(`/${route.tenant}/login`)); }}
                  guestApp={guestApp}
                  onGuestAppChange={setGuestApp}
                  activeRoute={route.workspacePage}
                  onNavigate={(id) => navigateTo(`/${route.tenant}/admin/${id}`)}
                  tenant={route.tenant}
                  platformContent={platformState.content}
                />
              )}
            </WithShopSignOut>
          )}
        </ConnectedShop>
      )}
      {route.view === "app" && !apiOn("auth") && (
        <MerchantShell
          onSignOut={() => { setImpersonatingTenant(null); navigateTo("/"); }}
          guestApp={guestApp}
          onGuestAppChange={setGuestApp}
          activeRoute={route.workspacePage}
          onNavigate={(id) => navigateTo(`/${route.tenant}/admin/${id}`)}
          tenant={route.tenant}
          tenantRecord={matchedTenant}
          platformContent={platformState.content}
          impersonating={impersonatingTenant === route.tenant}
          onExitImpersonation={() => {
            setImpersonatingTenant(null);
            navigateTo("/workspace/shops");
          }}
        />
      )}
      {route.view === "storefront" && route.workspacePage === "s" && <StatementPage slug={route.tenant} token={getAppPath().split("/").filter(Boolean)[2] ?? ""} />}
      {route.view === "storefront" && route.workspacePage !== "s" && (
        <StorefrontApp slug={route.tenant} />
      )}
      {(route.view === "platformAuth" || route.view === "platform") && (
        <WorkspaceApp
          segments={getAppPath().split("/").filter(Boolean).slice(1)}
          navigate={navigateTo}
          onExit={() => navigateTo("/")}
          onOpenShopAdmin={(slug) => { setImpersonatingTenant(slug); navigateTo(`/${slug}/admin/dashboard`); }}
          onOpenStorefront={(slug) => navigateTo(`/${slug}`)}
          legacy={{ state: platformState, onUpdateState: updatePlatformState, onResetState: resetPlatformState }}
        />
      )}
      {passwordRecoveryOpen && <PasswordRecoveryFlow open onClose={() => setPasswordRecoveryOpen(false)} />}
    </div>
    </Suspense>
    </ConfirmProvider>
    </ToastProvider>
    </PlatformSession>
    </ShopSession>
    </LocaleProvider>
  );
}
