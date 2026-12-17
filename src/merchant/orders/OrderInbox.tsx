// Online orders inbox (docs/phase-E §3.1): tabs by status with counts, search and filters, bulk confirm, pack,
// book and print. Long-press a card on a phone to start selecting.
import { DISTRICT_BN } from "../../data/bdAddress";
import { useRef, useState } from "react";
import { mockNow } from "../../data/mock/store";
import { errorText, useShopRun } from "../../data/shop/actions";
import { shopConnected } from "../../data/shop/connected";
import { courierMeta } from "../../data/shop/couriers";
import { forEachOrder, useOrderActions } from "../../data/shop/orderActions";
import { autoCancelTx } from "../../data/shop/orders";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { Order, OrderSource, OrderStatus, RiskLevel } from "../../data/shop/types";
import { useOrders } from "../../data/shop/useOrders";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { Meter, StatCard } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { relTime } from "../../workspace/kit";
import { FilterSelect, Page, PlanNote, SearchBox, Tabs, printNode, useMerchantNav } from "../kit";
import BookSheet from "./BookSheet";
import OrderSettingsDialog from "./OrderSettings";
import { OrderStatusBadge, PackingSlip, RiskBadge, SOURCES, ShippingLabels, sourceLabel, useOrderRights } from "./shared";

type Tab = "all" | OrderStatus;
const TABS: { value: Tab; en: string; bn: string }[] = [
  { value: "all", en: "All", bn: "সব" }, { value: "new", en: "New", bn: "নতুন" }, { value: "confirmed", en: "Confirmed", bn: "কনফার্মড" },
  { value: "packed", en: "Packed", bn: "প্যাকড" }, { value: "shipped", en: "Shipped", bn: "পাঠানো" }, { value: "delivered", en: "Delivered", bn: "ডেলিভারড" },
  { value: "returned", en: "Returned", bn: "ফেরত" }, { value: "on_hold", en: "On hold", bn: "হোল্ড" }, { value: "pending_payment", en: "Awaiting payment", bn: "পেমেন্ট বাকি" }, { value: "cancelled", en: "Cancelled", bn: "বাতিল" },
];

export default function OrderInbox() {
  const { tr, bn, money, num } = useLocale();
  const { can, limit } = useEntitlement();
  const rights = useOrderRights();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const { go } = useMerchantNav();
  const toast = useToast();
  const run = useShopRun();
  const db = useShop(d => d);
  const now = mockNow();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [source, setSource] = useState<"all" | OrderSource>("all");
  const [risk, setRisk] = useState<"all" | RiskLevel>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [booking, setBooking] = useState<Order[] | null>(null);
  const [settings, setSettings] = useState(false);
  const press = useRef<number | null>(null);
  const lim = limit("limit.orders_month");

  const list = useOrders({ status: tab === "all" ? undefined : tab, source: source === "all" ? undefined : source, risk: risk === "all" ? undefined : risk, q });
  const { rows, summary } = list;
  const counts: Record<string, number> = { ...summary.counts, all: Object.values(summary.counts).reduce((n, x) => n + x, 0) };
  const used = shopConnected ? summary.month : lim.used;
  const picked = rows.filter(o => selected.has(o.id));
  const toggle = (id: string) => setSelected(x => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOn = rows.length > 0 && rows.every(o => selected.has(o.id));
  const shop = { name: db.settings.nameEn, phone: db.settings.phone };

  const bulk = (label: [string, string], f: (o: Order) => Promise<Order>, orders: Order[]) => void saving(async () => {
    const results = await forEachOrder(orders, f);
    const ok = results.filter(r => r.ok).length, failed = results.filter(r => !r.ok).map(r => `${r.orderNo}: ${r.error}`);
    toast(failed.length ? `${tr(label[0], label[1])} ${num(ok)} · ${failed[0]}${failed.length > 1 ? ` (+${num(failed.length - 1)})` : ""}` : `${tr(label[0], label[1])} ${num(ok)}`, failed.length ? "error" : "success");
    setSelected(new Set());
    list.reload();
  });

  const columns: Column<Order>[] = [
    { key: "sel", header: "", width: "36px", render: o => <input type="checkbox" aria-label={tr("Select", "বাছুন")} checked={selected.has(o.id)} onClick={e => e.stopPropagation()} onChange={() => toggle(o.id)} className="h-4 w-4 accent-black" /> },
    { key: "no", header: tr("Order", "অর্ডার"), render: o => <span><span className="block font-semibold text-black">{o.orderNo}</span><span className="block text-[12px] text-neutral-500">{relTime(o.createdAt, now, bn, num)} · {sourceLabel(o.source, bn)}</span></span> },
    { key: "c", header: tr("Customer", "গ্রাহক"), render: o => <span className="min-w-0"><span className="block truncate font-medium text-black">{o.shipTo.name}</span><span className="block truncate text-[12px] tabular-nums text-neutral-500">{o.shipTo.phone} · {bn ? DISTRICT_BN[o.shipTo.district] ?? o.shipTo.district : o.shipTo.district}</span></span> },
    { key: "r", header: tr("Risk", "ঝুঁকি"), hideMd: true, render: o => <RiskBadge risk={o.risk} compact /> },
    { key: "i", header: tr("Items", "পণ্য"), hideMd: true, render: o => <span className="block max-w-[220px] truncate text-neutral-600">{o.items.map(l => `${l.qty}× ${l.nameSnapshot}`).join(", ")}</span> },
    { key: "s", header: tr("Status", "অবস্থা"), render: o => <span className="flex flex-col items-start gap-1"><OrderStatusBadge status={o.status} />{o.shipment && <span className="text-[11.5px] text-neutral-500">{bn ? courierMeta(o.shipment.courier).nameBn : courierMeta(o.shipment.courier).name} · {o.shipment.consignmentId}</span>}{o.tags.includes("needs_advance") && <span className="text-[11.5px] font-semibold text-amber-700">{tr("Needs advance", "অগ্রিম দরকার")}</span>}{o.tags.includes("check_payment") && <span className="text-[11.5px] font-semibold text-amber-700">{tr("Payment to check", "পেমেন্ট দেখুন")}</span>}{o.tags.includes("refund_due") && <span className="text-[11.5px] font-semibold text-red-600">{tr("Give money back", "টাকা ফেরত দিন")}</span>}{o.booking && <span className="text-[11.5px] font-semibold text-red-600">{o.booking.state === "running" ? tr("Booking…", "বুক হচ্ছে…") : tr("Booking needs attention", "বুকিং দেখুন")}</span>}{(o.tags.includes("check_delivery") || o.tags.includes("cod_mismatch")) && <span className="text-[11.5px] font-semibold text-red-600">{tr("Check this parcel", "পার্সেলটি দেখুন")}</span>}</span> },
    { key: "t", header: tr("COD", "সিওডি"), align: "right", render: o => <span className="tabular-nums"><span className="block font-semibold text-black">{money(o.payment.codAmount)}</span>{o.payment.advance > 0 && <span className="block text-[11.5px] text-neutral-500">{tr("adv.", "অগ্রিম")} {money(o.payment.advance)}</span>}</span> },
  ];

  const toShip = (counts.confirmed ?? 0) + (counts.packed ?? 0);
  return (
    <Page title={tr("Online orders", "অনলাইন অর্ডার")} subtitle={tr("Facebook, WhatsApp, phone and store orders, from confirm to delivery", "ফেসবুক, হোয়াটসঅ্যাপ, ফোন ও স্টোরের অর্ডার, কনফার্ম থেকে ডেলিভারি")}
      actions={<>
        {(rights.settings || !shopConnected) && <Button variant="secondary" icon="settings" onClick={() => setSettings(true)}>{tr("Settings", "সেটিংস")}</Button>}
        {can("delivery.manual") && <Button variant="secondary" icon="truck" onClick={() => go("delivery")}>{tr("Delivery", "ডেলিভারি")}</Button>}
        <Button icon="plus" disabled={!rights.create || !can("orders.manual_social")} onClick={() => go("orders/new")}>{tr("New order", "নতুন অর্ডার")}</Button>
      </>}
      tabs={<Tabs value={tab} onChange={v => { setTab(v); setSelected(new Set()); }} tabs={TABS.map(t => ({ value: t.value, label: tr(t.en, t.bn), count: counts[t.value] ?? 0 }))} />}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("New today", "আজ নতুন")} value={num(summary.newToday)} icon="orders" sub={tr(`${counts.new ?? 0} waiting to confirm`, `${num(counts.new ?? 0)}টি কনফার্মের অপেক্ষায়`)} />
        <StatCard label={tr("To ship", "পাঠাতে হবে")} value={num(toShip)} icon="package" sub={tr(`${counts.packed ?? 0} packed`, `${num(counts.packed ?? 0)}টি প্যাকড`)} />
        <StatCard label={tr("On the road", "পথে")} value={num(counts.shipped ?? 0)} icon="truck" sub={money(summary.onRoadCod)} />
        <div className="rounded-2xl border border-neutral-200 bg-white p-4">
          <div className="text-[12.5px] font-medium text-neutral-500">{tr("Orders this month", "এ মাসের অর্ডার")}</div>
          <div className="mt-1 text-[20px] font-bold text-black">{num(used)}{!lim.unlimited && <span className="text-[13px] font-medium text-neutral-500"> / {num(lim.max)}</span>}</div>
          {!lim.unlimited && <div className="mt-2"><Meter used={used} max={lim.max} state={lim.state} /></div>}
        </div>
      </div>
      {lim.state === "full" && <PlanNote>{tr("This month's order limit is reached. Upgrade to keep taking orders.", "এ মাসের অর্ডার সীমা শেষ। আরও অর্ডার নিতে প্ল্যান আপগ্রেড করুন।")}</PlanNote>}
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Order no., name, phone, consignment", "অর্ডার নং, নাম, ফোন, কনসাইনমেন্ট")} />
        <FilterSelect label={tr("Source", "উৎস")} value={source} onChange={v => setSource(v as typeof source)} options={[{ value: "all", label: tr("All sources", "সব উৎস") }, ...SOURCES.map(x => ({ value: x.value, label: bn ? x.bn : x.en }))]} />
        <FilterSelect label={tr("Risk", "ঝুঁকি")} value={risk} onChange={v => setRisk(v as typeof risk)} options={[{ value: "all", label: tr("Any risk", "যেকোনো") }, { value: "high", label: tr("High risk", "উচ্চ ঝুঁকি") }, { value: "watch", label: tr("Watch", "সতর্ক") }, { value: "new", label: tr("New buyer", "নতুন") }, { value: "trusted", label: tr("Trusted", "বিশ্বস্ত") }]} />
        {rows.length > 0 && <label className="ml-auto inline-flex items-center gap-2 text-[12.5px] text-neutral-600"><input type="checkbox" className="h-4 w-4 accent-black" checked={allOn} onChange={() => setSelected(allOn ? new Set() : new Set(rows.map(o => o.id)))} />{tr("Select all", "সব বাছুন")} ({num(rows.length)})</label>}
      </div>

      {picked.length > 0 && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-neutral-900 bg-black p-2 pl-3 text-white">
          <span className="text-[13px] font-semibold">{tr(`${picked.length} selected`, `${num(picked.length)}টি বাছাই`)}</span>
          <span className="ml-auto flex flex-wrap gap-1.5">
            {picked.some(o => o.status === "new") && <Button size="sm" variant="secondary" icon="check" disabled={!rights.edit} loading={busy} onClick={() => bulk(["Confirmed", "কনফার্ম হয়েছে"], o => actions.confirm(o.id), picked.filter(o => o.status === "new"))}>{tr("Confirm", "কনফার্ম")}</Button>}
            {picked.some(o => o.status === "confirmed") && <Button size="sm" variant="secondary" icon="package" disabled={!rights.edit} loading={busy} onClick={() => bulk(["Packed", "প্যাকড"], o => actions.pack(o.id), picked.filter(o => o.status === "confirmed"))}>{tr("Mark packed", "প্যাকড করুন")}</Button>}
            {picked.some(o => o.status === "packed") && <Button size="sm" variant="secondary" icon="truck" disabled={!rights.ship} onClick={() => setBooking(picked.filter(o => o.status === "packed"))}>{tr("Book courier", "কুরিয়ার বুক")}</Button>}
            <Button size="sm" variant="secondary" icon="printer" onClick={() => printNode(<PackingSlip orders={picked} shop={shop} />, "A4", "0")}>{tr("Packing slips", "প্যাকিং স্লিপ")}</Button>
            {picked.some(o => o.shipment) && <Button size="sm" variant="secondary" icon="printer" onClick={() => printNode(<ShippingLabels orders={picked.filter(o => o.shipment)} shop={shop} />, "A4", "0")}>{tr("Labels", "লেবেল")}</Button>}
            <Button size="sm" variant="ghost" icon="x" className="!text-white" onClick={() => setSelected(new Set())}>{tr("Clear", "মুছুন")}</Button>
          </span>
        </div>
      )}

      <DataView rows={list.loading && !rows.length ? undefined : rows} loading={shopConnected ? list.loading : undefined} error={shopConnected ? list.error : undefined} onRetry={list.reload} columns={columns} rowKey={o => o.id} onRowClick={o => (selected.size ? toggle(o.id) : go(`orders/${o.id}`))}
        empty={<EmptyState icon="orders" title={counts.all ? tr("No orders here", "এখানে কোনো অর্ডার নেই") : tr("No online orders yet", "এখনো কোনো অনলাইন অর্ডার নেই")}
          body={counts.all ? undefined : tr("Paste a Facebook or WhatsApp message and the order fills itself in.", "ফেসবুক বা হোয়াটসঅ্যাপ মেসেজ পেস্ট করুন, অর্ডার নিজেই পূরণ হবে।")}
          action={rights.create && !counts.all ? <Button icon="plus" onClick={() => go("orders/new")}>{tr("New order", "নতুন অর্ডার")}</Button> : undefined} />}
        renderCard={o => (
          <div className="flex items-start gap-3"
            onPointerDown={() => { press.current = window.setTimeout(() => { toggle(o.id); press.current = null; }, 500); }}
            onPointerUp={() => { if (press.current) window.clearTimeout(press.current); }} onPointerLeave={() => { if (press.current) window.clearTimeout(press.current); }}>
            {selected.size > 0 ? <input type="checkbox" readOnly checked={selected.has(o.id)} className="mt-1 h-4 w-4 accent-black" /> : <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-neutral-100"><Icon name={SOURCES.find(x => x.value === o.source)?.icon ?? "orders"} size={16} /></span>}
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2"><span className="truncate text-[14px] font-semibold text-black">{o.shipTo.name}</span><RiskBadge risk={o.risk} compact /></span>
              <span className="block truncate text-[12px] text-neutral-500">{o.orderNo} · {bn ? DISTRICT_BN[o.shipTo.district] ?? o.shipTo.district : o.shipTo.district} · {relTime(o.createdAt, now, bn, num)}</span>
              <span className="mt-1 flex items-center gap-2"><OrderStatusBadge status={o.status} />{o.shipment && <span className="truncate text-[11.5px] text-neutral-500">{bn ? courierMeta(o.shipment.courier).nameBn : courierMeta(o.shipment.courier).name}</span>}</span>
            </span>
            <span className="shrink-0 text-right text-[14px] font-semibold tabular-nums text-black">{money(o.payment.codAmount)}</span>
          </div>
        )} />
      {list.more && <div className="flex justify-center"><Button variant="secondary" loading={list.loading} onClick={list.more}>{tr("Show more", "আরও দেখান")}</Button></div>}
      {rights.edit && (counts.new ?? 0) > 0 && db.settings.orders.autoCancelDays > 0 && (
        <p className="text-[12px] text-neutral-500">{tr(`New orders not confirmed within ${db.settings.orders.autoCancelDays} days are cancelled by the daily job.`, `${num(db.settings.orders.autoCancelDays)} দিনে কনফার্ম না হলে নতুন অর্ডার দৈনিক কাজে বাতিল হয়।`)}{" "}
          {!shopConnected && <button className="font-semibold text-black underline" onClick={() => { try { let n = 0; run((d, c) => { const r = autoCancelTx(d, c); n = r.cancelled; return r.db; }); toast(tr(`${n} stale orders cancelled`, `${num(n)}টি পুরোনো অর্ডার বাতিল`), "success"); } catch (e) { toast(errorText(e), "error"); } }}>{tr("Run it now", "এখনই চালান")}</button>}</p>
      )}
      {booking && <BookSheet orders={booking} onClose={() => setBooking(null)} onBooked={() => { setSelected(new Set()); list.reload(); }} />}
      {settings && <OrderSettingsDialog onClose={() => setSettings(false)} />}
    </Page>
  );
}
