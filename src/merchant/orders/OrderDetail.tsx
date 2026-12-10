// One online order (docs/phase-E §3.3): items and money, customer and risk, the courier panel with tracking and a
// status simulator (stands in for courier webhooks until phase H), comments and the activity log. On a phone the
// call / WhatsApp / next-step buttons stay at the bottom.
import { useState } from "react";
import { errorText, useShopRun } from "../../data/shop/actions";
import { SHIPMENT_LABEL, courierMeta, nextEvents } from "../../data/shop/couriers";
import { addCommentTx, cancelOrderTx, confirmOrderTx, courierEventTx, holdOrderTx, packOrderTx, releaseHoldTx } from "../../data/shop/orders";
import { useShop } from "../../data/shop/store";
import type { Order } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { ReasonDialog } from "../../workspace/kit";
import { Card, KV, Page, printNode, useMerchantNav, useWritable } from "../kit";
import { waLink } from "../money/shared";
import BookSheet from "./BookSheet";
import { DisputeDialog, PackDialog, RtoDialog } from "./OrderDialogs";
import { OrderStatusBadge, PackingSlip, RiskPanel, ShipmentTimeline, ShippingLabels, addressText, sourceLabel, telLink, useRisk } from "./shared";

export default function OrderDetail({ id }: { id: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const { can } = useEntitlement();
  const writable = useWritable();
  const { go } = useMerchantNav();
  const toast = useToast();
  const run = useShopRun();
  const db = useShop(d => d);
  const o = db.orders.find(x => x.id === id);
  const risk = useRisk(o?.shipTo.phone ?? "", o?.id);
  const [dialog, setDialog] = useState<null | "cancel" | "hold" | "pack" | "book" | "rto" | "dispute">(null);
  const [comment, setComment] = useState("");
  if (!o) return <Page title={tr("Order", "অর্ডার")} back={{ label: tr("Online orders", "অনলাইন অর্ডার"), to: "orders" }}><EmptyState icon="orders" title={tr("Order not found", "অর্ডার পাওয়া যায়নি")} /></Page>;

  const shop = { name: db.settings.nameEn, phone: db.settings.phone };
  const act = (f: () => void, msg: [string, string]) => { try { f(); toast(tr(msg[0], msg[1]), "success"); } catch (e) { toast(errorText(e), "error"); } };
  const hasSerial = o.items.some(l => db.products.find(p => p.id === l.productId)?.tracking === "serial");
  const sale = o.saleId ? db.sales.find(s => s.id === o.saleId) : undefined;
  const disputes = db.disputes.filter(d => d.orderId === o.id);
  const waText = tr(`Hello ${o.shipTo.name}, your order ${o.orderNo} from ${shop.name}${o.shipment ? ` is with ${courierMeta(o.shipment.courier).name} (${o.shipment.trackingCode})` : " is confirmed"}. Total to pay on delivery: ৳${(o.payment.codAmount / 100).toLocaleString("en-IN")}.`,
    `আসসালামু আলাইকুম ${o.shipTo.name}, ${shop.name} থেকে আপনার অর্ডার ${o.orderNo}${o.shipment ? ` ${courierMeta(o.shipment.courier).nameBn}-এ আছে (${o.shipment.trackingCode})` : " কনফার্ম হয়েছে"}। ডেলিভারিতে দেবেন: ৳${(o.payment.codAmount / 100).toLocaleString("en-IN")}।`);

  /** The one next step for the status (also the sticky button on a phone). */
  const primary = (() => {
    if (!writable) return null;
    switch (o.status) {
      case "new": return { label: tr("Confirm order", "অর্ডার কনফার্ম"), icon: "check", run: () => act(() => run((d, c) => confirmOrderTx(d, o.id, c)), ["Confirmed: stock reserved", "কনফার্ম হয়েছে: স্টক সংরক্ষিত"]) };
      case "confirmed": return { label: tr("Mark packed", "প্যাকড করুন"), icon: "package", run: () => (hasSerial ? setDialog("pack") : act(() => run((d, c) => packOrderTx(d, o.id, {}, c)), ["Packed", "প্যাকড"])) };
      case "packed": return { label: tr("Book courier", "কুরিয়ার বুক"), icon: "truck", run: () => setDialog("book") };
      case "on_hold": return { label: tr("Release hold", "হোল্ড ছাড়ুন"), icon: "undo", run: () => act(() => run((d, c) => releaseHoldTx(d, o.id, c)), ["Released", "ছাড়া হয়েছে"]) };
      case "returned": return o.shipment?.rtoReceivedAt ? null : { label: tr("Receive return", "ফেরত গ্রহণ"), icon: "rotateCcw", run: () => setDialog("rto") };
      default: return null;
    }
  })();
  const canEdit = writable && (o.status === "new" || o.status === "confirmed" || (o.status === "on_hold" && (o.holdFrom === "new" || o.holdFrom === "confirmed")));
  const preShip = ["new", "confirmed", "packed", "on_hold"].includes(o.status);

  return (
    <Page title={o.orderNo} subtitle={<span className="flex flex-wrap items-center gap-2"><OrderStatusBadge status={o.status} /><span>{sourceLabel(o.source, bn)} · {date(o.createdAt, true)}</span>{o.tags.includes("needs_advance") && <StatusBadge tone="warning">{tr("Needs advance", "অগ্রিম দরকার")}</StatusBadge>}</span>}
      back={{ label: tr("Online orders", "অনলাইন অর্ডার"), to: "orders" }}
      actions={<>
        {canEdit && <Button variant="secondary" icon="sliders" onClick={() => go(`orders/${o.id}/edit`)}>{tr("Edit", "এডিট")}</Button>}
        <Button variant="secondary" icon="printer" onClick={() => printNode(<PackingSlip orders={[o]} shop={shop} />, "A4", "0")}>{tr("Packing slip", "প্যাকিং স্লিপ")}</Button>
        {o.shipment && <Button variant="secondary" icon="printer" onClick={() => printNode(<ShippingLabels orders={[o]} db={db} shop={shop} />, "100mm 150mm", "0")}>{tr("Label", "লেবেল")}</Button>}
        {primary && <span className="hidden sm:inline-flex"><Button icon={primary.icon} onClick={primary.run}>{primary.label}</Button></span>}
      </>}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <Card title={tr("Items", "পণ্য")} pad={false}>
            <ul className="divide-y divide-neutral-100">
              {o.items.map((l, i) => (
                <li key={`${l.productId}-${i}`} className="flex items-start gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold text-black">{l.nameSnapshot}</span>
                    <span className="block text-[12px] text-neutral-500">{num(l.qty)} × {money(l.unitPrice)}{l.serialIds?.length ? ` · ${l.serialIds.map(sid => db.serials.find(s => s.id === sid)?.serial ?? sid).join(", ")}` : ""}</span>
                    {l.returnedGood != null && <span className="block text-[12px] text-neutral-500">{tr(`Returned: ${l.returnedGood} good, ${l.returnedDamaged ?? 0} damaged`, `ফেরত: ${num(l.returnedGood)} ভালো, ${num(l.returnedDamaged ?? 0)} ক্ষতিগ্রস্ত`)}</span>}
                  </span>
                  <span className="text-[13.5px] font-semibold tabular-nums">{money(l.total)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t border-neutral-100 px-4 py-3 text-[13.5px]">
              <div className="flex justify-between"><dt className="text-neutral-500">{tr("Items", "পণ্য")}</dt><dd className="tabular-nums">{money(o.subtotal)}</dd></div>
              {o.discount > 0 && <div className="flex justify-between"><dt className="text-neutral-500">{tr("Discount", "ছাড়")}</dt><dd className="tabular-nums">−{money(o.discount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-neutral-500">{tr("Delivery", "ডেলিভারি")}</dt><dd className="tabular-nums">{money(o.deliveryCharge)}</dd></div>
              <div className="flex justify-between font-semibold text-black"><dt>{tr("Total", "মোট")}</dt><dd className="tabular-nums">{money(o.total)}</dd></div>
              {o.payment.advance > 0 && <div className="flex justify-between"><dt className="text-neutral-500">{tr("Advance", "অগ্রিম")} ({o.payment.method}{o.payment.trxId ? ` · ${o.payment.trxId}` : ""})</dt><dd className="tabular-nums">−{money(o.payment.advance)}</dd></div>}
              <div className="flex justify-between text-[15px] font-bold text-black"><dt>{tr("Cash on delivery", "ক্যাশ অন ডেলিভারি")}</dt><dd className="tabular-nums">{money(o.payment.codAmount)}</dd></div>
            </dl>
            {sale && <div className="border-t border-neutral-100 px-4 py-3"><button className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-black underline" onClick={() => go(`sales/${sale.id}`)}><Icon name="receipt" size={14} />{tr(`Invoice ${sale.invoiceNo}`, `ইনভয়েস ${sale.invoiceNo}`)}</button></div>}
          </Card>

          {o.shipment && (
            <Card title={tr("Courier", "কুরিয়ার")} subtitle={`${courierMeta(o.shipment.courier).name} · ${o.shipment.consignmentId}`}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <KV k={tr("Tracking", "ট্র্যাকিং")} v={<span className="font-mono">{o.shipment.trackingCode}</span>} />
                  <KV k={tr("Weight", "ওজন")} v={`${o.shipment.weightKg} kg`} />
                  <KV k={tr("Charge + COD fee", "চার্জ + সিওডি ফি")} v={`${money(o.shipment.charge)} + ${money(o.shipment.codFee)}`} />
                  <KV k={tr("COD", "সিওডি")} v={money(o.shipment.codAmount)} />
                  {o.shipment.collected != null && <KV k={tr("Collected", "আদায়")} v={money(o.shipment.collected)} />}
                  <KV k={tr("Payout", "পেআউট")} v={o.shipment.payoutId ? db.payouts.find(p => p.id === o.shipment!.payoutId)?.number ?? "—" : tr("Not yet", "এখনো না")} />
                </div>
                <ShipmentTimeline order={o} />
              </div>
              {o.status === "shipped" && writable && (
                <div className="mt-4 rounded-xl border border-dashed border-neutral-300 p-3">
                  <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-neutral-500"><Icon name="zap" size={13} />{tr("Courier update simulator (demo)", "কুরিয়ার আপডেট সিমুলেটর (ডেমো)")}</div>
                  <div className="flex flex-wrap gap-2">
                    {nextEvents(o.shipment.status).map(s => (
                      <Button key={s} size="sm" variant={s === "delivered" ? "primary" : "secondary"} onClick={() => act(() => run((d, c) => courierEventTx(d, o.id, s, c, s === "failed_attempt" ? "Customer not reachable" : undefined)), [SHIPMENT_LABEL[s][0], SHIPMENT_LABEL[s][1]])}>{tr(SHIPMENT_LABEL[s][0], SHIPMENT_LABEL[s][1])}</Button>
                    ))}
                  </div>
                </div>
              )}
              {(o.status === "delivered" || o.status === "returned") && can("delivery.cod_reconcile") && writable && (
                <div className="mt-3"><Button size="sm" variant="ghost" icon="alertCircle" onClick={() => setDialog("dispute")}>{tr("Dispute a charge or COD", "চার্জ বা সিওডি নিয়ে বিরোধ")}</Button></div>
              )}
              {disputes.length > 0 && <p className="mt-2 text-[12.5px] text-neutral-600">{disputes.map(d => `${d.number} (${d.status})`).join(" · ")} · <button className="font-semibold underline" onClick={() => go("delivery/disputes")}>{tr("Disputes", "বিরোধ")}</button></p>}
            </Card>
          )}

          <Card title={tr("Comments", "মন্তব্য")}>
            {o.comments.length > 0 && <ul className="mb-3 space-y-2">{o.comments.map((c, i) => <li key={i} className="rounded-lg bg-neutral-50 px-3 py-2 text-[13px]"><span className="text-neutral-800">{c.text}</span><span className="mt-0.5 block text-[11.5px] text-neutral-500">{c.by} · {date(c.at, true)}</span></li>)}</ul>}
            {writable && (
              <form className="flex gap-2" onSubmit={e => { e.preventDefault(); act(() => run((d, c) => addCommentTx(d, o.id, comment, c)), ["Comment added", "মন্তব্য যোগ হয়েছে"]); setComment(""); }}>
                <input className="min-w-0 flex-1 rounded-xl border border-neutral-200 px-3 py-2 text-[13.5px] outline-none focus:border-black" placeholder={tr("Note for the team", "টিমের জন্য নোট")} value={comment} onChange={e => setComment(e.target.value)} />
                <Button variant="secondary" type="submit" disabled={!comment.trim()}>{tr("Add", "যোগ")}</Button>
              </form>
            )}
          </Card>

          <Card title={tr("Activity", "কার্যক্রম")}>
            <ol className="space-y-2">
              {[...o.events].reverse().map((e, i) => (
                <li key={i} className="flex gap-3 text-[13px]"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-neutral-300" /><span><strong className="text-black">{tr(`${e.from ? "Moved to " : "Created as "}${e.to.replace("_", " ")}`, `${e.to.replace("_", " ")}`)}</strong>{e.note ? ` · ${e.note}` : ""}<span className="block text-[11.5px] text-neutral-500">{e.by} · {date(e.at, true)}</span></span></li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title={tr("Customer", "গ্রাহক")}>
            <div className="space-y-1">
              <div className="text-[15px] font-semibold text-black">{o.shipTo.name}</div>
              <a href={telLink(o.shipTo.phone)} className="block text-[13.5px] font-semibold tabular-nums text-black underline">{o.shipTo.phone}</a>
              <div className="text-[13px] text-neutral-600">{addressText(o)}</div>
              {o.notes && <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">{o.notes}</div>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={telLink(o.shipTo.phone)}><Button size="sm" variant="secondary" icon="phone">{tr("Call", "কল")}</Button></a>
              <a href={waLink(o.shipTo.phone, waText)} target="_blank" rel="noreferrer"><Button size="sm" variant="secondary" icon="send">{tr("WhatsApp", "হোয়াটসঅ্যাপ")}</Button></a>
              {o.customerId && <Button size="sm" variant="ghost" icon="user" onClick={() => go(`customers/${o.customerId}`)}>{tr("Profile", "প্রোফাইল")}</Button>}
            </div>
          </Card>
          <Card title={tr("COD risk", "সিওডি ঝুঁকি")}><RiskPanel phone={o.shipTo.phone} risk={risk} /></Card>
          {writable && preShip && (
            <Card title={tr("More", "আরও")}>
              <div className="flex flex-wrap gap-2">
                {o.status !== "on_hold" && <Button size="sm" variant="secondary" icon="pause" onClick={() => setDialog("hold")}>{tr("Put on hold", "হোল্ডে রাখুন")}</Button>}
                <Button size="sm" variant="ghost" icon="x" onClick={() => setDialog("cancel")}>{tr("Cancel order", "অর্ডার বাতিল")}</Button>
              </div>
              {o.status === "on_hold" && o.holdFrom && <p className="mt-2 text-[12px] text-neutral-500">{tr(`Will return to “${o.holdFrom}” when released.`, `ছাড়লে “${o.holdFrom}”-এ ফিরবে।`)}</p>}
            </Card>
          )}
          {o.status === "cancelled" && o.cancelReason && <Card title={tr("Cancelled", "বাতিল")}><p className="text-[13px] text-neutral-600">{o.cancelReason}</p></Card>}
        </div>
      </div>

      {/* phone: call, WhatsApp and the next step stay in reach */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t border-neutral-200 bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:hidden">
        <a href={telLink(o.shipTo.phone)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-neutral-200" aria-label={tr("Call", "কল")}><Icon name="phone" size={18} /></a>
        <a href={waLink(o.shipTo.phone, waText)} target="_blank" rel="noreferrer" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-neutral-200" aria-label="WhatsApp"><Icon name="send" size={18} /></a>
        {primary ? <Button block icon={primary.icon} onClick={primary.run}>{primary.label}</Button> : <span className="flex flex-1 items-center justify-center text-[13px] text-neutral-500"><OrderStatusBadge status={o.status} /></span>}
      </div>

      <ReasonDialog open={dialog === "cancel"} onClose={() => setDialog(null)} minLength={3} danger title={tr("Cancel this order?", "অর্ডারটি বাতিল করবেন?")} confirmLabel={tr("Cancel order", "অর্ডার বাতিল")}
        body={tr("Reserved stock is released. The customer isn't charged.", "সংরক্ষিত স্টক ছেড়ে দেওয়া হবে।")}
        onConfirm={r => { act(() => run((d, c) => cancelOrderTx(d, o.id, r, c)), ["Order cancelled", "অর্ডার বাতিল হয়েছে"]); setDialog(null); }} />
      <ReasonDialog open={dialog === "hold"} onClose={() => setDialog(null)} minLength={3} title={tr("Put on hold", "হোল্ডে রাখুন")} confirmLabel={tr("Hold", "হোল্ড")}
        onConfirm={r => { act(() => run((d, c) => holdOrderTx(d, o.id, r, c)), ["On hold", "হোল্ডে"]); setDialog(null); }} />
      {dialog === "pack" && <PackDialog order={o} onClose={() => setDialog(null)} />}
      {dialog === "book" && <BookSheet orders={[o]} onClose={() => setDialog(null)} />}
      {dialog === "rto" && <RtoDialog order={o} onClose={() => setDialog(null)} />}
      {dialog === "dispute" && o.shipment && <DisputeDialog order={o} onClose={() => setDialog(null)} />}
    </Page>
  );
}

