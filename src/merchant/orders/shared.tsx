// Shared pieces for online orders: labels, the risk badge and panel, the shipment timeline, labels and packing slips.
import { useState } from "react";
import { ApiError } from "../../api/client";
import { shopConnected } from "../../data/shop/connected";
import { SHIPMENT_LABEL, courierMeta } from "../../data/shop/couriers";
import { useOrderActions } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { normalizePhone } from "../../data/shop/smartPaste";
import { useShop } from "../../data/shop/store";
import type { Order, OrderSource, OrderStatus, RiskLevel, RiskSnapshot } from "../../data/shop/types";
import { useWebsite } from "../../data/shop/useWebsite";
import { useRisk as useRiskOf } from "../../data/shop/useOrders";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge, type Tone } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { usePrompt } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";
import { ReasonDialog } from "../../workspace/kit";
import { useRoleAllows } from "../access";
import CourierHistory from "./CourierHistory";

/** What this person may do with orders here: their role, and the shop isn't read-only. */
export function useOrderRights() {
  const full = useEntitlement().effective.mode === "full";
  const allows = useRoleAllows();
  return { create: full && allows("orders.create"), edit: full && allows("orders.edit"), ship: full && allows("orders.ship"), settings: full && allows("settings.manage"), payouts: full && allows("expenses.create") };
}
/** Why the server said no, in one word ("booking_unsure", "courier_cancel" …). */
export const reasonOf = (e: unknown): string | undefined => (e instanceof ApiError ? (e.details as { reason?: string } | undefined)?.reason : undefined);
/** Live risk for a phone as it is typed, for who may see it. */
export function useRisk(phone: string, except?: string): RiskSnapshot | null {
  const { can, planName } = useEntitlement();
  const allows = useRoleAllows();
  return useRiskOf(phone, { except, on: can("delivery.cod_risk") && allows("orders.view") });
}
/** The page of the shop's website where a customer can follow the order. */
export function useTrackLink(): (o: Pick<Order, "trackToken">) => string | null {
  const { url } = useWebsite();
  return o => (url && o.trackToken ? `${url}/order/${o.trackToken}` : null);
}

export const STATUS: Record<OrderStatus, { en: string; bn: string; tone: Tone }> = {
  pending_payment: { en: "Awaiting payment", bn: "পেমেন্টের অপেক্ষায়", tone: "warning" },
  new: { en: "New", bn: "নতুন", tone: "brand" }, confirmed: { en: "Confirmed", bn: "কনফার্মড", tone: "neutral" }, packed: { en: "Packed", bn: "প্যাকড", tone: "neutral" },
  shipped: { en: "Shipped", bn: "পাঠানো হয়েছে", tone: "dark" }, delivered: { en: "Delivered", bn: "ডেলিভারড", tone: "success" }, returned: { en: "Returned", bn: "ফেরত", tone: "warning" },
  cancelled: { en: "Cancelled", bn: "বাতিল", tone: "neutral" }, on_hold: { en: "On hold", bn: "হোল্ডে", tone: "warning" },
};
export const SOURCES: { value: OrderSource; en: string; bn: string; icon: string }[] = [
  { value: "facebook", en: "Facebook", bn: "ফেসবুক", icon: "globe" }, { value: "whatsapp", en: "WhatsApp", bn: "হোয়াটসঅ্যাপ", icon: "phone" },
  { value: "instagram", en: "Instagram", bn: "ইনস্টাগ্রাম", icon: "sparkle" }, { value: "phone", en: "Phone call", bn: "ফোন কল", icon: "phone" },
  { value: "storefront", en: "Online store", bn: "অনলাইন স্টোর", icon: "store" }, { value: "other", en: "Other", bn: "অন্যান্য", icon: "tag" },
];
export const sourceLabel = (s: OrderSource, bn: boolean) => { const x = SOURCES.find(y => y.value === s); return x ? (bn ? x.bn : x.en) : s; };

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { tr } = useLocale();
  const s = STATUS[status];
  return <StatusBadge tone={s.tone}>{tr(s.en, s.bn)}</StatusBadge>;
}

const RISK: Record<RiskLevel, { en: string; bn: string; tone: Tone; icon: string }> = {
  trusted: { en: "Trusted", bn: "বিশ্বস্ত", tone: "success", icon: "checkCircle" }, new: { en: "New buyer", bn: "নতুন ক্রেতা", tone: "neutral", icon: "user" },
  watch: { en: "Watch", bn: "সতর্ক", tone: "warning", icon: "eye" }, high: { en: "High risk", bn: "উচ্চ ঝুঁকি", tone: "danger", icon: "alertCircle" },
};
export function RiskBadge({ risk, compact }: { risk: Pick<RiskSnapshot, "level" | "successPct" | "delivered" | "returned"> | undefined | null; compact?: boolean }) {
  const { tr, num } = useLocale();
  if (!risk) return null;
  const r = RISK[risk.level];
  const total = risk.delivered + risk.returned;
  return <StatusBadge tone={r.tone}>{tr(r.en, r.bn)}{!compact && total > 0 ? ` · ${num(risk.successPct ?? 0)}%` : ""}</StatusBadge>;
}

/** What the risk means and what to do about it: OTP, ask for an advance, block. */
export function RiskPanel({ phone, risk, onAskAdvance }: { phone: string; risk: RiskSnapshot | null; onAskAdvance?: () => void }) {
  const { tr, bn, num } = useLocale();
  const toast = useToast();
  const ask = usePrompt();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const { edit: writable } = useOrderRights();
  const { can, planName } = useEntitlement();
  const blocked = useShop(d => d.blocklist.find(b => b.phone === normalizePhone(phone)));
  const [blocking, setBlocking] = useState(false);
  const [otp, setOtp] = useState<"idle" | "sent" | "ok">("idle");
  const valid = normalizePhone(phone);
  const block = writable && (blocked
    ? <Button size="sm" variant="ghost" icon="undo" loading={busy} onClick={() => void saving(async () => { await actions.unblock(valid ?? phone); toast(tr("Unblocked", "আনব্লক হয়েছে"), "success"); })}>{tr("Unblock", "আনব্লক")}</Button>
    : <Button size="sm" variant="ghost" icon="lock" onClick={() => setBlocking(true)}>{tr("Block number", "নম্বর ব্লক")}</Button>);
  const blockDialog = <ReasonDialog open={blocking} onClose={() => setBlocking(false)} minLength={3} title={tr("Block this number?", "এই নম্বর ব্লক করবেন?")} confirmLabel={tr("Block", "ব্লক")}
    onConfirm={reason => void saving(async () => { await actions.block(valid ?? phone, reason); toast(tr("Blocked: new orders from it show as high risk", "ব্লক হয়েছে: এর নতুন অর্ডার উচ্চ ঝুঁকি দেখাবে"), "success"); setBlocking(false); })} />;
  if (!risk && valid && shopConnected) return (
    <div className="space-y-2 text-[12.5px] text-neutral-500">
      <p>{blocked ? tr("This number is on your blocklist.", "এই নম্বরটি আপনার ব্লকলিস্টে আছে।") : can("delivery.cod_risk") ? tr("Checking this number…", "নম্বরটি দেখা হচ্ছে…") : tr(`Delivery history and risk scores of a number are in the ${planName("delivery.cod_risk", bn)} plan.`, `নম্বরের ডেলিভারি ইতিহাস ও ঝুঁকি স্কোর ${planName("delivery.cod_risk", bn)} প্ল্যানে।`)}</p>
      <CourierHistory phone={phone} />{!can("delivery.cod_risk") && block}{blockDialog}
    </div>
  );
  if (!risk) return <p className="text-[12.5px] text-neutral-500">{tr("Enter a mobile number to see the buyer's delivery history.", "ক্রেতার ডেলিভারি ইতিহাস দেখতে মোবাইল নম্বর দিন।")}</p>;
  const r = RISK[risk.level];
  const total = risk.delivered + risk.returned;
  return (
    <div className={`rounded-xl border p-3 ${risk.level === "high" ? "border-neutral-900 bg-neutral-50" : risk.level === "watch" ? "border-amber-300 bg-amber-50/60" : "border-neutral-200"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Icon name={r.icon} size={16} className={risk.level === "trusted" ? "text-cyan-700" : "text-neutral-700"} />
        <span className="text-[14px] font-semibold text-black">{tr(r.en, r.bn)}</span>
        {total > 0 && <span className="text-[12.5px] text-neutral-600">{tr(`${risk.successPct}% delivered (${risk.delivered} of ${total})`, `${num(risk.successPct ?? 0)}% ডেলিভারড (${num(total)}-এর মধ্যে ${num(risk.delivered)})`)}</span>}
        <span className="ml-auto text-[11.5px] text-neutral-400">{risk.source === "network" || risk.source === "both" ? tr("Shop + DevEngine network", "দোকান + ডেভইঞ্জিন নেটওয়ার্ক") : tr("This shop only", "শুধু এই দোকান")}</span>
      </div>
      <ul className="mt-1.5 space-y-0.5 text-[12.5px] text-neutral-600">
        {risk.blocked && <li>{tr("This number is on your blocklist.", "এই নম্বরটি আপনার ব্লকলিস্টে আছে।")}</li>}
        {risk.recentReturn && <li>{tr("Returned a parcel in the last 30 days.", "গত ৩০ দিনে একটি পার্সেল ফেরত দিয়েছেন।")}</li>}
        {risk.cancelled > 0 && <li>{tr(`${risk.cancelled} cancelled order${risk.cancelled === 1 ? "" : "s"}.`, `${num(risk.cancelled)}টি বাতিল অর্ডার।`)}</li>}
        {risk.level === "new" && !risk.blocked && <li>{total > 0 ? tr("Only a few parcels so far: a quick call before shipping helps.", "এখনো অল্প কয়েকটি পার্সেল: পাঠানোর আগে একটা ফোন করে নিন।") : tr("No delivery history yet: a quick call before shipping helps.", "এখনো কোনো ডেলিভারি ইতিহাস নেই: পাঠানোর আগে একটা ফোন করে নিন।")}</li>}
        {risk.level === "high" && <li>{tr("Ask for the delivery charge (or more) in advance before shipping.", "পাঠানোর আগে ডেলিভারি চার্জ (বা বেশি) অগ্রিম নিন।")}</li>}
      </ul>
      <CourierHistory phone={phone} />
      {(risk.level === "high" || risk.level === "watch" || risk.level === "new") && (
        <div className="mt-2 flex flex-wrap gap-2">
          {!shopConnected && <Button size="sm" variant="secondary" icon={otp === "ok" ? "checkCircle" : "send"} disabled={otp === "ok"} onClick={async () => {
            if (otp === "idle") { setOtp("sent"); toast(tr("OTP sent (demo code 1234)", "ওটিপি পাঠানো হয়েছে (ডেমো কোড ১২৩৪)"), "success"); }
            else { const code = await ask({ title: tr("Enter the OTP", "ওটিপি দিন"), body: tr("Ask the buyer to read out the code they got by SMS.", "ক্রেতাকে SMS-এ পাওয়া কোডটি বলতে বলুন।"), label: tr("Code", "কোড"), placeholder: "1234", inputMode: "numeric", maxLength: 6, confirmLabel: tr("Verify", "যাচাই করুন") }); if (code === "1234") { setOtp("ok"); toast(tr("Phone verified", "ফোন যাচাই হয়েছে"), "success"); } else if (code) toast(tr("Wrong code", "ভুল কোড"), "error"); }
          }}>{otp === "ok" ? tr("Phone verified", "ফোন যাচাই হয়েছে") : otp === "sent" ? tr("Enter OTP", "ওটিপি দিন") : tr("Verify by OTP", "ওটিপি দিয়ে যাচাই")}</Button>}
          {onAskAdvance && <Button size="sm" variant="secondary" icon="banknote" onClick={onAskAdvance}>{tr("Ask for an advance", "অগ্রিম চান")}</Button>}
          {block}
        </div>
      )}
      {blockDialog}
    </div>
  );
}

export function ShipmentTimeline({ order }: { order: Order }) {
  const { tr, date } = useLocale();
  const sh = order.shipment;
  if (!sh) return null;
  return (
    <ol className="space-y-2.5">
      {[...sh.events].reverse().map((e, i) => (
        <li key={`${e.status}-${e.at}-${i}`} className="flex gap-3">
          <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${i === 0 ? "bg-cyan-600" : "bg-neutral-300"}`} />
          <span className="min-w-0">
            <span className="block text-[13.5px] font-semibold text-black">{tr(SHIPMENT_LABEL[e.status][0], SHIPMENT_LABEL[e.status][1])}</span>
            <span className="block text-[12px] text-neutral-500">{date(e.at, true)}{e.note ? ` · ${e.note}` : ""}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export const addressText = (o: Pick<Order, "shipTo">) => [o.shipTo.line, o.shipTo.area, o.shipTo.upazila, o.shipTo.district].filter(Boolean).join(", ");
export const telLink = (phone: string) => `tel:${normalizePhone(phone) ?? phone}`;

// ── print: shipping labels (A4, 2×4 or 100×150 mm thermal) and the packing slip ──
export function ShippingLabels({ orders, shop }: { orders: Order[]; shop: { name: string; phone: string } }) {
  return (
    <div style={{ fontFamily: "system-ui, sans-serif", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6mm", padding: "8mm" }}>
      {orders.map(o => (
        <div key={o.id} style={{ border: "1.5px solid #000", borderRadius: 6, padding: "4mm", breakInside: "avoid", minHeight: "62mm", fontSize: 11 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 12 }}>
            <span>{o.shipment ? courierMeta(o.shipment.courier).name : "—"}</span><span>{o.orderNo}</span>
          </div>
          {o.shipment && <div style={{ fontFamily: "monospace", fontSize: 18, fontWeight: 800, letterSpacing: 1, margin: "2mm 0", borderTop: "1px dashed #000", borderBottom: "1px dashed #000", padding: "1.5mm 0", textAlign: "center" }}>{o.shipment.consignmentId}</div>}
          <div style={{ fontSize: 10, textTransform: "uppercase", color: "#555" }}>To</div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{o.shipTo.name}</div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>{o.shipTo.phone}</div>
          <div>{addressText(o)}</div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: "2mm", fontWeight: 800, fontSize: 14 }}>
            <span>COD ৳{(o.payment.codAmount / 100).toLocaleString("en-IN")}</span><span>{o.weightKg} kg</span>
          </div>
          <div style={{ marginTop: "2mm", fontSize: 10, color: "#444" }}>From: {shop.name} · {shop.phone}</div>
        </div>
      ))}
    </div>
  );
}

export function PackingSlip({ orders, shop }: { orders: Order[]; shop: { name: string; phone: string } }) {
  return (
    <div style={{ fontFamily: "system-ui, sans-serif", fontSize: 12 }}>
      {orders.map((o, k) => (
        <section key={o.id} style={{ padding: "12mm", pageBreakAfter: k < orders.length - 1 ? "always" : undefined }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <h1 style={{ fontSize: 18, margin: 0 }}>{shop.name}</h1><strong>Packing slip · {o.orderNo}</strong>
          </div>
          <p style={{ margin: "4mm 0" }}><strong>{o.shipTo.name}</strong> · {o.shipTo.phone}<br />{addressText(o)}</p>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>{["Item", "Qty", "Packed ✓"].map(h => <th key={h} style={{ textAlign: "left", borderBottom: "1px solid #000", padding: "2mm 0" }}>{h}</th>)}</tr></thead>
            <tbody>{o.items.map((l, i) => <tr key={`${l.productId}-${i}`}><td style={{ padding: "2mm 0", borderBottom: "1px solid #ddd" }}>{l.nameSnapshot}{l.serialNos?.length ? ` (${l.serialNos.join(", ")})` : l.serialIds?.length ? ` (${l.serialIds.length} serial)` : ""}</td><td>{l.qty}</td><td>☐</td></tr>)}</tbody>
          </table>
          <p style={{ marginTop: "4mm" }}>Collect on delivery: <strong>৳{(o.payment.codAmount / 100).toLocaleString("en-IN")}</strong>{o.payment.advance ? ` (advance ৳${(o.payment.advance / 100).toLocaleString("en-IN")} received)` : ""}</p>
          {o.notes && <p>Note: {o.notes}</p>}
          <p style={{ marginTop: "8mm", color: "#555" }}>Thank you for shopping with {shop.name}. Questions? Call {shop.phone}.</p>
        </section>
      ))}
    </div>
  );
}
