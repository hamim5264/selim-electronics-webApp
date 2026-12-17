// API mode: shops' websites are an app of their own (storefront/). A link that still points here moves on to it.
import { useEffect } from "react";
import { getAppPath } from "../router/legacyRoute";
import { storefrontUrl } from "../api/config";
import { useLocale } from "../i18n";

export default function ToStore({ slug }: { slug: string }) {
  const { tr } = useLocale();
  const rest = getAppPath().split("/").filter(Boolean).slice(1);
  const to = `${storefrontUrl(slug)}/${(rest[0] === "track" && rest[1] ? ["order", rest[1]] : rest).join("/")}${window.location.search}`;
  useEffect(() => { window.location.replace(to); }, [to]);
  return <main className="flex min-h-dvh items-center justify-center p-6 text-center text-[14px]"><a href={to} className="font-semibold underline">{tr("Open the shop's website", "দোকানের ওয়েবসাইট খুলুন")}</a></main>;
}
