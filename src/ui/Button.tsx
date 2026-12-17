import Icon from "./Icon";

type Variant = "primary" | "secondary" | "ghost" | "brand" | "danger";
type Size = "sm" | "md" | "lg";

const V: Record<Variant, string> = {
  primary: "bg-black text-white hover:bg-neutral-800 disabled:bg-neutral-300",
  secondary: "border border-neutral-200 bg-white text-black hover:border-black disabled:text-neutral-400",
  ghost: "text-neutral-700 hover:bg-neutral-100 hover:text-black disabled:text-neutral-400",
  brand: "bg-brand text-black hover:bg-brand-deep disabled:opacity-50",
  danger: "bg-red-600 text-white hover:bg-red-700 disabled:opacity-50",
};
const S: Record<Size, string> = {
  sm: "h-8 gap-1.5 rounded-lg px-3 text-[12.5px]",
  md: "h-10 gap-2 rounded-xl px-4 text-[13.5px]",
  lg: "h-12 gap-2 rounded-xl px-5 text-[15px]",
};

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  icon?: string;
  iconRight?: string;
  loading?: boolean;
  block?: boolean;
};

export default function Button({ variant = "primary", size = "md", icon, iconRight, loading, block, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-deep disabled:cursor-not-allowed ${V[variant]} ${S[size]} ${block ? "w-full min-w-0" : "shrink-0"} ${className}`}
    >
      {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : icon && <Icon name={icon} size={size === "sm" ? 14 : 16} />}
      {children}
      {iconRight && <Icon name={iconRight} size={size === "sm" ? 14 : 16} />}
    </button>
  );
}

export function IconButton({ icon, label, className = "", badge, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string; badge?: number | boolean }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-black focus-visible:outline-2 focus-visible:outline-brand-deep ${className}`}
    >
      <Icon name={icon} size={18} />
      {typeof badge === "number" && badge > 0 ? (
        <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-bold text-black ring-2 ring-white">{badge}</span>
      ) : badge === true ? (
        <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />
      ) : null}
    </button>
  );
}
