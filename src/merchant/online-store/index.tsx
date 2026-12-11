// Online store module: /:shop/admin/online-store[/editor|pages|navigation|settings|domain] (docs/phase-F §4).
import { FeatureGate } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { Page, Tabs, useMerchantNav } from "../kit";
import { NavigationEditor, PagesList } from "./Content";
import DomainPanel from "./Domain";
import Overview from "./Overview";
import StoreSettingsPanel from "./StoreSettings";
import ThemeEditor from "./ThemeEditor";

type Tab = "overview" | "pages" | "navigation" | "settings" | "domain";

export default function OnlineStoreModule({ sub }: { sub: string[] }) {
  const { tr } = useLocale();
  const { go } = useMerchantNav();
  if (sub[0] === "editor") return <FeatureGate feature="storefront.basic"><ThemeEditor onClose={() => go("online-store")} /></FeatureGate>;
  const tabs: { value: Tab; label: string }[] = [
    { value: "overview", label: tr("Overview", "সারসংক্ষেপ") },
    { value: "pages", label: tr("Pages", "পেজ") },
    { value: "navigation", label: tr("Navigation", "মেনু") },
    { value: "settings", label: tr("Settings", "সেটিংস") },
    { value: "domain", label: tr("Domain", "ডোমেইন") },
  ];
  const tab = (tabs.some(t => t.value === sub[0]) ? sub[0] : "overview") as Tab;
  return (
    <Page title={tr("Online store", "অনলাইন স্টোর")} subtitle={tr("Your website: theme, pages, checkout and domain", "আপনার ওয়েবসাইট: থিম, পেজ, চেকআউট ও ডোমেইন")}
      tabs={<Tabs value={tab} onChange={v => go(v === "overview" ? "online-store" : `online-store/${v}`)} tabs={tabs} />}>
      <FeatureGate feature="storefront.basic">
        {tab === "overview" && <Overview />}
        {tab === "pages" && <PagesList />}
        {tab === "navigation" && <NavigationEditor />}
        {tab === "settings" && <StoreSettingsPanel />}
        {tab === "domain" && <FeatureGate feature="storefront.custom_domain"><DomainPanel /></FeatureGate>}
      </FeatureGate>
    </Page>
  );
}
