// Branch-to-branch transfers: draft → sent (stock leaves the source) → received (stock lands, short = loss with a reason).
// Printed as a challan on A4, and on the Mushak-6.5 form by a shop that is registered for VAT.
import { useEffect, useState } from "react";
import { SavedAsDraft, useSaving, useShopActions } from "../../data/shop/shopActions";
import { mockNow } from "../../data/mock/store";
import { sellable } from "../../data/shop/stock";
import { useShop, useShopTenant } from "../../data/shop/store";
import type { Product, Transfer } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, FilterSelect, KV, Page, ProductPicker, Textarea, branchLabel, printNode, productName, useMerchantNav, unitName, useWritable } from "../kit";
import { PackQtyInput, usePackUnits } from "../PackQty";
import { fetchMushakDoc } from "../../data/shop/useReports";
import { printMushakDoc } from "../reports/Mushak";
import { BranchSelect, InventoryTabs, PrintDoc, TRANSFER_STATUS, docShop, isStocked, pn } from "./shared";

export default function Transfers({ id }: { id?: string }) {
  const { tr } = useLocale();
  const { can } = useEntitlement();
  const { branches, go } = useMerchantNav();
  if (!can("inventory.transfers")) {
    return <Page title={tr("Transfers", "ট্রান্সফার")} tabs={<InventoryTabs value="transfers" />}><UpgradeCard feature="inventory.transfers" onUpgrade={() => go("billing")} /></Page>;
  }
  if (branches.length < 2) {
    return (
      <Page title={tr("Transfers", "ট্রান্সফার")} tabs={<InventoryTabs value="transfers" />}>
        <EmptyState icon="truck" title={tr("You have one branch", "আপনার একটি শাখা আছে")} body={tr("Transfers move stock between branches. Add a second branch in Settings to use them.", "ট্রান্সফার শাখাগুলোর মধ্যে স্টক সরায়। সেটিংসে দ্বিতীয় শাখা যোগ করুন।")} />
      </Page>
    );
  }
  if (id === "new") return <TransferEditor />;
  if (id) return <TransferDetail id={id} />;
  return <TransferList />;
}

const units = (t: Transfer) => t.lines.reduce((s, l) => s + l.qty, 0);

function TransferList() {
  const { tr, bn, num, date } = useLocale();
  const { go, branchId, branches, branchOf } = useMerchantNav();
  const writable = useWritable();
  const all = useShop(d => d.transfers);
  const [status, setStatus] = useState("all");
  const rows = all.filter(t => (branchId === "all" || t.fromBranchId === branchId || t.toBranchId === branchId) && (status === "all" || t.status === status));
  const bName = (id: string) => branchLabel(branchOf(id), bn);
  const badge = (t: Transfer) => <StatusBadge tone={TRANSFER_STATUS[t.status][2]}>{tr(TRANSFER_STATUS[t.status][0], TRANSFER_STATUS[t.status][1])}</StatusBadge>;
  const columns: Column<Transfer>[] = [
    { key: "n", header: tr("Number", "নম্বর"), render: t => <span className="font-mono text-[12.5px] font-semibold text-black">{t.number}</span> },
    { key: "r", header: tr("Route", "রুট"), render: t => <span className="inline-flex items-center gap-1.5">{bName(t.fromBranchId)} <Icon name="arrowRight" size={13} className="text-neutral-400" /> {bName(t.toBranchId)}</span> },
    { key: "u", header: tr("Units", "ইউনিট"), align: "right", render: t => <span className="tabular-nums">{num(units(t))}</span> },
    { key: "d", header: tr("Created", "তৈরি"), hideMd: true, render: t => <span className="whitespace-nowrap text-neutral-600">{date(t.createdAt)}</span> },
    { key: "s", header: tr("Status", "অবস্থা"), render: badge },
  ];
  return (
    <Page title={tr("Inventory", "ইনভেন্টরি")} subtitle={tr("Move stock between branches", "শাখাগুলোর মধ্যে স্টক সরান")} tabs={<InventoryTabs value="transfers" />}
      actions={<Button icon="plus" disabled={!writable} onClick={() => go("inventory/transfers/new")}>{tr("New transfer", "নতুন ট্রান্সফার")}</Button>}>
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect label={tr("Status", "অবস্থা")} value={status} onChange={setStatus} options={[{ value: "all", label: tr("All statuses", "সব অবস্থা") }, ...Object.entries(TRANSFER_STATUS).map(([k, v]) => ({ value: k, label: tr(v[0], v[1]) }))]} />
        <span className="ml-auto text-[12.5px] text-neutral-500">{num(rows.length)} {tr("transfers", "ট্রান্সফার")}</span>
      </div>
      <DataView rows={rows} columns={columns} rowKey={t => t.id} onRowClick={t => go(`inventory/transfers/${t.id}`)}
        empty={<EmptyState icon="truck" title={tr("No transfers yet", "এখনো কোনো ট্রান্সফার নেই")} action={writable ? <Button icon="plus" onClick={() => go("inventory/transfers/new")}>{tr("New transfer", "নতুন ট্রান্সফার")}</Button> : undefined} />}
        renderCard={t => (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2"><span className="font-mono text-[13px] font-semibold">{t.number}</span>{badge(t)}</div>
            <p className="text-[13px] text-neutral-700">{bName(t.fromBranchId)} → {bName(t.toBranchId)}</p>
            <p className="text-[12px] text-neutral-500">{num(units(t))} {tr("units", "ইউনিট")} · {date(t.createdAt)}</p>
          </div>
        )} />
    </Page>
  );
}

// ── editor (new or draft) ───────────────────────────────────────────────────────
type ELine = { productId: string; qty: number; serialIds: string[] };

function TransferEditor({ existing }: { existing?: Transfer }) {
  const { tr, bn, num } = useLocale();
  const packUnits = usePackUnits();
  const { go, activeBranch, branches } = useMerchantNav();
  const db = useShop(d => d);
  const act = useShopActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const writable = useWritable();
  const [from, setFrom] = useState(existing?.fromBranchId ?? activeBranch.id);
  const [to, setTo] = useState(existing?.toBranchId ?? branches.find(b => b.id !== activeBranch.id)!.id);
  const [note, setNote] = useState(existing?.note ?? "");
  const [lines, setLines] = useState<ELine[]>(existing?.lines.map(l => ({ productId: l.productId, qty: l.qty, serialIds: l.serialIds ?? [] })) ?? []);
  const [picking, setPicking] = useState(false);
  const now = mockNow();
  useEffect(() => { if (to === from) setTo(branches.find(b => b.id !== from)!.id); }, [from, to, branches]);

  const patch = (i: number, x: Partial<ELine>) => setLines(ls => ls.map((l, j) => (j === i ? { ...l, ...x } : l)));
  const add = (p: Product) => { if (!lines.some(l => l.productId === p.id)) setLines(ls => [...ls, { productId: p.id, qty: p.tracking === "serial" ? 0 : 1, serialIds: [] }]); };
  const payload = () => ({ id: existing?.id, fromBranchId: from, toBranchId: to, note: note.trim() || undefined, lines: lines.map(l => { const p = db.products.find(x => x.id === l.productId)!; return p.tracking === "serial" ? { productId: l.productId, qty: l.serialIds.length, serialIds: l.serialIds } : { productId: l.productId, qty: l.qty }; }) });
  const save = (send: boolean) => void saving(async () => {
    try {
      const t = await act.saveTransfer(payload(), send);
      toast(send ? tr(`${t.number} sent`, `${t.number} পাঠানো হয়েছে`) : tr(`${t.number} saved as draft`, `${t.number} খসড়া হিসেবে সংরক্ষিত`));
      go(`inventory/transfers/${t.id}`);
    } catch (e) {
      if (e instanceof SavedAsDraft) go(`inventory/transfers/${e.id}`);
      throw e;
    }
  });

  return (
    <Page title={existing ? existing.number : tr("New transfer", "নতুন ট্রান্সফার")} back={{ label: tr("Transfers", "ট্রান্সফার"), to: "inventory/transfers" }} wide={false}>
      <Card>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
          <BranchSelect label={tr("From", "থেকে")} value={from} anyBranch onChange={v => { setFrom(v); setLines(ls => ls.map(l => ({ ...l, serialIds: [] }))); }} />
          <span className="hidden h-11 items-center justify-center text-neutral-400 sm:flex"><Icon name="arrowRight" size={18} /></span>
          <BranchSelect label={tr("To", "প্রতি")} value={to} onChange={setTo} exclude={from} anyBranch />
        </div>
      </Card>
      <Card title={tr("Products", "পণ্য")} actions={<Button size="sm" variant="secondary" icon="plus" onClick={() => setPicking(true)}>{tr("Add product", "পণ্য যোগ")}</Button>}>
        {!lines.length && <p className="rounded-xl border border-dashed border-neutral-200 p-6 text-center text-[13px] text-neutral-500">{tr("Add products to send", "পাঠানোর পণ্য যোগ করুন")}</p>}
        <ul className="divide-y divide-neutral-100">
          {lines.map((l, i) => {
            const p = db.products.find(x => x.id === l.productId)!;
            const avail = sellable(db, p, from, now);
            const serials = db.serials.filter(s => s.productId === p.id && s.branchId === from && s.status === "in_stock");
            return (
              <li key={p.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-[130px] flex-1"><span className="block truncate text-[13.5px] font-semibold text-black">{productName(db, p, bn)}</span><span className="block text-[12px] text-neutral-500">{p.sku} · {num(avail)} {tr("available at source", "উৎসে আছে")}{p.tracking === "batch" ? ` · ${tr("first-expiry batches go first", "আগে মেয়াদ শেষ হওয়া ব্যাচ আগে যাবে")}` : ""}</span></span>
                  <div className="flex items-center gap-2">
                    {p.tracking !== "serial" && <PackQtyInput size="md" value={l.qty} onChange={n => patch(i, { qty: n })} units={packUnits(p)} piece={unitName(db, p.unitId, bn)} decimals={db.units.find(u => u.id === p.unitId)?.decimals ?? 0} max={avail} label={tr("Quantity", "পরিমাণ")} />}
                    <button aria-label={tr("Remove", "সরান")} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} className="p-1 text-neutral-400 hover:text-red-600"><Icon name="trash" size={15} /></button>
                  </div>
                </div>
                {p.tracking === "serial" && (
                  <div className="rounded-lg bg-neutral-50 p-2">
                    <p className="mb-1 text-[12px] text-neutral-600">{tr("Tick the serials to send", "যে সিরিয়াল পাঠাবেন টিক দিন")} ({num(l.serialIds.length)})</p>
                    <div className="grid max-h-40 gap-1 overflow-y-auto sm:grid-cols-2">
                      {serials.map(s => (
                        <label key={s.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-[12.5px]">
                          <input type="checkbox" checked={l.serialIds.includes(s.id)} onChange={e => patch(i, { serialIds: e.target.checked ? [...l.serialIds, s.id] : l.serialIds.filter(x => x !== s.id) })} />
                          <span className="font-mono">{s.serial}</span>
                        </label>
                      ))}
                      {!serials.length && <span className="text-[12px] text-red-600">{tr("None in stock at the source", "উৎসে কোনোটি নেই")}</span>}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
      <Card><Textarea label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={setNote} rows={2} /></Card>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={busy || !writable || !lines.length} onClick={() => save(false)}>{tr("Save draft", "খসড়া সংরক্ষণ")}</Button>
        <Button icon="send" loading={busy} disabled={!writable || !lines.length} onClick={() => save(true)}>{tr("Send now", "এখনই পাঠান")}</Button>
      </div>
      <ProductPicker open={picking} onClose={() => setPicking(false)} onPick={add} branchId={from} filter={isStocked} />
    </Page>
  );
}

// ── detail: send / receive / cancel / print ─────────────────────────────────────
function TransferDetail({ id }: { id: string }) {
  const { tr, bn, num, date } = useLocale();
  const packUnits = usePackUnits();
  const { go, branchOf } = useMerchantNav();
  const db = useShop(d => d);
  const tenant = useShopTenant();
  const actions = useShopActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const writable = useWritable();
  const t = db.transfers.find(x => x.id === id);
  const [editing, setEditing] = useState(false);
  const [recv, setRecv] = useState<Record<number, number>>({});
  const [recvSerials, setRecvSerials] = useState<Record<number, string[]>>({});
  const [loss, setLoss] = useState("");
  useEffect(() => {
    if (!t) return;
    setRecv(Object.fromEntries(t.lines.map((l, i) => [i, l.qty])));
    setRecvSerials(Object.fromEntries(t.lines.map((l, i) => [i, l.serialIds ?? []])));
  }, [t?.id, t?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!t) return <Page title={tr("Transfer not found", "ট্রান্সফার পাওয়া যায়নি")} back={{ label: tr("Transfers", "ট্রান্সফার"), to: "inventory/transfers" }}><EmptyState title={tr("This transfer doesn't exist", "এই ট্রান্সফার নেই")} /></Page>;
  if (editing && t.status === "draft") return <TransferEditor existing={t} />;
  const bName = (bid: string) => branchLabel(branchOf(bid), bn);
  const serialNo = (sid: string) => db.serials.find(s => s.id === sid)?.serial ?? sid;
  const batchNo = (bid?: string | null) => (bid ? db.batches.find(b => b.id === bid)?.batchNo ?? "" : "");
  const short = t.status === "sent" && t.lines.some((l, i) => (db.products.find(p => p.id === l.productId)?.tracking === "serial" ? (recvSerials[i] ?? []).length : recv[i] ?? l.qty) < l.qty);

  const act = (fn: () => Promise<void>, msg: string) => void saving(async () => { await fn(); toast(msg); });
  const send = () => act(() => actions.sendTransfer(t.id), tr(`${t.number} sent`, `${t.number} পাঠানো হয়েছে`));
  const cancel = () => act(() => actions.cancelTransfer(t.id), tr(`${t.number} cancelled`, `${t.number} বাতিল`));
  const receive = () => act(() => actions.receiveTransfer(t.id, t.lines.map((l, index) => {
    const serial = db.products.find(p => p.id === l.productId)?.tracking === "serial";
    return serial ? { index, qty: (recvSerials[index] ?? []).length, serialIds: recvSerials[index] ?? [] } : { index, qty: recv[index] ?? l.qty };
  }), short ? loss : undefined), tr(`${t.number} received`, `${t.number} গৃহীত`));

  const print = () => printNode(
    <PrintDoc shop={docShop(db.settings)} title="Stock transfer challan"
      meta={[["Challan no", t.number], ["Status", TRANSFER_STATUS[t.status][0]], ["From", bName(t.fromBranchId)], ["To", bName(t.toBranchId)], ["Created", date(t.createdAt, true)], ["Sent", t.sentAt ? date(t.sentAt, true) : "—"], ["Received", t.receivedAt ? date(t.receivedAt, true) : "—"], ["Prepared by", t.by]]}
      columns={[{ header: "#" }, { header: "Product" }, { header: "SKU" }, { header: "Batch / serials" }, { header: "Sent", right: true }, { header: "Received", right: true }]}
      rows={t.lines.map((l, i) => { const p = db.products.find(x => x.id === l.productId); return [i + 1, productName(db, p), p?.sku ?? "", l.serialIds?.length ? l.serialIds.map(serialNo).join(", ") : batchNo(l.batchId), pn(l.qty), l.receivedQty === undefined ? "" : pn(l.receivedQty)]; })}
      totals={["", "Total", "", "", pn(units(t)), t.lines.some(l => l.receivedQty !== undefined) ? pn(t.lines.reduce((s, l) => s + (l.receivedQty ?? 0), 0)) : ""]}
      notes={[t.note, t.lossReason ? `Shortage: ${t.lossReason}` : ""].filter(Boolean).join(" · ") || undefined}
      signatures={["Sent by", "Carried by", "Received by"]} />, "A4", "12mm");

  return (
    <Page title={t.number} subtitle={<span className="inline-flex flex-wrap items-center gap-2">{bName(t.fromBranchId)} <Icon name="arrowRight" size={13} /> {bName(t.toBranchId)} <StatusBadge tone={TRANSFER_STATUS[t.status][2]}>{tr(TRANSFER_STATUS[t.status][0], TRANSFER_STATUS[t.status][1])}</StatusBadge></span>}
      back={{ label: tr("Transfers", "ট্রান্সফার"), to: "inventory/transfers" }} wide={false}
      actions={<>
        <Button variant="secondary" icon="printer" onClick={print}>{tr("Print challan", "চালান প্রিন্ট")}</Button>
        {t.sentAt && db.settings.vat.status === "vat" && <Button variant="secondary" icon="printer" loading={busy} onClick={() => void saving(async () => printMushakDoc(await fetchMushakDoc(tenant, "transfer", t.id)))}>{tr("Print Mushak-6.5", "মূসক-৬.৫ প্রিন্ট")}</Button>}
        {t.status === "draft" && writable && <>
          <Button variant="ghost" onClick={cancel}>{tr("Cancel transfer", "ট্রান্সফার বাতিল")}</Button>
          <Button variant="secondary" onClick={() => setEditing(true)}>{tr("Edit", "সম্পাদনা")}</Button>
          <Button icon="send" onClick={send}>{tr("Send", "পাঠান")}</Button>
        </>}
      </>}>
      <Card>
        <div className="grid gap-x-8 sm:grid-cols-2">
          <KV k={tr("Created", "তৈরি")} v={`${date(t.createdAt, true)} · ${t.by}`} />
          <KV k={tr("Sent", "পাঠানো")} v={t.sentAt ? date(t.sentAt, true) : "—"} />
          <KV k={tr("Received", "গৃহীত")} v={t.receivedAt ? date(t.receivedAt, true) : "—"} />
          <KV k={tr("Units", "ইউনিট")} v={num(units(t))} />
        </div>
        {t.note && <p className="mt-2 rounded-lg bg-neutral-50 px-3 py-2 text-[13px] text-neutral-700">{t.note}</p>}
        {t.lossReason && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">{tr("Shortage", "ঘাটতি")}: {t.lossReason}</p>}
      </Card>
      <Card title={t.status === "sent" ? tr("Receive at destination", "গন্তব্যে গ্রহণ করুন") : tr("Products", "পণ্য")} subtitle={t.status === "sent" ? tr("Enter what actually arrived. Anything short is recorded as lost in transit.", "যা আসলে এসেছে তা লিখুন। কম হলে পথে হারানো হিসেবে লেখা হবে।") : undefined}>
        <ul className="divide-y divide-neutral-100">
          {t.lines.map((l, i) => {
            const p = db.products.find(x => x.id === l.productId);
            return (
              <li key={i} className="space-y-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-semibold text-black">{productName(db, p, bn)}</span>
                    <span className="block text-[12px] text-neutral-500">{p?.sku}{l.batchId ? ` · ${tr("batch", "ব্যাচ")} ${batchNo(l.batchId)}` : ""}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-3 text-[13px]">
                    <span className="text-neutral-500">{tr("Sent", "পাঠানো")} <b className="text-black tabular-nums">{num(l.qty)}</b></span>
                    {l.receivedQty !== undefined && <span className={l.receivedQty < l.qty ? "text-red-600" : "text-neutral-500"}>{tr("Received", "গৃহীত")} <b className="tabular-nums">{num(l.receivedQty)}</b></span>}
                    {t.status === "sent" && p?.tracking !== "serial" && <PackQtyInput size="md" value={recv[i] ?? l.qty} onChange={n => setRecv(r => ({ ...r, [i]: n }))} units={packUnits(p)} piece={unitName(db, p?.unitId ?? "", bn)} max={l.qty} decimals={db.units.find(u => u.id === p?.unitId)?.decimals ?? 0} label={tr("Received", "গৃহীত")} />}
                  </span>
                </div>
                {!!l.serialIds?.length && (
                  <div className="flex flex-wrap gap-1.5">
                    {l.serialIds.map(sid => t.status === "sent" ? (
                      <label key={sid} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-2 py-1 font-mono text-[12px]">
                        <input type="checkbox" checked={(recvSerials[i] ?? []).includes(sid)} onChange={e => setRecvSerials(r => ({ ...r, [i]: e.target.checked ? [...(r[i] ?? []), sid] : (r[i] ?? []).filter(x => x !== sid) }))} />{serialNo(sid)}
                      </label>
                    ) : <span key={sid} className="rounded-lg bg-neutral-100 px-2 py-1 font-mono text-[12px]">{serialNo(sid)}</span>)}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {t.status === "sent" && writable && (
          <div className="mt-3 space-y-3 border-t border-neutral-100 pt-3">
            {short && <TextInput label={tr("Why didn't everything arrive?", "সব কেন আসেনি?")} value={loss} onChange={e => setLoss(e.target.value)} placeholder={tr("e.g. 1 box damaged on the van", "যেমন: ভ্যানে ১টি বাক্স নষ্ট")} />}
            <div className="flex justify-end"><Button icon="check" loading={busy} disabled={short && !loss.trim()} onClick={receive}>{short ? tr("Receive part", "আংশিক গ্রহণ") : tr("Receive all", "সব গ্রহণ")}</Button></div>
          </div>
        )}
      </Card>
    </Page>
  );
}

