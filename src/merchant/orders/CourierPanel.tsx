// The courier part of an order: numbers, tracking, the steps so far and how to move on. Connected couriers report by
// themselves; a step can always be set by hand. In the demo a simulator stands in for the courier.
import { useState } from "react";
import { shopConnected } from "../../data/shop/connected";
import { SHIPMENT_LABEL, courierMeta, nextEvents } from "../../data/shop/couriers";
import { useOrderActions } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { Dispute, Order, ShipmentStatus } from "../../data/shop/types";
import { usePrivateImage } from "../../data/shop/useMoney";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { Card, KV, useMerchantNav } from "../kit";
import { manualEvents } from "@devengine/core/orders";
import { ShipmentTimeline, reasonOf, useOrderRights } from "./shared";

/** A booking that is running, was refused, or got no answer. */
export function BookingNotice({ order, onBook }: { order: Order; onBook?: () => void }) {
  const { tr, date } = useLocale();
  const b = order.booking!, name = courierMeta(b.courier).name, nameBn = courierMeta(b.courier).nameBn;
  const bad = b.state !== "running";
  return (
    <div role={bad ? "alert" : "status"} className={`flex flex-wrap items-start gap-3 rounded-2xl border p-4 ${bad ? "border-red-200 bg-red-50/60" : "border-neutral-200 bg-white"}`}>
      <Icon name={bad ? "alertCircle" : "truck"} size={18} className={`mt-0.5 ${bad ? "text-red-600" : ""}`} />
      <div className="min-w-0 flex-1 text-[13px] text-neutral-700">
        <strong className="block text-[14px] text-black">{b.state === "running" ? tr(`Booking with ${name}…`, `${nameBn}-এ বুক হচ্ছে…`) : b.state === "failed" ? tr(`${name} didn't take the parcel`, `${nameBn} পার্সেলটি নেয়নি`) : tr(`${name} didn't answer: the parcel may exist`, `${nameBn} উত্তর দেয়নি: পার্সেলটি হয়তো তৈরি হয়েছে`)}</strong>
        {b.message && <span className="block">{b.message}</span>}
        {b.state === "unsure" && <span className="block">{tr(`Look in your ${name} panel for ${order.orderNo}. If it's there, type its number. If it isn't, book again.`, `আপনার ${nameBn} প্যানেলে ${order.orderNo} খুঁজুন। থাকলে নম্বরটি লিখুন, না থাকলে আবার বুক করুন।`)}</span>}
        <span className="mt-0.5 block text-[11.5px] text-neutral-500">{date(b.at, true)}</span>
      </div>
      {bad && onBook && <Button size="sm" variant="secondary" icon="truck" onClick={onBook}>{b.state === "failed" ? tr("Try again", "আবার চেষ্টা") : tr("Sort it out", "ঠিক করুন")}</Button>}
    </div>
  );
}

export default function CourierPanel({ order: o, disputes, onDispute }: { order: Order; disputes: Dispute[]; onDispute?: () => void }) {
  const { tr, bn, money } = useLocale();
  const { go } = useMerchantNav();
  const toast = useToast();
  const confirm = useConfirm();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const { ship } = useOrderRights();
  const payouts = useShop(d => d.payouts);
  const [byHand, setByHand] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);
  const photo = usePrivateImage(showPhoto ? `/orders/${o.id}/shipment/photo` : null);
  const sh = o.shipment!, c = courierMeta(sh.courier), name = bn ? c.nameBn : c.name;
  const label = (s: ShipmentStatus) => tr(SHIPMENT_LABEL[s][0], SHIPMENT_LABEL[s][1]);
  const moving = o.status === "shipped";

  const set = (s: ShipmentStatus) => void saving(async () => {
    const ask: Partial<Record<ShipmentStatus, [string, string]>> = {
      delivered: [tr("Mark as delivered?", "ডেলিভারড করবেন?"), o.payment.codAmount ? tr(`The invoice is written and ${money(o.payment.codAmount)} counts as collected by the courier.`, `ইনভয়েস তৈরি হবে এবং ${money(o.payment.codAmount)} কুরিয়ার আদায় করেছে ধরা হবে।`) : tr("The order is closed.", "অর্ডারটি শেষ হবে।")],
      returned: [tr("Is the parcel back at your shop?", "পার্সেল কি দোকানে ফিরেছে?"), tr("Then open it and receive the goods, so they go back into stock.", "এরপর খুলে পণ্য গ্রহণ করুন, তাহলে স্টকে ফিরবে।")],
      cancelled: [tr(`Cancel the booking with ${name}?`, `${name}-এর বুকিং বাতিল করবেন?`), c.api ? tr(`${name} is asked to cancel it when it can. The goods come back and the order is packed again.`, `সম্ভব হলে ${name}-কে বাতিল করতে বলা হবে। পণ্য ফিরবে ও অর্ডার আবার প্যাকড হবে।`) : tr("The goods come back and the order is packed again.", "পণ্য ফিরবে ও অর্ডার আবার প্যাকড হবে।")],
    };
    const q = shopConnected ? ask[s] : undefined;
    if (q && !(await confirm({ title: q[0], body: q[1], tone: s === "cancelled" ? "danger" : undefined, confirmLabel: label(s), cancelLabel: tr("Not now", "এখন না") }))) return;
    try {
      await actions.setStatus(o.id, s, !shopConnected && s === "failed_attempt" ? "Customer not reachable" : undefined);
    } catch (e) {
      if (reasonOf(e) !== "courier_cancel") throw e;
      const sure = await confirm({ title: tr(`${name} didn't cancel it`, `${name} বাতিল করেনি`), body: <>{(e as Error).message} {tr("If you cancelled it in their panel yourself, take it back here too.", "তাদের প্যানেলে নিজে বাতিল করে থাকলে এখানেও বাতিল করুন।")}</>, confirmLabel: tr("I cancelled it there", "ওখানে বাতিল করেছি"), tone: "danger" });
      if (!sure) return;
      await actions.setStatus(o.id, s, undefined, true);
    }
    toast(label(s), "success");
  });
  const refresh = () => void saving(async () => {
    const before = sh.events.length, now = await actions.refresh(o.id);
    toast((now.shipment?.events.length ?? 0) > before || now.status !== o.status ? tr("Updated", "আপডেট হয়েছে") : tr(`${name} has nothing new`, `${name}-এ নতুন কিছু নেই`), "success");
  });
  const buttons = (list: ShipmentStatus[]) => (
    <div className="flex flex-wrap gap-2">
      {list.map(s => <Button key={s} size="sm" loading={busy} variant={s === "delivered" ? "primary" : "secondary"} onClick={() => set(s)}>{label(s)}</Button>)}
    </div>
  );

  return (
    <Card title={tr("Courier", "কুরিয়ার")} subtitle={`${name} · ${sh.consignmentId}`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <KV k={tr("Tracking", "ট্র্যাকিং")} v={sh.trackingUrl ? <a href={sh.trackingUrl} target="_blank" rel="noreferrer" className="break-all font-mono underline">{sh.trackingCode}</a> : <span className="break-all font-mono">{sh.trackingCode}</span>} />
          <KV k={tr("Weight", "ওজন")} v={<>{sh.weightKg} kg{sh.hasWeightPhoto && <button className="ml-2 text-[12px] font-semibold underline" onClick={() => setShowPhoto(!showPhoto)}>{showPhoto ? tr("Hide photo", "ছবি লুকান") : tr("Photo", "ছবি")}</button>}</>} />
          <KV k={tr("Charge + COD fee", "চার্জ + সিওডি ফি")} v={`${money(sh.charge)} + ${money(sh.codFee)}`} />
          <KV k={tr("COD", "সিওডি")} v={money(sh.codAmount)} />
          {sh.collected != null && <KV k={tr("Collected", "আদায়")} v={<span className={sh.collected !== sh.codAmount ? "font-semibold text-red-600" : ""}>{money(sh.collected)}</span>} />}
          <KV k={tr("Payout", "পেআউট")} v={sh.payoutId ? payouts.find(p => p.id === sh.payoutId)?.number ?? tr("Paid out", "পেআউট হয়েছে") : o.status === "returned" || !sh.codAmount ? "—" : tr("Not yet", "এখনো না")} />
          {photo.url && <img src={photo.url} alt={tr("Parcel on the scale", "ওজনের ছবি")} className="max-h-56 rounded-xl border border-neutral-200" />}
          {photo.error && <p className="text-[12px] text-red-600">{photo.error}</p>}
        </div>
        <ShipmentTimeline order={o} />
      </div>
      {moving && ship && !shopConnected && (
        <div className="mt-4 rounded-xl border border-dashed border-neutral-300 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-neutral-500"><Icon name="zap" size={13} />{tr("Courier update simulator (demo)", "কুরিয়ার আপডেট সিমুলেটর (ডেমো)")}</div>
          {buttons(nextEvents(sh.status))}
        </div>
      )}
      {moving && ship && shopConnected && (
        <div className="mt-4 rounded-xl border border-neutral-200 p-3">
          {sh.live ? (
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-neutral-600">
              <span className="min-w-0 flex-1">{tr(`${name} reports each step by itself.`, `${name} নিজেই প্রতিটি ধাপ জানায়।`)}</span>
              <Button size="sm" variant="secondary" icon="rotateCcw" loading={busy} onClick={refresh}>{tr("Ask now", "এখন জানুন")}</Button>
              <Button size="sm" variant="ghost" aria-expanded={byHand} onClick={() => setByHand(!byHand)}>{tr("Set by hand", "হাতে দিন")}</Button>
            </div>
          ) : <p className="mb-2 text-[12.5px] text-neutral-600">{tr("Nobody reports on this parcel: set each step yourself.", "এই পার্সেলের খবর আপনাআপনি আসে না: ধাপগুলো নিজে দিন।")}</p>}
          {(!sh.live || byHand) && <div className={sh.live ? "mt-3" : ""}>{buttons(manualEvents(sh.status))}</div>}
        </div>
      )}
      {(o.status === "delivered" || o.status === "returned") && onDispute && (
        <div className="mt-3"><Button size="sm" variant="ghost" icon="alertCircle" onClick={onDispute}>{tr("Dispute a charge or COD", "চার্জ বা সিওডি নিয়ে বিরোধ")}</Button></div>
      )}
      {disputes.length > 0 && <p className="mt-2 text-[12.5px] text-neutral-600">{disputes.map(d => `${d.number} (${d.status})`).join(" · ")} · <button className="font-semibold underline" onClick={() => go("delivery/disputes")}>{tr("Disputes", "বিরোধ")}</button></p>}
    </Card>
  );
}
