// What somebody who applied sees (API mode): where the application stands, the papers it needs, and the messages with
// DevEngine. Files go straight to private storage; nobody but the reviewers can open them again.
import { useEffect, useRef, useState } from "react";
import { DOC_TYPES, MAX_DOC_BYTES, type ApplicationView, type SignupRules } from "@devengine/contracts/applications";
import type { FileUpload } from "@devengine/contracts/files";
import { DOC_KINDS, DOC_LABEL, type DocKind } from "@devengine/contracts/settings";
import { ApiError, api } from "../api/client";
import { useShopSession } from "../api/shopSession";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { brand, say } from "../brand";

const TEXT: Record<ApplicationView["status"], { title: string; body: string }> = {
  pending: { title: "Your application is under review", body: "DevEngine checks every new shop. The answer appears on this page." },
  docs_requested: { title: "We need a little more from you", body: "Read our message, add what is missing, then press “Send to DevEngine”." },
  approved: { title: "Your shop is ready", body: "Your application was approved. Open your shop to start selling." },
  rejected: { title: "Your application was not approved", body: "You can read the reason below and apply again." },
};
const message = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong. Please try again.");

/** May shops apply now, and which papers they send. Null until the server answered. */
export function useSignupRules(): SignupRules | null {
  const [rules, setRules] = useState<SignupRules | null>(null);
  useEffect(() => { api<SignupRules>("GET", "/applications/rules").then(setRules, () => undefined); }, []);
  return rules;
}

function Paper({ app, kind, required, onChanged }: { app: ApplicationView; kind: DocKind; required: boolean; onChanged: () => Promise<unknown> }) {
  const doc = app.docs.find(d => d.kind === kind);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await fn(); await onChanged(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  const send = (file: File) => run(async () => {
    if (!(DOC_TYPES as readonly string[]).includes(file.type)) throw new Error("Use a JPG, PNG or WebP photo, or a PDF.");
    if (file.size > MAX_DOC_BYTES) throw new Error("The file is larger than 10 MB.");
    const up = await api<FileUpload>("POST", `/applications/${app.id}/files`, { kind, mime: file.type, size: file.size }, "shop");
    const put = await fetch(up.uploadUrl, { method: "PUT", headers: { "content-type": file.type }, body: file }).catch(() => null);
    if (!put?.ok) throw new Error("The file didn't reach the server. Check your connection and pick it again.");
    await api("POST", `/applications/${app.id}/files/${up.id}/complete`, {}, "shop");
  });
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${doc ? "bg-black text-brand" : "bg-neutral-100 text-neutral-500"}`}><Icon name={doc ? "check" : "receipt"} size={17} /></span>
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-semibold text-black">{DOC_LABEL[kind]}</div>
          <div className="text-[12px] text-neutral-500">{busy ? "Sending…" : doc ? `Received ${new Date(doc.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : required ? "Needed" : "Optional"}</div>
        </div>
        {doc && <button type="button" disabled={busy} onClick={() => void run(async () => { await api("DELETE", `/applications/${app.id}/files/${doc.id}`, undefined, "shop"); })} className="min-h-11 px-2 text-[12.5px] font-semibold text-neutral-500 hover:text-black">Remove</button>}
        <Button type="button" size="sm" variant={doc ? "secondary" : "primary"} loading={busy} onClick={() => input.current?.click()}>{doc ? "Replace" : "Add"}</Button>
        <input ref={input} type="file" hidden accept={DOC_TYPES.join(",")} aria-label={DOC_LABEL[kind]} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void send(f); }} />
      </div>
      {error && <p role="alert" className="mt-1.5 text-[12.5px] font-medium text-red-700">{error}</p>}
    </li>
  );
}

export default function ApplicationStatus({ app, onOpenShop, onApplyAgain }: { app: ApplicationView; onOpenShop: (slug: string) => void; onApplyAgain: () => void }) {
  const session = useShopSession();
  const rules = useSignupRules();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const t = { title: TEXT[app.status].title, body: say(TEXT[app.status].body) };
  const open = app.status === "pending" || app.status === "docs_requested";
  const kinds = DOC_KINDS.filter(k => (rules && rules.docs[k] !== "off") || app.docs.some(d => d.kind === k));
  const missing = kinds.filter(k => rules?.docs[k] === "required" && !app.docs.some(d => d.kind === k));
  const asked = app.status === "docs_requested";
  const answer = async () => {
    setBusy(true);
    setNote(null);
    try {
      await api("POST", `/applications/${app.id}/reply`, { body: body.trim() }, "shop");
      setBody("");
      setNote({ ok: true, text: say("Sent. DevEngine will look at it again.") });
      await session.reload();
    } catch (e) { setNote({ ok: false, text: message(e) }); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-neutral-200 p-4">
        <div className="text-[15px] font-bold">{t.title}</div>
        <p className="mt-1 text-[13px] text-neutral-600">{app.status === "pending" && missing.length ? "Add the papers below so we can finish the review. The answer appears on this page." : t.body}</p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
          <dt className="text-neutral-500">Shop</dt><dd className="font-semibold">{app.businessName}</dd>
          <dt className="text-neutral-500">Address</dt><dd className="break-all font-mono">/{app.slug}</dd>
          <dt className="text-neutral-500">Submitted</dt><dd>{new Date(app.submittedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</dd>
        </dl>
      </div>

      {app.thread.length > 0 && (
        <section aria-label="Messages">
          <h2 className="mb-2 text-[13.5px] font-bold">Messages</h2>
          <ol className="space-y-2">
            {app.thread.map(m => (
              <li key={m.id} className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] ${m.side === "staff" ? "bg-black text-white" : "ml-auto bg-neutral-100 text-black"}`}>
                <div className={`mb-0.5 text-[11.5px] font-semibold ${m.side === "staff" ? "text-brand" : "text-neutral-500"}`}>{m.side === "staff" ? say("DevEngine") : "You"} · {new Date(m.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {open && kinds.length > 0 && (
        <section>
          <h2 className="text-[13.5px] font-bold">Documents</h2>
          <p className="text-[12.5px] text-neutral-500">A clear photo or a PDF, up to 10 MB each. Only {brand.short}'s reviewers can open them.</p>
          <ul className="mt-1 divide-y divide-neutral-100">{kinds.map(k => <Paper key={k} app={app} kind={k} required={rules?.docs[k] === "required"} onChanged={session.reload} />)}</ul>
        </section>
      )}

      {open && (
        <section className="space-y-3">
          <label className="block text-[13px] font-semibold">Message to {brand.short} {!asked && <span className="font-normal text-neutral-500">(optional)</span>}
            <textarea rows={3} maxLength={1000} value={body} onChange={e => setBody(e.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-[14px] font-normal focus:border-black focus:outline-none" />
          </label>
          {asked && missing.length > 0 && <p className="text-[12.5px] text-neutral-600">Still missing: {missing.map(k => DOC_LABEL[k]).join(", ")}.</p>}
          <Button type="button" variant={asked ? "primary" : "secondary"} size="lg" block loading={busy} disabled={!asked && !body.trim()} onClick={() => void answer()}>Send to {brand.short}</Button>
          {note && <p role={note.ok ? "status" : "alert"} className={`text-[13px] font-medium ${note.ok ? "text-neutral-700" : "text-red-700"}`}>{note.text}</p>}
        </section>
      )}
      {app.status === "approved" && <Button variant="primary" size="lg" block iconRight="arrowRight" onClick={() => onOpenShop(app.slug)}>Open my shop</Button>}
      {app.status === "rejected" && <Button variant="secondary" size="lg" block onClick={onApplyAgain}>Apply again</Button>}
    </div>
  );
}
