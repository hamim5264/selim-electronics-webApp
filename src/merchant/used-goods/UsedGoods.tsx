// Phones and goods bought from people. Routes (after /used-goods): [] · new · <purchase id>
import { useState } from "react";
import type { UsedPage, UsedView } from "@devengine/contracts/used-goods";
import { useServerList, useServerRecord, useTyped, withQuery } from "../../data/shop/serverList";
import { useShop } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useCan, useRoleAllows } from "../access";
import SerialSheet from "../inventory/SerialSheet";
import { SERIAL_STATUS } from "../inventory/shared";
import { Card, KV, Page, SearchBox, branchLabel, useMerchantNav } from "../kit";
import { PrivatePhoto } from "../kisti/KistiPlan";
import { methodLabel } from "../money/shared";
import { useEntitlement } from "../../entitlements";
import UsedForm from "./UsedForm";
import { GRADE, local, usePrintPaper } from "./shared";

export default function UsedGoods({ sub }: { sub: string[] }) {
  const [head] = sub;
  if (head === "new") return <UsedForm />;
  return head ? <Purchase key={head} id={head} /> : <List />;
}

function List() {
  const { tr, bn, money, num, date } = useLocale(), { go, branchId, branchOf } = useMerchantNav(), can = useCan();
  const [q, setQ] = useState(""), [from, setFrom] = useState(""), [to, setTo] = useState(""), typed = useTyped(toAsciiDigits(q));
  const list = useServerList<UsedPage>(withQuery("/used-goods", { limit: 50, q: typed, branchId: branchId === "all" ? "" : branchId, from, to }));
  const total = list.first?.total, filtered = !!(typed || from || to);
  const buys = can("purchases.create", { write: true });
  const columns: Column<UsedView>[] = [
    { key: "i", header: tr("Item", "পণ্য"), render: u => <span><span className="block font-semibold text-black">{u.productName}</span><span className="font-mono text-[12px] text-neutral-500">{u.serial ?? u.number}</span></span> },
    { key: "s", header: tr("Seller", "বিক্রেতা"), render: u => <span>{u.seller.name}<span className="block text-[12px] tabular-nums text-neutral-500">{local(u.seller.phone)}</span></span> },
    { key: "g", header: tr("Condition", "অবস্থা"), hideMd: true, render: u => `${u.grade}: ${tr(...GRADE[u.grade])}` },
    { key: "d", header: tr("Bought", "কেনা"), render: u => <span>{date(u.at)}<span className="block text-[12px] text-neutral-500">{branchLabel(branchOf(u.branchId), bn)}</span></span> },
    { key: "n", header: tr("Now", "এখন"), render: u => <Where u={u} /> },
    { key: "p", header: tr("Price", "দাম"), align: "right", render: u => (u.price === null ? "—" : <span className="font-semibold tabular-nums">{money(u.price)}</span>) },
  ];
  return (
    <Page title={tr("Used goods", "পুরোনো পণ্য কেনা")} subtitle={tr("Phones and goods bought from people, with a record of who sold them.", "মানুষের কাছ থেকে কেনা ফোন ও পণ্য, কে বিক্রি করেছে তার প্রমাণসহ।")}
      actions={buys && <Button icon="plus" onClick={() => go("used-goods/new")}>{tr("Buy from a person", "কিনুন")}</Button>}>
      <div className="grid grid-cols-2 gap-3">
        <StatCard label={filtered ? tr("Matching purchases", "মিলেছে") : tr("Bought in all", "মোট কেনা")} value={total ? num(total.count) : "…"} />
        {total?.amount !== null && <StatCard label={tr("Paid for them", "মোট দাম")} value={total ? money(total.amount ?? 0) : "…"} />}
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Seller, phone, IMEI or product", "বিক্রেতা, ফোন, IMEI বা পণ্য")} />
        <TextInput type="date" label={tr("From", "থেকে")} value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} />
        <TextInput type="date" label={tr("To", "পর্যন্ত")} value={to} min={from || undefined} onChange={e => setTo(e.target.value)} />
      </div>
      <DataView rows={list.rows} loading={list.loading && !list.rows} error={list.rows ? null : list.error || null} onRetry={list.reload} columns={columns} rowKey={u => u.id} onRowClick={u => go(`used-goods/${u.id}`)}
        empty={filtered ? <EmptyState icon="phone" title={tr("Nothing matches", "কিছু মেলেনি")} /> : <EmptyState icon="phone" title={tr("Nothing bought from people yet", "এখনো কারো কাছ থেকে কেনা হয়নি")} body={tr("Write down the seller, their NID and the IMEI. The item goes straight into stock.", "বিক্রেতা, NID ও IMEI লিখুন। পণ্য সরাসরি স্টকে যোগ হয়।")} action={buys && <Button onClick={() => go("used-goods/new")}>{tr("Buy from a person", "কিনুন")}</Button>} />}
        renderCard={u => (
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0"><span className="block truncate text-[14px] font-semibold text-black">{u.productName}</span><span className="block truncate font-mono text-[12px] text-neutral-500">{u.serial ?? u.number}</span><span className="block truncate text-[12.5px] text-neutral-600">{u.seller.name} · {date(u.at)}</span></span>
            <span className="shrink-0 space-y-1 text-right">{u.price !== null && <span className="block text-[15px] font-bold tabular-nums">{money(u.price)}</span>}<Where u={u} /></span>
          </div>
        )} />
      {list.error && list.rows && <p role="alert" className="text-[13px] text-red-600">{list.error}</p>}
      {list.more && <div className="flex justify-center"><Button variant="secondary" onClick={list.more}>{tr("Show more", "আরও দেখান")}</Button></div>}
    </Page>
  );
}

function Where({ u }: { u: UsedView }) {
  const { tr } = useLocale(), s = SERIAL_STATUS[u.serialStatus as keyof typeof SERIAL_STATUS];
  return s ? <StatusBadge tone={s[2]}>{tr(s[0], s[1])}</StatusBadge> : <span className="text-neutral-400">—</span>;
}

function Purchase({ id }: { id: string }) {
  const { tr, bn, money, date } = useLocale(), { branchOf } = useMerchantNav(), allows = useRoleAllows(), { can: plan } = useEntitlement();
  const settings = useShop(d => d.settings), print = usePrintPaper();
  const { data: u, error, reload } = useServerRecord<UsedView>(`/used-goods/${id}`);
  const [photo, setPhoto] = useState<null | "nid" | "item">(null), [serial, setSerial] = useState<string | null>(null);
  const back = { label: tr("Used goods", "পুরোনো পণ্য কেনা"), to: "used-goods" };
  if (!u) return <Page title={tr("Used goods", "পুরোনো পণ্য কেনা")} back={back}>{error ? <ErrorState message={error} onRetry={reload} /> : <div className="space-y-3" role="status" aria-label={tr("Loading", "লোড হচ্ছে")}><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full" /></div>}</Page>;
  const seesId = allows("purchases.create") || allows("purchases.edit");
  return (
    <Page title={u.productName} back={back} subtitle={<span className="inline-flex flex-wrap items-center gap-2"><span className="font-mono">{u.number}</span> · {date(u.at, true)} <Where u={u} /></span>}
      actions={<>
        {u.serialId && plan("pack.electronics") && allows("stock.view") && <Button variant="secondary" icon="clock" onClick={() => setSerial(u.serialId)}>{tr("History", "ইতিহাস")}</Button>}
        <Button icon="printer" onClick={() => print(u, settings)}>{tr("Print the paper", "রসিদ প্রিন্ট")}</Button>
      </>}>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={tr("Item", "পণ্য")}>
          <div className="divide-y divide-neutral-100">
            {u.serial && <KV k={tr("Serial / IMEI", "সিরিয়াল / IMEI")} v={<span className="font-mono text-[12.5px]">{u.serial}</span>} />}
            <KV k={tr("Condition", "অবস্থা")} v={<>{u.grade}: {tr(...GRADE[u.grade])}{u.condition && <span className="block text-[12px] font-normal text-neutral-500">{u.condition}</span>}</>} />
            {u.price !== null && <KV k={tr("Price", "দাম")} v={money(u.price)} />}
            <KV k={tr("Paid by", "পরিশোধের মাধ্যম")} v={<>{methodLabel(u.method, bn)}{u.reference && ` · ${u.reference}`}{u.fromDrawer && <span className="block text-[12px] font-normal text-neutral-500">{tr("From the drawer", "ড্রয়ার থেকে")}</span>}</>} />
            <KV k={tr("Branch", "শাখা")} v={branchLabel(branchOf(u.branchId), bn)} />
            <KV k={tr("Goods receipt", "মাল গ্রহণ")} v={u.grnNumber} />
            <KV k={tr("Bought by", "কিনেছেন")} v={u.by} />
            {u.note && <KV k={tr("Note", "নোট")} v={u.note} />}
          </div>
          {u.hasItemPhoto && <Button size="sm" variant="secondary" icon="eye" onClick={() => setPhoto("item")}>{tr("Photo of the item", "পণ্যের ছবি")}</Button>}
        </Card>
        <Card title={tr("Seller", "বিক্রেতা")}>
          <div className="divide-y divide-neutral-100">
            <KV k={tr("Name", "নাম")} v={u.seller.name} />
            <KV k={tr("Mobile", "মোবাইল")} v={<a href={`tel:${u.seller.phone}`}>{local(u.seller.phone)}</a>} />
            {seesId && u.seller.nid && <KV k="NID" v={<span className="font-mono text-[12.5px]">{u.seller.nid}</span>} />}
            {u.seller.address && <KV k={tr("Address", "ঠিকানা")} v={u.seller.address} />}
          </div>
          {seesId && u.hasNidPhoto && <>
            <Button size="sm" variant="secondary" icon="eye" onClick={() => setPhoto("nid")}>{tr("Open the NID photo", "NID ছবি খুলুন")}</Button>
            <p className="mt-2 text-[12px] text-neutral-500">{tr("The activity log records who opens it.", "কে খুলেছে তা কাজের লগে লেখা থাকে।")}</p>
          </>}
          {!seesId && <p className="mt-2 text-[12px] text-neutral-500">{tr("Your role can't see the seller's NID.", "আপনার রোল বিক্রেতার NID দেখতে পারে না।")}</p>}
        </Card>
      </div>
      {photo && <PrivatePhoto title={photo === "nid" ? tr("NID of the seller", "বিক্রেতার NID") : tr("Photo of the item", "পণ্যের ছবি")} path={`/used-goods/${u.id}/photo/${photo}`} onClose={() => setPhoto(null)} />}
      <SerialSheet id={serial} onClose={() => setSerial(null)} />
    </Page>
  );
}
