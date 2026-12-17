// The serial / IMEI register of a connected shop: every piece the shop ever had, found by its number.
import { useState } from "react";
import type { SerialPage, SerialRow } from "@devengine/contracts/serials";
import { useServerList, useTyped, withQuery } from "../../data/shop/serverList";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatusBadge } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { FilterSelect, Page, SearchBox, branchLabel, useMerchantNav, useScanner } from "../kit";
import SerialSheet from "./SerialSheet";
import { InventoryTabs, SERIAL_STATUS } from "./shared";

export default function ServerSerials({ id }: { id?: string }) {
  const { tr, bn, num, date } = useLocale();
  const { go, branchId, branchOf } = useMerchantNav();
  const { can } = useEntitlement();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const on = can("pack.electronics"), typed = useTyped(toAsciiDigits(q));
  // a sold phone is looked for by its number: the search goes through everything unless a status was picked
  const status = picked ?? (q.trim() ? "all" : "in_stock");
  const list = useServerList<SerialPage>(on ? withQuery("/stock/serials", { limit: 50, q: typed, status: status === "all" ? "" : status, branchId: branchId === "all" ? "" : branchId }) : null);
  useScanner(code => { setPicked(null); setQ(code); }, on && !id);
  const tabs = <InventoryTabs value="serials" />;
  if (!on) return <Page title={tr("Serials / IMEI", "সিরিয়াল / IMEI")} tabs={tabs}><UpgradeCard feature="pack.electronics" onUpgrade={() => go("billing")} /></Page>;

  const counts = list.first?.counts ?? {}, all = Object.values(counts).reduce((a, b) => a + b, 0);
  const badge = (x: SerialRow) => <StatusBadge tone={SERIAL_STATUS[x.status][2]}>{tr(SERIAL_STATUS[x.status][0], SERIAL_STATUS[x.status][1])}</StatusBadge>;
  const columns: Column<SerialRow>[] = [
    { key: "s", header: tr("Serial / IMEI", "সিরিয়াল / IMEI"), render: x => <span className="font-mono text-[13px] font-semibold text-black">{x.serial}</span> },
    { key: "p", header: tr("Product", "পণ্য"), render: x => x.productName },
    { key: "st", header: tr("Status", "অবস্থা"), render: badge },
    ...(branchId === "all" ? [{ key: "b", header: tr("Branch", "শাখা"), hideMd: true, render: (x: SerialRow) => branchLabel(branchOf(x.branchId), bn) }] : []),
    { key: "sa", header: tr("Sold on", "বিক্রি"), render: x => (x.invoiceNo ? <span><span className="font-mono text-[12.5px]">{x.invoiceNo}</span>{x.customerName && <span className="block text-[12px] text-neutral-500">{x.customerName}</span>}</span> : <span className="text-neutral-400">—</span>) },
    { key: "w", header: tr("Warranty until", "ওয়ারেন্টি"), hideMd: true, render: x => <span className="text-neutral-600">{x.warrantyUntil ? date(x.warrantyUntil) : "—"}</span> },
  ];
  return (
    <Page title={tr("Inventory", "ইনভেন্টরি")} subtitle={tr("Every phone and device by its serial or IMEI", "প্রতিটি ফোন ও ডিভাইস তার সিরিয়াল বা IMEI দিয়ে")} tabs={tabs}>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Search IMEI, serial or product", "IMEI, সিরিয়াল বা পণ্য খুঁজুন")} />
        <FilterSelect label={tr("Status", "অবস্থা")} value={status} onChange={setPicked} options={[{ value: "all", label: `${tr("All statuses", "সব অবস্থা")}${list.first ? ` (${num(all)})` : ""}` }, ...Object.entries(SERIAL_STATUS).map(([k, v]) => ({ value: k, label: `${tr(v[0], v[1])}${list.first ? ` (${num(counts[k] ?? 0)})` : ""}` }))]} />
      </div>
      <DataView rows={list.rows} loading={list.loading && !list.rows} error={list.rows ? null : list.error || null} onRetry={list.reload} columns={columns} rowKey={x => x.id} onRowClick={x => go(`inventory/serials/${x.id}`)}
        empty={<EmptyState icon="barcode" title={tr("No serials match", "কোনো সিরিয়াল মেলেনি")} body={typed ? tr("This number was never in the shop's stock, or it was typed differently.", "এই নম্বর কখনো দোকানের স্টকে ছিল না, অথবা অন্যভাবে লেখা হয়েছে।") : tr("Serials are added when you receive a purchase.", "ক্রয় গ্রহণ করলে সিরিয়াল যোগ হয়।")} />}
        renderCard={x => (
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0"><span className="block break-all font-mono text-[13.5px] font-semibold text-black">{x.serial}</span><span className="block truncate text-[12.5px] text-neutral-600">{x.productName}</span>{x.invoiceNo && <span className="block text-[12px] text-neutral-500">{[x.invoiceNo, x.customerName].filter(Boolean).join(" · ")}</span>}</span>
            {badge(x)}
          </div>
        )} />
      {list.error && list.rows && <p role="alert" className="text-[13px] text-red-600">{list.error}</p>}
      {list.more && <div className="flex justify-center"><Button variant="secondary" onClick={list.more}>{tr("Show more", "আরও দেখান")}</Button></div>}
      <SerialSheet id={id ?? null} onClose={() => go("inventory/serials")} />
    </Page>
  );
}
