// Book a courier for one or many packed orders (docs/phase-E §4). Each order is booked on its own: one failure
// doesn't stop the rest, and the result lists what happened to every order. In connected mode the couriers, their keys
// and the areas they want come from the server, so a courier that Super Admin adds later shows up here by itself.
import { useEffect, useMemo, useRef, useState } from "react";
import type { AreaList, CourierView } from "@devengine/contracts/delivery";
import { errorText } from "../../data/shop/actions";
import { shopConnected } from "../../data/shop/connected";
import { ADAPTERS, COURIERS, courierMeta } from "../../data/shop/couriers";
import { forEachOrder, useOrderActions, type EachResult } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { CourierKey, Order } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { photoToDataUrl } from "../customers/EntrySheet";
import { PlanNote, useMerchantNav } from "../kit";

type Area = Record<string, { id: string; name: string }>;
type AreaLoader = (q: Record<string, string>) => Promise<AreaList>;
/** Courier lists are asked for a few at a time, and once per place. */
function useAreaLoader(courier: CourierKey): AreaLoader {
  const { areas } = useOrderActions();
  return useMemo(() => {
    const seen = new Map<string, Promise<AreaList>>(), lanes = [0, 1, 2, 3].map(() => Promise.resolve() as Promise<unknown>);
    let n = 0;
    return q => {
      const key = JSON.stringify(q);
      let got = seen.get(key);
      if (!got) {
        const lane = n++ % lanes.length;
        got = lanes[lane].then(() => areas(courier, q));
        lanes[lane] = got.catch(() => seen.delete(key)); // asked again next time
        seen.set(key, got);
      }
      return got;
    };
  }, [areas, courier]);
}

export default function BookSheet({ orders, onClose, onBooked }: { orders: Order[]; onClose: () => void; onBooked?: (ok: Order[]) => void }) {
  const { tr, bn, money, num } = useLocale();
  const { can, planName } = useEntitlement();
  const { go } = useMerchantNav();
  const toast = useToast();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const accounts = useShop(d => d.courierAccounts);
  const views = useShop(d => d.couriers);
  const demoDefault = useShop(d => d.settings.orders.defaultCourier);
  const api = can("delivery.courier_api");
  const defaultCourier = shopConnected ? accounts.find(a => a.isDefault)?.courier ?? null : demoDefault;
  const options: { key: CourierKey; name: string; nameBn: string; api: boolean; view?: CourierView }[] = shopConnected
    ? (views ?? []).filter(c => !c.api || (api && c.account)).map(c => ({ ...c, view: c }))
    : COURIERS.filter(c => c.key === "manual" || (api && accounts.some(a => a.courier === c.key)));
  const last = orders.length === 1 ? orders[0].booking?.courier : undefined;
  const first = [last, defaultCourier].find(k => k && options.some(o => o.key === k)) ?? options[0]?.key ?? "manual";
  const [courier, setCourier] = useState<CourierKey>(first);
  const [weights, setWeights] = useState<Record<string, string>>(() => Object.fromEntries(orders.map(o => [o.id, String(o.weightKg)])));
  const [areas, setAreas] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<Record<string, Area>>({});
  const [tracking, setTracking] = useState<Record<string, string>>({});
  const [again, setAgain] = useState<Set<string>>(new Set());
  const [typing, setTyping] = useState<Set<string>>(new Set());
  const [photo, setPhoto] = useState<string>();
  const [results, setResults] = useState<Record<string, EachResult>>({});
  const loadAreas = useAreaLoader(courier);
  const chosen = options.find(o => o.key === courier);
  const name = chosen ? (bn ? chosen.nameBn : chosen.name) : courier;
  const byHand = chosen ? !chosen.api : courier === "manual";
  const levels = chosen?.view?.areas ?? [];
  const unmapped = useMemo(() => new Set(shopConnected ? [] : orders.filter(o => !ADAPTERS[courier].mapArea(o.shipTo)).map(o => o.id)), [orders, courier]);
  const bulkMax = shopConnected ? 200 : courierMeta(courier).bulkMax;
  const tooMany = orders.length > bulkMax && (shopConnected || orders.length > 1);
  const now = (o: Order) => results[o.id]?.order ?? o; // what the last try did to it
  const left = orders.filter(o => !results[o.id]?.ok);
  const unsure = (o: Order) => now(o).booking?.state === "unsure";
  const number = (o: Order) => (tracking[o.id] ?? "").trim();
  const ready = (o: Order) => Number(weights[o.id]) > 0 && (byHand || (typing.has(o.id) && !!number(o)) || (unsure(o) && !!number(o))
    ? !!number(o)
    : (!unsure(o) || again.has(o.id)) && (!unmapped.has(o.id) || !!(areas[o.id] ?? "").trim()) && levels.every(l => l.optional || picked[o.id]?.[l.key]));
  const allReady = left.length > 0 && left.every(ready);

  const book = () => void saving(async () => {
    const out = await forEachOrder(left, o => actions.book(o.id, {
      courier, weightKg: Number(weights[o.id]), areaRef: areas[o.id], trackingCode: byHand || typing.has(o.id) || unsure(o) ? number(o) || undefined : undefined, area: picked[o.id] ?? {},
      again: unsure(o) && again.has(o.id), weightPhoto: orders.length === 1 ? photo : undefined,
    }), r => setResults(x => ({ ...x, [r.id]: r })));
    const ok = out.filter(r => r.ok).length;
    toast(ok === out.length ? tr(`${ok} parcel${ok === 1 ? "" : "s"} booked with ${name}`, `${name}-এ ${num(ok)}টি পার্সেল বুক হয়েছে`) : tr(`${ok} booked, ${out.length - ok} need attention`, `${num(ok)}টি বুক হয়েছে, ${num(out.length - ok)}টিতে সমস্যা`), ok === out.length ? "success" : "error");
    if (ok === out.length) { onBooked?.(orders); onClose(); }
  });
  const flip = (set: typeof setAgain, id: string) => set(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <Sheet open onClose={() => { if (!busy) onClose(); }} width={520} title={orders.length === 1 ? tr(`Book courier · ${orders[0].orderNo}`, `কুরিয়ার বুক · ${orders[0].orderNo}`) : tr(`Book ${orders.length} parcels`, `${num(orders.length)}টি পার্সেল বুক`)}
      footer={<div className="flex gap-2"><Button variant="secondary" disabled={busy} onClick={onClose}>{tr("Close", "বন্ধ")}</Button><Button block icon="truck" loading={busy} disabled={!allReady || tooMany} onClick={book}>{Object.keys(results).length && left.length < orders.length ? tr(`Try the other ${left.length} again`, `বাকি ${num(left.length)}টি আবার চেষ্টা`) : byHand ? tr("Save and mark shipped", "সেভ করে পাঠানো দেখান") : tr(`Book with ${name}`, `${name}-এ বুক করুন`)}</Button></div>}>
      <div className="space-y-4">
        <Select label={tr("Courier", "কুরিয়ার")} value={courier} onChange={v => { setCourier(v); setPicked({}); setTyping(new Set()); setResults(x => Object.fromEntries(Object.entries(x).filter(([, r]) => r.ok))); }}
          options={options.map(c => ({ value: c.key, label: `${bn ? c.nameBn : c.name}${c.key === defaultCourier ? tr(" (default)", " (ডিফল্ট)") : ""}` }))} />
        {!api && <PlanNote>{tr(`Booking through the courier's API (no copying, live tracking) is in the ${planName("delivery.courier_api", bn)} plan. Here you book on the courier's site and type the tracking number.`, `কুরিয়ার এপিআই দিয়ে বুকিং (লাইভ ট্র্যাকিং সহ) ${planName("delivery.courier_api", bn)} প্ল্যানে। এখানে কুরিয়ারের সাইটে বুক করে ট্র্যাকিং নম্বর লিখুন।`)}</PlanNote>}
        {shopConnected && api && !options.some(o => o.api) && <p className="text-[12.5px] text-neutral-600">{tr("No courier is connected yet.", "এখনো কোনো কুরিয়ার যুক্ত নেই।")} <button className="font-semibold text-black underline" onClick={() => go("delivery/couriers")}>{tr("Connect one", "যুক্ত করুন")}</button></p>}
        {chosen?.view?.account?.status === "error" && <p role="alert" className="text-[12.5px] font-semibold text-red-600">{tr(`${name} refused your keys the last time`, `${name} শেষবার আপনার কী নেয়নি`)}{chosen.view.account.problem ? `: ${chosen.view.account.problem}` : ""}</p>}
        {chosen?.view?.account?.sandbox && <p className="text-[12.5px] font-semibold text-amber-700">{tr("Test server: no rider comes for these parcels.", "টেস্ট সার্ভার: এই পার্সেল নিতে কেউ আসবে না।")}</p>}
        {tooMany && <p className="text-[12.5px] font-semibold text-red-600">{tr(`${name} takes at most ${bulkMax} parcels at once: select fewer.`, `${name} একবারে সর্বোচ্চ ${num(bulkMax)}টি নেয়।`)}</p>}
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
          {orders.map(o => {
            const res = results[o.id], stuck = unsure(o), hand = byHand || stuck || typing.has(o.id);
            return (
              <li key={o.id} className="space-y-2 p-3">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold text-black">{o.orderNo} · {o.shipTo.name}</span><span className="block truncate text-[12px] text-neutral-500">{o.shipTo.district}{o.shipTo.upazila ? `, ${o.shipTo.upazila}` : ""} · COD {money(o.payment.codAmount)}</span></span>
                  {res && <StatusBadge tone={res.ok ? "success" : "danger"}>{res.ok ? tr("Booked", "বুক হয়েছে") : tr("Failed", "ব্যর্থ")}</StatusBadge>}
                </div>
                {res?.error && <p className="text-[12px] font-semibold text-red-600">{res.error}</p>}
                {!res?.ok && <>
                  <div className="grid grid-cols-2 gap-2">
                    <TextInput label={tr("Weight (kg)", "ওজন (কেজি)")} inputMode="decimal" value={weights[o.id] ?? ""} onChange={e => setWeights({ ...weights, [o.id]: e.target.value })} />
                    {hand ? <TextInput label={byHand ? tr("Tracking number", "ট্র্যাকিং নম্বর") : tr(`Number in ${name}'s panel`, `${name} প্যানেলের নম্বর`)} value={tracking[o.id] ?? ""} onChange={e => setTracking({ ...tracking, [o.id]: e.target.value })} />
                      : unmapped.has(o.id) ? <TextInput label={tr("Courier area", "কুরিয়ার এরিয়া")} hint={tr(`${name} doesn't know this district yet`, "এই জেলা এখনো ম্যাপ হয়নি")} value={areas[o.id] ?? ""} onChange={e => setAreas({ ...areas, [o.id]: e.target.value })} />
                      : !shopConnected ? <div className="self-end pb-2 text-[12px] text-neutral-500">{tr("Area matched automatically", "এরিয়া আপনাআপনি মিলেছে")}</div> : null}
                  </div>
                  {stuck && !number(o) && (
                    <label className="flex items-start gap-2 text-[12.5px] text-neutral-700"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-black" checked={again.has(o.id)} onChange={() => flip(setAgain, o.id)} />
                      {tr(`The last try got no answer. I looked in the ${name} panel and the parcel isn't there: book it again.`, `শেষবার উত্তর আসেনি। ${name} প্যানেলে দেখেছি, পার্সেলটি নেই: আবার বুক করুন।`)}</label>
                  )}
                  {levels.length > 0 && !(hand && number(o)) && !(typing.has(o.id) && !stuck) && <AreaPicker key={courier} order={o} levels={levels} load={loadAreas} value={picked[o.id] ?? {}} onChange={f => setPicked(x => ({ ...x, [o.id]: f(x[o.id] ?? {}) }))} />}
                  {shopConnected && !byHand && !stuck && orders.length === 1 && <button type="button" className="text-[12px] font-semibold text-neutral-600 underline" onClick={() => flip(setTyping, o.id)}>{typing.has(o.id) ? tr(`Book it with ${name} instead`, `বরং ${name}-এ বুক করুন`) : tr(`Already booked in ${name}'s own panel? Type the number`, `${name}-এর প্যানেলে আগেই বুক করেছেন? নম্বর লিখুন`)}</button>}
                </>}
              </li>
            );
          })}
        </ul>
        {shopConnected && orders.length === 1 && (
          <label className="block">
            <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{tr("Photo on the scale (optional)", "ওজনের ছবি (ঐচ্ছিক)")}</span>
            <input type="file" accept="image/*" capture="environment" className="block w-full text-[12.5px]" onChange={async e => { const f = e.target.files?.[0]; try { setPhoto(f ? await photoToDataUrl(f) : undefined); } catch (x) { toast(errorText(x), "error"); } }} />
            <span className="mt-1 block text-[12px] text-neutral-500">{tr("Helps when the courier charges for more weight.", "কুরিয়ার বেশি ওজনের চার্জ করলে কাজে লাগবে।")}</span>
            {photo && <img src={photo} alt="" className="mt-2 h-24 rounded-xl border border-neutral-200 object-cover" />}
          </label>
        )}
        <p className="text-[12px] text-neutral-500">{tr("Booking takes the stock out of the branch. If the courier cancels before pickup, it comes back.", "বুক করলে স্টক শাখা থেকে বের হয়। পিকআপের আগে বাতিল হলে স্টক ফেরত আসে।")}</p>
      </div>
    </Sheet>
  );
}

/** The courier's own areas, from big to small. The one that fits the address is chosen by itself. */
function AreaPicker({ order, levels, load, value, onChange }: { order: Order; levels: CourierView["areas"]; load: AreaLoader; value: Area; onChange: (f: (a: Area) => Area) => void }) {
  const { tr, bn } = useLocale();
  const [lists, setLists] = useState<Record<string, AreaList["items"]>>({});
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const change = useRef(onChange);
  change.current = onChange;
  // every level depends on the ones above it
  const above = (i: number) => Object.fromEntries(levels.slice(0, i).flatMap(l => (value[l.key] ? [[l.key, value[l.key].id]] : [])));
  const open = levels.findIndex((l, i) => !lists[`${l.key}:${JSON.stringify(above(i))}`]);
  const blocked = open > 0 && levels.slice(0, open).some(l => !l.optional && !value[l.key]);
  const want = open < 0 || blocked ? null : JSON.stringify([levels[open].key, above(open)]);
  useEffect(() => {
    if (!want) return;
    let live = true;
    const [level, ids] = JSON.parse(want) as [string, Record<string, string>];
    setError("");
    load({ level, district: order.shipTo.district, upazila: order.shipTo.upazila, ...ids }).then(r => {
      if (!live) return;
      setLists(x => ({ ...x, [`${level}:${JSON.stringify(ids)}`]: r.items }));
      const hit = r.items.find(i => i.id === r.pick) ?? (r.items.length === 1 ? r.items[0] : undefined);
      if (hit) change.current(a => (a[level] ? a : { ...a, [level]: hit }));
    }, e => { if (live) setError(errorText(e)); });
    return () => { live = false; };
  }, [want, load, order.shipTo.district, order.shipTo.upazila, attempt]);
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-2 gap-2">
        {levels.map((l, i) => {
          const items = lists[`${l.key}:${JSON.stringify(above(i))}`], label = `${(bn && l.labelBn) || l.label}${l.optional ? tr(" (optional)", " (ঐচ্ছিক)") : ""}`;
          return <Select key={l.key} label={label} value={value[l.key]?.id ?? ""} options={[{ value: "", label: items ? (items.length ? tr("Pick one", "বাছুন") : tr("None here", "এখানে নেই")) : want && i === open && !error ? tr("Loading…", "লোড হচ্ছে…") : "—" }, ...(items ?? []).map(x => ({ value: x.id, label: x.name }))]}
            onChange={id => onChange(a => { const n = Object.fromEntries(levels.slice(0, i).flatMap(x => (a[x.key] ? [[x.key, a[x.key]]] : []))) as Area; const hit = items?.find(x => x.id === id); return hit ? { ...n, [l.key]: hit } : n; })} />;
        })}
      </div>
      {error && <p role="alert" className="text-[12px] font-semibold text-red-600">{error} <button type="button" className="underline" onClick={() => setAttempt(attempt + 1)}>{tr("Try again", "আবার চেষ্টা")}</button></p>}
    </div>
  );
}
