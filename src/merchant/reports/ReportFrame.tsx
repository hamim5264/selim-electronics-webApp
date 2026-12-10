// One frame for every report: range, branch, KPIs, the chart first on a phone, the table, then export and print.
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import type { ReportDef } from "../../data/shop/reports";
import { useShop } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, ExportMenu, Page, PlanNote, printNode, useMerchantNav } from "../kit";
import { docShop, PrintDoc } from "../inventory/shared";
import { useNames } from "../money/shared";
import { ChartView, exportReport, KpiRow, RangeBar, ReportTableView, useCell, useRange, useReport } from "./shared";

export default function ReportFrame({ def }: { def: ReportDef | undefined }) {
  const { tr, bn, date } = useLocale();
  const { can, plansWith } = useEntitlement();
  const { go, branchId } = useMerchantNav();
  const names = useNames();
  const settings = useShop(d => d.settings);
  const toast = useToast();
  const { range, setRange, pick } = useRange(def?.group === "vat" ? "last_month" : "month");
  const built = useReport(def && can(def.feature) ? def : undefined, range);
  const cell = useCell();
  const back = { label: tr("Reports", "রিপোর্ট"), to: "reports" };

  if (!def) return <Page title={tr("Report not found", "রিপোর্ট পাওয়া যায়নি")} back={back}><EmptyState icon="reports" title={tr("This report does not exist", "এই রিপোর্টটি নেই")} /></Page>;
  const title = bn ? def.bn : def.en;
  if (!can(def.feature)) return <Page title={title} back={back}><UpgradeCard feature={def.feature} onUpgrade={() => go("subscription")} /></Page>;

  const branchLabel = branchId === "all" ? tr("All branches", "সব শাখা") : names.branch(branchId);
  const period = def.ranged ? `${date(range.from)} – ${date(range.to)}` : tr("As of now", "এখন পর্যন্ত");
  const subtitle = `${period} · ${branchLabel}`;
  const out = built?.out;
  const canExport = can("reports.export");

  const print = () => {
    if (!out) return;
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
        {canExport ? <ExportMenu onExport={f => { if (out) exportReport(f, def, out, subtitle, settings.nameEn).catch(() => toast(tr("Export failed", "এক্সপোর্ট ব্যর্থ"), "error")); }} />
          : <PlanNote>{tr("Export on ", "এক্সপোর্ট: ")}{plansWith("reports.export").join(", ")}</PlanNote>}
      </>}>
      <RangeBar range={range} setRange={setRange} pick={pick} disabled={!def.ranged} />
      <div className="text-[12.5px] font-medium text-neutral-500">{subtitle}</div>
      {!out ? <EmptyState icon="alertCircle" title={tr("This report could not be built", "রিপোর্ট তৈরি করা যায়নি")} /> : (
        <>
          <KpiRow out={out} />
          {out.chart && <Card pad><ChartView chart={out.chart} /></Card>}
          <ReportTableView out={out} />
          {out.note && <p className="text-[12.5px] text-neutral-500">{bn ? out.note.bn : out.note.en}</p>}
        </>
      )}
    </Page>
  );
}
