import { Icon, icons } from "./icons";
import { useToast } from "../Toast";

export interface BtnProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "tertiary" | "ghost" | "destructive";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
}
export function Btn({ variant = "primary", size = "md", loading, iconLeft, iconRight, children, className = "", disabled, onClick, type, ...props }: BtnProps) {
  const toast = useToast();
  // Legacy screens have buttons whose action arrives in a later phase; say so instead of doing nothing.
  const handle = onClick ?? (type === "submit" ? undefined : () => toast(`${typeof children === "string" ? children : "This action"} — demo only, arrives with this module's phase`, "info"));
  const base = "inline-flex items-center justify-center gap-2 font-medium tracking-tight select-none transition-all duration-150 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed";
  const sizes: Record<string, string> = { sm: "h-[34px] px-3 text-[13px]", md: "h-[40px] px-4 text-[14px]", lg: "h-[46px] px-5 text-[15px]" };
  const variants: Record<string, string> = {
    primary: "bg-[var(--foreground)] text-[var(--background)] hover:opacity-80",
    secondary: "bg-transparent text-[var(--foreground)] border border-[var(--border)] hover:bg-[var(--secondary)]",
    tertiary: "bg-[var(--secondary)] text-[var(--foreground)] hover:bg-[var(--border)]",
    ghost: "bg-transparent text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]",
    destructive: "bg-[var(--error)] text-white hover:opacity-80",
  };
  return (
    <button type={type} className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} disabled={disabled || loading} onClick={handle} {...props}>
      {loading ? <Spinner size={14} /> : iconLeft}
      {children}
      {!loading && iconRight}
    </button>
  );
}

export function IconBtn({ icon, label, size = "md", active }: { icon: React.ReactNode; label: string; size?: "sm" | "md"; active?: boolean }) {
  const sz = size === "sm" ? "size-[28px]" : "size-[34px]";
  return (
    <button title={label} className={`${sz} inline-flex items-center justify-center rounded-md transition-all duration-150 ${active ? "bg-[var(--secondary)] text-[var(--foreground)]" : "text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"}`}>
      {icon}
    </button>
  );
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string; error?: string; success?: boolean; iconLeft?: React.ReactNode; iconRight?: React.ReactNode;
}
export function Input({ label, error, success, iconLeft, iconRight, className = "", ...props }: InputProps) {
  const border = error ? "border-[var(--error)] focus:ring-[var(--error)]/20" : success ? "border-[var(--success)] focus:ring-[var(--success)]/20" : "border-[var(--border)] focus:border-[var(--foreground)] focus:ring-[var(--foreground)]/10";
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label className="text-[13px] font-medium text-[var(--foreground)]">{label}</label>}
      <div className="relative">
        {iconLeft && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]">{iconLeft}</span>}
        <input className={`h-[40px] w-full rounded-lg border bg-[var(--background)] text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] transition-all duration-150 focus:outline-none focus:ring-2 disabled:opacity-50 ${iconLeft ? "pl-9" : "px-3"} ${iconRight ? "pr-9" : "pr-3"} ${border} ${className}`} {...props} />
        {iconRight && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]">{iconRight}</span>}
      </div>
      {error && <span className="text-[11px] text-[var(--error)]">{error}</span>}
    </div>
  );
}

export type BadgeVariant = "default" | "success" | "warning" | "error" | "info" | "muted" | "partial";
export function Badge({ variant = "default", children, dot }: { variant?: BadgeVariant; children: React.ReactNode; dot?: boolean }) {
  const styles: Record<BadgeVariant, string> = {
    default: "bg-[var(--secondary)] text-[var(--foreground)] border-[var(--border)]",
    success: "bg-[var(--success-bg)] text-[var(--success)] border-[var(--success-border)]",
    warning: "bg-[var(--warning-bg)] text-[var(--warning)] border-[var(--warning-border)]",
    error: "bg-[var(--error-bg)] text-[var(--error)] border-[var(--error-border)]",
    info: "bg-[var(--info-bg)] text-[var(--info)] border-[var(--info-border)]",
    muted: "bg-transparent text-[var(--muted-foreground)] border-[var(--border)]",
    partial: "bg-amber-50 text-amber-700 border-amber-200",
  };
  const dotColor: Record<BadgeVariant, string> = {
    default: "bg-[var(--foreground)]", success: "bg-[var(--success)]", warning: "bg-[var(--warning)]",
    error: "bg-[var(--error)]", info: "bg-[var(--info)]", muted: "bg-[var(--muted-foreground)]", partial: "bg-amber-500",
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-wide ${styles[variant]}`}>
      {dot && <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotColor[variant]}`} />}
      {children}
    </span>
  );
}

export function Modal({ open, onClose, title, children, size = "md" }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; size?: "sm" | "md" | "lg" | "xl" }) {
  if (!open) return null;
  const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`relative w-full ${widths[size]} bg-[var(--background)] border border-[var(--border)] rounded-xl shadow-[var(--shadow-lg)] overflow-hidden`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <h2 className="text-[14px] font-semibold text-[var(--foreground)] tracking-tight">{title}</h2>
          <button onClick={onClose} className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"><Icon d={icons.x} size={16} /></button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <svg className="animate-spin" width={size} height={size} viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="50 30" /></svg>;
}
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-[var(--secondary)] ${className}`} />;
}
export function Checkbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button role="checkbox" aria-checked={checked} onClick={() => onChange(!checked)} className={`h-4 w-4 shrink-0 rounded border transition-all duration-150 flex items-center justify-center ${checked ? "bg-[var(--foreground)] border-[var(--foreground)]" : "border-[var(--border)]"}`}>
      {checked && <svg width="10" height="8" viewBox="0 0 10 8" fill="none"><path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    </button>
  );
}

// ─── Global Search ────────────────────────────────────────────────────────────
