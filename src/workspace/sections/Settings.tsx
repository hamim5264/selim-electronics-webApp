// /workspace/settings/:tab: platform settings (doc §3.3). In API mode DevEngine's gateway and SMS keys live in the
// server's environment and never reach the browser; the demo shows masked placeholders.
import { useState } from "react";
import { mockStore, useMockDb } from "../../data/mock/store";
import type { PlatformSettings } from "../../data/types";
import Button from "../../ui/Button";
import { PageHeader, StatusBadge } from "../../ui/Display";
import { PEOPLE_TEMPLATE_INFO } from "@devengine/core/platform/messages";
import { MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";
import { connected, useWsDb } from "../wsData";
import { Card, NoPermission, Tabs, Textarea, useCan, useWs } from "../kit";
import { Save, useDraft } from "./settingsDraft";
import Problems from "./Problems";
import { GettingPaid, Replies, Signups, SmsStatus, System } from "./ServerSettings";
import Branding from "./Branding";

const TABS = [["branding", "Branding"], ["general", "General"], ["signup", "Sign-ups"], ["lifecycle", "Lifecycle"], ["tax", "Tax"], ["gateways", "Payment gateways"], ["sms", "SMS"], ["couriers", "Couriers"], ["templates", "Templates"], ["support", "Support replies"], ["security", "Security"], ["reservedSlugs", "Reserved slugs"], ["problems", "Problems"], ["system", "System"], ["demo", "Demo data"]] as const;
type Tab = (typeof TABS)[number][0];
/** Couriers have a page of their own in API mode, and there is no demo data. The prototype has no server to look at. */
const ONLY_DEMO: Tab[] = ["couriers", "demo"], ONLY_SERVER: Tab[] = ["branding", "signup", "support", "problems", "system"];
const tabsShown = TABS.filter(([k]) => !(connected ? ONLY_DEMO : ONLY_SERVER).includes(k)).map(([k, label]) => [k, connected && k === "gateways" ? "Getting paid" : connected && k === "sms" ? "SMS & email" : label] as const);
/** Part of billing: whoever handles the money may change them. */
const MONEY_TABS: Tab[] = ["gateways", "sms", "templates"];

/** Nothing to change here, so everybody on the team can open the lines; the buttons ask for the right themselves. */
const READ_TABS: Tab[] = ["problems", "system"];

const num = (v: string) => Math.max(0, Number(v.replace(/\D/g, "")) || 0);

export default function Settings() {
  const { route, go } = useWs();
  const can = useCan();
  const problems = useWsDb(d => d.platform.trouble?.problems);
  const tab = (tabsShown.some(([k]) => k === route.id) ? route.id : "general") as Tab;
  const may = can(connected && MONEY_TABS.includes(tab) ? "billing.manage" : "settings.edit");
  return (
    <div className="space-y-4 pb-20">
      <PageHeader eyebrow="Admin" title="Platform settings" />
      <Tabs value={tab} onChange={v => go(`/settings/${v}`)} tabs={tabsShown.map(([value, label]) => ({ value, label, count: value === "problems" && problems ? problems : undefined }))} />
      {!may && <NoPermission what="change platform settings" />}
      <div className={may || READ_TABS.includes(tab) ? "" : "pointer-events-none opacity-70"}>
        {tab === "demo" ? <DemoData /> : <Section tab={tab} />}
      </div>
    </div>
  );
}

function Section({ tab }: { tab: Exclude<Tab, "demo"> }) {
  const can = useCan();
  // keyed so each tab gets a fresh draft
  return (
    <div key={tab}>
      {tab === "branding" && <Branding />}
      {tab === "general" && <General />}
      {tab === "lifecycle" && <Lifecycle />}
      {tab === "tax" && <Tax />}
      {tab === "gateways" && (connected ? <GettingPaid /> : <Gateways />)}
      {tab === "sms" && (connected ? <SmsStatus /> : <Sms />)}
      {tab === "couriers" && <Couriers />}
      {tab === "signup" && <Signups />}
      {tab === "templates" && <div className="space-y-8"><Templates />{connected && (can("settings.edit") ? <PeopleTexts /> : <NoPermission what="change the texts about applications and accounts" />)}</div>}
      {tab === "support" && <Replies />}
      {tab === "problems" && <Problems />}
      {tab === "system" && <System />}
      {tab === "security" && <Security />}
      {tab === "reservedSlugs" && <Reserved />}
    </div>
  );
}

function General() {
  const d = useDraft("general");
  return (
    <Card title="General" className="max-w-2xl">
      <div className="grid gap-4 sm:grid-cols-2">
        {!connected && <TextInput label="Platform name" value={d.draft.name} onChange={e => d.setDraft({ ...d.draft, name: e.target.value })} />}
        <TextInput label="Support WhatsApp" value={d.draft.supportWhatsapp} onChange={e => d.setDraft({ ...d.draft, supportWhatsapp: e.target.value })} />
        <TextInput label="Support email" value={d.draft.supportEmail} onChange={e => d.setDraft({ ...d.draft, supportEmail: e.target.value })} />
        {connected && <TextInput label="Support phone" inputMode="tel" maxLength={20} value={d.draft.supportPhone ?? ""} onChange={e => d.setDraft({ ...d.draft, supportPhone: e.target.value })} />}
        {connected && <TextInput label="When you answer" maxLength={80} placeholder="e.g. Every day, 10 am to 8 pm" value={d.draft.supportHours ?? ""} onChange={e => d.setDraft({ ...d.draft, supportHours: e.target.value })} />}
        <Select label="Default language for new shops" value={d.draft.defaultLang} onChange={v => d.setDraft({ ...d.draft, defaultLang: v as "en" | "bn" })} options={[{ value: "en", label: "English (US)" }, { value: "bn", label: "বাংলা" }]} />
      </div>
      {connected && <p className="mt-4 text-[12.5px] text-neutral-500">Shops see the phone, WhatsApp, email and hours under Help &amp; support, and visitors on the Contact page. Leave a field empty to hide it.</p>}
      <Save k="general" d={d} />
    </Card>
  );
}

function Lifecycle() {
  const d = useDraft("lifecycle");
  const f = (k: keyof PlatformSettings["lifecycle"], label: string, hint: string) => <TextInput label={label} inputMode="numeric" value={String(d.draft[k])} onChange={e => d.setDraft({ ...d.draft, [k]: num(e.target.value) })} hint={hint} />;
  return (
    <Card title="Lifecycle" subtitle="Drives the hourly billing job" className="max-w-2xl">
      <div className="grid gap-4 sm:grid-cols-2">
        {f("graceDays", "Grace days", "Past due → restricted after this many days")}
        {f("restrictionDays", "Restriction days", "Restricted → suspended after this many more days")}
        {f("retentionDays", "Retention days", connected ? "Suspended → closed after this many more days" : "Closed shops' data is kept this long")}
        {f("trialDays", "Default trial days", connected ? "For new plans, and when you put a shop back on trial. Each plan has its own trial length." : "Used when approving a new shop")}
      </div>
      <div className="mt-4 rounded-xl bg-neutral-50 p-3 text-[12.5px] text-neutral-600">
        Timeline: due date → <b>past due</b> → +{d.draft.graceDays}d <b>restricted</b> → +{d.draft.restrictionDays}d <b>suspended</b> → {connected ? <>+{d.draft.retentionDays}d <b>closed</b>. No data is deleted by itself: you do that under the shop's Data tab.</> : <>owner closes or +{d.draft.retentionDays}d data deleted.</>}
      </div>
      <Save k="lifecycle" d={d} />
    </Card>
  );
}

function Tax() {
  const d = useDraft("tax");
  return (
    <Card title={connected ? "Your bills to shops" : "Tax on SaaS invoices"} subtitle={connected ? "Printed on every new bill. Bills that are out already don't change." : undefined} className="max-w-2xl">
      {connected && (
        <div className="mb-4 grid gap-4 sm:grid-cols-2">
          <TextInput label="Legal name" maxLength={120} value={d.draft.legalName ?? ""} onChange={e => d.setDraft({ ...d.draft, legalName: e.target.value })} hint="As on your own trade licence. Empty: the platform name." />
          <TextInput label="Address" maxLength={300} value={d.draft.address ?? ""} onChange={e => d.setDraft({ ...d.draft, address: e.target.value })} />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <TextInput label="VAT %" inputMode="numeric" value={String(d.draft.vatPct)} onChange={e => d.setDraft({ ...d.draft, vatPct: Math.min(100, num(e.target.value)) })} />
        <TextInput label="Platform BIN" value={d.draft.bin} onChange={e => d.setDraft({ ...d.draft, bin: e.target.value })} />
        <TextInput label="Invoice prefix" value={d.draft.invoicePrefix} onChange={e => d.setDraft({ ...d.draft, invoicePrefix: e.target.value })} />
      </div>
      <Save k="tax" d={d} />
    </Card>
  );
}

function Gateways() {
  const d = useDraft("gateways");
  const toast = useToast();
  const set = (i: number, patch: Partial<PlatformSettings["gateways"][number]>) => d.setDraft(d.draft.map((g, j) => (j === i ? { ...g, ...patch } : g)));
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12.5px] text-amber-900">Keys are stored as Worker secrets in phase H. This screen only shows the last 4 characters and never sends a key to the browser.</div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {d.draft.map((g, i) => (
          <Card key={g.id} title={g.name} actions={<StatusBadge tone={g.enabled ? (g.mode === "live" ? "success" : "warning") : "neutral"}>{g.enabled ? g.mode : "off"}</StatusBadge>}>
            <Toggle checked={g.enabled} onChange={v => set(i, { enabled: v })} label="Enabled" description="Shops can pay their subscription with it" />
            <Toggle checked={g.mode === "live"} onChange={v => set(i, { mode: v ? "live" : "sandbox" })} label="Live mode" description="Off = sandbox, no real money" />
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2 font-mono text-[12px]">
              <span className="truncate">{g.key || "No key set"}</span>
              <Button size="sm" variant="secondary" onClick={() => { set(i, { key: `${g.id}_••••••${Math.random().toString(16).slice(2, 6)}` }); toast("Key rotated (simulated)"); }}>{g.key ? "Rotate" : "Add"}</Button>
            </div>
          </Card>
        ))}
      </div>
      <Save k="gateways" d={d} />
    </div>
  );
}

function Sms() {
  const d = useDraft("sms");
  return (
    <Card title="SMS providers" className="max-w-2xl">
      {d.draft.providers.map((p, i) => <Toggle key={p.id} checked={p.enabled} onChange={v => d.setDraft({ ...d.draft, providers: d.draft.providers.map((x, j) => (j === i ? { ...x, enabled: v } : x)) })} label={p.name} description={i === 0 ? "Primary · others are fall-backs in order" : "Fall-back"} />)}
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <TextInput label="Default sender ID" value={d.draft.sender} onChange={e => d.setDraft({ ...d.draft, sender: e.target.value.toUpperCase().slice(0, 11) })} hint="Up to 11 characters, needs BTRC approval" />
        <MoneyInput label="Resale price per SMS" paisa={d.draft.resalePrice} onChange={v => d.setDraft({ ...d.draft, resalePrice: v })} />
      </div>
      <Save k="sms" d={d} />
    </Card>
  );
}

function Couriers() {
  const d = useDraft("couriers");
  const toast = useToast();
  return (
    <Card title="Couriers" subtitle="Which courier APIs shops can connect" className="max-w-2xl">
      {d.draft.map((c, i) => <Toggle key={c.id} checked={c.enabled} onChange={v => d.setDraft(d.draft.map((x, j) => (j === i ? { ...x, enabled: v } : x)))} label={c.name} />)}
      <Button className="mt-3" variant="secondary" icon="arrowUp" onClick={() => toast("Area mapping upload arrives with phase F (simulated)", "info")}>Upload area mapping CSV</Button>
      <Save k="couriers" d={d} />
    </Card>
  );
}

/** Pick a text on the left, write it in both languages on the right. */
function TextEditor({ items, fields, sms, onChange }: { items: { id: string; name: string; en: string; bn: string; tag?: string; when?: string }[]; fields: string; sms: (id: string) => boolean; onChange: (id: string, patch: { en?: string; bn?: string }) => void }) {
  const [sel, setSel] = useState(items[0]?.id);
  const t = items.find(x => x.id === sel) ?? items[0];
  if (!t) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <Card pad={false}>
        <ul className="p-2">{items.map(x => (
          <li key={x.id}><button onClick={() => setSel(x.id)} className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] ${x.id === t.id ? "bg-black text-white" : "hover:bg-neutral-100"}`}><span className="font-semibold">{x.name}</span>{x.tag && <span className="text-[11px] uppercase opacity-70">{x.tag}</span>}</button></li>
        ))}</ul>
      </Card>
      <Card title={t.name} subtitle={`${t.when ? `${t.when}. ` : ""}${fields}`}>
        <div className="space-y-4">
          <Textarea label="English" value={t.en} onChange={v => onChange(t.id, { en: v })} />
          <Textarea label="বাংলা" value={t.bn} onChange={v => onChange(t.id, { bn: v })} />
          {sms(t.id) && <p className="text-[12px] text-neutral-500">Bangla SMS is billed per 70 characters: about {Math.ceil(t.bn.length / 70)} part(s).</p>}
        </div>
      </Card>
    </div>
  );
}

function Templates() {
  const d = useDraft("templates");
  return (
    <section className="space-y-2">
      {connected && <h2 className="text-[14.5px] font-bold">About bills</h2>}
      <TextEditor items={d.draft.map(t => ({ ...t, tag: connected ? undefined : t.channel }))} fields={connected ? "Sent by SMS, email and in the app. You can use {shop} {owner} {amount} {date} {link}" : "Variables: {shop} {owner} {amount} {date} {link}"} sms={id => connected || d.draft.find(t => t.id === id)?.channel === "sms"} onChange={(id, patch) => d.setDraft(d.draft.map(t => (t.id === id ? { ...t, ...patch } : t)))} />
      <Save k="templates" d={d} />
    </section>
  );
}

/** API mode: what DevEngine writes about applications, sign-ins and closed shops. */
function PeopleTexts() {
  const d = useDraft("messages");
  return (
    <section className="space-y-2">
      <h2 className="text-[14.5px] font-bold">About applications and accounts</h2>
      <TextEditor items={(d.draft ?? []).map(t => ({ ...t, name: PEOPLE_TEMPLATE_INFO[t.id].name, when: PEOPLE_TEMPLATE_INFO[t.id].when }))} fields="Sent by SMS and email, with a link added. You can use {owner} {shop} {message} {date}" sms={() => true} onChange={(id, patch) => d.setDraft((d.draft ?? []).map(t => (t.id === id ? { ...t, ...patch } : t)))} />
      <Save k="messages" d={d} />
    </section>
  );
}

function Security() {
  const d = useDraft("security");
  return (
    <Card title="Security" className="max-w-2xl">
      <Toggle checked={connected || d.draft.require2fa} disabled={connected} onChange={v => d.setDraft({ ...d.draft, require2fa: v })} label="Require 2FA for platform staff" description={connected ? "Always on: an authenticator app code at every sign-in" : "Authenticator app code at every sign-in"} />
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <TextInput label="Session length (hours)" inputMode="numeric" value={String(d.draft.sessionHours)} onChange={e => d.setDraft({ ...d.draft, sessionHours: Math.max(1, num(e.target.value)) })} />
      </div>
      <div className="mt-4"><Textarea label="IP allowlist" value={d.draft.ipAllowlist} onChange={v => d.setDraft({ ...d.draft, ipAllowlist: v })} placeholder="One IP or CIDR per line. Empty = allow all." /></div>
      <Save k="security" d={d} />
    </Card>
  );
}

function Reserved() {
  const d = useDraft("reservedSlugs");
  const [add, setAdd] = useState("");
  const clean = add.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  return (
    <Card title="Reserved slugs" subtitle="Shops can't use these as their link" className="max-w-2xl">
      <div className="flex flex-wrap gap-2">{d.draft.map(s => (
        <span key={s} className="inline-flex items-center gap-1 rounded-full bg-neutral-100 py-1 pl-3 pr-1 text-[12.5px] font-medium">/{s}<button aria-label={`Remove ${s}`} onClick={() => d.setDraft(d.draft.filter(x => x !== s))} className="h-6 w-6 rounded-full text-neutral-500 hover:bg-neutral-200 hover:text-black">×</button></span>
      ))}</div>
      <form className="mt-4 flex gap-2" onSubmit={e => { e.preventDefault(); if (clean && !d.draft.includes(clean)) d.setDraft([...d.draft, clean]); setAdd(""); }}>
        <input value={add} onChange={e => setAdd(e.target.value)} placeholder="new-slug" className="h-10 flex-1 rounded-xl border border-neutral-200 px-3 text-[13.5px] focus:border-black focus:outline-none" />
        <Button type="submit" variant="secondary" disabled={!clean}>Add</Button>
      </form>
      <Save k="reservedSlugs" d={d} />
    </Card>
  );
}

function DemoData() {
  const clock = useMockDb(d => d.settings.clockOffsetDays);
  const toast = useToast();
  const confirm = useConfirm();
  return (
    <Card title="Demo data" subtitle="Only in the UI build. Phase H removes this tab." className="max-w-2xl">
      <p className="text-[13px] text-neutral-600">Move the mock clock to test trials, grace periods and override expiry. Current offset: <b>{clock} days</b>.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[-1, 1, 7, 15].map(n => <Button key={n} variant="secondary" onClick={() => mockStore.update(d => ({ ...d, settings: { ...d.settings, clockOffsetDays: d.settings.clockOffsetDays + n } }))}>{n > 0 ? `+${n}` : n} day{Math.abs(n) > 1 ? "s" : ""}</Button>)}
        <Button variant="ghost" onClick={() => mockStore.update(d => ({ ...d, settings: { ...d.settings, clockOffsetDays: 0 } }))}>Reset clock</Button>
      </div>
      <div className="mt-6 border-t border-neutral-100 pt-4">
        <Button variant="danger" onClick={async () => { if (await confirm({ title: "Reset all demo data?", body: "Every change you made across the platform is lost and the original demo data comes back.", confirmLabel: "Reset demo data", tone: "danger" })) { mockStore.reset(); toast("Demo data reset"); } }}>Reset all demo data</Button>
      </div>
    </Card>
  );
}
