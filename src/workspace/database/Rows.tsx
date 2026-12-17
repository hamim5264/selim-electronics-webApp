// The rows of a table: find, sort, open, add, delete and download them.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PAGE_ROWS, type RowFilter, type RowsPage, type TableView } from "@devengine/contracts/database";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import Icon from "../../ui/Icon";
import { EmptyState, ErrorState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { saveFile } from "../export";
import { FilterSelect, SearchBox } from "../kit";
import { errorText, useWsDb } from "../wsData";
import { cellText, count, listOrder, plain } from "./format";
import { Closed } from "./index";
import { arrived, chooseShop, dbFile, dbPost, led, usePass } from "./pass";
import RowSheet from "./RowSheet";

const OPS: { value: RowFilter["op"]; label: string }[] = [{ value: "is", label: "is" }, { value: "not", label: "is not" }, { value: "contains", label: "contains" }, { value: "more", label: "is more than" }, { value: "less", label: "is less than" }, { value: "empty", label: "is empty" }, { value: "filled", label: "is filled in" }];
const inputCls = "h-9 min-w-0 rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] text-black focus:border-black focus:outline-none";

export default function Rows({ t, onChanged }: { t: TableView; onChanged: () => void }) {
  const { date, money } = useLocale(), toast = useToast(), confirm = useConfirm();
  const { pass, shop } = usePass(), shops = useWsDb(d => d.tenants), from = useRef(led(t.name)).current;
  const tenant = t.columns.some(c => c.name === "tenant_id"), needsShop = t.scope === "shop" && !shop, names = useMemo(() => new Map(shops.map(s => [s.id, s.name])), [shops]);
  const [typed, setTyped] = useState(""), [q, setQ] = useState(""), [draft, setDraft] = useState<RowFilter[]>(from?.filters ?? []), [filters, setFilters] = useState<RowFilter[]>(from?.filters ?? []);
  const [sort, setSort] = useState<{ by: string; desc: boolean } | null>(null), [page, setPage] = useState(0);
  const [data, setData] = useState<RowsPage | null>(null), [error, setError] = useState<string | null>(null), [loading, setLoading] = useState(false), [busy, setBusy] = useState("");
  const [picked, setPicked] = useState<string[]>([]), [open, setOpen] = useState<{ key: string[] | null; shop: string | null } | null>(from?.key ? { key: from.key, shop } : null);
  useEffect(arrived, []);
  useEffect(() => { const id = setTimeout(() => { setQ(typed.trim()); setPage(0); }, 350); return () => clearTimeout(id); }, [typed]);

  const asked = useRef(0);
  const scope = tenant ? shop : null;
  const load = useCallback(async () => {
    if (!pass || needsShop) return;
    const mine = ++asked.current;
    setLoading(true);
    try {
      const d = await dbPost<RowsPage>(`tables/${t.name}/rows`, { shop: scope, q, filters, sort: sort?.by ?? null, desc: sort?.desc ?? true, page });
      if (mine !== asked.current) return; // a newer question is on its way
      setData(d);
      setError(null);
      setPicked([]);
    } catch (e) {
      if (mine === asked.current) setError(errorText(e));
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  }, [pass, needsShop, t.name, scope, q, filters, sort, page]);
  useEffect(() => { void load(); }, [load]);

  const cols = listOrder(t.columns, !!scope), at = new Map((data?.columns ?? []).map((c, i) => [c, i]));
  const idOf = (r: RowsPage["rows"][number]) => JSON.stringify([r.shop, r.key]);
  const shopPick = tenant && <FilterSelect label="Shop" value={shop ?? ""} onChange={v => { chooseShop(v || null); setPage(0); setData(null); }} options={[{ value: "", label: t.scope === "shop" ? "Choose a shop" : "All shops" }, ...shops.map(s => ({ value: s.id, label: s.name }))]} />;
  const show = (c: TableView["columns"][number], v: string | null) => (c.name === "tenant_id" || (c.ref?.table === "tenants" && v)) && names.has(v ?? "") ? names.get(v ?? "")! : cellText(c, v, date, p => money(p));

  const apply = () => { setFilters(draft.filter(f => f.op === "empty" || f.op === "filled" || f.value.trim())); setPage(0); };
  const download = async (format: "csv" | "json") => {
    setBusy(format);
    try {
      saveFile(`${t.name}-${new Date().toISOString().slice(0, 10)}.${format}`, await dbFile(`tables/${t.name}/export`, { shop: scope, q, filters, format }));
      toast("Downloaded");
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(""); }
  };
  const remove = async () => {
    const rows = (data?.rows ?? []).filter(r => picked.includes(idOf(r))), owner = rows[0]?.shop ?? null;
    if (!rows.length) return;
    if (rows.some(r => r.shop !== owner)) { toast("Delete the rows of one shop at a time.", "error"); return; }
    if (!(await confirm({ title: `Delete ${rows.length === 1 ? "this row" : `these ${rows.length} rows`} from ${plain(t.name)}?`, body: "They are gone for good. There is no undo.", confirmLabel: "Delete", tone: "danger" }))) return;
    setBusy("delete");
    try {
      await dbPost(`tables/${t.name}/delete`, { shop: owner, keys: rows.map(r => r.key) });
      toast(rows.length === 1 ? "Row deleted" : `${rows.length} rows deleted`);
      await load();
      onChanged();
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(""); }
  };

  if (!pass) return <Closed />;
  if (needsShop) return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-12 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-neutral-100"><Icon name="store" size={18} /></span>
      <p className="max-w-sm text-[13.5px] text-neutral-600">These rows are private to each shop, so they open one shop at a time. Each one you open is written in the audit log with your reason.</p>
      {shops.length ? shopPick : <p className="text-[13px] text-neutral-500">There are no shops yet.</p>}
    </div>
  );
  const canAdd = t.can.add && (!tenant || !!shop);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={typed} onChange={setTyped} placeholder="Search in these rows" />
        {shopPick}
        <Button variant="secondary" icon="filter" onClick={() => setDraft(d => [...d, { column: cols[0].name, op: "is", value: "" }])}>Filter</Button>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button variant="secondary" icon="arrowDown" loading={busy === "csv"} disabled={!data?.total} onClick={() => void download("csv")}>CSV</Button>
          <Button variant="secondary" icon="arrowDown" loading={busy === "json"} disabled={!data?.total} onClick={() => void download("json")}>JSON</Button>
          {t.can.add && <Button icon="plus" disabled={!canAdd} title={canAdd ? undefined : "Choose a shop first"} onClick={() => setOpen({ key: null, shop })}>Add</Button>}
        </div>
      </div>
      {draft.length > 0 && (
        <form className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3" onSubmit={e => { e.preventDefault(); apply(); }}>
          {draft.map((f, i) => {
            const set = (p: Partial<RowFilter>) => setDraft(d => d.map((x, j) => (j === i ? { ...x, ...p } : x))), c = t.columns.find(x => x.name === f.column), words = c?.kind === "bool" ? ["true", "false"] : c?.choices;
            return (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <select aria-label="Column" className={`${inputCls} flex-1 sm:max-w-[200px]`} value={f.column} onChange={e => set({ column: e.target.value, value: "" })}>{t.columns.filter(x => !x.secret).map(x => <option key={x.name}>{x.name}</option>)}</select>
                <select aria-label="How" className={inputCls} value={f.op} onChange={e => set({ op: e.target.value as RowFilter["op"] })}>{OPS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                {f.op !== "empty" && f.op !== "filled" && (words && f.op !== "contains"
                  ? <select aria-label="Value" className={`${inputCls} flex-1 sm:max-w-[240px]`} value={f.value} onChange={e => set({ value: e.target.value })}><option value="">Choose</option>{words.map(w => <option key={w} value={w}>{c?.kind === "bool" ? (w === "true" ? "Yes" : "No") : w}</option>)}</select>
                  : <input aria-label="Value" className={`${inputCls} flex-1 sm:max-w-[240px]`} value={f.value} onChange={e => set({ value: e.target.value })} placeholder={c?.kind === "money" ? "in paisa: 12500 is ৳125" : c?.kind === "time" || c?.kind === "date" ? "2026-12-31" : "value"} />)}
                <button type="button" aria-label="Remove this filter" className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100" onClick={() => { const rest = draft.filter((_, j) => j !== i); setDraft(rest); setFilters(rest.filter(x => filters.includes(x))); setPage(0); }}><Icon name="x" size={15} /></button>
              </div>
            );
          })}
          <div className="flex gap-2"><Button size="sm" type="submit">Use {draft.length === 1 ? "this filter" : "these filters"}</Button><Button size="sm" variant="ghost" type="button" onClick={() => { setDraft([]); setFilters([]); setPage(0); }}>Clear</Button></div>
        </form>
      )}
      {picked.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-black px-4 py-2.5 text-white">
          <span className="flex-1 text-[13px] font-semibold">{picked.length} selected</span>
          <Button size="sm" variant="brand" icon="trash" loading={busy === "delete"} onClick={() => void remove()}>Delete</Button>
          <button onClick={() => setPicked([])} className="px-2 text-[12.5px] font-semibold text-neutral-300 hover:text-white">Clear</button>
        </div>
      )}
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {!data && !error && <div className="flex h-40 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>}
      {data && !error && (data.rows.length === 0 ? <EmptyState icon="search" title={q || filters.length ? "Nothing found" : "No rows"} body={q || filters.length ? "Try another word or fewer filters." : "This table is empty here."} /> : (
        <div className={`overflow-x-auto rounded-2xl border border-neutral-200 bg-white ${loading ? "opacity-60" : ""}`}>
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50">
                {t.can.delete && <th className="w-10 py-3 pl-4"><input type="checkbox" aria-label="Select all on this page" className="h-4 w-4 accent-black" checked={picked.length === data.rows.length} onChange={e => setPicked(e.target.checked ? data.rows.map(idOf) : [])} /></th>}
                {cols.map(c => (
                  <th key={c.name} aria-sort={sort?.by === c.name ? (sort.desc ? "descending" : "ascending") : undefined} className="whitespace-nowrap px-4 py-0">
                    <button className="flex h-10 items-center gap-1 text-[11.5px] font-semibold text-neutral-600 hover:text-black" title={c.name} onClick={() => { setSort(s => (s?.by === c.name ? { by: c.name, desc: !s.desc } : { by: c.name, desc: false })); setPage(0); }}>
                      {plain(c.name)}{sort?.by === c.name && <Icon name={sort.desc ? "arrowDown" : "arrowUp"} size={12} />}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r, n) => {
                const id = idOf(r);
                return (
                  <tr key={r.key ? id : n} onClick={r.key ? () => setOpen({ key: r.key, shop: r.shop ?? scope }) : undefined} className={`border-b border-neutral-100 last:border-0 ${r.key ? "cursor-pointer hover:bg-neutral-50" : ""}`}>
                    {t.can.delete && <td className="py-2.5 pl-4" onClick={e => e.stopPropagation()}><input type="checkbox" aria-label="Select this row" className="h-4 w-4 accent-black" checked={picked.includes(id)} onChange={() => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))} /></td>}
                    {cols.map((c, i) => {
                      const v = r.cells[at.get(c.name)!];
                      const text = show(c, v);
                      return <td key={c.name} className={`max-w-[260px] truncate px-4 py-2.5 ${v === null || v === "" ? "text-neutral-400" : i === 0 ? "font-semibold text-black" : ""} ${c.kind === "json" || (c.kind === "uuid" && text.startsWith("…")) ? "font-mono text-[12px] text-neutral-600" : ""} ${c.kind === "number" || c.kind === "money" ? "tabular-nums" : ""}`}>{i === 0 && r.key ? <button className="max-w-full truncate text-left" onClick={e => { e.stopPropagation(); setOpen({ key: r.key, shop: r.shop ?? scope }); }}>{text}</button> : text}</td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
      {data && data.rows.length > 0 && !error && (
        <div className="flex items-center justify-between gap-3 text-[12.5px] text-neutral-600">
          <span>{count(page * PAGE_ROWS + 1)} to {count(page * PAGE_ROWS + data.rows.length)} of {data.total >= 10_000 ? "more than 10,000" : count(data.total)}</span>
          <div className="flex gap-2"><Button size="sm" variant="secondary" icon="chevronLeft" disabled={page === 0 || loading} onClick={() => setPage(p => p - 1)}>Back</Button><Button size="sm" variant="secondary" iconRight="chevronRight" disabled={!data.more || loading} onClick={() => setPage(p => p + 1)}>Next</Button></div>
        </div>
      )}
      <RowSheet t={t} open={open} shops={names} onClose={() => setOpen(null)} onSaved={() => { void load(); onChanged(); }} />
    </div>
  );
}
