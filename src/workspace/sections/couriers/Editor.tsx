// One courier, as a form (docs/phase-H §11.4). Filling this in is all it takes to add a courier: the server runs every
// courier from such a definition, so nothing has to be programmed or released.
import { useEffect, useMemo, useState } from "react";
import type { CourierAdminView, CourierVersionView } from "@devengine/contracts/couriers";
import { SHIPMENT_STATUSES } from "@devengine/core/orders";
import { definitionProblems, type CourierCall, type CourierDefinition, type CourierField, type StatusAction } from "@devengine/core/couriers/definition";
import { api } from "../../../api/client";
import Button from "../../../ui/Button";
import { useConfirm } from "../../../ui/Confirm";
import { StatusBadge } from "../../../ui/Display";
import { Select, TextInput, Toggle } from "../../../ui/Form";
import Icon from "../../../ui/Icon";
import { useToast } from "../../../ui/Toast";
import { Card, Tabs, Textarea, useCan } from "../../kit";
import { errorText } from "../../wsData";
import { CallEditor, Headers, OptionalCall, Placeholders, problemAt, type Draft } from "./parts";
import TryPanel from "./TryPanel";
import { brand, say } from "../../../brand";

type Tab = "basics" | "keys" | "requests" | "statuses" | "webhook" | "payout" | "try" | "json" | "history";
const ACTION_LABEL: Record<StatusAction, string> = {
  booked: "Booked", picked_up: "Picked up", in_transit: "In transit", out_for_delivery: "Out for delivery", failed_attempt: "Delivery failed, will try again", delivered: "Delivered", returning: "Going back to the shop", returned: "Back at the shop", cancelled: "Cancelled before pickup", check: "Somebody should look", ignore: "Nothing changes",
};
const ACTIONS = [...SHIPMENT_STATUSES.filter(s => s !== "booked"), "check", "ignore"] as StatusAction[];
const GET: CourierCall = { method: "GET", path: "" }, POST: CourierCall = { method: "POST", path: "", body: {} };
/** Which tab a problem is on. */
const tabOf = (path: string): Tab => { const p = path.split(".")[0]; return p === "fields" ? "keys" : p === "statuses" ? "statuses" : p === "webhook" ? "webhook" : p === "payout" || p === "trackingUrl" ? "payout" : ["key", "name", "website", "baseUrl", "api"].includes(p) ? "basics" : "requests"; };
export const EMPTY: CourierDefinition = { key: "", name: "", nameBn: "", api: true, baseUrl: { live: "https://" }, fields: [{ key: "api_key", label: "API key", secret: true }], headers: {}, book: { ...POST, consignmentPath: "" }, statuses: {} };
const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);

export default function CourierEditor({ start, saved, onSaved, onBack }: { start: CourierDefinition; /** null: a new courier */ saved: CourierAdminView | null; onSaved: (list: CourierAdminView[], key: string) => void; onBack: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const canEdit = useCan()("settings.edit");
  const [tab, setTab] = useState<Tab>("basics");
  const [d, setD] = useState(start);
  const [note, setNote] = useState("");
  const [epoch, setEpoch] = useState(0);
  const [badJson, setBadJson] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string[]>([]);
  const [words, setWords] = useState<[string, StatusAction][]>(Object.entries(start.statuses));
  const problems = useMemo(() => definitionProblems(d, { allowLocal: isLocal }), [d]);
  const dirty = JSON.stringify(d) !== JSON.stringify(start);
  const set = (f: (d: CourierDefinition) => CourierDefinition) => setD(f);
  const put = (p: Partial<CourierDefinition>) => setD(x => ({ ...x, ...p }));
  const x: Draft = { d, set, problems, badJson, markJson: (at, bad) => setBadJson(s => { const n = new Set(s); if (bad) n.add(at); else n.delete(at); return n; }), locked: !canEdit, epoch };
  const replace = (next: CourierDefinition) => { setD(next); setWords(Object.entries(next.statuses ?? {})); setBadJson(new Set()); setEpoch(e => e + 1); };
  const putWords = (w: [string, StatusAction][]) => { setWords(w); put({ statuses: Object.fromEntries(w.filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), v])) }); };

  const save = async (active: boolean) => {
    setBusy(true); setError([]);
    try {
      const list = await api<CourierAdminView[]>("PUT", `/platform/couriers/${encodeURIComponent(d.key)}`, { version: saved?.version ?? 0, active, definition: d, note }, "platform");
      toast(active && !saved?.active ? `${d.name} is on: shops can connect it now` : `${d.name} saved`);
      onSaved(list, d.key);
    } catch (e) {
      const list = (e as { details?: { path?: string; message?: string }[] }).details;
      setError([errorText(e), ...(Array.isArray(list) ? list.slice(0, 8).map(p => `${(p.path ?? "").replace(/^definition\./, "")}: ${p.message}`) : [])]);
    } finally { setBusy(false); }
  };
  const toggle = async () => {
    if (!saved) return;
    if (saved.active && !(await confirm({ title: `Switch ${saved.definition.name} off?`, body: saved.shops ? `${saved.shops} shop${saved.shops === 1 ? " uses" : "s use"} it. They can't book new parcels with it; parcels on the road keep updating.` : "Shops can't connect it until you switch it on again.", tone: "danger", confirmLabel: "Switch off" }))) return;
    setBusy(true); setError([]);
    try { onSaved(await api<CourierAdminView[]>("PATCH", `/platform/couriers/${encodeURIComponent(saved.key)}`, { active: !saved.active }, "platform"), saved.key); toast(saved.active ? "Switched off" : "Switched on"); } catch (e) { setError([errorText(e)]); } finally { setBusy(false); }
  };
  const back = async () => { if (!dirty || (await confirm({ title: "Leave without saving?", body: "Your changes to this courier are lost.", tone: "danger", confirmLabel: "Leave" }))) onBack(); };

  const count = (t: Tab) => problems.filter(p => tabOf(p.path) === t).length || undefined;
  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: "basics", label: "Basics", count: count("basics") },
    ...(d.api ? [{ value: "keys" as Tab, label: "Shop's keys", count: count("keys") }, { value: "requests" as Tab, label: "Requests", count: count("requests") }, { value: "statuses" as Tab, label: "Status words", count: count("statuses") }, { value: "webhook" as Tab, label: "Webhook", count: count("webhook") }] : []),
    { value: "payout", label: "Tracking & payout", count: count("payout") }, ...(d.api ? [{ value: "try" as Tab, label: "Try it" }] : []), { value: "json", label: "Copy / import" }, ...(saved ? [{ value: "history" as Tab, label: "History" }] : []),
  ];
  const levels = (d.areas ?? []).map(a => a.key);
  const call = <K extends "login" | "test" | "stores" | "book" | "cancel" | "status" | "history">(k: K) => (c: CourierCall) => put({ [k]: c } as Partial<CourierDefinition>);

  return (
    <div className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => void back()} className="mb-1 inline-flex items-center gap-1 text-[12.5px] font-semibold text-neutral-500 hover:text-black"><Icon name="chevronLeft" size={14} /> Couriers</button>
          <h1 className="flex flex-wrap items-center gap-2 text-[24px] font-bold tracking-tight">{d.name || "New courier"} {saved && <StatusBadge tone={saved.active ? "success" : "neutral"}>{saved.active ? "On" : "Off"}</StatusBadge>}</h1>
          {saved && <p className="text-[12.5px] text-neutral-500">Version {saved.version} · {saved.shops} shop{saved.shops === 1 ? "" : "s"} connected{saved.updatedBy ? ` · changed by ${saved.updatedBy}` : ""}</p>}
        </div>
        {saved && canEdit && <Button variant="secondary" loading={busy} disabled={dirty} onClick={() => void toggle()}>{saved.active ? "Switch off" : "Switch on"}</Button>}
      </div>
      {error.length > 0 && <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-800">{error.map((e, i) => <p key={i} className={i ? "" : "font-bold"}>{e}</p>)}</div>}
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      {problems.length > 0 && tab !== "try" && tab !== "json" && tab !== "history" && (
        <p className="text-[12.5px] text-neutral-600">{problems.length} thing{problems.length === 1 ? "" : "s"} to finish before it can be switched on. Next: <button type="button" className="font-semibold text-black underline" onClick={() => setTab(tabOf(problems[0].path))}>{problems[0].path}</button> {problems[0].message}</p>
      )}

      {tab === "basics" && (
        <Card title="Basics">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="Name" disabled={!canEdit} value={d.name} onChange={e => { const name = e.target.value; put({ name, ...(!saved && (!d.key || d.key === slug(d.name)) ? { key: slug(name) } : {}) }); }} error={d.name ? problemAt(x, "name") : undefined} />
            <TextInput label="Name in Bangla" disabled={!canEdit} value={d.nameBn} onChange={e => put({ nameBn: e.target.value })} />
            <TextInput label="Short name for the system" disabled={!!saved || !canEdit} value={d.key} onChange={e => put({ key: e.target.value.toLowerCase() })} hint={saved ? "Can't change: parcels carry it" : "Small letters, digits and _. It can't change later."} error={d.key ? problemAt(x, "key") : undefined} />
            <TextInput label="Website (optional)" disabled={!canEdit} value={d.website ?? ""} onChange={e => put({ website: e.target.value || undefined })} placeholder="https://" error={problemAt(x, "website")} />
            <div className="sm:col-span-2"><Toggle checked={d.api} disabled={!canEdit || d.key === "manual"} onChange={on => put(on ? { api: true, baseUrl: d.baseUrl ?? EMPTY.baseUrl, book: d.book ?? EMPTY.book } : { api: false })} label="It has an API" description="Off: the shop books on the courier's own site and types the tracking number." /></div>
            {d.api && <>
              <TextInput label="API address" disabled={!canEdit} spellCheck={false} value={d.baseUrl?.live ?? ""} onChange={e => put({ baseUrl: { ...d.baseUrl, live: e.target.value.trim() } })} placeholder="https://api.courier.com/v1" hint="Every request below starts with this" error={problemAt(x, "baseUrl.live")} />
              <TextInput label="Test server (optional)" disabled={!canEdit} spellCheck={false} value={d.baseUrl?.sandbox ?? ""} onChange={e => put({ baseUrl: { live: d.baseUrl?.live ?? "", sandbox: e.target.value.trim() || undefined } })} placeholder="https://sandbox.courier.com/v1" error={problemAt(x, "baseUrl.sandbox")} />
            </>}
            <Textarea label="For shops: where they find their keys" rows={2} value={d.help ?? ""} onChange={v => put({ help: v || undefined })} placeholder="Courier panel → Settings → API: copy the key" />
            <Textarea label="The same in Bangla" rows={2} value={d.helpBn ?? ""} onChange={v => put({ helpBn: v || undefined })} />
          </div>
        </Card>
      )}

      {tab === "keys" && <Fields x={x} />}

      {tab === "requests" && (
        <div key={epoch} className="space-y-4">
          <Card title="Sent with every request"><div className="space-y-3"><Headers x={x} at="headers" value={d.headers} onChange={headers => put({ headers })} /><Placeholders d={d} allow={{ token: true }} /></div></Card>
          <OptionalCall x={x} title="It needs a sign-in first" help={say("The shop's keys are swapped for a token that works for a while. DevEngine renews it by itself.")} on={!!d.login} onToggle={on => put({ login: on ? { ...POST, tokenPath: "access_token" } : undefined })}>
            {d.login && <CallEditor x={x} at="login" call={d.login} onChange={call("login")} allow={{}} answers={[{ key: "tokenPath", label: "Token", placeholder: "access_token" }, { key: "expiresPath", label: "Seconds it is valid", placeholder: "expires_in", optional: true }]} />}
          </OptionalCall>
          <OptionalCall x={x} title="A request to check the keys" help="Something harmless that only works with good keys, like the balance. Used when a shop connects." on={!!d.test} onToggle={on => put({ test: on ? GET : undefined })}>
            {d.test && <CallEditor x={x} at="test" call={d.test} onChange={call("test")} allow={{ token: true }} />}
          </OptionalCall>
          <OptionalCall x={x} title="It lists the shop's pickup stores" help="The shop picks one when it connects. Mark the key it goes into as “pickup store”." on={!!d.stores} onToggle={on => put({ stores: on ? { ...GET, listPath: "data", idPath: "id", namePath: "name" } : undefined })}>
            {d.stores && <CallEditor x={x} at="stores" call={d.stores} onChange={call("stores")} allow={{ token: true }} answers={[{ key: "listPath", label: "The list", placeholder: "data" }, { key: "idPath", label: "Id in each row", placeholder: "id" }, { key: "namePath", label: "Name in each row", placeholder: "name" }]} />}
          </OptionalCall>
          <Areas x={x} />
          <Card title="Book a parcel">{d.book && <CallEditor x={x} at="book" call={d.book} onChange={call("book")} allow={{ token: true, order: true, levels }} answers={[{ key: "consignmentPath", label: "Consignment number", placeholder: "consignment.consignment_id" }, { key: "trackingPath", label: "Tracking number", placeholder: "consignment.tracking_code", optional: true }, { key: "feePath", label: "Delivery fee (Tk)", placeholder: "data.delivery_fee", optional: true }]} />}{!d.book && <p className="text-[13px] text-red-600">{problemAt(x, "book")} <button type="button" className="underline" onClick={() => put({ book: { ...POST, consignmentPath: "" } })}>Add it</button></p>}</Card>
          <OptionalCall x={x} title="It can be asked where a parcel is" help={say("DevEngine asks every 15 minutes for parcels on the road, when the courier doesn't report by itself.")} on={!!d.status} onToggle={on => put({ status: on ? { ...GET, path: "/status/{{consignmentId}}", statusPath: "status" } : undefined })}>
            {d.status && <CallEditor x={x} at="status" call={d.status} onChange={call("status")} allow={{ token: true, consignment: true }} answers={[{ key: "statusPath", label: "Status word", placeholder: "data.status" }, { key: "feePath", label: "Delivery fee (Tk)", placeholder: "data.fee", optional: true }, { key: "collectedPath", label: "Collected (Tk)", placeholder: "data.collected", optional: true }]} />}
          </OptionalCall>
          <OptionalCall x={x} title="A parcel can be cancelled" help="Only before it is picked up. Without it, shops cancel in the courier's own panel." on={!!d.cancel} onToggle={on => put({ cancel: on ? { ...POST, path: "/cancel/{{consignmentId}}" } : undefined })}>
            {d.cancel && <CallEditor x={x} at="cancel" call={d.cancel} onChange={call("cancel")} allow={{ token: true, consignment: true }} />}
          </OptionalCall>
          <OptionalCall x={x} title="It can say how parcels to a phone number ended" help="Shops see it next to their own counts when they check an order. Only from the courier's own document: never read it from its website." on={!!d.history} onToggle={on => put({ history: on ? { ...GET, path: "/history/{{phone}}", deliveredPath: "", returnedPath: "" } : undefined })}>
            {d.history && <CallEditor x={x} at="history" call={d.history} onChange={call("history")} allow={{ token: true, phone: true }} answers={[{ key: "deliveredPath", label: "Delivered parcels", placeholder: "data.delivered" }, { key: "returnedPath", label: "Returned parcels", placeholder: "data.returned", optional: true }, { key: "totalPath", label: "Or all parcels", placeholder: "data.total", optional: true }]} />}
          </OptionalCall>
          <Card title="When something goes wrong"><TextInput label="Where its own words for an error are (optional)" disabled={!canEdit} value={(d.errorPaths ?? []).join(", ")} onChange={e => put({ errorPaths: e.target.value.trim() ? e.target.value.split(",").map(s => s.trimStart()) : undefined })} placeholder="error.details, message" hint="Shown to the shop when a booking is refused. “message”, “error” and “errors” are always looked at." /></Card>
        </div>
      )}

      {tab === "statuses" && (
        <Card title="Status words" subtitle="The courier's own words, and what each one means for the order. Capitals, spaces, - and _ don't matter.">
          {problemAt(x, "statuses") && <p role="alert" className="mb-3 text-[12.5px] text-red-600">{problemAt(x, "statuses")}</p>}
          {saved && saved.unknownWords.filter(u => !words.some(([w]) => norm(w) === norm(u.word))).length > 0 && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3">
              <p className="mb-2 text-[12.5px] font-semibold text-amber-900">It sent these words and {brand.short} doesn't know them yet. Pick what they mean, then save:</p>
              <div className="space-y-2">{saved.unknownWords.filter(u => !words.some(([w]) => norm(w) === norm(u.word))).map(u => (
                <div key={u.word} className="flex flex-wrap items-center gap-2 text-[13px]"><code className="min-w-0 flex-1 break-all font-semibold">{u.word}</code><span className="text-[12px] text-neutral-500">{u.times}×</span>
                  <div className="w-60 max-w-full"><Select label="" value="" onChange={v => v && putWords([...words, [u.word, v as StatusAction]])} options={[{ value: "", label: "Means…" }, ...ACTIONS.map(a => ({ value: a, label: ACTION_LABEL[a] }))]} /></div></div>
              ))}</div>
            </div>
          )}
          <div className="space-y-2">
            {words.map(([w, a], i) => (
              <div key={i} className="flex items-center gap-2">
                <input aria-label="Status word" disabled={!canEdit} spellCheck={false} value={w} onChange={e => putWords(words.map((r, n) => (n === i ? [e.target.value, r[1]] : r)))} className="h-10 min-w-0 flex-1 rounded-xl border border-neutral-200 px-3 font-mono text-[12.5px] outline-none focus:border-black" />
                <select aria-label={`Meaning of ${w}`} disabled={!canEdit} value={a} onChange={e => putWords(words.map((r, n) => (n === i ? [r[0], e.target.value as StatusAction] : r)))} className="h-10 w-[46%] max-w-[260px] rounded-xl border border-neutral-200 bg-white px-2 text-[13px]">{(ACTIONS.includes(a) ? ACTIONS : [a, ...ACTIONS]).map(o => <option key={o} value={o}>{ACTION_LABEL[o] ?? o}</option>)}</select>
                <button type="button" aria-label={`Remove ${w}`} disabled={!canEdit} onClick={() => putWords(words.filter((_, n) => n !== i))} className="grid h-10 w-8 shrink-0 place-items-center text-neutral-400 hover:text-black"><Icon name="trash" size={15} /></button>
              </div>
            ))}
            {canEdit && <Button size="sm" variant="secondary" icon="plus" onClick={() => setWords([...words, ["", "in_transit"]])}>Add a word</Button>}
          </div>
        </Card>
      )}

      {tab === "webhook" && <Webhook key={epoch} x={x} />}

      {tab === "payout" && (
        <div className="space-y-4">
          <Card title="Tracking page"><div className="space-y-3"><TextInput label="Address of a parcel on the courier's site (optional)" disabled={!canEdit} spellCheck={false} value={d.trackingUrl ?? ""} onChange={e => put({ trackingUrl: e.target.value.trim() || undefined })} placeholder="https://courier.com/track/{{trackingCode}}" error={problemAt(x, "trackingUrl")} /><Placeholders d={{ ...d, fields: [] }} allow={{ consignment: true, phone: true }} /></div></Card>
          <Card title="Payout statement" subtitle="Extra column names in the CSV it sends. The usual ones (consignment, collected amount, delivery fee …) are known already.">
            <div className="grid gap-3 sm:grid-cols-2">
              {([["consignmentId", "Consignment number"], ["collected", "Collected amount"], ["deliveryFee", "Delivery fee"], ["codFee", "COD fee"], ["returnFee", "Return fee"]] as const).map(([k, label]) => (
                <TextInput key={k} label={label} disabled={!canEdit} value={(d.payout?.[k] ?? []).join(", ")} onChange={e => { const list = e.target.value.trim() ? e.target.value.split(",").map(s => s.trimStart()) : undefined; const p = { ...d.payout, [k]: list }; put({ payout: Object.values(p).some(Boolean) ? p : undefined }); }} placeholder="Column name, another name" />
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === "try" && <TryPanel d={d} />}
      {tab === "json" && <JsonTab x={x} isNew={!saved} onApply={next => { replace(saved ? { ...next, key: saved.key } : next); toast("Filled in. Check it, then save."); setTab("basics"); }} />}
      {tab === "history" && saved && <History saved={saved} canEdit={canEdit} onRestore={v => { replace(v.definition); setNote(`Back to version ${v.version}`); setTab("basics"); toast(`Version ${v.version} is in the form. Save to use it.`); }} />}

      {canEdit && tab !== "history" && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-neutral-200 bg-white/95 p-3 shadow-lg backdrop-blur">
          <input aria-label="What changed" value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="What changed? (optional)" className="h-10 min-w-0 flex-1 basis-40 rounded-xl border border-neutral-200 px-3 text-[13px] outline-none focus:border-black" />
          <Button variant={saved?.active ? "primary" : "secondary"} loading={busy} disabled={!d.key || !d.name || badJson.size > 0 || (!!saved && !dirty) || (!!saved?.active && problems.length > 0)} onClick={() => void save(saved?.active ?? false)}>{saved ? "Save" : "Save, keep it off"}</Button>
          {!saved?.active && <Button loading={busy} disabled={badJson.size > 0 || problems.length > 0} onClick={() => void save(true)}>Save and switch on</Button>}
        </div>
      )}
    </div>
  );
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[_0-9]+|_+$/g, "").slice(0, 30);
const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, "_");

function Fields({ x }: { x: Draft }) {
  const { d, locked } = x;
  const put = (fields: CourierField[]) => x.set(v => ({ ...v, fields }));
  const edit = (i: number, p: Partial<CourierField>) => put(d.fields.map((f, n) => (n === i ? { ...f, ...p } : f)));
  return (
    <Card title="What a shop types in to connect" subtitle="From the courier's own panel. Secret ones are stored encrypted and never shown again.">
      <div className="space-y-3">
        {d.fields.map((f, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 p-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <TextInput label="Label" disabled={locked} value={f.label} onChange={e => edit(i, { label: e.target.value })} error={problemAt(x, `fields.${i}.label`)} />
              <TextInput label="Label in Bangla (optional)" disabled={locked} value={f.labelBn ?? ""} onChange={e => edit(i, { labelBn: e.target.value || undefined })} />
              <TextInput label="Name in the requests" disabled={locked} spellCheck={false} value={f.key} onChange={e => edit(i, { key: e.target.value.toLowerCase() })} hint={`{{fields.${f.key || "…"}}}`} error={problemAt(x, `fields.${i}.key`)} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
              {([["secret", "Secret"], ["optional", "Can be left empty"], ["store", "Pickup store, picked from the list"]] as const).map(([k, label]) => <label key={k} className="inline-flex items-center gap-2"><input type="checkbox" disabled={locked} className="h-4 w-4 accent-black" checked={!!f[k]} onChange={e => edit(i, { [k]: e.target.checked || undefined })} />{label}</label>)}
              {!locked && <button type="button" className="ml-auto inline-flex items-center gap-1 font-semibold text-neutral-500 hover:text-black" onClick={() => put(d.fields.filter((_, n) => n !== i))}><Icon name="trash" size={14} />Remove</button>}
            </div>
          </div>
        ))}
        {!locked && <Button size="sm" variant="secondary" icon="plus" onClick={() => put([...d.fields, { key: "", label: "", secret: true }])}>Add a key</Button>}
        <p className="text-[12px] text-neutral-500">A key named <code>webhook_secret</code> is for couriers that make the webhook secret themselves: the shop copies it from their panel. Otherwise {brand.short} makes one for each shop.</p>
      </div>
    </Card>
  );
}

function Areas({ x }: { x: Draft }) {
  const list = x.d.areas ?? [];
  type A = (typeof list)[number];
  const put = (areas: A[]) => x.set(v => ({ ...v, areas: areas.length ? areas : undefined }));
  const edit = (i: number, p: Partial<A>) => put(list.map((a, n) => (n === i ? { ...a, ...p } : a)));
  const add = (): A => { const key = ["city", "zone", "area", "point", "hub"][list.length] ?? "area"; return { ...GET, key, label: key[0].toUpperCase() + key.slice(1), listPath: "data", idPath: "id", namePath: "name", match: list.length === 0 ? "district" : list.length === 1 ? "upazila" : undefined }; };
  return (
    <OptionalCall x={x} title="It has its own areas to pick from" help="From big to small, like city → zone → area. Each one can use what was picked before it." on={list.length > 0} onToggle={on => put(on ? [add()] : [])}>
      <div className="space-y-4">
        {list.map((a, i) => (
          <div key={i} className="rounded-xl border border-neutral-200 p-3">
            <div className="mb-3 grid gap-3 sm:grid-cols-4">
              <TextInput label="Label" disabled={x.locked} value={a.label} onChange={e => edit(i, { label: e.target.value })} />
              <TextInput label="In Bangla" disabled={x.locked} value={a.labelBn ?? ""} onChange={e => edit(i, { labelBn: e.target.value || undefined })} />
              <TextInput label="Name in requests" disabled={x.locked} value={a.key} onChange={e => edit(i, { key: e.target.value.toLowerCase() })} hint={`{{area.${a.key}}}`} error={problemAt(x, `areas.${i}.key`)} />
              <Select label="Picked by itself when it equals" value={a.match ?? ""} onChange={v => edit(i, { match: (v || undefined) as A["match"] })} options={[{ value: "", label: "Nothing" }, { value: "district", label: "The district" }, { value: "upazila", label: "The upazila" }]} />
            </div>
            <CallEditor x={x} at={`areas.${i}`} call={a} onChange={c => edit(i, c)} allow={{ token: true, levels: list.slice(0, i).map(b => b.key) }} answers={[{ key: "listPath", label: "The list", placeholder: "data" }, { key: "idPath", label: "Id in each row", placeholder: "id" }, { key: "namePath", label: "Name in each row", placeholder: "name" }]} />
            <div className="mt-3 flex items-center gap-4 text-[13px]"><label className="inline-flex items-center gap-2"><input type="checkbox" disabled={x.locked} className="h-4 w-4 accent-black" checked={!!a.optional} onChange={e => edit(i, { optional: e.target.checked || undefined })} />Can be left empty</label>{!x.locked && <button type="button" className="ml-auto font-semibold text-neutral-500 hover:text-black" onClick={() => put(list.filter((_, n) => n !== i))}>Remove</button>}</div>
          </div>
        ))}
        {!x.locked && list.length < 5 && <Button size="sm" variant="secondary" icon="plus" onClick={() => put([...list, add()])}>Add a smaller level</Button>}
      </div>
    </OptionalCall>
  );
}

function Webhook({ x }: { x: Draft }) {
  const w = x.d.webhook;
  const put = (p: Partial<NonNullable<CourierDefinition["webhook"]>>) => x.set(v => ({ ...v, webhook: { ...v.webhook!, ...p } }));
  const kind = w?.auth.kind;
  const path = (k: "consignmentPath" | "statusPath" | "notePath" | "timePath" | "feePath" | "collectedPath" | "idPath", label: string, placeholder: string, optional = true) => <TextInput label={`${label}${optional ? " (optional)" : ""}`} disabled={x.locked} spellCheck={false} placeholder={placeholder} value={w?.[k] ?? ""} onChange={e => put({ [k]: e.target.value || (optional ? undefined : "") })} error={problemAt(x, `webhook.${k}`)} />;
  return (
    <OptionalCall x={x} title="It reports by itself (webhook)" help="Each shop gets its own secret address to paste into the courier's panel. Then every step shows at once." on={!!w} onToggle={on => x.set(v => ({ ...v, webhook: on ? { auth: { kind: "bearer" }, consignmentPath: "consignment_id", statusPath: "status" } : undefined }))}>
      {w && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Select label="How it proves who it is" value={kind!} onChange={v => put({ auth: { kind: v as "bearer", header: v === "header" || v === "hmac" ? w.auth.header ?? "" : undefined, encoding: v === "hmac" ? "hex" : undefined } })} options={[{ value: "bearer", label: "Authorization: Bearer secret" }, { value: "header", label: "Its own header with the secret" }, { value: "hmac", label: "Signature of the message (HMAC-SHA256)" }, { value: "url", label: "Only the secret address" }]} />
            {(kind === "header" || kind === "hmac") && <TextInput label="Header" disabled={x.locked} value={w.auth.header ?? ""} onChange={e => put({ auth: { ...w.auth, header: e.target.value.trim() } })} placeholder="X-Signature" error={problemAt(x, "webhook.auth.header")} />}
            {kind === "hmac" && <Select label="Written as" value={w.auth.encoding ?? "hex"} onChange={v => put({ auth: { ...w.auth, encoding: v as "hex" } })} options={[{ value: "hex", label: "hex" }, { value: "base64", label: "base64" }]} />}
          </div>
          <div className="rounded-xl border border-neutral-200 p-3">
            <p className="mb-2 text-[12px] text-neutral-500">Where in its message?</p>
            <div className="grid gap-3 sm:grid-cols-3">{path("consignmentPath", "Consignment number", "consignment_id", false)}{path("statusPath", "Status word", "status", false)}{path("notePath", "Note", "message")}{path("timePath", "Time", "updated_at")}{path("feePath", "Delivery fee (Tk)", "delivery_charge")}{path("collectedPath", "Collected (Tk)", "cod_amount")}{path("idPath", "Id of the message", "event_id")}</div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
            <TextInput label="Answer code" disabled={x.locked} inputMode="numeric" value={String(w.reply?.status ?? 200)} onChange={e => put({ reply: { ...w.reply, status: Math.min(299, Number(e.target.value.replace(/\D/g, "")) || 200) } })} hint="What it wants to hear, 200 to 299" />
            <Headers x={x} at="webhook.reply.headers" value={w.reply?.headers} onChange={headers => put({ reply: { ...w.reply, headers } })} label="Headers of our answer (if it asks for one)" />
          </div>
        </div>
      )}
    </OptionalCall>
  );
}

function JsonTab({ x, isNew, onApply }: { x: Draft; isNew: boolean; onApply: (d: CourierDefinition) => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [bad, setBad] = useState("");
  const json = JSON.stringify(x.d, null, 2);
  const apply = () => {
    try {
      const v = JSON.parse(text) as CourierDefinition;
      if (!v || typeof v !== "object" || Array.isArray(v) || typeof v.name !== "string" || typeof v.key !== "string") throw new Error("This isn't a courier: it needs at least a key and a name.");
      onApply({ ...v, nameBn: v.nameBn ?? "", api: v.api ?? true, fields: Array.isArray(v.fields) ? v.fields : [], statuses: v.statuses ?? {} });
    } catch (e) { setBad(e instanceof SyntaxError ? `This isn't valid JSON: ${e.message}` : (e as Error).message); }
  };
  const download = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([json], { type: "application/json" })); a.download = `courier-${x.d.key || "new"}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="This courier as text" subtitle={say("To keep, or to bring to another DevEngine. It holds no shop's keys.")}>
        <pre className="max-h-[480px] overflow-auto rounded-xl bg-neutral-50 p-3 font-mono text-[11.5px] leading-relaxed">{json}</pre>
        <div className="mt-3 flex gap-2"><Button size="sm" variant="secondary" icon="copy" onClick={() => void navigator.clipboard.writeText(json).then(() => toast("Copied"))}>Copy</Button><Button size="sm" variant="secondary" icon="arrowDown" onClick={download}>Download</Button></div>
      </Card>
      {!x.locked && (
        <Card title={isNew ? "Fill the form from text" : "Replace it with text"} subtitle="Paste a courier that was copied or downloaded here. Nothing is saved until you press Save.">
          <textarea aria-label="Courier as JSON" spellCheck={false} rows={14} value={text} onChange={e => { setText(e.target.value); setBad(""); }} className="w-full rounded-xl border border-neutral-200 p-3 font-mono text-[12px] outline-none focus:border-black" />
          {bad && <p role="alert" className="mt-1 text-[12.5px] text-red-600">{bad}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-3"><Button size="sm" disabled={!text.trim()} onClick={apply}>Use this</Button><label className="cursor-pointer text-[13px] font-semibold underline">Open a file<input type="file" accept=".json,application/json" className="sr-only" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setText(await f.text()); setBad(""); } }} /></label></div>
        </Card>
      )}
    </div>
  );
}

function History({ saved, canEdit, onRestore }: { saved: CourierAdminView; canEdit: boolean; onRestore: (v: CourierVersionView) => void }) {
  const [list, setList] = useState<CourierVersionView[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<CourierVersionView[]>("GET", `/platform/couriers/${encodeURIComponent(saved.key)}/versions`, undefined, "platform").then(setList, e => setError(errorText(e))); }, [saved.key, saved.version]);
  return (
    <Card title="History" pad={false}>
      {error && <p role="alert" className="p-4 text-[13px] text-red-600">{error}</p>}
      {!list && !error && <p className="p-4 text-[13px] text-neutral-500">Loading…</p>}
      <ul className="divide-y divide-neutral-100">{list?.map(v => (
        <li key={v.version} className="flex items-center gap-3 px-4 py-3 text-[13px]"><span className="min-w-0 flex-1"><strong>Version {v.version}</strong>{v.version === saved.version ? " (in use)" : ""}<span className="block text-[12px] text-neutral-500">{new Date(v.at).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })} · {v.by}{v.note ? ` · ${v.note}` : ""}</span></span>
          {canEdit && v.version !== saved.version && <Button size="sm" variant="secondary" icon="undo" onClick={() => onRestore(v)}>Use again</Button>}</li>
      ))}</ul>
    </Card>
  );
}
