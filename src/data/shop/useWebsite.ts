// Where the shop's website is and what is set up on it, for the screens outside the online store module.
import { useMemo } from "react";
import { BASE_PATH } from "../../router/legacyRoute";
import { shopConnected } from "./connected";
import { useShop, useShopTenant } from "./store";
import type { Website } from "./types";

const NONE: Website = { url: "", live: false, gateway: null, pixelId: "", ga4Id: "" };
/** The demo's store runs in this app, at /:shop. */
export const demoStoreUrl = (slug: string) => `${typeof window === "undefined" ? "" : window.location.origin}${BASE_PATH}/${slug}`;

export function useWebsite(): Website {
  const { slug } = useShopTenant();
  const site = useShop(d => d.website), store = useShop(d => d.store), gateway = useShop(d => d.settings.pay.gateway), live = useShop(d => d.onboarding.storefrontPublished);
  return useMemo(() => (shopConnected ? site ?? NONE : {
    url: demoStoreUrl(slug), live, gateway: gateway.secretSet && gateway.storeId ? (gateway.mode === "live" ? "live" : "test") : null, pixelId: store.settings.pixelId, ga4Id: store.settings.ga4Id,
  }), [slug, site, store, gateway, live]);
}
