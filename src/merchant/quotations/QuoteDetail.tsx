// One quotation: print, WhatsApp, the customer's answer, and "Make the sale" at the till.
import { useState } from "react";
import type { QuotationView } from "@devengine/contracts/quotations";
import { canEditQuote, canSellQuote, quoteCanMove } from "@devengine/core/quotes";
import { answerQuotation, pickQuoteProduct, said, useChallans, useQuotation } from "../../data/shop/useBooks";
import { sendToTill } from "../../data/shop/quoteTill";
import { useShop, useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useActor, useCan } from "../access";
import { Card, KV, Page, ProductPicker, branchLabel, printNode, useMerchantNav, useWritable } from "../kit";
import { waLink } from "../money/shared";
import { ChallanRows } from "./Challans";
import { QuoteBadge, QuotePaper } from "./shared";

export default function QuoteDetail({ id }: { id: string }) {
  const { tr } = useLocale(), { data, loading, error, reload } = useQuotation(id);
  if (!data) return <Page title={tr("Quotation", "কোটেশন")} back={{ label: tr("Quotations", "কোটেশন"), to: "quotations" }}>{loading ? <Skeleton className="h-80 w-full" /> : <ErrorState message={error} onRetry={reload} />}</Page>;
  return <Detail q={data} />;
}

function Detail({ q }: { q: QuotationView }) {
  const { tr, bn, money, date, num } = useLocale();
  const { go, branchOf, branchId, setBranch } = useMerchantNav();
  const t = useShopTenant(), settings = useShop(d => d.settings), can = useCan(), writable = useWritable(), toast = useToast(), confirm = useConfirm(), { member } = useActor();
  const [busy, setBusy] = useState(false), [picking, setPicking] = useState<number | null>(null);
  const challans = useChallans({ ...(q.sale && !q.sale.void ? { saleId: q.sale.id } : { quotationId: q.id }) });
  const create = writable && can("quotations.create", { write: true }), change = create && (can("quotations.edit", { write: true }) || q.by === member.name), sell = create && can("pos.create", { write: true });
  const branch = branchOf(q.branchId), freeText = q.lines.some(l => !l.productId);
  const act = async (fn: () => Promise<unknown>, done: string) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); toast(done); } catch (e) { toast(said(e), "error"); } finally { setBusy(false); }
  };
  const answer = (to: "sent" | "accepted" | "refused", done: string) => act(() => answerQuotation(t, q.id, to), done);
  const whatsapp = () => {
    const text = [tr("{s}: quotation {n}", "{s}: কোটেশন {n}", { s: bn ? settings.nameBn || settings.nameEn : settings.nameEn, n: q.number }), ...q.lines.map(l => `- ${l.name} × ${num(l.qty, Number.isInteger(l.qty) ? 0 : 3)}: ${money(l.total)}`), tr("Total {m}", "মোট {m}", { m: money(q.total) }), tr("Valid until {d}", "মেয়াদ {d}", { d: date(q.validUntil) }), ...(q.terms ? [q.terms] : []), settings.phone].join("\n");
    window.open(waLink(q.phone!, text), "_blank", "noopener");
    if (q.status === "draft" && create) void answer("sent", tr("Marked as sent", "পাঠানো হয়েছে হিসেবে চিহ্নিত"));
  };
  const makeSale = () => { if (branchId !== q.branchId) setBranch(q.branchId); sendToTill(q); go("pos"); };
  const refuse = async () => { if (await confirm({ title: tr("The customer said no?", "গ্রাহক না বলেছেন?"), confirmLabel: tr("Yes, refused", "হ্যাঁ, নেননি") })) await answer("refused", tr("Marked as refused", "প্রত্যাখ্যাত হিসেবে চিহ্নিত")); };
  return (
    <Page title={q.number} back={{ label: tr("Quotations", "কোটেশন"), to: "quotations" }} subtitle={<span className="inline-flex flex-wrap items-center gap-2">{date(q.createdAt, true)} · {branchLabel(branch, bn)} <QuoteBadge status={q.status} /></span>}
      actions={<>
        <Button variant="secondary" icon="printer" onClick={() => printNode(<QuotePaper q={q} settings={settings} branch={branchLabel(branch, false)} />, "A4", "12mm")}>{tr("Print or PDF", "প্রিন্ট বা PDF")}</Button>
        {q.phone && <Button variant="secondary" icon="chat" onClick={whatsapp}>WhatsApp</Button>}
        {create && <Button variant="secondary" icon="copy" onClick={() => go(`quotations/${q.id}/copy`)}>{tr("Copy", "কপি")}</Button>}
        {change && canEditQuote(q.status) && <Button variant="secondary" onClick={() => go(`quotations/${q.id}/edit`)}>{tr("Edit", "সম্পাদনা")}</Button>}
        {sell && canSellQuote(q.status) && <Button icon="shoppingCart" disabled={freeText} onClick={makeSale}>{tr("Make the sale", "বিক্রি করুন")}</Button>}
      </>}>
      {q.sale && !q.sale.void && <p className="rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-[13.5px]">{tr("Sold as", "বিক্রি হয়েছে")} <button type="button" onClick={() => go(`sales/${q.sale!.id}`)} className="font-mono font-semibold underline underline-offset-2">{q.sale.invoiceNo}</button></p>}
      {q.sale?.void && <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">{tr("Its sale {n} was cancelled, so it can be sold again.", "এর বিক্রি {n} বাতিল হয়েছে, তাই আবার বিক্রি করা যাবে।", { n: q.sale.invoiceNo })}</p>}
      {q.status === "expired" && <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">{tr("Its last day has passed. Edit it to give it a new date, or copy it.", "মেয়াদ শেষ। নতুন তারিখ দিতে সম্পাদনা করুন, বা কপি করুন।")}</p>}
      {freeText && sell && canSellQuote(q.status) && <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">{tr("Pick the product for each line written in own words. Then it can be sold; the quoted price stays.", "নিজের কথায় লেখা লাইনগুলোর পণ্য বাছুন। তারপর বিক্রি করা যাবে; কোটেশনের দাম একই থাকবে।")}</p>}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="space-y-4">
          <Card title={tr("Offer", "প্রস্তাব")} pad={false}>
            <ul className="divide-y divide-neutral-100">
              {q.lines.map(l => (
                <li key={l.pos} className="flex items-start justify-between gap-3 px-4 py-3 text-[13.5px] sm:px-5">
                  <div className="min-w-0"><div className="font-medium text-black">{l.name}</div><div className="text-[12.5px] text-neutral-500">{num(l.qty, Number.isInteger(l.qty) ? 0 : 3)} × {money(l.unitPrice)}{l.lineDiscount > 0 ? ` · ${tr("discount", "ছাড়")} ${money(l.lineDiscount)}` : ""}</div>
                    {!l.productId && create && !["converted", "refused"].includes(q.status) && <Button size="sm" variant="secondary" className="mt-1.5" onClick={() => setPicking(l.pos)}>{tr("Pick the product", "পণ্য বাছুন")}</Button>}</div>
                  <b className="shrink-0 tabular-nums">{money(l.total)}</b>
                </li>
              ))}
            </ul>
            <div className="space-y-1 border-t border-neutral-200 px-4 py-3 text-[13.5px] sm:px-5">
              <KV k={tr("Subtotal", "সাবটোটাল")} v={money(q.subtotal)} />{q.discountTotal > 0 && <KV k={tr("Discount", "ছাড়")} v={`−${money(q.discountTotal)}`} />}{q.sdTotal > 0 && <KV k={tr("Supplementary duty", "সম্পূরক শুল্ক")} v={money(q.sdTotal)} />}{q.vatTotal > 0 && <KV k={tr("VAT", "ভ্যাট")} v={money(q.vatTotal)} />}{q.rounding !== 0 && <KV k={tr("Rounding", "রাউন্ডিং")} v={money(q.rounding)} />}
              <div className="flex justify-between pt-1 text-[17px] font-bold"><span>{tr("Total", "মোট")}</span><span className="tabular-nums">{money(q.total)}</span></div>
            </div>
          </Card>
          {(q.terms || q.note) && <Card title={tr("Terms and note", "শর্ত ও নোট")}><p className="whitespace-pre-line text-[13.5px] text-neutral-700">{[q.terms, q.note].filter(Boolean).join("\n\n")}</p></Card>}
        </div>
        <div className="space-y-4">
          <Card title={tr("For", "কার জন্য")}>
            <div className="text-[13.5px]"><b className="text-black">{q.name}</b>{q.phone && <div className="text-neutral-600">{q.phone}</div>}{q.address && <div className="text-neutral-600">{q.address}</div>}</div>
            <div className="mt-3 space-y-1.5 text-[13px]"><KV k={tr("Valid until", "মেয়াদ")} v={date(q.validUntil)} /><KV k={tr("Written by", "লিখেছেন")} v={q.by} />{q.approvedBy && <KV k={tr("Approved by", "অনুমোদন")} v={q.approvedBy} />}</div>
            {create && (quoteCanMove(q.status, "accepted") || q.status === "draft") && (
              <div className="mt-3 flex flex-wrap gap-2 border-t border-neutral-100 pt-3">
                {q.status === "draft" && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void answer("sent", tr("Marked as sent", "পাঠানো হয়েছে হিসেবে চিহ্নিত"))}>{tr("I sent it", "পাঠিয়েছি")}</Button>}
                {quoteCanMove(q.status, "accepted") && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void answer("accepted", tr("Marked as accepted", "গৃহীত হিসেবে চিহ্নিত"))}>{tr("Customer said yes", "গ্রাহক রাজি")}</Button>}
                {quoteCanMove(q.status, "refused") && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void refuse()}>{tr("Customer said no", "গ্রাহক রাজি নন")}</Button>}
              </div>
            )}
          </Card>
          <Card title={tr("Delivery challans", "ডেলিভারি চালান")} actions={create && (q.status === "accepted" || q.status === "converted") ? <Button size="sm" variant="secondary" icon="plus" onClick={() => go(`quotations/challans/new/quotation/${q.id}`)}>{tr("New", "নতুন")}</Button> : undefined}>
            <ChallanRows of={challans} empty={q.status === "accepted" || q.status === "converted" ? tr("None yet.", "এখনো নেই।") : tr("Possible once the customer has accepted.", "গ্রাহক রাজি হলে করা যাবে।")} />
          </Card>
        </div>
      </div>
      <ProductPicker open={picking !== null} onClose={() => setPicking(null)} branchId={q.branchId} onPick={p => { const pos = picking!; void act(() => pickQuoteProduct(t, q.id, pos, p.id), tr("Product picked", "পণ্য বাছা হয়েছে")); }} />
    </Page>
  );
}
