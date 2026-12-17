// Where every table stands in the picture of the whole database: areas side by side (map), or branches from the middle (tree).
import { plain } from "./format";

export type MapTable = { name: string; group: string; rows: number };
export type Link = { from: string; to: string };
export type Spot = { id: string; kind: "root" | "area" | "table"; label: string; x: number; y: number; w: number; h: number; /** where it comes out of when it appears */ parent?: string; /** branches under it that are closed */ closed?: number; open?: boolean; side?: 1 | -1 };
export type Box = { id: string; x: number; y: number; w: number; h: number };
export type Layout = { spots: Map<string, Spot>; boxes: Box[]; branches: Link[] };
export const ROOT = "root", areaId = (g: string) => `area:${g}`;
export const SHOP = "tenants";

/** Links worth a line: not to the table itself, and each pair once. */
export const cleanLinks = (links: Link[]): Link[] => [...new Map(links.filter(l => l.from !== l.to).map(l => [`${l.from}>${l.to}`, l])).values()];

/** The one table each table hangs under in the tree: of its own area, and the one it is named after if there is one. */
export function parents(tables: MapTable[], links: Link[]): Map<string, string> {
  const area = new Map(tables.map(t => [t.name, t.group])), out = new Map<string, string>();
  const score = (from: string, to: string) => (from.startsWith(`${to.replace(/ies$/, "y").replace(/s$/, "")}_`) ? 100 + to.length : 0) - to.split("_").length;
  const under = (name: string, top: string) => { for (let x: string | undefined = name; x; x = out.get(x)) if (x === top) return true; return false; };
  for (const t of [...tables].sort((a, b) => a.name.localeCompare(b.name))) {
    const best = links.filter(l => l.from === t.name && l.to !== t.name && l.to !== SHOP && area.get(l.to) === t.group).map(l => l.to).sort((a, b) => score(t.name, b) - score(t.name, a) || a.localeCompare(b)).find(to => !under(to, t.name));
    if (best) out.set(t.name, best);
  }
  return out;
}

const W = 190, H = 34, GAP = 10, PAD = 16, HEAD = 46, BETWEEN = 56;
const groupsOf = (tables: MapTable[]) => [...new Set(tables.map(t => t.group))].map(g => ({ g, list: tables.filter(t => t.group === g).sort((a, b) => a.name.localeCompare(b.name)) })).sort((a, b) => b.list.length - a.list.length);

/** Areas as boxes in columns of about the same height. */
export function mapLayout(tables: MapTable[], columns: number): Layout {
  const spots = new Map<string, Spot>(), boxes: Box[] = [], tops = Array.from({ length: columns }, () => 0), w = 2 * W + GAP + 2 * PAD;
  for (const { g, list } of groupsOf(tables)) {
    const c = tops.indexOf(Math.min(...tops)), x = c * (w + BETWEEN), y = tops[c], rows = Math.ceil(list.length / 2), h = HEAD + rows * (H + GAP) - GAP + PAD;
    boxes.push({ id: areaId(g), x, y, w, h });
    spots.set(areaId(g), { id: areaId(g), kind: "area", label: g, x: x + PAD, y: y + 8, w: w - 2 * PAD, h: 30 });
    list.forEach((t, i) => spots.set(t.name, { id: t.name, kind: "table", label: plain(t.name), x: x + PAD + (i % 2) * (W + GAP), y: y + HEAD + Math.floor(i / 2) * (H + GAP), w: W, h: H }));
    tops[c] += h + BETWEEN;
  }
  return { spots, boxes, branches: [] };
}

const STEP = 256, TH = 30, LINE = TH + 5;
/** The database in the middle, areas to both sides, and under each table the ones that belong to it. `open`: ids whose branches show. */
export function treeLayout(tables: MapTable[], links: Link[], open: Set<string>): Layout {
  const up = parents(tables, links), kids = new Map<string, string[]>(), label = new Map<string, string>();
  const add = (p: string, c: string) => kids.set(p, [...(kids.get(p) ?? []), c]);
  const groups = groupsOf(tables);
  for (const { g, list } of groups) { label.set(areaId(g), g); for (const t of list) { label.set(t.name, plain(t.name)); add(up.get(t.name) ?? areaId(g), t.name); } }
  const below = (id: string): number => (kids.get(id) ?? []).reduce((n, k) => n + 1 + below(k), 0);
  const height = (id: string): number => (open.has(id) ? Math.max(1, (kids.get(id) ?? []).reduce((n, k) => n + height(k), 0)) : 1);
  const spots = new Map<string, Spot>(), branches: Link[] = [], sides: { side: 1 | -1; list: string[]; size: number }[] = [{ side: 1, list: [], size: 0 }, { side: -1, list: [], size: 0 }];
  // By how many tables there are, not by how many show, so an area never jumps to the other side.
  for (const { g, list } of groups) { const s = sides[0].size <= sides[1].size ? sides[0] : sides[1]; s.list.push(areaId(g)); s.size += list.length; }
  const place = (id: string, parent: string, depth: number, side: 1 | -1, top: number) => {
    const h = height(id) * LINE, w = W, n = below(id), isOpen = open.has(id);
    spots.set(id, { id, kind: id.startsWith("area:") ? "area" : "table", label: label.get(id)!, x: side * depth * STEP - w / 2, y: top + h / 2 - TH / 2, w, h: TH, parent, side, closed: n && !isOpen ? n : undefined, open: n ? isOpen : undefined });
    branches.push({ from: id, to: parent });
    if (isOpen) { let y = top; for (const k of kids.get(id) ?? []) { place(k, id, depth + 1, side, y); y += height(k) * LINE; } }
  };
  spots.set(ROOT, { id: ROOT, kind: "root", label: "Database", x: -80, y: -26, w: 160, h: 52 });
  for (const s of sides) {
    const gap = 14;
    let y = -(s.list.reduce((n, id) => n + height(id) * LINE, 0) + gap * Math.max(0, s.list.length - 1)) / 2;
    for (const id of s.list) { place(id, ROOT, 1, s.side, y); y += height(id) * LINE + gap; }
  }
  return { spots, boxes: [], branches };
}
/** Every id that has branches: all of them open shows every table. */
export const allBranches = (tables: MapTable[], links: Link[]): Set<string> => new Set([...parents(tables, links).values(), ...tables.map(t => areaId(t.group))]);
/** The branches to open so that this table shows. */
export function pathTo(name: string, tables: MapTable[], links: Link[]): string[] {
  const up = parents(tables, links), out: string[] = [];
  for (let x = up.get(name); x; x = up.get(x)) out.push(x);
  const t = tables.find(t => t.name === name);
  return t ? [...out, areaId(t.group)] : out;
}

export type View = { x: number; y: number; k: number };
/** The view that shows these places in a window of `w` by `h`. */
export function fit(list: { x: number; y: number; w: number; h: number }[], w: number, h: number, max = 1.1, pad = 40): View {
  if (!list.length || !w || !h) return { x: 0, y: 0, k: 1 };
  const x1 = Math.min(...list.map(s => s.x)), y1 = Math.min(...list.map(s => s.y)), x2 = Math.max(...list.map(s => s.x + s.w)), y2 = Math.max(...list.map(s => s.y + s.h));
  const k = Math.max(0.08, Math.min(max, (w - 2 * pad) / (x2 - x1), (h - 2 * pad) / (y2 - y1)));
  return { k, x: w / 2 - ((x1 + x2) / 2) * k, y: h / 2 - ((y1 + y2) / 2) * k };
}

type Rect = { x: number; y: number; w: number; h: number };
/** A curve from the side of one box to the side of the other; boxes above each other are joined around the outside. */
export function curve(a: Rect, b: Rect): string {
  const ay = a.y + a.h / 2, by = b.y + b.h / 2;
  if (a.x + a.w < b.x) { const d = (b.x - a.x - a.w) / 2; return `M${a.x + a.w},${ay} C${a.x + a.w + d},${ay} ${b.x - d},${by} ${b.x},${by}`; }
  if (b.x + b.w < a.x) { const d = (a.x - b.x - b.w) / 2; return `M${a.x},${ay} C${a.x - d},${ay} ${b.x + b.w + d},${by} ${b.x + b.w},${by}`; }
  const r = Math.max(a.x + a.w, b.x + b.w), out = r + 26 + Math.min(60, Math.abs(ay - by) / 12);
  return `M${a.x + a.w},${ay} C${out},${ay} ${out},${by} ${b.x + b.w},${by}`;
}
