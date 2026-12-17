// Settings only the real server has (API mode): how shops pay, SMS and email, who may sign up, ready answers of the
// support desk, and whether the server is well.
import { useCallback, useEffect, useState } from "react";
import type { PayTo } from "@devengine/contracts/billing";
import { DOC_KINDS, DOC_LABEL, type DocRule } from "@devengine/contracts/settings";
import type { SystemView } from "@devengine/contracts/shop-care";
import { api } from "../../api/client";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import { Select, StickySaveBar, TextInput, Toggle } from "../../ui/Form";
import { ErrorState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, KV, Textarea, duration, relTime, useCan, useWs } from "../kit";
import { W, errorText, useWsDb } from "../wsData";
import { Save, useDraft } from "./settingsDraft";
import { say } from "../../brand";

/** API mode: what shops see when they pay. Only whether the gateway is on is known here, never its keys. */
export function GettingPaid() {
  const saved = useWsDb(d => d.platform.settings.payTo) ?? NO_ACCOUNTS;
  const gateway = useWsDb(d => d.platform.desk?.gateway);
  const toast = useToast();
  const [list, setList] = useState<PayTo[]>(saved);
  useEffect(() => setList(saved), [saved]);
  const set = (i: number, patch: Partial<PayTo>) => setList(list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const dirty = JSON.stringify(list) !== JSON.stringify(saved);
  return (
    <div className="max-w-2xl space-y-4">
      <Card title="Online payment" actions={<StatusBadge tone={gateway === "live" ? "success" : gateway === "test" ? "warning" : "neutral"}>{gateway === "live" ? "live" : gateway === "test" ? "test money" : "not set up"}</StatusBadge>}>
        <p className="text-[13px] leading-relaxed text-neutral-600">{gateway ? say("Shops pay with bKash, Nagad, Rocket or a card through DevEngine's SSLCommerz store, and everything opens by itself.") : "Shops can't pay online yet. Open an SSLCommerz merchant account and put its store ID and password in the server's settings file (BILLING_SSLCOMMERZ_STORE_ID and BILLING_SSLCOMMERZ_PASSWORD). Until then they pay to the accounts below."}</p>
      </Card>
      <Card title="Accounts for paying by hand" subtitle="Shops send money here, enter the transaction number, and you check it in Billing → To check">
        <div className="space-y-3">
          {list.map((x, i) => (
            <div key={i} className="grid gap-3 rounded-xl border border-neutral-200 p-3 sm:grid-cols-[130px_1fr_1fr_auto] sm:items-end">
              <Select label="Method" value={x.method} onChange={v => set(i, { method: v as PayTo["method"] })} options={[{ value: "bkash", label: "bKash" }, { value: "nagad", label: "Nagad" }, { value: "rocket", label: "Rocket" }, { value: "bank", label: "Bank" }]} />
              <TextInput label="Number or account" value={x.account} maxLength={300} onChange={e => set(i, { account: e.target.value })} />
              <TextInput label="Note (optional)" value={x.note} maxLength={120} placeholder={x.method === "bank" ? "Branch, routing number" : "e.g. Merchant, use Payment"} onChange={e => set(i, { note: e.target.value })} />
              <Button variant="ghost" icon="trash" aria-label="Remove account" onClick={() => setList(list.filter((_, j) => j !== i))} />
            </div>
          ))}
          {!list.length && <p className="text-[13px] text-neutral-500">No accounts yet. Without one, and without online payment, a shop can only write to you.</p>}
          {list.length < 6 && <Button variant="secondary" icon="plus" onClick={() => setList([...list, { method: "bkash", account: "", note: "" }])}>Add account</Button>}
        </div>
      </Card>
      <StickySaveBar dirty={dirty} onDiscard={() => setList(saved)} onSave={() => {
        if (list.some(x => x.account.trim().length < 5)) { toast("Enter the number or account", "error"); return; }
        W.saveSettings("payTo", list.map(x => ({ ...x, account: x.account.trim(), note: x.note.trim() }))).then(() => toast("Settings saved"), e => toast(errorText(e), "error"));
      }} />
    </div>
  );
}
const NO_ACCOUNTS: PayTo[] = [];

export function SmsStatus() {
  const sms = useWsDb(d => d.platform.desk?.sms);
  const mail = useWsDb(d => d.platform.desk?.mail);
  const { go } = useWs();
  return (
    <div className="max-w-2xl space-y-4">
      <Card title="SMS" actions={<StatusBadge tone={sms?.live ? "success" : "neutral"}>{sms?.live ? "on" : "not set up"}</StatusBadge>}>
        <p className="text-[13px] leading-relaxed text-neutral-600">{sms?.live ? `Messages go out through ${sms.provider}.` : "This server writes SMS down but doesn't send them. Choose a provider and put its key in the server's settings file (SMS_PROVIDER)."} What shops pay for extra SMS is the price of the SMS packs under Add-ons.</p>
        <div className="mt-3 flex flex-wrap gap-2"><Button variant="secondary" onClick={() => go("/billing/senders")}>Sender names shops asked for</Button><Button variant="secondary" onClick={() => go("/addons")}>SMS packs</Button></div>
      </Card>
      <Card title="Email" actions={<StatusBadge tone={mail ? "success" : "neutral"}>{mail ? "on" : "not set up"}</StatusBadge>}>
        <p className="text-[13px] leading-relaxed text-neutral-600">{mail ? "Emails go out through Resend." : "Nothing is emailed yet. It needs a Resend key and a sender address (RESEND_API_KEY and MAIL_FROM)."}</p>
      </Card>
    </div>
  );
}

// ── who may sign up ─────────────────────────────────────────────────────────────
const RULES: [DocRule, string][] = [["required", "Required"], ["optional", "Optional"], ["off", "Don't ask"]];
export function Signups() {
  const d = useDraft("signup");
  if (!d.draft) return null;
  const v = d.draft;
  return (
    <div className="max-w-2xl space-y-4">
      <Card title="New shops">
        <Toggle checked={v.open} onChange={open => d.setDraft({ ...v, open })} label={v.open ? "Shops can apply" : "Sign-ups are closed"} description="When closed, the sign-up page says so. Shops you have, and applications that are in, aren't touched." />
        {!v.open && <div className="mt-4"><Textarea label="What the sign-up page says" value={v.closedNote} onChange={closedNote => d.setDraft({ ...v, closedNote: closedNote.slice(0, 300) })} placeholder="We open again on 1 January." hint={say("Empty: “DevEngine isn't taking new shops at the moment. Please check back later.”")} /></div>}
      </Card>
      <Card title="Documents" subtitle="Applicants add them after they apply. A missing one doesn't stop them from applying: you see what is missing.">
        <ul className="divide-y divide-neutral-100">
          {DOC_KINDS.map(k => (
            <li key={k} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
              <span className="text-[13.5px] font-semibold">{DOC_LABEL[k]}</span>
              <span className="flex rounded-xl bg-neutral-100 p-1" role="radiogroup" aria-label={DOC_LABEL[k]}>{RULES.map(([r, label]) => <button key={r} type="button" role="radio" aria-checked={v.docs[k] === r} onClick={() => d.setDraft({ ...v, docs: { ...v.docs, [k]: r } })} className={`h-9 rounded-lg px-3 text-[12.5px] font-semibold ${v.docs[k] === r ? "bg-white text-black shadow-sm" : "text-neutral-500 hover:text-black"}`}>{label}</button>)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Save k="signup" d={d} />
    </div>
  );
}

// ── ready answers ───────────────────────────────────────────────────────────────
export function Replies() {
  const d = useDraft("support"), confirm = useConfirm();
  const list = d.draft?.replies ?? [];
  const set = (replies: typeof list) => d.setDraft({ replies });
  const patch = (id: string, p: { title?: string; body?: string }) => set(list.map(r => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className="max-w-2xl space-y-4">
      <Card title="Ready answers" subtitle="One tap puts them in the answer box of the support desk. {owner} and {shop} are filled in.">
        <div className="space-y-3">
          {list.map(r => (
            <div key={r.id} className="space-y-3 rounded-xl border border-neutral-200 p-3">
              <div className="flex items-end gap-2"><div className="min-w-0 flex-1"><TextInput label="Name" maxLength={60} value={r.title} onChange={e => patch(r.id, { title: e.target.value })} /></div><Button variant="ghost" icon="trash" aria-label={`Remove ${r.title || "answer"}`} onClick={async () => { if (!r.body || await confirm({ title: `Remove “${r.title}”?`, body: "It disappears from the support desk after you save.", confirmLabel: "Remove", tone: "danger" })) set(list.filter(x => x.id !== r.id)); }} /></div>
              <Textarea label="Answer" value={r.body} onChange={body => patch(r.id, { body: body.slice(0, 1000) })} />
            </div>
          ))}
          {!list.length && <p className="text-[13px] text-neutral-500">No ready answers yet.</p>}
          {list.length < 50 && <Button variant="secondary" icon="plus" onClick={() => set([...list, { id: `r_${Date.now().toString(36)}`, title: "", body: "" }])}>Add answer</Button>}
        </div>
      </Card>
      {list.some(r => !r.title.trim() || !r.body.trim()) ? <p role="status" className="text-[13px] font-medium text-amber-800">Give every answer a name and a text, then you can save.</p> : <Save k="support" d={d} />}
    </div>
  );
}

// ── the server ──────────────────────────────────────────────────────────────────
function TestMessage({ channel, live }: { channel: "sms" | "email"; live: boolean }) {
  const toast = useToast();
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  if (!live) return null;
  return (
    <form className="mt-3 flex items-end gap-2" onSubmit={e => {
      e.preventDefault();
      setBusy(true);
      api<{ sent: boolean }>("POST", "/platform/system/test", { channel, to: to.trim() }, "platform").then(r => toast(r.sent ? "Sent. Check the phone or inbox." : "This service isn't set up, so nothing was sent.", r.sent ? "success" : "error"), x => toast(errorText(x), "error")).finally(() => setBusy(false));
    }}>
      <div className="min-w-0 flex-1"><TextInput label={channel === "sms" ? "Send a test SMS to" : "Send a test email to"} type={channel === "sms" ? "tel" : "email"} placeholder={channel === "sms" ? "01XXXXXXXXX" : "you@business.com"} value={to} onChange={e => setTo(e.target.value)} /></div>
      <Button type="submit" variant="secondary" loading={busy} disabled={to.trim().length < 8}>Send</Button>
    </form>
  );
}

const QUEUE_NAME: Record<string, string> = { system: "Upkeep", shop: "Messages, imports and pictures of shops", nightly: "Every night", parcels: "Parcels", stores: "Shops' websites", billing: "Bills", platform: "DevEngine's own" };
export function System() {
  const { num } = useLocale(), can = useCan(), { go } = useWs();
  const [s, setS] = useState<SystemView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<SystemView>("GET", "/platform/system", undefined, "platform").then(v => { setS(v); setError(null); }, e => setError(errorText(e))), []);
  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 15_000);
    return () => clearInterval(id);
  }, [load]);
  if (!s) return error ? <ErrorState message={error} onRetry={() => void load()} /> : <div className="flex h-40 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>;
  const now = new Date(), failed = s.queues.reduce((n, q) => n + q.failed, 0);
  const light = (ok: boolean, text: string) => <span className="inline-flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${ok ? "bg-brand-deep" : "bg-red-600"}`} />{text}</span>;
  const on = (live: boolean, text = "On") => <StatusBadge tone={live ? "success" : "neutral"}>{live ? text : "not set up"}</StatusBadge>;
  return (
    <div className="grid max-w-5xl items-start gap-4 lg:grid-cols-2">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-[13px] font-medium text-red-900 lg:col-span-2">{error} These are the last figures.</p>}
      <Card title="Server" subtitle="Looked at every 15 seconds">
        <div className="divide-y divide-neutral-100">
          <KV k="Program" v={`Version ${s.version}, running ${duration((now.getTime() - new Date(s.startedAt).getTime()) / 60000)}`} />
          <KV k="Database" v={light(s.database.ok, s.database.ok ? `${num(s.database.ms)} ms${s.database.sizeMb !== null ? `, ${num(s.database.sizeMb)} MB` : ""}` : "doesn't answer")} />
          <KV k="Redis" v={light(s.redis.ok, s.redis.ok ? `${num(s.redis.ms)} ms` : "doesn't answer")} />
          <KV k="Background jobs" v={light(s.worker.ok, s.worker.ok ? "running" : s.worker.lastSeenAt ? `stopped, last seen ${relTime(s.worker.lastSeenAt, now)}` : "not running")} />
          <KV k="Files" v={s.files} />
        </div>
        {!s.worker.ok && <p className="mt-2 rounded-xl bg-red-50 p-3 text-[12.5px] text-red-900">Without the background jobs nothing is billed, reminded or sent. Start the worker on the server.</p>}
      </Card>
      <Card title="Waiting work" subtitle={failed ? `${num(failed)} failed lately: see Problems` : "Nothing has failed"}>
        <div className="divide-y divide-neutral-100">{s.queues.map(q => <KV key={q.name} k={say(QUEUE_NAME[q.name] ?? q.name)} v={<span className="tabular-nums">{num(q.waiting)} waiting, {num(q.active)} now{q.failed > 0 && <span className="text-red-700">, {num(q.failed)} failed</span>}</span>} />)}</div>
      </Card>
      <Card title="SMS" actions={on(s.sms.live, s.sms.provider)}>
        <p className="text-[13px] text-neutral-600">{s.sms.live ? "Codes, receipts and messages go out." : "Nothing is sent. Sign-up codes are shown on the screen only while developing, so shops can't sign up on a real server without this."}</p>
        {can("settings.edit") && <TestMessage channel="sms" live={s.sms.live} />}
      </Card>
      <Card title="Email" actions={on(s.email.live)}>
        <p className="text-[13px] text-neutral-600">{s.email.live ? "Bills, links and messages go out." : "Nothing is sent."}</p>
        {can("settings.edit") && <TestMessage channel="email" live={s.email.live} />}
      </Card>
      <Card title="Online payment of shops' bills" actions={<StatusBadge tone={s.gateway === "live" ? "success" : s.gateway ? "warning" : "neutral"}>{s.gateway === "live" ? "live" : s.gateway ? "test money" : "not set up"}</StatusBadge>}>
        <Button size="sm" variant="secondary" onClick={() => go("/settings/gateways")}>Getting paid</Button>
      </Card>
      <Card title="Push to phones" actions={on(s.push.live)}><p className="text-[13px] text-neutral-600">Needs the phone app.</p></Card>
    </div>
  );
}
