// The product's photos: the first is the cover. Connected mode uploads real ones; the prototype picks from demo pictures.
import { useRef, useState } from "react";
import { demoAsset } from "../../data/mock/catalog";
import { errorText } from "../../data/shop/actions";
import { shopConnected } from "../../data/shop/connected";
import { useShopTenant } from "../../data/shop/store";
import { PICTURES, pictureProblem, uploadPicture } from "../../data/shop/upload";
import type { Product } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { ProductThumb } from "../../ui/Avatar";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { Card, PlanNote } from "../kit";
import { DEMO_IMAGES } from "./shared";

export type Photo = Pick<Product, "img" | "imageId" | "gallery">;
type Props = Photo & { name: string; disabled?: boolean; onChange: (p: Photo) => void; /** true while a photo is on its way: the form waits with saving */ onBusy: (busy: boolean) => void };

/** Photos of one product: the cover first, then the others. */
export type Shot = { id: string; src?: string };
export const MAX_PHOTOS = 8;
export const shotsFrom = (p: Photo): Shot[] => [...(p.imageId ? [{ id: p.imageId, src: p.img }] : []), ...(p.gallery ?? []).filter(g => g.id !== p.imageId).map(g => ({ id: g.id, src: g.image?.md }))];
/** The first photo is the cover. A photo without links (still on its way) keeps its place. */
export const photoOf = (list: Shot[]): Photo => ({ img: list[0]?.src, imageId: list[0]?.id ?? null, gallery: list.slice(1).map(s => ({ id: s.id, image: s.src ? { sm: s.src, md: s.src, lg: s.src } : null })) });
/** One place to the left (-1) or right (1). */
export function moved<T>(list: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export default function PhotoCard(p: Props) {
  const { tr } = useLocale();
  return <Card title={shopConnected ? tr("Photos", "ছবি") : tr("Photo", "ছবি")}>{shopConnected ? <Upload {...p} /> : <DemoPhotos {...p} />}</Card>;
}

function Upload({ name, disabled, onChange, onBusy, ...p }: Props) {
  const { tr, num } = useLocale();
  const { can } = useEntitlement();
  const t = useShopTenant();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = shotsFrom(p);
  const more = can("catalog.gallery");
  const max = more ? MAX_PHOTOS : 1;
  const put = (l: Shot[]) => onChange(photoOf(l));
  const pick = async (files: File[]) => {
    if (!files.length || busy) return;
    setError("");
    // a plan with one photo: a new one takes the place of the old one
    const start = more ? list : [], take = files.slice(0, max - start.length);
    if (!take.length) return setError(tr("A product can have {n} photos. Remove one first.", "একটি পণ্যে {n}টি ছবি রাখা যায়। আগে একটি সরান।", { n: num(max) }));
    setBusy(true);
    onBusy(true);
    let now = start;
    try {
      for (const file of take) {
        const no = pictureProblem(file);
        if (no) { setError(tr(...no)); continue; }
        const f = await uploadPicture(t, "product_image", file);
        now = [...now, { id: f.id, src: f.urls.md }];
        put(now);
      }
      if (more && files.length > take.length) setError(tr("Only the first {n} photos were added.", "প্রথম {n}টি ছবি যোগ হয়েছে।", { n: num(take.length) }));
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); onBusy(false); }
  };
  const small = "flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-black disabled:opacity-30";
  return (
    <div className="space-y-3" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!disabled) void pick([...e.dataTransfer.files]); }}>
      {list.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
          {list.map((s, i) => (
            <li key={s.id} className="min-w-0 rounded-xl border border-neutral-200 p-1.5">
              <span className="relative block aspect-square overflow-hidden rounded-lg bg-neutral-50">
                {s.src ? <img src={s.src} alt={tr("Photo {n} of {p}", "{p}: ছবি {n}", { n: num(i + 1), p: name || "?" })} className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center px-2 text-center text-[11.5px] text-neutral-500">{tr("No preview yet", "এখনো প্রিভিউ নেই")}</span>}
                {i === 0 && <span className="absolute left-1 top-1 rounded-md bg-black px-1.5 py-0.5 text-[10.5px] font-semibold text-white">{tr("Cover", "প্রধান")}</span>}
              </span>
              <span className="mt-1 flex justify-between">
                {list.length > 1 && <button type="button" disabled={disabled || busy || i === 0} aria-label={tr("Move photo {n} earlier", "ছবি {n} আগে আনুন", { n: num(i + 1) })} onClick={() => put(moved(list, i, -1))} className={small}><Icon name="chevronLeft" size={16} /></button>}
                <button type="button" disabled={disabled || busy} aria-label={tr("Remove photo {n}", "ছবি {n} সরান", { n: num(i + 1) })} onClick={() => put(list.filter((_, j) => j !== i))} className={`${small} hover:text-red-600`}><Icon name="trash" size={15} /></button>
                {list.length > 1 && <button type="button" disabled={disabled || busy || i === list.length - 1} aria-label={tr("Move photo {n} later", "ছবি {n} পরে নিন", { n: num(i + 1) })} onClick={() => put(moved(list, i, 1))} className={small}><Icon name="chevronRight" size={16} /></button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Button size="sm" variant="secondary" icon="arrowUp" loading={busy} disabled={disabled || (more && list.length >= max)} onClick={() => input.current?.click()}>{!more && list.length ? tr("Change photo", "ছবি বদলান") : more ? tr("Add photos", "ছবি যোগ করুন") : tr("Add photo", "ছবি যোগ")}</Button>
      <p className="text-[12px] text-neutral-500">{busy ? tr("Uploading…", "আপলোড হচ্ছে…") : tr("JPG, PNG or WebP, up to 10 MB. Save the product to keep the change.", "JPG, PNG বা WebP, সর্বোচ্চ ১০ MB। পরিবর্তন রাখতে পণ্য সংরক্ষণ করুন।")}{more ? ` ${tr("{a} of {b} photos.", "{b}টির মধ্যে {a}টি ছবি।", { a: num(list.length), b: num(max) })}` : ""}</p>
      {!more && <PlanNote>{tr("More photos per product come with a higher plan", "প্রতি পণ্যে আরও ছবি উচ্চতর প্ল্যানে")}</PlanNote>}
      {error && <p role="alert" className="text-[12.5px] font-medium text-red-600">{error}</p>}
      <input ref={input} type="file" multiple={more} accept={PICTURES} className="hidden" aria-label={tr("Product photos", "পণ্যের ছবি")} onChange={e => { void pick([...(e.target.files ?? [])]); e.target.value = ""; }} />
    </div>
  );
}

function DemoPhotos({ img, name, onChange }: Props) {
  const { tr } = useLocale();
  const chosen = DEMO_IMAGES.find(n => img?.includes(`/products/${n}.webp`));
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <ProductThumb src={img} name={name || "?"} size={72} className="rounded-2xl" />
        <p className="text-[12.5px] text-neutral-500">{tr("Pick a demo photo. Uploads arrive with cloud storage.", "ডেমো ছবি বেছে নিন। আপলোড পরে আসছে।")}</p>
      </div>
      <div className="grid grid-cols-5 gap-2">
        <button type="button" onClick={() => onChange({ img: undefined })} aria-pressed={!img} className={`flex aspect-square items-center justify-center rounded-xl border text-[11px] font-semibold ${!img ? "border-black ring-2 ring-black" : "border-neutral-200 text-neutral-500"}`}>{tr("None", "নেই")}</button>
        {DEMO_IMAGES.map(n => (
          <button key={n} type="button" title={n} onClick={() => onChange({ img: demoAsset(`products/${n}.webp?v=2`) })} aria-pressed={chosen === n}
            className={`aspect-square overflow-hidden rounded-xl border bg-neutral-50 ${chosen === n ? "border-black ring-2 ring-black" : "border-neutral-200"}`}>
            <img src={demoAsset(`products/${n}.webp?v=2`)} alt={n} loading="lazy" className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
}
