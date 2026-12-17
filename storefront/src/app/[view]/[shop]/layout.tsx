import type { Metadata } from "next";
import StoreApp from "../../../lib/StoreApp";
import { shopOf, type ShopParams } from "../../../lib/page";

export const generateStaticParams = () => [];
/** The browser tab shows the shop's own icon, else its logo, else its first letter in its colour. */
export async function generateMetadata({ params }: { params: Promise<ShopParams> }): Promise<Metadata> {
  const { info } = await shopOf(params), letter = ([...info.name.trim()][0] ?? "S").toUpperCase().replace(/[<>&"']/g, "S"), color = /^#[0-9a-f]{3,8}$/i.test(info.theme.tokens.primary) ? info.theme.tokens.primary : "#0a0a0a";
  const own = info.favicon ?? info.logo;
  if (own) return { icons: { icon: { url: own, type: "image/png" }, apple: own } };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${color}"/><text x="32" y="45" font-family="system-ui,sans-serif" font-size="38" font-weight="800" text-anchor="middle" fill="#fff">${letter}</text></svg>`;
  return { icons: { icon: `data:image/svg+xml,${encodeURIComponent(svg)}` } };
}

export default async function ShopLayout({ params, children }: { params: Promise<ShopParams>; children: React.ReactNode }) {
  const { info, view } = await shopOf(params);
  return <StoreApp info={info} lang={view.lang} base={view.base}>{children}</StoreApp>;
}
