import type { Metadata } from "next";
import { CartPage } from "@devengine/storefront-ui/cart";
import { metaOf, shopOf, type ShopParams } from "../../../../../lib/page";

export const revalidate = 60;
export async function generateMetadata({ params }: { params: Promise<ShopParams> }): Promise<Metadata> {
  const { info, view } = await shopOf(params);
  return metaOf(info, view, { path: "cart", title: view.lang === "bn" ? "আপনার কার্ট" : "Your cart", hidden: true });
}
export default function Page() {
  return <CartPage />;
}
