// Small display components: Money, Num, DateText, StatusBadge, StatCard, UsageMeter, PageHeader, Tabs.
import { useLocale } from "../i18n";
import Icon from "./Icon";

export function Money({ paisa, decimals, className = "" }: { paisa: number; decimals?: 0 | 2; className?: string }) {
  const { money } = useLocale();
  return <span className={`tabular-nums ${className}`}>{money(paisa, { decimals })}</span>;
}
export function Num({ value, decimals, className = "" }: { value: number; decimals?: number; className?: string }) {
  const { num } = useLocale();
  return <span className={`tabular-nums ${className}`}>{num(value, decimals)}</span>;
}
export function DateText({ iso, time }: { iso: string; time?: boolean }) {
  const { date } = useLocale();
  return <time dateTime={iso}>{date(iso, time)}</time>;
}

export type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "dark";
const TONE: Record<Tone, string> = {
  neutral: "bg-neutral-100 text-neutral-700 border-neutral-200",
  brand: "bg-cyan-50 text-cyan-800 border-cyan-200",
  success: "bg-cyan-50 text-cyan-800 border-cyan-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  danger: "bg-red-50 text-red-700 border-red-200",
  dark: "bg-black text-white border-black",
};
/** Status is shown by text + dot, never by colour alone. */
export function StatusBadge({ tone = "neutral", children, dot = true }: { tone?: Tone; children: React.ReactNode; dot?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold ${TONE[tone]}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function StatCard({ label, value, sub, trend, icon }: { label: string; value: React.ReactNode; sub?: React.ReactNode; trend?: "up" | "down"; icon?: string }) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{label}</span>
        {icon && <span className="text-neutral-400"><Icon name={icon} size={16} /></span>}
      </div>
      <div className="mt-2 text-[24px] font-bold tracking-tight text-black sm:text-[28px]">{value}</div>
      {sub && (
        <div className={`mt-1 flex items-center gap-1 text-[12px] ${trend === "down" ? "text-red-600" : trend === "up" ? "text-cyan-700" : "text-neutral-500"}`}>
          {trend && <Icon name={trend === "up" ? "arrowUp" : "arrowDown"} size={12} />}
          {sub}
        </div>
      )}
    </div>
  );
}

export function Meter({ used, max, state }: { used: number; max: number; state: "ok" | "warn" | "full" }) {
  const pct = max <= 0 ? (used > 0 ? 100 : 0) : Math.min(100, Math.round((used / max) * 100));
  const bar = state === "full" ? "bg-red-600" : state === "warn" ? "bg-amber-500" : "bg-brand-deep";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${bar}`} style={{ width: max === -1 ? "6%" : `${pct}%` }} />
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: string; actions?: React.ReactNode; eyebrow?: string }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{eyebrow}</div>}
        <h1 className="text-[22px] font-bold tracking-tight text-black sm:text-[26px]">{title}</h1>
        {subtitle && <p className="mt-1 text-[13.5px] text-neutral-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 sm:max-w-[60%] sm:shrink-0 sm:justify-end">{actions}</div>}
    </div>
  );
}

export function SegmentedControl<T extends string>({ value, onChange, options, size = "md" }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; size?: "sm" | "md" }) {
  return (
    <div role="tablist" className="inline-flex max-w-full overflow-x-auto rounded-xl border border-neutral-200 bg-neutral-50 p-1">
      {options.map(o => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={`whitespace-nowrap rounded-lg font-semibold transition-colors ${size === "sm" ? "px-2.5 py-1 text-[12px]" : "px-3.5 py-1.5 text-[13px]"} ${o.value === value ? "bg-black text-white" : "text-neutral-600 hover:text-black"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
