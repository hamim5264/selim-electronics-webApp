// COD reconciliation (docs/phase-E §5): what each courier owes, payouts imported from their statement (CSV),
// every parcel matched or flagged. Mismatches lead to a dispute.
import { useMemo, useState } from "react";
import { mockNow } from "../../data/mock/store";
import { errorText, useShopRun } from "../../data/shop/actions";
import { COURIERS, courierMeta } from "../../data/shop/couriers";
import { codRows, codTotals, importPayoutTx, matchPayout, parsePayoutCsv, type CodRow, type CodState } from "../../data/shop/delivery";
import { useShop } from "../../data/shop/store";
import type { CourierKey, CourierPayout } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { MoneyInput, Select, TextInput } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, FilterSelect, PlanNote, Textarea, useMerchantNav, useWritable } from "../kit";

const STATE: Record<CodState, { en: string; bn: string; tone: "neutral" | "warning" | "success" | "dark" }> = {
  in_transit: { en: "On the road", bn: "পথে", tone: "dark" }, awaiting: { en: "Awaiting payout", bn: "পেআউটের অপেক্ষা", tone: "warning" },
  paid: { en: "Paid out", bn: "পেআউট হয়েছে", tone: "success" }, returned: { en: "Returned", bn: "ফেরত", tone: "neutral" },
};

export default function CodRecon() {
  const { tr, money, num, date } = useLocale();
  const { can } = useEntitlement();
  const writable = useWritable();
  const { go } = useMerchantNav();
  const db = useShop(d => d);
  const now = mockNow();
  const [filter, setFilter] = useState<"all" | CodState>("awaiting");
  const [courier, setCourier] = useState<"all" | CourierKey>("all");
  const [importing, setImporting] = useState(false);
  const [open, setOpen] = useState<CourierPayout | null>(null);
  const all = codRows(db, now);
  const t = codTotals(all);
  const rows = all.filter(r => (filter === "all" || r.state === filter) && (courier === "all" || r.order.shipment!.courier === courier)).sort((a, b) => b.ageDays - a.ageDays);
  if (!can("delivery.cod_reconcile")) return <PlanNote>{tr("COD reconciliation (matching courier payouts parcel by parcel) is in Growth.", "সিওডি মিলানো (পার্সেল ধরে কুরিয়ার পেআউট মেলানো) গ্রোথ প্ল্যানে।")}</PlanNote>;

  const columns: Column<CodRow>[] = [
    { key: "o", header: tr("Order", "অর্ডার"), render: r => <span><span className="block font-semibold text-black">{r.order.orderNo}</span><span className="block text-[12px] text-neutral-500">{r.order.shipTo.name}</span></span> },
    { key: "c", header: tr("Courier", "কুরিয়ার"), render: r => <span><span className="block">{courierMeta(r.order.shipment!.courier).name}</span><span className="block font-mono text-[11.5px] text-neutral-500">{r.order.shipment!.consignmentId}</span></span> },
    { key: "s", header: tr("Status", "অবস্থা"), render: r => <span className="flex flex-col items-start gap-0.5"><StatusBadge tone={STATE[r.state].tone}>{tr(STATE[r.state].en, STATE[r.state].bn)}</StatusBadge>{r.state === "awaiting" && <span className={`text-[11.5px] ${r.ageDays > 7 ? "font-semibold text-red-600" : "text-neutral-500"}`}>{tr(`${r.ageDays} days`, `${num(r.ageDays)} দিন`)}</span>}</span> },
    { key: "e", header: tr("COD", "সিওডি"), align: "right", render: r => <span className="tabular-nums">{money(r.order.shipment!.codAmount)}</span> },
    { key: "p", header: tr("Paid", "পেয়েছেন"), align: "right", render: r => (r.paid == null ? <span className="text-neutral-400">—</span> : <span className={`tabular-nums ${r.paid !== r.expected ? "font-semibold text-red-600" : ""}`}>{money(r.paid)}</span>) },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("On the road", "পথে")} value={money(t.inTransit)} icon="truck" />
        <StatCard label={tr("Awaiting payout", "পেআউটের অপেক্ষা")} value={money(t.awaiting)} icon="wallet" sub={tr(`${t.awaitingCount} parcels`, `${num(t.awaitingCount)}টি পার্সেল`)} />
        <StatCard label={tr("Overdue (7+ days)", "বকেয়া (৭+ দিন)")} value={num(t.overdue)} icon="alertCircle" trend={t.overdue ? "down" : undefined} />
        <StatCard label={tr("Paid out", "পেআউট হয়েছে")} value={money(t.paid)} icon="checkCircle" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect label={tr("Show", "দেখান")} value={filter} onChange={v => setFilter(v as typeof filter)} options={[{ value: "all", label: tr("All parcels", "সব পার্সেল") }, ...(Object.keys(STATE) as CodState[]).map(k => ({ value: k, label: tr(STATE[k].en, STATE[k].bn) }))]} />
        <FilterSelect label={tr("Courier", "কুরিয়ার")} value={courier} onChange={v => setCourier(v as typeof courier)} options={[{ value: "all", label: tr("All couriers", "সব কুরিয়ার") }, ...COURIERS.filter(c => c.key !== "manual").map(c => ({ value: c.key, label: c.name }))]} />
        <span className="ml-auto"><Button icon="arrowDown" disabled={!writable} onClick={() => setImporting(true)}>{tr("Import payout", "পেআউট ইমপোর্ট")}</Button></span>
      </div>
      <DataView rows={rows} columns={columns} rowKey={r => r.order.id} onRowClick={r => go(`orders/${r.order.id}`)}
        empty={<EmptyState icon="wallet" title={tr("Nothing here", "এখানে কিছু নেই")} />}
        renderCard={r => (
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold text-black">{r.order.orderNo} · {r.order.shipTo.name}</span><span className="block truncate text-[12px] text-neutral-500">{courierMeta(r.order.shipment!.courier).name} · {r.order.shipment!.consignmentId}</span><span className="mt-1 block"><StatusBadge tone={STATE[r.state].tone}>{tr(STATE[r.state].en, STATE[r.state].bn)}</StatusBadge></span></span>
            <span className="text-right text-[14px] font-semibold tabular-nums">{money(r.order.shipment!.codAmount)}</span>
          </div>
        )} />
      <Card title={tr("Payouts", "পেআউট")} pad={false}>
        {db.payouts.length === 0 ? <p className="px-4 py-6 text-center text-[13px] text-neutral-500">{tr("No payouts imported yet.", "এখনো কোনো পেআউট ইমপোর্ট হয়নি।")}</p> : (
          <ul className="divide-y divide-neutral-100">
            {db.payouts.map(p => {
              const bad = p.lines.filter(l => l.status !== "matched").length;
              return (
                <li key={p.id}><button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-neutral-50" onClick={() => setOpen(p)}>
                  <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold text-black">{p.number} · {courierMeta(p.courier).name} · {p.ref}</span><span className="block text-[12px] text-neutral-500">{date(p.receivedAt)} · {tr(`${p.lines.length} parcels`, `${num(p.lines.length)}টি পার্সেল`)}</span></span>
                  {bad ? <StatusBadge tone="danger">{tr(`${bad} to check`, `${num(bad)}টি দেখুন`)}</StatusBadge> : <StatusBadge tone="success">{tr("All matched", "সব মিলেছে")}</StatusBadge>}
                  <span className="w-24 text-right text-[13.5px] font-semibold tabular-nums">{money(p.amount)}</span>
                </button></li>
              );
            })}
          </ul>
        )}
      </Card>
      {importing && <ImportSheet onClose={() => setImporting(false)} />}
      {open && <PayoutSheet payout={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

const SAMPLE = "Consignment ID,Collected Amount,Delivery Fee,COD Fee,Return Fee";

function ImportSheet({ onClose }: { onClose: () => void }) {
  const { tr, money, num } = useLocale();
  const toast = useToast();
  const run = useShopRun();
  const db = useShop(d => d);
  const { activeBranch } = useMerchantNav();
  const couriers = COURIERS.filter(c => c.key !== "manual" && db.courierAccounts.some(a => a.courier === c.key));
  const [courier, setCourier] = useState<CourierKey>(couriers[0]?.key ?? "steadfast");
  const [ref, setRef] = useState("");
  const [csv, setCsv] = useState("");
  const [amount, setAmount] = useState(0);
  const parsed = useMemo(() => (csv.trim() ? parsePayoutCsv(csv) : null), [csv]);
  const matched = useMemo(() => (parsed ? matchPayout(db, courier, parsed.lines) : []), [db, courier, parsed]);
  const due = matched.reduce((t, l) => t + l.collected - l.deliveryFee - l.codFee - l.returnFee, 0);
  const awaiting = codRows(db, mockNow()).filter(r => r.state === "awaiting" && r.order.shipment!.courier === courier);
  const fillSample = () => {
    const rows = awaiting.map(r => `${r.order.shipment!.consignmentId},${(r.order.shipment!.codAmount / 100).toFixed(2)},${(r.order.shipment!.charge / 100).toFixed(2)},${(r.order.shipment!.codFee / 100).toFixed(2)},0`);
    setCsv([SAMPLE, ...rows].join("\n"));
  };
  const save = () => {
    try {
      const r = run((d, c) => importPayoutTx(d, { courier, ref, amount: amount || due, lines: parsed!.lines, branchId: activeBranch.id }, c));
      toast(tr(`Payout ${r.payout.number} imported`, `পেআউট ${r.payout.number} ইমপোর্ট হয়েছে`), "success");
      onClose();
    } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Sheet open onClose={onClose} width={560} title={tr("Import a courier payout", "কুরিয়ার পেআউট ইমপোর্ট")}
      footer={<div className="flex gap-2"><Button variant="secondary" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button block disabled={!parsed?.lines.length || !ref.trim()} onClick={save}>{tr("Import", "ইমপোর্ট")}</Button></div>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Select label={tr("Courier", "কুরিয়ার")} value={courier} onChange={v => setCourier(v as CourierKey)} options={(couriers.length ? couriers : COURIERS.filter(c => c.key !== "manual")).map(c => ({ value: c.key, label: c.name }))} />
          <TextInput label={tr("Payout reference", "পেআউট রেফারেন্স")} value={ref} onChange={e => setRef(e.target.value)} placeholder="SF-PAYOUT-0420" />
        </div>
        <Textarea label={tr("Statement (CSV from the courier panel)", "স্টেটমেন্ট (কুরিয়ার প্যানেলের CSV)")} rows={6} value={csv} onChange={setCsv} placeholder={SAMPLE} hint={tr("Amounts in taka. Columns: consignment, collected, delivery fee, COD fee, return fee.", "টাকায়। কলাম: কনসাইনমেন্ট, আদায়, ডেলিভারি ফি, সিওডি ফি, রিটার্ন ফি।")} />
        {awaiting.length > 0 && !csv && <Button size="sm" variant="ghost" icon="sparkle" onClick={fillSample}>{tr(`Fill a sample for the ${awaiting.length} awaiting parcels`, `অপেক্ষমাণ ${num(awaiting.length)}টি পার্সেলের নমুনা দিন`)}</Button>}
        {parsed?.errors.map(e => <p key={e} className="text-[12.5px] font-semibold text-red-600">{e}</p>)}
        {matched.length > 0 && (
          <>
            <ul className="max-h-64 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200 text-[13px]">
              {matched.map((l, i) => (
                <li key={`${l.consignmentId}-${i}`} className="flex items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate font-mono">{l.consignmentId}</span>
                  <span className="tabular-nums">{money(l.collected)}</span>
                  <StatusBadge tone={l.status === "matched" ? "success" : "danger"}>{l.status === "matched" ? tr("Matched", "মিলেছে") : l.status === "mismatch" ? tr(`Expected ${money(l.expected ?? 0)}`, `প্রত্যাশিত ${money(l.expected ?? 0)}`) : tr("Unknown", "অজানা")}</StatusBadge>
                </li>
              ))}
            </ul>
            <MoneyInput label={tr("Amount received in the bank", "ব্যাংকে পাওয়া টাকা")} paisa={amount || due} onChange={setAmount} hint={tr(`The statement says ${money(due)} after fees`, `স্টেটমেন্ট অনুযায়ী ফি বাদে ${money(due)}`)} />
            <p className="text-[12px] text-neutral-500">{tr("Courier fees are booked as one Transport & delivery expense.", "কুরিয়ার ফি একটি পরিবহন খরচ হিসেবে যোগ হবে।")}</p>
          </>
        )}
      </div>
    </Sheet>
  );
}

function PayoutSheet({ payout, onClose }: { payout: CourierPayout; onClose: () => void }) {
  const { tr, money, date } = useLocale();
  const { go } = useMerchantNav();
  const orders = useShop(d => d.orders);
  const fees = payout.lines.reduce((t, l) => t + l.deliveryFee + l.codFee + l.returnFee, 0);
  return (
    <Sheet open onClose={onClose} width={560} title={`${payout.number} · ${courierMeta(payout.courier).name}`}>
      <div className="space-y-3 text-[13.5px]">
        <dl className="grid grid-cols-2 gap-2">
          <div><dt className="text-[12px] text-neutral-500">{tr("Reference", "রেফারেন্স")}</dt><dd className="font-semibold">{payout.ref}</dd></div>
          <div><dt className="text-[12px] text-neutral-500">{tr("Received", "পেয়েছেন")}</dt><dd className="font-semibold">{date(payout.receivedAt)}</dd></div>
          <div><dt className="text-[12px] text-neutral-500">{tr("COD collected", "সিওডি আদায়")}</dt><dd className="font-semibold tabular-nums">{money(payout.lines.reduce((t, l) => t + l.collected, 0))}</dd></div>
          <div><dt className="text-[12px] text-neutral-500">{tr("Courier fees", "কুরিয়ার ফি")}</dt><dd className="font-semibold tabular-nums">{money(fees)}</dd></div>
          <div><dt className="text-[12px] text-neutral-500">{tr("Amount received", "পাওয়া টাকা")}</dt><dd className="font-semibold tabular-nums">{money(payout.amount)}</dd></div>
          <div><dt className="text-[12px] text-neutral-500">{tr("Difference", "পার্থক্য")}</dt><dd className={`font-semibold tabular-nums ${payout.difference ? "text-red-600" : ""}`}>{money(payout.difference)}</dd></div>
        </dl>
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
          {payout.lines.map((l, i) => {
            const o = orders.find(x => x.id === l.orderId);
            return (
              <li key={`${l.consignmentId}-${i}`} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1"><span className="block truncate font-mono text-[12.5px]">{l.consignmentId}</span>{o && <button className="text-[12px] font-semibold underline" onClick={() => { onClose(); go(`orders/${o.id}`); }}>{o.orderNo}</button>}</span>
                <span className="text-right tabular-nums"><span className="block">{money(l.collected)}</span>{l.status === "mismatch" && <span className="block text-[11.5px] text-red-600">{tr("expected", "প্রত্যাশিত")} {money(l.expected ?? 0)}</span>}</span>
                <StatusBadge tone={l.status === "matched" ? "success" : "danger"}>{l.status === "matched" ? tr("Matched", "মিলেছে") : l.status === "mismatch" ? tr("Mismatch", "অমিল") : tr("Unknown", "অজানা")}</StatusBadge>
              </li>
            );
          })}
        </ul>
        {payout.lines.some(l => l.status === "mismatch") && <p className="text-[12.5px] text-neutral-600">{tr("Open the order and use “Dispute a charge or COD” to claim the difference.", "অর্ডার খুলে “চার্জ বা সিওডি নিয়ে বিরোধ” দিয়ে পার্থক্য দাবি করুন।")}</p>}
      </div>
    </Sheet>
  );
}
