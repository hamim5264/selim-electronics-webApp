// Responsive merchant shell (docs/phase-A-foundation.md §3.1):
// phone < 640 → bottom tabs + More sheet · tablet 640–1023 → icon rail + drawer · laptop/desktop ≥ 1024 → sidebar.
import { useCallback, useEffect, useState } from "react";
import { BASE_PATH, getAppPath } from "../../router/legacyRoute";
import type { GuestAppConfig } from "../../marketing/brand";
import type { PlatformContentState, PlatformTenant } from "../../platform/platformState";
import { EntitlementProvider, useEntitlement } from "../../entitlements";
import { LifecycleBanner, UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";
import Button from "../../ui/Button";
import { BottomTabs, Drawer, MoreSheet, Sidebar } from "./ShellNav";
import TopBar from "./TopBar";
import CommandPalette, { useCommandHotkey } from "./CommandPalette";
import DemoControls from "./DemoControls";
import PlatformBanners from "./PlatformBanners";
import { navItem, type NavItem } from "./nav";
import { BranchesPage, ModulePlaceholder, RegistersPage, SubscriptionPage } from "../misc";
import { ShopProvider, useShop } from "../../data/shop/store";
import { MerchantNav, PrintHost, type MerchantNavCtx } from "../kit";
import ProductsModule from "../products";
import InventoryModule from "../inventory";
import PurchasesModule from "../purchases";
import SuppliersPage from "../purchases/Suppliers";
import SalesModule from "../sales";
import PosScreen from "../pos/PosScreen";
import OnboardingWizard from "../onboarding/OnboardingWizard";
import { CustomerDuesPage } from "../customers/CustomerDuesPage";
import { CustomersPage } from "../customers/CustomersPage";
import Home from "../home/Home";
import { DeliveryPage } from "../delivery/DeliveryPage";
import { EmployeesPage } from "../staff/EmployeesPage";
import { ExpensesPage } from "../expenses/ExpensesPage";
import { FinancePage } from "../finance/FinancePage";
import { NotificationsPage } from "../notifications/NotificationsPage";
import { OnlineOrdersPage } from "../orders/OnlineOrdersPage";
import { ReportsPage } from "../reports/ReportsPage";
import { SettingsPage } from "../settings/SettingsPage";
import { SupplierPayablesPage } from "../suppliers/SupplierPayablesPage";

type ShellProps = {
  onSignOut: () => void;
  guestApp: GuestAppConfig;
  onGuestAppChange: (next: GuestAppConfig) => void;
  activeRoute: string;
  onNavigate: (id: string) => void;
  tenant: string;
  tenantRecord?: PlatformTenant;
  platformContent?: PlatformContentState;
  impersonating?: boolean;
  onExitImpersonation?: () => void;
};

export default function MerchantShell(props: ShellProps) {
  return (
    <EntitlementProvider tenantSlug={props.tenant}>
      <WithShop>
        <ShellInner {...props} />
      </WithShop>
    </EntitlementProvider>
  );
}

/** Phase C: every module reads the shop's own mock database. */
function WithShop({ children }: { children: React.ReactNode }) {
  const { tenant } = useEntitlement();
  return <ShopProvider key={tenant.id} tenant={tenant}>{children}<PrintHost /></ShopProvider>;
}

function Scroll({ children }: { children: React.ReactNode }) {
  return <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</div>;
}

function ComingSoon({ title, phase }: { title: string; phase: string }) {
  return (
    <Scroll>
      <div className="mx-auto max-w-xl rounded-3xl border border-dashed border-neutral-300 bg-white p-8 text-center sm:p-10">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-black text-brand"><Icon name="sparkle" size={22} /></span>
        <h2 className="mt-5 text-[22px] font-bold tracking-tight text-black">{title}</h2>
        <p className="mt-2 text-[14px] text-neutral-600">This module is included in your plan. Its screens arrive in {phase} of the build plan.</p>
      </div>
    </Scroll>
  );
}

function ShellInner({ onSignOut, guestApp, onGuestAppChange, activeRoute, onNavigate, tenant, tenantRecord, platformContent, impersonating = false, onExitImpersonation }: ShellProps) {
  const { t } = useLocale();
  const ent = useEntitlement();
  const [active, setActive] = useState(activeRoute);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("devengine_sidebar_collapsed") === "1");
  const [drawer, setDrawer] = useState(false);
  const [more, setMore] = useState(false);
  const [demo, setDemo] = useState(false);
  const [search, setSearch] = useState(false);
  // POS gets the most room: the sidebar starts collapsed there, and the user can still expand it.
  const [posCollapsed, setPosCollapsed] = useState(true);
  const openSearch = useCallback(() => setSearch(true), []);
  useCommandHotkey(openSearch);
  const branchKey = `devengine_branch_${tenant}`;
  const [branchId, setBranchId] = useState(() => localStorage.getItem(branchKey) || "all");

  useEffect(() => setActive(activeRoute), [activeRoute]);
  useEffect(() => localStorage.setItem("devengine_sidebar_collapsed", collapsed ? "1" : "0"), [collapsed]);
  useEffect(() => localStorage.setItem(branchKey, branchId), [branchKey, branchId]);

  // ids may carry a sub-path: "products/new", "inventory/transfers/tr_1"
  const navigate = (id: string) => {
    setActive(id.split("/")[0]);
    onNavigate(id);
  };
  const onboarded = useShop(d => d.onboarding.done);
  const sub = getAppPath().split("/").filter(Boolean).slice(3);
  const branches = ent.tenant.branches;
  const navCtx: MerchantNavCtx = {
    sub, go: navigate, branchId, setBranch: setBranchId, branches,
    activeBranch: branches.find(b => b.id === branchId) ?? branches.find(b => b.isDefault) ?? branches[0],
  };
  const businessName = tenantRecord?.name || ent.tenant.name;

  // Phase B: access comes only from the mock-store lifecycle, plan, add-ons and overrides
  // (the legacy per-module switches and access toggle are gone).
  const isLocked = (item: NavItem) => (item.feature ? !ent.can(item.feature) : false);

  const renderPage = () => {
    const item = navItem(active);
    if (ent.effective.mode === "locked" && active !== "subscription") {
      return (
        <Scroll>
          <div className="mx-auto max-w-xl rounded-3xl border border-red-200 bg-white p-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-600 text-white"><Icon name="lock" size={22} /></span>
            <h2 className="mt-5 text-[22px] font-bold text-black">{t("life.suspended")}</h2>
            <Button className="mt-6" onClick={() => navigate("subscription")}>{t("nav.subscription")}</Button>
          </div>
        </Scroll>
      );
    }
    if (item?.feature && !ent.can(item.feature)) {
      return <Scroll><UpgradeCard feature={item.feature} onUpgrade={() => navigate("subscription")} /></Scroll>;
    }
    switch (active) {
      case "dashboard": case "home": return <Home />;
      case "onboarding": return <OnboardingWizard />;
      case "pos": return <PosScreen />;
      case "sales": return <SalesModule sub={sub} />;
      case "products": return <ProductsModule sub={sub} />;
      case "categories": return <ProductsModule sub={["categories"]} />;
      case "labels": return <ProductsModule sub={["labels"]} />;
      case "inventory": return <InventoryModule sub={sub} />;
      case "transfers": return <InventoryModule sub={["transfers", ...sub]} />;
      case "suppliers": return <SuppliersPage />;
      case "purchases": return <PurchasesModule sub={sub} />;
      case "supplier-payables": return <SupplierPayablesPage onNavigate={navigate} />;
      case "customers": return <CustomersPage onNavigate={navigate} />;
      case "customer-dues": return <CustomerDuesPage onNavigate={navigate} />;
      case "orders": return <OnlineOrdersPage onNavigate={navigate} />;
      case "delivery": return <DeliveryPage onNavigate={navigate} />;
      case "online-store": return <ComingSoon title={t("nav.online-store")} phase="Phase F" />;
      case "promotions": return <ComingSoon title={t("nav.promotions")} phase="Phase D" />;
      case "expenses": return <ExpensesPage onNavigate={navigate} />;
      case "finance": return <FinancePage onNavigate={navigate} />;
      case "reports": return <ReportsPage onNavigate={navigate} />;
      case "branches": return <BranchesPage onNavigate={navigate} />;
      case "registers": return <RegistersPage />;
      case "subscription": return <SubscriptionPage onStartTrial={() => window.open(`${BASE_PATH}/signup?plan=growth`, "_self")} />;
      case "employees": return <EmployeesPage onNavigate={navigate} />;
      case "notifications": return <NotificationsPage onNavigate={navigate} />;
      case "settings": return <SettingsPage onNavigate={navigate} guestApp={guestApp} onGuestAppChange={onGuestAppChange} />;
      default: return <ModulePlaceholder id={active} onNavigate={navigate} />;
    }
  };

  const banners = (
    <>
      {impersonating && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-black px-4 py-2 text-[12px] text-white sm:px-5">
          <span className="flex items-center gap-2 font-medium"><span className="h-2 w-2 rounded-full bg-brand" />{t("shell.supportView", { shop: businessName })}</span>
          {onExitImpersonation && <button onClick={onExitImpersonation} className="rounded-lg bg-white px-3 py-1 text-[11px] font-bold text-black">← {t("shell.returnToAdmin")}</button>}
        </div>
      )}
      <PlatformBanners />
      {platformContent?.maintenanceBannerEnabled && (
        <div className="mx-4 mt-3 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-[12.5px] text-black sm:mx-6">
          <strong>Platform notice:</strong> {platformContent.maintenanceBannerText}
        </div>
      )}
      {active !== "pos" && ent.effective.mode !== "locked" && (
        <div className="empty:hidden px-4 pt-3 sm:px-6">
          <LifecycleBanner onAction={() => navigate("subscription")} />
        </div>
      )}
      {ent.effective.mode === "read_only" && (
        <div className="mx-4 mt-3 flex items-center gap-2 rounded-xl bg-neutral-100 px-4 py-2 text-[12.5px] font-medium text-neutral-700 sm:mx-6">
          <Icon name="eye" size={14} /> {t("state.readOnly")}
        </div>
      )}
    </>
  );

  if (!onboarded && ent.effective.mode === "full" && active !== "subscription") {
    // first sign-in after approval: the setup wizard runs full screen (docs/phase-C §3.1)
    return <MerchantNav.Provider value={navCtx}><OnboardingWizard /></MerchantNav.Provider>;
  }

  return (
    <MerchantNav.Provider value={navCtx}>
    <div className="flex h-[100dvh] bg-[#0a0a0a]">
      <Sidebar
        active={active}
        onNavigate={navigate}
        isLocked={isLocked}
        collapsed={active === "pos" ? posCollapsed : collapsed}
        onToggle={() => (active === "pos" ? setPosCollapsed(c => !c) : setCollapsed(c => !c))}
        onOpenDrawer={() => setDrawer(true)}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white sm:rounded-l-[20px]">
        <TopBar active={active} branchId={branchId} onBranch={setBranchId} onNavigate={navigate} onSignOut={onSignOut} onDemo={() => setDemo(true)} onSearch={openSearch} />
        {banners}
        <main className="merchant-main flex min-h-0 flex-1 flex-col overflow-x-hidden bg-white">{renderPage()}</main>
        <BottomTabs active={active} onNavigate={navigate} onMore={() => setMore(true)} />
      </div>
      <Drawer open={drawer} onClose={() => setDrawer(false)} active={active} onNavigate={navigate} isLocked={isLocked} />
      <CommandPalette open={search} onClose={() => setSearch(false)} onNavigate={navigate} isLocked={isLocked} />
      <MoreSheet open={more} onClose={() => setMore(false)} active={active} onNavigate={navigate} isLocked={isLocked} />
      <DemoControls open={demo} onClose={() => setDemo(false)} />
    </div>
    </MerchantNav.Provider>
  );
}
