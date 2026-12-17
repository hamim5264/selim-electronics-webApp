// Shop 360 in API mode: the summary, the people who work there, the team's notes, the whole activity, and the end of a
// closed shop's data (a copy first, then deletion after thirty days). All of it from GET /platform/tenants/:id/care.
import { useCallback, useEffect, useState } from "react";
import { DELETION_WAIT_DAYS, type ShopCare } from "@devengine/contracts/shop-care";
import { HEALTH_FROM_DAYS, SETUP_LABEL, SETUP_STEPS, oldEnoughForHealth } from "@devengine/core/platform/health";
import { planPrice } from "@devengine/core/platform/billing";
import { api } from "../../api/client";
import type { MockDb, Tenant } from "../../data/types";
import type { LimitKey } from "../../entitlements";
import { useLocale } from "../../i18n";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { ErrorState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { effectiveFor } from "../effective";
import { tenantHealth, tenantMrr } from "../logic";
import { Card, KV, NoPermission, ReasonDialog, Textarea, relTime, useCan, useMember, useWs } from "../kit";
import { AuditList } from "../sections/Audit";
import { HealthRing, UsageRow } from "../sections/shopParts";
import { errorText, wsNow } from "../wsData";
import { useAuditLog } from "./auditLog";
import { Deliveries, fileSize, saveFile } from "./parts";
import { loadPlatformState } from "./platformState";
import { brand, say } from "../../brand";

export type Care = { data: ShopCare | null; error: string | null; reload: () => Promise<void> };
export function useCare(tenantId: string): Care {
  const [data, setData] = useState<ShopCare | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => api<ShopCare>("GET", `/platform/tenants/${tenantId}/care`, undefined, "platform").then(d => { setData(d); setError(null); }, e => setError(errorText(e))), [tenantId]);
  useEffect(() => { setData(null); void reload(); }, [reload]);
  return { data, error, reload };
}

const waiting = <div className="flex h-40 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>;
/** The care of the shop, or the loading or error state in its place. */
function Loaded({ care, children }: { care: Care; children: (c: ShopCare) => React.ReactNode }) {
  if (care.data) return <>{children(care.data)}</>;
  return care.error ? <ErrorState message={care.error} onRetry={() => void care.reload()} /> : waiting;
}
/** Runs a change, then loads the shop again. True when it worked. */
function useAct(care: Care) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      await care.reload();
      toast(done);
      return true;
    } catch (e) {
      toast(errorText(e), "error");
      return false;
    } finally { setBusy(false); }
  };
  return { act, busy };
}

// ── Summary ─────────────────────────────────────────────────────────────────────
export function Summary({ t, db, care }: { t: Tenant; db: MockDb; care: Care }) {
  const { money, date, num } = useLocale();
  const { go } = useWs();
  const eff = effectiveFor(t, db), now = wsNow(), h = t.health;
  const pv = db.planVersions.find(v => v.id === t.planVersionId);
  const owner = care.data?.people.find(p => p.isOwner);
  const pinned = care.data?.notes.filter(n => n.pinned) ?? [];
  const open = db.platform.tickets.filter(x => x.tenantId === t.id && x.status !== "solved").length;
  return (
    <div className="space-y-4">
      {pinned.map(n => <button key={n.id} onClick={() => go(`/shops/${t.id}/notes`)} className="flex w-full items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-left text-[13px] text-amber-950"><Icon name="star" size={14} className="mt-0.5 shrink-0" /><span className="whitespace-pre-wrap">{n.body}</span></button>)}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Health">
          {h ? (
            <>
              <div className="flex items-center gap-4">
                {oldEnoughForHealth(t.createdAt, now) && <HealthRing score={tenantHealth(t, db)} />}
                <ul className="space-y-1 text-[12.5px] text-neutral-600">
                  <li>Worked on {num(h.activeDays14)} of the last 14 days</li>
                  <li>{num(h.sales7d)} sales in 7 days</li>
                  <li>{num(open)} open tickets</li>
                  {!oldEnoughForHealth(t.createdAt, now) && <li>The score starts after the first {HEALTH_FROM_DAYS} days.</li>}
                </ul>
              </div>
              <ul className="mt-4 space-y-1.5 border-t border-neutral-100 pt-3 text-[12.5px]">
                {SETUP_STEPS.map(s => { const done = t.setup?.includes(s); return <li key={s} className={`flex items-center gap-2 ${done ? "text-black" : "text-neutral-400"}`}><Icon name={done ? "checkCircle" : "clock"} size={14} className={done ? "text-cyan-700" : ""} />{SETUP_LABEL[s]}{!done && ": not yet"}</li>; })}
              </ul>
            </>
          ) : <p className="text-[13px] text-neutral-500">Counted every hour. The first count is on its way.</p>}
        </Card>
        <Card title="Subscription">
          <KV k="Plan" v={`${db.plans.find(p => p.id === pv?.planId)?.nameEn ?? "—"} v${pv?.version ?? "?"}`} />
          <KV k="Price" v={`${money(planPrice(pv, t.billingCycle ?? "month"), { decimals: 0 })}/${t.billingCycle === "year" ? "yr" : "mo"}`} />
          <KV k="MRR" v={money(tenantMrr(t, db), { decimals: 0 })} />
          <KV k="To pay" v={money(db.platform.invoices.filter(i => i.tenantId === t.id && i.status === "open").reduce((s, i) => s + i.total, 0), { decimals: 0 })} />
          {t.trialEndsAt && t.status === "trialing" && <KV k="Trial ends" v={date(t.trialEndsAt)} />}
          {t.currentPeriodEnd && <KV k={t.cancelAt ? "Cancelled, ends" : "Paid until"} v={date(t.currentPeriodEnd)} />}
          <KV k="Member since" v={date(t.createdAt)} />
          <KV k="Last active" v={t.lastActiveAt ? relTime(t.lastActiveAt, now) : "Never"} />
        </Card>
        <Card title="Owner">
          <KV k="Name" v={t.ownerName || "—"} />
          <KV k="Phone" v={t.ownerPhone ? <a className="underline" href={`tel:${t.ownerPhone}`}>{t.ownerPhone}</a> : "—"} />
          <KV k="Email" v={owner?.email ? <a className="break-all underline" href={`mailto:${owner.email}`}>{owner.email}</a> : care.data ? "not given" : "…"} />
          <KV k="District" v={t.district || "—"} />
          <KV k="Website" v={care.data?.website ? <a className="break-all underline" href={care.data.website} target="_blank" rel="noreferrer">Open</a> : care.data ? "not live" : "…"} />
          {t.ownerPhone && <a href={`https://wa.me/${t.ownerPhone.replace(/\D/g, "").replace(/^0/, "880")}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-cyan-800 hover:underline"><Icon name="chat" size={13} /> WhatsApp the owner</a>}
        </Card>
        <Card title="Key usage" className="lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-2">
            {(["limit.products", "limit.staff", "limit.branches", "limit.registers"] as LimitKey[]).map(k => <UsageRow key={k} k={k} used={t.usage[k] ?? 0} max={eff.limits[k]} />)}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-neutral-100 pt-3 text-[12.5px] text-neutral-600">
            <span>Mode <b className="text-black">{eff.mode === "full" ? "full" : eff.mode === "read_only" ? "read-only" : "locked"}</b></span>
            <span><b className="text-black">{eff.features.size}</b> features on</span>
            <span><b className="text-black">{t.addons.length}</b> add-ons</span>
            <span><b className="text-black">{t.overrides.filter(o => !o.revokedAt && (!o.expiresAt || new Date(o.expiresAt) > now)).length}</b> live overrides</span>
          </div>
        </Card>
        <Card title={`Branches (${care.data?.branches.length ?? t.branchCount ?? 0})`}>
          <ul className="space-y-2">{care.data?.branches.map(b => <li key={b.id} className="flex items-center justify-between gap-3 text-[13px]"><span className="font-medium">{b.name}</span><span className="text-neutral-500">{[b.kind, b.district].filter(Boolean).join(", ")}</span></li>)}</ul>
        </Card>
      </div>
    </div>
  );
}

// ── People ──────────────────────────────────────────────────────────────────────
export function People({ t, care }: { t: Tenant; care: Care }) {
  const can = useCan(), { date } = useLocale(), { act } = useAct(care);
  const [who, setWho] = useState<ShopCare["people"][number] | null>(null);
  const may = can("tenants.control") || can("support.access");
  return (
    <Loaded care={care}>{c => (
      <div className="space-y-4">
        <Card title={`People (${c.people.length})`} subtitle="The owner manages the team. You can only reset somebody's sign-in." pad={false}>
          <ul className="divide-y divide-neutral-100">
            {c.people.length === 0 && <li className="p-5 text-[13px] text-neutral-500">Nobody works here any more.</li>}
            {c.people.map(p => (
              <li key={p.memberId} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <Avatar src={p.avatar} name={p.name} size={36} />
                <div className="min-w-0 flex-1 basis-48">
                  <div className="truncate text-[13.5px] font-semibold">{p.name}</div>
                  <div className="text-[12px] text-neutral-500">{p.isOwner ? "Owner" : p.role} · {p.phone}{p.email ? ` · ${p.email}` : ""}</div>
                  <div className="text-[12px] text-neutral-400">{p.lastSeenAt ? `last here ${relTime(p.lastSeenAt, wsNow())}` : "never opened the shop"}</div>
                </div>
                {p.status !== "active" && <StatusBadge tone="neutral">{p.status}</StatusBadge>}
                {may && p.status === "active" && <Button size="sm" variant="secondary" onClick={() => setWho(p)}>Reset sign-in</Button>}
              </li>
            ))}
          </ul>
        </Card>
        {!may && <NoPermission what="reset a sign-in" />}
        <Card title="Written to the owner and the team" subtitle={say("Messages about this shop from DevEngine, except bills (those are under Billing)")}><Deliveries list={c.messages} empty="Nothing yet." /></Card>
        {c.people.length > 0 && <p className="text-[12px] text-neutral-500">Shop opened {date(t.createdAt)}.</p>}
        <ReasonDialog open={!!who} onClose={() => setWho(null)} danger title={`Reset the sign-in of ${who?.name ?? ""}`} confirmLabel="Reset sign-in" body={<>Their password stops working at once and they are signed out everywhere. They choose a new password with “Forgot password?” on the sign-in page, with a code sent to their own phone or email. Their till PIN stays; the owner changes it under Staff. Call them first to be sure it is really them who asks.</>}
          onConfirm={reason => { if (who) void act(() => api("POST", `/platform/tenants/${t.id}/people/${who.memberId}/reset`, { reason }, "platform"), `${who.name} has to choose a new password`); }} />
      </div>
    )}</Loaded>
  );
}

// ── Notes ───────────────────────────────────────────────────────────────────────
export function Notes({ t, care }: { t: Tenant; care: Care }) {
  const { date } = useLocale(), me = useMember(), can = useCan(), confirm = useConfirm(), { act, busy } = useAct(care);
  const [body, setBody] = useState("");
  const write = me.role !== "viewer", path = `/platform/tenants/${t.id}/notes`;
  return (
    <Loaded care={care}>{c => (
      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <Card title="Add note" subtitle={say("Only the DevEngine team reads these. The shop never sees them.")}>
          {!write ? <NoPermission what="write notes" /> : <>
            <Textarea label="Note" value={body} onChange={setBody} rows={4} placeholder="Called the owner about moving to Business…" />
            <Button className="mt-3" loading={busy} disabled={body.trim().length < 2} onClick={() => void act(() => api("POST", path, { body: body.trim() }, "platform"), "Note saved").then(ok => { if (ok) setBody(""); })}>Save note</Button>
          </>}
        </Card>
        <Card title={`Notes (${c.notes.length})`} pad={false}>
          <ul className="divide-y divide-neutral-100">
            {c.notes.length === 0 && <li className="p-5 text-[13px] text-neutral-500">No notes yet.</li>}
            {c.notes.map(n => (
              <li key={n.id} className={`flex gap-1 px-4 py-3 sm:px-5 ${n.pinned ? "bg-amber-50/60" : ""}`}>
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap break-words text-[13.5px] text-black">{n.body}</p>
                  <div className="mt-1 text-[11.5px] text-neutral-500">{n.author} · {date(n.at, true)}</div>
                </div>
                {write && <button disabled={busy} onClick={() => void act(() => api("PATCH", `${path}/${n.id}`, { pinned: !n.pinned }, "platform"), n.pinned ? "Unpinned" : "Pinned to the summary")} aria-label={n.pinned ? "Unpin" : "Pin"} title={n.pinned ? "Unpin" : "Pin to the summary"} className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-neutral-100 ${n.pinned ? "text-amber-600" : "text-neutral-400"}`}><Icon name="star" size={15} /></button>}
                {write && (can("tenants.control") || n.author.startsWith(`${me.name} (`)) && <button disabled={busy} onClick={async () => { if (await confirm({ title: "Remove this note?", body: "It is gone for the whole team.", confirmLabel: "Remove", tone: "danger" })) void act(() => api("DELETE", `${path}/${n.id}`, undefined, "platform"), "Note removed"); }} aria-label="Remove note" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-black"><Icon name="trash" size={15} /></button>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    )}</Loaded>
  );
}

// ── Activity ────────────────────────────────────────────────────────────────────
export function Activity({ t }: { t: Tenant }) {
  const log = useAuditLog({ tenantId: t.id });
  return (
    <Card title="Activity" subtitle={log.total === null ? say("What DevEngine, the system and the shop did") : say(`${log.total.toLocaleString("en-IN")} ${log.total === 1 ? "entry" : "entries"}: what DevEngine, the system and the shop did`)} pad={false}>
      {log.error && !log.items.length ? <div className="p-4"><ErrorState message={log.error} onRetry={log.reload} /></div>
        : log.loading && !log.items.length ? waiting
        : <AuditList entries={log.items} />}
      {log.next && <div className="border-t border-neutral-100 p-3 text-center"><Button variant="secondary" loading={log.loading} onClick={log.more}>Show older</Button></div>}
    </Card>
  );
}

// ── Data: a copy, and the end ───────────────────────────────────────────────────
export function Data({ t, care }: { t: Tenant; care: Care }) {
  const { date, num } = useLocale(), can = useCan(), toast = useToast(), confirm = useConfirm(), { act, busy } = useAct(care);
  const [ask, setAsk] = useState<"copy" | "delete" | null>(null);
  const [typed, setTyped] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const making = care.data?.exports.some(e => e.status === "queued");
  // the copy is made in the background: look again until it is there
  useEffect(() => {
    if (!making) return;
    const id = setInterval(() => void care.reload(), 3000);
    return () => clearInterval(id);
  }, [making, care.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!can("tenants.control")) return <NoPermission what="copy or delete a shop's data" />;
  const shut = t.status === "closed" || t.status === "suspended";
  return (
    <Loaded care={care}>{c => {
      const planned = c.deletion && !c.deletion.doneAt ? c.deletion : null, copied = c.exports.some(e => e.status === "done");
      if (t.erasedAt) return <Card title="All data was deleted"><p className="max-w-xl text-[13.5px] leading-relaxed text-neutral-600">On {date(t.erasedAt, true)} everything this shop kept was deleted for good: products, sales, customers, staff, pictures and website. Its name, {brand.short}'s own bills and the audit log stay.{c.deletion && <> Planned by {c.deletion.by}: “{c.deletion.reason}”.</>}</p></Card>;
      return (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="A copy of everything" subtitle="One ZIP file with a spreadsheet for every kind of record. Photos are not in it.">
            {!shut ? <p className="text-[13px] leading-relaxed text-neutral-600">A shop that is open makes its own exports under Reports, so nobody at {brand.short} can take its data. Here you can copy the data of a suspended or closed shop, when its owner asks for it.</p>
              : <Button icon="arrowDown" disabled={making || busy} loading={making} onClick={() => setAsk("copy")}>{making ? "Making the copy…" : "Make a copy"}</Button>}
            <ul className="mt-3 divide-y divide-neutral-100">
              {c.exports.map(e => {
                const gone = new Date(e.expiresAt) < wsNow();
                return (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                    <span><b>{date(e.createdAt, true)}</b><span className="block text-[12px] text-neutral-500">{e.by}{e.rows !== null && ` · ${num(e.rows)} rows`}{e.size !== null && ` · ${fileSize(e.size)}`}{e.status === "done" && (gone ? " · file removed" : ` · until ${date(e.expiresAt)}`)}</span></span>
                    {e.status === "done" && !gone ? <Button size="sm" variant="secondary" loading={saving === e.id} onClick={() => { setSaving(e.id); saveFile(`/platform/tenants/${t.id}/exports/${e.id}/file`, `${t.slug}-${e.createdAt.slice(0, 10)}.zip`).catch(x => toast(errorText(x), "error")).finally(() => setSaving(null)); }}>Download</Button>
                      : <StatusBadge tone={e.status === "failed" ? "danger" : "neutral"}>{e.status === "queued" ? "making" : e.status === "failed" ? "failed" : "expired"}</StatusBadge>}
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card title="Delete all data">
            {planned ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-red-50 p-4 text-[13.5px] text-red-900">Everything is deleted on <b>{date(planned.dueAt)}</b>. Planned by {planned.by}: “{planned.reason}”</div>
                <Button variant="secondary" loading={busy} onClick={async () => { if (await confirm({ title: "Keep the data?", body: "The planned deletion is cancelled. You can plan a new one later.", confirmLabel: "Keep the data" })) void act(() => api("DELETE", `/platform/tenants/${t.id}/deletion`, undefined, "platform"), "Deletion cancelled"); }}>Cancel the deletion</Button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[13px] leading-relaxed text-neutral-600">Products, sales, customers, staff and pictures are deleted for good, {DELETION_WAIT_DAYS} days after you plan it. The owner is told, and you can cancel until then.</p>
                <ul className="space-y-1.5 text-[13px]">
                  {([[t.status === "closed", "The shop is closed"], [copied, "A copy was made"]] as const).map(([ok, label]) => <li key={label} className={`flex items-center gap-2 ${ok ? "text-black" : "text-neutral-500"}`}><Icon name={ok ? "checkCircle" : "clock"} size={14} className={ok ? "text-cyan-700" : ""} />{label}{!ok && ": not yet"}</li>)}
                </ul>
                <Button variant="danger" disabled={t.status !== "closed" || !copied} onClick={() => { setTyped(""); setAsk("delete"); }}>Plan the deletion</Button>
              </div>
            )}
          </Card>
          <ReasonDialog open={ask === "copy"} onClose={() => setAsk(null)} title={`Copy the data of ${t.name}`} confirmLabel="Make a copy" body="The file holds customers' names and phone numbers. Give it only to the owner of the shop." onConfirm={reason => void act(() => api("POST", `/platform/tenants/${t.id}/exports`, { reason }, "platform"), "Making the copy. It appears here when it is ready.")} />
          <ReasonDialog open={ask === "delete"} onClose={() => setAsk(null)} danger valid={typed.trim() === t.slug} title={`Delete all data of ${t.name}`} confirmLabel="Plan the deletion" body={`In ${DELETION_WAIT_DAYS} days everything this shop ever saved is gone and nobody can bring it back.`} onConfirm={reason => void act(() => api("POST", `/platform/tenants/${t.id}/deletion`, { reason, confirm: typed.trim() }, "platform").then(loadPlatformState), "Deletion planned")}>
            <TextInput label={`Type ${t.slug} to confirm`} value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" />
          </ReasonDialog>
        </div>
      );
    }}</Loaded>
  );
}
