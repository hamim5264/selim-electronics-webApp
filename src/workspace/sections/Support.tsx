// /workspace/support/:id: ticket list with SLA timers and a thread (two panes from tablet up).
import { useState } from "react";
import { mockNow, useMockDb } from "../../data/mock/store";
import type { Ticket } from "../../data/types";
import { useLocale } from "../../i18n";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { PageHeader, StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { replyTicket, updateTicket } from "../actions";
import { FilterSelect, SearchBox, Tabs, duration, relTime, useMember, useWs } from "../kit";
import { useTick } from "./Shop360";

const PRIO: Record<Ticket["priority"], "danger" | "warning" | "neutral" | "brand"> = { urgent: "danger", high: "warning", normal: "brand", low: "neutral" };

function Sla({ t }: { t: Ticket }) {
  const now = mockNow();
  if (t.status === "solved") return <span className="text-[11.5px] text-neutral-400">solved</span>;
  const mins = (new Date(t.slaDueAt).getTime() - now.getTime()) / 60000;
  const cls = mins < 0 ? "bg-red-600 text-white" : mins < 120 ? "bg-amber-100 text-amber-900" : "bg-neutral-100 text-neutral-700";
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-bold tabular-nums ${cls}`}><Icon name="clock" size={11} />{mins < 0 ? `${duration(-mins)} over` : `${duration(mins)} left`}</span>;
}

export default function Support() {
  useTick(30000);
  const db = useMockDb(d => d);
  const { route, go } = useWs();
  const me = useMember();
  const [tab, setTab] = useState<"open" | "mine" | "pending" | "solved">("open");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const tickets = db.platform.tickets.filter(t =>
    (tab === "open" ? t.status === "open" : tab === "mine" ? t.assigneeId === me.id && t.status !== "solved" : t.status === tab) &&
    (cat === "all" || t.category === cat) &&
    `${t.id} ${t.subject} ${db.tenants.find(x => x.id === t.tenantId)?.name}`.toLowerCase().includes(q.toLowerCase()),
  ).sort((a, b) => a.slaDueAt.localeCompare(b.slaDueAt));
  const sel = db.platform.tickets.find(t => t.id === route.id);
  const now = mockNow();
  const count = (f: (t: Ticket) => boolean) => db.platform.tickets.filter(f).length;

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Operate" title="Support desk" subtitle={`${count(t => t.status !== "solved" && new Date(t.slaDueAt) < now)} past SLA`} />
      <div className="grid gap-4 md:grid-cols-[minmax(280px,380px)_1fr]">
        <div className={`space-y-3 ${sel ? "hidden md:block" : ""}`}>
          <Tabs value={tab} onChange={setTab} tabs={[{ value: "open", label: "Open", count: count(t => t.status === "open") }, { value: "mine", label: "Mine", count: count(t => t.assigneeId === me.id && t.status !== "solved") }, { value: "pending", label: "Pending" }, { value: "solved", label: "Solved" }]} />
          <div className="flex gap-2"><SearchBox value={q} onChange={setQ} placeholder="Search tickets" /><FilterSelect label="Category" value={cat} onChange={setCat} options={[{ value: "all", label: "All" }, ...["billing", "technical", "onboarding", "verification", "feature"].map(c => ({ value: c, label: c }))]} /></div>
          <ul className="space-y-2">
            {tickets.length === 0 && <li className="rounded-2xl border border-dashed border-neutral-300 p-6 text-center text-[13px] text-neutral-500">No tickets here.</li>}
            {tickets.map(t => (
              <li key={t.id}>
                <button onClick={() => go(`/support/${t.id}`)} className={`w-full rounded-2xl border bg-white p-3.5 text-left transition-colors ${sel?.id === t.id ? "border-black ring-2 ring-black/5" : "border-neutral-200 hover:border-neutral-400"}`}>
                  <div className="flex items-center gap-2"><span className="text-[12px] font-semibold text-neutral-500">{t.id}</span><StatusBadge tone={PRIO[t.priority]} dot={false}>{t.priority}</StatusBadge><span className="ml-auto"><Sla t={t} /></span></div>
                  <div className="mt-1.5 line-clamp-2 text-[13.5px] font-semibold text-black">{t.subject}</div>
                  <div className="mt-1 flex justify-between text-[12px] text-neutral-500"><span className="truncate">{db.tenants.find(x => x.id === t.tenantId)?.name}</span><span>{relTime(t.messages[t.messages.length - 1]?.at ?? t.createdAt, now)}</span></div>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className={sel ? "" : "hidden md:block"}>{sel ? <Thread t={sel} /> : <div className="flex h-full min-h-[300px] items-center justify-center rounded-2xl border border-dashed border-neutral-300 text-[13px] text-neutral-500">Pick a ticket</div>}</div>
      </div>
    </div>
  );
}

function Thread({ t }: { t: Ticket }) {
  const db = useMockDb(d => d);
  const { date } = useLocale();
  const { go } = useWs();
  const toast = useToast();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const shop = db.tenants.find(x => x.id === t.tenantId);
  const staff = db.platform.members.filter(m => m.status === "active" && (m.role === "support" || m.role === "owner" || m.role === "reviewer" || m.role === "finance"));
  return (
    <div className="flex flex-col rounded-2xl border border-neutral-200 bg-white">
      <div className="space-y-3 border-b border-neutral-100 p-4">
        <button onClick={() => go("/support")} className="inline-flex items-center gap-1 text-[13px] font-semibold text-neutral-500 hover:text-black md:hidden"><Icon name="chevronLeft" size={15} /> Tickets</button>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0"><div className="text-[12px] font-semibold text-neutral-500">{t.id} · {t.category}</div><h2 className="text-[16px] font-bold text-black">{t.subject}</h2></div>
          <Sla t={t} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {shop && <Button size="sm" variant="secondary" icon="store" onClick={() => go(`/shops/${shop.id}`)}>{shop.name}</Button>}
          <select aria-label="Assignee" value={t.assigneeId ?? ""} onChange={e => { updateTicket(t.id, { assigneeId: e.target.value || null }); toast("Assigned"); }} className="h-8 rounded-lg border border-neutral-200 bg-white px-2 text-[12.5px]">
            <option value="">Unassigned</option>{staff.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <select aria-label="Priority" value={t.priority} onChange={e => updateTicket(t.id, { priority: e.target.value as Ticket["priority"] })} className="h-8 rounded-lg border border-neutral-200 bg-white px-2 text-[12.5px]">
            {(["low", "normal", "high", "urgent"] as const).map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          {t.status !== "solved" ? <Button size="sm" variant="brand" icon="check" onClick={() => { updateTicket(t.id, { status: "solved" }); toast(`${t.id} solved`); }}>Solve</Button> : <Button size="sm" variant="secondary" onClick={() => updateTicket(t.id, { status: "open" })}>Reopen</Button>}
        </div>
      </div>
      <ol className="max-h-[52dvh] flex-1 space-y-3 overflow-y-auto p-4">
        {t.messages.map(m => (
          <li key={m.id} className={`flex gap-2.5 ${m.from === "shop" ? "" : "flex-row-reverse"}`}>
            <Avatar name={m.author} size={30} />
            <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13.5px] ${m.from === "shop" ? "bg-neutral-100 text-black" : m.from === "note" ? "border border-dashed border-amber-300 bg-amber-50 text-amber-950" : "bg-black text-white"}`}>
              <div className={`mb-0.5 text-[11.5px] font-semibold ${m.from === "staff" ? "text-neutral-300" : "text-neutral-500"}`}>{m.author}{m.from === "note" && " · internal note"} · {date(m.at, true)}</div>
              <p className="whitespace-pre-wrap">{m.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="space-y-2 border-t border-neutral-100 p-3">
        <div className="flex flex-wrap gap-1.5">{db.platform.cannedReplies.map(c => <button key={c.id} onClick={() => setBody(c.body.replace("{owner}", shop?.ownerName ?? "there"))} className="rounded-full border border-neutral-200 px-2.5 py-1 text-[12px] font-medium hover:border-black">{c.title}</button>)}</div>
        <textarea value={body} onChange={e => setBody(e.target.value)} rows={3} placeholder={internal ? "Internal note (the shop won't see it)" : "Reply to the shop…"} className={`w-full rounded-xl border px-3 py-2 text-[13.5px] focus:outline-none ${internal ? "border-amber-300 bg-amber-50/50 focus:border-amber-500" : "border-neutral-200 focus:border-black"}`} />
        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-[12.5px] font-medium"><input type="checkbox" className="accent-black" checked={internal} onChange={e => setInternal(e.target.checked)} />Internal note</label>
          <Button icon="send" disabled={body.trim().length < 2} onClick={() => { replyTicket(t.id, body.trim(), internal); setBody(""); toast(internal ? "Note added" : "Reply sent (SMS + email simulated)"); }}>{internal ? "Add note" : "Send"}</Button>
        </div>
      </div>
    </div>
  );
}
