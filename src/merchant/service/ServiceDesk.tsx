// Service desk: warranty claims and repair jobs. Routes (after /service): [] · warranty · late
// · new[/claim|repair][/serial|sale|customer/<id>[/<line>]] · <job id>
import { useState } from "react";
import type { JobPage, JobRow } from "@devengine/contracts/service";
import { JOB_STATUS, OPEN_STATUS } from "@devengine/core/service";
import { shopApi } from "../../data/shop/connected";
import { useServerList, useTyped, withQuery } from "../../data/shop/serverList";
import { useShopTenant } from "../../data/shop/store";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { useCan } from "../access";
import { FilterSelect, Page, SearchBox, Tabs, branchLabel, useMerchantNav, useScanner } from "../kit";
import JobForm from "./JobForm";
import JobScreen from "./JobScreen";
import WarrantyCheck from "./WarrantyCheck";
import { JobBadge, KIND, STATUS, localPhone, useTechnicians } from "./shared";

export default function ServiceDesk({ sub }: { sub: string[] }) {
  const [head, ...rest] = sub;
  if (head === "new") return <JobForm key={sub.join("/")} from={rest} />;
  if (head === "warranty") return <WarrantyCheck />;
  return head && head !== "late" ? <JobScreen key={head} id={head} /> : <JobList late={head === "late"} />;
}

export function ServiceTabs({ value }: { value: "jobs" | "warranty" }) {
  const { tr } = useLocale(), { go } = useMerchantNav();
  return <Tabs value={value} onChange={v => go(v === "jobs" ? "service" : "service/warranty")} tabs={[{ value: "jobs", label: tr("Jobs", "কাজ") }, { value: "warranty", label: tr("Check warranty", "ওয়ারেন্টি দেখুন") }]} />;
}

function JobList({ late: startLate }: { late: boolean }) {
  const { tr, bn, num, date } = useLocale();
  const { go, branchId, branchOf } = useMerchantNav();
  const { can: plan } = useEntitlement();
  const can = useCan(), t = useShopTenant();
  const people = useTechnicians();
  const [q, setQ] = useState(""), [show, setShow] = useState(startLate ? "late" : "open"), [tech, setTech] = useState("all"), [kind, setKind] = useState("all");
  const typed = useTyped(toAsciiDigits(q));
  // somebody who looks for a number wants that job, finished or not
  const view = typed && show === "open" ? "all" : show;
  const list = useServerList<JobPage>(withQuery("/service/jobs", {
    limit: 50, q: typed, branchId: branchId === "all" ? "" : branchId, technicianId: tech === "all" ? "" : tech, kind: kind === "all" ? "" : kind,
    late: view === "late", open: view === "open", status: ["open", "late", "all"].includes(view) ? "" : view,
  }));
  useScanner(code => {
    setQ(code);
    // the slip's barcode opens its job at once
    void shopApi<JobPage>(t, "GET", withQuery("/service/jobs", { q: code, limit: 2 })).then(p => { if (p.items.length === 1) go(`service/${p.items[0].id}`); }, () => undefined);
  });
  const counts = list.first?.counts, n = (s: string) => counts?.status[s] ?? 0, open = OPEN_STATUS.reduce((a, s) => a + n(s), 0);
  const figure = (v: number) => (counts ? num(v) : "…");
  const makes = can("service.create", { write: true }) && (plan("service.repairs") || plan("service.warranty"));
  const columns: Column<JobRow>[] = [
    { key: "n", header: tr("Job", "কাজ"), render: j => <span><span className="block font-mono text-[13px] font-semibold text-black">{j.number}</span><span className="text-[12px] text-neutral-500">{tr(KIND[j.kind][0], KIND[j.kind][1])} · {date(j.createdAt)}</span></span> },
    { key: "d", header: tr("Device", "জিনিস"), render: j => <span><span className="block font-medium text-black">{j.device}</span><span className="line-clamp-1 text-[12px] text-neutral-500">{j.problem}</span></span> },
    { key: "c", header: tr("Customer", "গ্রাহক"), render: j => <span>{j.name}<span className="block text-[12px] tabular-nums text-neutral-500">{localPhone(j.phone)}</span></span> },
    { key: "t", header: tr("Technician", "টেকনিশিয়ান"), hideMd: true, render: j => j.technicianName ?? <span className="text-neutral-400">—</span> },
    ...(branchId === "all" ? [{ key: "b", header: tr("Branch", "শাখা"), hideMd: true, render: (j: JobRow) => branchLabel(branchOf(j.branchId), bn) }] : []),
    { key: "p", header: tr("Promised", "দেওয়ার কথা"), hideMd: true, render: j => (j.promisedOn ? date(j.promisedOn) : <span className="text-neutral-400">—</span>) },
    { key: "s", header: tr("Status", "অবস্থা"), render: j => <JobBadge status={j.status} late={j.late} /> },
  ];
  return (
    <Page title={tr("Service and warranty", "সার্ভিস ও ওয়ারেন্টি")} subtitle={tr("Devices that customers left with you, from the counter to the hand-over.", "গ্রাহকের জমা দেওয়া জিনিস: জমা থেকে হস্তান্তর পর্যন্ত।")}
      tabs={<ServiceTabs value="jobs" />} actions={makes && <Button icon="plus" onClick={() => go("service/new")}>{tr("New job", "নতুন কাজ")}</Button>}>
      <div className="grid grid-cols-3 gap-3">
        <StatCard label={tr("Open", "চলমান")} value={figure(open)} />
        <StatCard label={tr("Late", "দেরি")} value={figure(counts?.late ?? 0)} />
        <StatCard label={tr("Ready", "তৈরি")} value={figure(n("ready"))} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Job number, phone, name or IMEI", "কাজ নম্বর, ফোন, নাম বা IMEI")} />
        <FilterSelect label={tr("Status", "অবস্থা")} value={view} onChange={setShow} options={[
          { value: "open", label: tr("Open jobs", "চলমান কাজ") }, { value: "late", label: tr("Late", "দেরি") }, { value: "all", label: tr("All jobs", "সব কাজ") },
          ...JOB_STATUS.map(s => ({ value: s, label: `${tr(STATUS[s][0], STATUS[s][1])}${counts ? ` (${num(n(s))})` : ""}` })),
        ]} />
        <FilterSelect label={tr("Kind", "ধরন")} value={kind} onChange={setKind} options={[{ value: "all", label: tr("Claims and repairs", "ক্লেইম ও মেরামত") }, { value: "claim", label: tr(...KIND.claim) }, { value: "repair", label: tr(...KIND.repair) }]} />
        {people.length > 1 && <FilterSelect label={tr("Technician", "টেকনিশিয়ান")} value={tech} onChange={setTech} options={[{ value: "all", label: tr("Every technician", "সব টেকনিশিয়ান") }, ...people.map(p => ({ value: p.id, label: p.name }))]} />}
      </div>
      <DataView rows={list.rows} loading={list.loading && !list.rows} error={list.rows ? null : list.error || null} onRetry={list.reload} columns={columns} rowKey={j => j.id} onRowClick={j => go(`service/${j.id}`)}
        empty={<EmptyState icon="settings" title={typed || view !== "open" || tech !== "all" || kind !== "all" ? tr("No jobs match", "কোনো কাজ মেলেনি") : tr("No open jobs", "চলমান কাজ নেই")}
          body={tr("When a customer brings something to repair or claims a warranty, start a job. The slip has a barcode, so you find it again by scanning.", "গ্রাহক মেরামত বা ওয়ারেন্টির জন্য কিছু আনলে একটি কাজ শুরু করুন। স্লিপে বারকোড থাকে, স্ক্যান করলেই খুঁজে পাবেন।")}
          action={makes && !typed && <Button icon="plus" onClick={() => go("service/new")}>{tr("New job", "নতুন কাজ")}</Button>} />}
        renderCard={j => (
          <div className="space-y-1">
            <div className="flex flex-wrap items-start justify-between gap-2"><span className="font-mono text-[13px] font-semibold text-black">{j.number}</span><JobBadge status={j.status} late={j.late} /></div>
            <p className="text-[14px] font-medium text-black">{j.device}</p>
            <p className="line-clamp-1 text-[12.5px] text-neutral-600">{j.problem}</p>
            <p className="text-[12.5px] text-neutral-500">{[j.name, localPhone(j.phone), j.technicianName].filter(Boolean).join(" · ")}</p>
          </div>
        )} />
      {list.error && list.rows && <p role="alert" className="text-[13px] text-red-600">{list.error}</p>}
      {list.more && <div className="flex justify-center"><Button variant="secondary" onClick={list.more}>{tr("Show more", "আরও দেখান")}</Button></div>}
    </Page>
  );
}
