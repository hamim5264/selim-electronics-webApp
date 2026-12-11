// In-app confirmation and input dialogs. The project never uses the browser's native
// window.confirm / alert / prompt: call `useConfirm()` or `usePrompt()` instead.
//
//   const confirm = useConfirm();
//   if (!(await confirm({ title: "Delete this page?", tone: "danger", confirmLabel: "Delete" }))) return;
//
//   const ask = usePrompt();
//   const code = await ask({ title: "Enter the code", inputMode: "numeric" }); // null when cancelled
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale } from "../i18n";
import Button from "./Button";
import Icon from "./Icon";

export type ConfirmOptions = {
  title: string;
  body?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" for destructive or irreversible actions. */
  tone?: "default" | "danger";
};

export type PromptOptions = Omit<ConfirmOptions, "tone"> & {
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  maxLength?: number;
};

type Request = { id: number } & (
  | { kind: "confirm"; opts: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: "prompt"; opts: PromptOptions; resolve: (v: string | null) => void });
let seq = 0;

type Api = { confirm: (o: ConfirmOptions) => Promise<boolean>; prompt: (o: PromptOptions) => Promise<string | null> };
const Ctx = createContext<Api | null>(null);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [req, setReq] = useState<Request | null>(null);
  const current = useRef<Request | null>(null);
  const open = useCallback((r: Request) => {
    // A new request replaces an open one; the old one counts as cancelled.
    const prev = current.current;
    if (prev) prev.kind === "confirm" ? prev.resolve(false) : prev.resolve(null);
    current.current = r;
    setReq(r);
  }, []);
  const api = useRef<Api>({
    confirm: o => new Promise<boolean>(resolve => open({ id: ++seq, kind: "confirm", opts: o, resolve })),
    prompt: o => new Promise<string | null>(resolve => open({ id: ++seq, kind: "prompt", opts: o, resolve })),
  }).current;
  const finish = useCallback((ok: boolean, value?: string) => {
    const r = current.current;
    if (!r) return;
    current.current = null;
    setReq(null);
    if (r.kind === "confirm") r.resolve(ok);
    else r.resolve(ok ? (value ?? "") : null);
  }, []);
  return (
    <Ctx.Provider value={api}>
      {children}
      {req && <ConfirmDialog key={req.id} req={req} onDone={finish} />}
    </Ctx.Provider>
  );
}

function ConfirmDialog({ req, onDone }: { req: Request; onDone: (ok: boolean, value?: string) => void }) {
  const { tr } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { opts } = req;
  const isPrompt = req.kind === "prompt";
  const danger = req.kind === "confirm" && req.opts.tone === "danger";
  const [value, setValue] = useState(isPrompt ? ((opts as PromptOptions).defaultValue ?? "") : "");
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const prevFocus = document.activeElement as HTMLElement | null;
    // Capture on window so Escape / Tab here never reach a dialog underneath.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); doneRef.current(false); return; }
      if (e.key === "Tab" && ref.current) {
        e.stopPropagation();
        const f = ref.current.querySelectorAll<HTMLElement>("button:not([disabled]), input");
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey, true);
    const t = setTimeout(() => (inputRef.current ?? ref.current?.querySelector<HTMLElement>("[data-confirm]"))?.focus(), 20);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, []);

  const p = opts as PromptOptions;
  const submit = () => { if (isPrompt && !value.trim()) return; onDone(true, value.trim()); };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6">
      <div className="ui-fade-in absolute inset-0 bg-black/50" onClick={() => onDone(false)} />
      <div ref={ref} role="alertdialog" aria-modal="true" aria-labelledby="ui-confirm-title" aria-describedby={opts.body ? "ui-confirm-body" : undefined}
        className="ui-pop relative w-full rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-[400px] sm:rounded-3xl">
        <div className="flex gap-3.5">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${danger ? "bg-red-50 text-red-600" : "bg-neutral-100 text-black"}`}>
            <Icon name={danger ? "alertCircle" : isPrompt ? "lock" : "info"} size={19} />
          </span>
          <div className="min-w-0 flex-1 pt-1">
            <h2 id="ui-confirm-title" className="text-[16px] font-bold leading-snug text-black">{opts.title}</h2>
            {opts.body && <div id="ui-confirm-body" className="mt-1.5 text-[13.5px] leading-relaxed text-neutral-600">{opts.body}</div>}
          </div>
        </div>
        {isPrompt && (
          <form className="mt-4" onSubmit={e => { e.preventDefault(); submit(); }}>
            {p.label && <label htmlFor="ui-confirm-input" className="mb-1.5 block text-[12.5px] font-semibold text-neutral-700">{p.label}</label>}
            <input id="ui-confirm-input" ref={inputRef} value={value} onChange={e => setValue(e.target.value)} placeholder={p.placeholder} inputMode={p.inputMode} maxLength={p.maxLength} autoComplete="off"
              className="h-11 w-full rounded-xl border border-neutral-200 px-3.5 text-[15px] outline-none transition focus:border-black" />
          </form>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => onDone(false)}>{opts.cancelLabel ?? tr("Cancel", "বাতিল")}</Button>
          <Button data-confirm variant={danger ? "danger" : "primary"} disabled={isPrompt && !value.trim()} onClick={submit}>
            {opts.confirmLabel ?? (isPrompt ? tr("Continue", "এগিয়ে যান") : tr("Confirm", "নিশ্চিত করুন"))}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function useApi(): Api {
  const api = useContext(Ctx);
  if (!api) throw new Error("ConfirmProvider is missing");
  return api;
}

/** Promise-based in-app confirmation. Resolves true when confirmed. */
export function useConfirm() {
  return useApi().confirm;
}

/** Promise-based in-app text input. Resolves the trimmed text, or null when cancelled. */
export function usePrompt() {
  return useApi().prompt;
}
