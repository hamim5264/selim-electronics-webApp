// Ready-made websites by kind of business: the shop's own kind first. Choosing one sets up the home page, the look and the
// colours together; "Layout only" keeps the colours. Nothing is live before the shop publishes.
import { useEffect, useState } from "react";
import { BUSINESSES, businessOf } from "@devengine/core/business";
import { TEMPLATES, forBusiness, themeMeta, type TemplateMeta } from "../../data/shop/themes";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import TemplateThumb from "../../storefront/TemplateThumb";
import Button from "../../ui/Button";
import { IconButton } from "../../ui/Button";
import Icon from "../../ui/Icon";
import { DesignBadge } from "./designs";
import { useOnlineStore } from "./store";

type Pick = (key: string, whole: boolean) => void;
export function useDesigns(business: string, current?: string) {
  const { access } = useOnlineStore();
  const list = forBusiness(TEMPLATES, business).sort((a, b) => Number(b.key === current) - Number(a.key === current)).filter(t => access.rule("template", t.key).status === "active" || t.key === current);
  return business === "all" ? list : list.filter(t => !t.fits?.length || (t.fits as string[]).includes(business) || t.key === current);
}
export function DesignCard({ t, current, onPick, busy }: { t: TemplateMeta; current: boolean; onPick: Pick; busy?: boolean }) {
  const { tr, bn } = useLocale(), { access, plansFor } = useOnlineStore();
  const r = access.rule("template", t.key), locked = !access.can("template", t.key), plans = plansFor("template", t.key), theme = themeMeta(t.theme ?? "bazaar");
  return (
    <article className={`group flex flex-col overflow-hidden rounded-2xl border bg-white ${current ? "border-black ring-1 ring-black" : "border-neutral-200 hover:border-neutral-400"}`}>
      <button type="button" disabled={busy || current} onClick={() => onPick(t.key, true)} aria-label={tr(`Use ${t.name}`, `${t.nameBn} ব্যবহার করুন`)} className="block text-left"><TemplateThumb t={t} className="h-[300px]" /></button>
      <div className="flex flex-1 flex-col border-t border-neutral-100 p-3.5">
        <div className="flex items-start justify-between gap-2"><h3 className="text-[14.5px] font-bold">{bn ? t.nameBn : t.name}</h3><DesignBadge locked={locked} badge={r.badge} hidden={r.status === "hidden"} /></div>
        <p className="mt-1 text-[12.5px] leading-snug text-neutral-600">{bn ? t.descriptionBn : t.description}</p>
        <p className="mb-3 mt-1.5 text-[12px] text-neutral-500">{tr(`Theme: ${theme.name}`, `থিম: ${theme.nameBn}`)}{locked && plans ? ` · ${tr(`with ${plans}`, `${plans} প্ল্যানে`)}` : ""}</p>
        <div className="mt-auto flex items-center gap-2">
          {current ? <span className="py-1.5 text-[13px] font-semibold">{tr("In use", "ব্যবহৃত")}</span> : <><Button size="sm" disabled={busy} onClick={() => onPick(t.key, true)}>{locked ? tr("Preview", "প্রিভিউ") : tr("Use this design", "এই ডিজাইন নিন")}</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => onPick(t.key, false)}>{tr("Layout only", "শুধু লেআউট")}</Button></>}
        </div>
      </div>
    </article>
  );
}

export default function DesignGallery({ current, onPick, onClose }: { current?: string; onPick: Pick; onClose: () => void }) {
  const { tr, bn } = useLocale(), { tenant } = useEntitlement();
  const [b, setB] = useState<string>(businessOf(tenant.vertical).key), list = useDesigns(b, b === "all" ? current : undefined);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [onClose]);
  const chip = (key: string, label: string, icon?: string) => <button key={key} aria-pressed={b === key} onClick={() => setB(key)} className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold ${b === key ? "border-black bg-black text-white" : "border-neutral-200 bg-white hover:border-black"}`}>{icon && <Icon name={icon} size={14} />}{label}</button>;
  return (
    <div role="dialog" aria-modal="true" aria-label={tr("Website designs", "ওয়েবসাইটের ডিজাইন")} className="fixed inset-0 z-[55] flex flex-col bg-neutral-100">
      <header className="flex shrink-0 items-center gap-3 border-b border-neutral-200 bg-white px-3 py-2.5"><IconButton icon="x" label={tr("Close", "বন্ধ")} onClick={onClose} /><div><h2 className="text-[16px] font-bold">{tr("Choose a website for your business", "আপনার ব্যবসার ওয়েবসাইট বাছুন")}</h2><p className="text-[12.5px] text-neutral-500">{tr("You can change every word, picture and colour after.", "পরে প্রতিটি লেখা, ছবি ও রং বদলাতে পারবেন।")}</p></div></header>
      <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-neutral-200 bg-white px-4 py-2.5">{chip("all", tr("All", "সব"))}{[...BUSINESSES].sort((x, y) => Number(y.key === tenant.vertical) - Number(x.key === tenant.vertical)).map(x => chip(x.key, bn ? x.bn : x.en, x.icon))}</div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4"><div className="mx-auto grid max-w-[1400px] gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{list.map(t => <DesignCard key={t.key} t={t} current={t.key === current} onPick={onPick} />)}</div></div>
    </div>
  );
}
