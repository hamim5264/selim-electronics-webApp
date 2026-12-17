// /workspace/applications: verification queue with a detail sheet (approve / request docs / reject).
import { useState } from "react";
import type { DocView } from "@devengine/contracts/applications";
import { DOC_KINDS, DOC_LABEL } from "@devengine/contracts/settings";
import type { Application } from "../../data/types";
import Button from "../../ui/Button";
import DataView from "../../ui/DataView";
import { PageHeader, StatusBadge } from "../../ui/Display";
import { Select, TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import Sheet, { Dialog } from "../../ui/Sheet";
import { useToast } from "../../ui/Toast";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { Deliveries, MessageThread, PaperDialog, PaperTile } from "../connected/parts";
import { useWsDb, wsNow } from "../wsData";
import { useApplicationsData, type AppRow, type ApplicationsData, type FromServer } from "./applicationsData";
import { KV, NoPermission, ReasonDialog, SearchBox, Tabs, relTime, useCan, useWs, VERTICAL_LABEL } from "../kit";

type Tab = Application["status"];
const STATUS: Record<Tab, { label: string; tone: "warning" | "brand" | "success" | "neutral" }> = {
  pending: { label: "Pending", tone: "warning" },
  docs_requested: { label: "Docs requested", tone: "brand" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "neutral" },
};
const CHECKS: { key: string; label: string }[] = [
  { key: "name", label: "Business name matches the trade licence" },
  { key: "licence", label: "Trade licence is valid and not expired" },
  { key: "nid", label: "Owner NID matches the owner name" },
  { key: "address", label: "Address and district look real" },
];

export default function Applications() {
  const data = useApplicationsData();
  const apps = data.apps;
  const { route, go } = useWs();
  const [tab, setTab] = useState<Tab>("pending");
  const [q, setQ] = useState("");
  const now = wsNow();
  const papers = (a: AppRow) => (a.server ? (a.server.files.length ? String(a.server.files.length) : "—") : `${a.docs.filter(d => d.provided).length}/${a.docs.length}`);
  /** the last word is the applicant's: somebody should read it */
  const answered = (a: AppRow) => a.status === "pending" && a.server?.thread[a.server.thread.length - 1]?.side === "applicant";
  const rows = apps.filter(a => a.status === tab && `${a.businessName} ${a.ownerName} ${a.phone} ${a.district}`.toLowerCase().includes(q.toLowerCase()));
  const selected = apps.find(a => a.id === route.id);

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Operate" title="Applications" subtitle="New shops wait here until a reviewer checks their documents." />
      <Tabs value={tab} onChange={setTab} tabs={(Object.keys(STATUS) as Tab[]).map(s => ({ value: s, label: STATUS[s].label, count: apps.filter(a => a.status === s).length }))} />
      <SearchBox value={q} onChange={setQ} placeholder="Search business, owner, phone" />
      {data.error && <ErrorState message={data.error} onRetry={data.reload} />}
      {data.loading && !apps.length && !data.error && <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
      <DataView
        rows={rows}
        rowKey={a => a.id}
        onRowClick={a => go(`/applications/${a.id}`)}
        empty={<EmptyState icon="shield" title="Nothing here" body="No applications in this tab." />}
        columns={[
          { key: "b", header: "Business", render: a => <div><div className="font-semibold text-black">{a.businessName}</div><div className="text-[12px] text-neutral-500">/{a.slug}</div></div> },
          { key: "o", header: "Owner", render: a => <div><div>{a.ownerName}</div><div className="text-[12px] text-neutral-500">{a.phone}</div></div> },
          { key: "v", header: "Vertical", render: a => VERTICAL_LABEL[a.vertical], hideMd: true },
          { key: "d", header: "District", render: a => a.district, hideMd: true },
          { key: "docs", header: "Documents", render: a => <span className="tabular-nums">{papers(a)}</span> },
          { key: "t", header: "Submitted", render: a => <span className={now.getTime() - new Date(a.submittedAt).getTime() > 48 * 3600000 && a.status === "pending" ? "font-semibold text-red-600" : ""}>{relTime(a.submittedAt, now)}</span> },
          { key: "s", header: "Status", render: a => <StatusBadge tone={answered(a) ? "brand" : STATUS[a.status].tone}>{answered(a) ? "Answered" : STATUS[a.status].label}</StatusBadge> },
        ]}
        renderCard={a => (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate font-semibold text-black">{a.businessName}</div>
              <div className="text-[12.5px] text-neutral-500">{a.ownerName} · {a.district}</div>
              <div className="mt-1 text-[12px] text-neutral-500">{papers(a) === "—" ? "No documents" : `${papers(a)} documents`} · {relTime(a.submittedAt, now)}</div>
            </div>
            <StatusBadge tone={answered(a) ? "brand" : STATUS[a.status].tone}>{answered(a) ? "Answered" : STATUS[a.status].label}</StatusBadge>
          </div>
        )}
      />
      <ApplicationSheet app={selected} data={data} onClose={() => go("/applications")} />
    </div>
  );
}

function DocTile({ label, provided }: { label: string; provided: boolean }) {
  return (
    <div className={`flex aspect-[4/3] flex-col justify-between rounded-xl border p-3 ${provided ? "border-neutral-200 bg-[repeating-linear-gradient(135deg,#fafafa_0,#fafafa_8px,#f3f3f3_8px,#f3f3f3_16px)]" : "border-dashed border-neutral-300 bg-white"}`}>
      <Icon name={provided ? "receipt" : "alertCircle"} size={18} className={provided ? "text-neutral-700" : "text-amber-600"} />
      <div>
        <div className="text-[12px] font-semibold leading-tight text-black">{label}</div>
        <div className={`text-[11px] ${provided ? "text-neutral-500" : "text-amber-700"}`}>{provided ? "Uploaded · tap to zoom" : "Missing"}</div>
      </div>
    </div>
  );
}

/** API mode: the papers that were asked for and the ones that came, the messages, and what reached the applicant. */
function ServerParts({ app, server }: { app: AppRow; server: FromServer }) {
  const rules = useWsDb(d => d.platform.settings.signup?.docs);
  const can = useCan()("applications.decide");
  const [doc, setDoc] = useState<DocView | null>(null);
  const kinds = DOC_KINDS.filter(k => server.files.some(f => f.kind === k) || rules?.[k] === "required");
  return (
    <>
      <div>
        <h3 className="mb-2 text-[13px] font-bold text-black">Documents</h3>
        {kinds.length
          ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{kinds.map(k => { const f = server.files.find(x => x.kind === k); return <PaperTile key={k} label={DOC_LABEL[k]} doc={f} onOpen={can && f ? () => setDoc(f) : undefined} />; })}</div>
          : <p className="text-[12.5px] text-neutral-500">No documents were sent, and none are required (Settings, Sign-ups).</p>}
        {server.files.length > 0 && <p className="mt-2 text-[12px] text-neutral-500">{can ? "Opening a document is written to the audit log." : "Only people who decide applications can open documents."}</p>}
      </div>
      {server.thread.length > 0 && <div><h3 className="mb-2 text-[13px] font-bold text-black">Messages</h3><MessageThread list={server.thread} /></div>}
      <div><h3 className="mb-1 text-[13px] font-bold text-black">Sent to the applicant</h3><Deliveries list={server.sent} empty="Nothing yet." /></div>
      <PaperDialog applicationId={app.id} doc={doc} onClose={() => setDoc(null)} />
    </>
  );
}

function ApplicationSheet({ app, data, onClose }: { app?: AppRow; data: ApplicationsData; onClose: () => void }) {
  const { plans, trialOf } = data;
  const can = useCan();
  const toast = useToast();
  const { go } = useWs();
  const [approve, setApprove] = useState(false);
  const [planId, setPlanId] = useState("plan_growth");
  const [trial, setTrial] = useState("");
  const [mode, setMode] = useState<"docs" | "reject" | null>(null);
  if (!app) return null;
  const open = app.status === "pending" || app.status === "docs_requested";
  const allChecked = CHECKS.every(c => app.checklist[c.key]);

  return (
    <Sheet
      open
      onClose={onClose}
      title={app.businessName}
      width={520}
      footer={open ? (can("applications.decide") ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="brand" icon="checkCircle" onClick={() => { setPlanId(app.requestedPlanId); setTrial(String(trialOf(app.requestedPlanId))); setApprove(true); }} disabled={!allChecked} title={allChecked ? undefined : "Tick every check first"}>Approve</Button>
          <Button variant="secondary" icon="send" onClick={() => setMode("docs")}>Request documents</Button>
          <Button variant="ghost" className="text-red-600" onClick={() => setMode("reject")}>Reject</Button>
        </div>
      ) : <NoPermission what="decide applications" />) : undefined}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={STATUS[app.status].tone}>{STATUS[app.status].label}</StatusBadge>
          <span className="text-[12.5px] text-neutral-500">Requested plan: {plans.find(p => p.id === app.requestedPlanId)?.nameEn ?? app.requestedPlanId}</span>
        </div>
        {!app.server && app.message && <div className="rounded-xl bg-neutral-50 p-3 text-[13px] text-neutral-700"><span className="font-semibold">Message sent:</span> {app.message}</div>}
        <div className="divide-y divide-neutral-100">
          <KV k="Shop link" v={`/${app.slug}`} />
          <KV k="Owner" v={app.ownerName} />
          <KV k="Phone" v={<a href={`tel:${app.phone}`} className="underline">{app.phone}</a>} />
          <KV k="Email" v={app.email || "not given"} />
          <KV k="Vertical" v={VERTICAL_LABEL[app.vertical]} />
          <KV k="Address" v={[app.address, app.district].filter(Boolean).join(", ") || "not given"} />
          {app.server && <KV k="Trade licence no." v={app.server.licenceNo || "not given"} />}
          {app.server && <KV k="BIN" v={app.server.bin || "not given"} />}
        </div>
        {app.server ? <ServerParts app={app} server={app.server} /> : (
          <div>
            <h3 className="mb-2 text-[13px] font-bold text-black">Documents</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{app.docs.map(d => <DocTile key={d.kind} label={d.label} provided={d.provided} />)}</div>
          </div>
        )}
        <div>
          <h3 className="mb-1 text-[13px] font-bold text-black">Reviewer checklist</h3>
          {CHECKS.map(c => (
            <label key={c.key} className="flex cursor-pointer items-center gap-3 py-2 text-[13.5px]">
              <input type="checkbox" className="h-4.5 w-4.5 accent-black" checked={!!app.checklist[c.key]} disabled={!open || !can("applications.decide")} onChange={e => { data.setChecklist(app.id, c.key, e.target.checked).catch((err: unknown) => toast(err instanceof Error ? err.message : "Could not save")); }} />
              {c.label}
            </label>
          ))}
        </div>
        {app.tenantId && app.status === "approved" && <Button variant="secondary" iconRight="arrowRight" onClick={() => go(`/shops/${app.tenantId}`)}>Open Shop 360</Button>}
        {app.decidedBy && <p className="text-[12px] text-neutral-500">Decided by {app.decidedBy}</p>}
      </div>

      <Dialog open={approve} onClose={() => setApprove(false)} title={`Approve ${app.businessName}`} footer={<>
        <Button variant="secondary" onClick={() => setApprove(false)}>Cancel</Button>
        <Button variant="brand" onClick={() => { data.decide(app.id, { kind: "approve", planId, trialDays: Math.max(0, Number(trial) || 0) }).then(() => { setApprove(false); toast(data.connected ? `${app.businessName} approved · the owner can sign in now` : `${app.businessName} approved · welcome SMS sent (simulated)`); }, (err: unknown) => toast(err instanceof Error ? err.message : "Could not approve")); }}>Approve & start trial</Button>
      </>}>
        <div className="space-y-4">
          <Select label="Plan" value={planId} onChange={v => { setPlanId(v); setTrial(String(trialOf(v))); }} options={plans.map(p => ({ value: p.id, label: p.nameEn }))} />
          <TextInput label="Trial days" inputMode="numeric" value={trial} onChange={e => setTrial(e.target.value.replace(/\D/g, ""))} hint={`The plan comes with ${trialOf(planId)} days. ${data.connected ? "Change it here for this shop only." : "The shop becomes trialing and the owner gets a welcome SMS."}`} />
        </div>
      </Dialog>
      <ReasonDialog open={mode === "docs"} onClose={() => setMode(null)} label="Message to the applicant" title="Request documents" confirmLabel="Send request" body={data.connected ? "The applicant reads this on their application page, where they can answer and send files. It also goes by SMS and email once those are set up." : "The owner gets this message by SMS and email."} onConfirm={m => { data.decide(app.id, { kind: "docs", message: m }).then(() => toast(data.connected ? "Request sent · it waits under Docs requested until they answer" : "Document request sent (simulated)"), (err: unknown) => toast(err instanceof Error ? err.message : "Could not save")); }} />
      <ReasonDialog open={mode === "reject"} onClose={() => setMode(null)} danger label="Reason the applicant reads" title="Reject application" confirmLabel="Reject" body="The owner sees this reason. They can apply again." onConfirm={r => { data.decide(app.id, { kind: "reject", reason: r }).then(() => toast("Application rejected"), (err: unknown) => toast(err instanceof Error ? err.message : "Could not reject")); }} />
    </Sheet>
  );
}

