// Help & support (API mode): the shop's tickets to DevEngine. Open one, read the answers, write back.
import { useCallback, useEffect, useState } from "react";
import type { TicketView } from "@devengine/contracts/engage";
import { api } from "../../api/client";
import { useSite } from "../../api/site";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { PageHeader, StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { say } from "../../brand";

const CATEGORIES: { value: TicketView["category"]; en: string; bn: string }[] = [
  { value: "technical", en: "Something doesn't work", bn: "কিছু কাজ করছে না" },
  { value: "billing", en: "Plan and payment", bn: "প্ল্যান ও পেমেন্ট" },
  { value: "onboarding", en: "Getting started", bn: "শুরু করা" },
  { value: "verification", en: "Shop verification", bn: "দোকান যাচাই" },
  { value: "feature", en: "Idea or request", bn: "নতুন ফিচারের অনুরোধ" },
];
const fieldCls = "w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-[14px] focus:border-black focus:outline-none";

export default function Help({ slug }: { slug: string }) {
  const { tr, date } = useLocale();
  const ent = useEntitlement();
  const toast = useToast();
  const [list, setList] = useState<TicketView[] | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ subject: "", category: "technical" as TicketView["category"], body: "" });
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/t/${encodeURIComponent(slug)}/tickets`;

  const load = useCallback(async () => {
    try {
      setList(await api<TicketView[]>("GET", base, undefined, "shop"));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your tickets.");
    }
  }, [base]);
  // new answers appear without a reload
  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 60_000);
    return () => clearInterval(id);
  }, [load]);

  const act = async (path: string, body: unknown, done: string) => {
    setBusy(true);
    try {
      const t = await api<TicketView>("POST", `${base}${path}`, body, "shop");
      setList(l => [t, ...(l ?? []).filter(x => x.id !== t.id)]);
      toast(done);
      return t;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not send. Try again.", "error");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const status = (t: TicketView) =>
    t.status === "open" ? <StatusBadge tone="warning">{tr("Waiting for DevEngine", "DevEngine-এর উত্তরের অপেক্ষায়")}</StatusBadge>
    : t.status === "pending" ? <StatusBadge tone="brand">{tr("Answered", "উত্তর এসেছে")}</StatusBadge>
    : <StatusBadge tone="neutral">{tr("Closed", "বন্ধ")}</StatusBadge>;
  const sel = list?.find(t => t.id === openId);
  const contact = useSite(true)?.contact;
  const digits = (s: string) => s.replace(/\D/g, "").replace(/^0/, "880");
  const ways = contact ? [
    contact.phone && { icon: "phone", label: contact.phone, href: `tel:${contact.phone}` },
    contact.whatsapp && { icon: "chat", label: `WhatsApp ${contact.whatsapp}`, href: `https://wa.me/${digits(contact.whatsapp)}` },
    contact.email && { icon: "send", label: contact.email, href: `mailto:${contact.email}` },
  ].filter(x => !!x) : [];

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={tr("Help & support", "সাহায্য ও সাপোর্ট")}
        subtitle={ent.can("support.priority") ? tr("Your plan includes priority support.", "আপনার প্ল্যানে অগ্রাধিকার সাপোর্ট আছে।") : tr("Write to the DevEngine team.", "DevEngine টিমকে লিখুন।")}
        actions={<Button icon="plus" onClick={() => setAdding(true)}>{tr("New ticket", "নতুন টিকিট")}</Button>}
      />
      {(ways.length > 0 || contact?.hours) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl border border-neutral-200 bg-white px-4 py-2 text-[13.5px] sm:px-5">
          {ways.map(w => <a key={w.href} href={w.href} target={w.href.startsWith("https") ? "_blank" : undefined} rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 font-semibold text-black hover:underline"><Icon name={w.icon} size={15} className="text-neutral-500" />{w.label}</a>)}
          {contact?.hours && <span className="text-neutral-500">{contact.hours}</span>}
        </div>
      )}
      {error && !list && (
        <div className="rounded-2xl border border-neutral-200 p-5 text-[13.5px]">{error} <button className="font-semibold underline" onClick={() => void load()}>{tr("Try again", "আবার চেষ্টা করুন")}</button></div>
      )}
      {!list && !error && <div className="flex h-40 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>}
      {list?.length === 0 && <div className="rounded-2xl border border-dashed border-neutral-300 p-10 text-center text-[13.5px] text-neutral-500">{tr("No tickets yet. Open one when you need help.", "এখনো কোনো টিকিট নেই। সাহায্য লাগলে একটি খুলুন।")}</div>}
      {!!list?.length && (
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white">
          {list.map(t => (
            <li key={t.id}>
              <button onClick={() => { setOpenId(t.id); setReply(""); }} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3.5 text-left hover:bg-neutral-50 sm:px-5">
                <span className="min-w-0 flex-1 basis-52"><span className="block truncate text-[14px] font-semibold text-black">{t.subject}</span><span className="text-[12px] text-neutral-500">{t.number} · {date(t.createdAt)}</span></span>
                {status(t)}
                <Icon name="chevronRight" size={16} className="text-neutral-400" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} title={tr("New ticket", "নতুন টিকিট")} footer={
        <Button block loading={busy} disabled={form.subject.trim().length < 3 || form.body.trim().length < 2} onClick={async () => {
          const t = await act("", form, tr("Sent to DevEngine", "DevEngine-এ পাঠানো হয়েছে"));
          if (t) { setAdding(false); setForm({ subject: "", category: "technical", body: "" }); setOpenId(t.id); }
        }}>{tr("Send", "পাঠান")}</Button>
      }>
        <div className="space-y-4">
          <Select label={tr("What is it about?", "কী বিষয়ে?")} value={form.category} onChange={v => setForm({ ...form, category: v as TicketView["category"] })} options={CATEGORIES.map(c => ({ value: c.value, label: tr(c.en, c.bn) }))} />
          <TextInput label={tr("Subject", "বিষয়")} maxLength={150} value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} />
          <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Details", "বিস্তারিত")}</span>
            <textarea rows={6} maxLength={5000} className={fieldCls} value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} placeholder={tr("What happened, and what did you expect?", "কী হয়েছে, আর কী হওয়ার কথা ছিল?")} />
          </label>
        </div>
      </Sheet>

      <Sheet open={!!sel} onClose={() => setOpenId(null)} title={sel ? sel.number : ""} footer={sel && (
        <div className="w-full space-y-2">
          <textarea rows={3} maxLength={5000} aria-label={tr("Your message", "আপনার বার্তা")} className={fieldCls} value={reply} onChange={e => setReply(e.target.value)} placeholder={sel.status === "solved" ? tr("Write to open it again…", "আবার খুলতে লিখুন…") : tr("Write a message…", "বার্তা লিখুন…")} />
          <div className="flex gap-2">
            {sel.status !== "solved" && <Button variant="secondary" disabled={busy} onClick={() => void act(`/${sel.id}/close`, {}, tr("Ticket closed", "টিকিট বন্ধ হয়েছে"))}>{tr("It's solved", "সমাধান হয়েছে")}</Button>}
            <Button className="flex-1" icon="send" loading={busy} disabled={reply.trim().length < 2} onClick={async () => { if (await act(`/${sel.id}/messages`, { body: reply }, tr("Sent", "পাঠানো হয়েছে"))) setReply(""); }}>{tr("Send", "পাঠান")}</Button>
          </div>
        </div>
      )}>
        {sel && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-[16px] font-bold text-black">{sel.subject}</h3>{status(sel)}</div>
            <ol className="space-y-3">
              {sel.messages.map(m => (
                <li key={m.id} className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13.5px] ${m.from === "staff" ? "bg-black text-white" : "ml-auto bg-neutral-100 text-black"}`}>
                  <div className={`mb-0.5 text-[11.5px] font-semibold ${m.from === "staff" ? "text-brand" : "text-neutral-500"}`}>{m.from === "staff" ? say(`${m.author} · DevEngine`) : m.author} · {date(m.at, true)}</div>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                </li>
              ))}
            </ol>
          </div>
        )}
      </Sheet>
    </div>
  );
}
