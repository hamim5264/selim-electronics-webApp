// One frame for every report: range, branch, KPIs, the chart first on a phone, the table, then export and print. The
// server makes the files in connected mode; NBR's VAT registers print on their own form.
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import type { ReportDef } from "../../data/shop/reports";
import { errorText } from "../../data/shop/actions";
import { shopConnected } from "../../data/shop/connected";
import { useShop, useShopTenant } from "../../data/shop/store";
import { exportFromServer, fetchMushakDoc, formOf, useReport } from "../../data/shop/useReports";
import { shopSide } from "../../data/shop/vat";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, ExportMenu, Page, PlanNote, printNode, useMerchantNav } from "../kit";
import { useCan } from "../access";
import { docShop, PrintDoc } from "../inventory/shared";
import { useNames } from "../money/shared";
import { ChartView, exportReport, KpiRow, RangeBar, ReportTableView, useCell, useAsked, useRange } from "./shared";
import { printMushakDoc, printRegister } from "./Mushak";

export default function ReportFrame({ def }: { def: ReportDef | undefined }) {
  const { tr, bn, date, num } = useLocale();
  const { can, plansWith } = useEntitlement();
  const { go, branchId } = useMerchantNav();
  const names = useNames();
  const settings = useShop(d => d.settings);
  const toast = useToast();
  const { range, setRange, pick } = useRange(def?.group === "vat" ? "last_month" : "month");
  const asked = useAsked(range);
  const tooLong = !!def?.maxDays && (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 + 1 > def.maxDays;
  const { data: out, loading, error, reload } = useReport(def && can(def.feature) && !tooLong ? def : undefined, asked);
  const [busy, setBusy] = useState(false);
  const t = useShopTenant();
  const role = useCan(), mayExport = role("export.data");
  const cell = useCell();
  const back = { label: tr("Reports", "রিপোর্ট"), to: "reports" };

  if (!def) return <Page title={tr("Report not found", "রিপোর্ট পাওয়া যায়নি")} back={back}><EmptyState icon="reports" title={tr("This report does not exist", "এই রিপোর্টটি নেই")} /></Page>;
  const title = bn ? def.bn : def.en;
  if (!can(def.feature)) return <Page title={title} back={back}><UpgradeCard feature={def.feature} onUpgrade={() => go("billing")} /></Page>;

  const branchLabel = branchId === "all" ? tr("All branches", "সব শাখা") : names.branch(branchId);
  const period = def.ranged ? `${date(range.from)} – ${date(range.to)}` : tr("As of now", "এখন পর্যন্ত");
  const subtitle = `${period} · ${branchLabel}`;
  const canExport = can("reports.export");
  const kind = formOf(def.key), form = kind && role(kind === "transfer" ? "stock.view" : "sales.view") ? kind : null;
  const failed = (e: unknown) => toast(errorText(e), "error");
  const printForm = (id: string) => void fetchMushakDoc(t, form!, id).then(printMushakDoc, failed);
  const exportAs = async (f: "csv" | "pdf" | "xlsx") => {
    if (busy) return;
    setBusy(true);
    try {
      if (shopConnected) await exportFromServer(t, def.key, asked, f, bn ? "bn" : "en");
      else if (out?.form && f === "pdf") print(); // the browser's "Save as PDF" draws the form's Bangla
      else if (out) await exportReport(f, def, out, subtitle, settings.nameEn);
    } catch (e) { failed(e); } finally { setBusy(false); }
  };

  const print = () => {
    if (!out) return;
    if (out.form) return printRegister(out, shopSide(settings), subtitle);
    printNode(
      <PrintDoc shop={docShop(settings, bn)} title={title} subtitle={subtitle}
        meta={out.kpis.map(k => [bn ? k.bn : k.en, cell(k.value, k.kind)] as [string, string])}
        columns={out.cols.map(c => ({ header: bn ? c.bn : c.en, right: c.kind === "money" || c.kind === "num" || c.kind === "pct" }))}
        rows={out.rows.map(r => r.map((v, j) => cell(v, out.cols[j]?.kind)))}
        totals={out.totals?.map((v, j) => (v == null ? "" : cell(v, out.cols[j]?.kind)))}
        notes={out.note ? (bn ? out.note.bn : out.note.en) : undefined} />,
      out.cols.length > 6 ? "A4 landscape" : "A4", "12mm");
  };

  return (
    <Page title={title} subtitle={bn ? def.descBn : def.descEn} back={back}
      actions={<>
        <Button variant="secondary" icon="printer" disabled={!out?.rows.length} onClick={print}>{tr("Print", "প্রিন্ট")}</Button>
        {canExport ? mayExport && <ExportMenu disabled={busy || (!out && !tooLong)} label={busy ? tr("Making the file…", "ফাইল তৈরি হচ্ছে…") : undefined} onExport={f => void exportAs(f)} />
          : <PlanNote>{tr("Export on ", "এক্সপোর্ট: ")}{plansWith("reports.export").join(", ")}</PlanNote>}
      </>}>
      <RangeBar range={range} setRange={setRange} pick={pick} disabled={!def.ranged} />
      <div className="text-[12.5px] font-medium text-neutral-500">{subtitle}</div>
      {tooLong ? <EmptyState icon="calendar" title={tr("Open at most {n} days of this register at once", "এই রেজিস্টার একবারে সর্বোচ্চ {n} দিনের দেখা যায়", { n: num(def.maxDays!) })} body={tr("For a longer time, export it.", "বেশি দিনের জন্য এক্সপোর্ট করুন।")} />
        : !out ? (loading ? <Skeleton className="h-64 w-full" /> : <ErrorState message={error} onRetry={reload} />) : (
        <div className={`space-y-4 ${loading ? "opacity-60 transition-opacity" : ""}`} aria-busy={loading}>
          <KpiRow out={out} />
          {out.chart && <Card pad><ChartView chart={out.chart} /></Card>}
          <ReportTableView key={def.key} out={out} onRow={form ? { label: tr("Print form", "ফরম প্রিন্ট"), open: printForm } : undefined} />
          {out.note && <p className="text-[12.5px] text-neutral-500">{bn ? out.note.bn : out.note.en}</p>}
        </div>
      )}
    </Page>
  );
}
