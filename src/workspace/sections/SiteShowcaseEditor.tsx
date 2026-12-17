// Website content → Customer apps and Advertisements: lists Super Admin adds to, orders, hides and removes. Pictures
// upload at once; nothing shows on the website before "Save". "How it looks" is the component the website itself uses.
import { useEffect, useState } from "react";
import { adRuns, sitePictures, type AdPlace, type SiteAd, type SiteApp, type SiteContent, type SitePicture } from "@devengine/contracts/settings";
import { dhakaDay } from "@devengine/core/time";
import { addSitePicture, sitePictureUrls } from "../../api/pictures";
import { AdCard, AppCard } from "../../marketing/Showcase";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput, Toggle } from "../../ui/Form";
import PicturePicker from "../../ui/PicturePicker";
import { Card, Textarea } from "../kit";
import { errorText } from "../wsData";

/** `set` takes what is on screen at that moment: an upload that ends later never undoes what was typed meanwhile. */
type Props = { c: SiteContent; set: (f: (now: SiteContent) => Partial<SiteContent>) => void; errs: Record<string, string>; may: boolean };
const PLACE: Record<AdPlace, string> = { top: "Top, under the headline", middle: "Middle, after the prices", bottom: "Bottom, above the footer" };
const MAX = 12;
/** "shop.com/x" is what people paste; the website needs the whole address. */
const fullLink = (v: string) => (v && !/^[a-z]+:/i.test(v) ? `https://${v}` : v);
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Addresses of pictures by key: the saved ones from the server, new ones from their upload. */
export function useSitePictures(c: SiteContent) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const missing = sitePictures(c).some(k => !urls[k]);
  useEffect(() => { if (missing) sitePictureUrls().then(u => setUrls(x => ({ ...u, ...x })), () => undefined); }, [missing]);
  return { url: (key: string) => urls[key] ?? null, add: async (kind: SitePicture, file: File) => { const p = await addSitePicture(kind, file); setUrls(x => ({ ...x, [p.key]: p.url })); return p.key; } };
}
type Pictures = ReturnType<typeof useSitePictures>;

/** One entry of a list: a line with its state and buttons, opened to edit. */
function Row({ title, picture, badges, open, bad, at, count, onOpen, onMove, onRemove, children }: { title: string; picture: string | null; badges: React.ReactNode; open: boolean; bad: boolean; at: number; count: number; onOpen: () => void; onMove: (by: number) => void; onRemove: () => void; children: React.ReactNode }) {
  return (
    <li className="rounded-xl border border-neutral-200">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-2.5">
        <span className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-neutral-100 text-[11px] text-neutral-500">{picture ? <img src={picture} alt="" className="h-full w-full object-contain" /> : "None"}</span>
        <span className="min-w-[8rem] flex-1 truncate text-[13.5px] font-semibold">{title}</span>
        <span className="flex flex-wrap items-center gap-1">{bad && <StatusBadge tone="danger">Needs a fix</StatusBadge>}{badges}</span>
        <span className="flex items-center gap-0.5">
          <Button size="sm" variant="ghost" icon="arrowUp" aria-label={`Move ${title} up`} disabled={!at} onClick={() => onMove(-1)} />
          <Button size="sm" variant="ghost" icon="arrowDown" aria-label={`Move ${title} down`} disabled={at === count - 1} onClick={() => onMove(1)} />
          <Button size="sm" variant="ghost" icon="trash" aria-label={`Remove ${title}`} onClick={onRemove} />
          <Button size="sm" variant="secondary" aria-expanded={open} onClick={onOpen}>{open ? "Done" : "Edit"}</Button>
        </span>
      </div>
      {open && <div className="border-t border-neutral-100 p-4">{children}</div>}
    </li>
  );
}
const swap = <T,>(list: T[], i: number, by: number) => { const n = [...list]; [n[i], n[i + by]] = [n[i + by], n[i]]; return n; };
const Pic = ({ url, square }: { url: string | null; square?: boolean }) => <span className={`flex items-center justify-center overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 text-[11px] text-neutral-500 ${square ? "h-16 w-16" : "h-16 w-28"}`}>{url ? <img src={url} alt="" className="h-full w-full object-contain" /> : "No picture"}</span>;
const Look = ({ children }: { children: React.ReactNode }) => <div className="min-w-0"><div className="mb-1.5 text-[12.5px] font-semibold text-neutral-800">How it looks</div>{children}</div>;

export function CustomerAppsCard({ c, set, errs, may, pics }: Props & { pics: Pictures }) {
  const [open, setOpen] = useState(""), confirm = useConfirm();
  const list = c.customerApps, put = (f: (l: SiteApp[]) => SiteApp[]) => set(n => ({ customerApps: f(n.customerApps) })), edit = (id: string, p: Partial<SiteApp>) => put(l => l.map(a => (a.id === id ? { ...a, ...p } : a)));
  const add = () => { const id = crypto.randomUUID(); put(l => [...l, { id, on: true, name: "", by: "", text: "", icon: "", shot: "", playUrl: "", appleUrl: "" }]); setOpen(id); };
  const remove = async (i: number) => { const a = list[i]; if (!(a.name || a.icon || a.shot) || (await confirm({ title: `Remove ${a.name || "this app"}?`, body: "It leaves the website when you save.", confirmLabel: "Remove", tone: "danger" }))) put(l => l.filter(x => x.id !== a.id)); };
  return (
    <Card title="Customer apps" subtitle="Apps people can download, each with its own picture and store links" actions={may && list.length < MAX && <Button size="sm" variant="secondary" icon="plus" onClick={add}>Add an app</Button>}>
      <div className="space-y-4">
        {list.length === 0 && <p className="text-[13px] text-neutral-500">No apps yet, so this section stays off the page.</p>}
        <ul className="space-y-2">
          {list.map((a, i) => {
            const e = (k: string) => errs[`customerApps.${i}.${k}`];
            return (
              <Row key={a.id} title={a.name || "New app"} picture={pics.url(a.icon || a.shot)} at={i} count={list.length} open={open === a.id} bad={Object.keys(errs).some(k => k.startsWith(`customerApps.${i}.`))} onOpen={() => setOpen(open === a.id ? "" : a.id)} onMove={by => put(l => swap(l, i, by))} onRemove={() => void remove(i)}
                badges={<>{!a.on ? <StatusBadge tone="neutral">Hidden</StatusBadge> : !a.playUrl && !a.appleUrl ? <StatusBadge tone="warning">Coming soon</StatusBadge> : <StatusBadge tone="success">Shown</StatusBadge>}</>}>
                <div className="grid items-start gap-6 lg:grid-cols-2">
                  <div className="min-w-0 space-y-3">
                    <Toggle checked={a.on} onChange={on => edit(a.id, { on })} label="Show on the website" />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <TextInput label="App name" value={a.name} maxLength={60} onChange={x => edit(a.id, { name: x.target.value })} error={e("name")} />
                      <TextInput label="Shop or company (optional)" value={a.by} maxLength={80} onChange={x => edit(a.id, { by: x.target.value })} />
                    </div>
                    <Textarea label="About the app (optional)" value={a.text} onChange={v => edit(a.id, { text: v.slice(0, 300) })} hint={`${a.text.length} of 300 letters`} />
                    <TextInput label="Google Play link" type="url" value={a.playUrl} onChange={x => edit(a.id, { playUrl: x.target.value.trim() })} onBlur={() => edit(a.id, { playUrl: fullLink(a.playUrl) })} placeholder="https://play.google.com/store/apps/…" error={e("playUrl")} />
                    <TextInput label="App Store link" type="url" value={a.appleUrl} onChange={x => edit(a.id, { appleUrl: x.target.value.trim() })} onBlur={() => edit(a.id, { appleUrl: fullLink(a.appleUrl) })} placeholder="https://apps.apple.com/…" error={e("appleUrl")} />
                    <PicturePicker label="App icon" hint="Square, 512 × 512 is best." preview={<Pic square url={pics.url(a.icon)} />} has={!!a.icon} describe={errorText} onPick={async f => { const icon = await pics.add("icon", f); edit(a.id, { icon }); }} onRemove={() => edit(a.id, { icon: "" })} />
                    <PicturePicker label="Screenshot or picture" hint="The whole picture is shown." preview={<Pic url={pics.url(a.shot)} />} has={!!a.shot} describe={errorText} onPick={async f => { const shot = await pics.add("wide", f); edit(a.id, { shot }); }} onRemove={() => edit(a.id, { shot: "" })} />
                  </div>
                  <Look><AppCard app={{ ...a, name: a.name || "App name", icon: pics.url(a.icon), shot: pics.url(a.shot) }} soon={c.app.message} /></Look>
                </div>
              </Row>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}

export function AdsCard({ c, set, errs, may, pics }: Props & { pics: Pictures }) {
  const [open, setOpen] = useState(""), confirm = useConfirm();
  const list = c.ads, today = dhakaDay(new Date()), put = (f: (l: SiteAd[]) => SiteAd[]) => set(n => ({ ads: f(n.ads) })), edit = (id: string, p: Partial<SiteAd>) => put(l => l.map(a => (a.id === id ? { ...a, ...p } : a)));
  const add = () => { const id = crypto.randomUUID(); put(l => [...l, { id, on: true, title: "", text: "", image: "", look: "card", button: "", href: "", place: "middle", from: "", until: "" }]); setOpen(id); };
  const remove = async (i: number) => { const a = list[i]; if (!(a.title || a.image) || (await confirm({ title: `Remove ${a.title || "this advert"}?`, body: "It leaves the website when you save.", confirmLabel: "Remove", tone: "danger" }))) put(l => l.filter(x => x.id !== a.id)); };
  const state = (a: SiteAd) => !a.on ? <StatusBadge tone="neutral">Hidden</StatusBadge> : adRuns(a, today) ? <StatusBadge tone="success">{a.until ? `Shown until ${day(a.until)}` : "Shown"}</StatusBadge> : a.from > today ? <StatusBadge tone="warning">{`Starts ${day(a.from)}`}</StatusBadge> : <StatusBadge tone="neutral">{`Ended ${day(a.until)}`}</StatusBadge>;
  return (
    <Card title="Advertisements" subtitle="Your own offers or a partner's, placed where you choose on the page" actions={may && list.length < MAX && <Button size="sm" variant="secondary" icon="plus" onClick={add}>Add an advert</Button>}>
      <div className="space-y-4">
        {list.length === 0 && <p className="text-[13px] text-neutral-500">No adverts yet, so nothing shows on the page.</p>}
        <ul className="space-y-2">
          {list.map((a, i) => {
            const e = (k: string) => errs[`ads.${i}.${k}`];
            return (
              <Row key={a.id} title={a.title || "New advert"} picture={pics.url(a.image)} at={i} count={list.length} open={open === a.id} bad={Object.keys(errs).some(k => k.startsWith(`ads.${i}.`))} onOpen={() => setOpen(open === a.id ? "" : a.id)} onMove={by => put(l => swap(l, i, by))} onRemove={() => void remove(i)}
                badges={<><span className="text-[12px] text-neutral-500">{PLACE[a.place].split(",")[0]}</span>{state(a)}</>}>
                <div className="grid items-start gap-6 lg:grid-cols-2">
                  <div className="min-w-0 space-y-3">
                    <Toggle checked={a.on} onChange={on => edit(a.id, { on })} label="Show on the website" />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Select label="Place on the page" value={a.place} onChange={v => edit(a.id, { place: v as AdPlace })} options={(Object.keys(PLACE) as AdPlace[]).map(value => ({ value, label: PLACE[value] }))} />
                      <Select label="Look" value={a.look} onChange={v => edit(a.id, { look: v as SiteAd["look"] })} options={[{ value: "card", label: "Words and picture" }, { value: "picture", label: "Only the picture" }]} />
                    </div>
                    <TextInput label={a.look === "picture" ? "What the picture says" : "Title"} value={a.title} maxLength={80} onChange={x => edit(a.id, { title: x.target.value })} error={e("title")} hint={a.look === "picture" ? "For people who can't see the picture. It isn't printed on the page." : undefined} />
                    {a.look === "card" && <Textarea label="Text (optional)" value={a.text} onChange={v => edit(a.id, { text: v.slice(0, 240) })} hint={`${a.text.length} of 240 letters`} />}
                    <PicturePicker label="Picture" hint={e("image") ?? (a.look === "picture" ? "Wide, 1600 × 600 is best. The whole picture is shown." : "Wide is best. The edges may be cut.")} preview={<Pic url={pics.url(a.image)} />} has={!!a.image} describe={errorText} onPick={async f => { const image = await pics.add("wide", f); edit(a.id, { image }); }} onRemove={() => edit(a.id, { image: "" })} />
                    <TextInput label="Link (optional)" type="url" value={a.href} onChange={x => edit(a.id, { href: x.target.value.trim() })} onBlur={() => edit(a.id, { href: fullLink(a.href) })} placeholder="https://…" error={e("href")} />
                    {a.look === "card" && a.href && <TextInput label="Button" value={a.button} maxLength={30} onChange={x => edit(a.id, { button: x.target.value })} placeholder="Learn more" />}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <TextInput label="First day (optional)" type="date" value={a.from} onChange={x => edit(a.id, { from: x.target.value })} error={e("from")} />
                      <TextInput label="Last day (optional)" type="date" value={a.until} onChange={x => edit(a.id, { until: x.target.value })} error={e("until")} />
                    </div>
                  </div>
                  <Look><AdCard ad={{ ...a, title: a.title || "Title", image: pics.url(a.image) }} /></Look>
                </div>
              </Row>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}
