// Settings → Problems (API mode): what went wrong on the server, in background jobs and on people's screens.
import { useCallback, useEffect, useState } from "react";
import type { ProblemList, ProblemView } from "@devengine/contracts/problems";
import { api } from "../../api/client";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { EmptyState, ErrorState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { loadPlatformState } from "../connected/platformState";
import { Card, KV, relTime, useCan, useWs } from "../kit";
import { errorText } from "../wsData";

const SOURCE: Record<ProblemView["source"], { label: string; icon: string }> = {
  server: { label: "Server", icon: "alertCircle" }, job: { label: "Background job", icon: "clock" }, screen: { label: "Screen", icon: "phone" },
};
const JOB: Record<string, string> = {
  "billing.run": "Bills and reminders to shops", "billing.payments": "Checking online payments of bills", "messages.sweep": "Messages to applicants and owners", "shops.activity": "Counting how much shops use", "shops.care": "Clearing old data", "shops.erase": "Deleting a closed shop",
  "image.process": "Preparing a photo", "products.import": "Importing products", "export.build": "Making an export", "shop.export": "Copying a shop's data", "ledgers.verify": "Nightly check of stock and balances", "files.sweep": "Removing unused files", "exports.sweep": "Removing old exports",
  "khata.remind": "Khata reminders", "messages.dispatch": "Sending waiting SMS", "notify.scan": "Looking for alerts", "rewards.expire": "Expiring points", "usage.month": "Starting a new month of use", "courier.poll": "Asking couriers for news", "hooks.sweep": "News from couriers",
  "orders.autocancel": "Cancelling unconfirmed orders", "payments.expire": "Closing unpaid online payments", "domains.verify": "Checking shops' domains", "domains.nightly": "Checking shops' domains", "stores.sweep": "Tidying shops' websites", "idempotency-purge": "Removing old request keys", heartbeat: "Sign of life",
};
const placeOf = (p: ProblemView) => (p.source === "job" ? JOB[p.place] ?? (p.place.startsWith("notice.send") ? "Sending a notification" : p.place) : p.place);
const asText = (p: ProblemView) =>
  [`${SOURCE[p.source].label}: ${p.place}`, p.message, `Times: ${p.times}`, `First: ${p.firstAt}`, `Last: ${p.lastAt}`, `Version: ${p.version}`, p.requestId && `Request: ${p.requestId}`, p.stack && `\n${p.stack}`].filter(Boolean).join("\n");

export default function Problems() {
  const { date, num } = useLocale(), can = useCan(), toast = useToast(), confirm = useConfirm(), { go } = useWs();
  const [data, setData] = useState<ProblemList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"open" | "fixed">("open");
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<ProblemList>("GET", "/platform/problems", undefined, "platform").then(d => { setData(d); setError(null); }, e => setError(errorText(e))), []);
  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 30_000);
    return () => clearInterval(id);
  }, [load]);
  if (!data) return error ? <ErrorState message={error} onRetry={() => void load()} /> : <div className="flex h-40 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>;

  const rows = data.items.filter(p => (view === "open") === !p.fixedAt), p = data.items.find(x => x.id === picked), now = new Date(), edit = can("settings.edit");
  const mark = async (ids: string[], fixed: boolean) => {
    setBusy(true);
    try {
      await api("POST", "/platform/problems/fixed", { ids, fixed }, "platform");
      setPicked(null);
      toast(fixed ? "Marked as fixed. It comes back here if it happens again." : "Opened again");
      await Promise.all([load(), loadPlatformState()]);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="max-w-5xl space-y-4">
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-[13px] font-medium text-red-900">{error} This is the last list.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {(["open", "fixed"] as const).map(v => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`h-10 rounded-full px-4 text-[13px] font-semibold ${view === v ? "bg-black text-white" : "border border-neutral-200 bg-white text-neutral-700"}`}>{v === "open" ? `To look at (${num(data.open)})` : "Fixed"}</button>)}
        {view === "open" && rows.length > 1 && edit && <Button className="ml-auto" size="sm" variant="secondary" loading={busy} onClick={async () => { if (await confirm({ title: `Mark ${rows.length} problems as fixed?`, body: "Use this after an update of the server. One that happens again comes back by itself.", confirmLabel: "Mark as fixed" })) void mark(rows.map(r => r.id), true); }}>Mark all as fixed</Button>}
      </div>
      <Card pad={false}>
        {rows.length === 0 ? <div className="p-4"><EmptyState icon={view === "open" ? "checkCircle" : "clock"} title={view === "open" ? "No problems" : "Nothing here yet"} body={view === "open" ? "Server errors, failed background jobs and screens that crash are listed here by themselves." : "What you mark as fixed moves here. After 90 days without happening again it is removed."} /></div> : (
          <ul className="divide-y divide-neutral-100">
            {rows.map(r => (
              <li key={r.id}>
                <button onClick={() => setPicked(r.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-neutral-50 sm:px-5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700"><Icon name={SOURCE[r.source].icon} size={14} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[13px] font-semibold text-black">{placeOf(r)}</span>
                    <span className="block truncate text-[12.5px] text-neutral-600">{r.message}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-2 text-[11.5px] text-neutral-500"><span>{SOURCE[r.source].label}</span><span>{r.times === 1 ? "once" : `${num(r.times)} times`}</span><span>last {relTime(r.lastAt, now)}</span>{r.shop && <span className="truncate">{r.shop.name}</span>}</span>
                  </span>
                  {r.cameBack && !r.fixedAt && <StatusBadge tone="warning">came back</StatusBadge>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-[12px] text-neutral-500">Phone numbers and emails are taken out before a problem is saved. What your team and the shops did is in the <button className="font-semibold text-black underline" onClick={() => go("/audit")}>audit log</button>.</p>

      <Sheet open={!!p} onClose={() => setPicked(null)} title={p ? placeOf(p) : ""} footer={p && (
        <div className="flex gap-2">
          <Button className="flex-1" variant="secondary" onClick={() => { navigator.clipboard.writeText(asText(p)).then(() => toast("Copied. Send it to your developer."), () => toast("Couldn't copy", "error")); }}>Copy for the developer</Button>
          {edit && <Button className="flex-1" loading={busy} onClick={() => void mark([p.id], !p.fixedAt)}>{p.fixedAt ? "Open again" : "Mark as fixed"}</Button>}
        </div>
      )}>
        {p && (
          <div className="space-y-4">
            <p className="break-words rounded-xl bg-neutral-100 p-3 text-[13px] font-medium text-black">{p.message}</p>
            <div className="divide-y divide-neutral-100">
              <KV k="Where" v={`${SOURCE[p.source].label}: ${p.place}`} />
              <KV k="Happened" v={p.times === 1 ? "once" : `${num(p.times)} times`} />
              <KV k="First" v={date(p.firstAt, true)} />
              <KV k="Last" v={date(p.lastAt, true)} />
              {p.shop && <KV k="Last shop" v={<button className="font-semibold underline" onClick={() => go(`/shops/${p.shop!.id}`)}>{p.shop.name}</button>} />}
              <KV k="Version" v={p.version} />
              {p.requestId && <KV k="Request" v={<span className="break-all font-mono text-[11.5px]">{p.requestId}</span>} />}
              {p.fixedAt && <KV k="Fixed" v={`${date(p.fixedAt, true)}, ${p.fixedBy}`} />}
            </div>
            {p.stack && <details><summary className="cursor-pointer text-[13px] font-semibold">Place in the code</summary><pre className="mt-2 max-h-72 overflow-auto rounded-xl bg-[#0a0a0a] p-3 font-mono text-[11.5px] leading-relaxed text-neutral-200">{p.stack}</pre></details>}
          </div>
        )}
      </Sheet>
    </div>
  );
}
