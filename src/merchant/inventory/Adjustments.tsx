// Stock adjustments: damaged, lost, found, expired, internal use, correction. Serial items are written off by
// picking serials; batch items name the batch. Without inventory.adjust_reasons only "correction" is allowed.
import { useState } from "react";
import { ADJUST_REASONS } from "../../data/shop/core";
import { useSaving, useShopActions } from "../../data/shop/shopActions";
import { batchesFor, onHand } from "../../data/shop/stock";
import { useShop } from "../../data/shop/store";
import type { Adjustment, MovementReason, Product } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { SegmentedControl, StatusBadge } from "../../ui/Display";
import { Select } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { Page, PlanNote, ProductPicker, Textarea, branchLabel, productName, useMerchantNav, unitName, useWritable } from "../kit";
import { PackQtyInput, usePackUnits } from "../PackQty";
import { BranchSelect, InventoryTabs, REASON, isStocked } from "./shared";

type Line = { productId: string; qty: number; dir: 1 | -1; batchId?: string; serialIds: string[] };
const DIR: Partial<Record<MovementReason, 1 | -1>> = { damaged: -1, lost: -1, expired: -1, internal_use: -1, found: 1 };

export default function Adjustments() {
  const { tr, bn, num, date } = useLocale();
  const { branchId, branchOf } = useMerchantNav();
  const db = useShop(d => d);
  const writable = useWritable();
  const [open, setOpen] = useState(false);
  const rows = db.adjustments.filter(a => branchId === "all" || a.branchId === branchId);
  const columns: Column<Adjustment>[] = [
    { key: "n", header: tr("Number", "নম্বর"), render: a => <span className="font-mono text-[12.5px] font-semibold text-black">{a.number}</span> },
    { key: "d", header: tr("Date", "তারিখ"), render: a => <span className="whitespace-nowrap text-neutral-600">{date(a.at, true)}</span> },
    { key: "r", header: tr("Reason", "কারণ"), render: a => <StatusBadge tone={a.reason === "found" ? "success" : a.reason === "correction" ? "neutral" : "danger"}>{tr(...REASON[a.reason])}</StatusBadge> },
    { key: "i", header: tr("Items", "আইটেম"), render: a => <span className="text-neutral-700">{a.lines.map(l => `${productName(db, db.products.find(p => p.id === l.productId), bn)} (${l.qty > 0 ? "+" : ""}${num(l.qty)})`).join(", ")}</span> },
    ...(branchId === "all" ? [{ key: "b", header: tr("Branch", "শাখা"), hideMd: true, render: (a: Adjustment) => branchLabel(branchOf(a.branchId), bn) }] : []),
    { key: "by", header: tr("By", "করেছেন"), hideMd: true, render: a => <span className="text-neutral-600">{a.by}{a.note ? ` · ${a.note}` : ""}</span> },
  ];
  return (
    <Page title={tr("Inventory", "ইনভেন্টরি")} subtitle={tr("Write off damaged or lost stock, or correct a mistake", "নষ্ট বা হারানো স্টক বাদ দিন, বা ভুল ঠিক করুন")} tabs={<InventoryTabs value="adjustments" />}
      actions={<Button icon="plus" disabled={!writable} onClick={() => setOpen(true)}>{tr("New adjustment", "নতুন সমন্বয়")}</Button>}>
      <DataView rows={rows} columns={columns} rowKey={a => a.id}
        empty={<p className="rounded-2xl border border-dashed border-neutral-200 p-10 text-center text-[13px] text-neutral-500">{tr("No adjustments yet", "এখনো কোনো সমন্বয় নেই")}</p>}
        renderCard={a => (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2"><span className="font-mono text-[13px] font-semibold">{a.number}</span><StatusBadge tone={a.reason === "found" ? "success" : a.reason === "correction" ? "neutral" : "danger"}>{tr(...REASON[a.reason])}</StatusBadge></div>
            <p className="text-[13px] text-neutral-700">{a.lines.map(l => `${productName(db, db.products.find(p => p.id === l.productId), bn)} (${l.qty > 0 ? "+" : ""}${num(l.qty)})`).join(", ")}</p>
            <p className="text-[12px] text-neutral-500">{date(a.at, true)} · {a.by}</p>
          </div>
        )} />
      <AdjustSheet open={open} onClose={() => setOpen(false)} />
    </Page>
  );
}

function AdjustSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const packUnits = usePackUnits();
  const { tr, bn, num } = useLocale();
  const { activeBranch } = useMerchantNav();
  const { can } = useEntitlement();
  const db = useShop(d => d);
  const act = useShopActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const reasonsOn = can("inventory.adjust_reasons");
  const [branch, setBranch] = useState(activeBranch.id);
  const [reason, setReason] = useState<MovementReason>(reasonsOn ? "damaged" : "correction");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [picking, setPicking] = useState(false);
  const fixedDir = DIR[reason];

  const reset = () => { setLines([]); setNote(""); setReason(reasonsOn ? "damaged" : "correction"); setBranch(activeBranch.id); };
  const close = () => { reset(); onClose(); };
  const add = (p: Product) => {
    if (lines.some(l => l.productId === p.id)) return;
    const bs = p.tracking === "batch" ? batchesFor(db, p.id, branch) : [];
    setLines(ls => [...ls, { productId: p.id, qty: p.tracking === "serial" ? 0 : 1, dir: p.tracking === "serial" ? -1 : fixedDir ?? -1, batchId: bs[0]?.batch.id, serialIds: [] }]);
  };
  const patch = (i: number, x: Partial<Line>) => setLines(ls => ls.map((l, j) => (j === i ? { ...l, ...x } : l)));
  const pickReason = (r: MovementReason) => {
    setReason(r);
    const d = DIR[r];
    // "found" can't add serials: those come in through a purchase receipt
    setLines(ls => ls.filter(l => !(d === 1 && db.products.find(p => p.id === l.productId)?.tracking === "serial")).map(l => (d ? { ...l, dir: d } : l)));
  };

  const save = () => void saving(async () => {
    const adj = await act.adjust({
      branchId: branch, reason, note: note.trim() || undefined,
      lines: lines.map(l => {
        const p = db.products.find(x => x.id === l.productId)!;
        return p.tracking === "serial" ? { productId: l.productId, qty: -l.serialIds.length, serialIds: l.serialIds } : { productId: l.productId, qty: l.dir * l.qty, batchId: l.batchId };
      }),
    });
    toast(tr(`Adjustment ${adj.number} saved`, `সমন্বয় ${adj.number} সংরক্ষিত`));
    close();
  });

  return (
    <Sheet open={open} onClose={close} title={tr("New adjustment", "নতুন সমন্বয়")} width={520}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={close}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={!lines.length} onClick={save}>{tr("Save adjustment", "সমন্বয় সংরক্ষণ")}</Button></div>}>
      <div className="space-y-4">
        <BranchSelect label={tr("Branch", "শাখা")} value={branch} onChange={v => { setBranch(v); setLines([]); }} />
        <div className="space-y-1.5">
          <Select label={tr("Reason", "কারণ")} value={reason} onChange={v => pickReason(v as MovementReason)}
            options={(reasonsOn ? ADJUST_REASONS : (["correction"] as MovementReason[])).map(r => ({ value: r, label: tr(...REASON[r]) }))} />
          {!reasonsOn && <PlanNote>{tr("Reasons like damaged, lost or expired need the Adjustment reasons feature", "নষ্ট, হারানো, মেয়াদোত্তীর্ণ কারণের জন্য প্ল্যান আপগ্রেড দরকার")}</PlanNote>}
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-semibold text-neutral-800">{tr("Products", "পণ্য")}</span>
            <Button size="sm" variant="secondary" icon="plus" onClick={() => setPicking(true)}>{tr("Add product", "পণ্য যোগ")}</Button>
          </div>
          {!lines.length && <p className="rounded-xl border border-dashed border-neutral-200 p-5 text-center text-[13px] text-neutral-500">{tr("Add the products whose stock changed", "যেসব পণ্যের স্টক বদলেছে সেগুলো যোগ করুন")}</p>}
          {lines.map((l, i) => {
            const p = db.products.find(x => x.id === l.productId)!;
            const have = onHand(db, p.id, branch);
            const serials = db.serials.filter(s => s.productId === p.id && s.branchId === branch && s.status === "in_stock");
            const bs = p.tracking === "batch" ? db.batches.filter(b => b.productId === p.id && b.branchId === branch) : [];
            const left = (bid?: string) => batchesFor(db, p.id, branch).find(x => x.batch.id === bid)?.qty ?? 0;
            return (
              <div key={p.id} className="space-y-2.5 rounded-xl border border-neutral-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold text-black">{productName(db, p, bn)}</span><span className="block text-[12px] text-neutral-500">{tr("On hand", "হাতে আছে")}: {num(have)}</span></span>
                  <button aria-label={tr("Remove", "সরান")} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} className="p-1 text-neutral-400 hover:text-red-600"><Icon name="trash" size={15} /></button>
                </div>
                {p.tracking === "serial" ? (
                  <div className="space-y-1.5">
                    <p className="text-[12px] text-neutral-600">{tr("Tick the serials to write off", "যে সিরিয়ালগুলো বাদ দেবেন সেগুলো টিক দিন")} ({num(l.serialIds.length)})</p>
                    {!serials.length && <p className="text-[12px] text-red-600">{tr("No serials in stock at this branch", "এই শাখায় কোনো সিরিয়াল নেই")}</p>}
                    <div className="grid max-h-40 gap-1 overflow-y-auto sm:grid-cols-2">
                      {serials.map(s => (
                        <label key={s.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-[12.5px] hover:bg-neutral-50">
                          <input type="checkbox" checked={l.serialIds.includes(s.id)} onChange={e => patch(i, { serialIds: e.target.checked ? [...l.serialIds, s.id] : l.serialIds.filter(x => x !== s.id) })} />
                          <span className="font-mono">{s.serial}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {fixedDir ? <StatusBadge tone={l.dir < 0 ? "danger" : "success"}>{l.dir < 0 ? tr("Remove", "কমান") : tr("Add", "যোগ")}</StatusBadge>
                      : <SegmentedControl size="sm" value={l.dir < 0 ? "out" : "in"} onChange={v => patch(i, { dir: v === "out" ? -1 : 1 })} options={[{ value: "out", label: tr("Remove", "কমান") }, { value: "in", label: tr("Add", "যোগ") }]} />}
                    <PackQtyInput size="md" units={packUnits(p)} piece={unitName(db, p.unitId, bn)} value={l.qty} onChange={n => patch(i, { qty: n })} decimals={db.units.find(u => u.id === p.unitId)?.decimals ?? 0} min={0} max={l.dir < 0 && p.tracking === "batch" ? left(l.batchId) : undefined} label={tr("Quantity", "পরিমাণ")} />
                    {p.tracking === "batch" && (
                      <select aria-label={tr("Batch", "ব্যাচ")} value={l.batchId ?? ""} onChange={e => patch(i, { batchId: e.target.value || undefined })} className="h-10 min-w-0 flex-1 rounded-xl border border-neutral-200 bg-white px-2 text-[13px]">
                        <option value="">{tr("Pick a batch", "ব্যাচ বাছুন")}</option>
                        {bs.map(b => <option key={b.id} value={b.id}>{b.batchNo} · {tr("exp", "মেয়াদ")} {b.expiryDate.slice(0, 10)} · {num(left(b.id))}</option>)}
                      </select>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <Textarea label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={setNote} rows={2} />
      </div>
      <ProductPicker open={picking} onClose={() => setPicking(false)} onPick={add} branchId={branch} title={tr("Add product", "পণ্য যোগ")}
        filter={p => isStocked(p) && !(p.tracking === "serial" && fixedDir === 1)} />
    </Sheet>
  );
}
