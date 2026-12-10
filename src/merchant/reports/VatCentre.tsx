// VAT centre (docs/phase-D §6.3): the month's 9.1 summary, links to each Mushak register, debit notes and the
// rolling turnover monitor. The registers need reports.vat_mushak; the turnover monitor is on every plan.
import { useMemo, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { mockNow } from "../../data/mock/store";
import { errorText, useShopRun } from "../../data/shop/actions";
import { dayStart, DAY } from "../../data/shop/reports";
import { useShop } from "../../data/shop/store";
import { debitNoteTx, rollingTurnover, TURNOVER_TAX_PCT, VAT_REPORTS, VAT_THRESHOLDS, vatSummary } from "../../data/shop/vat";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { Card, KV, Page, useMerchantNav, useWritable } from "../kit";
import { TakaInput } from "../inventory/shared";
import { useNames } from "../money/shared";
import Icon from "../../ui/Icon";

const monthOf = (d: Date) => new Date(d.getTime() + 6 * 3600000).toISOString().slice(0, 7);
const shiftMonth = (m: string, by: number) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 15)); return d.toISOString().slice(0, 7); };

export default function VatCentre() {
  const { tr, bn, money, num, date } = useLocale();
  const { can } = useEntitlement();
  const { go, branchId } = useMerchantNav();
  const names = useNames();
  const writable = useWritable();
  const db = useShop(d => d);
  const now = mockNow();
  const [month, setMonth] = useState(() => shiftMonth(monthOf(now), -1));
  const [dnOpen, setDnOpen] = useState(false);
  const registers = can("reports.vat_mushak");
  const status = db.settings.vat.status;

  const s = useMemo(() => {
    const from = dayStart(`${month}-01`), to = dayStart(`${shiftMonth(month, 1)}-01`);
    return vatSummary(db, { from, to, branchId, now, names });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, month, branchId]);
  const t = useMemo(() => rollingTurnover(db, now), [db]); // eslint-disable-line react-hooks/exhaustive-deps
  const maxMonth = Math.max(1, ...t.months.map(m => m.total));

  return (
    <Page title={tr("VAT centre", "ভ্যাট কেন্দ্র")} back={{ label: tr("Reports", "রিপোর্ট"), to: "reports" }}
      subtitle={status === "vat" ? tr(`VAT registered · BIN ${db.settings.vat.bin ?? "—"}`, `ভ্যাট নিবন্ধিত · বিআইএন ${db.settings.vat.bin ?? "—"}`) : status === "turnover" ? tr(`Turnover tax (${TURNOVER_TAX_PCT}%)`, `টার্নওভার কর (${TURNOVER_TAX_PCT}%)`) : tr("Not registered for VAT", "ভ্যাট নিবন্ধিত নয়")}>

      <Card title={tr("Turnover monitor", "টার্নওভার মনিটর")} subtitle={tr("Rolling 12 months, sales less returns, with turnover brought from before DevEngine", "চলমান ১২ মাস, ফেরত বাদে বিক্রি")}
        actions={<Button size="sm" variant="ghost" onClick={() => go("reports/turnover")}>{tr("Details", "বিস্তারিত")}</Button>}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[26px] font-bold tabular-nums">{money(t.total, { decimals: 0 })}</div>
            <div className="text-[12.5px] text-neutral-500">{t.next ? tr(`${t.pctOfNext}% of ৳${t.next / 10000000} lakh`, `৳${num(t.next / 10000000)} লাখের ${num(t.pctOfNext)}%`) : tr("Above every threshold", "সব সীমার উপরে")}</div>
          </div>
          {t.near && status !== "vat" && <StatusBadge tone="warning">{tr("Near a threshold: talk to your accountant", "সীমার কাছাকাছি: হিসাবরক্ষকের সাথে কথা বলুন")}</StatusBadge>}
          {status === "none" && t.crossed.length > 0 && <StatusBadge tone="danger">{tr("Threshold crossed: register", "সীমা পেরিয়েছে: নিবন্ধন করুন")}</StatusBadge>}
        </div>
        <div className="relative mt-4 h-3 overflow-hidden rounded-full bg-neutral-100">
          <div className={`h-full rounded-full ${t.near || t.crossed.length ? "bg-amber-500" : "bg-cyan-600"}`} style={{ width: `${Math.min(100, (t.total / VAT_THRESHOLDS[1]) * 100)}%` }} />
          <span className="absolute inset-y-0 w-0.5 bg-black/60" style={{ left: `${(VAT_THRESHOLDS[0] / VAT_THRESHOLDS[1]) * 100}%` }} />
        </div>
        <div className="relative mt-1 h-4 text-[11px] text-neutral-500">
          <span className="absolute left-0">৳0</span>
          <span className="absolute -translate-x-1/2" style={{ left: `${(VAT_THRESHOLDS[0] / VAT_THRESHOLDS[1]) * 100}%` }}>{tr("৳30 lakh", "৩০ লাখ")}</span>
          <span className="absolute right-0">{tr("৳50 lakh", "৫০ লাখ")}</span>
        </div>
        <div className="mt-4 flex h-24 items-end gap-1">
          {t.months.map(m => (
            <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${m.month}: ${money(m.total, { decimals: 0 })}`}>
              <div className="w-full rounded-t bg-neutral-800" style={{ height: `${Math.max(2, (m.total / maxMonth) * 80)}px` }} />
              <span className="text-[9.5px] text-neutral-400">{m.month.slice(5)}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11.5px] text-neutral-500">{tr("Thresholds have not been checked against the current Finance Act. Confirm with an accountant before you rely on them.", "সীমাগুলো বর্তমান অর্থ আইনের সাথে যাচাই করা হয়নি। হিসাবরক্ষকের সাথে নিশ্চিত হোন।")}</p>
      </Card>

      {!registers ? <UpgradeCard feature="reports.vat_mushak" onUpgrade={() => go("subscription")} /> : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" icon="chevronLeft" aria-label={tr("Previous month", "আগের মাস")} onClick={() => setMonth(shiftMonth(month, -1))} />
            <input type="month" aria-label={tr("Month", "মাস")} value={month} max={monthOf(now)} onChange={e => e.target.value && setMonth(e.target.value)} className="h-9 rounded-xl border border-neutral-200 px-2.5 text-[13px]" />
            <Button size="sm" variant="secondary" icon="chevronRight" aria-label={tr("Next month", "পরের মাস")} disabled={month >= monthOf(now)} onClick={() => setMonth(shiftMonth(month, 1))} />
            <span className="text-[12.5px] text-neutral-500">{branchId === "all" ? tr("All branches", "সব শাখা") : names.branch(branchId)}</span>
          </div>
          <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
            <Card title={tr("Mushak-9.1 summary", "মূসক-৯.১ সারাংশ")} subtitle={tr(`Return due ${date(s.due)}`, `রিটার্ন জমার শেষ তারিখ ${date(s.due)}`)}>
              <div className="space-y-1.5 text-[13.5px]">
                <KV k={tr("Taxable sales (ex VAT)", "করযোগ্য বিক্রি (ভ্যাট ছাড়া)")} v={money(s.salesValue)} />
                <KV k={tr("Output VAT", "উৎপাদ কর")} v={money(s.output)} />
                {s.sd > 0 && <KV k={tr("Supplementary duty", "সম্পূরক শুল্ক")} v={money(s.sd)} />}
                <KV k={tr("Less: credit notes (returns)", "বাদ: ক্রেডিট নোট")} v={`− ${money(s.creditVat)}`} />
                <KV k={tr("Add: debit notes", "যোগ: ডেবিট নোট")} v={`+ ${money(s.debitVat)}`} />
                <KV k={tr("Less: creditable input VAT", "বাদ: রেয়াতযোগ্য উপকরণ কর")} v={`− ${money(s.eligible)}`} />
                {s.ineligible > 0 && <p className="text-[12px] text-amber-700">{tr(`${money(s.ineligible)} input VAT is not creditable (no supplier BIN, or ৳1 lakh+ paid in cash).`, `${money(s.ineligible)} উপকরণ কর রেয়াতযোগ্য নয় (বিআইএন নেই বা ১ লাখের বেশি নগদে)।`)}</p>}
                <div className="flex items-center justify-between border-t border-neutral-200 pt-2 text-[16px] font-bold">
                  <span>{s.net >= 0 ? tr("Net VAT payable", "নিট প্রদেয় ভ্যাট") : tr("Carry forward", "পরবর্তী মাসে")}</span>
                  <span className={`tabular-nums ${s.net > 0 ? "text-red-600" : "text-cyan-700"}`}>{money(Math.abs(s.net))}</span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => go("reports/vat-9.1")}>{tr("Open 9.1", "৯.১ খুলুন")}</Button>
                <Button size="sm" variant="secondary" icon="plus" disabled={!writable} onClick={() => setDnOpen(true)}>{tr("Debit note", "ডেবিট নোট")}</Button>
              </div>
            </Card>
            <Card title={tr("Registers", "রেজিস্টার")} pad={false}>
              <ul className="divide-y divide-neutral-100">
                {VAT_REPORTS.filter(r => r.key !== "turnover").map(r => (
                  <li key={r.key}>
                    <button type="button" onClick={() => go(`reports/${r.key}`)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-neutral-50">
                      <Icon name={r.icon} size={16} className="text-neutral-500" />
                      <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold">{bn ? r.bn : r.en}</span><span className="block truncate text-[12px] text-neutral-500">{bn ? r.descBn : r.descEn}</span></span>
                      <Icon name="chevronRight" size={14} className="text-neutral-400" />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <p className="text-[11.5px] text-neutral-500">{tr(`${num(s.sales.length)} invoices · ${num(s.grns.length)} goods receipts · ${num(s.rets.length)} returns · ${num(s.debit.length)} debit notes this month. File the return yourself on the NBR portal; DevEngine prepares the figures.`, `এই মাসে ${num(s.sales.length)} চালান · ${num(s.grns.length)} ক্রয় · ${num(s.rets.length)} ফেরত · ${num(s.debit.length)} ডেবিট নোট। এনবিআর পোর্টালে রিটার্ন নিজে জমা দিন।`)}</p>
        </>
      )}
      {dnOpen && <DebitNoteDialog onClose={() => setDnOpen(false)} />}
    </Page>
  );
}

function DebitNoteDialog({ onClose }: { onClose: () => void }) {
  const { tr, money } = useLocale();
  const run = useShopRun();
  const toast = useToast();
  const sales = useShop(d => d.sales);
  const [q, setQ] = useState("");
  const [saleId, setSaleId] = useState("");
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState("");
  const since = mockNow().getTime() - 90 * DAY;
  const found = q.trim().length < 2 ? [] : sales.filter(s => s.status !== "void" && new Date(s.createdAt).getTime() >= since && s.invoiceNo.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6);
  const sale = sales.find(s => s.id === saleId);
  const save = () => {
    try {
      run((d, ctx) => debitNoteTx(d, { saleId, amount, reason }, ctx).db);
      toast(tr("Debit note issued", "ডেবিট নোট ইস্যু হয়েছে"), "success");
      onClose();
    } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Dialog open onClose={onClose} title={tr("Issue a debit note (Mushak-6.8)", "ডেবিট নোট ইস্যু (মূসক-৬.৮)")}
      footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button disabled={!sale || amount <= 0 || reason.trim().length < 3} onClick={save}>{tr("Issue", "ইস্যু")}</Button></>}>
      <div className="space-y-3">
        <p className="text-[12.5px] text-neutral-500">{tr("Use a debit note when the price of an invoiced sale goes up. Enter the extra amount including VAT.", "চালানের পরে মূল্য বাড়লে ডেবিট নোট দিন। ভ্যাটসহ বাড়তি টাকা লিখুন।")}</p>
        {sale ? (
          <div className="flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2 text-[13px]"><span className="font-semibold">{sale.invoiceNo} · {money(sale.total)}</span><button type="button" className="text-[12px] font-semibold underline" onClick={() => setSaleId("")}>{tr("Change", "পরিবর্তন")}</button></div>
        ) : (
          <div>
            <TextInput label={tr("Invoice number", "চালান নম্বর")} value={q} onChange={e => setQ(e.target.value)} placeholder="INV-" />
            <ul className="mt-1.5 space-y-1">
              {found.map(s => <li key={s.id}><button type="button" onClick={() => setSaleId(s.id)} className="flex w-full justify-between rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-neutral-100"><span>{s.invoiceNo}</span><span className="tabular-nums">{money(s.total)}</span></button></li>)}
            </ul>
          </div>
        )}
        <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Extra amount (incl. VAT)", "বাড়তি টাকা (ভ্যাটসহ)")}</span><TakaInput className="w-44" paisa={amount} onChange={setAmount} label={tr("Amount", "টাকা")} /></label>
        <TextInput label={tr("Reason", "কারণ")} value={reason} onChange={e => setReason(e.target.value)} />
      </div>
    </Dialog>
  );
}
