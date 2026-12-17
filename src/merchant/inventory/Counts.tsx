// Stock counts: start (snapshot of expected qty) → count on a phone (+/−, typed, or scan to add one) → submit →
// variance report → approve (posts a `count` movement per difference). Expected qty stays hidden while counting.
import { useMemo, useState } from "react";
import { countVariance } from "../../data/shop/core";
import { useSaving, useShopActions } from "../../data/shop/shopActions";
import { avgCost } from "../../data/shop/stock";
import { useShop } from "../../data/shop/store";
import type { StockCount } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { SegmentedControl, StatCard, StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { useConfirm } from "../../ui/Confirm";
import { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import ScanButton from "../devices/ScanButton";
import { Card, Page, SearchBox, branchLabel, lookupCode, printNode, productName, QtyInput, useMerchantNav, useScanner, useWritable } from "../kit";
import { usePackUnits } from "../PackQty";
import { packsOf } from "../pos/cartLines";
import { splitPacks } from "@devengine/core/packs";
import { useRoleAllows, useSeesCost } from "../access";
import { BranchSelect, COUNT_STATUS, InventoryTabs, PrintDoc, docShop, pm, pn } from "./shared";

export default function Counts({ id }: { id?: string }) {
  const { tr } = useLocale();
  const { can } = useEntitlement();
  const { go } = useMerchantNav();
  if (!can("inventory.counts")) return <Page title={tr("Stock counts", "স্টক গণনা")} tabs={<InventoryTabs value="counts" />}><UpgradeCard feature="inventory.counts" onUpgrade={() => go("billing")} /></Page>;
  return id ? <CountScreen id={id} /> : <CountList />;
}

const progress = (c: StockCount) => c.lines.filter(l => l.counted !== null).length;

function CountList() {
  const { tr, bn, num, date } = useLocale();
  const { go, branchId, branchOf } = useMerchantNav();
  const writable = useWritable();
  const all = useShop(d => d.counts);
  const [open, setOpen] = useState(false);
  const rows = all.filter(c => branchId === "all" || c.branchId === branchId);
  const badge = (c: StockCount) => <StatusBadge tone={COUNT_STATUS[c.status][2]}>{tr(COUNT_STATUS[c.status][0], COUNT_STATUS[c.status][1])}</StatusBadge>;
  const columns: Column<StockCount>[] = [
    { key: "n", header: tr("Number", "নম্বর"), render: c => <span className="font-mono text-[12.5px] font-semibold text-black">{c.number}</span> },
    { key: "s", header: tr("Scope", "পরিধি"), render: c => c.scope.label },
    { key: "b", header: tr("Branch", "শাখা"), hideMd: true, render: c => branchLabel(branchOf(c.branchId), bn) },
    { key: "p", header: tr("Counted", "গণনা"), align: "right", render: c => <span className="tabular-nums">{num(progress(c))} / {num(c.lines.length)}</span> },
    { key: "d", header: tr("Started", "শুরু"), hideMd: true, render: c => <span className="whitespace-nowrap text-neutral-600">{date(c.createdAt)}</span> },
    { key: "st", header: tr("Status", "অবস্থা"), render: badge },
  ];
  return (
    <Page title={tr("Inventory", "ইনভেন্টরি")} subtitle={tr("Count what's on the shelf and fix the differences", "তাকে যা আছে গুনুন এবং পার্থক্য ঠিক করুন")} tabs={<InventoryTabs value="counts" />}
      actions={<Button icon="plus" disabled={!writable} onClick={() => setOpen(true)}>{tr("Start a count", "গণনা শুরু")}</Button>}>
      <DataView rows={rows} columns={columns} rowKey={c => c.id} onRowClick={c => go(`inventory/counts/${c.id}`)}
        empty={<EmptyState icon="checkCircle" title={tr("No counts yet", "এখনো কোনো গণনা নেই")} body={tr("Count one shelf or category at a time: it's faster and the shop stays open.", "একবারে একটি তাক বা ক্যাটাগরি গুনুন: দ্রুত হয় এবং দোকান খোলা থাকে।")} />}
        renderCard={c => (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2"><span className="font-mono text-[13px] font-semibold">{c.number}</span>{badge(c)}</div>
            <p className="text-[13px] text-neutral-700">{c.scope.label} · {branchLabel(branchOf(c.branchId), bn)}</p>
            <p className="text-[12px] text-neutral-500">{num(progress(c))} / {num(c.lines.length)} {tr("counted", "গণনা হয়েছে")} · {date(c.createdAt)}</p>
          </div>
        )} />
      <StartDialog open={open} onClose={() => setOpen(false)} />
    </Page>
  );
}

function StartDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tr, bn } = useLocale();
  const { go, activeBranch } = useMerchantNav();
  const db = useShop(d => d);
  const act = useShopActions();
  const [busy, saving] = useSaving();
  const [branch, setBranch] = useState(activeBranch.id);
  const [kind, setKind] = useState<StockCount["scope"]["kind"]>("category");
  const cats = db.categories.filter(c => !c.archivedAt);
  const shelves = useMemo(() => [...new Set(db.products.map(p => p.shelf).filter((s): s is string => !!s))].sort(), [db.products]);
  const [cat, setCat] = useState(cats[0]?.id ?? "");
  const [shelf, setShelf] = useState("");
  const start = () => {
    const scope: StockCount["scope"] = kind === "all" ? { kind, label: tr("Whole shop", "পুরো দোকান") }
      : kind === "category" ? { kind, value: cat, label: (bn ? cats.find(c => c.id === cat)?.nameBn : cats.find(c => c.id === cat)?.nameEn) ?? cat }
      : { kind, value: shelf.trim(), label: `${tr("Shelf", "তাক")} ${shelf.trim()}` };
    void saving(async () => {
      const count = await act.startCount(branch, scope);
      onClose();
      go(`inventory/counts/${count.id}`);
    });
  };
  return (
    <Dialog open={open} onClose={onClose} title={tr("Start a stock count", "স্টক গণনা শুরু")} size="sm"
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={(kind === "category" && !cat) || (kind === "shelf" && !shelf.trim())} onClick={start}>{tr("Start counting", "গণনা শুরু")}</Button></div>}>
      <div className="space-y-3">
        <BranchSelect label={tr("Branch", "শাখা")} value={branch} onChange={setBranch} />
        <div className="space-y-1.5">
          <span className="block text-[12.5px] font-semibold text-neutral-800">{tr("What to count", "কী গুনবেন")}</span>
          <SegmentedControl value={kind} onChange={setKind} options={[{ value: "category", label: tr("Category", "ক্যাটাগরি") }, { value: "shelf", label: tr("Shelf", "তাক") }, { value: "all", label: tr("Everything", "সব") }]} />
        </div>
        {kind === "category" && <Select label={tr("Category", "ক্যাটাগরি")} value={cat} onChange={setCat} options={cats.map(c => ({ value: c.id, label: bn ? c.nameBn : c.nameEn }))} />}
        {kind === "shelf" && (
          <>
            <TextInput label={tr("Shelf", "তাক")} value={shelf} onChange={e => setShelf(e.target.value)} list="count-shelves" placeholder="A-1" />
            <datalist id="count-shelves">{shelves.map(s => <option key={s} value={s} />)}</datalist>
          </>
        )}
        <p className="text-[12px] text-neutral-500">{tr("Expected quantities are frozen when you start. Sales during the count are fine.", "শুরু করার সময় প্রত্যাশিত পরিমাণ স্থির হয়। গণনার সময় বিক্রি চলতে পারে।")}</p>
      </div>
    </Dialog>
  );
}

// ── count screen ────────────────────────────────────────────────────────────────
function CountScreen({ id }: { id: string }) {
  const { tr, bn, num, money, date } = useLocale();
  const { branchOf } = useMerchantNav();
  const db = useShop(d => d);
  const actions = useShopActions();
  const [busy, saving] = useSaving();
  const confirm = useConfirm();
  const allows = useRoleAllows();
  const seesCost = useSeesCost();
  const toast = useToast();
  const writable = useWritable();
  const c = db.counts.find(x => x.id === id);
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | "todo" | "done">("all");
  const [flash, setFlash] = useState<string | null>(null);
  const counting = c?.status === "counting" && writable;
  const packUnits = usePackUnits();

  const set = (productId: string, v: number | null) => actions.enterCount(id, productId, v);
  useScanner(code => {
    if (!c) return;
    const hit = lookupCode(db, code);
    const line = hit && c.lines.find(l => l.productId === hit.product.id);
    if (!line) { toast(tr(`${code} isn't in this count`, `${code} এই গণনায় নেই`), "error"); return; }
    set(line.productId, (line.counted ?? 0) + (hit.unitId ? packsOf(hit.product).find(x => x.unitId === hit.unitId)?.factor ?? 1 : hit.qty ?? 1));
    setFlash(line.productId);
    setTimeout(() => setFlash(f => (f === line.productId ? null : f)), 900);
  }, !!counting);

  if (!c) return <Page title={tr("Count not found", "গণনা পাওয়া যায়নি")} back={{ label: tr("Counts", "গণনা"), to: "inventory/counts" }}><EmptyState title={tr("This count doesn't exist", "এই গণনা নেই")} /></Page>;
  const branch = branchLabel(branchOf(c.branchId), bn);
  const variance = countVariance(c);
  const cost = (pid: string) => avgCost(db, pid, c.branchId, db.products.find(p => p.id === pid)?.cost ?? 0);
  const net = variance.reduce((s, v) => s + v.diff * cost(v.productId), 0);
  const name = (pid: string) => productName(db, db.products.find(p => p.id === pid), bn);
  const lines = c.lines.filter(l => {
    const p = db.products.find(x => x.id === l.productId);
    const s = toAsciiDigits(q).trim().toLowerCase();
    if (s && !`${name(l.productId)} ${p?.sku ?? ""} ${p?.barcode ?? ""}`.toLowerCase().includes(s)) return false;
    return show === "all" || (show === "todo" ? l.counted === null : l.counted !== null);
  });
  const act = (fn: () => Promise<void>, msg: string) => void saving(async () => { await fn(); toast(msg); });
  const cancel = async () => {
    if (await confirm({ title: tr("Cancel this count?", "এই গণনা বাতিল করবেন?"), body: tr("The numbers entered so far are dropped. Stock doesn't change.", "এ পর্যন্ত লেখা সংখ্যা বাদ যাবে। স্টক বদলাবে না।"), confirmLabel: tr("Cancel count", "গণনা বাতিল"), cancelLabel: tr("Keep counting", "গণনা চালিয়ে যান") })) act(() => actions.cancelCount(c.id), tr("Count cancelled", "গণনা বাতিল হয়েছে"));
  };

  const print = () => printNode(
    <PrintDoc shop={docShop(db.settings)} title="Stock count" subtitle={c.number}
      meta={[["Branch", branch], ["Scope", c.scope.label], ["Status", COUNT_STATUS[c.status][0]], ["Started", date(c.createdAt, true)], ["Submitted", c.submittedAt ? date(c.submittedAt, true) : "—"], ["Approved", c.approvedAt ? date(c.approvedAt, true) : "—"]]}
      columns={[{ header: "Product" }, { header: "SKU" }, { header: "Expected", right: true }, { header: "Counted", right: true }, { header: "Difference", right: true }, ...(seesCost ? [{ header: "Value", right: true }] : [])]}
      rows={c.lines.map(l => { const p = db.products.find(x => x.id === l.productId); const d = l.counted === null ? null : Math.round((l.counted - l.expected) * 1000) / 1000; return [productName(db, p), p?.sku ?? "", pn(l.expected), l.counted === null ? "not counted" : pn(l.counted), d === null ? "" : `${d > 0 ? "+" : ""}${pn(d)}`, ...(seesCost ? [d ? pm(d * cost(l.productId)) : ""] : [])]; })}
      totals={seesCost ? ["Net variance", "", "", "", "", pm(net)] : undefined}
      signatures={["Counted by", "Checked by", "Approved by"]} />, "A4", "12mm");

  const statusBadge = <StatusBadge tone={COUNT_STATUS[c.status][2]}>{tr(COUNT_STATUS[c.status][0], COUNT_STATUS[c.status][1])}</StatusBadge>;
  return (
    <Page title={`${c.number} · ${c.scope.label}`} subtitle={<span className="inline-flex flex-wrap items-center gap-2">{branch} {statusBadge}</span>} back={{ label: tr("Counts", "গণনা"), to: "inventory/counts" }} wide={false}
      actions={<>
        <Button variant="secondary" icon="printer" onClick={print}>{tr("Print", "প্রিন্ট")}</Button>
        {writable && (c.status === "counting" || c.status === "submitted") && <Button variant="ghost" disabled={busy} onClick={() => void cancel()}>{tr("Cancel count", "গণনা বাতিল")}</Button>}
        {counting && <Button icon="check" loading={busy} onClick={() => act(() => actions.submitCount(c.id), tr("Count submitted for approval", "গণনা অনুমোদনের জন্য জমা হয়েছে"))}>{tr("Submit count", "গণনা জমা")}</Button>}
        {c.status === "submitted" && writable && allows("stock.count.approve") && <Button icon="checkCircle" loading={busy} onClick={() => act(() => actions.approveCount(c.id), tr(`Approved: ${variance.length} difference(s) posted`, `অনুমোদিত: ${variance.length}টি পার্থক্য পোস্ট হয়েছে`))}>{tr("Approve & post", "অনুমোদন ও পোস্ট")}</Button>}
      </>}>
      {c.status === "counting" ? (
        <>
          <div className="rounded-2xl bg-black p-4 text-white">
            <div className="flex items-center justify-between text-[13px]"><span>{tr("Progress", "অগ্রগতি")}</span><b className="tabular-nums">{num(progress(c))} / {num(c.lines.length)}</b></div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${(progress(c) / c.lines.length) * 100}%` }} /></div>
            <p className="mt-2 flex items-center gap-1.5 text-[12px] text-white/70"><Icon name="barcode" size={13} /> {tr("Scan a barcode to add one. Tap a number to type it.", "একটি যোগ করতে বারকোড স্ক্যান করুন। টাইপ করতে সংখ্যায় চাপুন।")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={q} onChange={setQ} placeholder={tr("Find a product", "পণ্য খুঁজুন")} />
            {counting && <ScanButton />}
            <SegmentedControl size="sm" value={show} onChange={setShow} options={[{ value: "all", label: tr("All", "সব") }, { value: "todo", label: tr("Not counted", "বাকি") }, { value: "done", label: tr("Counted", "গণনা হয়েছে") }]} />
          </div>
          <ul className="space-y-2">
            {lines.map(l => (
              <li key={l.productId} className={`flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-3 transition-colors ${flash === l.productId ? "border-brand bg-brand/10" : l.counted !== null ? "border-neutral-200" : "border-dashed border-neutral-300"}`}>
                <span className="min-w-[130px] flex-1">
                  <span className="block truncate text-[14px] font-semibold text-black">{name(l.productId)}</span>
                  <span className="block text-[12px] text-neutral-500">{db.products.find(p => p.id === l.productId)?.sku}{db.products.find(p => p.id === l.productId)?.shelf ? ` · ${db.products.find(p => p.id === l.productId)?.shelf}` : ""}</span>
                </span>
                <CountStepper value={l.counted} disabled={!counting} decimals={db.units.find(u => u.id === db.products.find(p => p.id === l.productId)?.unitId)?.decimals ?? 0} onChange={v => set(l.productId, v)} />
                {/* whole cartons are typed here and come out as pieces above; loose ones stay */}
                {counting && packUnits(db.products.find(p => p.id === l.productId)).map(u => {
                  const { packs, rest } = splitPacks(l.counted ?? 0, u.factor);
                  return <label key={u.id} className="ml-auto flex w-full items-center justify-end gap-2 text-[12.5px] text-neutral-600">{u.name} ({num(u.factor)})<QtyInput size="sm" value={packs} min={0} onChange={n => set(l.productId, Math.round((n * u.factor + rest) * 1000) / 1000)} label={u.name} /></label>;
                })}
              </li>
            ))}
            {!lines.length && <li className="rounded-2xl border border-dashed border-neutral-200 p-8 text-center text-[13px] text-neutral-500">{tr("Nothing here", "কিছু নেই")}</li>}
          </ul>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard label={tr("Counted", "গণনা হয়েছে")} value={`${num(progress(c))} / ${num(c.lines.length)}`} icon="checkCircle" />
            <StatCard label={tr("Differences", "পার্থক্য")} value={num(variance.length)} icon="alertCircle" />
            {seesCost && <StatCard label={tr("Net value", "নিট মূল্য")} value={<span className={net < 0 ? "text-red-600" : ""}>{money(net)}</span>} icon="wallet" />}
          </div>
          <Card title={tr("Variance report", "পার্থক্যের রিপোর্ট")} subtitle={c.status === "submitted" ? tr("Approving posts these differences to stock", "অনুমোদন করলে এই পার্থক্যগুলো স্টকে পোস্ট হবে") : c.status === "approved" ? tr("Posted to stock", "স্টকে পোস্ট হয়েছে") : undefined} pad={false}>
            {!variance.length && <p className="p-6 text-center text-[13px] text-neutral-500">{tr("Everything matched", "সব মিলেছে")} ✓</p>}
            <ul className="divide-y divide-neutral-100">
              {variance.map(v => (
                <li key={v.productId} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold text-black">{name(v.productId)}</span><span className="block text-[12px] text-neutral-500">{tr("Expected", "প্রত্যাশিত")} {num(v.expected)} · {tr("Counted", "গণনা")} {num(v.counted ?? 0)}</span></span>
                  <span className="text-right"><span className={`block font-bold tabular-nums ${v.diff < 0 ? "text-red-600" : "text-emerald-700"}`}>{v.diff > 0 ? "+" : ""}{num(v.diff)}</span>{seesCost && <span className="block text-[12px] text-neutral-500">{money(v.diff * cost(v.productId))}</span>}</span>
                </li>
              ))}
            </ul>
          </Card>
          {c.lines.some(l => l.counted === null) && <p className="text-[12.5px] text-neutral-500">{tr(`${c.lines.filter(l => l.counted === null).length} product(s) weren't counted and stay as they are.`, `${c.lines.filter(l => l.counted === null).length}টি পণ্য গোনা হয়নি, সেগুলো আগের মতো থাকবে।`)}</p>}
        </>
      )}
    </Page>
  );
}

/** Big touch targets: − [typed number] +. Empty means not counted yet. */
function CountStepper({ value, onChange, disabled, decimals }: { value: number | null; onChange: (v: number | null) => void; disabled?: boolean; decimals: number }) {
  const { tr } = useLocale();
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value === null ? "" : String(value));
  const commit = () => { if (text === null) return; const t = text.trim(); onChange(t === "" ? null : Math.max(0, Number(t) || 0)); setText(null); };
  const btn = "flex h-11 w-11 items-center justify-center rounded-xl border border-neutral-200 text-black active:bg-neutral-100 disabled:opacity-40";
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <button aria-label={tr("One less", "একটি কম")} disabled={disabled || !value} onClick={() => onChange(Math.max(0, (value ?? 0) - 1))} className={btn}><Icon name="minus" size={16} /></button>
      <input aria-label={tr("Counted", "গণনা")} disabled={disabled} inputMode={decimals ? "decimal" : "numeric"} placeholder="?" value={shown}
        onChange={e => setText(toAsciiDigits(e.target.value).replace(decimals ? /[^0-9.]/g : /\D/g, ""))} onBlur={commit} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="h-11 w-16 rounded-xl border border-neutral-200 text-center text-[17px] font-bold tabular-nums outline-none focus:border-black disabled:bg-neutral-50" />
      <button aria-label={tr("One more", "আরও একটি")} disabled={disabled} onClick={() => onChange((value ?? 0) + 1)} className={`${btn} bg-black text-white active:bg-neutral-800`}><Icon name="plus" size={16} /></button>
    </span>
  );
}
