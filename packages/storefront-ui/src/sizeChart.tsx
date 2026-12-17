// A size chart as a table. The shop's website, the till and the editor's preview all show the same one.
export type SizeChartShown = { name: string; nameBn: string; unit: "cm" | "inch"; columns: string[]; rows: string[][]; note?: string; noteBn?: string };

export function SizeTable({ chart: c, bn }: { chart: SizeChartShown; bn: boolean }) {
  const note = (bn && c.noteBn) || c.note;
  return (
    <div>
      <div className="overflow-x-auto rounded-xl border border-neutral-200">
        <table className="w-full border-collapse text-left text-[0.9em]">
          <thead className="bg-neutral-100"><tr>{c.columns.map((h, i) => <th key={i} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>{c.rows.map((r, i) => <tr key={i} className="border-t border-neutral-200">{r.map((x, j) => (j === 0 ? <th key={j} scope="row" className="whitespace-nowrap px-3 py-2 font-semibold">{x}</th> : <td key={j} className="whitespace-nowrap px-3 py-2 tabular-nums">{x || "–"}</td>))}</tr>)}</tbody>
        </table>
      </div>
      <p className="mt-2 text-[0.82em] text-neutral-600">{c.unit === "cm" ? (bn ? "মাপ সেন্টিমিটারে" : "Measurements in centimetres") : (bn ? "মাপ ইঞ্চিতে" : "Measurements in inches")}{note ? ` · ${note}` : ""}</p>
    </div>
  );
}
