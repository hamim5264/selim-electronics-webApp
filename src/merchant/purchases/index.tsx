// Purchases module: purchase orders (draft → ordered → received/partly → closed), goods receipts (GRN) with
// landed cost, serials and batches. Routes (after /purchases): [] · new · :id · :id/receive · receive · grns/:grnId
import { useMemo, useState } from "react";
import { SavedAsDraft, useSaving, useShopActions } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { Product, PurchaseOrder } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { exportTables } from "../../workspace/export";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, ExportMenu, FilterSelect, KV, Page, ProductPicker, SearchBox, Textarea, branchLabel, printNode, productName, useMerchantNav, useWritable } from "../kit";
import { BranchSelect, PO_STATUS, PrintDoc, docShop, isStocked, isoDay, pm, pn } from "../inventory/shared";
import { shopConnected } from "../../data/shop/connected";
import { useEntitlement } from "../../entitlements";
import Reorder from "./Reorder";
import { GrnDetail, Receive } from "./Receive";
import { BuyFields, buyBody, firstRow, leftOf, rowAmount, savedAmount, unitOf, type BuyRow } from "./BuyLine";
import { SupplierField } from "./SupplierField";

export default function PurchasesModule({ sub }: { sub: string[] }) {
  const [a, b] = sub;
  if (!a) return <PurchaseList />;
  if (a === "new") return <PoEditor />;
  if (a === "reorder" && shopConnected) return <Reorder />;
  if (a === "receive") return <Receive />;
  if (a === "grns" && b) return <GrnDetail id={b} />;
  if (b === "receive") return <Receive poId={a} />;
  return <PoDetail id={a} />;
}

export const poValue = (po: PurchaseOrder) => po.lines.reduce((s, l) => s + savedAmount(l), 0);
const poReceivedValue = (po: PurchaseOrder) => po.lines.reduce((s, l) => s + (l.pack && l.qty ? Math.round((savedAmount(l) * l.receivedQty) / l.qty) : l.receivedQty * l.cost), 0);

// ── list ────────────────────────────────────────────────────────────────────────
function PurchaseList() {
  const { tr, bn, money, num, date } = useLocale();
  const { go, branchId, branchOf } = useMerchantNav();
  const writable = useWritable();
  const reorder = useEntitlement().can("inventory.reorder") && shopConnected;
  const db = useShop(d => d);
  const [status, setStatus] = useState("open");
  const [supplier, setSupplier] = useState("all");
  const [q, setQ] = useState("");
  const sName = (id: string) => db.suppliers.find(s => s.id === id)?.name ?? "—";
  const inBranch = db.purchaseOrders.filter(p => branchId === "all" || p.branchId === branchId);
  const rows = inBranch.filter(p =>
    (status === "all" || (status === "open" ? ["draft", "ordered", "partially_received"].includes(p.status) : p.status === status)) &&
    (supplier === "all" || p.supplierId === supplier) &&
    (!q.trim() || `${p.number} ${sName(p.supplierId)}`.toLowerCase().includes(q.trim().toLowerCase())));
  const totals = { value: rows.reduce((s, p) => s + poValue(p), 0), received: rows.reduce((s, p) => s + poReceivedValue(p), 0) };
  const badge = (p: PurchaseOrder) => <StatusBadge tone={PO_STATUS[p.status][2]}>{tr(PO_STATUS[p.status][0], PO_STATUS[p.status][1])}</StatusBadge>;
  const awaiting = inBranch.filter(p => p.status === "ordered" || p.status === "partially_received");
  const columns: Column<PurchaseOrder>[] = [
    { key: "n", header: tr("Order", "অর্ডার"), render: p => <span className="font-mono text-[12.5px] font-semibold text-black">{p.number}</span> },
    { key: "s", header: tr("Supplier", "সরবরাহকারী"), render: p => <span className="font-medium text-black">{sName(p.supplierId)}</span> },
    ...(branchId === "all" ? [{ key: "b", header: tr("Branch", "শাখা"), hideMd: true, render: (p: PurchaseOrder) => branchLabel(branchOf(p.branchId), bn) }] : []),
    { key: "d", header: tr("Created", "তৈরি"), hideMd: true, render: p => <span className="whitespace-nowrap text-neutral-600">{date(p.createdAt)}</span> },
    { key: "e", header: tr("Expected", "প্রত্যাশিত"), hideMd: true, render: p => <span className="whitespace-nowrap text-neutral-600">{p.expectedAt ? date(p.expectedAt) : "—"}</span> },
    { key: "v", header: tr("Value", "মূল্য"), align: "right", render: p => <span className="tabular-nums">{money(poValue(p))}</span> },
    { key: "st", header: tr("Status", "অবস্থা"), render: badge },
  ];
  const doExport = (f: "csv" | "pdf" | "xlsx") => exportTables(f, "purchase-orders", [{
    title: tr("Purchase orders", "ক্রয় অর্ডার"), subtitle: `${rows.length} orders`,
    columns: [{ header: "Order" }, { header: "Supplier" }, { header: "Branch" }, { header: "Created" }, { header: "Status" }, { header: "Value", align: "right", money: true }, { header: "Received", align: "right", money: true }],
    rows: rows.map(p => [p.number, sName(p.supplierId), branchOf(p.branchId)?.nameEn ?? "", isoDay(p.createdAt), PO_STATUS[p.status][0], poValue(p), poReceivedValue(p)]),
    totals: ["Total", "", "", "", "", totals.value, totals.received],
  }], { kicker: "Purchases" });

  return (
    <Page title={tr("Purchases", "ক্রয়")} subtitle={tr("Order from suppliers and receive stock", "সরবরাহকারীর কাছে অর্ডার দিন ও স্টক গ্রহণ করুন")}
      actions={<>
        <ExportMenu onExport={doExport} />
        {reorder && <Button variant="secondary" icon="sparkle" onClick={() => go("purchases/reorder")}>{tr("What to buy", "কী কিনবেন")}</Button>}
        <Button variant="secondary" icon="package" disabled={!writable} onClick={() => go("purchases/receive")}>{tr("Receive without order", "অর্ডার ছাড়া গ্রহণ")}</Button>
        <Button icon="plus" disabled={!writable} onClick={() => go("purchases/new")}>{tr("New order", "নতুন অর্ডার")}</Button>
      </>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Awaiting delivery", "ডেলিভারির অপেক্ষায়")} value={num(awaiting.length)} icon="truck" />
        <StatCard label={tr("Value on order", "অর্ডারে মূল্য")} value={money(awaiting.reduce((s, p) => s + poValue(p) - poReceivedValue(p), 0))} icon="wallet" />
        <StatCard label={tr("Drafts", "খসড়া")} value={num(inBranch.filter(p => p.status === "draft").length)} icon="receipt" />
        <StatCard label={tr("Receipts (GRN)", "গ্রহণ রসিদ")} value={num(db.grns.filter(g => branchId === "all" || g.branchId === branchId).length)} icon="checkCircle" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Order number or supplier", "অর্ডার নম্বর বা সরবরাহকারী")} />
        <FilterSelect label={tr("Status", "অবস্থা")} value={status} onChange={setStatus} options={[{ value: "open", label: tr("Open orders", "খোলা অর্ডার") }, { value: "all", label: tr("All statuses", "সব অবস্থা") }, ...Object.entries(PO_STATUS).map(([k, v]) => ({ value: k, label: tr(v[0], v[1]) }))]} />
        <FilterSelect label={tr("Supplier", "সরবরাহকারী")} value={supplier} onChange={setSupplier} options={[{ value: "all", label: tr("All suppliers", "সব সরবরাহকারী") }, ...db.suppliers.map(s => ({ value: s.id, label: s.name }))]} />
        <span className="ml-auto text-[12.5px] text-neutral-500">{num(rows.length)} {tr("orders", "অর্ডার")} · {money(totals.value)}</span>
      </div>
      <DataView rows={rows} columns={columns} rowKey={p => p.id} onRowClick={p => go(`purchases/${p.id}`)}
        empty={<EmptyState icon="purchases" title={tr("No purchase orders here", "এখানে কোনো ক্রয় অর্ডার নেই")} action={writable ? <Button icon="plus" onClick={() => go("purchases/new")}>{tr("New order", "নতুন অর্ডার")}</Button> : undefined} />}
        renderCard={p => (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2"><span className="font-mono text-[13px] font-semibold">{p.number}</span>{badge(p)}</div>
            <p className="text-[13.5px] font-medium text-black">{sName(p.supplierId)}</p>
            <p className="text-[12px] text-neutral-500">{date(p.createdAt)} · {money(poValue(p))}</p>
          </div>
        )} />
      {rows.length > 0 && (
        <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 text-[13px]">
          <span className="text-neutral-500">{tr("Ordered", "অর্ডার")} <b className="text-black tabular-nums">{money(totals.value)}</b></span>
          <span className="text-neutral-500">{tr("Received", "গৃহীত")} <b className="text-black tabular-nums">{money(totals.received)}</b></span>
        </div>
      )}
    </Page>
  );
}

// ── PO editor (new or draft) ────────────────────────────────────────────────────
type PLine = BuyRow & { productId: string };

function PoEditor({ existing }: { existing?: PurchaseOrder }) {
  const { tr, bn, money } = useLocale();
  const { go, activeBranch } = useMerchantNav();
  const db = useShop(d => d);
  const act = useShopActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const writable = useWritable();
  const [supplierId, setSupplierId] = useState(existing?.supplierId ?? "");
  const [branch, setBranch] = useState(existing?.branchId ?? activeBranch.id);
  const [expected, setExpected] = useState(isoDay(existing?.expectedAt));
  const [note, setNote] = useState(existing?.note ?? "");
  const [lines, setLines] = useState<PLine[]>(existing?.lines.map(l => ({ ...leftOf({ ...l, receivedQty: 0 }), productId: l.productId })) ?? []);
  const [picking, setPicking] = useState(false);
  const total = lines.reduce((s, l) => s + rowAmount(l), 0);
  const patch = (i: number, x: Partial<PLine>) => setLines(ls => ls.map((l, j) => (j === i ? { ...l, ...x } : l)));
  const add = (p: Product) => setLines(ls => (ls.some(l => l.productId === p.id) ? ls : [...ls, { ...(p.tracking === "serial" ? { qty: Math.max(1, (p.reorderLevel ?? 0) * 2 || 1), cost: p.cost } : firstRow(p, Math.max(1, (p.reorderLevel ?? 0) * 2 || 1))), productId: p.id }]));

  const save = (order: boolean) => void saving(async () => {
    try {
      const po = await act.savePurchase({ id: existing?.id, supplierId, branchId: branch, lines: lines.map(l => ({ productId: l.productId, ...buyBody(l) })), note: note.trim() || undefined, expectedAt: expected ? new Date(expected).toISOString() : null }, order);
      toast(order ? tr(`${po.number} ordered`, `${po.number} অর্ডার করা হয়েছে`) : tr(`${po.number} saved as draft`, `${po.number} খসড়া হিসেবে সংরক্ষিত`));
      go(`purchases/${po.id}`);
    } catch (e) {
      if (e instanceof SavedAsDraft) go(`purchases/${e.id}`);
      throw e;
    }
  });

  return (
    <Page title={existing ? existing.number : tr("New purchase order", "নতুন ক্রয় অর্ডার")} back={{ label: tr("Purchases", "ক্রয়"), to: existing ? `purchases/${existing.id}` : "purchases" }} wide={false}>
      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><SupplierField value={supplierId} onChange={setSupplierId} /></div>
          <BranchSelect label={tr("Deliver to", "ডেলিভারি শাখা")} value={branch} onChange={setBranch} />
          <TextInput label={tr("Expected on", "প্রত্যাশিত তারিখ")} type="date" value={expected} onChange={e => setExpected(e.target.value)} />
        </div>
      </Card>
      <Card title={tr("Products", "পণ্য")} actions={<Button size="sm" variant="secondary" icon="plus" onClick={() => setPicking(true)}>{tr("Add product", "পণ্য যোগ")}</Button>}>
        {!lines.length && <p className="rounded-xl border border-dashed border-neutral-200 p-6 text-center text-[13px] text-neutral-500">{tr("Add what you're ordering", "যা অর্ডার করছেন তা যোগ করুন")}</p>}
        <ul className="divide-y divide-neutral-100">
          {lines.map((l, i) => {
            const p = db.products.find(x => x.id === l.productId)!;
            return (
              <li key={l.productId} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 py-3 sm:grid-cols-[minmax(9rem,1fr)_minmax(0,auto)_6.5rem_auto]">
                <span className="col-span-2 min-w-0 sm:col-span-1"><span className="block truncate text-[13.5px] font-semibold text-black">{productName(db, p, bn)}</span><span className="block text-[12px] text-neutral-500">{p.sku} · {tr("last cost", "শেষ খরচ")} {money(p.cost)}</span></span>
                <span className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1"><BuyFields row={l} product={p} onChange={r => patch(i, r)} /></span>
                <span className="text-right text-[13.5px] font-semibold tabular-nums">{money(rowAmount(l))}</span>
                <button aria-label={tr("Remove", "সরান")} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} className="justify-self-end p-1 text-neutral-400 hover:text-red-600"><Icon name="trash" size={15} /></button>
              </li>
            );
          })}
        </ul>
        {lines.length > 0 && <div className="mt-2 flex justify-end border-t border-neutral-100 pt-3 text-[15px]"><span className="text-neutral-500">{tr("Total", "মোট")}&nbsp;</span><b className="tabular-nums">{money(total)}</b></div>}
      </Card>
      <Card><Textarea label={tr("Note to supplier (optional)", "সরবরাহকারীর জন্য নোট (ঐচ্ছিক)")} value={note} onChange={setNote} rows={2} /></Card>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={busy || !writable || !lines.length || !supplierId} onClick={() => save(false)}>{tr("Save draft", "খসড়া সংরক্ষণ")}</Button>
        <Button icon="send" loading={busy} disabled={!writable || !lines.length || !supplierId} onClick={() => save(true)}>{tr("Save & mark ordered", "সংরক্ষণ ও অর্ডার")}</Button>
      </div>
      <ProductPicker open={picking} onClose={() => setPicking(false)} onPick={add} branchId={branch} filter={isStocked} />
    </Page>
  );
}

// ── PO detail ───────────────────────────────────────────────────────────────────
function PoDetail({ id }: { id: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const { go, branchOf } = useMerchantNav();
  const db = useShop(d => d);
  const actions = useShopActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const writable = useWritable();
  const [editing, setEditing] = useState(false);
  const po = db.purchaseOrders.find(x => x.id === id);
  const grns = useMemo(() => db.grns.filter(g => g.poId === id), [db.grns, id]);
  if (!po) return <Page title={tr("Order not found", "অর্ডার পাওয়া যায়নি")} back={{ label: tr("Purchases", "ক্রয়"), to: "purchases" }}><EmptyState title={tr("This order doesn't exist", "এই অর্ডার নেই")} /></Page>;
  if (editing && po.status === "draft") return <PoEditor existing={po} />;
  const supplier = db.suppliers.find(s => s.id === po.supplierId);
  const branch = branchOf(po.branchId);
  const act = (to: "ordered" | "cancelled" | "closed", msg: string) => void saving(async () => { await actions.setPurchaseStatus(po.id, to); toast(msg); });

  const print = () => printNode(
    <PrintDoc shop={docShop(db.settings)} title="Purchase order" subtitle={po.number}
      meta={[["Supplier", supplier?.name ?? ""], ["Supplier phone", supplier?.phone ?? ""], ["Deliver to", branch?.nameEn ?? ""], ["Status", PO_STATUS[po.status][0]], ["Date", date(po.createdAt)], ["Expected", po.expectedAt ? date(po.expectedAt) : "—"]]}
      columns={[{ header: "#" }, { header: "Product" }, { header: "SKU" }, { header: "Qty", right: true }, { header: "Unit cost", right: true }, { header: "Amount", right: true }]}
      rows={po.lines.map((l, i) => { const p = db.products.find(x => x.id === l.productId); return [i + 1, productName(db, p), p?.sku ?? "", l.pack ? `${pn(l.pack.qty)} ${unitOf(db, l, false)} (${pn(l.qty)})` : pn(l.qty), pm(l.pack?.cost ?? l.cost), pm(savedAmount(l))]; })}
      totals={["", "Total", "", pn(po.lines.reduce((s, l) => s + l.qty, 0)), "", pm(poValue(po))]}
      notes={po.note} signatures={["Prepared by", "Approved by"]} />, "A4", "12mm");

  const canReceive = po.status === "ordered" || po.status === "partially_received";
  return (
    <Page title={po.number} subtitle={<span className="inline-flex flex-wrap items-center gap-2">{supplier?.name} <StatusBadge tone={PO_STATUS[po.status][2]}>{tr(PO_STATUS[po.status][0], PO_STATUS[po.status][1])}</StatusBadge></span>}
      back={{ label: tr("Purchases", "ক্রয়"), to: "purchases" }} wide={false}
      actions={<>
        <Button variant="secondary" icon="printer" onClick={print}>{tr("Print", "প্রিন্ট")}</Button>
        {writable && (po.status === "draft" || po.status === "ordered") && <Button variant="ghost" onClick={() => act("cancelled", tr(`${po.number} cancelled`, `${po.number} বাতিল`))}>{tr("Cancel order", "অর্ডার বাতিল")}</Button>}
        {writable && (po.status === "partially_received" || po.status === "received") && <Button variant="secondary" onClick={() => act("closed", tr(`${po.number} closed`, `${po.number} বন্ধ`))}>{tr("Close order", "অর্ডার বন্ধ")}</Button>}
        {writable && po.status === "draft" && <><Button variant="secondary" onClick={() => setEditing(true)}>{tr("Edit", "সম্পাদনা")}</Button><Button icon="send" loading={busy} onClick={() => act("ordered", tr(`${po.number} ordered`, `${po.number} অর্ডার করা হয়েছে`))}>{tr("Mark ordered", "অর্ডার করা হয়েছে")}</Button></>}
        {writable && canReceive && <Button variant="brand" icon="package" onClick={() => go(`purchases/${po.id}/receive`)}>{tr("Receive goods", "পণ্য গ্রহণ")}</Button>}
      </>}>
      <Card>
        <div className="grid gap-x-8 sm:grid-cols-2">
          <KV k={tr("Supplier", "সরবরাহকারী")} v={<>{supplier?.name}<span className="block text-[12px] font-normal text-neutral-500">{supplier?.phone}</span></>} />
          <KV k={tr("Deliver to", "ডেলিভারি শাখা")} v={branchLabel(branch, bn)} />
          <KV k={tr("Created", "তৈরি")} v={date(po.createdAt)} />
          <KV k={tr("Expected", "প্রত্যাশিত")} v={po.expectedAt ? date(po.expectedAt) : "—"} />
          {po.orderedAt && <KV k={tr("Ordered", "অর্ডার")} v={date(po.orderedAt)} />}
          {po.closedAt && <KV k={tr("Closed", "বন্ধ")} v={date(po.closedAt)} />}
        </div>
        {po.note && <p className="mt-2 rounded-lg bg-neutral-50 px-3 py-2 text-[13px] text-neutral-700">{po.note}</p>}
      </Card>
      <Card title={tr("Products", "পণ্য")} pad={false}>
        <ul className="divide-y divide-neutral-100">
          {po.lines.map(l => {
            const p = db.products.find(x => x.id === l.productId);
            const pct = l.qty ? Math.min(100, (l.receivedQty / l.qty) * 100) : 0;
            return (
              <li key={l.productId} className="space-y-1.5 px-4 py-3 sm:px-5">
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold text-black">{productName(db, p, bn)}</span><span className="block text-[12px] text-neutral-500">{l.pack ? `${num(l.pack.qty)} ${unitOf(db, l, bn)} (${num(l.qty)}) × ${money(l.pack.cost)}` : `${num(l.qty)} × ${money(l.cost)}`}</span></span>
                  <span className="shrink-0 text-right text-[13.5px] font-semibold tabular-nums">{money(savedAmount(l))}</span>
                </div>
                {po.status !== "draft" && (
                  <div className="flex items-center gap-2 text-[12px] text-neutral-500">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-100"><span className="block h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></span>
                    <span className="tabular-nums">{num(l.receivedQty)} / {num(l.qty)} {tr("received", "গৃহীত")}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex justify-end border-t border-neutral-100 px-4 py-3 text-[15px] sm:px-5"><span className="text-neutral-500">{tr("Total", "মোট")}&nbsp;</span><b className="tabular-nums">{money(poValue(po))}</b></div>
      </Card>
      {grns.length > 0 && (
        <Card title={tr("Goods receipts", "গ্রহণ রসিদ")} pad={false}>
          <ul className="divide-y divide-neutral-100">
            {grns.map(g => (
              <li key={g.id}><button onClick={() => go(`purchases/grns/${g.id}`)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-neutral-50 sm:px-5">
                <span><span className="block font-mono text-[13px] font-semibold text-black">{g.number}</span><span className="block text-[12px] text-neutral-500">{date(g.at, true)} · {num(g.lines.reduce((s, l) => s + l.qty, 0))} {tr("units", "ইউনিট")}</span></span>
                <span className="flex items-center gap-2 text-[13.5px] font-semibold tabular-nums">{money(g.total)} <Icon name="chevronRight" size={15} className="text-neutral-400" /></span>
              </button></li>
            ))}
          </ul>
        </Card>
      )}
    </Page>
  );
}
