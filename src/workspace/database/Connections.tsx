// The picture of a table's links: what it points to on the right, what points to it on the left. A click moves on.
import type { TableView } from "@devengine/contracts/database";
import Icon from "../../ui/Icon";
import { Card, useWs } from "../kit";
import { plain } from "./format";

const ROW = 52, W = 900, BOX = 250;
type Node = { table: string; columns: string[] };
const group = (list: { table: string; column: string }[]): Node[] => {
  const m = new Map<string, string[]>();
  for (const l of list) m.set(l.table, [...(m.get(l.table) ?? []), l.column]);
  return [...m].map(([table, columns]) => ({ table, columns })).sort((a, b) => a.table.localeCompare(b.table));
};

export default function Connections({ t }: { t: TableView }) {
  const { go } = useWs();
  // Nearly every table points to its shop: that one line says nothing.
  const left = group(t.usedBy.filter(u => u.table !== t.name)), right = group(t.columns.filter(c => c.ref && c.name !== "tenant_id" && c.ref.table !== t.name).map(c => ({ table: c.ref!.table, column: c.name })));
  const self = t.usedBy.filter(u => u.table === t.name), shop = t.columns.some(c => c.name === "tenant_id");
  const h = Math.max(left.length, right.length, 2) * ROW, mid = h / 2, y = (i: number, n: number) => mid + (i - (n - 1) / 2) * ROW;
  const box = (n: Node, i: number, side: "left" | "right", total: number) => (
    <button key={n.table} onClick={() => go(`/database/${n.table}/connections`)} title={n.columns.join(", ")} style={{ top: y(i, total) - 20, width: BOX, [side]: 0 }} className="absolute flex h-10 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 text-left hover:border-black">
      <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-black">{plain(n.table)}</span><span className="block truncate font-mono text-[10.5px] text-neutral-500">{n.columns.join(", ")}</span></span>
    </button>
  );
  const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`;
  return (
    <Card title="Connections" subtitle="Press a table to move there" actions={<button onClick={() => go(`/database/map/${t.name}`)} className="min-h-9 text-[13px] font-semibold underline">See it in the whole map</button>}>
      {!left.length && !right.length ? <p className="py-6 text-center text-[13px] text-neutral-500">No other table is linked to this one{shop ? ", except its shop" : ""}.</p> : (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <div className="mx-auto" style={{ width: W }}>
              <div className="mb-2 flex justify-between text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500"><span>Point to it ({left.length})</span><span>It points to ({right.length})</span></div>
              <div className="relative" style={{ height: h }}>
                <svg width={W} height={h} className="absolute inset-0" aria-hidden="true">
                  {left.map((n, i) => <path key={n.table} d={curve(BOX, y(i, left.length), W / 2 - 100, mid)} fill="none" stroke="#a3a3a3" strokeWidth="1.5" />)}
                  {right.map((n, i) => <path key={n.table} d={curve(W / 2 + 100, mid, W - BOX, y(i, right.length))} fill="none" stroke="#00A9CC" strokeWidth="2" />)}
                </svg>
                {left.map((n, i) => box(n, i, "left", left.length))}
                <div style={{ left: W / 2 - 100, top: mid - 26, width: 200 }} className="absolute flex h-[52px] flex-col items-center justify-center rounded-xl bg-black px-3 text-center text-white"><span className="w-full truncate text-[13px] font-bold">{plain(t.name)}</span><span className="w-full truncate font-mono text-[10.5px] text-neutral-400">{t.name}</span></div>
                {right.map((n, i) => box(n, i, "right", right.length))}
              </div>
            </div>
          </div>
          <div className="space-y-5 lg:hidden">
            {([["It points to", right], ["Point to it", left]] as const).map(([title, list]) => list.length > 0 && (
              <div key={title}><p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500">{title} ({list.length})</p>
                <ul className="divide-y divide-neutral-100">{list.map(n => <li key={n.table}><button onClick={() => go(`/database/${n.table}/connections`)} className="flex min-h-11 w-full items-center gap-2 py-2 text-left"><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold">{plain(n.table)}</span><span className="block truncate font-mono text-[11px] text-neutral-500">{n.columns.join(", ")}</span></span><Icon name="chevronRight" size={14} /></button></li>)}</ul></div>
            ))}
          </div>
        </>
      )}
      <p className="mt-4 text-[12px] text-neutral-500">{shop ? "Every row also belongs to a shop. " : ""}{self.length ? `Rows also point to each other (${self.map(s => s.column).join(", ")}).` : ""}</p>
    </Card>
  );
}
