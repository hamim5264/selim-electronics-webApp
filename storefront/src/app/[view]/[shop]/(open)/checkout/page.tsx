import type { Metadata } from "next";
import { CheckoutPage } from "@devengine/storefront-ui/checkout";
import { metaOf, shopOf, type ShopParams } from "../../../../../lib/page";

export const revalidate = 60;
export async function generateMetadata({ params }: { params: Promise<ShopParams> }): Promise<Metadata> {
  const { info, view } = await shopOf(params);
  return metaOf(info, view, { path: "checkout", title: view.lang === "bn" ? "চেকআউট" : "Checkout", hidden: true });
}
export default function Page() {
  return <CheckoutPage />;
}
