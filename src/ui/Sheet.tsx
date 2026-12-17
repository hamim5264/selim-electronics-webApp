import { useLocale } from "../i18n";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";

export function useEscAndLock(open: boolean, onClose: () => void, ref: React.RefObject<HTMLDivElement | null>) {
  // Keep the latest onClose without re-running the effect: parents that re-render (timers, inline
  // callbacks) must not re-trigger the initial focus and steal it from the field being typed in.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
      if (e.key === "Tab" && ref.current) {
        // simple focus trap
        const f = ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    setTimeout(() => (ref.current?.querySelector<HTMLElement>("[data-autofocus]") ?? ref.current?.querySelector<HTMLElement>("button, input"))?.focus(), 30);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, ref]);
}

/** Bottom sheet on phones, right-side drawer on tablet and up. */
export default function Sheet({ open, onClose, title, children, footer, width = 420 }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; width?: number }) {
  const { tr } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  useEscAndLock(open, onClose, ref);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50">
      <div className="ui-fade-in absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ ["--sheet-w" as string]: `${width}px` }}
        className="ui-sheet absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[var(--sheet-w)] sm:max-w-[92vw] sm:rounded-none sm:rounded-l-3xl"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-neutral-200 sm:hidden" />
        <div className="flex items-center justify-between gap-3 border-b border-neutral-100 px-5 py-4">
          <h2 className="text-[16px] font-bold text-black">{title}</h2>
          <button onClick={onClose} aria-label={tr("Close", "বন্ধ করুন")} className="flex h-9 w-9 items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 hover:text-black">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="border-t border-neutral-100 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Centred dialog on ≥640px, full-height sheet on phones. */
export function Dialog({ open, onClose, title, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; size?: "sm" | "md" | "lg" }) {
  const { tr } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  useEscAndLock(open, onClose, ref);
  if (!open) return null;
  const w = size === "sm" ? "sm:max-w-sm" : size === "lg" ? "sm:max-w-2xl" : "sm:max-w-lg";
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="ui-fade-in absolute inset-0 bg-black/40" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`ui-pop relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl ${w}`}>
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-5">
          <h2 className="text-[17px] font-bold text-black">{title}</h2>
          <button onClick={onClose} aria-label={tr("Close", "বন্ধ করুন")} className="flex h-9 w-9 items-center justify-center rounded-xl text-neutral-500 hover:bg-neutral-100 hover:text-black">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="flex flex-col-reverse gap-2 border-t border-neutral-100 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
