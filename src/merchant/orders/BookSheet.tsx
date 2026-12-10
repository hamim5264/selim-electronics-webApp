// Book a courier for one or many packed orders (docs/phase-E §4). Each order is booked on its own: one failure
// doesn't stop the rest, and the result lists what happened to every order.
import { useMemo, useState } from "react";
import { errorText, useShopRun } from "../../data/shop/actions";
import { ADAPTERS, COURIERS, courierMeta } from "../../data/shop/couriers";
import { bookShipmentTx, bulkTx, type BulkResult } from "../../data/shop/orders";
import { useShop } from "../../data/shop/store";
import type { CourierKey, Order } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { PlanNote } from "../kit";

export default function BookSheet({ orders, onClose, onBooked }: { orders: Order[]; onClose: () => void; onBooked?: (ok: Order[]) => void }) {
  const { tr, bn, money, num } = useLocale();
  const { can } = useEntitlement();
  const toast = useToast();
  const run = useShopRun();
  const accounts = useShop(d => d.courierAccounts);
  const defaultCourier = useShop(d => d.settings.orders.defaultCourier);
  const api = can("delivery.courier_api");
  const options = COURIERS.filter(c => c.key === "manual" || (api && accounts.some(a => a.courier === c.key)));
  const [courier, setCourier] = useState<CourierKey>(api && defaultCourier && options.some(o => o.key === defaultCourier) ? defaultCourier : options[0]?.key ?? "manual");
  const [weights, setWeights] = useState<Record<string, string>>(() => Object.fromEntries(orders.map(o => [o.id, String(o.weightKg)])));
  const [areas, setAreas] = useState<Record<string, string>>({});
  const [tracking, setTracking] = useState<Record<string, string>>({});
  const [results, setResults] = useState<BulkResult[] | null>(null);
  const meta = courierMeta(courier);
  const unmapped = useMemo(() => new Set(orders.filter(o => !ADAPTERS[courier].mapArea(o.shipTo)).map(o => o.id)), [orders, courier]);
  const tooMany = orders.length > meta.bulkMax;
  const ready = orders.every(o => Number(weights[o.id]) > 0 && (!unmapped.has(o.id) || (areas[o.id] ?? "").trim()) && (courier !== "manual" || (tracking[o.id] ?? "").trim()));

  const book = () => {
    try {
      let out: BulkResult[] = [];
      run((d, ctx) => { const r = bulkTx(d, orders.map(o => o.id), (x, id) => bookShipmentTx(x, id, { courier, weightKg: Number(weights[id]), areaRef: areas[id], trackingCode: tracking[id] }, ctx)); out = r.results; return r.db; });
      setResults(out);
      const ok = out.filter(r => r.ok).length;
      toast(ok === out.length ? tr(`${ok} parcel${ok === 1 ? "" : "s"} booked with ${meta.name}`, `${meta.nameBn}-এ ${num(ok)}টি পার্সেল বুক হয়েছে`) : tr(`${ok} booked, ${out.length - ok} need attention`, `${num(ok)}টি বুক হয়েছে, ${num(out.length - ok)}টিতে সমস্যা`), ok === out.length ? "success" : "error");
      if (ok === out.length) { onBooked?.(orders); onClose(); }
    } catch (e) { toast(errorText(e), "error"); }
  };

  return (
    <Sheet open onClose={onClose} width={520} title={orders.length === 1 ? tr(`Book courier · ${orders[0].orderNo}`, `কুরিয়ার বুক · ${orders[0].orderNo}`) : tr(`Book ${orders.length} parcels`, `${num(orders.length)}টি পার্সেল বুক`)}
      footer={<div className="flex gap-2"><Button variant="secondary" onClick={onClose}>{tr("Close", "বন্ধ")}</Button><Button block icon="truck" disabled={!ready || tooMany} onClick={book}>{tr(`Book with ${meta.name}`, `${meta.nameBn}-এ বুক করুন`)}</Button></div>}>
      <div className="space-y-4">
        <Select label={tr("Courier", "কুরিয়ার")} value={courier} onChange={v => { setCourier(v as CourierKey); setResults(null); }}
          options={options.map(c => ({ value: c.key, label: `${bn ? c.nameBn : c.name}${c.key === defaultCourier ? tr(" (default)", " (ডিফল্ট)") : ""}` }))} />
        {!api && <PlanNote>{tr("Booking through the courier's API (no copying, live tracking) is in Growth. Here you book on the courier's site and type the tracking number.", "কুরিয়ার এপিআই দিয়ে বুকিং (লাইভ ট্র্যাকিং সহ) গ্রোথ প্ল্যানে। এখানে কুরিয়ারের সাইটে বুক করে ট্র্যাকিং নম্বর লিখুন।")}</PlanNote>}
        {tooMany && <p className="text-[12.5px] font-semibold text-red-600">{tr(`${meta.name} takes at most ${meta.bulkMax} parcels at once: select fewer.`, `${meta.nameBn} একবারে সর্বোচ্চ ${num(meta.bulkMax)}টি নেয়।`)}</p>}
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
          {orders.map(o => {
            const res = results?.find(r => r.id === o.id);
            return (
              <li key={o.id} className="space-y-2 p-3">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold text-black">{o.orderNo} · {o.shipTo.name}</span><span className="block truncate text-[12px] text-neutral-500">{o.shipTo.district}{o.shipTo.upazila ? `, ${o.shipTo.upazila}` : ""} · COD {money(o.payment.codAmount)}</span></span>
                  {res && <StatusBadge tone={res.ok ? "success" : "danger"}>{res.ok ? tr("Booked", "বুক হয়েছে") : tr("Failed", "ব্যর্থ")}</StatusBadge>}
                </div>
                {res?.error && <p className="text-[12px] font-semibold text-red-600">{res.error}</p>}
                <div className="grid grid-cols-2 gap-2">
                  <TextInput label={tr("Weight (kg)", "ওজন (কেজি)")} inputMode="decimal" value={weights[o.id] ?? ""} onChange={e => setWeights({ ...weights, [o.id]: e.target.value })} />
                  {courier === "manual" ? <TextInput label={tr("Tracking number", "ট্র্যাকিং নম্বর")} value={tracking[o.id] ?? ""} onChange={e => setTracking({ ...tracking, [o.id]: e.target.value })} />
                    : unmapped.has(o.id) ? <TextInput label={tr("Courier area", "কুরিয়ার এরিয়া")} hint={tr(`${meta.name} doesn't know this district yet`, "এই জেলা এখনো ম্যাপ হয়নি")} value={areas[o.id] ?? ""} onChange={e => setAreas({ ...areas, [o.id]: e.target.value })} />
                    : <div className="self-end pb-2 text-[12px] text-neutral-500">{tr("Area matched automatically", "এরিয়া আপনাআপনি মিলেছে")}</div>}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-[12px] text-neutral-500">{tr("Booking takes the stock out of the branch. If the courier cancels before pickup, it comes back.", "বুক করলে স্টক শাখা থেকে বের হয়। পিকআপের আগে বাতিল হলে স্টক ফেরত আসে।")}</p>
      </div>
    </Sheet>
  );
}
