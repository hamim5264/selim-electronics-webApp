// Form controls. MoneyInput takes and returns PAISA. Inputs accept Bangla digits and normalise to ASCII.
import { useEffect, useId, useState } from "react";
import { toAsciiDigits, useT } from "../i18n";
import Button from "./Button";

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-[12.5px] font-semibold text-neutral-800">{label}</label>
      {children}
      {error ? <p className="text-[12px] text-red-600">{error}</p> : hint ? <p className="text-[12px] text-neutral-500">{hint}</p> : null}
    </div>
  );
}

const inputCls =
  "h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-[14px] text-black placeholder:text-neutral-400 transition-colors focus:border-black focus:outline-none focus:ring-4 focus:ring-black/5 disabled:bg-neutral-50 disabled:text-neutral-500";

export function TextInput({ label, hint, error, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <input id={id} {...rest} className={`${inputCls} ${error ? "border-red-400" : ""}`} />
    </Field>
  );
}

export function Select({ label, value, onChange, options, hint }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; hint?: string }) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <select id={id} value={value} onChange={e => onChange(e.target.value)} className={`${inputCls} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23737373%22 stroke-width=%222%22><path d=%22M6 9l6 6 6-6%22/></svg>')] bg-[length:14px] bg-[right_14px_center] bg-no-repeat pr-10`}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  );
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  return (
    <label className={`flex cursor-pointer items-start justify-between gap-4 py-2 ${disabled ? "cursor-not-allowed opacity-50" : ""}`}>
      <span>
        <span className="block text-[13.5px] font-semibold text-black">{label}</span>
        {description && <span className="mt-0.5 block text-[12.5px] text-neutral-500">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? "bg-black" : "bg-neutral-300"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

export function MoneyInput({ label, paisa, onChange, hint }: { label: string; paisa: number; onChange: (paisa: number) => void; hint?: string }) {
  const id = useId();
  const [text, setText] = useState(String(paisa / 100));
  useEffect(() => setText(String(paisa / 100)), [paisa]);
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <div className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] font-semibold text-neutral-500">৳</span>
        <input
          id={id}
          inputMode="decimal"
          value={text}
          onChange={e => {
            const v = toAsciiDigits(e.target.value).replace(/[^0-9.]/g, "");
            setText(v);
            const n = Number(v);
            if (!Number.isNaN(n)) onChange(Math.round(n * 100));
          }}
          className={`${inputCls} pl-8 tabular-nums`}
        />
      </div>
    </Field>
  );
}

/** Appears when a form is dirty. Sits above the phone bottom tabs. */
export function StickySaveBar({ dirty, saving, onSave, onDiscard }: { dirty: boolean; saving?: boolean; onSave: () => void; onDiscard: () => void }) {
  const t = useT();
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  if (!dirty) return null;
  return (
    <div className="ui-pop fixed inset-x-3 bottom-[calc(72px+env(safe-area-inset-bottom))] z-40 flex items-center justify-between gap-3 rounded-2xl bg-black px-4 py-3 text-white shadow-2xl sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:w-[min(560px,90vw)] sm:-translate-x-1/2">
      <span className="text-[13px] font-medium">{t("act.unsaved")}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" className="!text-white hover:!bg-white/10" onClick={onDiscard}>{t("act.discard")}</Button>
        <Button size="sm" variant="brand" loading={saving} onClick={onSave}>{t("act.save")}</Button>
      </div>
    </div>
  );
}
