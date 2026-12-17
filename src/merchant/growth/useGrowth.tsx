// Settings of the growth tools (GET/PUT /growth): read once per page, saved part by part. Somebody else's change is
// never overwritten: the server then says so and the page reads again.
import { useCallback, useEffect, useState } from "react";
import type { GrowthInputs, GrowthPart, GrowthView } from "@devengine/contracts/growth";
import { ApiError } from "../../api/client";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";

export type Growth = { view: GrowthView; setView: (v: GrowthView) => void; save: <K extends GrowthPart>(part: K, value: GrowthInputs[K]) => Promise<GrowthView | null>; busy: boolean };
export function useGrowth(): { growth: Growth | null; error: string; reload: () => void } {
  const { tr } = useLocale();
  const t = useShopTenant(), toast = useToast();
  const [view, setView] = useState<GrowthView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => { setError(""); shopApi<GrowthView>(t, "GET", "/growth").then(setView, e => setError(errorText(e))); }, [t.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(reload, [reload]);
  const save: Growth["save"] = async (part, value) => {
    if (!view || busy) return null;
    setBusy(true);
    try {
      const v = await shopApi<GrowthView>(t, "PUT", `/growth/${part}`, { seen: view.version, value });
      setView(v);
      toast(tr("Saved", "সেভ হয়েছে"), "success");
      return v;
    } catch (e) {
      toast(errorText(e), "error");
      if (e instanceof ApiError && e.code === "version_conflict") reload();
      return null;
    } finally { setBusy(false); }
  };
  return { growth: view && { view, setView, save, busy }, error, reload };
}
/** A page part that needs the settings: loading and the error are handled here. */
export function WithGrowth({ children }: { children: (g: Growth) => React.ReactNode }) {
  const { growth, error, reload } = useGrowth();
  if (growth) return <>{children(growth)}</>;
  return error ? <ErrorState message={error} onRetry={reload} /> : <div className="space-y-3"><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /></div>;
}
/** A copy to type in; what is saved elsewhere flows in while nothing is being typed. */
export function useDraftOf<T>(saved: T): { value: T; set: (v: T) => void; dirty: boolean; reset: () => void } {
  const key = JSON.stringify(saved), [value, set] = useState(saved), [from, setFrom] = useState(key);
  const dirty = JSON.stringify(value) !== key;
  useEffect(() => { if (from !== key) { setFrom(key); set(saved); } }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { value, set, dirty, reset: () => set(saved) };
}
export function SaveRow({ dirty, busy, ok = true, onSave, onReset }: { dirty: boolean; busy: boolean; ok?: boolean; onSave: () => void; onReset: () => void }) {
  const { tr } = useLocale();
  return (
    <div className="mt-4 flex justify-end gap-2 border-t border-neutral-100 pt-3">
      {dirty && <Button variant="ghost" onClick={onReset}>{tr("Undo", "বাতিল")}</Button>}
      <Button loading={busy} disabled={!dirty || !ok} onClick={onSave}>{tr("Save", "সেভ")}</Button>
    </div>
  );
}
export function CopyLine({ label, value }: { label: string; value: string }) {
  const { tr } = useLocale();
  const toast = useToast();
  return (
    <div>
      <div className="mb-1 text-[12.5px] font-semibold">{label}</div>
      <div className="flex items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-xl bg-neutral-100 px-3 py-2 text-[12.5px]">{value}</code>
        <Button size="sm" variant="secondary" icon="copy" onClick={() => void navigator.clipboard.writeText(value).then(() => toast(tr("Copied", "কপি হয়েছে"), "success"), () => toast(tr("Copy it by hand", "হাতে কপি করুন"), "error"))}>{tr("Copy", "কপি")}</Button></div>
    </div>
  );
}
/** Words that can stand in a text. */
export const WordList = ({ words }: { words: readonly string[] }) => <p className="flex flex-wrap gap-1.5">{words.map(w => <code key={w} className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11.5px] text-neutral-700">{`{${w}}`}</code>)}</p>;
