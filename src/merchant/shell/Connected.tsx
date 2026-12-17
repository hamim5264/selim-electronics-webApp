// Connected mode: pages that need the shop's data wait for it.
import { useShopTenant } from "../../data/shop/store";
import { openShop, type ShopStatus } from "../../data/shop/connected";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";

const NEEDS_DATA = new Set(["dashboard", "home", "pos", "sales", "cash", "customers", "settings", "onboarding", "products", "categories", "labels", "inventory", "transfers", "purchases", "suppliers", "supplier-payables", "khata", "customer-dues", "gift-cards", "loyalty", "promotions", "expenses", "orders", "delivery", "online-store", "staff", "employees", "me", "notifications", "finance", "reports", "unfinished", "campaigns"]);

const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8"><div className="mx-auto max-w-xl rounded-3xl border border-neutral-200 bg-white p-8 text-center sm:p-10">{children}</div></div>
);

/** Waits for the shop's data before a page that works with them. */
export function ShopDataGate({ page, status, children }: { page: string; status: ShopStatus; children: React.ReactNode }) {
  const { tr } = useLocale();
  const t = useShopTenant();
  if (!NEEDS_DATA.has(page) || status.state === "ready") return children;
  if (status.state === "error") {
    return (
      <Frame>
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600"><Icon name="alertCircle" size={22} /></span>
        <h2 className="mt-5 text-[20px] font-bold text-black">{tr("The shop's data didn't load", "দোকানের তথ্য লোড হয়নি")}</h2>
        <p className="mt-2 text-[14px] text-neutral-600">{status.error}</p>
        <div className="mt-6"><Button onClick={() => void openShop(t)}>{tr("Try again", "আবার চেষ্টা")}</Button></div>
      </Frame>
    );
  }
  return <div className="flex flex-1 items-center justify-center p-10"><span className="h-8 w-8 animate-spin rounded-full border-2 border-black border-t-brand" role="status" aria-label={tr("Loading", "লোড হচ্ছে")} /></div>;
}
