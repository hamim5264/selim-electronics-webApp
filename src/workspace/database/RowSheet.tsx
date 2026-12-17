// One row: look at it, change it, add a new one or delete it, and go to the rows it is linked with.
import { useEffect, useState } from "react";
import type { RowsPage, RowView, TableColumn, TableView } from "@devengine/contracts/database";
import { ApiError } from "../../api/client";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { ErrorState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { KV, Textarea, useWs } from "../kit";
import { errorText } from "../wsData";
import { cellText, changes, count, fromLocal, listToText, nameColumn, plain, prettyJson, textToList, toLocal } from "./format";
import { chooseShop, dbGet, dbPost, lead } from "./pass";

type Values = Record<string, string | null>;
export default function RowSheet({ t, open, shops, onClose, onSaved }: { t: TableView; open: { key: string[] | null; shop: string | null } | null; shops: Map<string, string>; onClose: () => void; onSaved: () => void }) {
  const { go } = useWs(), { date, money } = useLocale(), toast = useToast(), confirm = useConfirm();
  const [row, setRow] = useState<RowView | null>(null), [form, setForm] = useState<Values | null>(null), [error, setError] = useState<string | null>(null), [wrong, setWrong] = useState<Record<string, string>>({}), [busy, setBusy] = useState("");
  const adding = !!open && !open.key;
  const read = async () => {
    if (!open?.key) return;
    setError(null);
    try { setRow(await dbPost<RowView>(`tables/${t.name}/row`, { shop: open.shop, key: open.key })); } catch (e) { setError(errorText(e)); }
  };
  useEffect(() => {
    setRow(null);
    setError(null);
    setWrong({});
    setForm(open && !open.key ? Object.fromEntries(t.columns.filter(c => c.add && !(c.key && c.name === "id" && c.kind === "uuid")).map(c => [c.name, null])) : null);
    void read();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, t.name]);

  const fields = form ? t.columns.filter(c => c.name in form) : [], change = form ? changes(t.columns, row?.values ?? {}, form) : { values: {}, before: {} }, dirty = Object.keys(change.values).length > 0;
  const close = async () => { if (!form || !dirty || (await confirm({ title: "Leave without saving?", body: "What you typed is lost.", confirmLabel: "Leave", cancelLabel: "Keep editing" }))) onClose(); };
  const save = async () => {
    if (!open || !form) return;
    setBusy("save");
    setWrong({});
    setError(null);
    try {
      const done = await dbPost<{ key: string[]; changed: string[] }>(`tables/${t.name}/save`, { shop: open.shop, key: open.key, values: change.values, before: open.key ? change.before : {} });
      toast(adding ? "Row added" : `Saved: ${done.changed.map(plain).join(", ")}`);
      onSaved();
      if (adding) onClose(); else { setForm(null); await read(); }
    } catch (e) {
      const list = e instanceof ApiError && Array.isArray(e.details) ? (e.details as { path: string; message: string }[]).filter(d => t.columns.some(c => c.name === d.path)) : [];
      setWrong(Object.fromEntries(list.map(d => [d.path, d.message])));
      if (!list.length) setError(errorText(e)); else document.getElementById(`db-${list[0].path}`)?.scrollIntoView({ block: "center" });
    } finally { setBusy(""); }
  };
  const remove = async () => {
    if (!open?.key) return;
    const also = row?.usedBy.filter(u => u.onDelete === "delete") ?? [];
    if (!(await confirm({ title: `Delete this row from ${plain(t.name)}?`, body: `It is gone for good. There is no undo.${also.length ? ` Also deleted: ${also.map(u => `${u.rows} in ${plain(u.table)}`).join(", ")}.` : ""}`, confirmLabel: "Delete", tone: "danger" }))) return;
    setBusy("delete");
    try {
      await dbPost(`tables/${t.name}/delete`, { shop: open.shop, keys: [open.key] });
      toast("Row deleted");
      onSaved();
      onClose();
    } catch (e) { setError(errorText(e)); } finally { setBusy(""); }
  };
  const follow = (table: string, column: string, value: string) => {
    // Rows of a shop need their shop chosen on the next page as well.
    if (open?.shop) chooseShop(open.shop);
    else if (table !== "tenants" && t.name === "tenants") chooseShop(value);
    lead({ table, filters: [{ column, op: "is", value }] });
    onClose();
    go(`/database/${table}`);
  };
  const footer = form
    ? <div className="flex gap-2"><Button className="flex-1" variant="secondary" onClick={() => (adding ? void close() : (setForm(null), setWrong({}), setError(null)))}>Cancel</Button><Button className="flex-1" loading={busy === "save"} disabled={!dirty} onClick={() => void save()}>{adding ? "Add row" : "Save"}</Button></div>
    : row && (t.can.edit || t.can.delete) ? <div className="flex gap-2">{t.can.delete && <Button className="flex-1" variant="secondary" icon="trash" loading={busy === "delete"} onClick={() => void remove()}>Delete</Button>}{t.can.edit && <Button className="flex-1" onClick={() => { setError(null); setForm(Object.fromEntries(t.columns.filter(c => c.edit).map(c => [c.name, row.values[c.name]]))); }}>Edit</Button>}</div> : undefined;

  return (
    <Sheet open={!!open} onClose={() => void close()} title={adding ? `New row in ${plain(t.name)}` : plain(t.name)} width={560} footer={footer}>
      <div className="space-y-4">
        {error && (row || form ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-[13px] font-medium text-red-900">{error}</p> : <ErrorState message={error} onRetry={() => void read()} />)}
        {form && t.warning && <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-900"><Icon name="alertCircle" size={15} className="mt-0.5 shrink-0" />{t.warning}</p>}
        {form && adding && <p className="text-[12.5px] text-neutral-500">The id, the shop{open?.shop ? ` (${shops.get(open.shop) ?? "chosen"})` : ""} and the times are filled in for you.</p>}
        {form && fields.map(c => <div key={c.name} id={`db-${c.name}`}><FieldFor c={c} table={t.name} shop={open?.shop ?? null} value={form[c.name]} error={wrong[c.name]} name={row?.names[c.name]} adding={adding} onChange={v => setForm(f => ({ ...f, [c.name]: v }))} /></div>)}
        {!form && !row && !error && <div className="flex h-40 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>}
        {!form && row && (
          <>
            <div className="divide-y divide-neutral-100">
              {t.columns.filter(c => c.name !== "search_text").map(c => {
                const v = row.values[c.name], shopName = c.ref?.table === "tenants" && v ? shops.get(v) : undefined, ref = c.ref;
                if ((c.kind === "json" || (c.kind === "text" && (v?.length ?? 0) > 80)) && v && !c.secret) return <div key={c.name} className="py-2 text-[13px]"><div className="mb-1 text-neutral-500">{plain(c.name)}</div><pre className={`max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-neutral-100 p-3 text-[12px] text-black ${c.kind === "json" ? "font-mono" : "font-sans"}`}>{c.kind === "json" ? prettyJson(v) : v}</pre></div>;
                const text = c.kind === "uuid" && v ? (row.names[c.name] ?? shopName ?? v) : cellText(c, v, date, p => money(p));
                return <KV key={c.name} k={plain(c.name)} v={ref && v ? <button className="break-all text-left font-semibold underline" onClick={() => follow(ref.table, ref.column, v)}>{text}</button> : <span className={`break-all ${c.kind === "uuid" ? "font-mono text-[11.5px]" : ""} ${v === null || c.secret ? "text-neutral-400" : ""}`}>{text}</span>} />;
              })}
            </div>
            {row.usedBy.length > 0 && (
              <div>
                <p className="mb-1 text-[12.5px] font-semibold">Rows that belong to it</p>
                <ul className="divide-y divide-neutral-100">{row.usedBy.map(u => <li key={u.table + u.column}><button onClick={() => follow(u.table, u.column, u.value)} className="flex min-h-11 w-full items-center gap-2 text-left text-[13px] hover:underline"><span className="min-w-0 flex-1 truncate">{plain(u.table)} <span className="font-mono text-[11px] text-neutral-500">{u.column}</span></span><span className="tabular-nums text-neutral-600">{u.rows >= 1000 ? "1,000 or more" : count(u.rows)}</span><Icon name="chevronRight" size={14} /></button></li>)}</ul>
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}

const WORDS = /^(status|kind|type|mode|tone|visibility|tracking|cycle|source|billing|category|priority|channel|method|vertical|default_lang|role_id|pay_method|scope_kind|key|courier|platform)$/;
function FieldFor({ c, table, shop, value, error, name, adding, onChange }: { c: TableColumn; table: string; shop: string | null; value: string | null; error?: string; name?: string; adding: boolean; onChange: (v: string | null) => void }) {
  const { money } = useLocale();
  const [words, setWords] = useState<string[] | null>(null);
  const used = c.kind === "text" && !c.choices && WORDS.test(c.name);
  useEffect(() => { if (used) void dbGet<string[]>(`tables/${table}/words/${c.name}${shop ? `?shop=${shop}` : ""}`).then(setWords, () => undefined); }, [used, table, c.name, shop]);
  const needed = !c.nullable && !(adding && c.default !== null), label = `${plain(c.name)}${needed ? "" : adding && c.default !== null ? " (filled in if left empty)" : " (may be empty)"}`;
  const none = adding ? null : c.nullable ? null : "", put = (v: string) => onChange(v === "" ? none : v);
  const few = c.choices ?? (c.kind === "bool" ? ["true", "false"] : null);
  if (few) return <><Select label={label} value={value ?? ""} onChange={put} options={[...(value === null || !needed ? [{ value: "", label: adding && c.default !== null ? `Usual: ${c.default.replace(/^'|'::.*$|::.*$/g, "")}` : "Empty" }] : []), ...few.map(w => ({ value: w, label: c.kind === "bool" ? (w === "true" ? "Yes" : "No") : w }))]} />{error && <p className="mt-1 text-[12px] text-red-600">{error}</p>}</>;
  if (c.kind === "json" || c.kind === "list") return <><LongField c={c} label={label} value={value} onChange={onChange} none={none} />{error && <p className="mt-1 text-[12px] text-red-600">{error}</p>}</>;
  if (c.ref) return <Linked c={c} label={label} shop={shop} value={value} error={error} name={name} onChange={v => onChange(v ?? none)} />;
  if (c.kind === "text" && ((value?.length ?? 0) > 60 || /(body|note|notes|description|reason|address|text)$/.test(c.name))) return <><Textarea label={label} value={value ?? ""} onChange={put} />{error && <p className="mt-1 text-[12px] text-red-600">{error}</p>}</>;
  if (c.kind === "time") return <TextInput label={`${label}, Dhaka time`} type="datetime-local" value={toLocal(value ?? "")} onChange={e => put(fromLocal(e.target.value))} error={error} />;
  const list = used && words?.length ? `words-${table}-${c.name}` : undefined;
  return (
    <>
      <TextInput label={label} type={c.kind === "date" ? "date" : "text"} inputMode={c.kind === "number" ? "decimal" : c.kind === "money" ? "numeric" : undefined} list={list} value={value ?? ""} onChange={e => put(e.target.value)} error={error}
        hint={c.kind === "money" ? (value && /^-?\d+$/.test(value) ? `${money(Number(value))} (the number is in paisa)` : "In paisa: 12500 is ৳125") : used && words?.length ? `Used now: ${words.slice(0, 8).join(", ")}` : undefined} />
      {list && <datalist id={list}>{words!.map(w => <option key={w} value={w} />)}</datalist>}
    </>
  );
}

/** JSON and lists keep what is typed while it isn't right yet. */
function LongField({ c, label, value, onChange, none }: { c: TableColumn; label: string; value: string | null; onChange: (v: string | null) => void; none: string | null }) {
  const [text, setText] = useState(() => (c.kind === "json" ? prettyJson(value) : listToText(value)));
  let bad = false;
  if (c.kind === "json" && text.trim()) try { JSON.parse(text); } catch { bad = true; }
  return <Textarea label={label} rows={Math.min(14, Math.max(3, text.split("\n").length))} value={text} onChange={v => { setText(v); onChange(v.trim() ? (c.kind === "json" ? v : textToList(v)) : c.kind === "list" && !c.nullable ? "[]" : none); }} hint={c.kind === "list" ? "One entry on each line" : bad ? "This isn't valid JSON yet" : "JSON"} />;
}

/** A link to a row of another table: found by its name, not by typing an id. */
function Linked({ c, label, shop, value, error, name, onChange }: { c: TableColumn; label: string; shop: string | null; value: string | null; error?: string; name?: string; onChange: (v: string | null) => void }) {
  const [picked, setPicked] = useState<string | undefined>(name), [looking, setLooking] = useState(false), [q, setQ] = useState(""), [found, setFound] = useState<{ id: string; name: string; more: string }[] | null>(null), [failed, setFailed] = useState("");
  const { table, column } = c.ref!;
  useEffect(() => {
    if (!looking) return;
    let gone = false;
    const id = setTimeout(() => {
      dbPost<RowsPage>(`tables/${table}/rows`, { shop, q: q.trim() }).then(d => {
        if (gone) return;
        const at = d.columns.indexOf(column), label = d.columns.indexOf(nameColumn(d.columns) ?? column), more = ["sku", "phone", "slug", "code", "status"].map(x => d.columns.indexOf(x)).find(i => i >= 0 && i !== label) ?? -1;
        setFailed("");
        setFound(d.rows.flatMap(r => (r.cells[at] ? [{ id: r.cells[at]!, name: r.cells[label] || r.cells[at]!, more: more >= 0 ? (r.cells[more] ?? "") : "" }] : [])).slice(0, 20));
      }, e => { if (!gone) setFailed(errorText(e)); });
    }, 300);
    return () => { gone = true; clearTimeout(id); };
  }, [looking, q, table, column, shop]);
  return (
    <div className="space-y-1.5">
      <span className="block text-[12.5px] font-semibold text-neutral-800">{label}</span>
      <div className="flex min-h-11 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3.5">
        <span className={`min-w-0 flex-1 truncate text-[14px] ${value ? "text-black" : "text-neutral-400"}`}>{value ? (picked ?? value) : "Nothing chosen"}</span>
        {value && <button type="button" aria-label={`Empty ${label}`} className="flex h-9 w-8 items-center justify-center text-neutral-500 hover:text-black" onClick={() => { setPicked(undefined); onChange(null); }}><Icon name="x" size={14} /></button>}
        <button type="button" aria-expanded={looking} className="h-9 text-[13px] font-semibold underline" onClick={() => setLooking(l => !l)}>{looking ? "Close" : value ? "Change" : "Choose"}</button>
      </div>
      {looking && (
        <div className="rounded-xl border border-neutral-200 bg-white p-2">
          <input autoFocus aria-label={`Find in ${plain(table)}`} value={q} onChange={e => setQ(e.target.value)} placeholder={`Find in ${plain(table).toLowerCase()}`} className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-[13.5px] focus:border-black focus:outline-none" />
          {failed ? <p className="p-2 text-[12.5px] text-neutral-600">{failed}</p> : found?.length === 0 ? <p className="p-2 text-[12.5px] text-neutral-500">Nothing found.</p> : (
            <ul className="mt-1 max-h-52 overflow-y-auto">{(found ?? []).map(f => <li key={f.id}><button type="button" onClick={() => { setPicked(f.name); onChange(f.id); setLooking(false); }} className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-lg px-2.5 text-left text-[13px] hover:bg-neutral-100 ${f.id === value ? "font-bold" : ""}`}><span className="truncate">{f.name}</span><span className="shrink-0 text-[12px] text-neutral-500">{f.more}</span></button></li>)}</ul>
          )}
        </div>
      )}
      {error && <p className="text-[12px] text-red-600">{error}</p>}
    </div>
  );
}
