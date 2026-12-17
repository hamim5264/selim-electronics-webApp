import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { POLICY_KINDS, type PolicyKind } from "@devengine/core/storefront";
import { PolicyPage } from "@devengine/storefront-ui/browse";
import { metaOf, shopOf, type ShopParams } from "../../../../../../lib/page";

type P = { params: Promise<ShopParams & { kind: string }> };
export const revalidate = 60;
export const generateStaticParams = () => [];
const TITLE: Record<PolicyKind, [string, string]> = { shipping: ["Shipping policy", "ডেলিভারি নীতি"], returns: ["Returns & refunds", "ফেরত ও রিফান্ড"], privacy: ["Privacy policy", "গোপনীয়তা নীতি"], terms: ["Terms of service", "শর্তাবলি"] };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { info, view } = await shopOf(params), { kind } = await params, t = TITLE[kind as PolicyKind];
  return metaOf(info, view, { path: `policies/${kind}`, title: t?.[view.lang === "bn" ? 1 : 0], hidden: !t });
}
export default async function Policy({ params }: P) {
  const { kind } = await params;
  return POLICY_KINDS.includes(kind as PolicyKind) ? <PolicyPage kind={kind} /> : notFound();
}
