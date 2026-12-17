"use client";
// Puts the shared store pages (packages/storefront-ui) on this app: its links, the API, the language cookie.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { StoreInfo } from "@devengine/contracts/storefront";
import type { Lang } from "@devengine/core/format";
import { StoreLocaleProvider } from "@devengine/storefront-ui/locale";
import { StoreProvider, type LinkProps, type StoreEvent } from "@devengine/storefront-ui/store";
import { apiClient } from "./client";
import { adClick, rememberClick, startTrackers, trackEvent, trackPage } from "./trackers";
import { LANG_COOKIE } from "./view";

const NextLink = ({ href, className, onClick, children }: LinkProps) => <Link href={href} className={className} onClick={onClick}>{children}</Link>;

export default function StoreApp({ info, lang: first, base, children }: { info: StoreInfo; lang: Lang; base: string; children: React.ReactNode }) {
  const router = useRouter(), path = usePathname();
  const [lang, setState] = useState(first);
  const server = !!info.growth?.server, tiktokId = info.growth?.tiktokPixelId ?? "", purchase = info.growth?.purchase ?? "placed";
  const client = useMemo(() => apiClient(info.slug, server ? adClick : undefined), [info.slug, server]);
  const onEvent = useCallback((e: StoreEvent) => trackEvent(e, { shop: info.slug, server, purchase }), [info.slug, server, purchase]);
  const nav = useMemo(() => {
    const href = (p: string) => `${base}/${p}`.replace(/(.)\/$/, "$1");
    return { href, go: (p: string) => router.push(href(p)), Link: NextLink };
  }, [base, router]);
  const setLang = useCallback((l: Lang) => {
    document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    setState(l);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    if (lang === "bn") void import("./bangla"); // its letters are loaded only by who reads them
  }, [lang]);
  const { pixelId, ga4Id } = info.settings, live = info.status === "live";
  useEffect(() => {
    if (live && server) rememberClick();
    if (!live || (!pixelId && !ga4Id && !tiktokId)) return;
    const t = setTimeout(() => { startTrackers({ pixelId, ga4Id, tiktokId }); trackPage(); }, 0);
    return () => clearTimeout(t);
  }, [live, pixelId, ga4Id, tiktokId, server, path]);
  return <StoreLocaleProvider lang={lang} setLang={setLang}><StoreProvider info={info} client={client} nav={nav} onEvent={onEvent}>{children}</StoreProvider></StoreLocaleProvider>;
}
