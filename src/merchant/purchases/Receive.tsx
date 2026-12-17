// Goods receipt (GRN): against an order or without one. Per line qty and cost, serials (one per line),
// batch number + expiry, landed charges spread by value. Partial receiving needs purchases.partial_receive.
import { useMemo, useState } from "react";
import { useSaving, useShopActions } from "../../data/shop/shopActions";
import { landedCosts } from "@devengine/core/packs";
import { useShop } from "../../data/shop/store";
import type { Product, VatInvoice } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, KV, Page, PlanNote, ProductPicker, Textarea, branchLabel, printNode, productName, useMerchantNav, useWritable } from "../kit";
import { BranchSelect, PrintDoc, TakaInput, docShop, isStocked, pm, pn } from "../inventory/shared";
import { dhakaToday } from "../money/shared";
import { BuyFields, buyBody, firstRow, leftOf, rowAmount, savedAmount, unitOf, type BuyRow } from "./BuyLine";
import { SupplierField } from "./SupplierField";
import { VatInvoiceCard, VatInvoiceFields, emptyVatInvoice, vatInvoiceOk } from "./VatInvoice";

type RLine = BuyRow & { productId: string; max?: number; serials: string; batchNo: string; expiry: string; mfg: string };
const splitSerials = (s: string) => s.split(/[\n,]+/).map(x => x.trim()).filter(Boolean);

export function Receive({ poId }: { poId?: string }) {
  const { tr, bn, money, num } = useLocale();
  const { go, activeBranch, branchOf } = useMerchantNav();
  const { can } = useEntitlement();
  const db = useShop(d => d);
  const act = useShopActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const writable = useWritable();
  const po = poId ? db.purchaseOrders.find(x => x.id === poId) : undefined;
  const partialOk = can("purchases.partial_receive");
  const [supplierId, setSupplierId] = useState(po?.supplierId ?? "");
  const [branch, setBranch] = useState(po?.branchId ?? activeBranch.id);
  const [lines, setLines] = useState<RLine[]>(() => (po?.lines ?? []).filter(l => l.qty > l.receivedQty).map(l => {
    const left = leftOf(l);
    return { ...left, productId: l.productId, max: left.qty, serials: "", batchNo: "", expiry: "", mfg: "" };
  }));
  const [charges, setCharges] = useState<{ label: string; amount: number }[]>([{ label: tr("Transport", "পরিবহন"), amount: 0 }]);
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);
  const [vatInvoice, setVatInvoice] = useState<VatInvoice | null>(null);

  const chargeTotal = charges.reduce((s, c) => s + c.amount, 0);
  const landed = useMemo(() => landedCosts(lines, chargeTotal), [lines, chargeTotal]);
  const goods = lines.reduce((s, l) => s + rowAmount(l), 0);
  const partial = !!po && lines.some(l => l.max !== undefined && l.qty < l.max);
  const blocked = partial && !partialOk;
  const patch = (i: number, x: Partial<RLine>) => setLines(ls => ls.map((l, j) => (j === i ? { ...l, ...x } : l)));
  const add = (p: Product) => setLines(ls => (ls.some(l => l.productId === p.id) ? ls : [...ls, { ...(p.tracking === "serial" ? { qty: 0, cost: p.cost } : firstRow(p, 1)), productId: p.id, serials: "", batchNo: "", expiry: "", mfg: "" }]));

  if (poId && !po) return <Page title={tr("Order not found", "অর্ডার পাওয়া যায়নি")} back={{ label: tr("Purchases", "ক্রয়"), to: "purchases" }}><EmptyState title={tr("This order doesn't exist", "এই অর্ডার নেই")} /></Page>;
  if (po && !["ordered", "partially_received"].includes(po.status)) {
    return <Page title={po.number} back={{ label: po.number, to: `purchases/${po.id}` }}><EmptyState title={po.status === "draft" ? tr("Mark the order as ordered first", "আগে অর্ডারটি অর্ডার করা হিসেবে চিহ্নিত করুন") : tr("Nothing left to receive on this order", "এই অর্ডারে গ্রহণের কিছু বাকি নেই")} /></Page>;
  }

  const submit = () => void saving(async () => {
    const grn = await act.receiveGoods({
      poId: po?.id ?? null, supplierId, branchId: branch, note: note.trim() || undefined, allowPartial: partialOk, vatInvoice: vatInvoice && { ...vatInvoice, no: vatInvoice.no.trim() },
      charges: charges.filter(c => c.amount > 0).map(c => ({ label: c.label.trim() || "Charges", amount: c.amount })),
      lines: lines.map(l => {
        const p = db.products.find(x => x.id === l.productId)!;
        return {
          productId: l.productId, ...buyBody(l),
          ...(p.tracking === "serial" ? { serials: splitSerials(l.serials) } : {}),
          ...(p.tracking === "batch" ? { batchNo: l.batchNo.trim(), expiryDate: l.expiry ? new Date(l.expiry).toISOString() : undefined, mfgDate: l.mfg ? new Date(l.mfg).toISOString() : undefined } : {}),
        };
      }),
    });
    toast(tr(`${grn.number} received: stock updated`, `${grn.number} গৃহীত: স্টক হালনাগাদ হয়েছে`));
    go(`purchases/grns/${grn.id}`);
  });

  return (
    <Page title={po ? tr(`Receive ${po.number}`, `${po.number} গ্রহণ`) : tr("Receive without order", "অর্ডার ছাড়া গ্রহণ")}
      subtitle={po ? `${db.suppliers.find(s => s.id === po.supplierId)?.name ?? ""} · ${branchLabel(branchOf(po.branchId), bn)}` : tr("For goods that arrived without a purchase order", "ক্রয় অর্ডার ছাড়া আসা পণ্যের জন্য")}
      back={{ label: po ? po.number : tr("Purchases", "ক্রয়"), to: po ? `purchases/${po.id}` : "purchases" }} wide={false}>
      {!po && (
        <Card>
          <div className="grid gap-3 sm:grid-cols-2">
            <SupplierField value={supplierId} onChange={setSupplierId} />
            <BranchSelect label={tr("Receive at", "গ্রহণের শাখা")} value={branch} onChange={setBranch} />
          </div>
        </Card>
      )}
      <Card title={tr("What arrived", "যা এসেছে")} actions={!po ? <Button size="sm" variant="secondary" icon="plus" onClick={() => setPicking(true)}>{tr("Add product", "পণ্য যোগ")}</Button> : undefined}>
        {!lines.length && <p className="rounded-xl border border-dashed border-neutral-200 p-6 text-center text-[13px] text-neutral-500">{tr("Add the products that arrived", "যে পণ্যগুলো এসেছে সেগুলো যোগ করুন")}</p>}
        <ul className="divide-y divide-neutral-100">
          {lines.map((l, i) => {
            const p = db.products.find(x => x.id === l.productId)!;
            const sns = splitSerials(l.serials);
            return (
              <li key={l.productId} className="space-y-2.5 py-3.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold text-black">{productName(db, p, bn)}</span><span className="block text-[12px] text-neutral-500">{p.sku}{l.max !== undefined ? ` · ${num(l.max)} ${tr("still to come", "আসা বাকি")}` : ""}</span></span>
                  {!po && <button aria-label={tr("Remove", "সরান")} onClick={() => setLines(ls => ls.filter((_, j) => j !== i))} className="p-1 text-neutral-400 hover:text-red-600"><Icon name="trash" size={15} /></button>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {p.tracking === "serial"
                    ? <><span className="inline-flex h-10 items-center rounded-xl bg-neutral-100 px-3 text-[13px] font-semibold tabular-nums">{tr("Qty", "পরিমাণ")} {num(l.qty)}</span>
                      <TakaInput paisa={l.cost} onChange={c => patch(i, { cost: c })} label={tr("Unit cost", "একক খরচ")} className="w-32" /></>
                    : <BuyFields row={l} product={p} max={l.max} onChange={r => patch(i, r)} />}
                  <span className="ml-auto text-right text-[12.5px] text-neutral-500">
                    <span className="block font-semibold text-black tabular-nums">{money(rowAmount(l))}</span>
                    {chargeTotal > 0 && l.qty > 0 && <span className="block">{tr("Landed", "আনুষঙ্গিকসহ")} {money(landed[i] ?? l.cost)}/{tr("unit", "একক")}</span>}
                  </span>
                </div>
                {p.tracking === "serial" && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-semibold text-neutral-800">{tr("Serial / IMEI numbers, one per line", "সিরিয়াল / IMEI, প্রতি লাইনে একটি")}</span>
                      <span className={`tabular-nums font-semibold ${l.max !== undefined && sns.length > l.max ? "text-red-600" : "text-neutral-600"}`}>{num(sns.length)}{l.max !== undefined ? ` / ${num(l.max)}` : ""}</span>
                    </div>
                    <textarea aria-label={tr("Serial numbers", "সিরিয়াল নম্বর")} rows={Math.min(6, Math.max(2, sns.length + 1))} value={l.serials}
                      onChange={e => { const v = e.target.value; patch(i, { serials: v, qty: splitSerials(v).length }); }}
                      placeholder={tr("Scan or type each IMEI", "প্রতিটি IMEI স্ক্যান বা টাইপ করুন")}
                      className="w-full rounded-xl border border-neutral-200 px-3 py-2 font-mono text-[13px] focus:border-black focus:outline-none" />
                    {new Set(sns).size !== sns.length && <p className="text-[12px] text-red-600">{tr("A serial is repeated", "একটি সিরিয়াল একাধিকবার আছে")}</p>}
                  </div>
                )}
                {p.tracking === "batch" && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <TextInput label={tr("Batch no.", "ব্যাচ নম্বর")} value={l.batchNo} onChange={e => patch(i, { batchNo: e.target.value })} />
                    <TextInput label={tr("Expiry date", "মেয়াদ শেষ")} type="date" value={l.expiry} onChange={e => patch(i, { expiry: e.target.value })} />
                    <TextInput label={tr("Made on (optional)", "উৎপাদন (ঐচ্ছিক)")} type="date" value={l.mfg} onChange={e => patch(i, { mfg: e.target.value })} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
      <Card title={tr("Landed charges", "আনুষঙ্গিক খরচ")} subtitle={tr("Transport, labour, customs: spread over the goods by value and added to their cost", "পরিবহন, শ্রমিক, শুল্ক: মূল্য অনুযায়ী পণ্যের খরচে যোগ হয়")}
        actions={<Button size="sm" variant="ghost" icon="plus" onClick={() => setCharges(c => [...c, { label: "", amount: 0 }])}>{tr("Add charge", "খরচ যোগ")}</Button>}>
        <div className="space-y-2">
          {charges.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <input aria-label={tr("Charge name", "খরচের নাম")} value={c.label} placeholder={tr("e.g. Labour", "যেমন: শ্রমিক")} onChange={e => setCharges(cs => cs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} className="h-10 min-w-0 flex-1 rounded-xl border border-neutral-200 px-3 text-[13.5px] focus:border-black focus:outline-none" />
              <TakaInput paisa={c.amount} onChange={a => setCharges(cs => cs.map((x, j) => (j === i ? { ...x, amount: a } : x)))} label={tr("Charge amount", "খরচের পরিমাণ")} className="w-32" />
              <button aria-label={tr("Remove", "সরান")} onClick={() => setCharges(cs => cs.filter((_, j) => j !== i))} className="p-1 text-neutral-400 hover:text-red-600"><Icon name="x" size={15} /></button>
            </div>
          ))}
        </div>
      </Card>
      {db.settings.vat.status === "vat" && (
        <Card title={tr("Supplier's VAT invoice (Mushak-6.3)", "সরবরাহকারীর কর চালান (মূসক-৬.৩)")} subtitle={tr("Needed to deduct the VAT you pay on these goods. You can add it later too.", "এই পণ্যের ভ্যাট রেয়াত নিতে লাগবে। পরেও যোগ করা যায়।")}
          actions={<Button size="sm" variant="ghost" icon={vatInvoice ? "x" : "plus"} onClick={() => setVatInvoice(v => (v ? null : emptyVatInvoice(dhakaToday(new Date()))))}>{vatInvoice ? tr("Remove", "সরান") : tr("Add invoice", "চালান যোগ")}</Button>}>
          {vatInvoice ? <VatInvoiceFields value={vatInvoice} onChange={setVatInvoice} goods={goods} /> : <p className="text-[13px] text-neutral-500">{tr("No invoice added", "চালান যোগ করা হয়নি")}</p>}
        </Card>
      )}
      <Card><Textarea label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} onChange={setNote} rows={2} placeholder={tr("Supplier invoice number, condition…", "সরবরাহকারীর ইনভয়েস নম্বর, অবস্থা…")} /></Card>
      <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4">
        <div className="flex justify-between text-[13.5px]"><span className="text-neutral-500">{tr("Goods", "পণ্য")}</span><span className="tabular-nums">{money(goods)}</span></div>
        <div className="flex justify-between text-[13.5px]"><span className="text-neutral-500">{tr("Charges", "আনুষঙ্গিক")}</span><span className="tabular-nums">{money(chargeTotal)}</span></div>
        <div className="flex justify-between border-t border-neutral-100 pt-2 text-[16px] font-bold"><span>{tr("Added to supplier payable", "সরবরাহকারীর পাওনায় যোগ হবে")}</span><span className="tabular-nums">{money(goods + chargeTotal)}</span></div>
        {partial && (partialOk
          ? <p className="text-[12.5px] text-amber-700">{tr("Part of the order is still to come. The order stays open for the rest.", "অর্ডারের কিছু অংশ আসা বাকি। বাকিটার জন্য অর্ডার খোলা থাকবে।")}</p>
          : <PlanNote>{tr("Partial receiving isn't on your plan: receive the full order", "আংশিক গ্রহণ আপনার প্ল্যানে নেই: পুরো অর্ডার গ্রহণ করুন")}</PlanNote>)}
        <div className="flex justify-end"><Button size="lg" icon="check" loading={busy} disabled={!writable || blocked || !lines.some(l => l.qty > 0) || !supplierId || (!!vatInvoice && !vatInvoiceOk(vatInvoice, goods))} onClick={submit}>{tr("Receive & update stock", "গ্রহণ ও স্টক হালনাগাদ")}</Button></div>
      </div>
      <ProductPicker open={picking} onClose={() => setPicking(false)} onPick={add} branchId={branch} filter={isStocked} />
    </Page>
  );
}

// ── GRN detail ──────────────────────────────────────────────────────────────────
export function GrnDetail({ id }: { id: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const { go, branchOf } = useMerchantNav();
  const db = useShop(d => d);
  const g = db.grns.find(x => x.id === id);
  if (!g) return <Page title={tr("Receipt not found", "রসিদ পাওয়া যায়নি")} back={{ label: tr("Purchases", "ক্রয়"), to: "purchases" }}><EmptyState title={tr("This goods receipt doesn't exist", "এই গ্রহণ রসিদ নেই")} /></Page>;
  const supplier = db.suppliers.find(s => s.id === g.supplierId);
  const po = g.poId ? db.purchaseOrders.find(x => x.id === g.poId) : undefined;
  const branch = branchOf(g.branchId);
  const detail = (l: (typeof g.lines)[number]) => (l.serials?.length ? l.serials.join(", ") : l.batchNo ? `Batch ${l.batchNo} · exp ${l.expiryDate?.slice(0, 10) ?? ""}` : "");

  const print = () => printNode(
    <PrintDoc shop={docShop(db.settings)} title="Goods received note" subtitle={g.number}
      meta={[["Supplier", supplier?.name ?? ""], ["Purchase order", po?.number ?? "—"], ["Received at", branch?.nameEn ?? ""], ["Received", date(g.at, true)], ["Received by", g.by], ["Supplier phone", supplier?.phone ?? ""]]}
      columns={[{ header: "#" }, { header: "Product" }, { header: "Serials / batch" }, { header: "Qty", right: true }, { header: "Unit cost", right: true }, { header: "Landed", right: true }, { header: "Amount", right: true }]}
      rows={[
        ...g.lines.map((l, i) => [i + 1, productName(db, db.products.find(p => p.id === l.productId)), detail(l), l.pack ? `${pn(l.pack.qty)} ${unitOf(db, l, false)} (${pn(l.qty)})` : pn(l.qty), pm(l.pack?.cost ?? l.cost), pm(l.landedCost), pm(savedAmount(l))]),
        ...g.charges.map(c => ["", c.label, "", "", "", "", pm(c.amount)]),
      ]}
      totals={["", "Total", "", pn(g.lines.reduce((s, l) => s + l.qty, 0)), "", "", pm(g.total)]}
      notes={g.note} signatures={["Delivered by", "Checked by", "Received by"]} />, "A4", "12mm");

  return (
    <Page title={g.number} subtitle={`${supplier?.name ?? ""} · ${date(g.at, true)}`} back={po ? { label: po.number, to: `purchases/${po.id}` } : { label: tr("Purchases", "ক্রয়"), to: "purchases" }} wide={false}
      actions={<>
        <Button variant="secondary" icon="printer" onClick={print}>{tr("Print GRN", "GRN প্রিন্ট")}</Button>
        <Button icon="barcode" onClick={() => go(`products/labels/grn/${g.id}`)}>{tr("Print labels", "লেবেল প্রিন্ট")}</Button>
      </>}>
      <Card>
        <div className="grid gap-x-8 sm:grid-cols-2">
          <KV k={tr("Supplier", "সরবরাহকারী")} v={supplier?.name ?? "—"} />
          <KV k={tr("Purchase order", "ক্রয় অর্ডার")} v={po ? <button onClick={() => go(`purchases/${po.id}`)} className="font-mono underline underline-offset-2">{po.number}</button> : tr("Without order", "অর্ডার ছাড়া")} />
          <KV k={tr("Received at", "গ্রহণের শাখা")} v={branchLabel(branch, bn)} />
          <KV k={tr("Received by", "গ্রহণ করেছেন")} v={g.by} />
        </div>
        {g.note && <p className="mt-2 rounded-lg bg-neutral-50 px-3 py-2 text-[13px] text-neutral-700">{g.note}</p>}
      </Card>
      {(db.settings.vat.status === "vat" || g.vatInvoice) && <VatInvoiceCard grn={g} />}
      <Card title={tr("Products", "পণ্য")} pad={false}>
        <ul className="divide-y divide-neutral-100">
          {g.lines.map((l, i) => (
            <li key={i} className="space-y-1 px-4 py-3 sm:px-5">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0"><span className="block text-[13.5px] font-semibold text-black">{productName(db, db.products.find(p => p.id === l.productId), bn)}</span>
                  <span className="block text-[12px] text-neutral-500">{l.pack ? `${num(l.pack.qty)} ${unitOf(db, l, bn)} (${num(l.qty)}) × ${money(l.pack.cost)}` : `${num(l.qty)} × ${money(l.cost)}`}{l.landedCost !== l.cost ? ` · ${tr("landed", "আনুষঙ্গিকসহ")} ${money(l.landedCost)}` : ""}</span></span>
                <span className="shrink-0 text-[13.5px] font-semibold tabular-nums">{money(savedAmount(l))}</span>
              </div>
              {l.batchNo && <p className="text-[12px] text-neutral-600">{tr("Batch", "ব্যাচ")} <span className="font-mono">{l.batchNo}</span> · {tr("expires", "মেয়াদ")} {l.expiryDate ? date(l.expiryDate) : "—"}{l.mfgDate ? ` · ${tr("made", "উৎপাদন")} ${date(l.mfgDate)}` : ""}</p>}
              {!!l.serials?.length && <div className="flex flex-wrap gap-1">{l.serials.map(s => <span key={s} className="rounded-md bg-neutral-100 px-1.5 py-0.5 font-mono text-[11.5px]">{s}</span>)}</div>}
            </li>
          ))}
        </ul>
        <div className="space-y-1 border-t border-neutral-100 px-4 py-3 text-[13.5px] sm:px-5">
          {g.charges.map(c => <div key={c.label} className="flex justify-between text-neutral-600"><span>{c.label}</span><span className="tabular-nums">{money(c.amount)}</span></div>)}
          <div className="flex justify-between pt-1 text-[15px] font-bold"><span>{tr("Total", "মোট")}</span><span className="tabular-nums">{money(g.total)}</span></div>
        </div>
      </Card>
    </Page>
  );
}
