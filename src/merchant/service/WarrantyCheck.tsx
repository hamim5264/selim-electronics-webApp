// "Is this still under warranty?" By serial, IMEI or invoice number.
import { useState } from "react";
import type { WarrantyHit } from "@devengine/contracts/service";
import { useServerRecord, useTyped, withQuery } from "../../data/shop/serverList";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useCan } from "../access";
import ScanButton from "../devices/ScanButton";
import { WARRANTY } from "../inventory/SerialSheet";
import { Page, useMerchantNav, useScanner } from "../kit";
import { ServiceTabs } from "./ServiceDesk";
import { localPhone } from "./shared";

/** The search field and what it finds. `onPick` puts a button on every hit. */
export function WarrantySearch({ onPick, pickLabel, start = "" }: { onPick?: (h: WarrantyHit) => void; pickLabel?: string; start?: string }) {
  const { tr, date } = useLocale(), { go } = useMerchantNav();
  const [q, setQ] = useState(start), typed = useTyped(toAsciiDigits(q));
  const found = useServerRecord<WarrantyHit[]>(typed.length >= 3 ? withQuery("/service/warranty", { q: typed }) : null);
  useScanner(setQ);
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input data-autofocus value={q} onChange={e => setQ(e.target.value)} aria-label={tr("IMEI, serial or invoice number", "IMEI, সিরিয়াল বা চালান নম্বর")} placeholder={tr("IMEI, serial or invoice number", "IMEI, সিরিয়াল বা চালান নম্বর")}
          className="h-12 min-w-0 flex-1 rounded-xl border border-neutral-200 bg-white px-3.5 font-mono text-[15px] focus:border-black focus:outline-none" />
        <ScanButton className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-white hover:border-black" onCode={setQ} />
      </div>
      {typed.length >= 3 && (found.error ? <ErrorState message={found.error} onRetry={found.reload} /> : !found.data ? <Skeleton className="h-24 w-full" /> : found.data.length ? (
        <ul className="space-y-2">
          {found.data.map((h, i) => (
            <li key={i} className="rounded-2xl border border-neutral-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-black">{h.productName}</p>
                  {h.serialNo && <p className="break-all font-mono text-[12.5px] text-neutral-700">{h.serialNo}</p>}
                </div>
                <StatusBadge tone={WARRANTY[h.state][2]}>{tr(WARRANTY[h.state][0], WARRANTY[h.state][1])}</StatusBadge>
              </div>
              <p className="mt-1 text-[12.5px] text-neutral-600">
                {h.warrantyUntil && <>{tr("Until {d}", "{d} পর্যন্ত", { d: date(h.warrantyUntil) })} · </>}
                {h.invoiceNo && h.soldAt ? tr("Sold {d} on {n}", "{d} তারিখে {n} চালানে বিক্রি", { d: date(h.soldAt), n: h.invoiceNo }) : tr("Not sold from here yet", "এখান থেকে এখনো বিক্রি হয়নি")}
                {h.customer && <> · {h.customer.name}, {localPhone(h.customer.phone)}</>}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {h.openJob ? <Button size="sm" variant="secondary" onClick={() => go(`service/${h.openJob!.id}`)}>{tr("Open job {n}", "কাজ {n} খুলুন", { n: h.openJob.number })}</Button>
                  : onPick && h.saleId && <Button size="sm" icon="check" onClick={() => onPick(h)}>{pickLabel}</Button>}
              </div>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon="search" title={tr("Nothing found", "কিছু পাওয়া যায়নি")} body={tr("It wasn't sold from this shop, or the number is different. You can still take it in for repair.", "এটি এই দোকান থেকে বিক্রি হয়নি, অথবা নম্বরটি আলাদা। মেরামতের জন্য তবু নিতে পারেন।")} />)}
    </div>
  );
}

export default function WarrantyCheck() {
  const { tr } = useLocale(), { go } = useMerchantNav();
  const { can: plan } = useEntitlement(), can = useCan();
  const makes = can("service.create", { write: true }) && plan("service.warranty");
  return (
    <Page title={tr("Service and warranty", "সার্ভিস ও ওয়ারেন্টি")} tabs={<ServiceTabs value="warranty" />} wide={false}>
      <WarrantySearch pickLabel={tr("Start a claim", "ক্লেইম শুরু করুন")} onPick={makes ? h => go(h.serialId ? `service/new/claim/serial/${h.serialId}` : `service/new/claim/sale/${h.saleId}/${h.saleLine ?? 0}`) : undefined} />
    </Page>
  );
}
