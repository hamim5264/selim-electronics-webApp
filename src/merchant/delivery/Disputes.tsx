// Courier disputes (docs/phase-E §5): wrong weight, wrong charge or short COD. Open → sent to the courier →
// resolved (with the credit received) or rejected.
import { useState } from "react";
import { courierMeta } from "../../data/shop/couriers";
import { useOrderActions } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { shopConnected } from "../../data/shop/connected";
import { useShop } from "../../data/shop/store";
import { useDisputes } from "../../data/shop/useOrders";
import type { Dispute, DisputeStatus } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatusBadge, type Tone } from "../../ui/Display";
import { MoneyInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { FilterSelect, useMerchantNav } from "../kit";
import { useOrderRights } from "../orders/shared";

const ST: Record<DisputeStatus, { en: string; bn: string; tone: Tone }> = {
  open: { en: "Open", bn: "খোলা", tone: "warning" }, sent: { en: "Sent to courier", bn: "কুরিয়ারে পাঠানো", tone: "brand" },
  resolved: { en: "Resolved", bn: "সমাধান", tone: "success" }, rejected: { en: "Rejected", bn: "প্রত্যাখ্যাত", tone: "neutral" },
};
const KIND: Record<Dispute["kind"], [string, string]> = { weight: ["Wrong weight", "ভুল ওজন"], charge: ["Wrong charge", "ভুল চার্জ"], cod: ["COD short", "সিওডি কম"] };

export default function Disputes() {
  const { tr, bn, money, date } = useLocale();
  const { go } = useMerchantNav();
  const toast = useToast();
  const actionsOf = useOrderActions();
  const [busy, saving] = useSaving();
  const { ship: writable } = useOrderRights();
  const list = useDisputes();
  const db = useShop(d => d);
  const [filter, setFilter] = useState<"active" | "all">("active");
  const [resolving, setResolving] = useState<Dispute | null>(null);
  const rows = db.disputes.filter(d => filter === "all" || d.status === "open" || d.status === "sent");
  const orderNo = (d: Dispute) => d.orderNo ?? db.orders.find(o => o.id === d.orderId)?.orderNo ?? "—";
  const step = (d: Dispute, s: "sent" | "rejected") => void saving(async () => { await actionsOf.setDispute(d.id, s); toast(tr(ST[s].en, ST[s].bn), "success"); });
  const actions = (d: Dispute) => writable && (d.status === "open" || d.status === "sent") ? (
    <span className="flex flex-wrap gap-1.5" onClick={e => e.stopPropagation()}>
      {d.status === "open" && <Button size="sm" variant="secondary" icon="send" loading={busy} onClick={() => step(d, "sent")}>{tr("Mark sent", "পাঠানো হয়েছে")}</Button>}
      <Button size="sm" variant="secondary" icon="check" onClick={() => setResolving(d)}>{tr("Resolve", "সমাধান")}</Button>
      <Button size="sm" variant="ghost" onClick={() => step(d, "rejected")}>{tr("Rejected", "প্রত্যাখ্যাত")}</Button>
    </span>
  ) : d.credit ? <span className="text-[12.5px] text-neutral-600">{tr("Credit", "ক্রেডিট")} {money(d.credit)}</span> : null;
  const columns: Column<Dispute>[] = [
    { key: "n", header: tr("Dispute", "বিরোধ"), render: d => <span><span className="block font-semibold text-black">{d.number}</span><span className="block text-[12px] text-neutral-500">{orderNo(d)} · {date(d.at)}</span></span> },
    { key: "k", header: tr("Issue", "সমস্যা"), render: d => <span><span className="block">{tr(KIND[d.kind][0], KIND[d.kind][1])} · {bn ? courierMeta(d.courier).nameBn : courierMeta(d.courier).name}</span><span className="block max-w-[280px] truncate text-[12px] text-neutral-500">{d.note}</span></span> },
    { key: "a", header: tr("Difference", "পার্থক্য"), align: "right", render: d => <span className="font-semibold tabular-nums">{money(Math.abs(d.charged - d.claimed))}</span> },
    { key: "s", header: tr("Status", "অবস্থা"), render: d => <StatusBadge tone={ST[d.status].tone}>{tr(ST[d.status].en, ST[d.status].bn)}</StatusBadge> },
    { key: "x", header: "", render: d => actions(d) },
  ];
  return (
    <div className="space-y-4">
      <FilterSelect label={tr("Show", "দেখান")} value={filter} onChange={v => setFilter(v as typeof filter)} options={[{ value: "active", label: tr("Open and sent", "খোলা ও পাঠানো") }, { value: "all", label: tr("All disputes", "সব বিরোধ") }]} />
      <DataView rows={list.ready || rows.length ? rows : undefined} loading={shopConnected ? !list.ready : undefined} error={shopConnected ? list.error : undefined} onRetry={list.reload} columns={columns} rowKey={d => d.id} onRowClick={d => go(`orders/${d.orderId}`)}
        empty={<EmptyState icon="checkCircle" title={tr("No open disputes", "কোনো খোলা বিরোধ নেই")} body={tr("Open one from a delivered order when a charge or COD payout looks wrong.", "চার্জ বা সিওডি ভুল মনে হলে ডেলিভারড অর্ডার থেকে খুলুন।")} />}
        renderCard={d => (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2"><span className="flex-1 text-[14px] font-semibold text-black">{d.number} · {orderNo(d)}</span><StatusBadge tone={ST[d.status].tone}>{tr(ST[d.status].en, ST[d.status].bn)}</StatusBadge></div>
            <div className="text-[12.5px] text-neutral-600">{tr(KIND[d.kind][0], KIND[d.kind][1])} · {bn ? courierMeta(d.courier).nameBn : courierMeta(d.courier).name} · {money(Math.abs(d.charged - d.claimed))}</div>
            {actions(d)}
          </div>
        )} />
      {resolving && <ResolveDialog dispute={resolving} onClose={() => setResolving(null)} />}
    </div>
  );
}

function ResolveDialog({ dispute, onClose }: { dispute: Dispute; onClose: () => void }) {
  const { tr } = useLocale();
  const toast = useToast();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const [credit, setCredit] = useState(Math.abs(dispute.charged - dispute.claimed));
  return (
    <Dialog open onClose={onClose} size="sm" title={tr(`Resolve ${dispute.number}`, `${dispute.number} সমাধান`)}
      footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} onClick={() => void saving(async () => { await actions.setDispute(dispute.id, "resolved", credit); toast(tr("Resolved", "সমাধান হয়েছে"), "success"); onClose(); })}>{tr("Resolve", "সমাধান")}</Button></div>}>
      <MoneyInput label={tr("Credit the courier gave back", "কুরিয়ার কত ফেরত দিল")} paisa={credit} onChange={setCredit} />
    </Dialog>
  );
}
