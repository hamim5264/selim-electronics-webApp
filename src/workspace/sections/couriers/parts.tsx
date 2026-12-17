// Building blocks of the courier editor: one request (method, address, headers, body), answers ("where in the answer
// is …"), and the list of placeholders that can be used in each place.
import { useState } from "react";
import { FILTERS, HTTP_METHODS, SAMPLE_ORDER, type CourierCall, type CourierDefinition, type DefinitionProblem, type Json } from "@devengine/core/couriers/definition";
import Button from "../../../ui/Button";
import { Select, TextInput, Toggle } from "../../../ui/Form";
import Icon from "../../../ui/Icon";
import { useToast } from "../../../ui/Toast";

export type Draft = {
  d: CourierDefinition; set: (f: (d: CourierDefinition) => CourierDefinition) => void; problems: DefinitionProblem[];
  /** JSON boxes that don't parse right now: saving waits for them */ badJson: Set<string>; markJson: (at: string, bad: boolean) => void; locked: boolean;
  /** changes when the whole definition was replaced, so text boxes start over */ epoch: number;
};
export const problemAt = (x: Draft, path: string) => x.problems.find(p => p.path === path)?.message;
const under = (x: Draft, path: string) => x.problems.filter(p => p.path === path || p.path.startsWith(`${path}.`));

const ORDER_HELP: Record<string, string> = {
  number: "order number", name: "customer's name", phone: "01XXXXXXXXX", address: "full address", district: "district", upazila: "upazila / area", division: "division", cod: "to collect, in paisa (add | taka)", total: "total, in paisa (add | taka)", weightKg: "kg (add | grams)",
  quantity: "pieces", items: "list of products", note: "note for the rider", shop: "shop's name", shopPhone: "shop's phone", shopAddress: "shop's address",
};
export type Allow = { order?: boolean; consignment?: boolean; phone?: boolean; token?: boolean; /** areas chosen so far */ levels?: string[] };
export function Placeholders({ d, allow }: { d: CourierDefinition; allow: Allow }) {
  const toast = useToast();
  const copy = (s: string) => void navigator.clipboard.writeText(s).then(() => toast(`Copied ${s}`));
  const list: [string, string][] = [
    ...d.fields.map((f): [string, string] => [`fields.${f.key}`, `${f.label || f.key}, typed in by the shop`]),
    ...(allow.token && d.login ? [["token", "from the sign-in"] as [string, string]] : []),
    ...(allow.order ? Object.keys(SAMPLE_ORDER).map((k): [string, string] => [`order.${k}`, ORDER_HELP[k] ?? ""]) : []),
    ...(allow.levels ?? []).flatMap((k): [string, string][] => [[`area.${k}`, "id the shop picked"], [`area.${k}_name`, "its name"]]),
    ...(allow.consignment ? [["consignmentId", "the courier's number"], ["trackingCode", "tracking number"]] as [string, string][] : []),
    ...(allow.phone ? [["phone", "customer's number"] as [string, string]] : []),
  ];
  return (
    <details className="rounded-xl bg-neutral-50 px-3 py-2 text-[12px] text-neutral-600">
      <summary className="cursor-pointer select-none font-semibold text-black">What can go between {"{{ }}"} here</summary>
      <div className="mt-2 flex flex-wrap gap-1.5">{list.map(([k, help]) => <button key={k} type="button" title={help} onClick={() => copy(`{{${k}}}`)} className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-left hover:border-black"><code className="text-[11.5px] font-semibold text-black">{`{{${k}}}`}</code> <span>{help}</span></button>)}{!list.length && "Nothing yet: add the shop's keys first."}</div>
      <p className="mt-2 font-semibold text-black">Changes, added with |</p>
      <p className="mt-1">{Object.entries(FILTERS).map(([k, f]) => <span key={k} className="mr-3 inline-block"><code className="font-semibold text-black">{k}</code> {f.help}</span>)}</p>
      <p className="mt-1">Example: <code>{"{{order.cod | wholetaka}}"}</code>. A value that is empty is left out of the request.</p>
    </details>
  );
}

/** Text boxes for JSON keep what is typed; the definition changes when it is valid. */
function JsonBox({ x, at, value, onChange, label }: { x: Draft; at: string; value: Json | undefined; onChange: (j: Json | undefined) => void; label: string }) {
  const [text, setText] = useState(value === undefined ? "" : JSON.stringify(value, null, 2));
  const bad = x.badJson.has(at);
  const type = (s: string) => {
    setText(s);
    if (!s.trim()) { x.markJson(at, false); onChange(undefined); return; }
    try { onChange(JSON.parse(s) as Json); x.markJson(at, false); } catch { x.markJson(at, true); }
  };
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12.5px] font-semibold text-neutral-800">{label}</span>
      <textarea spellCheck={false} disabled={x.locked} rows={Math.min(18, Math.max(3, text.split("\n").length + 1))} value={text} onChange={e => type(e.target.value)} aria-invalid={bad}
        className={`w-full rounded-xl border p-3 font-mono text-[12px] leading-relaxed outline-none ${bad ? "border-red-400" : "border-neutral-200 focus:border-black"}`} placeholder={'{\n  "invoice": "{{order.number}}"\n}'} />
      {bad && <span role="alert" className="mt-1 block text-[12px] text-red-600">This isn't valid JSON yet (quotes around names, a comma between lines, none after the last).</span>}
    </label>
  );
}

export function Headers({ x, at, value, onChange, label = "Headers" }: { x: Draft; at: string; value: Record<string, string> | undefined; onChange: (h: Record<string, string> | undefined) => void; label?: string }) {
  const [rows, setRows] = useState<[string, string][]>(Object.entries(value ?? {}));
  const put = (r: [string, string][]) => { setRows(r); const h = Object.fromEntries(r.filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), v])); onChange(Object.keys(h).length ? h : undefined); };
  return (
    <div>
      <div className="mb-1.5 text-[12.5px] font-semibold text-neutral-800">{label}</div>
      <div className="space-y-2">
        {rows.map(([k, v], i) => (
          <div key={i} className="flex gap-2">
            <input aria-label="Header name" disabled={x.locked} value={k} placeholder="Api-Key" spellCheck={false} onChange={e => put(rows.map((r, n) => (n === i ? [e.target.value, r[1]] : r)))} className="h-10 w-2/5 min-w-0 rounded-xl border border-neutral-200 px-3 font-mono text-[12.5px] outline-none focus:border-black" />
            <input aria-label="Header value" disabled={x.locked} value={v} placeholder="{{fields.api_key}}" spellCheck={false} onChange={e => put(rows.map((r, n) => (n === i ? [r[0], e.target.value] : r)))} className="h-10 min-w-0 flex-1 rounded-xl border border-neutral-200 px-3 font-mono text-[12.5px] outline-none focus:border-black" />
            <button type="button" aria-label="Remove header" disabled={x.locked} onClick={() => put(rows.filter((_, n) => n !== i))} className="grid h-10 w-9 shrink-0 place-items-center text-neutral-400 hover:text-black"><Icon name="trash" size={15} /></button>
          </div>
        ))}
        {!x.locked && <Button size="sm" variant="ghost" icon="plus" onClick={() => setRows([...rows, ["", ""]])}>Add a header</Button>}
      </div>
      {under(x, at).map(p => <p key={p.path + p.message} role="alert" className="mt-1 text-[12px] text-red-600">{p.message}</p>)}
    </div>
  );
}

export type Answer = { key: string; label: string; placeholder: string; optional?: boolean };
/** One request. `answers`: where in the answer to read what DevEngine needs. */
export function CallEditor({ x, at, call, onChange, allow, answers = [] }: { x: Draft; at: string; call: CourierCall; onChange: (c: CourierCall) => void; allow: Allow; answers?: Answer[] }) {
  const put = (p: Partial<CourierCall> & Record<string, unknown>) => onChange({ ...call, ...p });
  const c = call as CourierCall & Record<string, string | undefined>;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[120px_1fr_140px]">
        <Select label="Method" value={call.method} onChange={v => put({ method: v as CourierCall["method"] })} options={HTTP_METHODS.map(m => ({ value: m, label: m }))} />
        <TextInput label="Address" disabled={x.locked} spellCheck={false} className="font-mono" value={call.path} onChange={e => put({ path: e.target.value })} placeholder="/create_order" error={problemAt(x, `${at}.path`)} />
        {call.method === "GET" ? <span /> : <Select label="Sent as" value={call.type ?? "json"} onChange={v => put({ type: v as "json" | "form" })} options={[{ value: "json", label: "JSON" }, { value: "form", label: "Form" }]} />}
      </div>
      {call.method !== "GET" && <JsonBox key={`${at}:${x.epoch}`} x={x} at={`${at}.body`} value={call.body} onChange={body => put({ body })} label="Body" />}
      {under(x, `${at}.body`).map(p => <p key={p.path + p.message} role="alert" className="text-[12px] text-red-600"><code>{p.path.slice(at.length + 6)}</code> {p.message}</p>)}
      {answers.length > 0 && (
        <div className="rounded-xl border border-neutral-200 p-3">
          <p className="mb-2 text-[12px] text-neutral-500">Where in the answer? Names with dots: <code>data.consignment_id</code>. Several, with commas, are tried in order.</p>
          <div className="grid gap-3 sm:grid-cols-3">{answers.map(a => <TextInput key={a.key} disabled={x.locked} spellCheck={false} label={`${a.label}${a.optional ? " (optional)" : ""}`} placeholder={a.placeholder} value={c[a.key] ?? ""} onChange={e => put({ [a.key]: e.target.value })} error={problemAt(x, `${at}.${a.key}`)} />)}</div>
        </div>
      )}
      <details><summary className="cursor-pointer text-[12.5px] font-semibold text-neutral-600">Extra headers for this request</summary><div className="mt-2"><Headers key={`${at}h:${x.epoch}`} x={x} at={`${at}.headers`} value={call.headers} onChange={headers => put({ headers })} label="" /></div></details>
      <Placeholders d={x.d} allow={allow} />
    </div>
  );
}

/** A request the courier may not have. */
export function OptionalCall({ x, title, help, on, onToggle, children }: { x: Draft; title: string; help: string; on: boolean; onToggle: (on: boolean) => void; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-4">
      <Toggle checked={on} disabled={x.locked} onChange={onToggle} label={title} description={help} />
      {on && <div className="mt-4">{children}</div>}
    </section>
  );
}
