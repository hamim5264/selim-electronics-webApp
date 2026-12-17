// Try a courier before shops see it: look at each request, send it with real or test keys, and paste an example of its
// webhook. Keys typed here are used for the one request and stored nowhere.
import { useState } from "react";
import type { CourierTryResult, HookTryResult } from "@devengine/contracts/couriers";
import type { CourierDefinition } from "@devengine/core/couriers/definition";
import { api } from "../../../api/client";
import Button from "../../../ui/Button";
import { useConfirm } from "../../../ui/Confirm";
import { StatusBadge } from "../../../ui/Display";
import { Select, TextInput, Toggle } from "../../../ui/Form";
import { Card, Textarea } from "../../kit";
import { errorText } from "../../wsData";
import { say } from "../../../brand";

type Action = "login" | "test" | "stores" | "areas" | "book" | "status" | "cancel" | "history";
const NAMES: Record<Action, string> = { login: "Sign in", test: "Check the keys", stores: "Pickup stores", areas: "Areas", book: "Book a parcel", status: "Ask for the status", cancel: "Cancel a parcel", history: "A phone number's history" };
const pretty = (s: string) => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } };

export default function TryPanel({ d }: { d: CourierDefinition }) {
  const confirm = useConfirm();
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [sandbox, setSandbox] = useState(!!d.baseUrl?.sandbox);
  const [action, setAction] = useState<Action>("test");
  const [level, setLevel] = useState("");
  const [area, setArea] = useState<Record<string, string>>({});
  const [consignment, setConsignment] = useState("");
  const [phone, setPhone] = useState("");
  const [result, setResult] = useState<CourierTryResult | null>(null);
  const [hookBody, setHookBody] = useState("");
  const [hook, setHook] = useState<HookTryResult | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const has = (a: Action) => (a === "areas" ? !!d.areas?.length : !!d[a]);
  const actions = (Object.keys(NAMES) as Action[]).filter(has);
  const now = actions.includes(action) ? action : actions[0];
  const live = !(sandbox && d.baseUrl?.sandbox);
  const run = async (send: boolean) => {
    if (send && live && (now === "book" || now === "cancel") && !(await confirm({ title: now === "book" ? `Book a real parcel with ${d.name}?` : `Cancel parcel ${consignment || "…"} at ${d.name}?`, body: now === "book" ? "This goes to the live server: a rider may come, and it can cost money. Cancel it in their panel afterwards." : "This goes to the live server.", tone: "danger", confirmLabel: now === "book" ? "Book it" : "Cancel it" }))) return;
    setBusy(send ? "send" : "show"); setError("");
    try {
      const r = await api<CourierTryResult>("POST", "/platform/couriers/try", { definition: d, action: now, send, sandbox: !live, fields: keys, area, level: now === "areas" ? level || d.areas![0].key : undefined, consignmentId: consignment || undefined, order: { phone: phone || undefined } }, "platform");
      setResult(r);
      if (now === "book" && r.ok && r.read?.["Consignment number"]) setConsignment(r.read["Consignment number"]);
    } catch (e) { setError(errorText(e)); setResult(null); } finally { setBusy(""); }
  };
  const readHook = async () => {
    setBusy("hook"); setError("");
    try { setHook(await api<HookTryResult>("POST", "/platform/couriers/try-webhook", { definition: d, body: hookBody }, "platform")); } catch (e) { setError(errorText(e)); } finally { setBusy(""); }
  };
  if (!d.api) return <Card><p className="text-[13.5px] text-neutral-600">Parcels of this courier are booked by hand: there is nothing to try.</p></Card>;
  const block = "max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-neutral-950 p-3 font-mono text-[11.5px] leading-relaxed text-neutral-100";
  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-700">{error}</p>}
      <Card title="Requests" subtitle="With an example parcel. Keys are used once and not stored.">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">{d.fields.map(f => <TextInput key={f.key} label={f.label || f.key} type={f.secret ? "password" : "text"} autoComplete="new-password" spellCheck={false} value={keys[f.key] ?? ""} onChange={e => setKeys({ ...keys, [f.key]: e.target.value })} />)}</div>
          {d.baseUrl?.sandbox && <Toggle checked={sandbox} onChange={setSandbox} label="Use the test server" description={sandbox ? d.baseUrl.sandbox : d.baseUrl.live} />}
          <div className="grid gap-3 sm:grid-cols-2">
            {now && <Select label="Request" value={now} onChange={v => { setAction(v as Action); setResult(null); }} options={actions.map(a => ({ value: a, label: NAMES[a] }))} />}
            {now === "areas" && <Select label="Level" value={level || d.areas![0].key} onChange={setLevel} options={d.areas!.map(a => ({ value: a.key, label: a.label }))} />}
            {(now === "status" || now === "cancel") && <TextInput label="Consignment number" value={consignment} onChange={e => setConsignment(e.target.value)} />}
            {(now === "book" || now === "history") && <TextInput label="Customer's phone in the example" value={phone} placeholder="01712345678" onChange={e => setPhone(e.target.value)} />}
            {(now === "book" || now === "areas") && d.areas?.filter((_, i) => now === "book" || i < d.areas!.findIndex(a => a.key === (level || d.areas![0].key))).map(a => <TextInput key={a.key} label={`${a.label}: id`} value={area[a.key] ?? ""} onChange={e => setArea({ ...area, [a.key]: e.target.value })} />)}
          </div>
          <div className="flex flex-wrap gap-2"><Button variant="secondary" icon="eye" loading={busy === "show"} disabled={!now} onClick={() => void run(false)}>Show the request</Button><Button icon="send" loading={busy === "send"} disabled={!now} onClick={() => void run(true)}>Send it</Button></div>
        </div>
        {result && (
          <div className="mt-4 space-y-3 border-t border-neutral-100 pt-4">
            {result.ok !== null && <div className="flex flex-wrap items-center gap-2"><StatusBadge tone={result.ok ? "success" : "danger"}>{result.ok ? "Works" : "Doesn't work yet"}</StatusBadge>{result.response && <span className="text-[12.5px] text-neutral-500">Answer {result.response.status} in {result.response.ms} ms</span>}</div>}
            {result.message && <p className="text-[13px] font-semibold text-red-700">{result.message}</p>}
            {result.read && <dl className="grid gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2">{Object.entries(result.read).map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-neutral-100 py-1"><dt className="text-neutral-500">{k}</dt><dd className={`break-all text-right font-semibold ${v ? "" : "text-red-600"}`}>{v || "not found"}</dd></div>)}</dl>}
            {result.items && <p className="text-[12.5px] text-neutral-600">{result.items.length} found: {result.items.slice(0, 12).map(i => `${i.name} (${i.id})`).join(", ")}{result.items.length > 12 ? " …" : ""}</p>}
            {result.request && <div><div className="mb-1 text-[12px] font-semibold">Request</div><pre className={block}>{`${result.request.method} ${result.request.url}\n${Object.entries(result.request.headers).map(([k, v]) => `${k}: ${v}`).join("\n")}${result.request.body ? `\n\n${pretty(result.request.body)}` : ""}`}</pre></div>}
            {result.response && <div><div className="mb-1 text-[12px] font-semibold">Answer</div><pre className={block}>{pretty(result.response.body) || "(empty)"}</pre></div>}
          </div>
        )}
      </Card>
      {d.webhook && (
        <Card title="Webhook" subtitle={say("Paste an example from the courier's document to see what DevEngine reads from it")}>
          <Textarea label="Example" rows={6} value={hookBody} onChange={v => { setHookBody(v); setHook(null); }} placeholder={'{ "consignment_id": 123, "status": "Delivered" }'} />
          <div className="mt-2"><Button variant="secondary" loading={busy === "hook"} disabled={hookBody.trim().length < 2} onClick={() => void readHook()}>Read it</Button></div>
          {hook && <div className="mt-3 space-y-2"><p className={`text-[13px] font-semibold ${hook.ok ? "text-black" : "text-red-700"}`}>{hook.message}</p>{hook.read && <dl className="grid gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2">{Object.entries(hook.read).map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-neutral-100 py-1"><dt className="text-neutral-500">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}</dl>}</div>}
        </Card>
      )}
    </div>
  );
}
