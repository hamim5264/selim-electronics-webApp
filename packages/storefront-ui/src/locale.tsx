"use client";
// The store's language: English or Bangla, with Bangla digits. The app around it decides where the choice is kept.
import { createContext, useContext, useMemo } from "react";
import { formatDate, formatMoney, formatNumber, type Lang } from "@devengine/core/format";

export type StoreLocale = {
  lang: Lang; setLang: (l: Lang) => void; bn: boolean;
  tr: (en: string, bn: string) => string; money: (paisa: number) => string; num: (n: number) => string; date: (iso: string, time?: boolean) => string;
};
const Ctx = createContext<StoreLocale | null>(null);

export function StoreLocaleProvider({ lang, setLang, children }: { lang: Lang; setLang: (l: Lang) => void; children: React.ReactNode }) {
  const value = useMemo<StoreLocale>(() => ({
    lang, setLang, bn: lang === "bn", tr: (en, bn) => (lang === "bn" ? bn : en),
    money: p => formatMoney(p, { digits: lang }), num: n => formatNumber(n, { digits: lang }), date: (iso, time) => formatDate(iso, { digits: lang, time }),
  }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useLocale(): StoreLocale {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLocale outside the store");
  return v;
}
