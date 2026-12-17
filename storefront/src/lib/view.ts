// Which version of a page: its language, and whether the shop has the whole host name or a place under it. proxy.ts puts
// this in front of every path ("/en-h/selim/p/fan"), so each version is kept in the cache on its own.
import type { Lang } from "@devengine/core/format";

export const LANG_COOKIE = "de_lang";
export type View = { lang: Lang; /** "" on the shop's own host name, "/<shop>" on a shared one */ base: string };
export const viewKey = (lang: Lang, shared: boolean) => `${lang}-${shared ? "p" : "h"}`;
export function readView(key: string, shop: string): View | null {
  const m = /^(en|bn)-([hp])$/.exec(key);
  return m ? { lang: m[1] as Lang, base: m[2] === "p" ? `/${shop}` : "" } : null;
}
