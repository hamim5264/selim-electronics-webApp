import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import en, { type MessageKey } from "./en";
import bn from "./bn";
import { formatDate, formatMoney, formatMoneyShort, formatNumber, type DigitStyle, type Lang } from "./format";
import { say, useBrand } from "../brand";

export * from "./format";
export type { MessageKey } from "./en";

export type LocaleSettings = { lang: Lang; uiDigits: DigitStyle; receiptDigits: DigitStyle; calendar: "gregorian" | "bangla" };

const KEY = "devengine_locale_v1";
const DEFAULTS: LocaleSettings = { lang: "en", uiDigits: "en", receiptDigits: "en", calendar: "gregorian" };

function load(): LocaleSettings {
  let saved: Partial<LocaleSettings> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<LocaleSettings>;
  } catch {
    /* ignore */
  }
  // ?lang=bn or ?lang=en in a shared link wins over the saved choice
  const fromUrl = new URLSearchParams(window.location.search).get("lang");
  if (fromUrl === "bn" || fromUrl === "en") saved = { ...saved, lang: fromUrl, uiDigits: fromUrl };
  return { ...DEFAULTS, ...saved };
}

type Vars = Record<string, string | number>;
type Ctx = {
  settings: LocaleSettings;
  setSettings: (patch: Partial<LocaleSettings>) => void;
  t: (key: MessageKey, vars?: Vars) => string;
  /** inline pair for module screens: tr("Products", "পণ্য") */
  tr: (en: string, bn: string, vars?: Vars) => string;
  bn: boolean;
  money: (paisa: number, opts?: { decimals?: 0 | 2 }) => string;
  moneyShort: (paisa: number) => string;
  num: (n: number, decimals?: number) => string;
  date: (iso: string | Date, time?: boolean) => string;
};

const LocaleContext = createContext<Ctx | null>(null);
const warned = new Set<string>();

let fontLoaded = false;
function ensureBanglaFont() {
  if (fontLoaded) return;
  fontLoaded = true;
  // Loaded only when Bangla is switched on, to keep the English bundle small.
  void import("@fontsource/noto-sans-bengali/400.css");
  void import("@fontsource/noto-sans-bengali/500.css");
  void import("@fontsource/noto-sans-bengali/600.css");
  void import("@fontsource/noto-sans-bengali/700.css");
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [settings, setState] = useState<LocaleSettings>(load);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(settings));
    document.documentElement.lang = settings.lang === "bn" ? "bn" : "en";
    if (settings.lang === "bn") ensureBanglaFont();
  }, [settings]);

  const setSettings = useCallback((patch: Partial<LocaleSettings>) => {
    setState(prev => {
      const next = { ...prev, ...patch };
      // Choosing Bangla also switches on-screen digits unless the user set them separately.
      if (patch.lang && !patch.uiDigits) next.uiDigits = patch.lang;
      return next;
    });
  }, []);

  const { name } = useBrand();
  const value = useMemo<Ctx>(() => {
    const dict = settings.lang === "bn" ? bn : {};
    const t = (key: MessageKey, vars?: Vars) => {
      let s = (dict as Record<string, string>)[key];
      if (s === undefined) {
        if (settings.lang === "bn" && import.meta.env.DEV && !warned.has(key)) {
          warned.add(key);
          console.info(`[i18n] missing bn: ${key}`);
        }
        s = en[key] ?? key;
      }
      s = say(s);
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
      return s;
    };
    const d = settings.uiDigits;
    return {
      settings,
      setSettings,
      t,
      tr: (en, bnText, vars) => {
        let s = say(settings.lang === "bn" ? bnText : en);
        if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
        return s;
      },
      bn: settings.lang === "bn",
      money: (p, o) => formatMoney(p, { digits: d, ...o }),
      moneyShort: p => formatMoneyShort(p, { digits: d }),
      num: (n, decimals) => formatNumber(n, { digits: d, decimals }),
      date: (iso, time) => formatDate(iso, { digits: d, time }),
    };
  }, [settings, setSettings, name]); // eslint-disable-line react-hooks/exhaustive-deps -- `name`: the texts say it

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Ctx {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used inside <LocaleProvider>");
  return ctx;
}

export function useT() {
  return useLocale().t;
}
