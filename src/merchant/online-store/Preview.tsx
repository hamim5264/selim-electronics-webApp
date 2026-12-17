// The theme editor's preview: the shop's draft with its own products.
import { useEffect, useMemo, useRef, useState } from "react";
import type { StorePreview } from "@devengine/contracts/online-store";
import type { ThemeDoc } from "@devengine/core/storefront";
import { useShop } from "../../data/shop/store";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { demoInfo } from "../../storefront/demoStore";
import StoreFrame, { type Device } from "../../storefront/StoreFrame";
import { sampleOf } from "./samples";
import { useOnlineStore } from "./store";

export type { Device };

/** The products the draft's sections would show. Asked again only when those sections change. */
function useSections(theme: ThemeDoc): StorePreview["sections"] {
  const { preview } = useOnlineStore();
  const ask = useRef(preview); ask.current = preview;
  const doc = useRef(theme); doc.current = theme;
  const [sections, setSections] = useState<StorePreview["sections"]>({});
  const key = JSON.stringify(theme.home.filter(s => s.type === "products" || s.type === "flash_sale" || s.type === "menu").map(({ id, type, hidden, settings: { source, categoryId, ids, count } }) => [id, type, hidden, source, categoryId, ids, count]));
  useEffect(() => {
    let on = true;
    const id = setTimeout(() => { ask.current(doc.current).then(s => { if (on) setSections(s); }, () => undefined); }, 250); // a failed try keeps what is shown; the next change asks again
    return () => { on = false; clearTimeout(id); };
  }, [key]);
  return sections;
}

export default function Preview({ theme, device, at = null }: { theme: ThemeDoc; device: Device; /** the section being edited */ at?: string | null }) {
  const st = useOnlineStore();
  const { tenant } = useEntitlement();
  const { settings: ui } = useLocale();
  const db = useShop(d => d);
  const sections = useSections(theme);
  const { settings, menus, pages } = st;
  const info = useMemo(() => demoInfo(tenant, { ...db, store: { ...db.store, settings, menus, pages, status: "live" } }, { theme, locked: false, online: !!st.gateway, accounts: true, paused: false }), [tenant, db, settings, menus, pages, theme, st.gateway]);
  const [lang, setLang] = useState(ui.lang);

  return <StoreFrame info={info} sections={sections} device={device} lang={lang} setLang={setLang} at={at} samples={sampleOf} />;
}
