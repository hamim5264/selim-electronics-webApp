// Responsive merchant shell (docs/phase-A-foundation.md §3.1):
// phone < 640 → bottom tabs + More sheet · tablet 640–1023 → icon rail + drawer · laptop/desktop ≥ 1024 → sidebar.
import { useEffect, useState } from "react";
import { BASE_PATH } from "../../router/legacyRoute";
import type { GuestAppConfig } from "../../marketing/brand";
import { TENANT_MODULE_META, type PlatformContentState, type PlatformTenant } from "../../platform/platformState";
import { EntitlementProvider, useEntitlement } from "../../entitlements";
import { LifecycleBanner, UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";
import Button from "../../ui/Button";
import { BottomTabs, Drawer, MoreSheet, Rail, Sidebar } from "./ShellNav";
import TopBar, { BranchPicker, LanguageSwitch } from "./TopBar";
import DemoControls from "./DemoControls";
import { navItem, type NavItem } from "./nav";
import { BranchesPage, ModulePlaceholder, RegistersPage, SubscriptionPage, TransfersPage } from "../misc";
import { CategoriesBrandsPage } from "../products/CategoriesBrandsPage";
import { CustomerDuesPage } from "../customers/CustomerDuesPage";
import { CustomersPage } from "../customers/CustomersPage";
import { DashboardPage } from "../dashboard/DashboardPage";
import { DeliveryPage } from "../delivery/DeliveryPage";
import { EmployeesPage } from "../staff/EmployeesPage";
import { ExpensesPage } from "../expenses/ExpensesPage";
import { FinancePage } from "../finance/FinancePage";
import { InventoryPage } from "../inventory/InventoryPage";
import { NotificationsPage } from "../notifications/NotificationsPage";
import { OnlineOrdersPage } from "../orders/OnlineOrdersPage";
import { POSPage } from "../pos/POSPage";
import { ProductsPage } from "../products/ProductsPage";
import { PurchasesPage } from "../purchases/PurchasesPage";
import { ReportsPage } from "../reports/ReportsPage";
import { SalesPage } from "../sales/SalesPage";
import { SettingsPage } from "../settings/SettingsPage";
import { SupplierPayablesPage } from "../suppliers/SupplierPayablesPage";
import { SuppliersPage } from "../suppliers/SuppliersPage";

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
      <ShellInner {...props} />
    </EntitlementProvider>
  );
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
  const branchKey = `devengine_branch_${tenant}`;
  const [branchId, setBranchId] = useState(() => localStorage.getItem(branchKey) || "all");

  useEffect(() => setActive(activeRoute), [activeRoute]);
  useEffect(() => localStorage.setItem("devengine_sidebar_collapsed", collapsed ? "1" : "0"), [collapsed]);
  useEffect(() => localStorage.setItem(branchKey, branchId), [branchKey, branchId]);

  const navigate = (id: string) => {
    setActive(id);
    onNavigate(id);
  };
  const businessName = tenantRecord?.name || ent.tenant.name;

  // Legacy Super Admin module switches (replaced by overrides in phase B) still lock modules.
  const legacyOff = tenantRecord ? TENANT_MODULE_META.filter(m => !tenantRecord.modules[m.key]).flatMap(m => m.sidebarIds) : [];
  const isLocked = (item: NavItem) => legacyOff.includes(item.id) || (item.feature ? !ent.can(item.feature) : false);

  if (tenantRecord && !tenantRecord.access && !impersonating) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-black p-6 text-white">
        <div className="w-full max-w-lg rounded-3xl bg-white p-8 text-black shadow-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-amber-800">Workspace restricted · {tenantRecord.status}</div>
          <h1 className="mt-4 text-[26px] font-bold tracking-tight">{businessName} POS is currently paused</h1>
          <p className="mt-3 text-[13.5px] leading-relaxed text-neutral-600">
            Workspace access for <strong>/{tenantRecord.slug}</strong> is locked by DevEngine Super Admin ({tenantRecord.verification}). Staff sign-in and register operations resume once approved.
          </p>
          <Button className="mt-6" onClick={onSignOut}>Return to sign in</Button>
        </div>
      </main>
    );
  }

  const renderPage = () => {
    const item = navItem(active);
    const legacyModule = TENANT_MODULE_META.find(m => m.sidebarIds.includes(active) && tenantRecord && !tenantRecord.modules[m.key]);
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
    if (legacyModule && active !== "dashboard") {
      return (
        <Scroll>
          <div className="mx-auto max-w-xl rounded-3xl border border-neutral-200 bg-white p-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-black text-brand"><Icon name="shield" size={22} /></span>
            <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">Turned off by Super Admin</p>
            <h2 className="mt-2 text-[22px] font-bold text-black">{legacyModule.label} is disabled</h2>
            <p className="mt-2 text-[14px] text-neutral-600">{legacyModule.description}</p>
            <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
              <Button onClick={() => navigate("dashboard")}>{t("nav.dashboard")}</Button>
              {impersonating && onExitImpersonation && <Button variant="secondary" onClick={onExitImpersonation}>Enable in Super Admin →</Button>}
            </div>
          </div>
        </Scroll>
      );
    }
    if (item?.feature && !ent.can(item.feature)) {
      return <Scroll><UpgradeCard feature={item.feature} onUpgrade={() => navigate("subscription")} /></Scroll>;
    }
    switch (active) {
      case "dashboard": return <DashboardPage onNavigate={navigate} businessName={businessName} />;
      case "pos": return <POSPage onNavigate={navigate} />;
      case "sales": return <SalesPage onNavigate={navigate} />;
      case "products": return <ProductsPage onNavigate={navigate} />;
      case "categories": return <CategoriesBrandsPage onNavigate={navigate} />;
      case "inventory": return <InventoryPage onNavigate={navigate} />;
      case "suppliers": return <SuppliersPage onNavigate={navigate} />;
      case "purchases": return <PurchasesPage onNavigate={navigate} />;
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
      case "transfers": return <TransfersPage />;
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
      {(tenantRecord?.maintenance || platformContent?.maintenanceBannerEnabled) && (
        <div className="mx-4 mt-3 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-[12.5px] text-black sm:mx-6">
          <strong>Platform notice:</strong>{" "}
          {tenantRecord?.maintenance ? `${businessName} is in read-only maintenance mode set by Super Admin.` : platformContent?.maintenanceBannerText}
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

  // POS: full-screen layout with a slim top bar (no sidebar, no bottom tabs).
  if (active === "pos" && !(navItem("pos")?.feature && !ent.can("pos.core"))) {
    return (
      <div className="flex h-[100dvh] flex-col bg-white">
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-neutral-200 bg-black px-3 text-white sm:px-4">
          <button onClick={() => navigate("dashboard")} className="flex h-10 items-center gap-2 rounded-xl px-2 text-[13px] font-semibold hover:bg-white/10">
            <Icon name="chevronLeft" size={18} /> <span className="hidden sm:inline">{t("shell.backToAdmin")}</span>
          </button>
          <div className="min-w-0 truncate text-[14px] font-bold">{businessName} · <span className="text-brand">POS</span></div>
          <div className="flex items-center gap-1 [&_button]:text-white">
            <div className="hidden sm:block [&_*]:!border-white/20 [&_*]:!bg-transparent"><BranchPicker compact branchId={branchId} onChange={setBranchId} /></div>
            <LanguageSwitch compact />
          </div>
        </div>
        {banners}
        <div className="merchant-main flex min-h-0 flex-1 flex-col">{renderPage()}</div>
      </div>
    );
  }

  return (
    <div className="flex h-[100dvh] bg-neutral-50" style={{ fontFamily: "var(--font-inter)" }}>
      <Sidebar active={active} onNavigate={navigate} isLocked={isLocked} businessName={businessName} collapsed={collapsed} onToggle={() => setCollapsed(c => !c)} />
      <Rail active={active} onNavigate={navigate} isLocked={isLocked} onOpenDrawer={() => setDrawer(true)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar active={active} businessName={businessName} branchId={branchId} onBranch={setBranchId} onNavigate={navigate} onSignOut={onSignOut} onDemo={() => setDemo(true)} />
        {banners}
        <main className="merchant-main flex min-h-0 flex-1 flex-col overflow-x-hidden bg-white">{renderPage()}</main>
        <BottomTabs active={active} onNavigate={navigate} onMore={() => setMore(true)} />
      </div>
      <Drawer open={drawer} onClose={() => setDrawer(false)} active={active} onNavigate={navigate} isLocked={isLocked} businessName={businessName} />
      <MoreSheet open={more} onClose={() => setMore(false)} active={active} onNavigate={navigate} isLocked={isLocked} />
      <DemoControls open={demo} onClose={() => setDemo(false)} />
    </div>
  );
}
