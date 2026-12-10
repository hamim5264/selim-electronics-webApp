import { BASE_PATH } from "../../router/legacyRoute";
import { BranchesPage, ModulePlaceholder, RegistersPage, SubscriptionPage, TransfersPage } from "../misc";
import { CategoriesBrandsPage } from "../products/CategoriesBrandsPage";
import { CustomerDuesPage } from "../customers/CustomerDuesPage";
import { CustomersPage } from "../customers/CustomersPage";
import { DashboardPage } from "../dashboard/DashboardPage";
import { DeliveryPage } from "../delivery/DeliveryPage";
import { EmployeesPage } from "../staff/EmployeesPage";
import { ExpensesPage } from "../expenses/ExpensesPage";
import { FinancePage } from "../finance/FinancePage";
import { GuestAppConfig } from "../../marketing/brand";
import { Header, Sidebar } from "./legacyChrome";
import { Icon, icons } from "../../ui/legacy/icons";
import { InventoryPage } from "../inventory/InventoryPage";
import { NotificationsPage } from "../notifications/NotificationsPage";
import { OnlineOrdersPage } from "../orders/OnlineOrdersPage";
import { POSPage } from "../pos/POSPage";
import { PlatformContentState, PlatformTenant, TENANT_MODULE_META } from "../../platform/platformState";
import { ProductsPage } from "../products/ProductsPage";
import { PurchasesPage } from "../purchases/PurchasesPage";
import { ReportsPage } from "../reports/ReportsPage";
import { SalesPage } from "../sales/SalesPage";
import { SettingsPage } from "../settings/SettingsPage";
import { SupplierPayablesPage } from "../suppliers/SupplierPayablesPage";
import { SuppliersPage } from "../suppliers/SuppliersPage";
import { useEffect, useState } from "react";

export function AppShell({
  onSignOut,
  guestApp,
  onGuestAppChange,
  activeRoute,
  onNavigate,
  tenant,
  tenantRecord,
  platformContent,
  impersonating = false,
  onExitImpersonation,
}: {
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
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [activeItem, setActiveItem] = useState(activeRoute);
  const registrationPending = new URLSearchParams(window.location.search).get("pending") === "true" || (tenantRecord ? tenantRecord.verification !== "Verified" : false);
  const businessName = tenantRecord?.name || (tenant === "your-business" ? "Your business" : tenant.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase()));
  useEffect(() => setActiveItem(activeRoute), [activeRoute]);
  const navigate = (id: string) => { setActiveItem(id); onNavigate(id); };

  const restrictedIds = tenantRecord
    ? TENANT_MODULE_META.filter(m => !tenantRecord.modules[m.key]).flatMap(m => m.sidebarIds)
    : [];
  const restrictedModule = TENANT_MODULE_META.find(m => m.sidebarIds.includes(activeItem) && !tenantRecord?.modules[m.key]);

  if (tenantRecord && !tenantRecord.access && !impersonating) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-slate-950 p-6 text-white">
        <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-white p-8 text-slate-950 shadow-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-amber-800">
            Workspace Restricted · {tenantRecord.status}
          </div>
          <h1 className="mt-4 text-[26px] font-black tracking-tight">{businessName} POS is currently paused</h1>
          <p className="mt-3 text-[13px] leading-relaxed text-slate-600">
            Workspace access for <strong>/{tenantRecord.slug}</strong> is locked by DevEngine POS Super Admin ({tenantRecord.verification}). Staff sign-in and register operations will resume once approved.
          </p>
          <div className="mt-5 rounded-2xl bg-slate-50 p-4 text-[12px] text-slate-600">
            <div><strong className="text-slate-900">Plan:</strong> {tenantRecord.plan}</div>
            <div className="mt-1"><strong className="text-slate-900">Review note:</strong> {tenantRecord.verificationNote || "Awaiting Super Admin review"}</div>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={onSignOut} className="rounded-xl bg-slate-950 px-4 py-2.5 text-[13px] font-bold text-white">
              Return to sign in
            </button>
          </div>
        </div>
      </main>
    );
  }

  const renderPage = () => {
    if (restrictedModule && activeItem !== "dashboard") {
      return (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-950 text-white">
              <Icon d={icons.shield} size={20} />
            </span>
            <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Platform Entitlement Control</p>
            <h2 className="mt-2 text-[22px] font-black tracking-tight text-slate-950">{restrictedModule.label} is disabled</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
              {restrictedModule.description} This capability is currently turned off for <strong>{businessName}</strong> ({tenantRecord?.plan || "Growth"} plan) by DevEngine POS Super Admin.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button onClick={() => navigate("dashboard")} className="rounded-xl bg-slate-950 px-4 py-2.5 text-[13px] font-bold text-white">
                Back to Dashboard
              </button>
              {impersonating && onExitImpersonation && (
                <button onClick={onExitImpersonation} className="rounded-xl border border-slate-200 px-4 py-2.5 text-[13px] font-bold text-slate-700 hover:bg-slate-50">
                  Enable in Super Admin →
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
    if (activeItem === "dashboard") return <DashboardPage onNavigate={navigate} businessName={businessName} />;
    if (activeItem === "pos") return <POSPage onNavigate={navigate} />;
    if (activeItem === "sales") return <SalesPage onNavigate={navigate} />;
    if (activeItem === "products") return <ProductsPage onNavigate={navigate} />;
    if (activeItem === "categories") return <CategoriesBrandsPage onNavigate={navigate} />;
    if (activeItem === "inventory") return <InventoryPage onNavigate={navigate} />;
    if (activeItem === "suppliers") return <SuppliersPage onNavigate={navigate} />;
    if (activeItem === "purchases") return <PurchasesPage onNavigate={navigate} />;
    if (activeItem === "supplier-payables") return <SupplierPayablesPage onNavigate={navigate} />;
    if (activeItem === "customers") return <CustomersPage onNavigate={navigate} />;
    if (activeItem === "customer-dues") return <CustomerDuesPage onNavigate={navigate} />;
    if (activeItem === "orders") return <OnlineOrdersPage onNavigate={navigate} />;
    if (activeItem === "delivery") return <DeliveryPage onNavigate={navigate} />;
    if (activeItem === "expenses") return <ExpensesPage onNavigate={navigate} />;
    if (activeItem === "finance") return <FinancePage onNavigate={navigate} />;
    if (activeItem === "reports") return <ReportsPage onNavigate={navigate} />;
    if (activeItem === "branches") return <BranchesPage onNavigate={navigate} />;
    if (activeItem === "transfers") return <TransfersPage />;
    if (activeItem === "registers") return <RegistersPage />;
    if (activeItem === "subscription") return <SubscriptionPage onStartTrial={() => window.open(`${BASE_PATH}/signup?plan=growth`, "_self")} />;
    if (activeItem === "employees") return <EmployeesPage onNavigate={navigate} />;
    if (activeItem === "notifications") return <NotificationsPage onNavigate={navigate} />;
    if (activeItem === "settings") return <SettingsPage onNavigate={navigate} guestApp={guestApp} onGuestAppChange={onGuestAppChange} />;
    return <ModulePlaceholder id={activeItem} onNavigate={navigate} />;
  };

  return (
    <div className="flex h-[100dvh] bg-[var(--background)]" style={{ fontFamily: "var(--font-inter)" }}>
      <Sidebar collapsed={collapsed} activeItem={activeItem} onNavigate={navigate} onToggle={() => setCollapsed(!collapsed)} businessName={businessName} restrictedIds={restrictedIds} />
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {impersonating && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950 px-5 py-2 text-[12px] text-white">
            <span className="flex items-center gap-2 font-medium">
              <span className="h-2 w-2 rounded-full bg-white" />
              Super Admin View · Inspecting <strong>{businessName}</strong> POS ({tenantRecord?.plan} plan)
            </span>
            {onExitImpersonation && (
              <button onClick={onExitImpersonation} className="rounded-lg bg-white px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-slate-100">
                ← Return to Super Admin
              </button>
            )}
          </div>
        )}
        <Header activeItem={activeItem} onSignOut={onSignOut} onNavigate={navigate} businessName={businessName} />
        {(tenantRecord?.maintenance || platformContent?.maintenanceBannerEnabled) && (
          <div className="mx-6 mt-4 flex items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-[12px] text-slate-950 shadow-2xs">
            <span>
              <strong>Platform Notice:</strong>{" "}
              {tenantRecord?.maintenance
                ? `${businessName} is in read-only maintenance mode set by Super Admin.`
                : platformContent?.maintenanceBannerText}
            </span>
          </div>
        )}
        {registrationPending && <div className="mx-6 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900"><div><span className="font-bold">Workspace verification pending.</span> Your organisation is in restricted onboarding until DevEngine POS Super Admin completes its review.</div><button onClick={() => navigate("settings")} className="font-bold underline">Review business settings</button></div>}
        {renderPage()}
      </div>
    </div>
  );
}

