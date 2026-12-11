// Delivery overview: parcels on the road, COD owed by couriers, returns waiting to be received, courier scores.
import { mockNow } from "../../data/mock/store";
import { courierMeta } from "../../data/shop/couriers";
import { codRows, codTotals, courierPerformance } from "../../data/shop/delivery";
import { useShop } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatCard, StatusBadge } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { relTime } from "../../workspace/kit";
import { Card, useMerchantNav } from "../kit";
import { OrderStatusBadge } from "../orders/shared";

export default function DeliveryHome() {
  const { tr, bn, money, num } = useLocale();
  const { go } = useMerchantNav();
  const db = useShop(d => d);
  const now = mockNow();
  const rows = codRows(db, now);
  const t = codTotals(rows);
  const onRoad = db.orders.filter(o => o.status === "shipped");
  const rto = db.orders.filter(o => o.status === "returned" && !o.shipment?.rtoReceivedAt);
  const perf = courierPerformance(db, new Date(now.getTime() - 90 * 86400000), now);
  const toBook = db.orders.filter(o => o.status === "packed").length;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("On the road", "পথে")} value={num(onRoad.length)} icon="truck" sub={tr(`${money(t.inTransit)} COD`, `সিওডি ${money(t.inTransit)}`)} />
        <StatCard label={tr("Couriers owe you", "কুরিয়ারের কাছে পাওনা")} value={money(t.awaiting)} icon="wallet" sub={tr(`${t.awaitingCount} delivered, not paid out`, `${num(t.awaitingCount)}টি ডেলিভারড, পেআউট হয়নি`)} trend={t.overdue ? "down" : undefined} />
        <StatCard label={tr("Returns to receive", "ফেরত গ্রহণ বাকি")} value={num(rto.length)} icon="rotateCcw" />
        <StatCard label={tr("Packed, not booked", "প্যাকড, বুক হয়নি")} value={num(toBook)} icon="package" />
      </div>
      {db.courierAccounts.length === 0 && (
        <Card><EmptyState icon="truck" title={tr("Connect a courier", "কুরিয়ার যুক্ত করুন")} body={tr("Book parcels, print labels and track them without leaving DevEngine.", "ডেভইঞ্জিন থেকেই পার্সেল বুক, লেবেল প্রিন্ট ও ট্র্যাক করুন।")} action={<Button icon="plus" onClick={() => go("delivery/couriers")}>{tr("Connect", "যুক্ত করুন")}</Button>} /></Card>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={tr("On the road", "পথে")} pad={false}>
          {onRoad.length === 0 ? <p className="px-4 py-6 text-center text-[13px] text-neutral-500">{tr("No parcels on the road.", "পথে কোনো পার্সেল নেই।")}</p> : (
            <ul className="divide-y divide-neutral-100">
              {onRoad.slice(0, 8).map(o => (
                <li key={o.id}><button className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-neutral-50" onClick={() => go(`orders/${o.id}`)}>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold text-black">{o.orderNo} · {o.shipTo.name}</span><span className="block truncate text-[12px] text-neutral-500">{courierMeta(o.shipment!.courier).name} · {o.shipment!.status.replace(/_/g, " ")} · {relTime(o.shipment!.events[o.shipment!.events.length - 1].at, now, bn, num)}</span></span>
                  <span className="text-[13px] font-semibold tabular-nums">{money(o.payment.codAmount)}</span>
                </button></li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={tr("Returns waiting", "অপেক্ষমাণ ফেরত")} pad={false}>
          {rto.length === 0 ? <p className="px-4 py-6 text-center text-[13px] text-neutral-500">{tr("Nothing to receive.", "গ্রহণ করার কিছু নেই।")}</p> : (
            <ul className="divide-y divide-neutral-100">
              {rto.map(o => (
                <li key={o.id}><button className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-neutral-50" onClick={() => go(`orders/${o.id}`)}>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold text-black">{o.orderNo} · {o.shipTo.name}</span><span className="block truncate text-[12px] text-neutral-500">{courierMeta(o.shipment!.courier).name} · {o.items.map(l => `${l.qty}× ${l.nameSnapshot}`).join(", ")}</span></span>
                  <OrderStatusBadge status={o.status} />
                </button></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Card title={tr("Courier scores (90 days)", "কুরিয়ার স্কোর (৯০ দিন)")} actions={<Button size="sm" variant="ghost" icon="reports" onClick={() => go("reports/couriers")}>{tr("Report", "রিপোর্ট")}</Button>} pad={false}>
        {perf.length === 0 ? <p className="px-4 py-6 text-center text-[13px] text-neutral-500">{tr("No parcels yet.", "এখনো কোনো পার্সেল নেই।")}</p> : (
          <ul className="divide-y divide-neutral-100">
            {perf.map(p => (
              <li key={p.courier} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold text-black">{courierMeta(p.courier).name}</span><span className="block text-[12px] text-neutral-500">{tr(`${p.shipped} shipped · ${p.delivered} delivered · ${p.returned} returned`, `${num(p.shipped)} পাঠানো · ${num(p.delivered)} ডেলিভারড · ${num(p.returned)} ফেরত`)}{p.avgDays != null ? tr(` · ${p.avgDays} days avg`, ` · গড় ${num(p.avgDays)} দিন`) : ""}</span></span>
                <StatusBadge tone={p.successPct >= 90 ? "success" : p.successPct >= 75 ? "warning" : "danger"}>{num(p.successPct)}%</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
