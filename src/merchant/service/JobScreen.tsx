// One job: where it is, what was used, what it costs, and everything that was written down.
import { useState } from "react";
import type { JobDetail, JobEventView } from "@devengine/contracts/service";
import type { MessageDone } from "@devengine/contracts/khata";
import { OPEN_STATUS, jobCharges, jobOpen, type ClaimResult, type JobStatus } from "@devengine/core/service";
import { refreshAfter, shopApi } from "../../data/shop/connected";
import { postOnce } from "../../data/shop/once";
import { useServerRecord } from "../../data/shop/serverList";
import { useSaving } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import { usePrivateImage } from "../../data/shop/useMoney";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm, usePrompt } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan, useRoleAllows } from "../access";
import { photoToDataUrl } from "../customers/EntrySheet";
import { WARRANTY } from "../inventory/SerialSheet";
import { Card, KV, Page, branchLabel, useMerchantNav } from "../kit";
import { useTell } from "../money/useTell";
import { AddPart, ClaimResultDialog, Deliver, EditJob, TakeAdvance } from "./JobDialogs";
import { JobBadge, KIND, RESULT, STATUS, localPhone } from "./shared";
import { printSlip } from "./slips";

const EVENT: Record<JobEventView["kind"], [string, string]> = {
  created: ["Taken in", "জমা নেওয়া"], status: ["Moved to", "অবস্থা"], note: ["Note", "নোট"], changed: ["Details changed", "তথ্য বদলেছে"], part_added: ["Part used", "পার্টস লাগানো"], part_removed: ["Part taken off", "পার্টস খোলা"],
  photo: ["Photo", "ছবি"], advance: ["Advance", "অগ্রিম"], result: ["Result", "ফলাফল"], told: ["Customer told", "গ্রাহককে জানানো"], delivered: ["Handed over", "হস্তান্তর"], cancelled: ["Cancelled", "বাতিল"],
};

export default function JobScreen({ id }: { id: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const { go, branchOf } = useMerchantNav();
  const { can: plan } = useEntitlement();
  const allows = useRoleAllows(), can = useCan(), t = useShopTenant(), toast = useToast(), confirm = useConfirm(), prompt = usePrompt(), tell = useTell();
  const settings = useShop(d => d.settings);
  const { data: j, error, reload, show } = useServerRecord<JobDetail>(`/service/jobs/${id}`);
  const [busy, saving] = useSaving();
  const [dialog, setDialog] = useState<null | "edit" | "part" | "result" | "advance" | "deliver">(null), [note, setNote] = useState("");
  const back = { label: tr("Service and warranty", "সার্ভিস ও ওয়ারেন্টি"), to: "service" };
  if (!j) return <Page title={tr("Job", "কাজ")} back={back}>{error ? <ErrorState message={error} onRetry={reload} /> : <div className="space-y-3" role="status" aria-label={tr("Loading", "লোড হচ্ছে")}><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>}</Page>;

  const open = jobOpen(j.status), edits = open && can("service.edit", { write: true }), branch = branchLabel(branchOf(j.branchId), bn);
  const total = jobCharges(j.parts, j.serviceCharge), needsResult = j.kind === "claim" && !j.result && j.status !== "not_repairable";
  const path = `/service/jobs/${j.id}`, done = j.status === "ready" || j.status === "not_repairable";
  const act = (fn: () => Promise<JobDetail>, msg?: string) => void saving(async () => { show(await fn()); if (msg) toast(msg); });
  const move = (to: string) => act(() => shopApi<JobDetail>(t, "POST", `${path}/move`, { to }));
  const addNote = () => void saving(async () => { show(await shopApi<JobDetail>(t, "POST", `${path}/notes`, { note: note.trim() })); setNote(""); });
  const message = (channel: "sms" | "whatsapp") => void saving(async () => { await tell(channel, j.phone, () => postOnce<MessageDone>(t, `${path}/tell`, { channel })); reload(); });
  const removePart = async (partId: string, name: string) => {
    if (!(await confirm({ title: tr("Take {n} off?", "{n} খুলে ফেলবেন?", { n: name }), body: tr("It goes back to stock.", "এটি স্টকে ফেরত যাবে।"), confirmLabel: tr("Take off", "খুলুন") }))) return;
    act(async () => { const v = await postOnce<JobDetail>(t, `${path}/parts/${partId}/remove`, {}); void refreshAfter(t, ["stock"]); return v; });
  };
  const cancel = async () => {
    const reason = await prompt({ title: tr("Cancel {n}?", "{n} বাতিল করবেন?", { n: j.number }), body: tr("Parts go back to stock. An advance stays in the customer's khata until you give it back there.", "পার্টস স্টকে ফেরত যাবে। অগ্রিম গ্রাহকের খাতায় থাকবে, সেখান থেকে ফেরত দিন।"), label: tr("Reason", "কারণ"), confirmLabel: tr("Cancel the job", "কাজ বাতিল"), cancelLabel: tr("Keep it", "রাখুন"), maxLength: 300 });
    if (reason === null) return;
    if (reason.trim().length < 3) { toast(tr("Write a reason", "কারণ লিখুন"), "error"); return; }
    act(async () => { const v = await postOnce<JobDetail>(t, `${path}/cancel`, { reason: reason.trim() }); void refreshAfter(t, ["stock"]); return v; }, tr("Job cancelled", "কাজ বাতিল হয়েছে"));
  };
  const addPhoto = (f: File | undefined) => { if (f) act(async () => shopApi<JobDetail>(t, "POST", `${path}/photos`, { photo: await photoToDataUrl(f) })); };
  const say = (e: JobEventView) => {
    if (e.kind === "status" && e.to && e.to in STATUS) return tr(STATUS[e.to as JobStatus][0], STATUS[e.to as JobStatus][1]);
    if (e.kind === "result") { const [r] = (e.note ?? "").split(":"); return r in RESULT ? tr(...RESULT[r as ClaimResult]) : tr(...EVENT.result); }
    if (e.kind === "advance" && Number(e.note)) return `${tr(...EVENT.advance)} ${money(Number(e.note))}`;
    return tr(...EVENT[e.kind]);
  };
  const eventNote = (e: JobEventView) => (e.kind === "advance" ? null : e.kind === "result" ? (e.note ?? "").split(":").slice(1).join(":").trim() : e.note);
  const link = (text: string, to: string, see: boolean) => (see ? <button onClick={() => go(to)} className="underline decoration-neutral-300 underline-offset-2 hover:decoration-black">{text}</button> : text);

  return (
    <Page title={j.number} back={back} subtitle={<span className="inline-flex flex-wrap items-center gap-2">{tr(...KIND[j.kind])} · {date(j.createdAt, true)} · {branch} <JobBadge status={j.status} late={j.late} /></span>}
      actions={<>
        <Button variant="secondary" icon="printer" onClick={() => printSlip(j, settings, branch, j.status === "delivered" ? "delivery" : "intake")}>{j.status === "delivered" ? tr("Delivery slip", "ডেলিভারি স্লিপ") : tr("Service slip", "সার্ভিস স্লিপ")}</Button>
        {edits && <Button variant="secondary" icon="settings" onClick={() => setDialog("edit")}>{tr("Change", "বদলান")}</Button>}
        {edits && (needsResult ? <Button icon="check" onClick={() => setDialog("result")}>{tr("Write the result", "ফলাফল লিখুন")}</Button> : <Button icon="check" onClick={() => setDialog("deliver")}>{tr("Hand over", "হস্তান্তর")}</Button>)}
      </>}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card title={j.device}>
            <div className="space-y-2 text-[13.5px]">
              {j.serialNo && <p className="break-all font-mono text-[12.5px]">{link(j.serialNo, `inventory/serials/${j.serialId}`, !!j.serialId && allows("stock.view") && plan("pack.electronics"))}</p>}
              <p className="whitespace-pre-wrap text-black">{j.problem}</p>
              {j.condition && <p className="text-neutral-600">{tr("Condition", "অবস্থা")}: {j.condition}</p>}
              {j.accessories && <p className="text-neutral-600">{tr("Came with", "সাথে ছিল")}: {j.accessories}</p>}
              {j.result && <p className="rounded-xl bg-neutral-100 px-3.5 py-2.5"><b>{tr(...RESULT[j.result])}</b>{j.replacement && <> · <span className="font-mono text-[12.5px]">{j.replacement.serialNo}</span></>}{j.resultNote && <> · {j.resultNote}</>}</p>}
            </div>
            {(j.photos.length > 0 || edits) && (
              <div className="mt-3 flex flex-wrap gap-2">
                {j.photos.map(p => <JobPhoto key={p} path={`${path}/photos/${p}`} onRemove={edits ? async () => { if (await confirm({ title: tr("Delete this photo?", "ছবিটি মুছবেন?"), tone: "danger", confirmLabel: tr("Delete", "মুছুন") })) act(() => shopApi<JobDetail>(t, "DELETE", `${path}/photos/${p}`)); } : undefined} />)}
                {edits && j.photos.length < 4 && <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded-xl border border-dashed border-neutral-300 text-neutral-600 focus-within:border-black hover:border-black"><Icon name="camera" size={18} /><input type="file" accept="image/*" aria-label={tr("Add a photo", "ছবি যোগ করুন")} className="sr-only" onChange={e => { addPhoto(e.target.files?.[0]); e.target.value = ""; }} /></label>}
              </div>
            )}
          </Card>

          {edits && (
            <Card title={tr("Where is it now", "এখন কোথায়")}>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1"><Select label={tr("Status", "অবস্থা")} value={j.status} onChange={move} options={OPEN_STATUS.map(s => ({ value: s, label: tr(STATUS[s][0], STATUS[s][1]) }))} /></div>
                {done && j.phone && <div className="flex gap-2"><Button variant="secondary" icon="send" loading={busy} onClick={() => message("sms")}>SMS</Button><Button variant="secondary" icon="phone" disabled={busy} onClick={() => message("whatsapp")}>WhatsApp</Button></div>}
              </div>
              {done && <p className="mt-2 text-[12.5px] text-neutral-600">{tr("Tell the customer they can collect it.", "গ্রাহককে জানান যে নিয়ে যেতে পারেন।")}</p>}
            </Card>
          )}

          <Card title={tr("Parts and charges", "পার্টস ও চার্জ")} actions={edits && <Button size="sm" variant="secondary" icon="plus" onClick={() => setDialog("part")}>{tr("Add part", "পার্টস যোগ")}</Button>}>
            <ul className="divide-y divide-neutral-100 text-[13.5px]">
              {j.parts.map(p => (
                <li key={p.id} className="flex items-start justify-between gap-3 py-2.5">
                  <span className="min-w-0"><span className="font-medium text-black">{p.name}</span> <span className="text-neutral-600">× {num(p.qty)}</span>{p.serialNos.length > 0 && <span className="block break-all font-mono text-[12px] text-neutral-500">{p.serialNos.join(", ")}</span>}</span>
                  <span className="flex shrink-0 items-center gap-1.5 tabular-nums">{p.free ? <StatusBadge>{tr("Free", "ফ্রি")}</StatusBadge> : money(Math.round(p.qty * p.price))}
                    {edits && <button onClick={() => void removePart(p.id, p.name)} aria-label={tr("Take {n} off", "{n} খুলুন", { n: p.name })} className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-black"><Icon name="x" size={15} /></button>}</span>
                </li>
              ))}
              <li className="flex justify-between gap-3 py-2.5"><span>{tr("Service charge", "সার্ভিস চার্জ")}</span><span className="tabular-nums">{money(j.serviceCharge)}</span></li>
              <li className="flex justify-between gap-3 py-2.5 text-[15px] font-bold"><span>{tr("Total", "মোট")}</span><span className="tabular-nums">{money(j.bill?.total ?? total)}</span></li>
            </ul>
          </Card>

          <Card title={tr("Timeline", "সময়রেখা")}>
            {open && can("service.edit", { write: true }) && (
              <div className="mb-4 flex items-end gap-2"><div className="min-w-0 flex-1"><TextInput label={tr("Write a note", "নোট লিখুন")} value={note} maxLength={1000} onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && note.trim() && !busy) addNote(); }} /></div><Button variant="secondary" loading={busy} disabled={!note.trim()} onClick={addNote}>{tr("Add", "যোগ")}</Button></div>
            )}
            <ol className="space-y-3">
              {j.events.map(e => <li key={e.id} className="text-[13px]"><span className="font-semibold text-black">{say(e)}</span>{eventNote(e) && <span className="break-words text-neutral-700"> · {eventNote(e)}</span>}<span className="block text-[12px] text-neutral-500">{date(e.at, true)} · {e.by}</span></li>)}
            </ol>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card title={tr("Customer", "গ্রাহক")}>
            <p className="text-[14px] font-semibold text-black">{link(j.name || localPhone(j.phone), `customers/${j.customerId}`, !!j.customerId && allows("customers.view"))}</p>
            {j.phone && <a href={`tel:${j.phone}`} className="text-[13px] tabular-nums text-neutral-600 hover:text-black">{localPhone(j.phone)}</a>}
          </Card>
          <Card title={tr("Details", "বিস্তারিত")}>
            <div className="divide-y divide-neutral-100">
              <KV k={tr("Warranty", "ওয়ারেন্টি")} v={<><StatusBadge tone={WARRANTY[j.warranty][2]}>{tr(WARRANTY[j.warranty][0], WARRANTY[j.warranty][1])}</StatusBadge>{j.warrantyUntil && <span className="block text-[12px] font-normal text-neutral-500">{tr("until {d}", "{d} পর্যন্ত", { d: date(j.warrantyUntil) })}</span>}</>} />
              {j.invoiceNo && <KV k={tr("Sold on", "বিক্রি")} v={<>{link(j.invoiceNo, `sales/${j.saleId}`, allows("sales.view"))}{j.soldAt && <span className="block text-[12px] font-normal text-neutral-500">{date(j.soldAt)}</span>}</>} />}
              <KV k={tr("Technician", "টেকনিশিয়ান")} v={j.technicianName ?? tr("Nobody yet", "এখনো কেউ নয়")} />
              {j.promisedOn && <KV k={tr("Promised", "দেওয়ার কথা")} v={date(j.promisedOn)} />}
              {j.supplierName && <KV k={tr("Supplier", "সাপ্লায়ার")} v={j.supplierName} />}
              <KV k={tr("Taken in by", "জমা নিয়েছেন")} v={j.by} />
            </div>
          </Card>
          <Card title={tr("Money", "টাকা")}>
            <div className="divide-y divide-neutral-100">
              {j.estimate !== null && <KV k={tr("Estimate", "আনুমানিক খরচ")} v={money(j.estimate)} />}
              <KV k={tr("Advance", "অগ্রিম")} v={money(j.advance)} />
              {j.bill && <KV k={tr("Invoice", "চালান")} v={link(j.bill.invoiceNo, `sales/${j.bill.saleId}`, allows("sales.view"))} />}
            </div>
            {edits && j.customerId && <Button className="mt-2" block variant="secondary" icon="banknote" onClick={() => setDialog("advance")}>{tr("Take an advance", "অগ্রিম নিন")}</Button>}
          </Card>
          {edits && j.kind === "claim" && !needsResult && !j.replacement && <Button block variant="secondary" onClick={() => setDialog("result")}>{tr("Change the result", "ফলাফল বদলান")}</Button>}
          {edits && !j.replacement && <Button block variant="ghost" disabled={busy} onClick={() => void cancel()}>{tr("Cancel this job", "এই কাজ বাতিল")}</Button>}
        </div>
      </div>
      {dialog === "edit" && <EditJob job={j} onClose={() => setDialog(null)} onSaved={show} />}
      {dialog === "part" && <AddPart job={j} onClose={() => setDialog(null)} onSaved={show} />}
      {dialog === "result" && <ClaimResultDialog job={j} onClose={() => setDialog(null)} onSaved={show} />}
      {dialog === "advance" && <TakeAdvance job={j} onClose={() => setDialog(null)} onSaved={show} />}
      {dialog === "deliver" && <Deliver job={j} onClose={() => setDialog(null)} onSaved={show} />}
    </Page>
  );
}

function JobPhoto({ path, onRemove }: { path: string; onRemove?: () => void }) {
  const { tr } = useLocale(), { url, error } = usePrivateImage(path);
  return (
    <span className="relative h-20 w-20">
      {url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={tr("Photo of the device", "জিনিসের ছবি")} className="h-20 w-20 rounded-xl border border-neutral-200 object-cover" /></a> : error ? <span className="flex h-20 w-20 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500" title={error}><Icon name="alertCircle" size={16} /></span> : <Skeleton className="h-20 w-20" />}
      {onRemove && <button onClick={onRemove} aria-label={tr("Delete photo", "ছবি মুছুন")} className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-lg bg-black text-white"><Icon name="x" size={12} /></button>}
    </span>
  );
}
