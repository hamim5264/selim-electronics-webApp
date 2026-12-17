// Serial / IMEI register (electronics pack) and batch & expiry register (pharmacy pack).
import { useMemo, useState } from "react";
import { mockNow } from "../../data/mock/store";
import { batchLeft, batchState, DAY } from "../../data/shop/stock";
import { useShop } from "../../data/shop/store";
import type { Batch, Serial } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import DataView, { type Column } from "../../ui/DataView";
import { StatusBadge } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { FilterSelect, Page, SearchBox, branchLabel, productName, useMerchantNav } from "../kit";
import { InventoryTabs, SERIAL_STATUS } from "./shared";

// ── serials ─────────────────────────────────────────────────────────────────────
export function Serials() {
  const { tr, bn, num, date } = useLocale();
  const { go, branchId, branchOf } = useMerchantNav();
  const { can } = useEntitlement();
  const db = useShop(d => d);
  const [q, setQ] = useState("");
  const [picked, setStatus] = useState<string | null>(null);
  // somebody who types a number wants that piece, sold or not
  const status = picked ?? (q.trim() ? "all" : "in_stock");
  if (!can("pack.electronics")) return <Page title={tr("Serials / IMEI", "সিরিয়াল / IMEI")} tabs={<InventoryTabs value="serials" />}><UpgradeCard feature="pack.electronics" onUpgrade={() => go("billing")} /></Page>;

  const s = toAsciiDigits(q).trim().toLowerCase();
  const name = (pid: string) => productName(db, db.products.find(p => p.id === pid), bn);
  const rows = db.serials.filter(x => (branchId === "all" || x.branchId === branchId) && (status === "all" || x.status === status) && (!s || `${x.serial} ${name(x.productId)}`.toLowerCase().includes(s)));
  const grnNo = (id?: string) => (id ? db.grns.find(g => g.id === id)?.number : undefined);
  const saleNo = (id?: string | null) => (id ? db.sales.find(x => x.id === id)?.invoiceNo : undefined);
  const badge = (x: Serial) => <StatusBadge tone={SERIAL_STATUS[x.status][2]}>{tr(SERIAL_STATUS[x.status][0], SERIAL_STATUS[x.status][1])}</StatusBadge>;
  const link = (text: string | undefined, to: string) => (text ? <button onClick={e => { e.stopPropagation(); go(to); }} className="font-mono text-[12.5px] underline decoration-neutral-300 underline-offset-2 hover:decoration-black">{text}</button> : <span className="text-neutral-400">—</span>);
  const columns: Column<Serial>[] = [
    { key: "s", header: tr("Serial / IMEI", "সিরিয়াল / IMEI"), render: x => <span className="font-mono text-[13px] font-semibold text-black">{x.serial}</span> },
    { key: "p", header: tr("Product", "পণ্য"), render: x => name(x.productId) },
    { key: "st", header: tr("Status", "অবস্থা"), render: badge },
    ...(branchId === "all" ? [{ key: "b", header: tr("Branch", "শাখা"), hideMd: true, render: (x: Serial) => branchLabel(branchOf(x.branchId), bn) }] : []),
    { key: "g", header: tr("Received on", "ক্রয় রসিদ"), hideMd: true, render: x => link(grnNo(x.grnId), `purchases/grns/${x.grnId}`) },
    { key: "sa", header: tr("Sold on", "বিক্রি"), render: x => link(saleNo(x.saleId), `sales/${x.saleId}`) },
    { key: "w", header: tr("Warranty until", "ওয়ারেন্টি"), hideMd: true, render: x => <span className="text-neutral-600">{x.warrantyUntil ? date(x.warrantyUntil) : "—"}</span> },
  ];
  const counts = Object.fromEntries(Object.keys(SERIAL_STATUS).map(k => [k, db.serials.filter(x => (branchId === "all" || x.branchId === branchId) && x.status === k).length]));
  return (
    <Page title={tr("Inventory", "ইনভেন্টরি")} subtitle={tr("Every phone and device by its serial or IMEI", "প্রতিটি ফোন ও ডিভাইস তার সিরিয়াল বা IMEI দিয়ে")} tabs={<InventoryTabs value="serials" />}>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Search IMEI, serial or product", "IMEI, সিরিয়াল বা পণ্য খুঁজুন")} />
        <FilterSelect label={tr("Status", "অবস্থা")} value={status} onChange={setStatus} options={[{ value: "all", label: tr("All statuses", "সব অবস্থা") }, ...Object.entries(SERIAL_STATUS).map(([k, v]) => ({ value: k, label: `${tr(v[0], v[1])} (${num(counts[k] ?? 0)})` }))]} />
        <span className="ml-auto text-[12.5px] text-neutral-500">{num(rows.length)} {tr("serials", "সিরিয়াল")}</span>
      </div>
      <DataView rows={rows.slice(0, 500)} columns={columns} rowKey={x => x.id} onRowClick={x => go(`inventory/movements/${x.productId}`)}
        empty={<EmptyState icon="barcode" title={tr("No serials match", "কোনো সিরিয়াল মেলেনি")} body={tr("Serials are added when you receive a purchase.", "ক্রয় গ্রহণ করলে সিরিয়াল যোগ হয়।")} />}
        renderCard={x => (
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0"><span className="block font-mono text-[13.5px] font-semibold text-black">{x.serial}</span><span className="block truncate text-[12.5px] text-neutral-600">{name(x.productId)}</span>{x.warrantyUntil && <span className="block text-[12px] text-neutral-500">{tr("Warranty until", "ওয়ারেন্টি")} {date(x.warrantyUntil)}</span>}</span>
            {badge(x)}
          </div>
        )} />
    </Page>
  );
}

// ── batches ─────────────────────────────────────────────────────────────────────
type BRow = { b: Batch; qty: number; state: "expired" | "near" | "ok"; days: number };

export function Batches() {
  const { tr, bn, num, date } = useLocale();
  const { go, branchId, branchOf } = useMerchantNav();
  const { can } = useEntitlement();
  const db = useShop(d => d);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"stock" | "near" | "expired" | "all">("stock");
  const now = mockNow();
  const all = useMemo<BRow[]>(() => db.batches.map(b => ({ b, qty: batchLeft(db, b), state: batchState(b, now), days: Math.ceil((new Date(b.expiryDate).getTime() - now.getTime()) / DAY) }))
    .sort((a, c) => a.b.expiryDate.localeCompare(c.b.expiryDate)), [db.batches, db.movements]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!can("pack.pharmacy")) return <Page title={tr("Batches & expiry", "ব্যাচ ও মেয়াদ")} tabs={<InventoryTabs value="batches" />}><UpgradeCard feature="pack.pharmacy" onUpgrade={() => go("billing")} /></Page>;

  const s = toAsciiDigits(q).trim().toLowerCase();
  const name = (pid: string) => productName(db, db.products.find(p => p.id === pid), bn);
  const inBranch = all.filter(r => branchId === "all" || r.b.branchId === branchId);
  const rows = inBranch.filter(r => (filter === "all" || (r.qty > 0 && (filter === "stock" || r.state === filter))) && (!s || `${r.b.batchNo} ${name(r.b.productId)}`.toLowerCase().includes(s)));
  const n = { near: inBranch.filter(r => r.qty > 0 && r.state === "near").length, expired: inBranch.filter(r => r.qty > 0 && r.state === "expired").length };
  const badge = (r: BRow) => r.qty <= 0 ? <StatusBadge tone="neutral">{tr("Used up", "শেষ")}</StatusBadge>
    : r.state === "expired" ? <StatusBadge tone="danger">{tr("Expired", "মেয়াদোত্তীর্ণ")}</StatusBadge>
    : r.state === "near" ? <StatusBadge tone="warning">{tr(`${r.days} days left`, `${r.days} দিন বাকি`)}</StatusBadge>
    : <StatusBadge tone="success">{tr("OK", "ঠিক আছে")}</StatusBadge>;
  const columns: Column<BRow>[] = [
    { key: "p", header: tr("Product", "পণ্য"), render: r => <span className="font-semibold text-black">{name(r.b.productId)}</span> },
    { key: "n", header: tr("Batch", "ব্যাচ"), render: r => <span className="font-mono text-[12.5px]">{r.b.batchNo}</span> },
    ...(branchId === "all" ? [{ key: "br", header: tr("Branch", "শাখা"), hideMd: true, render: (r: BRow) => branchLabel(branchOf(r.b.branchId), bn) }] : []),
    { key: "m", header: tr("Made", "উৎপাদন"), hideMd: true, render: r => <span className="text-neutral-600">{r.b.mfgDate ? date(r.b.mfgDate) : "—"}</span> },
    { key: "e", header: tr("Expiry", "মেয়াদ"), render: r => <span className="whitespace-nowrap">{date(r.b.expiryDate)}</span> },
    { key: "q", header: tr("Qty left", "বাকি"), align: "right", render: r => <span className="font-semibold tabular-nums">{num(r.qty)}</span> },
    { key: "s", header: tr("Status", "অবস্থা"), render: badge },
  ];
  return (
    <Page title={tr("Inventory", "ইনভেন্টরি")} subtitle={tr("Sales take the first-expiring batch first. Expired batches are never sold.", "বিক্রিতে আগে মেয়াদ শেষ হওয়া ব্যাচ আগে যায়। মেয়াদোত্তীর্ণ ব্যাচ কখনো বিক্রি হয় না।")} tabs={<InventoryTabs value="batches" />}>
      {n.expired > 0 && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">{tr(`${n.expired} expired batch(es) still hold stock. Write them off from Adjustments → Expired.`, `${n.expired}টি মেয়াদোত্তীর্ণ ব্যাচে এখনো স্টক আছে। সমন্বয় → মেয়াদোত্তীর্ণ দিয়ে বাদ দিন।`)}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Search batch or product", "ব্যাচ বা পণ্য খুঁজুন")} />
        <FilterSelect label={tr("Show", "দেখান")} value={filter} onChange={v => setFilter(v as typeof filter)} options={[
          { value: "stock", label: tr("With stock", "স্টক আছে") }, { value: "near", label: `${tr("Expiring in 30 days", "৩০ দিনে মেয়াদ শেষ")} (${num(n.near)})` },
          { value: "expired", label: `${tr("Expired", "মেয়াদোত্তীর্ণ")} (${num(n.expired)})` }, { value: "all", label: tr("All batches", "সব ব্যাচ") },
        ]} />
        <span className="ml-auto text-[12.5px] text-neutral-500">{num(rows.length)} {tr("batches", "ব্যাচ")}</span>
      </div>
      <DataView rows={rows} columns={columns} rowKey={r => r.b.id} onRowClick={r => go(`inventory/movements/${r.b.productId}`)}
        empty={<EmptyState icon="package" title={tr("No batches match", "কোনো ব্যাচ মেলেনি")} body={tr("Batches are added when you receive a purchase.", "ক্রয় গ্রহণ করলে ব্যাচ যোগ হয়।")} />}
        renderCard={r => (
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0"><span className="block truncate text-[14px] font-semibold text-black">{name(r.b.productId)}</span><span className="block text-[12.5px] text-neutral-600"><span className="font-mono">{r.b.batchNo}</span> · {tr("exp", "মেয়াদ")} {date(r.b.expiryDate)}</span></span>
            <span className="shrink-0 text-right"><span className="block text-[16px] font-bold tabular-nums">{num(r.qty)}</span>{badge(r)}</span>
          </div>
        )} />
    </Page>
  );
}
