// Small parts several Super Admin screens share in API mode: private papers, whether a message arrived, a thread.
import { useEffect, useState } from "react";
import type { ApplicationMessageView, DeliveryView, DocView } from "@devengine/contracts/applications";
import { DOC_LABEL } from "@devengine/contracts/settings";
import { PEOPLE_TEMPLATE_INFO, type PeopleTemplateId } from "@devengine/core/platform/messages";
import { apiBlob } from "../../api/client";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { errorText } from "../wsData";

export const fileSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** Saves a file the server only gives to somebody who is signed in. */
export async function saveFile(path: string, name: string): Promise<void> {
  const url = URL.createObjectURL(await apiBlob(path, "platform"));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** One paper of an applicant, over the page. It is fetched when opened, never before: opening is written down. */
export function PaperDialog({ applicationId, doc, onClose }: { applicationId: string; doc: DocView | null; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!doc) return;
    let made: string | null = null, left = false;
    apiBlob(`/platform/applications/${applicationId}/files/${doc.id}`, "platform").then(b => {
      if (left) return;
      made = URL.createObjectURL(b);
      setUrl(made);
    }, e => { if (!left) setError(errorText(e)); });
    return () => { left = true; if (made) URL.revokeObjectURL(made); setUrl(null); setError(""); };
  }, [applicationId, doc]);
  if (!doc) return null;
  const pdf = doc.mime === "application/pdf";
  return (
    <Dialog open onClose={onClose} title={DOC_LABEL[doc.kind]} footer={<>
      {url && <a href={url} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-xl border border-neutral-200 px-4 text-[13.5px] font-semibold hover:border-black">Open in a new tab</a>}
      <Button onClick={onClose}>Close</Button>
    </>}>
      {error ? <p role="alert" className="text-[13px] text-red-700">{error}</p>
        : !url ? <div className="flex h-64 items-center justify-center"><span className="h-7 w-7 animate-spin rounded-full border-2 border-black border-t-brand" /></div>
        : pdf ? <iframe title={DOC_LABEL[doc.kind]} src={url} className="h-[60dvh] w-full rounded-xl border border-neutral-200" />
        : <img src={url} alt={DOC_LABEL[doc.kind]} className="mx-auto max-h-[60dvh] w-auto rounded-xl" />}
    </Dialog>
  );
}

const STATE: Record<DeliveryView["sms"], string> = { waiting: "waiting", sent: "sent", failed: "failed", off: "not sent" };
/** What was written to a person, and whether it got there. */
export function Deliveries({ list, empty }: { list: DeliveryView[]; empty: string }) {
  const { date } = useLocale();
  if (!list.length) return <p className="text-[12.5px] text-neutral-500">{empty}</p>;
  const tone = (s: DeliveryView["sms"]) => (s === "sent" ? "text-cyan-800" : s === "failed" ? "text-red-700" : "text-neutral-500");
  return (
    <div>
      <ul className="divide-y divide-neutral-100 text-[12.5px]">
        {list.map((d, i) => (
          <li key={i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 py-2">
            <span className="font-medium text-black">{PEOPLE_TEMPLATE_INFO[d.template as PeopleTemplateId]?.name ?? d.template} <span className="font-normal text-neutral-400">{date(d.at, true)}</span></span>
            <span className="font-semibold"><span className={tone(d.sms)}>SMS {STATE[d.sms]}</span> · <span className={tone(d.email)}>Email {STATE[d.email]}</span></span>
          </li>
        ))}
      </ul>
      {list.some(d => d.sms === "off" && d.email === "off") && <p className="mt-1 text-[12px] text-neutral-500">“Not sent”: SMS or email isn't set up on this server yet, or the person gave no address.</p>}
    </div>
  );
}

export function MessageThread({ list }: { list: ApplicationMessageView[] }) {
  const { date } = useLocale();
  return (
    <ol className="space-y-2">
      {list.map(m => (
        <li key={m.id} className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] ${m.side === "staff" ? "ml-auto bg-black text-white" : "bg-neutral-100 text-black"}`}>
          <div className={`mb-0.5 text-[11.5px] font-semibold ${m.side === "staff" ? "text-neutral-300" : "text-neutral-500"}`}>{m.author} · {date(m.at, true)}</div>
          <p className="whitespace-pre-wrap">{m.body}</p>
        </li>
      ))}
    </ol>
  );
}

export function PaperTile({ doc, label, onOpen }: { doc?: DocView; label: string; onOpen?: () => void }) {
  return (
    <button type="button" disabled={!doc || !onOpen} onClick={onOpen} className={`flex aspect-[4/3] w-full flex-col justify-between rounded-xl border p-3 text-left ${doc ? "border-neutral-200 bg-neutral-50 enabled:hover:border-black" : "border-dashed border-neutral-300 bg-white"}`}>
      <Icon name={doc ? (doc.mime === "application/pdf" ? "receipt" : "image") : "alertCircle"} size={18} className={doc ? "text-neutral-700" : "text-amber-600"} />
      <span>
        <span className="block text-[12px] font-semibold leading-tight text-black">{label}</span>
        <span className={`block text-[11px] ${doc ? "text-neutral-500" : "text-amber-700"}`}>{doc ? `${doc.mime === "application/pdf" ? "PDF" : "Photo"}, ${fileSize(doc.size)}` : "Not sent"}</span>
      </span>
    </button>
  );
}
