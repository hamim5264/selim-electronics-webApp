// Delivery module: /:shop/admin/delivery[/cod|couriers|zones|disputes]
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { Page, Tabs, useMerchantNav } from "../kit";
import CodRecon from "./CodRecon";
import Couriers from "./Couriers";
import DeliveryHome from "./DeliveryHome";
import Disputes from "./Disputes";
import Zones from "./Zones";

type Tab = "overview" | "cod" | "couriers" | "zones" | "disputes";

export default function DeliveryModule({ sub }: { sub: string[] }) {
  const { tr } = useLocale();
  const { can } = useEntitlement();
  const { go } = useMerchantNav();
  const tabs: { value: Tab; label: string }[] = [
    { value: "overview", label: tr("Overview", "সারসংক্ষেপ") },
    { value: "cod", label: tr("COD", "সিওডি") },
    { value: "couriers", label: tr("Couriers", "কুরিয়ার") },
    { value: "zones", label: tr("Zones & charges", "জোন ও চার্জ") },
    ...(can("delivery.cod_reconcile") ? [{ value: "disputes" as Tab, label: tr("Disputes", "বিরোধ") }] : []),
  ];
  const tab = (tabs.some(t => t.value === sub[0]) ? sub[0] : "overview") as Tab;
  return (
    <Page title={tr("Delivery", "ডেলিভারি")} subtitle={tr("Couriers, charges, cash on delivery and returns", "কুরিয়ার, চার্জ, ক্যাশ অন ডেলিভারি ও ফেরত")}
      tabs={<Tabs value={tab} onChange={v => go(v === "overview" ? "delivery" : `delivery/${v}`)} tabs={tabs} />}>
      {tab === "overview" && <DeliveryHome />}
      {tab === "cod" && <CodRecon />}
      {tab === "couriers" && <Couriers />}
      {tab === "zones" && <Zones />}
      {tab === "disputes" && <Disputes />}
    </Page>
  );
}
