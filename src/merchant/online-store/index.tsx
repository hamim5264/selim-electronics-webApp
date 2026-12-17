// Online store module: /:shop/admin/online-store[/editor|pages|navigation|settings|domain] (docs/phase-F §4).
import { FeatureGate } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { Page, Tabs, useMerchantNav } from "../kit";
import { NavigationEditor, PagesList } from "./Content";
import DomainPanel from "./Domain";
import Enquiries from "./Enquiries";
import Marketing, { WalletCard } from "./Marketing";
import Reviews from "./Reviews";
import SalesPages from "./SalesPages";
import { shopConnected } from "../../data/shop/connected";
import Overview from "./Overview";
import StoreSettingsPanel from "./StoreSettings";
import ThemeEditor from "./ThemeEditor";
import { OnlineStoreProvider } from "./store";

type Tab = "overview" | "pages" | "navigation" | "settings" | "domain" | "sales-pages" | "reviews" | "marketing" | "enquiries";

export default function OnlineStoreModule({ sub }: { sub: string[] }) {
  const { tr } = useLocale();
  const { go } = useMerchantNav();
  if (sub[0] === "editor") return <FeatureGate feature="storefront.basic"><OnlineStoreProvider><ThemeEditor designs={sub[1] === "designs"} onClose={() => go("online-store")} /></OnlineStoreProvider></FeatureGate>;
  const tabs: { value: Tab; label: string }[] = [
    { value: "overview", label: tr("Overview", "সারসংক্ষেপ") },
    { value: "pages", label: tr("Pages", "পেজ") },
    { value: "navigation", label: tr("Navigation", "মেনু") },
    ...(shopConnected ? [{ value: "enquiries" as const, label: tr("Messages", "বার্তা") }, { value: "sales-pages" as const, label: tr("Sales pages", "সেলস পেজ") }, { value: "reviews" as const, label: tr("Reviews", "রিভিউ") }, { value: "marketing" as const, label: tr("Marketing", "মার্কেটিং") }] : []),
    { value: "settings", label: tr("Settings", "সেটিংস") },
    { value: "domain", label: tr("Domain", "ডোমেইন") },
  ];
  const tab = (tabs.some(t => t.value === sub[0]) ? sub[0] : "overview") as Tab;
  return (
    <Page title={tr("Online store", "অনলাইন স্টোর")} subtitle={tr("Your website: theme, pages, checkout and domain", "আপনার ওয়েবসাইট: থিম, পেজ, চেকআউট ও ডোমেইন")}
      tabs={<Tabs value={tab} onChange={v => go(v === "overview" ? "online-store" : `online-store/${v}`)} tabs={tabs} />}>
      <FeatureGate feature="storefront.basic">
        <OnlineStoreProvider>
          {tab === "overview" && <Overview />}
          {tab === "pages" && <PagesList />}
          {tab === "navigation" && <NavigationEditor />}
          {tab === "sales-pages" && <SalesPages id={sub[1]} />}
          {tab === "enquiries" && <Enquiries />}
          {tab === "reviews" && <Reviews />}
          {tab === "marketing" && <Marketing />}
          {tab === "settings" && <div className="space-y-4">{shopConnected && <WalletCard />}<StoreSettingsPanel /></div>}
          {tab === "domain" && <FeatureGate feature="storefront.custom_domain"><DomainPanel /></FeatureGate>}
        </OnlineStoreProvider>
      </FeatureGate>
    </Page>
  );
}
