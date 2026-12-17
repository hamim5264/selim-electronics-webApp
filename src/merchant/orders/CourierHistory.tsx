// What connected couriers say about a phone number, next to the shop's own counts. Only couriers that have such a call
// can be asked; when there is none, nothing shows.
import { useEffect, useState } from "react";
import type { CourierHistoryView } from "@devengine/contracts/growth";
import { shopApi, shopConnected } from "../../data/shop/connected";
import { normalizePhone } from "../../data/shop/smartPaste";
import { useShopTenant } from "../../data/shop/store";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";

export default function CourierHistory({ phone }: { phone: string }) {
  const { tr, bn, num, date } = useLocale();
  const t = useShopTenant(), { can } = useEntitlement(), p = normalizePhone(phone), on = shopConnected && can("delivery.courier_history") && !!p;
  const [got, setGot] = useState<{ phone: string; view: CourierHistoryView } | null>(null);
  useEffect(() => {
    if (!on || !p) return;
    let live = true;
    const wait = setTimeout(() => void shopApi<CourierHistoryView>(t, "GET", `/couriers/history?phone=${p}`).then(view => { if (live) setGot({ phone: p, view }); }).catch(() => undefined), 400);
    return () => { live = false; clearTimeout(wait); };
  }, [on, p, t.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on || got?.phone !== p || !got?.view.rows.length) return null;
  return (
    <ul className="mt-2 space-y-1 border-t border-neutral-200 pt-2 text-[12.5px] text-neutral-700">{got.view.rows.map(r => {
      const name = bn ? r.nameBn : r.name, all = r.delivered + r.returned;
      return <li key={r.courier}><b>{tr(`From ${name}`, `${name} থেকে`)}</b>: {r.error ? <span className="text-neutral-500">{tr("no answer now", "এখন উত্তর নেই")}</span> : all === 0 ? tr("no parcels yet", "এখনো পার্সেল নেই") : tr(`${r.delivered} delivered, ${r.returned} returned (${Math.round((r.delivered / all) * 100)}%)`, `${num(r.delivered)} ডেলিভারড, ${num(r.returned)} ফেরত (${num(Math.round((r.delivered / all) * 100))}%)`)}{!r.error && <span className="text-neutral-500"> · {date(r.at)}</span>}</li>;
    })}</ul>
  );
}
