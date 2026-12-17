// One phone or device by its serial: bought from whom, sold to whom, warranty, claims and repairs.
import type { SerialEventKind, SerialStory } from "@devengine/contracts/serials";
import { useServerRecord } from "../../data/shop/serverList";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge, type Tone } from "../../ui/Display";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { ErrorState, Skeleton } from "../../ui/States";
import { NAV_PERMISSION, useCan, useRoleAllows } from "../access";
import { KV, branchLabel, useMerchantNav } from "../kit";
import { SERIAL_STATUS } from "./shared";

const EVENT: Record<SerialEventKind, [string, string, string]> = {
  bought: ["Bought", "কেনা", "purchases"], bought_used: ["Bought used", "পুরোনো কেনা", "banknote"], opening: ["Opening stock", "শুরুর স্টক", "package"],
  transfer_out: ["Sent to another branch", "অন্য শাখায় পাঠানো", "truck"], transfer_in: ["Arrived at the branch", "শাখায় এসেছে", "truck"], transfer_loss: ["Lost on the way", "পথে হারানো", "alertCircle"],
  sold: ["Sold", "বিক্রি", "receipt"], order: ["Online order", "অনলাইন অর্ডার", "orders"], returned: ["Came back", "ফেরত এসেছে", "undo"], void: ["Sale voided", "বিক্রি বাতিল", "x"],
  adjusted: ["Stock adjusted", "স্টক সমন্বয়", "sliders"], supplier_return: ["Returned to the supplier", "সাপ্লায়ারকে ফেরত", "undo"], claim: ["Warranty claim", "ওয়ারেন্টি ক্লেইম", "shield"], repair: ["Repair", "মেরামত", "settings"],
  used_in_job: ["Used in a repair", "মেরামতে ব্যবহৃত", "settings"], back_from_job: ["Back from a repair", "মেরামত থেকে ফেরত", "undo"], replaced: ["Replaced under warranty", "ওয়ারেন্টিতে বদল", "rotateCcw"], replacement: ["Given as a replacement", "বদলি হিসেবে দেওয়া", "rotateCcw"],
};
const GO = { sale: "sales", job: "service", used: "used-goods", supplier: "suppliers", order: "orders" } as const;
export const WARRANTY: Record<"in" | "over" | "none", [string, string, Tone]> = {
  in: ["Under warranty", "ওয়ারেন্টি আছে", "success"], over: ["Warranty is over", "ওয়ারেন্টি শেষ", "danger"], none: ["No warranty", "ওয়ারেন্টি নেই", "neutral"],
};

export default function SerialSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { tr, bn, money, date } = useLocale();
  const { go, branchOf } = useMerchantNav();
  const allows = useRoleAllows(), can = useCan();
  const { data: s, error, reload } = useServerRecord<SerialStory>(id ? `/stock/serials/${id}` : null);
  if (!id) return null;
  const sees = (nav: string) => !NAV_PERMISSION[nav] || allows(NAV_PERMISSION[nav]);
  const makes = !!s && s.item.status === "sold" && can("service.create", { write: true });
  return (
    <Sheet open onClose={onClose} width={480} title={s?.item.serial ?? tr("Serial / IMEI", "সিরিয়াল / IMEI")}
      footer={s && (s.openJob || makes) ? (
        <div className="flex gap-2">
          {s.openJob ? <Button block icon="settings" onClick={() => go(`service/${s.openJob!.id}`)}>{tr("Open job {n}", "কাজ {n} খুলুন", { n: s.openJob.number })}</Button> : <>
            <Button block variant={s.warranty === "in" ? "primary" : "secondary"} icon="shield" onClick={() => go(`service/new/claim/serial/${s.item.id}`)}>{tr("Warranty claim", "ওয়ারেন্টি ক্লেইম")}</Button>
            <Button block variant={s.warranty === "in" ? "secondary" : "primary"} icon="settings" onClick={() => go(`service/new/repair/serial/${s.item.id}`)}>{tr("Repair", "মেরামত")}</Button>
          </>}
        </div>
      ) : undefined}>
      {!s ? (error ? <ErrorState message={error} onRetry={reload} /> : <div className="space-y-3" role="status" aria-label={tr("Loading", "লোড হচ্ছে")}><Skeleton className="h-20 w-full" /><Skeleton className="h-40 w-full" /></div>) : (
        <div className="space-y-5">
          <div>
            <p className="text-[15px] font-semibold text-black">{s.item.productName}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <StatusBadge tone={SERIAL_STATUS[s.item.status][2]}>{tr(SERIAL_STATUS[s.item.status][0], SERIAL_STATUS[s.item.status][1])}</StatusBadge>
              {s.item.status === "sold" && <StatusBadge tone={WARRANTY[s.warranty][2]}>{tr(WARRANTY[s.warranty][0], WARRANTY[s.warranty][1])}</StatusBadge>}
            </div>
            <div className="mt-2 divide-y divide-neutral-100">
              <KV k={tr("Branch", "শাখা")} v={branchLabel(branchOf(s.item.branchId), bn)} />
              {s.customer && <KV k={tr("Customer", "গ্রাহক")} v={<>{sees("customers") ? <button className="underline decoration-neutral-300 underline-offset-2 hover:decoration-black" onClick={() => go(`customers/${s.customer!.id}`)}>{s.customer.name}</button> : s.customer.name}<span className="block text-[12px] font-normal text-neutral-500">{s.customer.phone.replace("+880", "0")}</span></>} />}
              {s.item.warrantyUntil && <KV k={tr("Warranty until", "ওয়ারেন্টি পর্যন্ত")} v={date(s.item.warrantyUntil)} />}
            </div>
          </div>
          <section>
            <h3 className="mb-2 text-[12.5px] font-semibold text-neutral-800">{tr("What happened", "যা যা হয়েছে")}</h3>
            {s.events.length ? (
              <ol className="space-y-3.5">
                {s.events.map((e, i) => {
                  const [en, bnText, icon] = EVENT[e.kind], to = e.open && sees(GO[e.open.what]) ? `${GO[e.open.what]}/${e.open.id}` : null;
                  const where = e.branchId ? branchLabel(branchOf(e.branchId), bn) : "";
                  return (
                    <li key={i} className="flex gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700"><Icon name={icon} size={15} /></span>
                      <div className="min-w-0 flex-1 text-[13px]">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <span className="font-semibold text-black">{tr(en, bnText)}{e.number && <> · {to ? <button onClick={() => go(to)} className="font-mono text-[12.5px] underline decoration-neutral-300 underline-offset-2 hover:decoration-black">{e.number}</button> : <span className="font-mono text-[12.5px]">{e.number}</span>}</>}</span>
                          {(e.price ?? e.cost) !== null && <span className="tabular-nums text-neutral-700">{e.price !== null ? money(e.price) : tr("cost {a}", "খরচ {a}", { a: money(e.cost!) })}</span>}
                        </div>
                        {(e.party || e.note) && <p className="break-words text-neutral-700">{[e.party, e.note].filter(Boolean).join(" · ")}</p>}
                        <p className="text-[12px] text-neutral-500">{[date(e.at, true), where, e.by].filter(Boolean).join(" · ")}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : <p className="text-[13px] text-neutral-500">{tr("Nothing is written down for this piece.", "এই পিসের কোনো তথ্য লেখা নেই।")}</p>}
          </section>
          {s.others.length > 0 && (
            <section>
              <h3 className="mb-2 text-[12.5px] font-semibold text-neutral-800">{tr("The same number on another product", "অন্য পণ্যে একই নম্বর")}</h3>
              <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
                {s.others.map(o => <li key={o.id}><button onClick={() => go(`inventory/serials/${o.id}`)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-[13px] hover:bg-neutral-50"><span className="min-w-0 truncate">{o.productName}</span><StatusBadge tone={SERIAL_STATUS[o.status][2]}>{tr(SERIAL_STATUS[o.status][0], SERIAL_STATUS[o.status][1])}</StatusBadge></button></li>)}
              </ul>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}
