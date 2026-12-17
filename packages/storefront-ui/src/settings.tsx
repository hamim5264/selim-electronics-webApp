"use client";
// Reading what a shop wrote in a section, and the frame every section stands in.
import type { SectionItem } from "@devengine/core/storefront";
import { useLocale } from "./locale";

export type S = Record<string, unknown>;
export const str = (s: S, k: string) => (typeof s[k] === "string" ? (s[k] as string) : "");
export const arr = <T,>(s: S, k: string) => (Array.isArray(s[k]) ? (s[k] as T[]) : []);
export const numOf = (s: S, k: string, d: number) => (typeof s[k] === "number" ? (s[k] as number) : d);
export function useBi() {
  const { bn } = useLocale();
  return (s: S | SectionItem, k: string) => { const r = s as S; return bn && str(r, `${k}Bn`) ? str(r, `${k}Bn`) : str(r, k); };
}
export const Wrap = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <section className={`mx-auto max-w-[1240px] px-4 py-6 sm:py-8 ${className}`}>{children}</section>;
export const Title = ({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) => (
  <div className="mb-4 flex items-end justify-between gap-3"><h2 className="sf-h2 text-[1.35em] font-bold tracking-tight">{children}</h2>{action}</div>
);
/** A full-width band with room around it. `tone`: plain, tint or dark (white text on the main colour). */
export function Band({ tone = "plain", title, text, children, className = "" }: { tone?: string; title?: string; text?: string; children: React.ReactNode; className?: string }) {
  const bg = tone === "dark" ? "bg-[var(--sf-primary)] text-white" : tone === "tint" ? "bg-[color-mix(in_srgb,var(--sf-primary)_6%,var(--sf-bg))]" : "";
  return (
    <section className={`${bg} ${className}`}>
      <div className="mx-auto max-w-[1240px] px-4 py-12 sm:py-16">
        {(title || text) && <div className="sf-in mb-7 max-w-2xl sm:mb-9">{title && <h2 className="text-[clamp(1.5em,3.2vw,2.15em)] font-bold leading-tight tracking-[-0.015em]">{title}</h2>}{text && <p className={`mt-2 leading-relaxed ${tone === "dark" ? "text-white/80" : "opacity-75"}`}>{text}</p>}</div>}
        {children}
      </div>
    </section>
  );
}
