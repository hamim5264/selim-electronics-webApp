// One online order (docs/phase-E §3.3): items and money, customer and risk, the courier panel, comments and the
// activity log. On a phone the call / WhatsApp / next-step buttons stay at the bottom.
import { useState } from "react";
import { shopConnected } from "../../data/shop/connected";
import { courierMeta } from "../../data/shop/couriers";
import { useOrderActions } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { Order } from "../../data/shop/types";
import { useDisputes, useOrder } from "../../data/shop/useOrders";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { ReasonDialog } from "../../workspace/kit";
import { Card, Page, printNode, useMerchantNav } from "../kit";
import { waLink } from "../money/shared";
import BookSheet from "./BookSheet";
import CourierPanel, { BookingNotice } from "./CourierPanel";
import { DisputeDialog, PackDialog, RtoDialog } from "./OrderDialogs";
import WalletBox from "./WalletBox";
import { OrderStatusBadge, PackingSlip, RiskPanel, STATUS, ShippingLabels, addressText, sourceLabel, telLink, useOrderRights, useRisk, useTrackLink } from "./shared";

/** An order that is still loading, didn't load or doesn't exist. */
export function OrderMissing({ loading, error }: { loading?: boolean; error?: string }) {
  const { tr } = useLocale();
  return (
    <Page title={tr("Order", "অর্ডার")} back={{ label: tr("Online orders", "অনলাইন অর্ডার"), to: "orders" }}>
      {loading ? <div className="space-y-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-24 w-full" />)}</div> : error ? <ErrorState message={error} /> : <EmptyState icon="orders" title={tr("Order not found", "অর্ডার পাওয়া যায়নি")} />}
    </Page>
  );
}

export default function OrderDetail({ id }: { id: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const { can } = useEntitlement();
  const rights = useOrderRights();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const { go } = useMerchantNav();
  const toast = useToast();
  const db = useShop(d => d);
  const { order: o, loading, error } = useOrder(id);
  const trackLink = useTrackLink();
  useDisputes(o?.status === "delivered" || o?.status === "returned");
  const risk = useRisk(o?.shipTo.phone ?? "", o?.id);
  const [dialog, setDialog] = useState<null | "cancel" | "hold" | "pack" | "book" | "rto" | "dispute" | "refunded">(null);
  const [comment, setComment] = useState("");
  if (!o) return <OrderMissing loading={loading} error={error} />;

  const shop = { name: db.settings.nameEn, phone: db.settings.phone };
  const act = (f: () => Promise<unknown>, msg: [string, string]) => saving(async () => { await f(); toast(tr(msg[0], msg[1]), "success"); });
  const hasSerial = o.items.some(l => db.products.find(p => p.id === l.productId)?.tracking === "serial");
  const sale = o.saleId ? { id: o.saleId, invoiceNo: o.invoiceNo ?? db.sales.find(s => s.id === o.saleId)?.invoiceNo ?? "" } : null;
  const link = trackLink(o);
  const follow = link && !["cancelled", "returned"].includes(o.status) ? ["\n" + tr(`Follow it here: ${link}`, `এখানে দেখুন: ${link}`)] : [];
  const paidAhead = shopConnected && o.payment.advance > 0 && (o.status === "cancelled" || o.status === "returned");
  const disputes = db.disputes.filter(d => d.orderId === o.id);
  const waText = tr(`Hello ${o.shipTo.name}, your order ${o.orderNo} from ${shop.name}${o.shipment ? ` is with ${courierMeta(o.shipment.courier).name} (${o.shipment.trackingCode})` : " is confirmed"}. Total to pay on delivery: ৳${(o.payment.codAmount / 100).toLocaleString("en-IN")}.`,
    `আসসালামু আলাইকুম ${o.shipTo.name}, ${shop.name} থেকে আপনার অর্ডার ${o.orderNo}${o.shipment ? ` ${courierMeta(o.shipment.courier).nameBn}-এ আছে (${o.shipment.trackingCode})` : " কনফার্ম হয়েছে"}। ডেলিভারিতে দেবেন: ৳${(o.payment.codAmount / 100).toLocaleString("en-IN")}।`) + follow.join("");

  /** The one next step for the status (also the sticky button on a phone). */
  const primary = (() => {
    const { edit, ship } = rights;
    if (o.status === "packed" ? !ship : !edit) return null;
    switch (o.status) {
      case "new": return { label: tr("Confirm order", "অর্ডার কনফার্ম"), icon: "check", run: () => void act(() => actions.confirm(o.id), ["Confirmed: stock reserved", "কনফার্ম হয়েছে: স্টক সংরক্ষিত"]) };
      case "confirmed": return { label: tr("Mark packed", "প্যাকড করুন"), icon: "package", run: () => (hasSerial ? setDialog("pack") : void act(() => actions.pack(o.id), ["Packed", "প্যাকড"])) };
      case "packed": return o.booking?.state === "running" ? null : { label: tr("Book courier", "কুরিয়ার বুক"), icon: "truck", run: () => setDialog("book") };
      case "on_hold": return o.tags.includes("check_payment") ? null : { label: tr("Release hold", "হোল্ড ছাড়ুন"), icon: "undo", run: () => void act(() => actions.release(o.id), ["Released", "ছাড়া হয়েছে"]) };
      case "returned": return o.shipment?.rtoReceivedAt ? null : { label: tr("Receive return", "ফেরত গ্রহণ"), icon: "rotateCcw", run: () => setDialog("rto") };
      default: return null;
    }
  })();
  const canEdit = rights.edit && (o.status === "new" || o.status === "confirmed" || (o.status === "on_hold" && (o.holdFrom === "new" || o.holdFrom === "confirmed")));
  const preShip = ["new", "confirmed", "packed", "on_hold"].includes(o.status);

  return (
    <Page title={o.orderNo} subtitle={<span className="flex flex-wrap items-center gap-2"><OrderStatusBadge status={o.status} /><span>{sourceLabel(o.source, bn)} · {date(o.createdAt, true)}</span>{o.tags.includes("needs_advance") && <StatusBadge tone="warning">{tr("Needs advance", "অগ্রিম দরকার")}</StatusBadge>}{o.tags.includes("check_payment") && <StatusBadge tone="warning">{tr("Payment to check", "পেমেন্ট দেখুন")}</StatusBadge>}{o.tags.includes("refund_due") && <StatusBadge tone="danger">{tr("Give money back", "টাকা ফেরত দিন")}</StatusBadge>}{o.tags.includes("check_delivery") && <StatusBadge tone="danger">{tr("Check this parcel", "পার্সেলটি দেখুন")}</StatusBadge>}{o.tags.includes("cod_mismatch") && <StatusBadge tone="danger">{tr("COD differs", "সিওডি মেলেনি")}</StatusBadge>}</span>}
      back={{ label: tr("Online orders", "অনলাইন অর্ডার"), to: "orders" }}
      actions={<>
        {canEdit && <Button variant="secondary" icon="sliders" onClick={() => go(`orders/${o.id}/edit`)}>{tr("Edit", "এডিট")}</Button>}
        <Button variant="secondary" icon="printer" onClick={() => printNode(<PackingSlip orders={[o]} shop={shop} />, "A4", "0")}>{tr("Packing slip", "প্যাকিং স্লিপ")}</Button>
        {o.shipment && <Button variant="secondary" icon="printer" onClick={() => printNode(<ShippingLabels orders={[o]} shop={shop} />, "100mm 150mm", "0")}>{tr("Label", "লেবেল")}</Button>}
        {primary && <span className="hidden sm:inline-flex"><Button icon={primary.icon} loading={busy} onClick={primary.run}>{primary.label}</Button></span>}
      </>}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          {o.booking && <BookingNotice order={o} onBook={rights.ship ? () => setDialog("book") : undefined} />}
          <Card title={tr("Items", "পণ্য")} pad={false}>
            <ul className="divide-y divide-neutral-100">
              {o.items.map((l, i) => (
                <li key={`${l.productId}-${i}`} className="flex items-start gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-semibold text-black">{l.nameSnapshot}</span>
                    <span className="block text-[12px] text-neutral-500">{num(l.qty)} × {money(l.unitPrice)}{l.serialNos?.length ? ` · ${l.serialNos.join(", ")}` : l.serialIds?.length ? ` · ${l.serialIds.map(sid => db.serials.find(s => s.id === sid)?.serial ?? sid).join(", ")}` : ""}</span>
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

          {o.shipment && <CourierPanel order={o} disputes={disputes} onDispute={can("delivery.cod_reconcile") && rights.ship ? () => setDialog("dispute") : undefined} />}

          <Card title={tr("Comments", "মন্তব্য")}>
            {o.comments.length > 0 && <ul className="mb-3 space-y-2">{o.comments.map((c, i) => <li key={i} className="rounded-lg bg-neutral-50 px-3 py-2 text-[13px]"><span className="text-neutral-800">{c.text}</span><span className="mt-0.5 block text-[11.5px] text-neutral-500">{c.by} · {date(c.at, true)}</span></li>)}</ul>}
            {rights.edit && (
              <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void act(() => actions.comment(o.id, comment.trim()), ["Comment added", "মন্তব্য যোগ হয়েছে"]).then(ok => { if (ok) setComment(""); }); }}>
                <input className="min-w-0 flex-1 rounded-xl border border-neutral-200 px-3 py-2 text-[13.5px] outline-none focus:border-black" placeholder={tr("Note for the team", "টিমের জন্য নোট")} value={comment} onChange={e => setComment(e.target.value)} />
                <Button variant="secondary" type="submit" loading={busy} disabled={!comment.trim()}>{tr("Add", "যোগ")}</Button>
              </form>
            )}
          </Card>

          <Card title={tr("Activity", "কার্যক্রম")}>
            <ol className="space-y-2">
              {[...o.events].reverse().map((e, i) => (
                <li key={i} className="flex gap-3 text-[13px]"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-neutral-300" /><span><strong className="text-black">{tr(`${e.from ? "Moved to " : "Created as "}${STATUS[e.to].en.toLowerCase()}`, STATUS[e.to].bn)}</strong>{e.note ? ` · ${e.note}` : ""}<span className="block text-[11.5px] text-neutral-500">{e.by} · {date(e.at, true)}</span></span></li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="space-y-4">
          {shopConnected && o.source === "storefront" && <WalletBox order={o} writable={rights.edit} />}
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
              {link && <Button size="sm" variant="secondary" icon="copy" onClick={() => void navigator.clipboard.writeText(link).then(() => toast(tr("Tracking link copied", "ট্র্যাকিং লিংক কপি হয়েছে"), "success"))}>{tr("Tracking link", "ট্র্যাকিং লিংক")}</Button>}
              {o.customerId && <Button size="sm" variant="ghost" icon="user" onClick={() => go(`customers/${o.customerId}`)}>{tr("Profile", "প্রোফাইল")}</Button>}
            </div>
          </Card>
          <Card title={tr("COD risk", "সিওডি ঝুঁকি")}><RiskPanel phone={o.shipTo.phone} risk={risk} /></Card>
          {rights.edit && preShip && o.booking?.state !== "running" && (
            <Card title={tr("More", "আরও")}>
              <div className="flex flex-wrap gap-2">
                {o.status !== "on_hold" && <Button size="sm" variant="secondary" icon="pause" onClick={() => setDialog("hold")}>{tr("Put on hold", "হোল্ডে রাখুন")}</Button>}
                <Button size="sm" variant="ghost" icon="x" onClick={() => setDialog("cancel")}>{tr("Cancel order", "অর্ডার বাতিল")}</Button>
              </div>
              {o.status === "on_hold" && o.holdFrom && <p className="mt-2 text-[12px] text-neutral-500">{tr(`Will return to “${STATUS[o.holdFrom].en}” when released.`, `ছাড়লে “${STATUS[o.holdFrom].bn}”-এ ফিরবে।`)}</p>}
            </Card>
          )}
          {o.tags.includes("refund_due") && (
            <Card title={tr("Give money back", "টাকা ফেরত দিন")}>
              <p className="text-[13px] text-neutral-600">{tr("An online payment arrived after this order was cancelled or already paid. The comments have the amount and the payment number. Send it back from your SSLCommerz account, then mark it here.", "অর্ডার বাতিল বা পরিশোধ হওয়ার পরে একটি অনলাইন পেমেন্ট এসেছে। পরিমাণ ও পেমেন্ট নম্বর মন্তব্যে আছে। আপনার SSLCommerz অ্যাকাউন্ট থেকে ফেরত দিন, তারপর এখানে চিহ্ন দিন।")}</p>
              {rights.edit && <Button className="mt-3" size="sm" variant="secondary" icon="check" onClick={() => setDialog("refunded")}>{tr("I gave it back", "ফেরত দিয়েছি")}</Button>}
            </Card>
          )}
          {paidAhead && <Card title={tr("Money paid in advance", "অগ্রিম দেওয়া টাকা")}><p className="text-[13px] text-neutral-600">{tr(`The customer paid ${money(o.payment.advance)} in advance (${o.payment.method ?? "—"}). DevEngine doesn't send it back by itself: if you return it, do that from your own account and note it in the comments.`, `গ্রাহক ${money(o.payment.advance)} অগ্রিম দিয়েছিলেন (${o.payment.method ?? "—"})। ডেভইঞ্জিন নিজে টাকা ফেরত পাঠায় না: ফেরত দিলে নিজের অ্যাকাউন্ট থেকে দিন ও মন্তব্যে লিখে রাখুন।`)}</p></Card>}
          {o.status === "cancelled" && o.cancelReason && <Card title={tr("Cancelled", "বাতিল")}><p className="text-[13px] text-neutral-600">{o.cancelReason}</p></Card>}
        </div>
      </div>

      {/* phone: call, WhatsApp and the next step stay in reach */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t border-neutral-200 bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:hidden">
        <a href={telLink(o.shipTo.phone)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-neutral-200" aria-label={tr("Call", "কল")}><Icon name="phone" size={18} /></a>
        <a href={waLink(o.shipTo.phone, waText)} target="_blank" rel="noreferrer" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-neutral-200" aria-label="WhatsApp"><Icon name="send" size={18} /></a>
        {primary ? <Button block icon={primary.icon} loading={busy} onClick={primary.run}>{primary.label}</Button> : <span className="flex flex-1 items-center justify-center text-[13px] text-neutral-500"><OrderStatusBadge status={o.status} /></span>}
      </div>

      <ReasonDialog open={dialog === "cancel"} onClose={() => setDialog(null)} minLength={3} danger title={tr("Cancel this order?", "অর্ডারটি বাতিল করবেন?")} confirmLabel={tr("Cancel order", "অর্ডার বাতিল")}
        body={tr("Reserved stock is released. The customer isn't charged.", "সংরক্ষিত স্টক ছেড়ে দেওয়া হবে।")}
        onConfirm={r => { setDialog(null); void act(() => actions.cancel(o.id, r), ["Order cancelled", "অর্ডার বাতিল হয়েছে"]); }} />
      <ReasonDialog open={dialog === "hold"} onClose={() => setDialog(null)} minLength={3} title={tr("Put on hold", "হোল্ডে রাখুন")} confirmLabel={tr("Hold", "হোল্ড")}
        onConfirm={r => { setDialog(null); void act(() => actions.hold(o.id, r), ["On hold", "হোল্ডে"]); }} />
      <ReasonDialog open={dialog === "refunded"} onClose={() => setDialog(null)} minLength={3} title={tr("Money given back", "টাকা ফেরত দেওয়া হয়েছে")} confirmLabel={tr("Save", "সেভ")}
        body={tr("Write how you sent it and its reference. It is kept in the comments.", "কীভাবে ফেরত দিয়েছেন ও রেফারেন্স লিখুন। এটি মন্তব্যে থাকবে।")}
        onConfirm={r => { setDialog(null); void act(() => actions.refunded(o.id, r), ["Saved", "সেভ হয়েছে"]); }} />
      {dialog === "pack" && <PackDialog order={o} onClose={() => setDialog(null)} />}
      {dialog === "book" && <BookSheet orders={[o]} onClose={() => setDialog(null)} />}
      {dialog === "rto" && <RtoDialog order={o} onClose={() => setDialog(null)} />}
      {dialog === "dispute" && o.shipment && <DisputeDialog order={o} onClose={() => setDialog(null)} />}
    </Page>
  );
}

