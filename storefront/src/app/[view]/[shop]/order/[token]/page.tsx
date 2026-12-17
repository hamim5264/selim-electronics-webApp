// An order's own page. It works although the shop took its website down: people hold the link.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StoreShell } from "@devengine/storefront-ui/layout";
import { OrderPage } from "@devengine/storefront-ui/order";
import { getOrder } from "../../../../../lib/api";
import { metaOf, shopOf, type ShopParams } from "../../../../../lib/page";

type P = { params: Promise<ShopParams & { token: string }> };
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { info, view } = await shopOf(params);
  return { ...metaOf(info, view, { path: "", title: view.lang === "bn" ? "আপনার অর্ডার" : "Your order", hidden: true }), openGraph: undefined, referrer: "no-referrer" };
}
export default async function Order({ params }: P) {
  const { shop } = await shopOf(params), { token } = await params, order = /^[A-Za-z0-9]{16,64}$/.test(token) ? await getOrder(shop, token) : null;
  if (!order) notFound();
  return <StoreShell><OrderPage key={order.token} initial={order} /></StoreShell>;
}
