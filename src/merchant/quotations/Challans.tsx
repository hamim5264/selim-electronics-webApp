// Delivery challans: the list, one challan, a new one for what is still to go out, and the box on a sale's page.
import { useState } from "react";
import type { ChallanPage, ChallanSource, ChallanView } from "@devengine/contracts/quotations";
import { cancelChallan, said, sendChallan, useChallan, useChallans, useChallanSource, useQuotations, type Pages } from "../../data/shop/useBooks";
import { useShop, useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import { ReasonDialog } from "../../workspace/kit";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { Card, KV, Page, QtyInput, SearchBox, Textarea, branchLabel, printNode, useMerchantNav, useWritable } from "../kit";
import { ChallanPaper, QuoteTabs, useTyped } from "./shared";

const count = (c: ChallanView) => Math.round(c.lines.reduce((n, l) => n + l.qty, 0) * 1000) / 1000;
function usePrintChallan() {
  const settings = useShop(d => d.settings), { branchOf } = useMerchantNav();
  return (c: ChallanView) => printNode(<ChallanPaper c={c} settings={settings} branch={branchLabel(branchOf(c.branchId), false)} />, "A4", "12mm");
}

export function ChallanList() {
  const { tr, date, num } = useLocale();
  const { go, branchId } = useMerchantNav();
  const [q, setQ] = useState(""), typed = useTyped(q);
  const { data, items, more, loading, error, reload } = useChallans({ q: typed || undefined, branchId: branchId === "all" ? undefined : branchId });
  const state = (c: ChallanView) => (c.cancelledAt ? <StatusBadge tone="neutral">{tr("Cancelled", "বাতিল")}</StatusBadge> : <StatusBadge tone="success">{tr("Sent", "পাঠানো")}</StatusBadge>);
  const columns: Column<ChallanView>[] = [
    { key: "n", header: tr("Number", "নম্বর"), render: c => <span className="font-mono text-[12.5px] font-semibold text-black">{c.number}</span> },
    { key: "f", header: tr("For", "কিসের"), render: c => <span className="font-mono text-[12.5px]">{c.from}</span> },
    { key: "t", header: tr("Delivered to", "প্রাপক"), render: c => <span><span className="font-medium text-black">{c.name}</span><span className="block max-w-[320px] truncate text-[12px] text-neutral-500">{c.address}</span></span> },
    { key: "d", header: tr("Date", "তারিখ"), hideMd: true, render: c => <span className="whitespace-nowrap text-neutral-600">{date(c.at, true)}</span> },
    { key: "q", header: tr("Pieces", "পরিমাণ"), align: "right", render: c => num(count(c), Number.isInteger(count(c)) ? 0 : 3) },
    { key: "s", header: tr("Status", "অবস্থা"), render: state },
  ];
  return (
    <Page title={tr("Delivery challans", "ডেলিভারি চালান")} subtitle={tr("Start one from a sale, or from a quotation the customer accepted", "একটি বিক্রি বা গ্রাহকের গৃহীত কোটেশন থেকে শুরু করুন")} tabs={<QuoteTabs value="challans" />}>
      <SearchBox value={q} onChange={setQ} placeholder={tr("Challan, invoice, name or phone", "চালান, ইনভয়েস, নাম বা ফোন")} />
      <DataView rows={data ? items : undefined} loading={loading} error={data ? null : error || null} onRetry={reload} columns={columns} rowKey={c => c.id} onRowClick={c => go(`quotations/challans/${c.id}`)}
        empty={<EmptyState icon="truck" title={typed ? tr("Nothing matches", "কিছু মেলেনি") : tr("No challans yet", "এখনো কোনো চালান নেই")} body={typed ? undefined : tr("Open a sale and press “New challan”.", "একটি বিক্রি খুলে “নতুন চালান” চাপুন।")} action={typed ? undefined : <Button variant="secondary" onClick={() => go("sales")}>{tr("Open sales", "বিক্রি খুলুন")}</Button>} />}
        renderCard={c => <div className="space-y-1 text-[13.5px]"><div className="flex items-center justify-between gap-2"><span className="font-mono text-[12.5px] font-semibold text-black">{c.number}</span>{state(c)}</div><div className="font-medium text-black">{c.name}</div><div className="text-[12px] text-neutral-500">{c.from} · {date(c.at, true)}</div></div>} />
      {more && <div className="text-center"><Button variant="secondary" onClick={more}>{tr("Show more", "আরও দেখুন")}</Button></div>}
    </Page>
  );
}

export function ChallanDetail({ id }: { id: string }) {
  const { tr, bn, date, num } = useLocale();
  const { go, branchOf } = useMerchantNav();
  const { data: c, loading, error, reload } = useChallan(id), t = useShopTenant(), can = useCan(), writable = useWritable(), toast = useToast(), print = usePrintChallan();
  const [cancelling, setCancelling] = useState(false), back = { label: tr("Challans", "চালান"), to: "quotations/challans" };
  if (!c) return <Page title={tr("Delivery challan", "ডেলিভারি চালান")} back={back}>{loading ? <Skeleton className="h-64 w-full" /> : <ErrorState message={error} onRetry={reload} />}</Page>;
  const cancel = async (reason: string) => { try { await cancelChallan(t, id, reason); toast(tr("Challan cancelled", "চালান বাতিল হয়েছে")); } catch (e) { toast(said(e), "error"); } };
  return (
    <Page title={c.number} back={back} subtitle={`${date(c.at, true)} · ${branchLabel(branchOf(c.branchId), bn)} · ${c.by}`}
      actions={<><Button variant="secondary" icon="printer" onClick={() => print(c)}>{tr("Print or PDF", "প্রিন্ট বা PDF")}</Button>{writable && can("quotations.edit", { write: true }) && !c.cancelledAt && <Button variant="danger" icon="x" onClick={() => setCancelling(true)}>{tr("Cancel", "বাতিল")}</Button>}</>}>
      {c.cancelledAt && <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-800"><b>{tr("Cancelled", "বাতিল")}</b> · {date(c.cancelledAt, true)} · {c.cancelReason}</p>}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px] lg:items-start">
        <Card title={tr("Goods", "পণ্য")}><ul className="divide-y divide-neutral-100">{c.lines.map(l => <li key={l.pos} className="flex justify-between gap-3 py-2.5 text-[13.5px]"><span>{l.name}{l.serialNos.length > 0 && <span className="block font-mono text-[12px] text-neutral-500">{l.serialNos.join(", ")}</span>}</span><b className="tabular-nums">{num(l.qty, Number.isInteger(l.qty) ? 0 : 3)}</b></li>)}</ul></Card>
        <Card title={tr("Delivery", "ডেলিভারি")}>
          <div className="text-[13.5px]"><b className="text-black">{c.name}</b>{c.phone && <div className="text-neutral-600">{c.phone}</div>}<div className="text-neutral-600">{c.address}</div></div>
          <div className="mt-3 space-y-1.5 text-[13px]"><KV k={c.saleId ? tr("Sale", "বিক্রি") : tr("Quotation", "কোটেশন")} v={<button type="button" className="font-mono underline" onClick={() => go(c.saleId ? `sales/${c.saleId}` : `quotations/${c.quotationId}`)}>{c.from}</button>} />{c.vehicle && <KV k={tr("Vehicle", "গাড়ি")} v={c.vehicle} />}{(c.driver || c.driverPhone) && <KV k={tr("Driver", "চালক")} v={[c.driver, c.driverPhone].filter(Boolean).join(" · ")} />}{c.note && <KV k={tr("Note", "নোট")} v={c.note} />}</div>
        </Card>
      </div>
      {cancelling && <ReasonDialog open onClose={() => setCancelling(false)} title={tr("Cancel this challan?", "চালানটি বাতিল করবেন?")} body={tr("Its goods can go on another challan then.", "তখন এর পণ্য অন্য চালানে পাঠানো যাবে।")} label={tr("Reason", "কারণ")} confirmLabel={tr("Cancel challan", "চালান বাতিল")} danger minLength={3} onConfirm={r => void cancel(r)} />}
    </Page>
  );
}

export function ChallanEditor({ from }: { from: { saleId?: string; quotationId?: string } }) {
  const { tr } = useLocale(), { data, loading, error, reload } = useChallanSource(from);
  if (!data) return <Page title={tr("New challan", "নতুন চালান")} back={{ label: tr("Challans", "চালান"), to: "quotations/challans" }}>{loading ? <Skeleton className="h-64 w-full" /> : <ErrorState message={error} onRetry={reload} />}</Page>;
  return <Editor s={data} />;
}
function Editor({ s }: { s: ChallanSource }) {
  const { tr, num } = useLocale();
  const { go } = useMerchantNav(), t = useShopTenant(), can = useCan(), writable = useWritable(), toast = useToast(), print = usePrintChallan();
  const [name, setName] = useState(s.name), [phone, setPhone] = useState(s.phone ?? ""), [address, setAddress] = useState(s.address ?? ""), [vehicle, setVehicle] = useState(""), [driver, setDriver] = useState(""), [driverPhone, setDriverPhone] = useState(""), [note, setNote] = useState("");
  const [qty, setQty] = useState<Record<number, number>>(() => Object.fromEntries(s.lines.map(l => [l.pos, l.left]))), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const lines = s.lines.flatMap(l => (qty[l.pos] > 0 ? [{ pos: l.pos, qty: qty[l.pos] }] : [])), n3 = (n: number) => num(n, Number.isInteger(n) ? 0 : 3);
  const back = { label: s.from, to: s.saleId ? `sales/${s.saleId}` : `quotations/${s.quotationId}` };
  if (!s.lines.some(l => l.left > 0)) return <Page title={tr("New challan", "নতুন চালান")} back={back}><EmptyState icon="checkCircle" title={tr("Everything has been delivered", "সব পাঠানো হয়ে গেছে")} body={tr("{n} challans were made for {f}.", "{f}-এর জন্য {n}টি চালান হয়েছে।", { n: num(s.challans.filter(c => !c.cancelledAt).length), f: s.from })} /></Page>;
  const save = async () => {
    if (busy) return;
    setBusy(true); setError("");
    const text = (v: string) => v.trim() || undefined;
    try {
      const c = await sendChallan(t, { saleId: s.saleId, quotationId: s.quotationId, name: name.trim(), phone: text(phone), address: address.trim(), vehicle: text(vehicle), driver: text(driver), driverPhone: text(driverPhone), note: text(note), lines });
      toast(tr("Challan {n} made", "চালান {n} তৈরি হয়েছে", { n: c.number }));
      print(c);
      go(`quotations/challans/${c.id}`);
    } catch (e) { setError(said(e)); } finally { setBusy(false); }
  };
  return (
    <Page title={tr("New challan", "নতুন চালান")} back={back} subtitle={tr("For {f}. No prices are printed.", "{f}-এর জন্য। কোনো দাম ছাপা হবে না।", { f: s.from })}>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px] lg:items-start">
        <Card title={tr("What goes out now", "এখন যা যাচ্ছে")}>
          <ul className="divide-y divide-neutral-100">
            {s.lines.map(l => (
              <li key={l.pos} className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13.5px]">
                <span className="min-w-0 flex-1 basis-40"><span className="block font-medium text-black">{l.name}</span><span className="text-[12px] text-neutral-500">{tr("{a} in all", "মোট {a}", { a: n3(l.qty) })}{l.delivered ? ` · ${tr("{a} sent before", "আগে গেছে {a}", { a: n3(l.delivered) })}` : ""}{l.returned ? ` · ${tr("{a} returned", "ফেরত {a}", { a: n3(l.returned) })}` : ""} · <b>{tr("{a} left", "বাকি {a}", { a: n3(l.left) })}</b></span></span>
                {l.left > 0 ? <QtyInput value={qty[l.pos]} onChange={v => setQty(q => ({ ...q, [l.pos]: v }))} decimals={3} min={0} max={l.left} label={l.name} /> : <StatusBadge tone="success">{tr("All sent", "সব গেছে")}</StatusBadge>}
              </li>
            ))}
          </ul>
        </Card>
        <Card title={tr("Delivery", "ডেলিভারি")}>
          <div className="space-y-3">
            <TextInput label={tr("Delivered to", "প্রাপকের নাম")} value={name} maxLength={160} onChange={e => setName(e.target.value)} />
            <TextInput label={tr("Phone", "ফোন")} value={phone} maxLength={30} inputMode="tel" onChange={e => setPhone(e.target.value)} />
            <Textarea label={tr("Address", "ঠিকানা")} value={address} onChange={setAddress} rows={2} />
            <div className="grid grid-cols-2 gap-3"><TextInput label={tr("Vehicle", "গাড়ি")} value={vehicle} maxLength={60} onChange={e => setVehicle(e.target.value)} /><TextInput label={tr("Driver", "চালক")} value={driver} maxLength={120} onChange={e => setDriver(e.target.value)} /></div>
            <TextInput label={tr("Driver's phone", "চালকের ফোন")} value={driverPhone} maxLength={30} inputMode="tel" onChange={e => setDriverPhone(e.target.value)} />
            <TextInput label={tr("Note (printed)", "নোট (ছাপা হবে)")} value={note} maxLength={500} onChange={e => setNote(e.target.value)} />
            {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
            <Button block icon="printer" loading={busy} disabled={!writable || !can("quotations.create", { write: true }) || !lines.length || !name.trim() || address.trim().length < 3} onClick={() => void save()}>{tr("Make and print", "তৈরি ও প্রিন্ট")}</Button>
          </div>
        </Card>
      </div>
    </Page>
  );
}

export function ChallanRows({ of, empty }: { of: Pages<ChallanPage, ChallanView>; empty: string }) {
  const { tr, date, num } = useLocale(), { go } = useMerchantNav();
  if (!of.data) return of.loading ? <Skeleton className="h-10 w-full" /> : <ErrorState message={of.error} onRetry={of.reload} />;
  if (!of.items.length) return <p className="text-[13px] text-neutral-500">{empty}</p>;
  return <ul className="divide-y divide-neutral-100">{of.items.map(c => <li key={c.id}><button type="button" onClick={() => go(`quotations/challans/${c.id}`)} className="flex w-full items-center justify-between gap-2 py-2 text-left text-[13px] hover:bg-neutral-50"><span><span className="font-mono font-semibold">{c.number}</span> · {date(c.at)}</span><span className={c.cancelledAt ? "text-neutral-400 line-through" : "tabular-nums"}>{num(count(c), Number.isInteger(count(c)) ? 0 : 3)} {tr("pcs", "টি")}</span></button></li>)}</ul>;
}

/** On a sale's page: the quotation it came from and its challans. Nothing for people without quotations. */
export function SaleChallans({ saleId, open }: { saleId: string; /** goods can still go out */ open: boolean }) {
  const { tr } = useLocale(), { go } = useMerchantNav(), can = useCan(), writable = useWritable();
  return can("quotations.view") ? <SaleBox saleId={saleId} open={open && writable && can("quotations.create", { write: true })} tr={tr} go={go} /> : null;
}
function SaleBox({ saleId, open, tr, go }: { saleId: string; open: boolean; tr: ReturnType<typeof useLocale>["tr"]; go: (p: string) => void }) {
  const challans = useChallans({ saleId }), quote = useQuotations({ saleId }).items[0];
  return (
    <Card title={tr("Delivery challans", "ডেলিভারি চালান")} actions={open ? <Button size="sm" variant="secondary" icon="truck" onClick={() => go(`quotations/challans/new/sale/${saleId}`)}>{tr("New challan", "নতুন চালান")}</Button> : undefined}>
      {quote && <p className="mb-2 text-[13px]">{tr("From quotation", "কোটেশন থেকে")} <button type="button" className="font-mono font-semibold underline" onClick={() => go(`quotations/${quote.id}`)}>{quote.number}</button></p>}
      <ChallanRows of={challans} empty={tr("None for this sale.", "এই বিক্রির কোনো চালান নেই।")} />
    </Card>
  );
}
