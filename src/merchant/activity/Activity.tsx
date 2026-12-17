// Who did what in the shop, from the server's own log. Nothing here can be changed or removed.
import { useEffect, useState } from "react";
import type { ShopActivityLine, ShopActivityPage } from "@devengine/contracts/open-data";
import { ACTIVITY_AREAS, activityText, AREA_TEXT } from "@devengine/core/activity";
import { formatDate } from "@devengine/core/format";
import { say } from "../../brand";
import { errorText } from "../../data/shop/actions";
import { activityPage } from "../../data/shop/ownData";
import { useShopTenant } from "../../data/shop/store";
import { useRemote } from "../../data/shop/useRemote";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { exportTables, type ExportFormat } from "../../workspace/export";
import { useCan } from "../access";
import { Card, ExportMenu, FilterSelect, Page, SearchBox } from "../kit";

const EXPORT_MOST = 2000;
const dayOf = (iso: string) => new Date(Date.parse(iso) + 6 * 3600_000).toISOString().slice(0, 10);

export default function Activity(_: { sub: string[] }) {
  const { tr, bn, date } = useLocale();
  const t = useShopTenant(), can = useCan(), toast = useToast();
  const [who, setWho] = useState(""), [area, setArea] = useState(""), [from, setFrom] = useState(""), [to, setTo] = useState(""), [typed, setTyped] = useState(""), [q, setQ] = useState("");
  const [more, setMore] = useState(false), [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { const id = setTimeout(() => setQ(typed.trim()), 350); return () => clearTimeout(id); }, [typed]);
  const wrong = !!from && !!to && from > to;
  const query = (limit: number, cursor?: string | null) => {
    const p = new URLSearchParams({ limit: String(limit) });
    for (const [k, v] of Object.entries({ who, area, from, to, q, cursor: cursor ?? "" })) if (v) p.set(k, v);
    return p.toString();
  };
  const key = query(50), list = useRemote<ShopActivityPage>(wrong ? null : `${t.id}?${key}`, () => activityPage(t, key));
  // the names stay while another filter loads
  useEffect(() => { if (list.data?.people) setPeople(list.data.people); }, [list.data?.people]);
  const filtered = !!(who || area || from || to || q);
  const words = (l: ShopActivityLine) => { const s = activityText(l.action, l.facts, bn); return { text: say(s.text), more: say(s.more) }; };
  const kindName = (l: ShopActivityLine) => ({ member: "", support: tr("Support", "সাপোর্ট"), platform: tr("Platform", "প্ল্যাটফর্ম"), system: tr("By itself", "নিজে থেকে"), api: tr("API key", "API কী") })[l.kind];
  const next = async () => {
    if (!list.data?.nextCursor || more) return;
    setMore(true);
    try { const p = await activityPage(t, query(50, list.data.nextCursor)); list.set(now => ({ ...now, items: [...now.items, ...p.items], nextCursor: p.nextCursor })); } catch (e) { toast(errorText(e), "error"); } finally { setMore(false); }
  };
  const save = async (f: ExportFormat) => {
    try {
      const all: ShopActivityLine[] = [];
      let cursor: string | null = null;
      do {
        const p: ShopActivityPage = await activityPage(t, query(100, cursor));
        all.push(...p.items);
        cursor = p.nextCursor;
      } while (cursor && all.length < EXPORT_MOST);
      // the PDF's letters are English only
      const lang = bn && f !== "pdf";
      await exportTables(f, `activity-${new Date().toISOString().slice(0, 10)}`, [{
        title: lang ? "অ্যাক্টিভিটি লগ" : "Activity log", subtitle: [from, to].filter(Boolean).join(" to ") || undefined,
        columns: (lang ? ["সময়", "কে", "কী করেছেন", "বিস্তারিত"] : ["When", "Who", "What", "Details"]).map(header => ({ header })),
        rows: all.map(l => { const s = activityText(l.action, l.facts, lang); return [formatDate(l.at, { digits: lang ? "bn" : "en", time: true }), l.who, say(s.text), say(s.more)]; }),
        note: cursor ? `The newest ${EXPORT_MOST} lines. Choose dates to get older ones.` : undefined,
      }], { kicker: "Activity" });
      if (cursor) toast(tr("Only the newest 2,000 lines are in the file. Choose dates for the rest.", "ফাইলে শুধু সর্বশেষ ২,০০০ লাইন। বাকিগুলোর জন্য তারিখ বাছুন।"));
    } catch (e) { toast(errorText(e), "error"); }
  };
  const dateInput = (label: string, v: string, set: (v: string) => void) => (
    <label className="flex h-10 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 text-[13px] text-neutral-500">{label}<input type="date" aria-label={label} value={v} onChange={e => set(e.target.value)} className="bg-transparent text-black focus:outline-none" /></label>
  );
  const days = (list.data?.items ?? []).reduce<{ day: string; lines: ShopActivityLine[] }[]>((a, l) => { const d = dayOf(l.at); if (a.at(-1)?.day === d) a.at(-1)!.lines.push(l); else a.push({ day: d, lines: [l] }); return a; }, []);
  return (
    <Page title={tr("Activity log", "অ্যাক্টিভিটি লগ")} subtitle={tr("Who did what. Nobody can change or remove a line.", "কে কী করেছেন। কেউ কোনো লাইন বদলাতে বা মুছতে পারে না।")} wide={false}
      actions={can("reports.export") && <ExportMenu disabled={!list.data?.items.length} onExport={save} />}>
      <div className="flex flex-wrap gap-2">
        <SearchBox value={typed} onChange={setTyped} placeholder={tr("Name, invoice, product…", "নাম, ইনভয়েস, পণ্য…")} />
        <FilterSelect label={tr("Person", "ব্যক্তি")} value={who} onChange={setWho} options={[{ value: "", label: tr("Everybody", "সবাই") }, ...people.map(p => ({ value: p.id, label: p.name })), { value: "support", label: tr("Support", "সাপোর্ট") }, { value: "system", label: tr("By itself or API", "নিজে থেকে বা API") }]} />
        <FilterSelect label={tr("Area", "অংশ")} value={area} onChange={setArea} options={[{ value: "", label: tr("Every area", "সব অংশ") }, ...ACTIVITY_AREAS.map(a => ({ value: a, label: bn ? AREA_TEXT[a].bn : AREA_TEXT[a].en }))]} />
        {dateInput(tr("From", "থেকে"), from, setFrom)}
        {dateInput(tr("To", "পর্যন্ত"), to, setTo)}
        {filtered && <Button variant="ghost" onClick={() => { setWho(""); setArea(""); setFrom(""); setTo(""); setTyped(""); setQ(""); }}>{tr("Clear", "মুছুন")}</Button>}
      </div>
      {wrong ? <ErrorState message={tr("The first date is after the second one.", "প্রথম তারিখ দ্বিতীয়টির পরে।")} />
        : list.error && !list.data ? <ErrorState message={list.error} onRetry={() => void list.reload()} />
        : !list.data ? <div className="space-y-2">{Array.from({ length: 6 }, (_x, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
        : !days.length ? <EmptyState icon="activity" title={filtered ? tr("Nothing matches", "কিছু মেলেনি") : tr("Nothing has happened yet", "এখনো কিছু হয়নি")} />
        : days.map(d => (
          <Card key={d.day} title={date(`${d.day}T06:00:00Z`)} pad={false}>
            <ul className="divide-y divide-neutral-100">
              {d.lines.map(l => {
                const s = words(l), tag = kindName(l);
                return (
                  <li key={l.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700"><Icon name={l.kind === "member" ? "user" : l.kind === "api" ? "layers" : l.kind === "system" ? "clock" : "help"} size={14} /></span>
                    <span className="min-w-0 flex-1 text-[13.5px]">
                      <span className="block break-words text-black"><b className="font-semibold">{l.who}</b> · {s.text}</span>
                      {s.more && <span className="block break-words text-[12.5px] text-neutral-500">{s.more}</span>}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1 text-[12px] tabular-nums text-neutral-500">{timeOf(l.at, bn)}{tag && <StatusBadge dot={false}>{tag}</StatusBadge>}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      {list.data?.nextCursor && !wrong && <div className="flex justify-center"><Button variant="secondary" loading={more} onClick={() => void next()}>{tr("Older", "আরও পুরোনো")}</Button></div>}
    </Page>
  );
}

const timeOf = (iso: string, bn: boolean) => new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
