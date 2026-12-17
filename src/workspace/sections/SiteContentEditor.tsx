// Super Admin → Website content in API mode: the words, notice, sections, featured shops, customer apps, adverts and reviews of
// DevEngine's landing page. Saved as one settings section ("content"); the page shows it within a minute.
import { useState } from "react";
import { SITE_SECTIONS, SiteContentSchema, type SiteContent, type SiteSection } from "@devengine/contracts/settings";
import Button from "../../ui/Button";
import { PageHeader, StatusBadge } from "../../ui/Display";
import { StickySaveBar, TextInput, Toggle } from "../../ui/Form";
import { useToast } from "../../ui/Toast";
import { Card, SearchBox, Textarea, useCan } from "../kit";
import { W, errorText, useWsDb } from "../wsData";
import { say } from "../../brand";
import { AdsCard, CustomerAppsCard, useSitePictures } from "./SiteShowcaseEditor";

const SECTION: Record<SiteSection, [string, string]> = {
  pricing: ["Pricing", "Your public plans and their prices"],
  apps: ["Shops on DevEngine", "The featured shops below, with links to their websites"],
  customerApps: ["Customer apps", "The apps below, with their store links"],
  ads: ["Advertisements", "The adverts below"],
  payments: ["Payment methods", "The cards, wallets and banks shops can take online"],
  reviews: ["Reviews", "The reviews below"],
};
const LINKS = new Set(["playUrl", "appleUrl", "href"]);
/** "reviews.0.quote" → the fields a problem belongs to */
const problems = (c: SiteContent): Record<string, string> => {
  const r = SiteContentSchema.safeParse(c);
  return r.success ? {} : Object.fromEntries(r.error.issues.map(i => [i.path.join("."), LINKS.has(String(i.path.at(-1))) ? "Use a full link that starts with https://" : i.message.startsWith("Too small") ? "Fill this in" : i.message]));
};

export default function SiteContentEditor() {
  const saved = useWsDb(d => d.platform.settings.content);
  return saved ? <Editor saved={saved} /> : null;
}

function Editor({ saved }: { saved: SiteContent }) {
  const tenants = useWsDb(d => d.tenants);
  const use = useWsDb(d => d.platform.storeUse);
  const may = useCan()("content.edit");
  const toast = useToast();
  const [draft, setDraft] = useState<SiteContent | null>(null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [q, setQ] = useState("");
  const c = draft ?? saved;
  const pics = useSitePictures(c);
  const set = (p: Partial<SiteContent> | ((now: SiteContent) => Partial<SiteContent>)) => setDraft(d => { const now = d ?? saved; return { ...now, ...(typeof p === "function" ? p(now) : p) }; });
  const errs = tried ? problems(c) : {};
  const live = new Set((use ?? []).filter(u => u.live).map(u => u.tenantId));
  const name = (id: string) => tenants.find(t => t.id === id)?.name ?? "A removed shop";
  const found = tenants.filter(t => live.has(t.id) && !c.featured.includes(t.id) && `${t.name} ${t.slug}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8);
  const move = (i: number, by: number) => { const f = [...c.featured]; [f[i], f[i + by]] = [f[i + by], f[i]]; set({ featured: f }); };
  const review = (i: number, p: Partial<SiteContent["reviews"][number]>) => set({ reviews: c.reviews.map((r, k) => (k === i ? { ...r, ...p } : r)) });

  const save = async () => {
    setTried(true);
    if (Object.keys(problems(c)).length) return toast("Some fields need a fix before this can be saved", "error");
    setBusy(true);
    try { await W.saveSettings("content", c); setDraft(null); setTried(false); toast("Website content saved"); } catch (e) { toast(errorText(e), "error"); }
    setBusy(false);
  };

  return (
    <div className="space-y-4 pb-24">
      <PageHeader eyebrow="Engage" title="Website content" subtitle={say("What people see on DevEngine's own website. Changes show within a minute.")} actions={<Button variant="secondary" icon="globe" onClick={() => window.open("/", "_blank", "noopener")}>Open the website</Button>} />
      {!may && <p className="rounded-xl border border-neutral-200 bg-white p-3 text-[13px] text-neutral-600">Your role can look at this page but not change it.</p>}
      <fieldset disabled={!may} className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
        <Card title="Top of the page">
          <div className="space-y-3">
            <TextInput label="Small line above the headline" value={c.heroBadge} maxLength={60} onChange={e => set({ heroBadge: e.target.value })} error={errs.heroBadge} />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label="Headline" value={c.headlineTop} maxLength={40} onChange={e => set({ headlineTop: e.target.value })} error={errs.headlineTop} />
              <TextInput label="Second line, in grey" value={c.headlineMuted} maxLength={40} onChange={e => set({ headlineMuted: e.target.value })} error={errs.headlineMuted} />
            </div>
            <Textarea label="Description" rows={4} value={c.description} onChange={v => set({ description: v.slice(0, 400) })} hint={errs.description ?? `${c.description.length} of 400 letters`} />
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="Notice" subtitle="Shown on the website and at the top of every shop's admin">
            <div className="space-y-3">
              <Toggle checked={c.banner.on} onChange={on => set({ banner: { ...c.banner, on } })} label="Show the notice" />
              <TextInput label="Text" value={c.banner.text} maxLength={240} onChange={e => set({ banner: { ...c.banner, text: e.target.value } })} placeholder={say("We update DevEngine tonight from 1:00 to 2:00.")} error={errs["banner.text"]} />
            </div>
          </Card>
          <Card title="Sections on the page">
            <div className="space-y-3">{SITE_SECTIONS.map(k => <Toggle key={k} checked={c.show[k]} onChange={v => set({ show: { ...c.show, [k]: v } })} label={say(SECTION[k][0])} description={SECTION[k][1]} />)}</div>
          </Card>
        </div>
        <Card title="Featured shops" subtitle="Only shops whose website is live can be picked, and one disappears from the page if its website goes offline">
          <div className="space-y-3">
            {c.featured.length === 0 && <p className="text-[13px] text-neutral-500">No featured shops, so this section stays off the page.</p>}
            <ul className="space-y-1.5">
              {c.featured.map((id, i) => (
                <li key={id} className="flex items-center gap-1.5 rounded-xl border border-neutral-200 py-1.5 pl-3 pr-1.5 text-[13px]">
                  <span className="min-w-0 flex-1 truncate font-semibold">{name(id)}</span>
                  {!live.has(id) && <StatusBadge tone="warning">Website offline</StatusBadge>}
                  <Button size="sm" variant="ghost" icon="arrowUp" aria-label={`Move ${name(id)} up`} disabled={!i} onClick={() => move(i, -1)} />
                  <Button size="sm" variant="ghost" icon="arrowDown" aria-label={`Move ${name(id)} down`} disabled={i === c.featured.length - 1} onClick={() => move(i, 1)} />
                  <Button size="sm" variant="ghost" icon="x" aria-label={`Remove ${name(id)}`} onClick={() => set({ featured: c.featured.filter(x => x !== id) })} />
                </li>
              ))}
            </ul>
            {may && c.featured.length < 24 && (
              <div>
                <SearchBox value={q} onChange={setQ} placeholder="Find a shop to add" />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {found.map(t => <Button key={t.id} size="sm" variant="secondary" icon="plus" onClick={() => set({ featured: [...c.featured, t.id] })}>{t.name}</Button>)}
                  {!found.length && <p className="text-[12.5px] text-neutral-500">{live.size ? "No other live shop matches." : "No shop has a live website yet."}</p>}
                </div>
              </div>
            )}
          </div>
        </Card>
        <Card title="App without a store link" subtitle="Said on every customer app below that isn't in a store yet">
          <Textarea label="Message" rows={2} value={c.app.message} onChange={v => set({ app: { message: v.slice(0, 300) } })} />
        </Card>
        <div className="space-y-4 xl:col-span-2">
          <CustomerAppsCard c={c} set={set} errs={errs} may={may} pics={pics} />
          <AdsCard c={c} set={set} errs={errs} may={may} pics={pics} />
        </div>
        <div className="xl:col-span-2">
          <Card title="Reviews" subtitle="Only real words from real customers, with their permission" actions={may && c.reviews.length < 12 && <Button size="sm" variant="secondary" icon="plus" onClick={() => set({ reviews: [...c.reviews, { business: "", person: "", quote: "", result: "" }] })}>Add a review</Button>}>
            {c.reviews.length === 0 && <p className="text-[13px] text-neutral-500">No reviews yet, so this section stays off the page.</p>}
            <div className="grid gap-3 lg:grid-cols-2">
              {c.reviews.map((r, i) => (
                <div key={i} className="space-y-3 rounded-xl border border-neutral-200 p-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TextInput label="Shop" value={r.business} maxLength={80} onChange={e => review(i, { business: e.target.value })} error={errs[`reviews.${i}.business`]} />
                    <TextInput label="Person" value={r.person} maxLength={80} onChange={e => review(i, { person: e.target.value })} placeholder="Name · Owner" />
                  </div>
                  <Textarea label="What they said" value={r.quote} onChange={v => review(i, { quote: v.slice(0, 400) })} hint={errs[`reviews.${i}.quote`]} />
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1"><TextInput label="Result (optional)" value={r.result} maxLength={60} onChange={e => review(i, { result: e.target.value })} placeholder="2 branches connected" /></div>
                    <Button variant="ghost" icon="trash" aria-label={`Remove the review of ${r.business || "this shop"}`} onClick={() => set({ reviews: c.reviews.filter((_, k) => k !== i) })} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </fieldset>
      <StickySaveBar dirty={may && !!draft && JSON.stringify(draft) !== JSON.stringify(saved)} saving={busy} onSave={() => void save()} onDiscard={() => { setDraft(null); setTried(false); }} />
    </div>
  );
}
