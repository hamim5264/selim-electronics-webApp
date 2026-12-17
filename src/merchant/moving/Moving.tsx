// "Bring your old data": customers with their dues, suppliers, products and stock, from a list kept in Excel or written
// out of a paper khata. The file is read in this browser; the server checks every row and does the work.
import { useMemo, useRef, useState } from "react";
import { MAX_MOVING_ROWS, type MovingCheck, type MovingInput, type MovingView } from "@devengine/contracts/open-data";
import { guessColumns, MOVING_EXAMPLES, MOVING_FIELDS, problemText, readRows, type MovingKind } from "@devengine/core/moving";
import { errorText } from "../../data/shop/actions";
import { checkMoving, movings, startMoving } from "../../data/shop/ownData";
import { useShop, useShopTenant } from "../../data/shop/store";
import { useRemote } from "../../data/shop/useRemote";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { SegmentedControl, StatusBadge, type Tone } from "../../ui/Display";
import { Select } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { saveFile } from "../../workspace/export";
import { useCan } from "../access";
import { Card, Page, PlanNote, Textarea, branchLabel, useMerchantNav } from "../kit";
import { NoAccess } from "../settings";
import { History, Progress } from "./Imports";

export const KIND_TEXT: Record<MovingKind, { icon: string; en: string; bn: string; hintEn: string; hintBn: string }> = {
  customers: { icon: "customers", en: "Customers and dues", bn: "গ্রাহক ও বাকি", hintEn: "Their dues open their khata here", hintBn: "বাকি দিয়ে এখানে তাঁদের খাতা শুরু হবে" },
  suppliers: { icon: "suppliers", en: "Suppliers", bn: "সাপ্লায়ার", hintEn: "With what you still owe them", hintBn: "তাঁদের কাছে আপনার দেনাসহ" },
  products: { icon: "products", en: "Products", bn: "পণ্য", hintEn: "New ones, or new prices for the ones you have", hintBn: "নতুন পণ্য, বা আগের পণ্যের নতুন দাম" },
  stock: { icon: "inventory", en: "Stock count", bn: "স্টকের হিসাব", hintEn: "How many you have, and what they cost", hintBn: "কয়টি আছে ও কেনা দাম কত" },
};
const NEED = { customers: "customers.create", suppliers: "suppliers.create", products: "products.create", stock: "stock.adjust" } as const;
const KINDS = Object.keys(KIND_TEXT) as MovingKind[];
type Picked = { name: string; first: number; header: string[]; body: string[][]; sheets: { name: string; rows: string[][] }[]; sheet: number };

/** Lists often have a title above the headings: the headings are the row most columns are recognised in. */
function cut(kind: MovingKind, name: string, sheets: Picked["sheets"], sheet: number): Picked {
  const rows = sheets[sheet].rows, hits = rows.slice(0, 15).map(r => Object.values(guessColumns(kind, r)).filter(i => i >= 0).length), at = Math.max(0, hits.indexOf(Math.max(...hits)));
  return { name, first: at + 2, header: rows[at], body: rows.slice(at + 1), sheets, sheet };
}

export default function Moving({ sub }: { sub: string[] }) {
  const { tr } = useLocale();
  const { go } = useMerchantNav();
  const can = useCan(), t = useShopTenant(), full = useEntitlement().effective.mode === "full";
  const kinds = KINDS.filter(k => can(NEED[k]));
  const history = useRemote(can("catalog.bulk_import") && kinds.length ? t.id : null, () => movings(t));
  const [now, setNow] = useState<MovingView | null>(null);
  const kind = kinds.find(k => k === sub[0]);
  const title = tr("Bring your old data", "পুরোনো ডেটা আনুন");
  if (!can("catalog.bulk_import")) return <Page title={title}><UpgradeCard feature="catalog.bulk_import" onUpgrade={() => go("billing")} /></Page>;
  if (!kinds.length) return <NoAccess />;
  const done = (v: MovingView) => { setNow(v); void history.reload(); };
  if (now) return (
    <Page title={title} back={{ label: title, to: "moving" }} wide={false}>
      <Progress key={now.id} start={now} onDone={() => void history.reload()} onAgain={() => setNow(null)} />
    </Page>
  );
  if (kind) return <Importer key={kind} kind={kind} onStarted={done} />;
  return (
    <Page title={title} subtitle={tr("From another program, an Excel list or a paper khata. Every import can be taken back while nothing in it has been used.", "অন্য সফটওয়্যার, Excel তালিকা বা কাগজের খাতা থেকে। কিছু ব্যবহার না হওয়া পর্যন্ত পুরো ইমপোর্ট ফেরানো যায়।")}>
      {!full && <PlanNote>{tr("The shop is read-only now, so nothing can be added.", "দোকান এখন শুধু দেখার জন্য, তাই কিছু যোগ করা যাবে না।")}</PlanNote>}
      <div className="grid gap-3 sm:grid-cols-2">
        {kinds.map(k => (
          <button key={k} disabled={!full} onClick={() => go(`moving/${k}`)} className="flex min-h-[76px] items-center gap-3.5 rounded-2xl border border-neutral-200 bg-white p-4 text-left transition-colors hover:border-black disabled:opacity-50">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-black text-brand"><Icon name={KIND_TEXT[k].icon} size={18} /></span>
            <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-bold text-black">{tr(KIND_TEXT[k].en, KIND_TEXT[k].bn)}</span><span className="block text-[12.5px] text-neutral-500">{tr(KIND_TEXT[k].hintEn, KIND_TEXT[k].hintBn)}</span></span>
            <Icon name="chevronRight" size={16} className="text-neutral-400" />
          </button>
        ))}
      </div>
      <p className="text-[12.5px] text-neutral-500">{tr("Bring customers and suppliers in any order. Bring products before their stock.", "গ্রাহক ও সাপ্লায়ার যেকোনো সময় আনুন। স্টকের আগে পণ্য আনুন।")}</p>
      <History list={history} onOpen={setNow} />
    </Page>
  );
}

const WILL: Record<string, { tone: Tone; en: string; bn: string }> = {
  create: { tone: "brand", en: "New", bn: "নতুন" }, update: { tone: "success", en: "Update", bn: "বদলাবে" }, skip: { tone: "neutral", en: "Skip", bn: "বাদ" }, fail: { tone: "danger", en: "Can't", bn: "হবে না" },
};

function Importer({ kind, onStarted }: { kind: MovingKind; onStarted: (v: MovingView) => void }) {
  const { tr, bn, num, money } = useLocale();
  const t = useShopTenant(), toast = useToast(), can = useCan();
  const { activeBranch, branches } = useMerchantNav();
  const vatInside = useShop(d => d.settings.vat.pricesIncludeVat);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<Picked | null>(null), [map, setMap] = useState<Record<string, number>>({}), [paste, setPaste] = useState("");
  const [branchId, setBranch] = useState(activeBranch.id), [onExisting, setExisting] = useState<"skip" | "update">("skip"), [stockMode, setMode] = useState<"set" | "add">("set");
  const [answer, setAnswer] = useState<{ input: MovingInput; check: MovingCheck } | null>(null), [bad, setBad] = useState(false), [busy, setBusy] = useState(false);
  const fields = MOVING_FIELDS[kind], text = KIND_TEXT[kind], back = { label: tr("Bring your old data", "পুরোনো ডেটা আনুন"), to: "moving" };
  const rows = useMemo(() => (file ? readRows(kind, file.body, map, file.first) : []), [kind, file, map]);
  const verdicts = useMemo(() => new Map(answer?.check.rows.map(r => [r.line, r])), [answer]);

  const take = (p: Picked) => {
    if (!p.body.length) return toast(tr("The file needs a row of headings and at least one row below it.", "ফাইলে কলামের নামের একটি সারি ও তার নিচে অন্তত একটি সারি লাগবে।"), "error");
    if (p.body.length > MAX_MOVING_ROWS) return toast(tr("At most 5,000 rows at a time. Split the list in parts.", "একবারে সর্বোচ্চ ৫,০০০ সারি। তালিকা ভাগ করে আনুন।"), "error");
    setFile(p); setMap(guessColumns(kind, p.header)); setAnswer(null);
  };
  const open = async (f?: File) => {
    if (!f || busy) return;
    setBusy(true);
    try {
      const m = await import("../../workspace/sheets");
      try { take(cut(kind, f.name, await m.readTables(f), 0)); } catch (e) { toast(m.fileProblem(e, bn), "error"); }
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  const example = async (lang: "en" | "bn") => {
    const [head, ...body] = MOVING_EXAMPLES[kind][lang], { xlsxBlob } = await import("../../workspace/sheets");
    saveFile(`${kind}-example.xlsx`, xlsxBlob([{ name: kind, columns: head.map(header => ({ header, width: 20 })), rows: body }]));
  };
  const missing = fields.filter(f => f.required && (map[f.key] ?? -1) < 0);
  const check = async () => {
    const good = rows.flatMap(r => (r.row ? [r.row] : []));
    if (!good.length) return toast(tr("No row can be brought in. Look at the columns again.", "একটি সারিও আনা যাচ্ছে না। কলামগুলো আবার দেখুন।"), "error");
    // a new id for every check: sending the same one twice is the same import
    const ask = { id: crypto.randomUUID(), kind, fileName: file!.name.slice(0, 200), branchId: kind === "products" || kind === "stock" ? branchId : null, onExisting, stockMode, priceIncludesVat: vatInside, rows: good } as MovingInput;
    setBusy(true);
    try { setAnswer({ input: ask, check: await checkMoving(t, ask) }); setBad(false); } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  const start = async () => {
    setBusy(true);
    try { onStarted(await startMoving(t, answer!.input)); } catch (e) { toast(errorText(e), "error"); setBusy(false); }
  };

  if (!file) return (
    <Page title={tr(text.en, text.bn)} subtitle={tr(text.hintEn, text.hintBn)} back={back} wide={false}>
      <Card title={tr("Choose your file", "ফাইল বাছুন")}>
        <button type="button" disabled={busy} onClick={() => input.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void open(e.dataTransfer.files[0]); }}
          className="flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-neutral-300 px-4 py-10 text-center hover:border-black">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-black text-brand"><Icon name="upload" size={18} /></span>
          <span className="text-[14px] font-semibold text-black">{busy ? tr("Reading the file…", "ফাইল পড়া হচ্ছে…") : tr("Choose a file or drop it here", "ফাইল বেছে নিন বা এখানে ছাড়ুন")}</span>
          <span className="text-[12.5px] text-neutral-500">{tr("Excel (.xlsx) or CSV, up to 5,000 rows. Bangla or English.", "Excel (.xlsx) বা CSV, সর্বোচ্চ ৫,০০০ সারি। বাংলা বা ইংরেজি।")}</span>
        </button>
        <input ref={input} type="file" accept=".xlsx,.csv,.txt,text/csv,text/plain" className="hidden" onChange={e => { void open(e.target.files?.[0]); e.target.value = ""; }} />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-neutral-600">{tr("No list yet? Fill in our example:", "তালিকা নেই? আমাদের নমুনা পূরণ করুন:")}</span>
          <Button size="sm" variant="secondary" icon="arrowDown" onClick={() => void example("bn")}>বাংলা</Button>
          <Button size="sm" variant="secondary" icon="arrowDown" onClick={() => void example("en")}>English</Button>
        </div>
      </Card>
      <Card title={tr("Or paste from Excel", "বা Excel থেকে পেস্ট করুন")}>
        <Textarea label={tr("The first line holds the headings", "প্রথম লাইনে কলামের নাম")} rows={5} value={paste} onChange={setPaste} placeholder={MOVING_EXAMPLES[kind][bn ? "bn" : "en"].map(r => r.join(", ")).join("\n")} />
        <div className="mt-3 flex justify-end"><Button disabled={!paste.trim() || busy} onClick={() => void open(new File([paste], tr("Pasted rows", "পেস্ট করা সারি")))}>{tr("Continue", "এগিয়ে যান")}</Button></div>
      </Card>
    </Page>
  );

  if (!answer) return (
    <Page title={tr("Match your columns", "কলাম মেলান")} subtitle={`${file.name} · ${num(file.body.length)} ${tr("rows", "সারি")}`} back={back} wide={false}>
      <Card>
        {file.sheets.length > 1 && <div className="mb-4"><Select label={tr("Sheet", "শিট")} value={String(file.sheet)} onChange={v => take(cut(kind, file.name, file.sheets, Number(v)))} options={file.sheets.map((s, i) => ({ value: String(i), label: s.name }))} /></div>}
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {fields.map(f => {
            const at = map[f.key] ?? -1, lacks = f.required && at < 0;
            return (
              <label key={f.key} className="flex min-w-0 items-center gap-3">
                <span className="w-28 shrink-0 text-[13px] font-semibold">{tr(f.en, f.bn)}{f.required && <span className="text-red-600"> *</span>}</span>
                <select value={at} onChange={e => setMap(m => ({ ...m, [f.key]: Number(e.target.value) }))} className={`h-11 min-w-0 flex-1 rounded-xl border bg-white px-2 text-[13px] ${lacks ? "border-red-300" : "border-neutral-200"}`}>
                  <option value={-1}>{tr("Not in my file", "আমার ফাইলে নেই")}</option>
                  {file.header.map((h, i) => <option key={i} value={i}>{(h || `${tr("Column", "কলাম")} ${num(i + 1)}`).slice(0, 40)}{file.body[0]?.[i] ? ` (${file.body[0][i].slice(0, 18)})` : ""}</option>)}
                </select>
              </label>
            );
          })}
        </div>
      </Card>
      <Card title={tr("How to bring them in", "কীভাবে আনবেন")}>
        <div className="space-y-4">
          {(kind === "products" || kind === "stock") && branches.length > 1 && <Select label={tr("The stock is in", "স্টক আছে")} value={branchId} onChange={setBranch} options={branches.map(b => ({ value: b.id, label: branchLabel(b, bn) }))} />}
          {kind !== "stock" && (
            <div className="space-y-1.5">
              <p className="text-[12.5px] font-semibold text-neutral-800">{kind === "products" ? tr("Products you already have (same SKU or barcode)", "আগে থেকে থাকা পণ্য (একই SKU বা বারকোড)") : tr("People you already have (same phone)", "আগে থেকে থাকা মানুষ (একই মোবাইল)")}</p>
              <SegmentedControl value={onExisting} onChange={setExisting} options={[{ value: "skip", label: tr("Leave them", "যেমন আছে থাক") }, { value: "update", label: kind === "products" ? tr("Update them", "নতুন তথ্য বসান") : tr("Fill what's empty", "খালি ঘর পূরণ করুন") }]} />
            </div>
          )}
          {(kind === "stock" || (kind === "products" && (map.qty ?? -1) >= 0)) && (
            <div className="space-y-1.5">
              <p className="text-[12.5px] font-semibold text-neutral-800">{tr("The quantity in the file", "ফাইলের পরিমাণ")}</p>
              <SegmentedControl value={stockMode} onChange={setMode} options={[{ value: "set", label: tr("Is what I have now", "এখন হাতে যা আছে") }, { value: "add", label: tr("Comes on top", "আগেরটির সাথে যোগ") }]} />
            </div>
          )}
          {kind === "customers" && !can("khata.core") && (map.due ?? -1) >= 0 && <PlanNote>{tr("Dues need the khata, which your plan doesn't have.", "বাকির জন্য খাতা লাগে, যা আপনার প্ল্যানে নেই।")}</PlanNote>}
        </div>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" onClick={() => setFile(null)}>{tr("Another file", "অন্য ফাইল")}</Button>
        <Button loading={busy} disabled={missing.length > 0} onClick={() => void check()}>{missing.length ? tr(`Choose: ${missing.map(f => f.en).join(", ")}`, `বেছে নিন: ${missing.map(f => f.bn).join(", ")}`) : tr("Check the rows", "সারি যাচাই করুন")}</Button>
      </div>
    </Page>
  );

  const { counts } = answer.check, unread = rows.filter(r => !r.row).length, ready = counts.create + counts.update;
  const shown = rows.map(r => ({ ...r, v: verdicts.get(r.line) })).filter(r => !bad || !r.row || r.v?.will === "fail");
  const figure = (r: (typeof rows)[number]): string => {
    const x = r.row as { due?: number; payable?: number; price?: number; qty?: number } | null;
    return !x ? "" : kind === "customers" ? (x.due ? money(x.due) : "") : kind === "suppliers" ? (x.payable ? money(x.payable) : "") : [x.price !== undefined ? money(x.price) : "", x.qty !== undefined ? `× ${num(x.qty)}` : ""].filter(Boolean).join(" ");
  };
  const total = (answer.input.rows as { due?: number; payable?: number; line: number }[]).filter(r => ["create", "update"].includes(verdicts.get(r.line)?.will ?? "") && !verdicts.get(r.line)?.problem).reduce((a, r) => a + (r.due ?? r.payable ?? 0), 0);
  return (
    <Page title={tr("Look before you bring them in", "আনার আগে দেখে নিন")} subtitle={file.name} back={back}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {([["New", "নতুন", counts.create], ["Will change", "বদলাবে", counts.update], ["Left as they are", "যেমন আছে থাকবে", counts.skip], ["Can't be brought in", "আনা যাবে না", counts.fail + unread]] as const).map(([en, b, n], i) => (
          <div key={en} className="rounded-2xl border border-neutral-200 bg-white p-3 sm:p-4"><div className="text-[12px] text-neutral-500">{tr(en, b)}</div><div className={`text-[20px] font-bold tabular-nums sm:text-[24px] ${i === 3 && n ? "text-red-600" : ""}`}>{num(n)}</div></div>
        ))}
      </div>
      {total !== 0 && <p className="text-[13.5px] text-neutral-700">{kind === "customers" ? tr("Dues that will be added:", "যে বাকি যোগ হবে:") : tr("What you owe, to be added:", "যে দেনা যোগ হবে:")} <b className="text-black">{money(total)}</b></p>}
      <Card title={tr("Rows", "সারি")} pad={false} actions={counts.fail + unread > 0 && <button onClick={() => setBad(v => !v)} className="min-h-9 text-[12.5px] font-semibold text-black underline">{bad ? tr("Show all", "সব দেখুন") : tr("Only problems", "শুধু সমস্যা")}</button>}>
        <ul className="max-h-[52dvh] divide-y divide-neutral-100 overflow-y-auto">
          {shown.slice(0, 500).map(r => {
            const w = WILL[r.row ? r.v?.will ?? "fail" : "fail"], problems = r.row ? (r.v?.problem ? [r.v.problem] : []) : r.problems;
            return (
              <li key={r.line} className="flex items-start gap-3 px-4 py-2.5 text-[13px]">
                <span className="w-9 shrink-0 pt-0.5 text-[11.5px] tabular-nums text-neutral-400">{num(r.line)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-black">{r.title || tr("(empty)", "(খালি)")}</span>
                  {problems.map(p => <span key={p.code + (p.v ?? "")} className={`block text-[12px] ${w.tone === "danger" ? "font-medium text-red-700" : "text-neutral-500"}`}>{problemText(p, bn)}</span>)}
                </span>
                <span className="shrink-0 text-right font-semibold tabular-nums">{figure(r)}</span>
                <span className="shrink-0"><StatusBadge tone={w.tone}>{tr(w.en, w.bn)}</StatusBadge></span>
              </li>
            );
          })}
          {shown.length > 500 && <li className="px-4 py-2.5 text-center text-[12px] text-neutral-500">{tr("Only the first 500 rows are listed here.", "এখানে শুধু প্রথম ৫০০ সারি।")}</li>}
          {!shown.length && <li className="px-4 py-6 text-center text-[13px] text-neutral-500">{tr("No problems.", "কোনো সমস্যা নেই।")}</li>}
        </ul>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" onClick={() => setAnswer(null)}>{tr("Back", "পেছনে")}</Button>
        <Button icon="check" loading={busy} disabled={!ready} onClick={() => void start()}>{tr(`Bring in ${num(ready)} rows`, `${num(ready)} সারি আনুন`)}</Button>
      </div>
    </Page>
  );
}
