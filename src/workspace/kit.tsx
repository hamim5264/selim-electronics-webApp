// Shared building blocks for the Super Admin workspace (phase B).
import { BUSINESSES } from "@devengine/core/business";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useMockDb } from "../data/mock/store";
import { apiOn } from "../api/config";
import { usePlatformSession } from "../api/platformSession";
import type { PlatformMember } from "../data/types";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { Dialog } from "../ui/Sheet";
import { roleCan, type Permission } from "./logic";
import { currentMember } from "./actions";
import type { ExportFormat } from "./export";

// ── navigation ──────────────────────────────────────────────────────────────────
export type WsRoute = { section: string; id?: string; tab?: string };
type WsCtx = { route: WsRoute; go: (path: string) => void; openShopAdmin: (slug: string) => void; openStorefront: (slug: string) => void };
export const WsNav = createContext<WsCtx>({ route: { section: "overview" }, go: () => {}, openShopAdmin: () => {}, openStorefront: () => {} });
export const useWs = () => useContext(WsNav);

export function useMember(): PlatformMember {
  return apiOn("platform") ? useServerMember() : useMockMember(); // the flag is fixed per build
}
function useMockMember(): PlatformMember {
  return useMockDb(db => currentMember(db));
}
/** API mode: the signed-in DevEngine staff member, from the server. */
function useServerMember(): PlatformMember {
  const user = usePlatformSession().user;
  return { id: user?.id ?? "", name: user?.name ?? "", email: user?.email ?? "", avatar: user?.avatar, role: (user?.role ?? "viewer") as PlatformMember["role"], totp: true, status: "active" };
}
/** Permission check for the signed-in platform member. */
export function useCan(): (p: Permission) => boolean {
  const m = useMember();
  return p => roleCan(m.role, p);
}

// ── layout ──────────────────────────────────────────────────────────────────────
export function Card({ title, subtitle, actions, children, className = "", pad = true }: { title?: React.ReactNode; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-neutral-200 bg-white ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            {title && <h2 className="text-[14.5px] font-bold text-black">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[12.5px] text-neutral-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={pad ? "p-4 sm:p-5" : ""}>{children}</div>
    </section>
  );
}

/** Underlined tab strip that scrolls sideways on phones. */
export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number }[] }) {
  // on a phone the chosen tab can be past the edge
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current, on = el?.querySelector<HTMLElement>("[aria-selected=true]");
    if (el && on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [value]);
  return (
    <div ref={box} role="tablist" className="-mx-4 flex gap-1 overflow-x-auto border-b border-neutral-200 px-4 sm:mx-0 sm:px-0">
      {tabs.map(t => (
        <button
          key={t.value}
          role="tab"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
          className={`relative flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-[13.5px] font-semibold transition-colors ${t.value === value ? "text-black" : "text-neutral-500 hover:text-black"}`}
        >
          {t.label}
          {t.count !== undefined && <span className={`rounded-full px-1.5 py-px text-[11px] ${t.value === value ? "bg-black text-white" : "bg-neutral-100 text-neutral-600"}`}>{t.count}</span>}
          {t.value === value && <span className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-full bg-brand" />}
        </button>
      ))}
    </div>
  );
}

export function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-[13px]">
      <span className="text-neutral-500">{k}</span>
      <span className="min-w-0 text-right font-medium text-black">{v}</span>
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex h-10 min-w-0 flex-1 basis-full items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 focus-within:border-black sm:basis-auto sm:max-w-xs">
      <Icon name="search" size={15} className="text-neutral-400" />
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-neutral-400" />
      {value && <button onClick={() => onChange("")} aria-label="Clear" className="text-neutral-400 hover:text-black"><Icon name="x" size={14} /></button>}
    </label>
  );
}

export function FilterSelect({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string }) {
  return (
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value)} className="h-10 rounded-xl border border-neutral-200 bg-white px-3 text-[13px] font-medium text-black focus:border-black focus:outline-none">
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Textarea({ label, value, onChange, rows = 3, placeholder, hint }: { label: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; hint?: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[12.5px] font-semibold text-neutral-800">{label}</span>
      <textarea value={value} onChange={e => onChange(e.target.value)} rows={rows} placeholder={placeholder} className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[14px] text-black placeholder:text-neutral-400 focus:border-black focus:outline-none focus:ring-4 focus:ring-black/5" />
      {hint && <span className="block text-[12px] text-neutral-500">{hint}</span>}
    </label>
  );
}

/** Notice shown in place of an action the signed-in role may not perform. */
export function NoPermission({ what }: { what: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-600">
      <Icon name="lock" size={13} /> Your role can view but not {what}.
    </div>
  );
}

// ── reason dialog (every risky action needs a reason, doc §5) ──────────────────
export function ReasonDialog({ open, onClose, title, body, confirmLabel, danger, minLength = 10, onConfirm, children, label = "Reason (saved to the audit log)", valid = true }: {
  open: boolean; onClose: () => void; title: string; body?: React.ReactNode; confirmLabel: string; danger?: boolean; minLength?: number;
  onConfirm: (reason: string) => void; children?: React.ReactNode; label?: string;
  /** false while a field in `children` isn't filled in right */
  valid?: boolean;
}) {
  const [reason, setReason] = useState("");
  const ok = reason.trim().length >= minLength;
  const close = () => { setReason(""); onClose(); };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      footer={<>
        <Button variant="secondary" onClick={close}>Cancel</Button>
        <Button variant={danger ? "danger" : "primary"} disabled={!ok || !valid} onClick={() => { onConfirm(reason.trim()); close(); }}>{confirmLabel}</Button>
      </>}
    >
      <div className="space-y-4">
        {body && <div className="text-[13.5px] leading-relaxed text-neutral-600">{body}</div>}
        {children}
        <Textarea label={label} value={reason} onChange={setReason} hint={ok ? "Looks good." : `At least ${minLength} characters (${reason.trim().length}/${minLength}).`} />
      </div>
    </Dialog>
  );
}

// ── tiny SVG charts (no chart library in phase B) ──────────────────────────────
export function LineChart({ points, height = 160, format }: { points: { label: string; value: number }[]; height?: number; format: (v: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 600;
  const max = Math.max(1, ...points.map(p => p.value)) * 1.12;
  const min = Math.min(0, ...points.map(p => p.value)) * 1.12; // a day can end below zero (cash flow, profit)
  const step = Math.ceil(points.length / 11);
  const x = (i: number) => (points.length === 1 ? w / 2 : 16 + (i * (w - 32)) / (points.length - 1));
  const y = (v: number) => height - 24 - ((v - min) / (max - min)) * (height - 40);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${d} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const h = hover ?? points.length - 1;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${w} ${height}`} className="h-auto w-full" role="img" aria-label="Trend chart" onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="ws-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#00D4F0" stopOpacity="0.25" />
            <stop offset="1" stopColor="#00D4F0" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map(f => <line key={f} x1="0" x2={w} y1={y(max * f / 1.12)} y2={y(max * f / 1.12)} stroke="#f0f0f0" />)}
        {min < 0 && <line x1="0" x2={w} y1={y(0)} y2={y(0)} stroke="#a3a3a3" />}
        <path d={area} fill="url(#ws-area)" />
        <path d={d} fill="none" stroke="#00A9CC" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <g key={i}>
            <rect x={x(i) - w / points.length / 2} y="0" width={w / points.length} height={height} fill="transparent" onMouseEnter={() => setHover(i)} />
            {i % step === 0 && <text x={x(i)} y={height - 6} textAnchor="middle" className="fill-neutral-400 text-[11px]">{p.label}</text>}
          </g>
        ))}
        <line x1={x(h)} x2={x(h)} y1="8" y2={height - 24} stroke="#0a0a0a" strokeDasharray="3 3" strokeOpacity="0.25" />
        <circle cx={x(h)} cy={y(points[h].value)} r="5" fill="#0a0a0a" stroke="#00D4F0" strokeWidth="2.5" />
      </svg>
      <div className="pointer-events-none absolute left-2 top-0 rounded-lg bg-black px-2.5 py-1 text-[12px] font-semibold text-white">
        {points[h].label} · {format(points[h].value)}
      </div>
    </div>
  );
}

/** Horizontal bars with labels; the largest bar is cyan, the rest black. */
export function BarList({ rows, format }: { rows: { label: string; value: number; hint?: string }[]; format?: (v: number) => string }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map(r => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
            <span className="truncate font-medium text-black">{r.label}</span>
            <span className="shrink-0 tabular-nums text-neutral-600">{format ? format(r.value) : r.value}{r.hint ? ` · ${r.hint}` : ""}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100">
            <div className={`h-full rounded-full ${r.value === max ? "bg-brand" : "bg-black"}`} style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function HealthPill({ score }: { score: number | null }) {
  if (score === null) return <span className="inline-flex min-w-[42px] justify-center rounded-full border border-neutral-200 px-2 py-0.5 text-[12px] font-semibold text-neutral-400" title="Not counted yet: it is counted every hour">—</span>;
  const band = score >= 70 ? "bg-cyan-50 text-cyan-800 border-cyan-200" : score >= 40 ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-red-50 text-red-700 border-red-200";
  return <span className={`inline-flex min-w-[42px] justify-center rounded-full border px-2 py-0.5 text-[12px] font-bold tabular-nums ${band}`} title={score >= 70 ? "Healthy" : score >= 40 ? "At risk" : "Critical"}>{score}</span>;
}

// ── export (CSV / PDF) ──────────────────────────────────────────────────────────
export { downloadCsv } from "./export";

/**
 * "Export" button with a CSV / PDF menu. `onExport` builds and saves the file;
 * the PDF path is async (jsPDF loads on first use), so the button shows a spinner meanwhile.
 */
export function ExportMenu({ onExport, label = "Export", size = "md", variant = "secondary", align = "right", disabled }: {
  onExport: (format: ExportFormat) => void | Promise<void>;
  label?: string;
  size?: "sm" | "md";
  variant?: "secondary" | "primary" | "brand";
  align?: "left" | "right";
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const run = async (f: ExportFormat) => {
    setOpen(false);
    setBusy(f);
    try { await onExport(f); } finally { setBusy(null); }
  };
  const item = (f: ExportFormat, title: string, sub: string) => (
    <button role="menuitem" onClick={() => run(f)} className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-neutral-100">
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[10.5px] font-bold ${f === "pdf" ? "bg-black text-brand" : "border border-neutral-200 text-black"}`}>{f === "xlsx" ? "XLS" : f.toUpperCase()}</span>
      <span className="min-w-0"><span className="block text-[13px] font-semibold text-black">{title}</span><span className="block text-[11.5px] text-neutral-500">{sub}</span></span>
    </button>
  );
  return (
    <div ref={ref} className="relative">
      <Button variant={variant} size={size} icon="arrowDown" iconRight="chevronDown" loading={!!busy} disabled={disabled} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>{busy ? (busy === "pdf" ? "Preparing PDF" : "Exporting") : label}</Button>
      {open && (
        <div role="menu" className={`absolute top-full z-40 mt-1.5 w-56 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-xl ${align === "right" ? "right-0" : "left-0"}`}>
          {item("pdf", "PDF document", "Branded, ready to print")}
          {item("xlsx", "Excel file", "Ready to add up and sort")}
          {item("csv", "CSV file", "For other programs")}
        </div>
      )}
    </div>
  );
}

/** "3h 20m" style countdown / age from minutes. */
export function duration(mins: number): string {
  const m = Math.abs(Math.round(mins));
  if (m < 60) return `${m}m`;
  if (m < 60 * 48) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${Math.floor(m / 1440)}d`;
}

/** "3d ago" / "৩ দিন আগে". Super Admin passes no language (English); shop screens pass `bn` and their digit formatter. */
export function relTime(iso: string, now: Date, bn = false, num: (n: number) => string = String): string {
  const mins = (now.getTime() - new Date(iso).getTime()) / 60000;
  if (!bn) {
    if (mins < -1) return `in ${duration(-mins)}`;
    if (mins < 1) return "just now";
    return `${duration(mins)} ago`;
  }
  const m = Math.abs(Math.round(mins));
  const span = m < 60 ? `${num(m)} মিনিট` : m < 60 * 48 ? `${num(Math.floor(m / 60))} ঘণ্টা ${num(m % 60)} মিনিট` : `${num(Math.floor(m / 1440))} দিন`;
  if (mins < -1) return `${span} পরে`;
  if (mins < 1) return "এইমাত্র";
  return `${span} আগে`;
}

export const VERTICAL_LABEL: Record<string, string> = Object.fromEntries(BUSINESSES.map(b => [b.key, b.en]));
