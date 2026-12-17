// A photo taken or chosen on this device, made small before it is sent.
import { useState } from "react";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";
import { photoToDataUrl } from "../customers/EntrySheet";

export default function PhotoField({ label, value, onChange, hint }: { label: string; value: string | undefined; onChange: (v: string | undefined) => void; hint?: string }) {
  const { tr } = useLocale(), [bad, setBad] = useState(false);
  const take = async (f: File | undefined) => {
    if (!f) return;
    setBad(false);
    try { onChange(await photoToDataUrl(f)); } catch { setBad(true); }
  };
  return (
    <div>
      <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{label}</span>
      {value ? (
        <span className="relative inline-block">
          <img src={value} alt={label} className="h-24 w-auto max-w-full rounded-xl border border-neutral-200 object-cover" />
          <button type="button" onClick={() => onChange(undefined)} aria-label={tr("Remove photo", "ছবি সরান")} className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-lg bg-black text-white"><Icon name="x" size={14} /></button>
        </span>
      ) : (
        <label className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 px-3 text-[13px] font-semibold text-neutral-700 focus-within:border-black hover:border-black">
          <Icon name="camera" size={16} />{tr("Add a photo", "ছবি যোগ করুন")}
          <input type="file" accept="image/*" aria-label={label} className="sr-only" onChange={e => { void take(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      {bad && <p role="alert" className="mt-1 text-[12px] text-red-600">{tr("This file can't be used. Choose a JPG or PNG photo.", "এই ফাইল ব্যবহার করা যাবে না। JPG বা PNG ছবি বাছুন।")}</p>}
      {hint && <p className="mt-1 text-[12px] text-neutral-500">{hint}</p>}
    </div>
  );
}
