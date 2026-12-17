import { ClosedStore, StoreShell } from "@devengine/storefront-ui/layout";
import { shopOf, type ShopParams } from "../../../../lib/page";

/** Everything a visitor sees only while the shop's website is published. */
export default async function OpenLayout({ params, children }: { params: Promise<ShopParams>; children: React.ReactNode }) {
  const { info } = await shopOf(params);
  return info.status === "live" ? <StoreShell>{children}</StoreShell> : <ClosedStore info={info} />;
}
