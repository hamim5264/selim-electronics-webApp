// VAT centre (docs/phase-D §6.3): the month's 9.1 summary, links to each Mushak register, debit notes and the
// rolling turnover monitor. The registers need reports.vat_mushak; the turnover monitor is on every plan.
import { useState } from "react";
import { VAT_RULES, debitVat, type Turnover } from "@devengine/core/vat";
import type { TurnoverView } from "@devengine/contracts/reports";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { mockNow } from "../../data/mock/store";
import { errorText } from "../../data/shop/actions";
import { shopConnected } from "../../data/shop/connected";
import { dhakaDay, DAY, REPORTS } from "../../data/shop/reports";
import { useShop, useShopTenant } from "../../data/shop/store";
import { fetchMushakDoc, issueDebitNote, saveTurnoverBefore, useTurnover, useVatMonth } from "../../data/shop/useReports";
import { useServerSales } from "../../data/shop/useSales";
import type { Sale } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import { Dialog } from "../../ui/Sheet";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan, useRoleAllows } from "../access";
import { Card, KV, Page, useMerchantNav, useWritable } from "../kit";
import { TakaInput } from "../inventory/shared";
import { useNames } from "../money/shared";
import Icon from "../../ui/Icon";
import { printMushakDoc } from "./Mushak";

const monthOf = (d: Date) => new Date(d.getTime() + 6 * 3600000).toISOString().slice(0, 7);
const shiftMonth = (m: string, by: number) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + by, 15)); return d.toISOString().slice(0, 7); };

const lakh = (paisa: number) => paisa / 10_000_000;

export default function VatCentre() {
  const { tr, bn, money, num, date } = useLocale();
  const { can } = useEntitlement();
  const { go, branchId } = useMerchantNav();
  const names = useNames();
  const writable = useWritable();
  const seesBooks = useRoleAllows()("reports.profit.view");
  const vat = useShop(d => d.settings.vat);
  const now = mockNow();
  const [month, setMonth] = useState(() => shiftMonth(monthOf(now), -1));
  const [dialog, setDialog] = useState<"debit" | "before" | null>(null);
  const registers = can("reports.vat_mushak");
  const turnover = useTurnover(can("reports.basic"));
  const { data: s, loading, error, reload } = useVatMonth(month, { branchId, names }, registers);

  return (
    <Page title={tr("VAT centre", "ভ্যাট কেন্দ্র")} back={{ label: tr("Reports", "রিপোর্ট"), to: "reports" }}
      subtitle={vat.status === "vat" ? tr(`VAT registered · BIN ${vat.bin ?? "—"}`, `ভ্যাট নিবন্ধিত · বিআইএন ${vat.bin ?? "—"}`) : vat.status === "turnover" ? tr(`Turnover tax (${VAT_RULES.turnoverTaxPct}%)`, `টার্নওভার কর (${num(VAT_RULES.turnoverTaxPct)}%)`) : tr("Not registered for VAT", "ভ্যাট নিবন্ধিত নয়")}>

      {turnover.data ? <TurnoverCard view={turnover.data} onBefore={writable ? () => setDialog("before") : undefined} />
        : turnover.loading ? <Skeleton className="h-56 w-full" /> : <ErrorState message={turnover.error} onRetry={turnover.reload} />}

      {!registers ? <UpgradeCard feature="reports.vat_mushak" onUpgrade={() => go("billing")} /> : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" icon="chevronLeft" aria-label={tr("Previous month", "আগের মাস")} onClick={() => setMonth(shiftMonth(month, -1))} />
            <input type="month" aria-label={tr("Month", "মাস")} value={month} max={monthOf(now)} onChange={e => /^20\d{2}-\d{2}$/.test(e.target.value) && setMonth(e.target.value)} className="h-9 rounded-xl border border-neutral-200 px-2.5 text-[13px]" />
            <Button size="sm" variant="secondary" icon="chevronRight" aria-label={tr("Next month", "পরের মাস")} disabled={month >= monthOf(now)} onClick={() => setMonth(shiftMonth(month, 1))} />
            <span className="text-[12.5px] text-neutral-500">{branchId === "all" ? tr("All branches", "সব শাখা") : names.branch(branchId)}</span>
          </div>
          <div className="grid items-start gap-3 lg:grid-cols-[1.2fr_1fr]">
            {!s ? (loading ? <Skeleton className="h-64 w-full" /> : <ErrorState message={error} onRetry={reload} />)
              : vat.status === "none" ? <EmptyState icon="receipt" title={tr("No VAT return to file", "ভ্যাট রিটার্ন জমা দিতে হবে না")} body={tr("This shop is set as not registered. When you register or enlist, change it in Settings, Business.", "দোকানটি অনিবন্ধিত হিসেবে আছে। নিবন্ধন করলে সেটিংসে বদলে নিন।")} />
              : (
              <Card title={vat.status === "vat" ? tr("Mushak-9.1 summary", "মূসক-৯.১ সারাংশ") : tr("Mushak-9.2 summary", "মূসক-৯.২ সারাংশ")} subtitle={tr(`Return due ${date(s.due)}, or the next working day after a holiday`, `রিটার্ন জমার শেষ তারিখ ${date(s.due)}, ছুটি হলে পরের কার্যদিবস`)}>
                <div className={`space-y-1.5 text-[13.5px] ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
                  <KV k={tr("Sales without VAT", "বিক্রি (ভ্যাট ছাড়া)")} v={money(s.salesValue)} />
                  {vat.status === "turnover" ? (
                    <Total label={tr(`Turnover tax (${VAT_RULES.turnoverTaxPct}% of sales, after notes)`, `টার্নওভার কর (নোট সমন্বয়ের পর বিক্রির ${num(VAT_RULES.turnoverTaxPct)}%)`)} value={money(s.turnoverTax)} owed={s.turnoverTax > 0} />
                  ) : (
                    <>
                      <KV k={tr("VAT on sales", "উৎপাদ কর")} v={money(s.output)} />
                      {s.sd > 0 && <KV k={tr("Supplementary duty", "সম্পূরক শুল্ক")} v={money(s.sd)} />}
                      <KV k={tr("Less: credit notes (returns)", "বাদ: ক্রেডিট নোট")} v={`− ${money(s.credit)}`} />
                      <KV k={tr("Add: debit notes", "যোগ: ডেবিট নোট")} v={`+ ${money(s.debit)}`} />
                      <KV k={tr("Less: input VAT credit", "বাদ: উপকরণ কর রেয়াত")} v={`− ${money(s.creditable)}`} />
                      {s.input > s.creditable && <p className="text-[12px] text-amber-700">{tr(`${money(s.input - s.creditable)} of the VAT you paid suppliers can't be deducted. The 9.1 report says why.`, `সরবরাহকারীকে দেওয়া ${money(s.input - s.creditable)} ভ্যাট রেয়াতযোগ্য নয়। কারণ ৯.১ রিপোর্টে আছে।`)}</p>}
                      <Total label={s.net >= 0 ? tr("VAT to pay", "নিট প্রদেয় ভ্যাট") : tr("Carried to next month", "পরবর্তী মাসে জের")} value={money(Math.abs(s.net))} owed={s.net > 0} />
                    </>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {seesBooks && <Button size="sm" variant="secondary" onClick={() => go("reports/vat-9.1")}>{tr("Open the workings", "পূর্ণ হিসাব দেখুন")}</Button>}
                  <Button size="sm" variant="secondary" icon="plus" disabled={!writable} onClick={() => setDialog("debit")}>{tr("Debit note", "ডেবিট নোট")}</Button>
                </div>
              </Card>
            )}
            <Card title={tr("Registers and notes", "রেজিস্টার ও নোট")} pad={false}>
              <ul className="divide-y divide-neutral-100">
                {REPORTS.filter(r => r.group === "vat" && r.key !== "turnover" && (seesBooks || !r.permission)).map(r => (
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
          {s && <p className="text-[11.5px] text-neutral-500">{tr(`${num(s.counts.sales)} invoices · ${num(s.counts.purchases)} goods receipts · ${num(s.counts.returns)} returns · ${num(s.counts.debits)} debit notes this month. DevEngine prepares the figures; you file the return yourself on the NBR e-VAT site. Keep the papers for 5 years.`, `এই মাসে ${num(s.counts.sales)} চালান · ${num(s.counts.purchases)} ক্রয় · ${num(s.counts.returns)} ফেরত · ${num(s.counts.debits)} ডেবিট নোট। হিসাব এখানে তৈরি হয়; এনবিআরের ই-ভ্যাট সাইটে রিটার্ন নিজে জমা দিন। কাগজপত্র ৫ বছর রাখুন।`)}</p>}
        </>
      )}
      {dialog === "debit" && <DebitNoteDialog onClose={() => setDialog(null)} />}
      {dialog === "before" && turnover.data && <BeforeDialog view={turnover.data} onClose={() => setDialog(null)} />}
    </Page>
  );
}

const Total = ({ label, value, owed }: { label: string; value: string; owed: boolean }) => (
  <div className="flex items-center justify-between gap-3 border-t border-neutral-200 pt-2 text-[16px] font-bold"><span>{label}</span><span className={`tabular-nums ${owed ? "text-red-600" : "text-cyan-700"}`}>{value}</span></div>
);

function TurnoverCard({ view: { turnover: t, status }, onBefore }: { view: TurnoverView; onBefore?: () => void }) {
  const { tr, money, num } = useLocale();
  const { go } = useMerchantNav();
  const maxMonth = Math.max(1, ...t.months.map(m => m.total)), at = (VAT_RULES.enlistAt / VAT_RULES.registerAt) * 100;
  const crossed = status === "none" ? t.crossed.length > 0 : status === "turnover" && t.crossed.includes(VAT_RULES.registerAt);
  return (
    <Card title={tr("Turnover monitor", "টার্নওভার মনিটর")} subtitle={tr("The last 12 months of the whole shop: sales less returns, plus sales from before DevEngine", "পুরো দোকানের শেষ ১২ মাস: ফেরত বাদে বিক্রি, সাথে DevEngine-এর আগের বিক্রি")}
      actions={<>{onBefore && <Button size="sm" variant="ghost" onClick={onBefore}>{tr("Earlier sales", "আগের বিক্রি")}</Button>}<Button size="sm" variant="ghost" onClick={() => go("reports/turnover")}>{tr("Details", "বিস্তারিত")}</Button></>}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[26px] font-bold tabular-nums">{money(t.total, { decimals: 0 })}</div>
          <div className="text-[12.5px] text-neutral-500">{t.next ? tr(`${t.pctOfNext}% of ৳${lakh(t.next)} lakh`, `৳${num(lakh(t.next))} লাখের ${num(t.pctOfNext)}%`) : tr("Above both limits", "দুই সীমার উপরে")}</div>
        </div>
        {crossed ? <StatusBadge tone="danger">{status === "none" ? tr("Limit crossed: talk to a VAT adviser about registering", "সীমা পেরিয়েছে: নিবন্ধন নিয়ে ভ্যাট পরামর্শকের সাথে কথা বলুন") : tr("Above the VAT registration limit", "ভ্যাট নিবন্ধনের সীমার উপরে")}</StatusBadge>
          : t.near && status !== "vat" && <StatusBadge tone="warning">{tr("Near a limit: talk to your accountant", "সীমার কাছাকাছি: হিসাবরক্ষকের সাথে কথা বলুন")}</StatusBadge>}
      </div>
      <div className="relative mt-4 h-3 overflow-hidden rounded-full bg-neutral-100">
        <div className={`h-full rounded-full ${status !== "vat" && (t.near || crossed) ? "bg-amber-500" : "bg-cyan-600"}`} style={{ width: `${Math.max(0, Math.min(100, (t.total / VAT_RULES.registerAt) * 100))}%` }} />
        <span className="absolute inset-y-0 w-0.5 bg-black/60" style={{ left: `${at}%` }} />
      </div>
      <div className="relative mt-1 h-8 text-[11px] text-neutral-500 sm:h-4">
        <span className="absolute left-0">৳{num(0)}</span>
        <span className="absolute -translate-x-1/2 whitespace-nowrap text-center" style={{ left: `${at}%` }}>{tr(`৳${lakh(VAT_RULES.enlistAt)} lakh`, `৳${num(lakh(VAT_RULES.enlistAt))} লাখ`)}<span className="block sm:inline"> {tr("turnover tax", "টার্নওভার কর")}</span></span>
        <span className="absolute right-0 whitespace-nowrap text-right">{tr(`৳${lakh(VAT_RULES.registerAt)} lakh`, `৳${num(lakh(VAT_RULES.registerAt))} লাখ`)}<span className="block sm:inline"> {tr("VAT", "ভ্যাট")}</span></span>
      </div>
      <Months t={t} max={maxMonth} />
      <p className="mt-3 text-[11.5px] text-neutral-500">{tr("The law counts taxable sales only; this counts every sale, so it warns early. Limits checked in December 2026: a new Finance Act can change them, so confirm with a VAT adviser.", "আইনে শুধু করযোগ্য বিক্রি ধরা হয়; এখানে সব বিক্রি ধরা, তাই আগেই সতর্ক করে। সীমা ডিসেম্বর ২০২৬-এ যাচাই করা: নতুন অর্থ আইনে বদলাতে পারে, ভ্যাট পরামর্শকের সাথে নিশ্চিত হোন।")}</p>
    </Card>
  );
}
function Months({ t, max }: { t: Turnover; max: number }) {
  const { money } = useLocale();
  return (
    <div className="mt-4 flex h-24 items-end gap-1">
      {t.months.map(m => (
        <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${m.month}: ${money(m.total, { decimals: 0 })}`}>
          <div className="w-full rounded-t bg-neutral-800" style={{ height: `${Math.max(2, (m.total / max) * 80)}px` }} />
          <span className="text-[9.5px] text-neutral-500">{m.month.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}

/** What the shop sold in the 12 months before it kept its sales here. */
function BeforeDialog({ view, onClose }: { view: TurnoverView; onClose: () => void }) {
  const { tr, money, month } = useBefore();
  const t = useShopTenant();
  const toast = useToast();
  const [before, setBefore] = useState(view.before);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await saveTurnoverBefore(t, Object.fromEntries(Object.entries(before).filter(([, v]) => v > 0)));
      toast(tr("Saved", "সেভ হয়েছে"), "success");
      onClose();
    } catch (e) { toast(errorText(e), "error"); setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={tr("Sales before DevEngine", "DevEngine-এর আগের বিক্রি")}
      footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} onClick={() => void save()}>{tr("Save", "সেভ")}</Button></>}>
      <p className="mb-3 text-[12.5px] text-neutral-500">{tr("Type each month's sales that are not in DevEngine. They count only for the 12-month limit.", "DevEngine-এ নেই এমন মাসের বিক্রি লিখুন। শুধু ১২ মাসের সীমার জন্য ধরা হয়।")}</p>
      <ul className="space-y-2">
        {view.turnover.months.map(m => (
          <li key={m.month} className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-semibold">{month(m.month)}{m.sales !== 0 && <span className="block text-[11.5px] font-normal text-neutral-500">{tr("In DevEngine:", "DevEngine-এ:")} {money(m.sales, { decimals: 0 })}</span>}</span>
            <TakaInput className="w-40" paisa={before[m.month] ?? 0} onChange={v => setBefore(b => ({ ...b, [m.month]: v }))} label={month(m.month)} />
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
function useBefore() {
  const { tr, money, bn } = useLocale();
  return { tr, money, month: (m: string) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString(bn ? "bn-BD" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) };
}

function DebitNoteDialog({ onClose }: { onClose: () => void }) {
  const { tr, money } = useLocale();
  const t = useShopTenant();
  const toast = useToast();
  const kept = useShop(d => d.sales);
  const [q, setQ] = useState("");
  const [sale, setSale] = useState<Sale | null>(null);
  const [busy, setBusy] = useState(false);
  const mayPrint = useCan()("sales.view");
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState("");
  const since = mockNow().getTime() - 90 * DAY, asked = q.trim().length >= 2 && !sale;
  const server = useServerSales(shopConnected && asked ? { q: q.trim(), from: dhakaDay(new Date(since)), limit: 8 } : null);
  const found = !asked ? [] : (shopConnected ? server.rows : kept.filter(s => new Date(s.createdAt).getTime() >= since && s.invoiceNo.toLowerCase().includes(q.trim().toLowerCase()))).filter(s => s.status !== "void").slice(0, 6);
  const waiting = shopConnected && asked && server.loading;
  const save = async () => {
    if (!sale || busy) return;
    setBusy(true);
    try {
      const note = await issueDebitNote(t, { saleId: sale.id, amount, reason: reason.trim() });
      toast(tr(`Debit note ${note.number} issued`, `ডেবিট নোট ${note.number} ইস্যু হয়েছে`), "success");
      onClose();
      if (mayPrint) fetchMushakDoc(t, "debit", note.id).then(printMushakDoc, e => toast(errorText(e), "error"));
    } catch (e) { toast(errorText(e), "error"); setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={tr("Issue a debit note (Mushak-6.8)", "ডেবিট নোট ইস্যু (মূসক-৬.৮)")}
      footer={<><Button variant="ghost" onClick={onClose}>{tr("Cancel", "বাতিল")}</Button><Button disabled={!sale || amount <= 0 || reason.trim().length < 3} loading={busy} onClick={() => void save()}>{tr("Issue", "ইস্যু")}</Button></>}>
      <div className="space-y-3">
        <p className="text-[12.5px] text-neutral-500">{tr("Use a debit note when the price of an invoiced sale goes up. Enter the extra amount including VAT. The note corrects the VAT only: take the money itself through the customer's khata.", "চালানের পরে মূল্য বাড়লে ডেবিট নোট দিন। ভ্যাটসহ বাড়তি টাকা লিখুন। নোট শুধু ভ্যাট ঠিক করে: টাকাটা গ্রাহকের খাতায় নিন।")}</p>
        {sale ? (
          <div className="flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2 text-[13px]"><span className="font-semibold">{sale.invoiceNo} · {money(sale.total)}</span><button type="button" className="text-[12px] font-semibold underline" onClick={() => setSale(null)}>{tr("Change", "পরিবর্তন")}</button></div>
        ) : (
          <div>
            <TextInput label={tr("Invoice number", "চালান নম্বর")} value={q} onChange={e => setQ(e.target.value)} placeholder="INV-" />
            <ul className="mt-1.5 space-y-1">
              {found.map(s => <li key={s.id}><button type="button" onClick={() => setSale(s)} className="flex w-full justify-between rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-neutral-100"><span>{s.invoiceNo}</span><span className="tabular-nums">{money(s.total)}</span></button></li>)}
            </ul>
            {asked && !found.length && <p className="mt-1.5 text-[12.5px] text-neutral-500">{waiting ? tr("Searching…", "খোঁজা হচ্ছে…") : server.error && shopConnected ? server.error : tr("No sale of the last 90 days with this number", "গত ৯০ দিনে এই নম্বরের বিক্রি নেই")}</p>}
          </div>
        )}
        <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Extra amount (incl. VAT)", "বাড়তি টাকা (ভ্যাটসহ)")}</span><TakaInput className="w-44" paisa={amount} onChange={setAmount} label={tr("Amount", "টাকা")} /></label>
        {sale && amount > 0 && <p className="text-[12.5px] text-neutral-500">{tr("VAT inside it:", "এর ভেতরে ভ্যাট:")} <b className="text-black">{money(debitVat(amount, sale))}</b></p>}
        <TextInput label={tr("Reason", "কারণ")} value={reason} onChange={e => setReason(e.target.value)} />
      </div>
    </Dialog>
  );
}
