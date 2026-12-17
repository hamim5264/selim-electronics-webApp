// A customer's khata: running-balance ledger (date, note, gave, got, balance). Entries are never edited:
// "delete" writes a reversal, shown struck through, with the reason in the audit log.
import { useState } from "react";
import { khataLedger } from "../../data/shop/ledger";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { Customer, KhataEntry, KhataRef } from "../../data/shop/types";
import { usePrivateImage } from "../../data/shop/useMoney";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { EmptyState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { ReasonDialog } from "../../workspace/kit";
import { useCan } from "../access";
import { printNode, useMerchantNav } from "../kit";
import { PrintDoc, docShop, pm } from "../inventory/shared";
import { methodLabel, useNames } from "../money/shared";

const REF: Record<KhataRef, [string, string]> = {
  sale: ["Credit sale", "বাকিতে বিক্রি"], return: ["Return", "ফেরত"], void: ["Sale voided", "বিক্রি বাতিল"], collection: ["Payment", "পরিশোধ"],
  manual: ["Entry", "এন্ট্রি"], payment_link: ["Paid by link", "লিংকে পরিশোধ"], opening: ["Opening balance", "শুরুর ব্যালান্স"],
};
const REVERSIBLE: KhataRef[] = ["manual", "collection", "payment_link", "opening"];

export function useEntryLabel() {
  const { tr, bn } = useLocale();
  const sales = useShop(d => d.sales);
  return (e: KhataEntry) => {
    const base = bn ? REF[e.refType][1] : REF[e.refType][0];
    const inv = e.refType === "sale" || e.refType === "void" ? sales.find(s => s.id === e.refId)?.invoiceNo : null;
    const parts = [e.reverses ? tr("Reversal", "বাতিল এন্ট্রি") : base, inv, e.method && e.kind === "got" ? methodLabel(e.method, bn) : null, e.trxId].filter(Boolean);
    return parts.join(" · ");
  };
}

export default function KhataLedger({ customer }: { customer: Customer }) {
  const { tr, bn, money, date } = useLocale();
  const actions = useMoneyActions();
  const [, saving] = useSaving();
  const toast = useToast();
  const mayReverse = useCan()("khata.reverse", { write: true });
  const names = useNames();
  const { go } = useMerchantNav();
  const khata = useShop(d => d.khata);
  const settings = useShop(d => d.settings);
  const label = useEntryLabel();
  const [rev, setRev] = useState<KhataEntry | null>(null);
  const [photo, setPhoto] = useState<KhataEntry | null>(null);
  const stored = usePrivateImage(photo && !photo.photo ? `/khata/${photo.id}/photo` : null);
  const picture = photo?.photo ?? stored.url;
  const rows = khataLedger({ khata }, customer.id).reverse();
  if (!rows.length) return <EmptyState icon="book" title={tr("No khata entries yet", "এখনো কোনো খাতা এন্ট্রি নেই")} body={tr("Tap Gave when you sell on credit, Got when they pay.", "বাকিতে দিলে 'দিলাম', টাকা পেলে 'পেলাম' চাপুন।")} />;

  const reverse = (reason: string) => {
    if (!rev) return;
    void saving(async () => { await actions.reverseKhata(rev, reason); toast(tr("Entry reversed", "এন্ট্রি বাতিল হয়েছে"), "success"); });
  };
  const print = () => {
    const asc = [...rows].reverse();
    printNode(<PrintDoc shop={docShop(settings, bn)} title={tr("Khata statement", "খাতা স্টেটমেন্ট")} subtitle={customer.nameEn}
      meta={[["Customer", customer.nameEn], ["Phone", customer.phone], ["Balance", pm(customer.due)], ["Entries", String(asc.length)]]}
      columns={[{ header: "Date" }, { header: "Details" }, { header: "Gave", right: true }, { header: "Got", right: true }, { header: "Balance", right: true }]}
      rows={asc.map(({ entry: e, balance }) => [e.at.slice(0, 10), `${label(e)}${e.note ? ` · ${e.note}` : ""}${e.reversedBy ? " (reversed)" : ""}`, e.kind === "gave" ? pm(e.amount) : "", e.kind === "got" ? pm(e.amount) : "", pm(balance)])}
      totals={["", "Total", pm(asc.filter(r => r.entry.kind === "gave").reduce((t, r) => t + r.entry.amount, 0)), pm(asc.filter(r => r.entry.kind === "got").reduce((t, r) => t + r.entry.amount, 0)), pm(customer.due)]}
      signatures={["Customer", "Shop"]} />, "A4", "12mm");
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button size="sm" variant="secondary" icon="printer" onClick={print}>{tr("Print statement", "স্টেটমেন্ট প্রিন্ট")}</Button></div>
      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500 sm:grid-cols-[1fr_7rem_7rem_8rem]">
          <span>{tr("Entry", "এন্ট্রি")}</span>
          <span className="hidden text-right sm:block">{tr("Gave", "দিলাম")}</span>
          <span className="hidden text-right sm:block">{tr("Got", "পেলাম")}</span>
          <span className="text-right sm:hidden">{tr("Amount", "পরিমাণ")}</span>
          <span className="text-right">{tr("Balance", "ব্যালান্স")}</span>
        </div>
        <ul>
          {rows.map(({ entry: e, balance }) => {
            const struck = !!e.reversedBy;
            const canRev = mayReverse && !e.reversedBy && !e.reverses && REVERSIBLE.includes(e.refType);
            const amt = <span className={`font-semibold tabular-nums ${e.kind === "gave" ? "text-red-600" : "text-cyan-700"}`}>{money(e.amount)}</span>;
            return (
              <li key={e.id} className={`grid grid-cols-[1fr_auto_auto] items-center gap-x-3 border-b border-neutral-100 px-4 py-3 last:border-0 sm:grid-cols-[1fr_7rem_7rem_8rem] ${struck ? "bg-neutral-50/70" : ""}`}>
                <div className={`min-w-0 ${struck ? "opacity-60" : ""}`}>
                  <div className={`flex flex-wrap items-center gap-x-2 text-[13.5px] font-semibold text-black ${struck ? "line-through" : ""}`}>
                    {label(e)}
                    {(e.photo || e.hasPhoto) && <button onClick={() => setPhoto(e)} aria-label={tr("Photo", "ছবি")} className="text-neutral-500 hover:text-black"><Icon name="eye" size={14} /></button>}
                  </div>
                  <div className="truncate text-[12px] text-neutral-500">
                    {date(e.at, true)}{e.note ? ` · ${e.note}` : ""}{e.reason ? ` · ${tr("reason", "কারণ")}: ${e.reason}` : ""}{e.by && e.by !== "customer" ? ` · ${names.staff(e.by)}` : ""}
                  </div>
                  <div className="mt-1 flex gap-1.5">
                    {(e.refType === "sale" || e.refType === "void") && e.refId && <button onClick={() => go(`sales/${e.refId}`)} className="text-[12px] font-semibold text-neutral-600 hover:text-black">{tr("Open invoice", "ইনভয়েস খুলুন")} →</button>}
                    {canRev && <button onClick={() => setRev(e)} className="text-[12px] font-semibold text-red-600 hover:text-red-700">{tr("Delete (reverse)", "মুছুন (বাতিল)")}</button>}
                  </div>
                </div>
                <span className="hidden text-right sm:block">{e.kind === "gave" ? amt : ""}</span>
                <span className="hidden text-right sm:block">{e.kind === "got" ? amt : ""}</span>
                <span className="text-right sm:hidden">{e.kind === "gave" ? "−" : "+"}{amt}</span>
                <span className={`text-right text-[13px] font-semibold tabular-nums ${balance > 0 ? "text-black" : "text-cyan-700"}`}>{money(Math.abs(balance))}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <ReasonDialog open={!!rev} onClose={() => setRev(null)} minLength={3} danger title={tr("Delete this entry?", "এই এন্ট্রি মুছবেন?")} confirmLabel={tr("Reverse entry", "বাতিল এন্ট্রি")}
        body={rev ? tr(`A reversal of ${money(rev.amount)} is added and the original stays in the history, struck through.`, `${money(rev.amount)}-এর একটি বাতিল এন্ট্রি যোগ হবে; মূল এন্ট্রি কাটা দাগসহ ইতিহাসে থাকবে।`) : null} onConfirm={reverse} />
      <Dialog open={!!photo} onClose={() => setPhoto(null)} title={tr("Photo", "ছবি")} size="lg">{picture ? <img src={picture} alt="" className="w-full rounded-xl" /> : stored.error ? <p role="alert" className="text-[13px] text-red-600">{stored.error}</p> : <Skeleton className="h-48 w-full" />}</Dialog>
    </div>
  );
}
