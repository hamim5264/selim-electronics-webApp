// Editing the list of a section: flats, packages, questions… Each section shows only the boxes it uses.
import { useState } from "react";
import type { SectionItem } from "@devengine/core/storefront";
import { useLocale } from "../../i18n";
import Button, { IconButton } from "../../ui/Button";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Textarea } from "../kit";
import ImageField from "./ImageField";

export type ItemFields = { /** label of the name, in both languages */ name: [string, string]; text?: [string, string]; /** more than one line */ long?: boolean; image?: boolean; icon?: boolean; price?: boolean; tag?: [string, string]; link?: boolean };
const MOST = 30;
const ICONS = ["check", "star", "heart", "shield", "zap", "truck", "clock", "phone", "chat", "globe", "home", "building", "key", "bank", "orders", "receipt", "customers", "user", "calendar", "mapPin", "search", "eye", "lock", "leaf", "utensils", "bag", "gift", "scissors", "sparkle", "gem", "lamp", "tool", "code", "database", "cloud", "layers", "camera", "play", "plane", "book", "activity", "send", "rotateCcw"];

export default function ItemsField({ items, onChange, f, add }: { items: SectionItem[]; onChange: (x: SectionItem[]) => void; f: ItemFields; add: string }) {
  const { tr, bn } = useLocale(), [open, setOpen] = useState<number | null>(items.length === 1 ? 0 : null);
  const set = (i: number, p: Partial<SectionItem>) => onChange(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number) => { const x = [...items]; [x[i - 1], x[i]] = [x[i], x[i - 1]]; onChange(x); setOpen(null); };
  const l = (p: [string, string]) => (bn ? p[1] : p[0]), inBn = tr("Bangla", "বাংলা");
  return (
    <div className="space-y-1.5">
      {items.map((x, i) => (
        <div key={i} className="rounded-xl border border-neutral-200">
          <div className="flex items-center gap-1 px-2 py-1">
            <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-[13px] font-medium"><Icon name="chevronDown" size={14} className={`shrink-0 transition-transform ${open === i ? "" : "-rotate-90"}`} /><span className="truncate">{(bn && x.nameBn) || x.name || x.text || tr("Untitled", "নাম নেই")}</span></button>
            <IconButton icon="arrowDown" label={tr("Move up", "ওপরে")} className="rotate-180" disabled={i === 0} onClick={() => move(i)} />
            <IconButton icon="trash" label={tr("Remove", "সরান")} onClick={() => { onChange(items.filter((_, j) => j !== i)); setOpen(null); }} />
          </div>
          {open === i && (
            <div className="space-y-2.5 border-t border-neutral-100 p-2.5">
              {f.image && <ImageField label={tr("Picture", "ছবি")} value={x.image ?? ""} onChange={image => set(i, { image })} />}
              <TextInput label={l(f.name)} maxLength={160} value={x.name} onChange={e => set(i, { name: e.target.value })} />
              <TextInput label={`${l(f.name)} (${inBn})`} maxLength={160} value={x.nameBn ?? ""} onChange={e => set(i, { nameBn: e.target.value })} />
              {f.text && (f.long ? <><Textarea label={l(f.text)} value={x.text} onChange={text => set(i, { text: text.slice(0, 1000) })} /><Textarea label={`${l(f.text)} (${inBn})`} value={x.textBn ?? ""} onChange={textBn => set(i, { textBn: textBn.slice(0, 1000) })} /></>
                : <><TextInput label={l(f.text)} maxLength={300} value={x.text} onChange={e => set(i, { text: e.target.value })} /><TextInput label={`${l(f.text)} (${inBn})`} maxLength={300} value={x.textBn ?? ""} onChange={e => set(i, { textBn: e.target.value })} /></>)}
              {f.price && <TextInput label={tr("Price, as people should read it", "দাম, যেভাবে দেখাবে")} maxLength={80} value={x.price ?? ""} onChange={e => set(i, { price: e.target.value })} />}
              {f.tag && <TextInput label={l(f.tag)} maxLength={40} value={x.tag ?? ""} onChange={e => set(i, { tag: e.target.value })} />}
              {f.link && <TextInput label={tr("Link for details (optional)", "বিস্তারিতের লিংক (ঐচ্ছিক)")} placeholder="pages/about" maxLength={500} value={x.link ?? ""} onChange={e => set(i, { link: e.target.value.trim() })} />}
              {f.icon && <div><div className="mb-1 text-[12.5px] font-semibold">{tr("Icon", "আইকন")}</div><div className="grid grid-cols-8 gap-1">{ICONS.map(n => <button key={n} type="button" aria-label={n} aria-pressed={x.icon === n} onClick={() => set(i, { icon: n })} className={`grid h-8 place-items-center rounded-lg ${x.icon === n ? "bg-black text-white" : "hover:bg-neutral-100"}`}><Icon name={n} size={16} /></button>)}</div></div>}
            </div>
          )}
        </div>
      ))}
      {items.length < MOST && <Button size="sm" variant="secondary" icon="plus" onClick={() => { onChange([...items, { name: "", text: "" }]); setOpen(items.length); }}>{add}</Button>}
    </div>
  );
}
