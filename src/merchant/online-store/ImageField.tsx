// A picture for the website: uploaded (connected mode), or an address typed in.
import { useRef, useState } from "react";
import { errorText } from "../../data/shop/actions";
import { shopConnected } from "../../data/shop/connected";
import { useShopTenant } from "../../data/shop/store";
import { PICTURES, pictureProblem, uploadPicture } from "../../data/shop/upload";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { TextInput } from "../../ui/Form";

export default function ImageField({ label, value, onChange }: { label: string; value: string; onChange: (url: string) => void }) {
  const { tr } = useLocale();
  const t = useShopTenant();
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onChange); latest.current = onChange; // the form may have changed while the picture was on its way
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!shopConnected) return <TextInput label={label} value={value} onChange={e => onChange(e.target.value)} />;
  const pick = async (file?: File) => {
    if (!file || busy) return;
    const no = pictureProblem(file);
    setError(no ? tr(...no) : "");
    if (no) return;
    setBusy(true);
    try { latest.current((await uploadPicture(t, "store_image", file)).urls.lg); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void pick(e.dataTransfer.files[0]); }}>
      <div className="mb-1 text-[12.5px] font-semibold">{label}</div>
      <div className="flex items-center gap-3">
        {value ? <img src={value} alt="" className="h-16 w-24 shrink-0 rounded-xl border border-neutral-200 object-cover" /> : <span className="grid h-16 w-24 shrink-0 place-items-center rounded-xl border border-dashed border-neutral-300 text-[11px] text-neutral-500">{tr("No picture", "ছবি নেই")}</span>}
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="secondary" icon="arrowUp" loading={busy} onClick={() => input.current?.click()}>{value ? tr("Change", "বদলান") : tr("Upload", "আপলোড")}</Button>
          {value && !busy && <Button size="sm" variant="ghost" onClick={() => onChange("")}>{tr("Remove", "সরান")}</Button>}
        </div>
      </div>
      {error && <p role="alert" className="mt-1 text-[12.5px] font-medium text-red-600">{error}</p>}
      <input ref={input} type="file" accept={PICTURES} className="hidden" aria-label={label} onChange={e => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}
