// /workspace/database/map: every table and every link in one moving picture. Only the structure: no rows, so no password.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DatabaseOverview } from "@devengine/contracts/database";
import { api } from "../../api/client";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { ErrorState } from "../../ui/States";
import { useWs } from "../kit";
import { errorText } from "../wsData";
import { count, plain, size } from "./format";
import { allBranches, cleanLinks, curve, fit, mapLayout, pathTo, SHOP, treeLayout, type Layout, type Spot, type View } from "./mapLayout";

const CALM = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const MS = 650, ease = (t: number) => 1 - (1 - t) ** 3;
type Pt = { x: number; y: number; o: number };

/** Where everything is right now, on its way to where it belongs. New things come out of their parent. */
function useMoving(layout: Layout): Map<string, Pt> {
  const goal = useMemo(() => new Map([...layout.spots.values()].map(s => [s.id, { x: s.x, y: s.y, o: 1 }])), [layout]);
  const [now, setNow] = useState<Map<string, Pt>>(() => (CALM ? goal : new Map([...goal].map(([id, p]) => [id, { ...p, y: p.y + 40, o: 0 }]))));
  const at = useRef(now);
  useEffect(() => {
    if (CALM) { at.current = goal; setNow(goal); return; }
    const from = new Map<string, Pt>(), old = at.current;
    for (const [id, p] of goal) { const o = old.get(id), up = old.get(layout.spots.get(id)!.parent ?? ""); from.set(id, o ?? (up ? { x: up.x, y: up.y, o: 0 } : { ...p, o: 0 })); }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const k = ease(Math.min(1, Math.max(0, (t - start) / MS))), next = new Map<string, Pt>();
      for (const [id, p] of goal) { const f = from.get(id)!; next.set(id, { x: f.x + (p.x - f.x) * k, y: f.y + (p.y - f.y) * k, o: f.o + (1 - f.o) * k }); }
      at.current = next;
      setNow(next);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [goal, layout]);
  return now;
}

/** The window onto the picture: it glides to a place, or follows the hand at once. */
function useView() {
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const at = useRef(view), frame = useRef(0);
  const put = useCallback((v: View) => { cancelAnimationFrame(frame.current); at.current = v; setView(v); }, []);
  const glide = useCallback((to: View) => {
    if (CALM) { put(to); return; }
    cancelAnimationFrame(frame.current);
    const from = at.current, start = performance.now();
    frame.current = requestAnimationFrame(function step(t) {
      const k = ease(Math.min(1, Math.max(0, (t - start) / MS)));
      at.current = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, k: from.k + (to.k - from.k) * k };
      setView(at.current);
      if (k < 1) frame.current = requestAnimationFrame(step);
    });
  }, [put]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return { view, at, put, glide };
}

export default function SchemaMap() {
  const [o, setO] = useState<DatabaseOverview | null>(null), [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<DatabaseOverview>("GET", "/platform/database", undefined, "platform").then(d => { setO(d); setError(null); }, e => setError(errorText(e))), []);
  useEffect(() => { void load(); }, [load]);
  if (!o) return error ? <ErrorState message={error} onRetry={() => void load()} /> : <div className="flex h-96 items-center justify-center rounded-3xl bg-[#0a0a0a]"><span className="h-7 w-7 animate-spin rounded-full border-2 border-white/30 border-t-brand" /></div>;
  return <Picture o={o} />;
}

function Picture({ o }: { o: DatabaseOverview }) {
  const { go, route } = useWs();
  const tables = o.tables, links = useMemo(() => cleanLinks(o.links), [o.links]), info = useMemo(() => new Map(tables.map(t => [t.name, t])), [tables]);
  const [mode, setMode] = useState<"map" | "tree">("map"), [open, setOpen] = useState<Set<string>>(new Set()), [picked, setPicked] = useState<string | null>(route.tab && info.has(route.tab) ? route.tab : null), [over, setOver] = useState<string | null>(null);
  const [moving, setMoving] = useState(!CALM), [full, setFull] = useState(false), [q, setQ] = useState(""), [win, setWin] = useState({ w: 0, h: 0 });
  const box = useRef<HTMLDivElement>(null), { view, at, put, glide } = useView();
  useLayoutEffect(() => {
    const el = box.current!, read = () => setWin({ w: el.clientWidth, h: el.clientHeight }), ro = new ResizeObserver(read);
    read();
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const shape = win.h ? win.w / win.h : 1.8, columns = shape < 0.9 ? 2 : shape < 1.5 ? 3 : shape < 2.1 ? 4 : 5;
  const layout = useMemo(() => (mode === "map" ? mapLayout(tables, columns) : treeLayout(tables, links, open)), [mode, tables, links, columns, open]);
  const pos = useMoving(layout);

  const near = useCallback((id: string) => new Set([id, ...links.flatMap(l => (l.from === id ? [l.to] : l.to === id ? [l.from] : []))]), [links]);
  /** Looks at one table and everything linked to it; nothing picked: at all of it. */
  const look = useCallback((id: string | null, l: Layout) => {
    const all = [...l.spots.values(), ...l.boxes];
    // The shop is linked to so much that it would push the view far away.
    const some = id ? [...near(id)].filter(x => x === id || x !== SHOP).flatMap(x => l.spots.get(x) ?? []) : [];
    // The panel about the table stands at the side, or at the bottom of a small screen: not on top of the table.
    const aside = !!id && matchMedia("(min-width: 1024px)").matches;
    const w = win.w - (aside ? 304 : 0), h = id && !aside ? win.h * 0.55 : win.h, v = fit(some.length ? some : all, w, h, id ? 1.15 : 1, win.w < 600 ? 14 : 40), one = id ? l.spots.get(id) : undefined;
    // On a small screen a readable name counts for more than seeing both ends of every link.
    glide(one && !aside && v.k < 0.6 ? fit([one], w, h, 0.6) : v);
  }, [near, glide, win.w, win.h]);
  const seen = useRef("");
  useEffect(() => {
    // Only a new picture or a new window size moves the view by itself; opening one branch doesn't.
    const key = `${mode} ${win.w} ${win.h}`;
    if (!win.w || seen.current === key) return;
    if (!seen.current) put(fit([...layout.spots.values(), ...layout.boxes], win.w, win.h, 1));
    seen.current = key;
    look(picked, layout);
  }, [mode, win, layout, look, picked, put]);

  const pick = (id: string | null) => {
    setPicked(id);
    if (!id) return;
    if (mode === "tree") {
      const more = new Set([...open, ...pathTo(id, tables, links)]), next = treeLayout(tables, links, more);
      setOpen(more);
      look(id, next);
    } else look(id, layout);
  };
  const toggle = (s: Spot) => {
    const next = new Set(open);
    if (next.has(s.id)) next.delete(s.id); else next.add(s.id);
    const l = treeLayout(tables, links, next), to = l.spots.get(s.id)!, v = at.current;
    setOpen(next);
    if (next.has(s.id)) { glide(fit([to, ...[...l.spots.values()].filter(x => x.parent === s.id)], win.w, win.h, 1)); return; }
    // What was pressed stays under the finger, and the rest moves around it.
    glide({ k: v.k, x: v.x + (s.x - to.x) * v.k, y: v.y + (s.y - to.y) * v.k });
  };
  const openAll = (all: boolean) => { const next = all ? allBranches(tables, links) : new Set<string>(); setOpen(next); setPicked(null); look(null, treeLayout(tables, links, next)); };

  // ── hands: drag, pinch, wheel, keys ──
  const fingers = useRef(new Map<number, { x: number; y: number }>()), dragged = useRef(false);
  const zoom = useCallback((by: number, cx: number, cy: number) => { const v = at.current, k = Math.min(2.5, Math.max(0.08, v.k * by)), r = k / v.k; put({ k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r }); }, [at, put]);
  const local = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  useEffect(() => {
    const el = box.current!, wheel = (e: WheelEvent) => {
      if (!full && !e.ctrlKey && !e.metaKey) return; // the page scrolls as usual
      e.preventDefault();
      const p = local(e);
      zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), p.x, p.y);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [full, zoom]);
  const down = (e: React.PointerEvent) => { fingers.current.set(e.pointerId, local(e)); if (fingers.current.size === 1) dragged.current = false; };
  const move = (e: React.PointerEvent) => {
    const f = fingers.current, old = f.get(e.pointerId);
    if (!old) return;
    const p = local(e), other = [...f].find(([id]) => id !== e.pointerId)?.[1];
    if (!dragged.current && Math.hypot(p.x - old.x, p.y - old.y) < 5) return;
    if (!dragged.current) { dragged.current = true; box.current!.setPointerCapture(e.pointerId); }
    f.set(e.pointerId, p);
    if (other) zoom(Math.hypot(p.x - other.x, p.y - other.y) / Math.max(1, Math.hypot(old.x - other.x, old.y - other.y)), (p.x + other.x) / 2, (p.y + other.y) / 2);
    const v = at.current, share = other ? 2 : 1;
    put({ ...v, x: v.x + (p.x - old.x) / share, y: v.y + (p.y - old.y) / share });
  };
  const lift = (e: React.PointerEvent) => { fingers.current.delete(e.pointerId); };
  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); }, was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", key);
    return () => { document.body.style.overflow = was; document.removeEventListener("keydown", key); };
  }, [full]);

  // ── what is lit ──
  const focus = over ?? picked, lit = useMemo(() => (focus && info.has(focus) ? near(focus) : null), [focus, info, near]);
  const rect = (id: string) => { const p = pos.get(id), s = layout.spots.get(id); return p && s ? { x: p.x, y: p.y, w: s.w, h: s.h, o: p.o } : null; };
  const lines: { key: string; d: string; kind: "branch" | "link" | "lit"; into?: boolean; o: number }[] = [];
  for (const b of layout.branches) { const a = rect(b.to), c = rect(b.from); if (a && c) lines.push({ key: `b${b.from}`, d: curve(a, c), kind: "branch", o: c.o * (lit ? 0.35 : 1) }); }
  for (const l of links) {
    const on = focus === l.from || focus === l.to;
    // In the tree the branches are the links; the others show for the table that is looked at. So do the many to the shop.
    if (!on && (mode === "tree" || lit || l.to === SHOP)) continue;
    const a = rect(l.from), b = rect(l.to);
    if (a && b) lines.push({ key: `${l.from}>${l.to}`, d: curve(a, b), kind: on ? "lit" : "link", into: focus === l.to, o: Math.min(a.o, b.o) });
  }
  const found = q.trim() ? tables.filter(t => `${t.name} ${plain(t.name)}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  const tool = "flex h-11 w-11 items-center justify-center text-white hover:bg-white/10";
  const chosen = picked ? info.get(picked) : undefined;

  return (
    <div className={full ? "fixed inset-0 z-50 flex flex-col bg-[#0a0a0a]" : "relative overflow-hidden rounded-3xl bg-[#0a0a0a]"}>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 p-3">
        <div className="flex rounded-xl bg-white/10 p-1" role="group" aria-label="View">
          {(["map", "tree"] as const).map(m => <button key={m} aria-pressed={mode === m} onClick={() => { if (m === "tree" && picked) setOpen(s => new Set([...s, ...pathTo(picked, tables, links)])); setMode(m); }} className={`h-8 rounded-lg px-4 text-[13px] font-semibold ${mode === m ? "bg-white text-black" : "text-neutral-300 hover:text-white"}`}>{m === "map" ? "Map" : "Tree"}</button>)}
        </div>
        <div className="relative min-w-0 flex-1 basis-40 sm:max-w-64">
          <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && found[0]) { pick(found[0].name); setQ(""); } }} aria-label="Find a table in the picture" placeholder="Find a table" className="h-10 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-[13.5px] text-white placeholder:text-neutral-500 focus:border-white/50 focus:outline-none" />
          {found.length > 0 && <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl border border-white/15 bg-[#171717] py-1 shadow-2xl">{found.map(t => <li key={t.name}><button onClick={() => { pick(t.name); setQ(""); }} className="flex min-h-10 w-full items-center justify-between gap-2 px-3 text-left text-[13px] text-white hover:bg-white/10"><span className="truncate">{plain(t.name)}</span><span className="truncate text-[11.5px] text-neutral-500">{t.group}</span></button></li>)}</ul>}
        </div>
        {mode === "tree" && <><button onClick={() => openAll(true)} className="h-10 rounded-xl border border-white/15 px-3 text-[13px] font-semibold text-white hover:bg-white/10">Open all</button><button onClick={() => openAll(false)} className="h-10 rounded-xl border border-white/15 px-3 text-[13px] font-semibold text-white hover:bg-white/10">Close all</button></>}
        <p className="ml-auto hidden text-[12.5px] text-neutral-400 lg:block">{tables.length} tables, {links.length} links</p>
      </div>
      <div className={`relative ${full ? "min-h-0 flex-1" : "h-[62dvh] min-h-[420px] lg:h-[72dvh]"}`}>
        <div ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift} onPointerLeave={e => { if (!dragged.current) lift(e); setOver(null); }} onClick={() => { if (!dragged.current) setPicked(null); }} style={{ touchAction: "none" }} className="absolute inset-0 cursor-grab select-none active:cursor-grabbing">
          <svg width="100%" height="100%" role="group" aria-label={`The database: ${tables.length} tables and ${links.length} links`} className={`dbmap ${moving ? "" : "dbmap-still"}`}>
            <defs><pattern id="dbmap-dots" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform={`translate(${view.x} ${view.y}) scale(${Math.max(0.5, view.k)})`}><circle cx="1" cy="1" r="1" fill="#262626" /></pattern></defs>
            <rect width="100%" height="100%" fill="url(#dbmap-dots)" />
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              {layout.boxes.map(b => <rect key={b.id} x={b.x} y={b.y} width={b.w} height={b.h} rx="20" fill="#111111" stroke="#262626" opacity={pos.get(b.id)?.o ?? 0} />)}
              {lines.map((l, i) => (
                <g key={l.key} opacity={l.o} fill="none">
                  <path d={l.d} stroke={l.kind === "lit" ? "#00D4F0" : "#6b6b6b"} strokeWidth={l.kind === "lit" ? 2 : 1.2} strokeOpacity={l.kind === "lit" ? 0.45 : l.kind === "branch" ? 0.9 : 0.6} />
                  <path d={l.d} pathLength={100} className="dbmap-flow" style={{ animationDuration: l.kind === "lit" ? "1.6s" : `${5 + (i % 5)}s`, animationDelay: `${-(i % 7) * 0.8}s` }} stroke={l.kind === "lit" ? "#A5F3FC" : "#00D4F0"} strokeWidth={l.kind === "lit" ? 3.5 : 2.2} strokeLinecap="round" strokeDasharray="3 97" strokeOpacity={l.kind === "lit" ? 1 : 0.8} />
                </g>
              ))}
              {[...layout.spots.values()].map(s => {
                const p = pos.get(s.id);
                return p && <Node key={s.id} s={s} p={p} tone={s.kind !== "table" ? (lit ? "far" : "plain") : s.id === picked || s.id === over ? "on" : lit ? (lit.has(s.id) ? "near" : "far") : "plain"} rows={info.get(s.id)?.rows} tree={mode === "tree"}
                  onPress={() => { if (dragged.current) return; if (s.kind === "table") pick(s.id === picked ? null : s.id); else if (s.kind === "area" && mode === "tree") toggle(s); else if (s.kind === "area") glide(fit(layout.boxes.filter(b => b.id === s.id), win.w, win.h, 1.4)); else look(null, layout); }}
                  onToggle={() => { if (!dragged.current) toggle(s); }} onOver={on => setOver(on && s.kind === "table" && !dragged.current ? s.id : null)} />;
              })}
            </g>
          </svg>
        </div>
        {chosen && <Details t={chosen} links={links} onPick={pick} onClose={() => setPicked(null)} onOpen={() => go(`/database/${chosen.name}`)} />}
      </div>
      <div className="flex justify-center border-t border-white/10 lg:absolute lg:bottom-14 lg:left-3 lg:flex-col lg:overflow-hidden lg:rounded-xl lg:border lg:border-white/15 lg:bg-[#171717]">
        <button className={tool} aria-label="Closer" onClick={() => glide({ ...zoomed(at.current, 1.5, win) })}><Icon name="plus" size={16} /></button>
        <button className={tool} aria-label="Further away" onClick={() => glide({ ...zoomed(at.current, 1 / 1.5, win) })}><Icon name="minus" size={16} /></button>
        <button className={tool} aria-label="Show everything" title="Show everything" onClick={() => { setPicked(null); look(null, layout); }}><Icon name="grid" size={16} /></button>
        <button className={tool} aria-label={moving ? "Stop the movement" : "Start the movement"} onClick={() => setMoving(m => !m)}><Icon name={moving ? "pause" : "play"} size={16} /></button>
        <button className={tool} aria-label={full ? "Leave full screen" : "Full screen"} onClick={() => setFull(f => !f)}><Icon name={full ? "x" : "external"} size={16} /></button>
      </div>
      <p className="border-t border-white/10 px-4 py-2.5 text-[12px] text-neutral-400">Light runs from a table to the one it belongs to. Press a table to see its links{mode === "tree" ? ", or + to open a branch" : ""}. Drag to move{full ? ", scroll to zoom" : ", pinch or Ctrl and scroll to zoom"}. {mode === "map" ? "Links to the shop show only when you press a table, because so many tables have one." : ""}</p>
    </div>
  );
}
const zoomed = (v: View, by: number, win: { w: number; h: number }): View => { const k = Math.min(2.5, Math.max(0.08, v.k * by)), r = k / v.k; return { k, x: win.w / 2 - (win.w / 2 - v.x) * r, y: win.h / 2 - (win.h / 2 - v.y) * r }; };

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
function Node({ s, p, tone, rows, tree, onPress, onToggle, onOver }: { s: Spot; p: Pt; tone: "plain" | "on" | "near" | "far"; rows?: number; tree: boolean; onPress: () => void; onToggle: () => void; onOver: (on: boolean) => void }) {
  const key = (f: () => void) => (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); f(); } };
  const head = s.kind === "area" && !tree, fill = s.kind === "root" ? "#00D4F0" : tone === "on" ? "#ffffff" : s.kind === "area" ? (head ? "transparent" : "#262626") : "#171717";
  const ink = s.kind === "root" || tone === "on" ? "#0a0a0a" : "#fafafa", edge = tone === "near" ? "#00D4F0" : tone === "on" ? "#ffffff" : head ? "transparent" : "#404040";
  const left = s.side === -1, knob = left ? 0 : s.w, branches = s.open !== undefined, textX = s.kind === "root" ? s.w / 2 : head ? 2 : left && branches ? 26 : 12;
  return (
    <g transform={`translate(${p.x} ${p.y})`} opacity={p.o * (tone === "far" ? 0.22 : 1)} style={{ transition: "opacity .25s" }}>
      <g role="button" tabIndex={0} aria-label={s.kind === "table" ? `${s.label}, ${count(rows ?? 0)} rows` : s.label} aria-expanded={s.kind === "area" && tree ? s.open : undefined} onClick={e => { e.stopPropagation(); onPress(); }} onKeyDown={key(onPress)} onPointerEnter={e => { if (e.pointerType === "mouse") onOver(true); }} onPointerLeave={() => onOver(false)} className="dbmap-node cursor-pointer outline-none">
        <rect width={s.w} height={s.h} rx={s.kind === "root" ? 16 : 10} fill={fill} stroke={edge} strokeWidth={tone === "near" ? 1.8 : 1.2} />
        <text x={textX} y={s.h / 2} dy="0.35em" textAnchor={s.kind === "root" ? "middle" : "start"} fill={ink} fontSize={s.kind === "root" ? 17 : head ? 17 : 13} fontWeight={s.kind === "table" ? 600 : 700}>{short(s.label, head ? 34 : 21)}</text>
        {s.kind === "table" && !branches && <text x={s.w - 10} y={s.h / 2} dy="0.35em" textAnchor="end" fill={tone === "on" ? "#525252" : "#8a8a8a"} fontSize="11">{count(rows ?? 0)}</text>}
      </g>
      {branches && (
        <g role="button" tabIndex={0} aria-label={s.open ? `Close ${s.label}` : `Open ${s.label}: ${s.closed} more`} onClick={e => { e.stopPropagation(); onToggle(); }} onKeyDown={key(onToggle)} className="dbmap-node cursor-pointer outline-none">
          <rect x={knob - 17} y={s.h / 2 - 12} width={34} height={24} rx={12} fill={s.open ? "#0a0a0a" : "#00D4F0"} stroke={s.open ? "#737373" : "#00D4F0"} />
          <text x={knob} y={s.h / 2} dy="0.35em" textAnchor="middle" fontSize="11.5" fontWeight="700" fill={s.open ? "#fafafa" : "#0a0a0a"}>{s.open ? "−" : `+${s.closed}`}</text>
        </g>
      )}
    </g>
  );
}

function Details({ t, links, onPick, onClose, onOpen }: { t: DatabaseOverview["tables"][number]; links: { from: string; to: string }[]; onPick: (id: string) => void; onClose: () => void; onOpen: () => void }) {
  const to = links.filter(l => l.from === t.name).map(l => l.to), from = links.filter(l => l.to === t.name).map(l => l.from);
  const list = (title: string, names: string[]) => names.length > 0 && (
    <div><p className="mb-1.5 text-[11.5px] font-semibold text-neutral-400">{title} ({names.length})</p><div className="flex flex-wrap gap-1.5">{names.map(n => <button key={n} onClick={() => onPick(n)} className="min-h-8 rounded-lg border border-white/15 px-2.5 text-[12.5px] font-medium text-white hover:border-brand">{plain(n)}</button>)}</div></div>
  );
  return (
    <aside aria-label={plain(t.name)} className="dbmap-in absolute inset-x-3 bottom-3 max-h-[45%] overflow-y-auto rounded-2xl border border-white/15 bg-[#171717]/95 p-4 text-white shadow-2xl lg:inset-x-auto lg:bottom-auto lg:right-3 lg:top-3 lg:max-h-[calc(100%-24px)] lg:w-72">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h2 className="text-[16px] font-bold">{plain(t.name)}</h2><p className="break-all font-mono text-[11px] text-neutral-400">{t.name}</p></div><button onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-white/10 hover:text-white"><Icon name="x" size={16} /></button></div>
      <p className="mb-3 mt-1 text-[12.5px] text-neutral-300">{t.group}, about {count(t.rows)} rows, {size(t.bytes)}</p>
      <div className="space-y-3">
        {list("Belongs to", to)}
        {list("Belongs to it", from)}
        {!to.length && !from.length && <p className="text-[12.5px] text-neutral-400">No other table is linked to this one.</p>}
        {t.scope !== "closed" && <Button variant="brand" size="sm" block onClick={onOpen}>Open this table</Button>}
      </div>
    </aside>
  );
}
