import { Btn, Input, Modal } from "./primitives";
import { Icon, fmt, icons } from "./icons";
import { useState } from "react";

export function SelectField({ label, value, onChange, options }: { label?: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label className="text-[12px] font-medium text-[var(--foreground)]">{label}</label>}
      <select value={value} onChange={e => onChange(e.target.value)} className="h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] text-[var(--foreground)] focus:outline-none focus:border-[var(--foreground)] transition-all">
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle: string; actions: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div><h1 className="text-[20px] font-semibold tracking-tight text-[var(--foreground)]">{title}</h1><p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">{subtitle}</p></div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

export function KpiRow({ cards }: { cards: { label: string; value: string; sub?: string; warn?: boolean; err?: boolean }[] }) {
  return (
    <div className="kpi-row grid gap-3 sm:gap-4" style={{ ["--kpi-cols" as string]: String(cards.length) }}>
      {cards.map(c => (
        <div key={c.label} className="border border-[var(--border)] rounded-xl p-4 bg-[var(--card)]">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">{c.label}</div>
          <div className={`text-[22px] font-semibold tracking-tight ${c.err ? "text-[var(--error)]" : c.warn ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{c.value}</div>
          {c.sub && <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">{c.sub}</div>}
        </div>
      ))}
    </div>
  );
}

export function FilterBar({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center gap-3 flex-wrap">{children}</div>;
}

export function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return <button onClick={onClick} className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${active ? "bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] shadow-sm" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{label}</button>;
}

export function DropFilter({ label }: { label: string }) {
  return <div className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[var(--border)] text-[12px] text-[var(--muted-foreground)] cursor-pointer hover:bg-[var(--secondary)] transition-colors">{label} <Icon d={icons.chevronDown} size={12} /></div>;
}

export function TableWrap({ head, children, footer }: { head: { label: string; right?: boolean }[]; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--border)] overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">
          {head.map(h => <th key={h.label} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${h.right ? "text-right" : "text-left"}`}>{h.label}</th>)}
        </tr></thead>
        <tbody>{children}</tbody>
      </table>
      {footer && <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--border)] bg-[var(--secondary)]">{footer}</div>}
    </div>
  );
}

export function Pagination({ total, current = 1 }: { total: number; current?: number }) {
  return (
    <div className="flex items-center gap-1">
      <button className="h-7 w-7 flex items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted-foreground)] disabled:opacity-40" disabled={current === 1}><Icon d={icons.chevronLeft} size={13} /></button>
      {[1, 2, 3].map(p => <button key={p} className={`h-7 min-w-7 px-2 flex items-center justify-center rounded-md text-[12px] transition-colors ${p === current ? "bg-[var(--foreground)] text-[var(--background)]" : "border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--background)]"}`}>{p}</button>)}
      <span className="text-[12px] text-[var(--muted-foreground)] px-1">…</span>
      <button className="h-7 w-7 flex items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={13} /></button>
    </div>
  );
}

export function PaymentModal({ open, onClose, title, outstanding }: { open: boolean; onClose: () => void; title: string; outstanding: number }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Cash");
  const [ref, setRef] = useState("");
  const methods = ["Cash", "Bank", "bKash", "Nagad", "Other"];
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 mb-4 flex justify-between text-[13px]">
        <span className="text-[var(--muted-foreground)]">Outstanding payable</span>
        <span className="font-bold text-[var(--warning)]">{fmt(outstanding)}</span>
      </div>
      <div className="space-y-3">
        <Input label="Amount" type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder={String(outstanding)} />
        <div><div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Payment method</div><div className="flex flex-wrap gap-1.5">{methods.map(m => <button key={m} onClick={() => setMethod(m)} className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-all ${method === m ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{m}</button>)}</div></div>
        <Input label="Reference (optional)" value={ref} onChange={e => setRef(e.target.value)} placeholder="e.g. PAY-0083" />
        <Input label="Date" type="date" defaultValue="2026-09-04" />
      </div>
      <div className="flex gap-2 justify-end mt-5">
        <Btn variant="secondary" onClick={onClose}>Cancel</Btn>
        <Btn variant="primary" onClick={onClose}>Record Payment</Btn>
      </div>
    </Modal>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TOGGLE PRIMITIVE
// ══════════════════════════════════════════════════════════════════════════════
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="flex items-center gap-2.5 cursor-pointer select-none">
      <button role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 transition-colors duration-200 ${checked ? "bg-[var(--foreground)] border-[var(--foreground)]" : "bg-[var(--secondary)] border-[var(--border)]"}`}>
        <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform duration-200 ${checked ? "translate-x-3.5" : "translate-x-0.5"}`} />
      </button>
      {label && <span className="text-[13px] text-[var(--foreground)]">{label}</span>}
    </label>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 06 — PRODUCTS / CATALOG MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

export function WorkspacePageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="flex flex-wrap items-end justify-between gap-4"><div>{eyebrow && <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--muted-foreground)]">{eyebrow}</div>}<h1 className="text-[24px] font-bold tracking-tight text-[var(--foreground)]">{title}</h1><p className="mt-1 text-[13px] text-[var(--muted-foreground)]">{description}</p></div>{action}</div>;
}

