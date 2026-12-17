import type { Metadata } from "next";
import { AccountPage } from "@devengine/storefront-ui/account";
import { metaOf, shopOf, type ShopParams } from "../../../../../lib/page";

export const revalidate = 60;
export async function generateMetadata({ params }: { params: Promise<ShopParams> }): Promise<Metadata> {
  const { info, view } = await shopOf(params);
  return metaOf(info, view, { path: "account", title: view.lang === "bn" ? "আমার অ্যাকাউন্ট" : "My account", hidden: true });
}
export default function Page() {
  return <AccountPage />;
}
