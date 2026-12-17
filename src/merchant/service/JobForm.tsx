// Taking a device in: whose it is, what it is, what is wrong with it. It ends with the printed slip.
import { useState } from "react";
import type { JobDetail, WarrantyHit } from "@devengine/contracts/service";
import type { JobKind } from "@devengine/core/service";
import { shopApi } from "../../data/shop/connected";
import { postOnce } from "../../data/shop/once";
import { useServerRecord } from "../../data/shop/serverList";
import { useSaving } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import { errorText } from "../../data/shop/actions";
import { reloadMoney } from "../../data/shop/useMoney";
import { refreshAfter } from "../../data/shop/connected";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import { toAsciiDigits } from "../../i18n/format";
import type { SerialStory } from "@devengine/contracts/serials";
import type { SaleDetail } from "@devengine/contracts/sales";
import Button from "../../ui/Button";
import { SegmentedControl } from "../../ui/Display";
import { MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useActor, useCan } from "../access";
import { BranchSelect } from "../inventory/shared";
import { Card, Page, Textarea, branchLabel, useMerchantNav } from "../kit";
import PayFields, { CASH, payReady, useDrawer, type PayChoice } from "../money/PayFields";
import PhotoField from "../money/PhotoField";
import { CustomerPicker } from "../pos/Pickers";
import { WarrantySearch } from "./WarrantyCheck";
import { KIND, localPhone, useTechnicians } from "./shared";
import { printSlip } from "./slips";

/** What was bought here: the claim or repair hangs on it. */
type Bought = { serialId: string | null; saleId: string | null; saleLine: number | null; name: string; serialNo: string | null; until: string | null };

export default function JobForm({ from }: { from: string[] }) {
  const { tr, bn, date } = useLocale();
  const { go, activeBranch, branches } = useMerchantNav();
  const { can: plan } = useEntitlement();
  const can = useCan(), t = useShopTenant(), toast = useToast(), { member } = useActor();
  const settings = useShop(d => d.settings), customers = useShop(d => d.customers);
  const people = useTechnicians();
  const [busy, saving] = useSaving();
  const first = from[0] === "claim" || from[0] === "repair" ? (from[0] as JobKind) : null;
  const [what, id, line] = first ? from.slice(1) : from;
  const [kind, setKind] = useState<JobKind>(first ?? (plan("service.repairs") ? "repair" : "claim"));
  const [branch, setBranch] = useState(activeBranch.id);
  const [bought, setBought] = useState<Bought | null>(null), [cleared, setCleared] = useState(false), [finding, setFinding] = useState(false);
  const [cid, setCid] = useState<string | null>(what === "customer" ? id : null), [picking, setPicking] = useState(false);
  const [name, setName] = useState(""), [phone, setPhone] = useState("");
  const [device, setDevice] = useState(""), [serialNo, setSerialNo] = useState(""), [problem, setProblem] = useState(""), [condition, setCondition] = useState(""), [accessories, setAccessories] = useState("");
  const [tech, setTech] = useState(""), [promised, setPromised] = useState(""), [estimate, setEstimate] = useState(0), [charge, setCharge] = useState(0);
  const [advance, setAdvance] = useState(0), [pay, setPay] = useState<PayChoice>(CASH);
  const [photos, setPhotos] = useState<string[]>([]), [print, setPrint] = useState(true);

  // started from a serial or an invoice: what it is comes from there
  const serial = useServerRecord<SerialStory>(what === "serial" ? `/stock/serials/${id}` : null);
  const sale = useServerRecord<SaleDetail>(what === "sale" ? `/sales/${id}` : null);
  const given: Bought | null = serial.data ? { serialId: serial.data.item.id, saleId: serial.data.item.saleId, saleLine: null, name: serial.data.item.productName, serialNo: serial.data.item.serial, until: serial.data.item.warrantyUntil }
    : sale.data ? { serialId: null, saleId: sale.data.sale.id, saleLine: Number(line ?? 0), name: sale.data.sale.lines[Number(line ?? 0)]?.nameSnapshot ?? "", serialNo: null, until: null } : null;
  const item = bought ?? (cleared ? null : given);
  const owner = cid ?? (item && !cleared ? serial.data?.customer?.id ?? sale.data?.sale.customerId ?? null : null);
  const c = customers.find(x => x.id === owner);
  const drawer = useDrawer(branch, pay.method);
  const source = what === "serial" ? serial : what === "sale" ? sale : null;
  const back = { label: tr("Service and warranty", "সার্ভিস ও ওয়ারেন্টি"), to: "service" };
  if (source && !source.data) return <Page title={tr("New job", "নতুন কাজ")} back={back} wide={false}>{source.error ? <ErrorState message={source.error} onRetry={source.reload} /> : <Skeleton className="h-64 w-full" />}</Page>;

  const digits = toAsciiDigits(phone).replace(/\D/g, "");
  const whose = !!owner || name.trim().length > 1 || digits.length >= 11;
  const allowed = plan(kind === "claim" ? "service.warranty" : "service.repairs") && can("service.create", { write: true });
  const ready = allowed && whose && (!!item || device.trim().length > 1) && problem.trim().length > 1 && (!advance || (payReady(pay) && (!!owner || digits.length >= 11)));

  const pickHit = (h: WarrantyHit) => {
    setBought({ serialId: h.serialId, saleId: h.saleId, saleLine: h.serialId ? null : h.saleLine, name: h.productName, serialNo: h.serialNo, until: h.warrantyUntil });
    if (h.customer && !cid && !name && !phone) setCid(h.customer.id);
    if (h.state === "in" && plan("service.warranty")) setKind("claim");
    setFinding(false);
  };
  const save = () => saving(async () => {
    const job = await postOnce<JobDetail>(t, "/service/jobs", {
      kind, branchId: branch, serialId: item?.serialId ?? null, saleId: item?.serialId ? null : item?.saleId ?? null, saleLine: item?.serialId ? null : item?.saleLine ?? null, productId: null,
      customerId: owner, name: owner ? "" : name.trim(), phone: owner ? "" : toAsciiDigits(phone).trim(), device: item ? "" : device.trim(), serialNo: item ? undefined : toAsciiDigits(serialNo).trim() || undefined,
      problem: problem.trim(), condition: condition.trim() || undefined, accessories: accessories.trim() || undefined, technicianId: tech || null, promisedOn: promised || null, estimate: estimate || null, serviceCharge: charge, supplierId: null,
      advance: advance ? { amount: advance, method: pay.method, trxId: pay.ref.trim() || undefined, sessionId: drawer?.id ?? null } : null,
    });
    // the job is saved: a photo that fails is added again from its page
    for (const photo of photos) await shopApi(t, "POST", `/service/jobs/${job.id}/photos`, { photo }).catch(e => toast(tr("A photo wasn't saved: {e}", "একটি ছবি সংরক্ষণ হয়নি: {e}", { e: errorText(e) }), "error"));
    if (advance) { void refreshAfter(t, ["customers", "sessions"]); void reloadMoney(t, "khata"); }
    toast(tr("Job {n} started", "কাজ {n} শুরু হয়েছে", { n: job.number }));
    if (print) printSlip(job, settings, branchLabel(branches.find(b => b.id === job.branchId), bn), "intake");
    go(`service/${job.id}`);
  });

  return (
    <Page title={tr("New job", "নতুন কাজ")} back={back} wide={false}>
      {plan("service.repairs") && plan("service.warranty") && <SegmentedControl<JobKind> value={kind} onChange={setKind} options={[{ value: "repair", label: tr(...KIND.repair) }, { value: "claim", label: tr(...KIND.claim) }]} />}
      <Card title={tr("What came in", "কী এসেছে")}>
        {item ? (
          <div className="flex items-start justify-between gap-3 rounded-xl bg-neutral-50 p-3.5">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-black">{item.name}</p>
              {item.serialNo && <p className="break-all font-mono text-[12.5px] text-neutral-700">{item.serialNo}</p>}
              <p className="text-[12.5px] text-neutral-600">{item.until ? (new Date(item.until) >= new Date() ? tr("Under warranty until {d}", "{d} পর্যন্ত ওয়ারেন্টি আছে", { d: date(item.until) }) : tr("The warranty ended on {d}", "ওয়ারেন্টি {d} তারিখে শেষ", { d: date(item.until) })) : tr("Bought here", "এখান থেকে কেনা")}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => { setBought(null); setCleared(true); }}>{tr("Change", "বদলান")}</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <Button variant="secondary" icon="search" onClick={() => setFinding(true)}>{tr("Bought here? Find it by IMEI or invoice", "এখান থেকে কেনা? IMEI বা চালান দিয়ে খুঁজুন")}</Button>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label={tr("Device", "জিনিস")} value={device} maxLength={200} onChange={e => setDevice(e.target.value)} placeholder={tr("e.g. Samsung A12, black", "যেমন Samsung A12, কালো")} />
              <TextInput label={tr("IMEI or serial (optional)", "IMEI বা সিরিয়াল (ঐচ্ছিক)")} value={serialNo} maxLength={80} onChange={e => setSerialNo(e.target.value)} />
            </div>
          </div>
        )}
        <div className="mt-3 space-y-3">
          <Textarea label={tr("What is wrong", "কী সমস্যা")} value={problem} onChange={setProblem} rows={2} />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput label={tr("Condition when it came (optional)", "জমার সময় অবস্থা (ঐচ্ছিক)")} value={condition} maxLength={500} onChange={e => setCondition(e.target.value)} placeholder={tr("Scratches, broken glass…", "দাগ, ভাঙা গ্লাস…")} />
            <TextInput label={tr("What came with it (optional)", "সাথে কী ছিল (ঐচ্ছিক)")} value={accessories} maxLength={500} onChange={e => setAccessories(e.target.value)} placeholder={tr("Charger, SIM, cover…", "চার্জার, সিম, কভার…")} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[...photos, ...(photos.length < 4 ? [undefined] : [])].map((p, i) => <PhotoField key={i} label={tr("Photo {n}", "ছবি {n}", { n: i + 1 })} value={p} onChange={v => setPhotos(list => (v ? [...list, v] : list.filter((_, j) => j !== i)))} />)}
          </div>
        </div>
      </Card>
      <Card title={tr("Customer", "গ্রাহক")}>
        {owner ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-neutral-50 p-3.5">
            <span className="min-w-0"><span className="block truncate text-[14px] font-semibold text-black">{c ? (bn && c.nameBn ? c.nameBn : c.nameEn) : serial.data?.customer?.name ?? sale.data?.customer?.nameEn ?? tr("The customer of the sale", "বিক্রির গ্রাহক")}</span>{c && <span className="text-[12.5px] tabular-nums text-neutral-600">{localPhone(c.phone)}</span>}</span>
            <Button size="sm" variant="ghost" onClick={() => setPicking(true)}>{tr("Change", "বদলান")}</Button>
          </div>
        ) : (
          <div className="space-y-3">
            {can("customers.view") && <Button variant="secondary" icon="user" onClick={() => setPicking(true)}>{tr("Pick a saved customer", "সংরক্ষিত গ্রাহক বাছুন")}</Button>}
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label={tr("Name", "নাম")} value={name} maxLength={160} onChange={e => setName(e.target.value)} />
              <TextInput label={tr("Mobile", "মোবাইল")} inputMode="tel" value={phone} maxLength={30} onChange={e => setPhone(e.target.value)} placeholder="01XXXXXXXXX" />
            </div>
          </div>
        )}
      </Card>
      <Card title={tr("The work", "কাজ")}>
        <div className="grid gap-3 sm:grid-cols-2">
          {branches.length > 1 && <BranchSelect label={tr("Branch", "শাখা")} value={branch} onChange={setBranch} />}
          <Select label={tr("Technician", "টেকনিশিয়ান")} value={tech} onChange={setTech} options={[{ value: "", label: tr("Nobody yet", "এখনো কেউ নয়") }, ...people.map(p => ({ value: p.id, label: p.id === member.id ? `${p.name} (${tr("me", "আমি")})` : p.name }))]} />
          <TextInput type="date" label={tr("Promised date (optional)", "দেওয়ার তারিখ (ঐচ্ছিক)")} value={promised} onChange={e => setPromised(e.target.value)} />
          <MoneyInput label={tr("Estimate (optional)", "আনুমানিক খরচ (ঐচ্ছিক)")} paisa={estimate} onChange={setEstimate} />
          <MoneyInput label={tr("Service charge", "সার্ভিস চার্জ")} paisa={charge} onChange={setCharge} hint={tr("It can be changed until the hand-over.", "হস্তান্তর পর্যন্ত বদলানো যায়।")} />
          <MoneyInput label={tr("Advance taken now", "এখন নেওয়া অগ্রিম")} paisa={advance} onChange={setAdvance} hint={tr("It goes to the customer's khata and pays the bill.", "গ্রাহকের খাতায় জমা হয় এবং বিলে কাটা যায়।")} />
        </div>
        {advance > 0 && <div className="mt-3"><PayFields value={pay} onChange={setPay} branchId={branch} />{!owner && digits.length < 11 && <p className="mt-2 text-[12.5px] text-amber-700">{tr("An advance needs the customer's mobile number.", "অগ্রিমের জন্য গ্রাহকের মোবাইল নম্বর লাগবে।")}</p>}</div>}
      </Card>
      {!allowed && <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-800">{tr("Your plan or role can't start this kind of job.", "আপনার প্ল্যান বা রোলে এই কাজ শুরু করা যায় না।")}</p>}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Toggle checked={print} onChange={setPrint} label={tr("Print the slip", "স্লিপ প্রিন্ট করুন")} />
        <Button size="lg" icon="check" loading={busy} disabled={!ready} onClick={() => void save()}>{tr("Take it in", "জমা নিন")}</Button>
      </div>
      <Dialog open={finding} onClose={() => setFinding(false)} size="lg" title={tr("Find what they bought", "কেনা জিনিস খুঁজুন")}>{finding && <WarrantySearch onPick={pickHit} pickLabel={tr("This one", "এটিই")} />}</Dialog>
      <CustomerPicker open={picking} onClose={() => setPicking(false)} onPick={x => { setCid(x.id); setPicking(false); }} />
    </Page>
  );
}
