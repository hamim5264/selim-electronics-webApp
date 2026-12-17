// /workspace/announcements: banners, modals and inbox messages targeted at shops, with a phone and desktop preview.
import { useEffect, useState } from "react";
import type { Announcement, LifecycleStatus, Vertical } from "../../data/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { PageHeader, SegmentedControl, StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { useConfirm } from "../../ui/Confirm";
import { W, errorText, useWsDb, wsNow } from "../wsData";
import { LIFECYCLE, announcementMatches } from "../logic";
import { Card, NoPermission, Textarea, useCan, useMember, useWs, VERTICAL_LABEL } from "../kit";

const TONE_CLS: Record<Announcement["tone"], string> = { info: "bg-black text-white", warning: "bg-amber-400 text-black", success: "bg-brand text-black" };

function Preview({ a, lang }: { a: Announcement; lang: "en" | "bn" }) {
  const title = lang === "bn" ? a.titleBn || a.titleEn : a.titleEn;
  const body = lang === "bn" ? a.bodyBn || a.bodyEn : a.bodyEn;
  const banner = (
    <div className={`flex items-center gap-2 px-3 py-2 text-[11px] ${TONE_CLS[a.tone]}`}>
      <Icon name="bell" size={12} /><span className="min-w-0 flex-1 truncate"><b>{title || "Title"}</b> {body}</span>
      {a.ctaLabel && <span className="rounded bg-white/90 px-1.5 py-0.5 font-bold text-black">{a.ctaLabel}</span>}
    </div>
  );
  const modal = (
    <div className="absolute inset-0 flex items-center justify-center bg-black/40 p-3">
      <div className="w-full max-w-[240px] rounded-2xl bg-white p-4 text-center shadow-xl">
        <div className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full ${TONE_CLS[a.tone]}`}><Icon name="bell" size={15} /></div>
        <div className="mt-2 text-[13px] font-bold">{title || "Title"}</div>
        <div className="mt-1 text-[11px] text-neutral-600">{body}</div>
        {a.ctaLabel && <div className="mt-3 rounded-lg bg-black py-1.5 text-[11px] font-bold text-white">{a.ctaLabel}</div>}
      </div>
    </div>
  );
  const inbox = <div className="m-3 rounded-xl border border-neutral-200 bg-white p-3 text-[11px]"><div className="flex items-center gap-1.5 font-bold"><span className="h-1.5 w-1.5 rounded-full bg-brand" />{title || "Title"}</div><div className="mt-1 text-neutral-600">{body}</div></div>;
  const skeleton = <div className="space-y-2 p-3">{[70, 90, 55].map(w => <div key={w} className="h-2.5 rounded bg-neutral-100" style={{ width: `${w}%` }} />)}<div className="grid grid-cols-2 gap-2 pt-1">{[1, 2, 3, 4].map(i => <div key={i} className="h-10 rounded-lg bg-neutral-100" />)}</div></div>;
  return (
    <div className="grid items-end gap-4 sm:grid-cols-[150px_1fr]">
      <div className="relative mx-auto h-[300px] w-[150px] overflow-hidden rounded-[26px] border-[5px] border-black bg-white">
        <div className="mx-auto mt-1 h-1.5 w-10 rounded-full bg-black" />
        {a.kind === "banner" && banner}
        {a.kind === "inbox" && inbox}
        {skeleton}
        {a.kind === "modal" && modal}
      </div>
      <div className="relative hidden h-[220px] overflow-hidden rounded-xl border border-neutral-300 bg-white sm:block">
        <div className="flex h-5 items-center gap-1 border-b border-neutral-200 bg-neutral-50 px-2">{[1, 2, 3].map(i => <span key={i} className="h-1.5 w-1.5 rounded-full bg-neutral-300" />)}</div>
        <div className="flex h-[calc(100%-20px)]">
          <div className="w-14 bg-[#0a0a0a]" />
          <div className="relative flex-1">{a.kind === "banner" && banner}{a.kind === "inbox" && inbox}{skeleton}{a.kind === "modal" && modal}</div>
        </div>
      </div>
    </div>
  );
}

/** ISO time ↔ the value of a datetime-local input (the viewer's own clock). */
const toLocal = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const blank = (by: string): Announcement => ({
  id: `an_${Date.now().toString(36)}`, kind: "banner", tone: "info", titleEn: "", titleBn: "", bodyEn: "", bodyBn: "",
  target: { plans: [], verticals: [], statuses: [], districts: [], tenantIds: [] }, startsAt: wsNow().toISOString(), endsAt: null, createdAt: wsNow().toISOString(), createdBy: by,
});

function Chips<T extends string>({ label, all, value, onChange, name }: { label: string; all: T[]; value: T[]; onChange: (v: T[]) => void; name: (v: T) => string }) {
  return (
    <div>
      <div className="mb-1.5 text-[12.5px] font-semibold">{label} <span className="font-normal text-neutral-400">{value.length ? `${value.length} selected` : "any"}</span></div>
      <div className="flex flex-wrap gap-1.5">{all.map(v => { const on = value.includes(v); return <button type="button" key={v} onClick={() => onChange(on ? value.filter(x => x !== v) : [...value, v])} className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold ${on ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-600"}`}>{name(v)}</button>; })}</div>
    </div>
  );
}

export default function Announcements() {
  const db = useWsDb(d => d);
  const { route, go } = useWs();
  const { date } = useLocale();
  const can = useCan();
  const me = useMember();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const list = db.platform.announcements;
  const [draft, setDraft] = useState<Announcement | null>(null);
  const [lang, setLang] = useState<"en" | "bn">("bn");

  useEffect(() => {
    if (route.id === "new") {
      const a = blank(me.name);
      const pre = sessionStorage.getItem("ws_announce_targets");
      if (pre) { a.target.tenantIds = JSON.parse(pre) as string[]; sessionStorage.removeItem("ws_announce_targets"); }
      setDraft(a);
    } else if (route.id) setDraft(list.find(a => a.id === route.id) ?? null);
    else setDraft(null);
  }, [route.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const reach = (a: Announcement) => db.tenants.filter(t => announcementMatches({ ...a, startsAt: "2000-01-01", endsAt: null }, t, db, wsNow())).length;
  const now = wsNow();
  const state = (a: Announcement) => (new Date(a.startsAt) > now ? "scheduled" : a.endsAt && new Date(a.endsAt) < now ? "ended" : "live");

  const run = async (work: Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work;
      toast(done);
      go("/announcements");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  if (draft) {
    const isNew = !list.some(a => a.id === draft.id);
    const ok = draft.titleEn.trim().length > 2 && draft.bodyEn.trim().length > 2;
    const g = draft.target;
    const setT = (patch: Partial<Announcement["target"]>) => setDraft({ ...draft, target: { ...g, ...patch } });
    return (
      <div className="space-y-4">
        <button onClick={() => go("/announcements")} className="inline-flex items-center gap-1 text-[13px] font-semibold text-neutral-500 hover:text-black"><Icon name="chevronLeft" size={15} /> Announcements</button>
        <PageHeader title={isNew ? "New announcement" : "Edit announcement"} subtitle={`Reaches ${reach(draft)} shops`} />
        <div className="grid gap-4 xl:grid-cols-[1fr_480px]">
          <fieldset disabled={!can("content.edit")} className="min-w-0 space-y-4">
            <Card title="Message">
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <SegmentedControl value={draft.kind} onChange={v => setDraft({ ...draft, kind: v })} options={[{ value: "banner", label: "Banner" }, { value: "modal", label: "Pop-up" }, { value: "inbox", label: "Inbox" }]} />
                  <SegmentedControl value={draft.tone} onChange={v => setDraft({ ...draft, tone: v })} options={[{ value: "info", label: "Info" }, { value: "warning", label: "Warning" }, { value: "success", label: "Good news" }]} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextInput label="Title (English)" value={draft.titleEn} onChange={e => setDraft({ ...draft, titleEn: e.target.value })} />
                  <TextInput label="শিরোনাম (বাংলা)" value={draft.titleBn} onChange={e => setDraft({ ...draft, titleBn: e.target.value })} />
                  <Textarea label="Body (English)" value={draft.bodyEn} onChange={v => setDraft({ ...draft, bodyEn: v })} />
                  <Textarea label="বার্তা (বাংলা)" value={draft.bodyBn} onChange={v => setDraft({ ...draft, bodyBn: v })} />
                  <TextInput label="Button label (optional)" value={draft.ctaLabel ?? ""} onChange={e => setDraft({ ...draft, ctaLabel: e.target.value || undefined })} />
                  <TextInput label="Button link" value={draft.ctaUrl ?? ""} onChange={e => setDraft({ ...draft, ctaUrl: e.target.value || undefined })} placeholder="/admin/subscription" />
                </div>
              </div>
            </Card>
            <Card title="Audience" subtitle={g.tenantIds.length ? `${g.tenantIds.length} specific shops (other filters ignored)` : "Leave a filter empty to include everyone"}>
              <div className="space-y-4">
                {g.tenantIds.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded-xl bg-cyan-50 p-3 text-[12.5px] text-cyan-900">{g.tenantIds.map(id => db.tenants.find(t => t.id === id)?.name).join(", ")}<button type="button" onClick={() => setT({ tenantIds: [] })} className="font-semibold underline">Clear</button></div>}
                <Chips label="Plans" all={db.plans.map(p => p.id)} value={g.plans} onChange={v => setT({ plans: v })} name={id => db.plans.find(p => p.id === id)?.nameEn ?? id} />
                <Chips label="Verticals" all={Object.keys(VERTICAL_LABEL) as Vertical[]} value={g.verticals} onChange={v => setT({ verticals: v })} name={v => VERTICAL_LABEL[v]} />
                <Chips label="Status" all={["trialing", "active", "past_due", "restricted"] as LifecycleStatus[]} value={g.statuses} onChange={v => setT({ statuses: v })} name={s => LIFECYCLE[s].label} />
                <Chips label="Districts" all={[...new Set(db.tenants.map(t => t.district).filter(Boolean))].sort()} value={g.districts} onChange={v => setT({ districts: v })} name={d => d} />
              </div>
            </Card>
            <Card title="Schedule">
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInput label="Starts" type="datetime-local" value={toLocal(draft.startsAt)} onChange={e => e.target.value && setDraft({ ...draft, startsAt: new Date(e.target.value).toISOString() })} />
                <TextInput label="Ends (optional)" type="datetime-local" value={toLocal(draft.endsAt)} onChange={e => setDraft({ ...draft, endsAt: e.target.value ? new Date(e.target.value).toISOString() : null })} />
              </div>
            </Card>
          </fieldset>
          <div className="space-y-4 xl:sticky xl:top-[84px] xl:self-start">
            <Card title="Preview" actions={<SegmentedControl size="sm" value={lang} onChange={setLang} options={[{ value: "bn", label: "বাংলা" }, { value: "en", label: "EN" }]} />}><Preview a={draft} lang={lang} /></Card>
            {can("content.edit") ? (
              <div className="flex gap-2">
                <Button className="flex-1" disabled={!ok} loading={busy} icon="send" onClick={() => void run(W.saveAnnouncement(draft, isNew), `Published to ${reach(draft)} shops`)}>Publish</Button>
                {!isNew && <Button variant="ghost" disabled={busy} className="text-red-600" onClick={async () => { if (await confirm({ title: "Delete this announcement?", body: "Shops stop seeing it right away.", confirmLabel: "Delete", tone: "danger" })) void run(W.deleteAnnouncement(draft.id), "Deleted"); }}>Delete</Button>}
              </div>
            ) : <NoPermission what="publish announcements" />}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Engage" title="Announcements" subtitle="Tell shops about outages, offers and new features." actions={can("content.edit") && <Button icon="plus" onClick={() => go("/announcements/new")}>New</Button>} />
      {list.length === 0 && <Card><p className="text-[13px] text-neutral-500">No announcements yet.</p></Card>}
      <div className="grid gap-3 md:grid-cols-2">
        {list.map(a => (
          <button key={a.id} onClick={() => go(`/announcements/${a.id}`)} className="rounded-2xl border border-neutral-200 bg-white p-4 text-left hover:border-black">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={state(a) === "live" ? "success" : state(a) === "scheduled" ? "brand" : "neutral"}>{state(a)}</StatusBadge>
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11.5px] font-semibold capitalize">{a.kind}</span>
              <span className="ml-auto text-[12px] text-neutral-500">{reach(a)} shops</span>
            </div>
            <div className="mt-2 text-[15px] font-bold text-black">{a.titleEn}</div>
            <div className="mt-0.5 line-clamp-2 text-[13px] text-neutral-600">{a.bodyEn}</div>
            <div className="mt-2 text-[12px] text-neutral-400">{date(a.startsAt)}{a.endsAt ? ` – ${date(a.endsAt)}` : ""} · {a.createdBy}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
