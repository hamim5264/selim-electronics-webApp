// One plan: its instalments, what came in, and the guarantor.
import { useState } from "react";
import type { KistiDetail } from "@devengine/contracts/kisti";
import type { MessageDone } from "@devengine/contracts/khata";
import { refreshAfter, shopApi } from "../../data/shop/connected";
import { postOnce } from "../../data/shop/once";
import { useServerRecord } from "../../data/shop/serverList";
import { useSaving } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import { reloadMoney, usePrivateImage } from "../../data/shop/useMoney";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { TextInput, Toggle } from "../../ui/Form";
import Sheet, { Dialog } from "../../ui/Sheet";
import { ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan, useRoleAllows } from "../access";
import { Card, KV, Page, Textarea, useMerchantNav } from "../kit";
import PayFields, { CASH, payReady, useDrawer } from "../money/PayFields";
import { AmountField, methodLabel } from "../money/shared";
import { useTell } from "../money/useTell";
import { useCashDrawer } from "../print";
import { DUE, EVERY, GuarantorFields, PlanBadge, asDay, guarantorBody, guarantorReady, usePrintAgreement } from "./shared";

export default function KistiPlan({ id }: { id: string }) {
  const { tr, bn, money, num, date } = useLocale(), { go } = useMerchantNav(), { can: plan } = useEntitlement();
  const can = useCan(), allows = useRoleAllows(), t = useShopTenant(), tell = useTell(), settings = useShop(d => d.settings), printAgreement = usePrintAgreement();
  const { data: k, error, reload, show } = useServerRecord<KistiDetail>(`/kisti/${id}`);
  const [busy, saving] = useSaving();
  const [dialog, setDialog] = useState<null | "pay" | "edit" | "close" | "photo">(null);
  const back = { label: tr("Kisti", "কিস্তি"), to: "kisti" };
  if (!k) return <Page title={tr("Kisti", "কিস্তি")} back={back}>{error ? <ErrorState message={error} onRetry={reload} /> : <div className="space-y-3" role="status" aria-label={tr("Loading", "লোড হচ্ছে")}><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>}</Page>;
  const running = k.status === "running", makes = can("installments.create", { write: true }), edits = can("installments.edit", { write: true }), g = k.guarantor;
  const remind = (channel: "sms" | "whatsapp") => void saving(() => tell(channel, k.phone, () => postOnce<MessageDone>(t, `/kisti/${k.id}/remind`, { channel })));
  const link = (text: string, to: string, see: boolean) => (see ? <button onClick={() => go(to)} className="underline decoration-neutral-300 underline-offset-2 hover:decoration-black">{text}</button> : text);
  return (
    <Page title={k.name} back={back} subtitle={<span className="inline-flex flex-wrap items-center gap-2"><span className="font-mono">{k.number}</span> · {tr(...EVERY[k.every])} <PlanBadge k={k} /></span>}
      actions={<>
        <Button variant="secondary" icon="printer" onClick={() => printAgreement(k, settings)}>{tr("Agreement", "চুক্তি")}</Button>
        {edits && <Button variant="secondary" icon="settings" onClick={() => setDialog("edit")}>{tr("Change", "বদলান")}</Button>}
        {running && makes && <Button icon="banknote" onClick={() => setDialog("pay")}>{tr("Take an instalment", "কিস্তি নিন")}</Button>}
      </>}>
      {k.status === "cancelled" && <p className="rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-[13.5px] text-neutral-700">{tr("This plan was closed", "এই কিস্তি বন্ধ করা হয়েছে")}{k.closedAt && ` · ${date(k.closedAt, true)}`}{k.closeReason && ` · ${k.closeReason}`}. {tr("What is still owed is in the khata.", "যা বাকি আছে তা খাতায় আছে।")}</p>}
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-neutral-200 bg-white p-4 sm:grid-cols-4 sm:p-5">
        {([[tr("Left", "বাকি"), money(k.left), false], [tr("Paid", "পরিশোধ"), money(k.paid), false], [tr("Late", "বকেয়া"), money(k.late), k.late > 0], [tr("Next", "পরের কিস্তি"), k.nextDue ? money(k.nextAmount) : "—", false]] as [string, string, boolean][]).map(([a, b, red]) => <div key={a}><div className="text-[12px] text-neutral-500">{a}</div><div className={`text-[18px] font-bold tabular-nums ${red ? "text-red-600" : "text-black"}`}>{b}</div></div>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card title={tr("Instalments", "কিস্তিগুলো")} pad={false}>
            <ol className="divide-y divide-neutral-100 text-[13.5px]">
              {k.dues.map((d, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <span className="w-6 tabular-nums text-neutral-500">{num(i + 1)}</span>
                  <span className="min-w-0 flex-1">{date(asDay(d.dueOn))}{d.paid > 0 && d.left > 0 && <span className="block text-[12px] tabular-nums text-neutral-500">{tr("{a} paid", "{a} পরিশোধ", { a: money(d.paid) })}</span>}</span>
                  <span className="font-semibold tabular-nums">{money(d.amount)}</span>
                  <span className="w-24 text-right">{d.amount === 0 ? <StatusBadge>{tr("Dropped", "বাদ")}</StatusBadge> : k.status === "cancelled" && d.left > 0 ? <span className="text-neutral-400">—</span> : <StatusBadge tone={DUE[d.state][2]}>{tr(DUE[d.state][0], DUE[d.state][1])}</StatusBadge>}</span>
                </li>
              ))}
            </ol>
          </Card>
          <Card title={tr("Money that came in", "যত টাকা এসেছে")}>
            {k.payments.length ? (
              <ul className="space-y-2.5">
                {k.payments.map(p => <li key={p.id} className="flex items-start justify-between gap-3 text-[13px]"><span className="min-w-0"><span className="font-semibold text-black">{p.amount < 0 ? tr("Undone", "বাতিল") : p.kind === "returned" ? tr("Goods came back", "মাল ফেরত") : p.method ? methodLabel(p.method, bn) : tr("Khata", "খাতা")}</span>{p.note && <span className="text-neutral-600"> · {p.note}</span>}<span className="block text-[12px] text-neutral-500">{date(p.at, true)} · {p.by}</span></span><span className="font-semibold tabular-nums">{money(p.amount)}</span></li>)}
              </ul>
            ) : <p className="text-[13px] text-neutral-500">{tr("Nothing yet.", "এখনো কিছু আসেনি।")}</p>}
            {k.payments.length > 0 && <p className="mt-3 text-[12px] text-neutral-500">{tr("Taken by mistake? Undo the entry in the customer's khata: the plan follows.", "ভুলে নেওয়া? গ্রাহকের খাতায় এন্ট্রিটি বাতিল করুন: কিস্তি নিজে ঠিক হবে।")}</p>}
          </Card>
        </div>
        <div className="min-w-0 space-y-4">
          <Card title={tr("Details", "বিস্তারিত")}>
            <div className="divide-y divide-neutral-100">
              <KV k={tr("Customer", "গ্রাহক")} v={<>{link(k.name, `customers/${k.customerId}`, allows("customers.view"))}<a href={`tel:${k.phone}`} className="block text-[12px] font-normal tabular-nums text-neutral-500">{k.phone.replace("+880", "0")}</a></>} />
              <KV k={tr("Owes in all", "মোট বাকি (খাতা)")} v={money(k.due)} />
              <KV k={tr("Invoice", "চালান")} v={link(k.invoiceNo, `sales/${k.saleId}`, allows("sales.view"))} />
              <KV k={tr("Paid first", "শুরুতে দেওয়া")} v={money(k.down)} />
              <KV k={tr("On kisti", "কিস্তিতে")} v={money(k.principal)} />
              {k.charge > 0 && <KV k={tr("Kisti charge", "কিস্তি চার্জ")} v={money(k.charge)} />}
              {k.returned > 0 && <KV k={tr("Taken off", "বাদ গেছে")} v={money(k.returned)} />}
              {k.note && <KV k={tr("Note", "নোট")} v={k.note} />}
            </div>
          </Card>
          {running && makes && (
            <Card title={tr("Remind", "মনে করান")} subtitle={k.remind ? tr("The automatic reminder is on for this plan.", "এই কিস্তির স্বয়ংক্রিয় রিমাইন্ডার চালু।") : tr("The automatic reminder is off for this plan.", "এই কিস্তির স্বয়ংক্রিয় রিমাইন্ডার বন্ধ।")}>
              <div className="flex gap-2"><Button block variant="secondary" icon="send" loading={busy} disabled={!plan("khata.reminders_sms")} onClick={() => remind("sms")}>SMS</Button><Button block variant="secondary" icon="phone" disabled={busy || !plan("khata.reminders_whatsapp")} onClick={() => remind("whatsapp")}>WhatsApp</Button></div>
            </Card>
          )}
          {(g.name || g.phone || g.hasPhoto) && (
            <Card title={tr("Guarantor", "জামিনদার")}>
              <div className="divide-y divide-neutral-100">
                {g.name && <KV k={tr("Name", "নাম")} v={g.name} />}
                {g.phone && <KV k={tr("Mobile", "মোবাইল")} v={<a href={`tel:${g.phone}`}>{g.phone.replace("+880", "0")}</a>} />}
                {g.nid && <KV k="NID" v={<span className="font-mono text-[12.5px]">{g.nid}</span>} />}
                {g.address && <KV k={tr("Address", "ঠিকানা")} v={g.address} />}
              </div>
              {g.hasPhoto && (allows("installments.create") || allows("installments.edit")) && <Button size="sm" variant="secondary" icon="eye" onClick={() => setDialog("photo")}>{tr("Open the photo", "ছবি খুলুন")}</Button>}
            </Card>
          )}
          {running && edits && <Button block variant="ghost" onClick={() => setDialog("close")}>{tr("Close this plan", "এই কিস্তি বন্ধ করুন")}</Button>}
        </div>
      </div>
      {dialog === "pay" && <Pay k={k} onClose={() => setDialog(null)} onSaved={show} />}
      {dialog === "edit" && <Edit k={k} onClose={() => setDialog(null)} onSaved={show} />}
      {dialog === "close" && <ClosePlan k={k} onClose={() => setDialog(null)} onSaved={show} />}
      {dialog === "photo" && <PrivatePhoto title={tr("Guarantor", "জামিনদার")} path={`/kisti/${k.id}/photo`} onClose={() => setDialog(null)} />}
    </Page>
  );
}

/** A private picture: it is fetched when somebody opens it, and the server writes down who did. */
export function PrivatePhoto({ title, path, onClose }: { title: string; path: string; onClose: () => void }) {
  const { url, error } = usePrivateImage(path);
  return <Dialog open onClose={onClose} size="lg" title={title}>{url ? <img src={url} alt={title} className="mx-auto max-h-[70dvh] max-w-full rounded-xl" /> : error ? <ErrorState message={error} /> : <Skeleton className="h-64 w-full" />}</Dialog>;
}

type Props = { k: KistiDetail; onClose: () => void; onSaved: (k: KistiDetail) => void };

function Pay({ k, onClose, onSaved }: Props) {
  const { tr, money } = useLocale(), t = useShopTenant(), toast = useToast(), kick = useCashDrawer(), { activeBranch, branchId } = useMerchantNav();
  const [busy, saving] = useSaving();
  const asked = k.late + k.dueToday || k.nextAmount, here = branchId === "all" ? k.branchId : activeBranch.id;
  const [amount, setAmount] = useState(asked), [pay, setPay] = useState(CASH), [note, setNote] = useState(""), drawer = useDrawer(here, pay.method);
  const save = () => saving(async () => {
    const v = await postOnce<KistiDetail>(t, `/kisti/${k.id}/pay`, { amount, method: pay.method, trxId: pay.ref.trim() || undefined, branchId: here, sessionId: drawer?.id ?? null, note: note.trim() || undefined });
    if (pay.method === "cash") kick();
    void refreshAfter(t, ["customers", "sessions"]);
    void reloadMoney(t, "khata", "customer");
    toast(v.status === "finished" ? tr("Paid in full: the kisti is finished", "সব পরিশোধ: কিস্তি শেষ") : tr("{a} received", "{a} নেওয়া হয়েছে", { a: money(amount) }));
    onSaved(v);
    onClose();
  });
  return (
    <Sheet open onClose={onClose} title={tr("Take an instalment", "কিস্তি নিন")} footer={<Button block size="lg" loading={busy} disabled={!amount || amount > k.left || !payReady(pay)} onClick={() => void save()}>{tr("Save {a}", "{a} সংরক্ষণ", { a: money(amount) })}</Button>}>
      <div className="space-y-4">
        <AmountField paisa={amount} onChange={setAmount} autoFocus label={tr("Amount", "পরিমাণ")} quick={[...new Set([asked, k.nextAmount, k.left])].filter(n => n > 0)} />
        {amount > k.left ? <p role="alert" className="text-[12.5px] text-red-600">{tr("Only {a} is left on this plan.", "এই কিস্তিতে মাত্র {a} বাকি।", { a: money(k.left) })}</p> : <p className="text-[12.5px] text-neutral-600">{tr("Left after this: {a}", "এরপর বাকি: {a}", { a: money(k.left - amount) })}</p>}
        <PayFields value={pay} onChange={setPay} branchId={here} />
        <TextInput label={tr("Note (optional)", "নোট (ঐচ্ছিক)")} value={note} maxLength={200} onChange={e => setNote(e.target.value)} />
      </div>
    </Sheet>
  );
}

function Edit({ k, onClose, onSaved }: Props) {
  const { tr } = useLocale(), t = useShopTenant(), toast = useToast();
  const [busy, saving] = useSaving();
  const [g, setG] = useState({ name: k.guarantor.name ?? "", phone: k.guarantor.phone?.replace("+880", "0") ?? "", nid: k.guarantor.nid ?? "", address: k.guarantor.address ?? "" });
  const [photo, setPhoto] = useState<string>(), [remind, setRemind] = useState(k.remind), [note, setNote] = useState(k.note ?? "");
  const save = () => saving(async () => {
    onSaved(await shopApi<KistiDetail>(t, "PUT", `/kisti/${k.id}`, { guarantor: guarantorBody(g), guarantorPhoto: photo, remind, note: note.trim() || undefined }));
    toast(tr("Saved", "সংরক্ষিত"));
    onClose();
  });
  return (
    <Sheet open onClose={onClose} width={480} title={tr("Change {n}", "{n} বদলান", { n: k.number })} footer={<Button block size="lg" loading={busy} disabled={!guarantorReady(g)} onClick={() => void save()}>{tr("Save", "সংরক্ষণ")}</Button>}>
      <div className="space-y-4">
        <Toggle checked={remind} onChange={setRemind} label={tr("Remind the customer by itself", "গ্রাহককে নিজে থেকে মনে করিয়ে দিন")} />
        <GuarantorFields value={g} onChange={setG} photo={photo} onPhoto={setPhoto} hasPhoto={k.guarantor.hasPhoto} />
        <Textarea label={tr("Note", "নোট")} value={note} onChange={setNote} rows={2} />
      </div>
    </Sheet>
  );
}

function ClosePlan({ k, onClose, onSaved }: Props) {
  const { tr, money } = useLocale(), t = useShopTenant(), toast = useToast();
  const [busy, saving] = useSaving();
  const [reason, setReason] = useState(""), [off, setOff] = useState(false);
  const save = () => saving(async () => {
    const v = await postOnce<KistiDetail>(t, `/kisti/${k.id}/close`, { reason: reason.trim(), chargeOff: off });
    if (off) { void refreshAfter(t, ["customers"]); void reloadMoney(t, "khata", "customer"); }
    toast(tr("Plan closed", "কিস্তি বন্ধ হয়েছে"));
    onSaved(v);
    onClose();
  });
  return (
    <Dialog open onClose={onClose} size="sm" title={tr("Close this plan", "এই কিস্তি বন্ধ করুন")} footer={<><Button variant="ghost" onClick={onClose}>{tr("Keep it", "রাখুন")}</Button><Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={() => void save()}>{tr("Close the plan", "কিস্তি বন্ধ")}</Button></>}>
      <div className="space-y-3">
        <p className="text-[13.5px] text-neutral-600">{tr("The dates go away. The customer still owes {a} in the khata.", "তারিখগুলো থাকবে না। গ্রাহকের খাতায় {a} বাকি থাকবে।", { a: money(off ? Math.max(0, k.due - k.charge) : k.due) })}</p>
        {k.charge > 0 && <Toggle checked={off} onChange={setOff} label={tr("Take the kisti charge off too ({a})", "কিস্তি চার্জও বাদ দিন ({a})", { a: money(k.charge) })} />}
        <Textarea label={tr("Reason", "কারণ")} value={reason} onChange={setReason} rows={2} />
      </div>
    </Dialog>
  );
}
