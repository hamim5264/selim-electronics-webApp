import type { Metadata } from "next";
import { TrackPage } from "@devengine/storefront-ui/order";
import { metaOf, shopOf, type ShopParams } from "../../../../../lib/page";

export const revalidate = 60;
export async function generateMetadata({ params }: { params: Promise<ShopParams> }): Promise<Metadata> {
  const { info, view } = await shopOf(params);
  return metaOf(info, view, { path: "track", title: view.lang === "bn" ? "অর্ডার ট্র্যাক করুন" : "Track your order" });
}
export default function Page() {
  return <TrackPage />;
}
