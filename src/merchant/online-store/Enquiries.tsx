// Online store → Messages: what visitors sent from the "Send a message" form of the website. A visit to a flat, a table,
// an appointment, a quote. The shop calls back, writes a note and closes it.
import { useCallback, useEffect, useState } from "react";
import type { EnquiryList, EnquiryStatus, EnquiryView } from "@devengine/contracts/enquiries";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { useSaving } from "../../data/shop/shopActions";
import { useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { SegmentedControl } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { Textarea } from "../kit";

export default function Enquiries() {
  const { tr, num, date } = useLocale();
  const t = useShopTenant(), toast = useToast(), can = useCan(), writable = can("store.edit", { write: true });
  const [status, setStatus] = useState<EnquiryStatus>("new");
  const [data, setData] = useState<EnquiryList | null>(null), [error, setError] = useState(""), [busy, saving] = useSaving();
  const load = useCallback(() => {
    let live = true;
    setError(""); setData(null);
    shopApi<EnquiryList>(t, "GET", `/enquiries?status=${status}`).then(r => { if (live) setData(r); }, e => { if (live) setError(errorText(e)); });
    return () => { live = false; };
  }, [t.slug, status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const change = (e: EnquiryView, to: EnquiryStatus, note = e.note) => void saving(async () => {
    await shopApi(t, "PUT", `/enquiries/${e.id}`, { status: to, note });
    setData(d => d && { items: to === e.status ? d.items.map(x => (x.id === e.id ? { ...x, note } : x)) : d.items.filter(x => x.id !== e.id), counts: to === e.status ? d.counts : { ...d.counts, [e.status]: d.counts[e.status] - 1, [to]: d.counts[to] + 1 } });
    toast(to === e.status ? tr("Note saved", "নোট সংরক্ষিত") : to === "contacted" ? tr("Moved to Contacted", "যোগাযোগ হয়েছে-তে নেওয়া হলো") : to === "closed" ? tr("Closed", "বন্ধ করা হলো") : tr("Back in New", "নতুন-এ ফেরানো হলো"), "success");
  });
  const [edit, setEdit] = useState<{ id: string; note: string } | null>(null);
  const label = (k: EnquiryStatus, text: string) => ({ value: k, label: data ? `${text} (${num(data.counts[k])})` : text });
  return (
    <div className="space-y-4">
      <SegmentedControl value={status} onChange={setStatus} options={[label("new", tr("New", "নতুন")), label("contacted", tr("Contacted", "যোগাযোগ হয়েছে")), label("closed", tr("Closed", "বন্ধ"))]} />
      {error ? <ErrorState message={error} onRetry={load} /> : !data ? <div className="space-y-2">{[0, 1].map(i => <Skeleton key={i} className="h-28 w-full" />)}</div> : !data.items.length ? <EmptyState icon="mail" title={status === "new" ? tr("No new messages", "নতুন বার্তা নেই") : tr("None here", "এখানে কিছু নেই")} body={status === "new" ? tr("Messages from the form on your website arrive here. Add it under Edit theme → Enquiry form.", "ওয়েবসাইটের ফর্ম থেকে পাঠানো বার্তা এখানে আসে। ফর্ম যোগ করুন থিম এডিট → যোগাযোগ ফর্ম থেকে।") : undefined} /> : (
        <ul className="grid gap-3 lg:grid-cols-2">{data.items.map(e => (
          <li key={e.id} className="flex min-w-0 flex-col rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><b className="block truncate text-[15px]">{e.name}</b><span className="text-[12.5px] text-neutral-500">{date(e.at, true)}</span></div>
              <div className="flex shrink-0 gap-1.5"><a href={`tel:${e.phone}`} className="inline-flex items-center gap-1.5 rounded-full bg-black px-3 py-2 text-[13px] font-semibold text-white"><Icon name="phone" size={14} />{e.phone}</a><a href={`https://wa.me/88${e.phone}`} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-full border border-neutral-200 px-3 py-2 text-[13px] font-semibold hover:border-black">WhatsApp</a></div></div>
            {(e.about || e.topic || e.date) && <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13.5px]">{e.about && <><dt className="text-neutral-500">{tr("About", "বিষয়")}</dt><dd className="break-words font-semibold">{e.about}</dd></>}{e.topic && <><dt className="text-neutral-500">{tr("Wants", "চান")}</dt><dd className="break-words">{e.topic}</dd></>}{e.date && <><dt className="text-neutral-500">{tr("Date", "তারিখ")}</dt><dd>{date(e.date)}</dd></>}</dl>}
            {e.message && <p className="mt-3 whitespace-pre-line break-words text-[13.5px] text-neutral-800">{e.message}</p>}
            {e.note && edit?.id !== e.id && <p className="mt-3 whitespace-pre-line break-words rounded-lg bg-neutral-50 px-3 py-2 text-[13px] text-neutral-700">{e.note}{e.by && <span className="text-neutral-500"> · {e.by}</span>}</p>}
            {edit?.id === e.id && <form className="mt-3 space-y-2" onSubmit={x => { x.preventDefault(); change(e, e.status, edit.note.trim().slice(0, 500)); setEdit(null); }}><Textarea label={tr("Note for your team", "টিমের জন্য নোট")} value={edit.note} onChange={note => setEdit({ id: e.id, note })} rows={2} /><div className="flex gap-2"><Button size="sm" type="submit" loading={busy}>{tr("Save", "সংরক্ষণ")}</Button><Button size="sm" variant="ghost" type="button" onClick={() => setEdit(null)}>{tr("Cancel", "বাতিল")}</Button></div></form>}
            {writable && edit?.id !== e.id && <div className="mt-auto flex flex-wrap gap-2 pt-4">{e.status === "new" && <Button size="sm" icon="check" loading={busy} onClick={() => change(e, "contacted")}>{tr("I contacted them", "যোগাযোগ করেছি")}</Button>}{e.status !== "closed" ? <Button size="sm" variant="secondary" loading={busy} onClick={() => change(e, "closed")}>{tr("Close", "বন্ধ করুন")}</Button> : <Button size="sm" variant="secondary" loading={busy} onClick={() => change(e, "new")}>{tr("Open again", "আবার খুলুন")}</Button>}<Button size="sm" variant="ghost" loading={busy} onClick={() => setEdit({ id: e.id, note: e.note })}>{e.note ? tr("Edit note", "নোট বদলান") : tr("Add a note", "নোট লিখুন")}</Button></div>}
          </li>
        ))}</ul>
      )}
    </div>
  );
}
