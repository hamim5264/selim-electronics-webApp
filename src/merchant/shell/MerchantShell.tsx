// Responsive merchant shell (docs/phase-A-foundation.md §3.1):
// phone < 640 → bottom tabs + More sheet · tablet 640–1023 → icon rail + drawer · laptop/desktop ≥ 1024 → sidebar.
import { useCallback, useEffect, useState } from "react";
import type { GuestAppConfig } from "../../marketing/brand";
import type { PlatformContentState, PlatformTenant } from "../../platform/platformState";
import type { ContextResponse } from "@devengine/contracts/context";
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
import NewVersion from "./NewVersion";
import ConnectionBar from "./ConnectionBar";
import ConnectedAnnouncements from "./ConnectedAnnouncements";
import Help from "../help/Help";
import { inMenu } from "@devengine/core/menu";
import { navItem, type NavItem } from "./nav";
import { countedProducts } from "../../data/shop/core";
import { connectShop, onContextChange, reloadContext, shopConnected, syncPerson, useShopData } from "../../data/shop/connected";
import { ShopProvider, useShop } from "../../data/shop/store";
import { useLive, useLiveConnection } from "../../data/shop/live";
import { useOutboxSync } from "../../data/shop/outbox";
import { memberBranches } from "../../data/shop/team";
import { ShopDataGate } from "./Connected";
import { MerchantNav, Page, PrintHost, type MerchantNavCtx } from "../kit";
import { ActorProvider, NAV_PERMISSION, useActor, useRoleAllows, useRoleCan } from "../access";
import ProductsModule from "../products";
import InventoryModule from "../inventory";
import PurchasesModule from "../purchases";
import SalesModule from "../sales";
import PosScreen from "../pos/PosScreen";
import OnboardingWizard from "../onboarding/OnboardingWizard";
import CustomersModule from "../customers";
import KhataHome from "../khata/KhataHome";
import SuppliersModule from "../suppliers";
import PromotionsModule from "../promotions/PromotionList";
import GiftCards from "../giftcards/GiftCards";
import Loyalty from "../loyalty/Loyalty";
import CashModule from "../cash/CashPage";
import Expenses from "../expenses/Expenses";
import Finance from "../finance/Finance";
import ReportsModule from "../reports";
import { getAppPath } from "../../router/legacyRoute";
import SettingsModule, { NoAccess } from "../settings";
import ConnectedData from "../settings/sections/ConnectedData";
import StaffModule from "../staff";
import BillingPage from "../billing/BillingPage";
import ConnectedBilling from "../billing/ConnectedBilling";
import NotificationCentre, { useNoticeScanner } from "../notifications";
import MyWork from "../me";
import Home from "../home/Home";
import ConnectedHome from "../home/ConnectedHome";
import DeliveryModule from "../delivery";
import OrdersModule from "../orders";
import OnlineStoreModule from "../online-store";
import { say, setShopIcon } from "../../brand";
import { useShopSessionIfAny } from "../../api/shopSession";
import Profile from "../profile/Profile";
import Devices from "../devices/Devices";
import Quotations from "../quotations/Quotations";
import Kisti from "../kisti/Kisti";
import ServiceDesk from "../service/ServiceDesk";
import Unfinished from "../orders/Unfinished";
import Campaigns from "../campaigns/Campaigns";
import Accounts from "../accounts/Accounts";
import UsedGoods from "../used-goods/UsedGoods";
import Activity from "../activity/Activity";
import MyShops from "../shops/MyShops";
import { ShopSwitchProvider } from "../shops/switcher";
import Moving from "../moving/Moving";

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
  /** API mode: the shop's context from the server (plan, features, role). */
  remote?: ContextResponse;
  /** API mode: the signed-in person's name */
  personName?: string;
  /** API mode: the number of products changed, so the plan's usage did too */
  onUsageChange?: () => void;
  /** API mode: opens another shop of the same person */
  onOpenShop?: (slug: string) => void;
};

export default function MerchantShell(props: ShellProps) {
  return (
    <EntitlementProvider tenantSlug={props.tenant} remote={props.remote}>
      <WithShop remote={props.remote} personName={props.personName}>
        <ShellInner {...props} />
      </WithShop>
    </EntitlementProvider>
  );
}

/** Every module reads the shop's own database: demo data in this browser, or the server's (connected mode). */
function WithShop({ remote, personName = "", children }: { remote?: ContextResponse; personName?: string; children: React.ReactNode }) {
  const { tenant } = useEntitlement();
  const name = remote?.viaSupport ? say("DevEngine support") : personName || tenant.ownerName;
  const avatar = useShopSessionIfAny()?.me?.user.avatar;
  useEffect(() => { setShopIcon(tenant.favicon ?? tenant.logo ?? null); return () => setShopIcon(null); }, [tenant.favicon, tenant.logo]);
  if (remote && shopConnected) connectShop(tenant, remote, name, avatar);
  useEffect(() => { if (remote && shopConnected) syncPerson(tenant, remote, name, avatar); }, [tenant, remote, name, avatar]);
  return <ShopProvider key={tenant.id} tenant={tenant}><ActorProvider>{children}<PrintHost /></ActorProvider></ShopProvider>;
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

function ShellInner({ onSignOut, activeRoute, onNavigate, tenant, tenantRecord, platformContent, impersonating = false, onExitImpersonation, remote, onUsageChange, onOpenShop }: ShellProps) {
  const connected = !!remote;
  /** products, stock and purchases are the server's */
  const serverData = connected && shopConnected;
  const { member } = useActor();
  const { t, tr } = useLocale();
  const ent = useEntitlement();
  const products = useShop(countedProducts);
  const usedOnServer = remote?.usage["limit.products"] ?? 0;
  const data = useShopData(ent.tenant, activeRoute);
  useEffect(() => {
    if (!serverData || data.state !== "ready" || products === usedOnServer) return;
    const id = setTimeout(() => onUsageChange?.(), 1000);
    return () => clearTimeout(id);
    // once per change: usedOnServer isn't a trigger, or two counts that differ would reload forever
  }, [products, data.state, serverData]); // eslint-disable-line react-hooks/exhaustive-deps
  useOutboxSync(ent.tenant, serverData && data.state === "ready");
  // registers and the like are in the shop's context
  useEffect(() => { onContextChange(onUsageChange ?? null); return () => onContextChange(null); }, [onUsageChange]);
  const roleCan = useRoleCan();
  const menu = useShop(d => d.settings.menu);
  const mayUse = useRoleAllows();
  useLiveConnection(ent.tenant, serverData && data.state === "ready");
  useLive(e => { if (e.type === "plan.changed") reloadContext(); });
  useNoticeScanner();
  const offline = useShop(d => d.settings.developer?.offline);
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
  const [pickedBranch, setBranchId] = useState(() => localStorage.getItem(branchKey) || "all");
  const branches = ent.tenant.branches;
  const mine = memberBranches(member, branches.map(b => b.id));
  // someone who works in some branches never sees "all branches": the others would show as empty stock
  const branchId = mine.includes(pickedBranch) || mine.length === branches.length || !mine.length ? pickedBranch : mine[0];

  useEffect(() => setActive(activeRoute), [activeRoute]);
  useEffect(() => localStorage.setItem("devengine_sidebar_collapsed", collapsed ? "1" : "0"), [collapsed]);
  useEffect(() => localStorage.setItem(branchKey, pickedBranch), [branchKey, pickedBranch]);

  // ids may carry a sub-path: "products/new", "inventory/transfers/tr_1"
  const navigate = (id: string) => {
    setActive(id.split("/")[0]);
    onNavigate(id);
  };
  // the setup wizard fills browser-only settings; a connected shop starts from its home page instead
  const onboarded = useShop(d => d.onboarding.done) || serverData;
  const sub = getAppPath().split("/").filter(Boolean).slice(3);
  const navCtx: MerchantNavCtx = {
    sub, go: navigate, branchId, setBranch: setBranchId, branches, branchOf: id => branches.find(b => b.id === id) ?? ent.tenant.closedBranches?.find(b => b.id === id), module: active,
    activeBranch: branches.find(b => b.id === branchId) ?? branches.find(b => b.isDefault && mine.includes(b.id)) ?? branches.find(b => mine.includes(b.id)) ?? branches[0],
  };
  const businessName = tenantRecord?.name || ent.tenant.name;

  // Phase B: access comes only from the mock-store lifecycle, plan, add-ons and overrides
  // (the legacy per-module switches and access toggle are gone).
  const isLocked = (item: NavItem) => (item.feature ? !ent.can(item.feature) : false);
  // the role decides what a member sees at all; the plan decides what shows locked
  const isHidden = (item: NavItem) => { if (item.id === "help" && (!remote || remote.viaSupport)) return true; if (!inMenu(menu, item.id)) return true; const p = NAV_PERMISSION[item.id]; return !!p && !roleCan(p); };

  // a shop's data is its owner's, also when the shop is suspended
  const ownsData = serverData && !!remote?.member.isOwner && !remote.viaSupport;
  const renderPage = () => {
    const item = navItem(active);
    if (active === "shops" && serverData && !remote?.viaSupport) return <MyShops />;
    if (ent.effective.mode === "locked" && ownsData && active === "settings" && sub[0] === "data")
      return <Page title={tr("Data and backup", "ডেটা ও ব্যাকআপ")} back={{ label: tr("Back", "ফিরুন"), to: "dashboard" }} wide={false}><ConnectedData /></Page>;
    if (ent.effective.mode === "locked" && active !== "billing" && !(remote && active === "help")) {
      return (
        <Scroll>
          <div className="mx-auto max-w-xl rounded-3xl border border-red-200 bg-white p-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-600 text-white"><Icon name="lock" size={22} /></span>
            <h2 className="mt-5 text-[22px] font-bold text-black">{t("life.suspended")}</h2>
            <div className="mt-6 flex flex-wrap justify-center gap-2"><Button onClick={() => navigate("billing")}>{t("nav.subscription")}</Button>{ownsData && <Button variant="secondary" icon="arrowDown" onClick={() => navigate("settings/data")}>{tr("Download your data", "আপনার ডেটা নামান")}</Button>}{remote && <Button variant="secondary" onClick={() => navigate("help")}>{t("nav.help")}</Button>}</div>
          </div>
        </Scroll>
      );
    }
    if (item?.feature && !ent.can(item.feature)) {
      return <Scroll><UpgradeCard feature={item.feature} onUpgrade={() => navigate("billing")} /></Scroll>;
    }
    const need = NAV_PERMISSION[active];
    if (need && !roleCan(need)) return <NoAccess />;
    switch (active) {
      case "dashboard": case "home": return serverData ? <ConnectedHome /> : <Home />;
      case "onboarding": return serverData ? <ConnectedHome /> : <OnboardingWizard />;
      case "pos": return <PosScreen />;
      case "sales": return <SalesModule sub={sub} />;
      case "products": return <ProductsModule sub={sub} />;
      case "categories": return <ProductsModule sub={["categories"]} />;
      case "labels": return <ProductsModule sub={["labels"]} />;
      case "inventory": return <InventoryModule sub={sub} />;
      case "transfers": return <InventoryModule sub={["transfers", ...sub]} />;
      case "suppliers": return <SuppliersModule sub={sub} />;
      case "purchases": return <PurchasesModule sub={sub} />;
      case "supplier-payables": return <SuppliersModule sub={sub} payablesOnly />;
      case "customers": return <CustomersModule sub={sub} />;
      case "khata": case "customer-dues": return <KhataHome />;
      case "orders": return <OrdersModule sub={sub} />;
      case "delivery": return <DeliveryModule sub={sub} />;
      case "online-store": return <OnlineStoreModule sub={sub} />;
      // these live on the server only: the demo shows what they are
      case "quotations": if (serverData) return <Quotations sub={sub} />; break;
      case "kisti": if (serverData) return <Kisti sub={sub} />; break;
      case "service": if (serverData) return <ServiceDesk sub={sub} />; break;
      case "unfinished": if (serverData) return <Unfinished sub={sub} />; break;
      case "campaigns": if (serverData) return <Campaigns sub={sub} />; break;
      case "accounts": if (serverData) return <Accounts sub={sub} />; break;
      case "used-goods": if (serverData) return <UsedGoods sub={sub} />; break;
      case "moving": if (serverData) return <Moving sub={sub} />; break;
      case "activity": if (serverData) return <Activity sub={sub} />; break;
      case "promotions": return <PromotionsModule sub={sub} />;
      case "gift-cards": return <GiftCards sub={sub} />;
      case "loyalty": return <Loyalty />;
      case "cash": case "registers": return <CashModule sub={sub} />;
      case "expenses": return <Expenses />;
      case "finance": return <Finance />;
      case "reports": return <ReportsModule sub={sub} />;
      case "settings": return <SettingsModule sub={sub} />;
      case "branches": return <SettingsModule sub={["branches"]} />;
      case "staff": case "employees": return <StaffModule sub={sub} />;
      case "billing": case "subscription": return remote && shopConnected ? <ConnectedBilling /> : <BillingPage />;
      case "notifications": return <NotificationCentre />;
      case "me": return <MyWork />;
      case "profile": if (serverData && !remote.viaSupport) return <Profile />; break;
      case "devices": if (mayUse("pos.view")) return <Devices />; break;
      case "help": if (remote && !remote.viaSupport) return <Help slug={tenant} />; break;
    }
    return <ComingSoon title={item ? t(item.label) : active} phase="a later phase" />;
  };

  const banners = (
    <>
      {impersonating && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-black px-4 py-2 text-[12px] text-white sm:px-5">
          <span className="flex items-center gap-2 font-medium"><span className="h-2 w-2 rounded-full bg-brand" />{t("shell.supportView", { shop: businessName })}</span>
          {onExitImpersonation && <button onClick={onExitImpersonation} className="rounded-lg bg-white px-3 py-1 text-[11px] font-bold text-black">← {t("shell.returnToAdmin")}</button>}
        </div>
      )}
      {connected ? !serverData && (
        <div role="status" className="flex items-start gap-2 bg-neutral-100 px-4 py-2 text-[12px] text-neutral-700 sm:px-5">
          <Icon name="globe" size={14} className="mt-0.5 shrink-0" />
          <span><strong className="text-black">{tr("Connected to the server:", "সার্ভারের সাথে যুক্ত:")}</strong> {tr("sign-in, your plan and its features. Products, sales and other shop data are still saved only in this browser until the next backend steps connect them.", "সাইন-ইন, প্ল্যান ও ফিচার। পণ্য, বিক্রি ও দোকানের অন্য ডেটা পরের ধাপ পর্যন্ত শুধু এই ব্রাউজারে থাকে।")}</span>
        </div>
      ) : <PlatformBanners />}
      {remote && <ConnectedAnnouncements items={remote.announcements} slug={tenant} />}
      {serverData && data.state === "ready" && <ConnectionBar />}
      {serverData && <NewVersion />}
      {offline && !serverData && (
        <div role="status" className="flex items-center gap-2 bg-neutral-900 px-4 py-2 text-[12.5px] font-medium text-white sm:px-5">
          <Icon name="wifiOff" size={14} /> {t("shell.offline")}
        </div>
      )}
      {platformContent?.maintenanceBannerEnabled && (
        <div className="mx-4 mt-3 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-[12.5px] text-black sm:mx-6">
          <strong>Platform notice:</strong> {platformContent.maintenanceBannerText}
        </div>
      )}
      {active !== "pos" && ent.effective.mode !== "locked" && !(active === "billing" && serverData) && (
        <div className="empty:hidden px-4 pt-3 sm:px-6">
          <LifecycleBanner onAction={() => navigate("billing")} />
        </div>
      )}
      {ent.effective.mode === "read_only" && (
        <div className="mx-4 mt-3 flex items-center gap-2 rounded-xl bg-neutral-100 px-4 py-2 text-[12.5px] font-medium text-neutral-700 sm:mx-6">
          <Icon name="eye" size={14} /> {t("state.readOnly")}
        </div>
      )}
    </>
  );

  if (!onboarded && ent.effective.mode === "full" && active !== "billing") {
    // first sign-in after approval: the setup wizard runs full screen (docs/phase-C §3.1)
    return <MerchantNav.Provider value={navCtx}><OnboardingWizard /></MerchantNav.Provider>;
  }

  return (
    <MerchantNav.Provider value={navCtx}>
    <ShopSwitchProvider onOpenShop={onOpenShop} onSeeAll={() => navigate("shops")}>
    <div className="flex h-[100dvh] bg-[#0a0a0a]">
      <Sidebar
        active={active}
        onNavigate={navigate}
        isLocked={isLocked} isHidden={isHidden}
        collapsed={active === "pos" ? posCollapsed : collapsed}
        onToggle={() => (active === "pos" ? setPosCollapsed(c => !c) : setCollapsed(c => !c))}
        onOpenDrawer={() => setDrawer(true)}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white sm:rounded-l-[20px]">
        <TopBar active={active} branchId={branchId} onBranch={setBranchId} onNavigate={navigate} onSignOut={onSignOut} onDemo={connected ? undefined : () => setDemo(true)} onSearch={openSearch} />
        {banners}
        <main className="merchant-main flex min-h-0 flex-1 flex-col overflow-x-hidden bg-white">{serverData ? <ShopDataGate page={active} status={ent.effective.mode === "locked" ? { ...data, state: "ready" } : data}>{renderPage()}</ShopDataGate> : renderPage()}</main>
        <BottomTabs isHidden={isHidden} active={active} onNavigate={navigate} onMore={() => setMore(true)} />
      </div>
      <Drawer open={drawer} onClose={() => setDrawer(false)} active={active} onNavigate={navigate} isLocked={isLocked} isHidden={isHidden} />
      <CommandPalette open={search} onClose={() => setSearch(false)} onNavigate={navigate} isLocked={isLocked} isHidden={isHidden} />
      <MoreSheet open={more} onClose={() => setMore(false)} active={active} onNavigate={navigate} isLocked={isLocked} isHidden={isHidden} />
      <DemoControls open={demo} onClose={() => setDemo(false)} />
    </div>
    </ShopSwitchProvider>
    </MerchantNav.Provider>
  );
}
