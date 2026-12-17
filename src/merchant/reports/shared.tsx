// Shared pieces for the report screens: the date range bar, cell formatting by column kind, the chart view and export.
import { useState } from "react";
import { mockNow } from "../../data/mock/store";
import { dhakaDay, presetRange, type Chart, type Preset, type RCell, type RCol, type ReportDef, type ReportOut } from "../../data/shop/reports";
import type { Asked, Days } from "../../data/shop/useReports";
import { useLocale } from "../../i18n";
import { exportTables, type ExportFormat, type ReportTable } from "../../workspace/export";
import { BarList, LineChart } from "../../workspace/kit";
import { useRoleAllows, useSeesCost } from "../access";
import { useMerchantNav } from "../kit";
import { useNames } from "../money/shared";
import Icon from "../../ui/Icon";

export type Range = { preset: Preset; from: string; to: string };

export function useRange(initial: Exclude<Preset, "custom"> = "month") {
  const now = mockNow();
  const r0 = presetRange(initial, now);
  const [range, setRange] = useState<Range>({ preset: initial, from: dhakaDay(r0.from), to: dhakaDay(new Date(r0.to.getTime() - 1)) });
  const pick = (preset: Preset) => {
    if (preset === "custom") return setRange(r => ({ ...r, preset }));
    const r = presetRange(preset, mockNow());
    setRange({ preset, from: dhakaDay(r.from), to: dhakaDay(new Date(r.to.getTime() - 1)) });
  };
  return { range, setRange, pick };
}

/** What every report on the screen is asked with: the days, the branch picked in the top bar, names, and what this person may see. */
export function useAsked(range: Days): Asked {
  const { branchId } = useMerchantNav();
  const names = useNames();
  const allows = useRoleAllows();
  const cost = useSeesCost();
  return { from: range.from, to: range.to, branchId, names, sees: n => (n === "cost" ? cost : allows(n === "profit" ? "reports.profit.view" : "cash.view_expected")) };
}

export function RangeBar({ range, setRange, pick, disabled }: { range: Range; setRange: (r: Range) => void; pick: (p: Preset) => void; disabled?: boolean }) {
  const { tr } = useLocale();
  const presets: { value: Preset; label: string }[] = [
    { value: "today", label: tr("Today", "আজ") }, { value: "yesterday", label: tr("Yesterday", "গতকাল") }, { value: "week", label: tr("This week", "এই সপ্তাহ") },
    { value: "month", label: tr("This month", "এই মাস") }, { value: "last_month", label: tr("Last month", "গত মাস") }, { value: "30d", label: tr("30 days", "৩০ দিন") },
    { value: "custom", label: tr("Custom", "কাস্টম") },
  ];
  if (disabled) return <p className="text-[12.5px] text-neutral-500">{tr("A snapshot as of now: the date range does not apply.", "এখনকার অবস্থা: তারিখ প্রযোজ্য নয়।")}</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {presets.map(p => (
          <button key={p.value} type="button" onClick={() => pick(p.value)}
            className={`h-9 shrink-0 rounded-xl border px-3 text-[12.5px] font-semibold ${range.preset === p.value ? "border-black bg-black text-white" : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400"}`}>{p.label}</button>
        ))}
      </div>
      {range.preset === "custom" && (
        <div className="flex items-center gap-1.5 text-[12.5px]">
          <input type="date" aria-label={tr("From", "থেকে")} value={range.from} max={range.to} onChange={e => e.target.value && setRange({ ...range, from: e.target.value })} className="h-9 rounded-xl border border-neutral-200 px-2" />
          <span className="text-neutral-400">–</span>
          <input type="date" aria-label={tr("To", "পর্যন্ত")} value={range.to} min={range.from} onChange={e => e.target.value && setRange({ ...range, to: e.target.value })} className="h-9 rounded-xl border border-neutral-200 px-2" />
        </div>
      )}
    </div>
  );
}

const ISO = /^\d{4}-\d{2}-\d{2}/;

export function useCell() {
  const { money, num, date } = useLocale();
  return (v: RCell, kind: RCol["kind"] = "text"): string => {
    if (v == null || v === "") return "—";
    if (typeof v === "string") {
      // a totals row puts a label ("Total") in the date column: only real dates are formatted
      if ((kind === "date" || kind === "datetime") && ISO.test(v)) return date(v, kind === "datetime");
      return v;
    }
    if (kind === "money") return money(v);
    if (kind === "pct") return `${num(v)}%`;
    return num(v);
  };
}

const right = (k?: RCol["kind"]) => k === "money" || k === "num" || k === "pct";

/** `onRow`: opens what a row stands for; the row's id comes from the report. */
export function ReportTableView({ out, onRow }: { out: ReportOut; onRow?: { label: string; open: (id: string) => void } }) {
  const { bn, tr, num } = useLocale();
  const cell = useCell();
  const [limit, setLimit] = useState(100);
  const rows = out.rows.slice(0, limit);
  if (!out.rows.length) return <div className="rounded-2xl border border-dashed border-neutral-200 px-4 py-10 text-center text-[13px] text-neutral-500">{tr("Nothing in this period", "এই সময়ে কিছু নেই")}</div>;
  const groups: { label: string; span: number }[] = [];
  for (const c of out.cols) { const label = c.group?.[bn ? 1 : 0] ?? "", last = groups.at(-1); if (last && label && last.label === label) last.span++; else groups.push({ label, span: 1 }); }
  const grouped = groups.some(g => g.label), open = onRow && out.ids ? onRow : undefined;
  return (
    <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
      <div className="relative overflow-x-auto">
        <table className="w-full text-[13px]" style={{ minWidth: Math.max(520, out.cols.length * 112) }}>
          <thead className="bg-neutral-50 text-[11.5px] uppercase tracking-wide text-neutral-500">
            {grouped && <tr>{groups.map((g, i) => <th key={i} colSpan={g.span} className={`whitespace-nowrap px-3 pt-2.5 text-left font-semibold text-neutral-700 ${g.label ? "border-l border-neutral-200" : ""}`}>{g.label}</th>)}{open && <th />}</tr>}
            <tr>{out.cols.map((c, i) => <th key={i} className={`whitespace-nowrap px-3 py-2.5 font-semibold ${right(c.kind) ? "text-right" : "text-left"}`}>{bn ? c.bn : c.en}</th>)}{open && <th className="px-3"><span className="sr-only">{open.label}</span></th>}</tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((r, i) => (
              <tr key={i} className="hover:bg-neutral-50">
                {r.map((v, j) => <td key={j} className={`px-3 py-2 ${right(out.cols[j]?.kind) ? "text-right tabular-nums" : ""} ${out.cols[j]?.kind === "date" || out.cols[j]?.kind === "datetime" ? "whitespace-nowrap" : ""} ${j === 0 ? "font-medium text-black" : "text-neutral-700"}`}>{v === null && out.form ? "" : cell(v, out.cols[j]?.kind)}</td>)}
                {open && <td className="px-3 py-1.5 text-right"><button type="button" onClick={() => open.open(out.ids![i])} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 px-2.5 text-[12px] font-semibold hover:border-black"><Icon name="printer" size={13} />{open.label}</button></td>}
              </tr>
            ))}
          </tbody>
          {out.totals && (
            <tfoot className="border-t-2 border-neutral-200 bg-neutral-50 font-bold">
              <tr>{out.totals.map((v, j) => <td key={j} className={`px-3 py-2.5 ${right(out.cols[j]?.kind) ? "text-right tabular-nums" : ""}`}>{v == null ? "" : cell(v, out.cols[j]?.kind)}</td>)}{open && <td />}</tr>
            </tfoot>
          )}
        </table>
      </div>
      {out.rows.length > limit && (
        <button type="button" onClick={() => setLimit(l => l + 200)} className="w-full border-t border-neutral-100 py-2.5 text-[12.5px] font-semibold text-neutral-600 hover:bg-neutral-50">
          {tr("Show more ({n} left)", "আরও দেখুন ({n}টি বাকি)", { n: num(out.rows.length - limit) })}
        </button>
      )}
      {!!out.more && out.rows.length <= limit && <p className="border-t border-neutral-100 px-3 py-2.5 text-center text-[12.5px] text-neutral-600">{tr("{n} more lines are not shown. Export the report to get all of them.", "আরও {n}টি লাইন দেখানো হয়নি। সব পেতে এক্সপোর্ট করুন।", { n: num(out.more) })}</p>}
    </div>
  );
}

export function ChartView({ chart }: { chart: Chart }) {
  const { money, num } = useLocale();
  if (chart.kind === "heat") return <Heatmap chart={chart} />;
  const fmt = (v: number) => (chart.money ? money(v, { decimals: 0 }) : num(v));
  if (!chart.points.length) return null;
  // the chart components key by label: two products can share a name, so make each label unique
  const seen = new Map<string, number>();
  const points = chart.points.map(p => { const n = (seen.get(p.label) ?? 0) + 1; seen.set(p.label, n); return n > 1 ? { ...p, label: `${p.label} (${n})` } : p; });
  if (chart.kind === "line") return <LineChart points={points} format={fmt} height={180} />;
  return <BarList rows={points.slice(0, 10).map(p => ({ label: p.label, value: p.value }))} format={fmt} />;
}

function Heatmap({ chart }: { chart: Extract<Chart, { kind: "heat" }> }) {
  const max = Math.max(1, ...chart.cells.flat());
  return (
    <div className="overflow-x-auto">
      <table className="text-[10.5px]">
        <thead><tr><th />{chart.cols.map(c => <th key={c} className="px-0.5 pb-1 font-medium text-neutral-400">{c}</th>)}</tr></thead>
        <tbody>
          {chart.rows.map((r, i) => (
            <tr key={r}>
              <td className="pr-2 font-medium text-neutral-500">{r}</td>
              {chart.cols.map((c, j) => {
                const v = chart.cells[i]?.[j] ?? 0;
                return <td key={c} className="p-0.5"><div title={`${r} ${c}: ${v}`} className="h-5 w-5 rounded" style={{ background: v ? `rgba(8,145,178,${0.12 + 0.88 * (v / max)})` : "#f5f5f5" }} /></td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function KpiRow({ out }: { out: ReportOut }) {
  const { bn, money, num } = useLocale();
  if (!out.kpis.length) return null;
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      {out.kpis.map((k, i) => (
        <div key={i} className="rounded-2xl border border-neutral-200 bg-white p-3.5">
          <div className="text-[12px] font-medium text-neutral-500">{bn ? k.bn : k.en}</div>
          <div className={`mt-1 text-[19px] font-bold tabular-nums ${k.tone === "danger" ? "text-red-600" : k.tone === "success" ? "text-cyan-700" : k.tone === "warning" ? "text-amber-700" : "text-black"}`}>
            {k.kind === "money" ? money(k.value) : k.kind === "pct" ? `${num(k.value)}%` : num(k.value)}
          </div>
        </div>
      ))}
    </div>
  );
}

/** CSV/PDF: money stays in paisa (the exporter formats it); dates become readable text. */
export function toExportTable(def: ReportDef, out: ReportOut, subtitle: string): ReportTable {
  const conv = (v: RCell, k?: RCol["kind"]) => (typeof v === "string" && ISO.test(v) && (k === "date" || k === "datetime") ? (k === "date" ? v.slice(0, 10) : v.slice(0, 16).replace("T", " ")) : v);
  return {
    title: def.en, subtitle,
    columns: out.cols.map(c => ({ header: c.en, align: right(c.kind) ? "right" : "left", money: c.kind === "money" })),
    rows: out.rows.map(r => r.map((v, j) => conv(v, out.cols[j]?.kind))),
    totals: out.totals?.map((v, j) => conv(v, out.cols[j]?.kind)),
    summary: out.kpis.map(k => [k.en, k.kind === "money" ? `Tk ${(k.value / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : k.kind === "pct" ? `${k.value}%` : String(k.value)]),
    note: out.note?.en,
  };
}

export function exportReport(format: ExportFormat, def: ReportDef, out: ReportOut, subtitle: string, shopName: string) {
  return exportTables(format, `${def.key}-${new Date().toISOString().slice(0, 10)}`, [toExportTable(def, out, subtitle)], { kicker: shopName, landscape: out.cols.length > 6, now: mockNow() });
}
