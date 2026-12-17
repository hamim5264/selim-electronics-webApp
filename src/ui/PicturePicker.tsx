// One picture with "Upload / Change" and "Remove": photos of people, logos, tab icons.
import { useRef, useState } from "react";
import Button from "./Button";
import { PICTURE_ACCEPT } from "./picture";

export type PickerText = { upload: string; change: string; remove: string; unreadable: string };
const EN: PickerText = { upload: "Upload picture", change: "Change", remove: "Remove", unreadable: "This file isn't a picture we can read. Use a JPG, PNG or WebP." };

/** `onPick` and `onRemove` may take their time; what they throw is shown under the buttons. */
export default function PicturePicker({ preview, has, label, hint, onPick, onRemove, disabled, text = EN, describe = e => (e instanceof Error ? e.message : String(e)) }: {
  preview: React.ReactNode; has: boolean; label?: string; hint?: string; onPick: (file: File) => Promise<unknown>; onRemove: () => Promise<unknown> | void; disabled?: boolean; text?: PickerText; describe?: (e: unknown) => string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"" | "up" | "gone">("");
  const [error, setError] = useState("");
  const run = async (what: "up" | "gone", work: () => Promise<unknown> | void) => {
    setBusy(what);
    setError("");
    try { await work(); } catch (e) { setError(e instanceof DOMException ? text.unreadable : describe(e)); } finally { setBusy(""); }
  };
  return (
    <div className="flex items-center gap-4">
      <span className="shrink-0">{preview}</span>
      <div className="min-w-0 flex-1">
        {label && <div className="mb-1.5 text-[13.5px] font-semibold text-black">{label}</div>}
        <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" accept={PICTURE_ACCEPT} className="sr-only" tabIndex={-1} aria-label={label ?? text.upload} onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = ""; // the same file may be picked again
            if (file) void run("up", () => (file.type.startsWith("image/") ? onPick(file) : Promise.reject(new Error(text.unreadable))));
          }} />
          <Button type="button" size="sm" variant="secondary" icon="upload" loading={busy === "up"} disabled={disabled || !!busy} onClick={() => input.current?.click()}>{has ? text.change : text.upload}</Button>
          {has && <Button type="button" size="sm" variant="ghost" loading={busy === "gone"} disabled={disabled || !!busy} onClick={() => void run("gone", onRemove)}>{text.remove}</Button>}
        </div>
        {error ? <p role="alert" className="mt-1.5 text-[12.5px] font-medium text-red-600">{error}</p> : hint && <p className="mt-1.5 text-[12.5px] text-neutral-500">{hint}</p>}
      </div>
    </div>
  );
}
