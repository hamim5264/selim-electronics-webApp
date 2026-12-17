// What was brought in before, how far a running one is, and taking one back.
import { useEffect, useRef, useState } from "react";
import type { MovingView } from "@devengine/contracts/open-data";
import { problemText } from "@devengine/core/moving";
import { errorText } from "../../data/shop/actions";
import { refreshAfter, reloadShop } from "../../data/shop/connected";
import { movingOne, undoMoving } from "../../data/shop/ownData";
import { useShopTenant } from "../../data/shop/store";
import type { Remote } from "../../data/shop/useRemote";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { StatusBadge, type Tone } from "../../ui/Display";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { downloadCsv } from "../../workspace/export";
import { Card, useMerchantNav, useWritable } from "../kit";
import { KIND_TEXT } from "./Moving";

const STATUS: Record<MovingView["status"], { tone: Tone; en: string; bn: string }> = {
  queued: { tone: "brand", en: "Waiting", bn: "অপেক্ষায়" }, running: { tone: "brand", en: "Being brought in", bn: "আনা হচ্ছে" }, done: { tone: "success", en: "Done", bn: "শেষ" }, failed: { tone: "danger", en: "Stopped", bn: "থেমে গেছে" },
  undoing: { tone: "brand", en: "Being taken back", bn: "ফেরানো হচ্ছে" }, undone: { tone: "neutral", en: "Taken back", bn: "ফেরানো হয়েছে" },
};
const working = (v: MovingView) => ["queued", "running", "undoing"].includes(v.status);

export function Progress({ start, onDone, onAgain }: { start: MovingView; onDone: () => void; onAgain: () => void }) {
  const { tr, bn, num, date } = useLocale();
  const t = useShopTenant(), toast = useToast(), confirm = useConfirm(), full = useWritable(), { go } = useMerchantNav();
  const [v, setV] = useState(start), [busy, setBusy] = useState(false), [lost, setLost] = useState("");
  const on = working(v), done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!on) return;
    let stop = false, id = 0;
    const look = async () => {
      try {
        const next = await movingOne(t, v.id);
        if (stop) return;
        setV(next); setLost("");
        if (!working(next)) { void reloadShop(t).catch(() => refreshAfter(t, ["products"])); return done.current(); }
      } catch (e) { if (!stop) setLost(errorText(e)); }
      if (!stop) id = window.setTimeout(() => void look(), 1500);
    };
    id = window.setTimeout(() => void look(), 800);
    return () => { stop = true; clearTimeout(id); };
  }, [on, t, v.id]);
  const undo = async () => {
    if (!(await confirm({ title: tr("Take this import back?", "ইমপোর্টটি ফেরাবেন?"), body: tr("Everything it added goes away, and what it changed goes back. It isn't possible once something was sold, paid or changed.", "যা যোগ হয়েছে তা মুছে যাবে, যা বদলেছে তা আগের মতো হবে। বিক্রি, পরিশোধ বা বদলের পরে আর ফেরানো যায় না।"), tone: "danger", confirmLabel: tr("Take it back", "ফেরান") }))) return;
    setBusy(true);
    try { setV(await undoMoving(t, v.id)); } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  const s = STATUS[v.status], pct = v.total ? Math.min(100, Math.round((v.processed / v.total) * 100)) : 0;
  return (
    <Card title={tr(KIND_TEXT[v.kind].en, KIND_TEXT[v.kind].bn)} subtitle={[v.fileName, date(v.createdAt, true), v.by].filter(Boolean).join(" · ")} actions={<StatusBadge tone={s.tone}>{tr(s.en, s.bn)}</StatusBadge>}>
      {on && (
        <div role="status" className="mb-4">
          <div className="h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.max(3, pct)}%` }} /></div>
          <p className="mt-2 text-[12.5px] text-neutral-500">{lost || tr("You can leave this page; the work goes on.", "এই পেজ ছেড়ে গেলেও কাজ চলবে।")}</p>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {([["New", "নতুন", v.created], ["Changed", "বদলেছে", v.updated], ["Left as they were", "আগের মতো আছে", v.skipped], ["Not brought in", "আনা যায়নি", v.failed]] as const).map(([en, b, n]) => (
          <div key={en}><dt className="text-[12px] text-neutral-500">{tr(en, b)}</dt><dd className="text-[20px] font-bold tabular-nums text-black">{num(n)}</dd></div>
        ))}
      </dl>
      {v.problems.length > 0 && (
        <div className="mt-4 border-t border-neutral-100 pt-3">
          <div className="mb-1 flex items-center justify-between gap-2"><h3 className="text-[13px] font-bold text-black">{tr("Rows to look at", "যে সারিগুলো দেখবেন")}</h3>
            <Button size="sm" variant="ghost" icon="arrowDown" onClick={() => downloadCsv("rows-to-look-at.csv", [[tr("Row", "সারি"), tr("Why", "কারণ")], ...v.problems.map(p => [p.line, problemText(p.problem, bn)])])}>{tr("Save the list", "তালিকা নামান")}</Button></div>
          <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto text-[13px]">{v.problems.map(p => <li key={p.line} className="flex gap-3 py-1.5"><span className="w-10 shrink-0 tabular-nums text-neutral-400">{num(p.line)}</span><span className="min-w-0 text-neutral-700">{problemText(p.problem, bn)}</span></li>)}</ul>
        </div>
      )}
      {!on && (
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {v.canUndo && full && <Button variant="ghost" icon="undo" loading={busy} onClick={() => void undo()}>{tr("Take it back", "ফেরান")}</Button>}
          <Button variant="secondary" onClick={onAgain}>{tr("Back to the list", "তালিকায় ফিরুন")}</Button>
          <Button onClick={() => go(v.kind === "stock" ? "inventory" : v.kind)}>{tr("See them", "দেখুন")}</Button>
        </div>
      )}
    </Card>
  );
}

export function History({ list, onOpen }: { list: Remote<MovingView[]>; onOpen: (v: MovingView) => void }) {
  const { tr, num, date } = useLocale();
  return (
    <Card title={tr("Brought in so far", "এ পর্যন্ত যা আনা হয়েছে")} pad={false}>
      {list.error && !list.data ? <div className="p-4"><ErrorState message={list.error} onRetry={() => void list.reload()} /></div>
        : !list.data ? <div className="p-4"><Skeleton className="h-14 w-full" /></div>
        : !list.data.length ? <div className="p-4"><EmptyState icon="upload" title={tr("Nothing yet", "এখনো কিছু নেই")} /></div>
        : (
          <ul className="divide-y divide-neutral-100">
            {list.data.map(v => {
              const s = STATUS[v.status];
              return (
                <li key={v.id}>
                  <button onClick={() => onOpen(v)} className="flex min-h-[56px] w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left hover:bg-neutral-50">
                    <span className="min-w-0 flex-1 basis-44"><span className="block truncate text-[13.5px] font-semibold text-black">{tr(KIND_TEXT[v.kind].en, KIND_TEXT[v.kind].bn)}</span><span className="block truncate text-[12px] text-neutral-500">{[date(v.createdAt), v.fileName, v.by].filter(Boolean).join(" · ")}</span></span>
                    <span className="text-[12.5px] tabular-nums text-neutral-600">{num(v.created + v.updated)} / {num(v.total)}</span>
                    <StatusBadge tone={s.tone}>{tr(s.en, s.bn)}</StatusBadge>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
    </Card>
  );
}
