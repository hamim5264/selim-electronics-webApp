// Settings: which events notify whom and how; SMS sender, credits and templates (docs/phase-G §3, §5.3).
import { useEffect, useState } from "react";
import type { SmsOverview } from "@devengine/contracts/notices";
import { shopApi, shopConnected } from "../../../data/shop/connected";
import { errorText, useShopRun } from "../../../data/shop/actions";
import { NOTICE_KINDS, SMS_PACKS, buySmsTx, requestMaskingTx, saveSettingsTx, smsCreditBalance } from "../../../data/shop/config";
import { uid } from "../../../data/shop/base";
import { smsSegments, smsUsedThisMonth } from "../../../data/shop/ledger";
import { useShop, useShopTenant } from "../../../data/shop/store";
import type { AnyNoticeKind, NoticeChannel, NoticeKind, ShopSettings, SmsTemplate } from "../../../data/shop/types";
import { mockNow } from "../../../data/mock/store";
import { useEntitlement } from "../../../entitlements";
import { useLocale } from "../../../i18n";
import Button, { IconButton } from "../../../ui/Button";
import { Meter, StatusBadge } from "../../../ui/Display";
import { StickySaveBar, TextInput } from "../../../ui/Form";
import { Dialog } from "../../../ui/Sheet";
import { useConfirm } from "../../../ui/Confirm";
import { useToast } from "../../../ui/Toast";
import { Card, PlanNote, Textarea, useMerchantNav } from "../../kit";
import { useCan } from "../../access";
import { useSectionForm } from "..";
import SenderName from "./SenderName";

export const NOTICE_LABEL: Record<AnyNoticeKind, [string, string]> = {
  billing: ["Plan and payments", "প্ল্যান ও পেমেন্ট"], data: ["Your data", "আপনার ডেটা"],
  online_order: ["New online order", "নতুন অনলাইন অর্ডার"], low_stock: ["Low stock", "স্টক কম"], large_discount: ["Large discount", "বড় ছাড়"],
  void: ["Sale voided", "বিক্রি বাতিল"], khata_due: ["Khata overdue", "বাকি মেয়াদোত্তীর্ণ"], session_variance: ["Cash short or over", "ক্যাশ কম বা বেশি"], plan_usage: ["Plan usage 80% / 100%", "প্ল্যান ব্যবহার ৮০% / ১০০%"], leave_request: ["Leave requests", "ছুটির আবেদন"], support: ["Answers from DevEngine", "DevEngine-এর উত্তর"],
};
const CHANNELS: [NoticeChannel, string, string][] = [["in_app", "In app", "অ্যাপে"], ["sms", "SMS", "এসএমএস"], ["email", "Email", "ইমেইল"], ["push", "Push", "পুশ"]];

export function NotificationsSection() {
  const { tr, bn } = useLocale();
  const f = useSectionForm<ShopSettings["notify"]>("notifications", s => s.notify);
  const { value: v, setValue: setV } = f;
  const toggle = <K extends "to" | "channels">(kind: NoticeKind, key: K, item: ShopSettings["notify"]["rules"][NoticeKind][K][number]) => {
    const r = v.rules[kind];
    const list = r[key] as string[];
    const next = list.includes(item) ? list.filter(x => x !== item) : [...list, item];
    setV({ ...v, rules: { ...v.rules, [kind]: { ...r, [key]: next } } });
  };
  const chip = (on: boolean) => `inline-flex h-9 min-w-[44px] items-center justify-center rounded-lg border px-2.5 text-[12.5px] font-semibold ${on ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-600 hover:border-black"}`;
  return (
    <fieldset disabled={!f.writable} className="space-y-4">
      <Card title={tr("Events", "ঘটনা")} subtitle={shopConnected ? tr("SMS count toward your monthly SMS. Push needs the phone app.", "এসএমএস মাসিক এসএমএসের মধ্যে গোনা হয়। পুশের জন্য ফোনের অ্যাপ লাগে।") : tr("SMS, email and push are sent once the live service starts. In app works now.", "লাইভ সার্ভিস চালু হলে এসএমএস, ইমেইল ও পুশ যাবে। অ্যাপের ভেতরে এখনই কাজ করে।")} pad={false}>
        <ul className="divide-y divide-neutral-100">
          {NOTICE_KINDS.map(k => (
            <li key={k} className="space-y-2 px-4 py-3 sm:px-5">
              <div className="text-[14px] font-semibold">{tr(...NOTICE_LABEL[k])}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[12px] text-neutral-500">{tr("Tell", "জানাবে")}</span>
                {(["owner", "manager"] as const).map(w => <button key={w} type="button" aria-pressed={v.rules[k].to.includes(w)} onClick={() => toggle(k, "to", w)} className={chip(v.rules[k].to.includes(w))}>{w === "owner" ? tr("Owner", "মালিক") : tr("Managers", "ম্যানেজার")}</button>)}
                <span className="ml-2 mr-1 text-[12px] text-neutral-500">{tr("by", "মাধ্যমে")}</span>
                {CHANNELS.map(([c, en, b]) => <button key={c} type="button" aria-pressed={v.rules[k].channels.includes(c)} onClick={() => toggle(k, "channels", c)} className={chip(v.rules[k].channels.includes(c))}>{bn ? b : en}</button>)}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card title={tr("Large discount", "বড় ছাড়")}>
        <TextInput label={tr("Notify when a sale's discount is at least (%)", "বিক্রিতে ছাড় অন্তত এত % হলে জানাবে")} inputMode="numeric" value={String(v.largeDiscountPct)} onChange={e => setV({ ...v, largeDiscountPct: Math.min(100, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)) })} />
      </Card>
      <StickySaveBar dirty={f.dirty} saving={f.saving} onSave={() => f.save((d, x, base, c) => saveSettingsTx(d, "notifications", { notify: x }, base, c), undefined, x => ({ notify: x }))} onDiscard={f.discard} />
    </fieldset>
  );
}

const VARS = ["{shop}", "{customer}", "{amount}", "{invoice}", "{order}", "{link}", "{pay_link}", "{date}", "{offer}"];
/** Segment counter: Bangla is sent as Unicode (70 characters, or 67 per part); English 160 (153 per part). */
export function SegmentCount({ text }: { text: string }) {
  const { tr, num } = useLocale();
  const unicode = /[^\x00-\x7F]/.test(text);
  const len = [...text].length;
  const seg = text ? smsSegments(text) : 0;
  return <span className="text-[12px] text-neutral-500">{tr(`${len} characters · ${seg} SMS ${unicode ? "(Bangla: 70 per SMS, 67 when split)" : "(160 per SMS, 153 when split)"}`, `${num(len)} অক্ষর · ${num(seg)}টি এসএমএস ${unicode ? "(বাংলা: ৭০/এসএমএস, ভাগ হলে ৬৭)" : "(১৬০/এসএমএস, ভাগ হলে ১৫৩)"}`)}</span>;
}

/** Connected mode: what the server counted this month and what was bought. */
function useSmsOverview(): { sms: SmsOverview | null; error: string } {
  const t = useShopTenant();
  const [sms, setSms] = useState<SmsOverview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!shopConnected) return;
    let gone = false;
    shopApi<SmsOverview>(t, "GET", "/sms").then(x => { if (!gone) setSms(x); }, e => { if (!gone) setError(errorText(e)); });
    return () => { gone = true; };
  }, [t.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  return { sms, error };
}

export function SmsSection() {
  const can = useCan();
  const { go } = useMerchantNav();
  const { tr, num, money, date } = useLocale();
  const ent = useEntitlement();
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const { sms: server, error } = useSmsOverview();
  const own = useShop(d => d.smsCredits);
  const credits: { id: string; delta: number; reason: string; at: string }[] = shopConnected ? server?.ledger ?? [] : own;
  const here = useShop(d => smsUsedThisMonth(d, mockNow()));
  const used = shopConnected ? server?.used ?? 0 : here;
  const sms = useShop(d => d.settings.sms);
  const f = useSectionForm<SmsTemplate[]>("sms", s => s.sms.templates);
  const [edit, setEdit] = useState<SmsTemplate | null>(null);
  const [mask, setMask] = useState<string | null>(null);
  const [buy, setBuy] = useState(false);
  const limit = ent.limit("limit.sms_month");
  const balance = shopConnected ? server?.credits ?? 0 : smsCreditBalance({ smsCredits: own });
  if (!ent.can("khata.reminders_sms")) return <PlanNote>{tr("SMS needs a higher plan", "এসএমএসের জন্য বড় প্ল্যান লাগবে")}</PlanNote>;
  const act = (fn: () => void, msg: string) => { try { fn(); toast(msg); } catch (e) { toast(errorText(e), "error"); } };
  const saveTpl = () => {
    if (!edit) return;
    if (!edit.name.trim() || (!edit.en.trim() && !edit.bn.trim())) { toast(tr("Name the template and write the message", "টেমপ্লেটের নাম ও বার্তা লিখুন"), "error"); return; }
    f.setValue(f.value.some(t => t.id === edit.id) ? f.value.map(t => (t.id === edit.id ? edit : t)) : [...f.value, edit]); setEdit(null);
  };
  const STATUS: Record<ShopSettings["sms"]["maskingStatus"], [string, "neutral" | "brand" | "success" | "danger"]> = {
    none: [tr("Not requested", "আবেদন করা হয়নি"), "neutral"], requested: [tr("Waiting for BTRC approval", "BTRC অনুমোদনের অপেক্ষায়"), "brand"], approved: [tr("Approved", "অনুমোদিত"), "success"], rejected: [tr("Rejected", "বাতিল"), "danger"],
  };
  return (
    <div className="space-y-4">
      {error && <PlanNote>{error}</PlanNote>}
      {server && !server.live && <PlanNote>{tr("This server doesn't send SMS yet. Messages are recorded, not delivered.", "এই সার্ভারে এসএমএস পাঠানো এখনো চালু হয়নি। বার্তা লেখা থাকে, পৌঁছায় না।")}</PlanNote>}
      <Card title={tr("This month", "এই মাস")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="flex items-baseline justify-between text-[13px]"><span className="text-neutral-600">{tr("Plan allowance", "প্ল্যানের বরাদ্দ")}</span><b>{limit.unlimited ? tr("Unlimited", "সীমাহীন") : `${num(used)} / ${num(limit.max)}`}</b></div>
            {!limit.unlimited && <div className="mt-2"><Meter used={used} max={limit.max} state={limit.state} /></div>}
          </div>
          <div>
            <div className="flex items-baseline justify-between text-[13px]"><span className="text-neutral-600">{tr("Bought credits left", "কেনা ক্রেডিট বাকি")}</span><b>{num(balance)}</b></div>
            <p className="mt-1 text-[12px] text-neutral-500">{tr("Used only after the monthly allowance. They don't expire.", "মাসিক বরাদ্দ শেষ হলে ব্যবহার হয়। মেয়াদ শেষ হয় না।")}</p>
          </div>
        </div>
        {shopConnected ? can("billing.manage") && <div className="mt-4"><Button icon="plus" onClick={() => go("billing")}>{tr("Buy SMS", "এসএমএস কিনুন")}</Button></div>
          : <div className="mt-4 flex flex-wrap gap-2"><Button icon="plus" disabled={ent.effective.mode !== "full"} onClick={() => setBuy(true)}>{tr("Buy credits", "ক্রেডিট কিনুন")}</Button></div>}
        {credits.length > 0 && (
          <ul className="mt-4 divide-y divide-neutral-100 rounded-xl border border-neutral-200 text-[13px]">
            {credits.slice(0, 6).map(c => <li key={c.id} className="flex justify-between gap-3 px-3 py-2"><span>{c.reason === "purchase" ? tr(`Bought ${c.delta}`, `${num(c.delta)}টি কেনা`) : c.reason === "send" ? tr("Sent over the allowance", "বরাদ্দের বেশি পাঠানো") : c.reason === "refund" ? tr("Came back: not delivered", "ফেরত: পৌঁছায়নি") : c.reason === "adjust" ? tr("Changed by DevEngine", "DevEngine বদলেছে") : c.reason}</span><span className={c.delta > 0 ? "font-semibold" : "text-neutral-500"}>{c.delta > 0 ? "+" : ""}{num(c.delta)} · {date(c.at)}</span></li>)}
          </ul>
        )}
      </Card>
      <Card title={tr("Sender name", "প্রেরকের নাম")}>
        {shopConnected ? <SenderName /> : <div className="space-y-3 text-[13.5px]">
          <label className="flex items-start gap-3"><input type="radio" name="sender" className="mt-1 h-5 w-5 accent-black" checked={sms.sender === "shared"} onChange={() => run(d => ({ ...d, settings: { ...d.settings, sms: { ...d.settings.sms, sender: "shared" } } }))} disabled={ent.effective.mode !== "full"} />
            <span><b>{tr("DevEngine shared number", "DevEngine শেয়ার্ড নম্বর")}</b><br /><span className="text-neutral-500">{tr("Works now. Customers see a number, not your name.", "এখনই চলে। গ্রাহক আপনার নাম নয়, একটি নম্বর দেখবে।")}</span></span></label>
          <label className="flex items-start gap-3"><input type="radio" name="sender" className="mt-1 h-5 w-5 accent-black" checked={sms.sender === "masking"} onChange={() => setMask(sms.maskingId || "")} disabled={ent.effective.mode !== "full"} />
            <span className="min-w-0"><b>{tr("Your own name (masking)", "নিজের নাম (মাস্কিং)")}</b>{sms.maskingId && <> · <span className="font-mono">{sms.maskingId}</span> <StatusBadge tone={STATUS[sms.maskingStatus][1]}>{STATUS[sms.maskingStatus][0]}</StatusBadge></>}<br /><span className="text-neutral-500">{tr("Needs BTRC registration with your trade licence. Usually 7–15 working days.", "ট্রেড লাইসেন্সসহ BTRC নিবন্ধন লাগে। সাধারণত ৭–১৫ কর্মদিবস।")}</span></span></label>
        </div>}
      </Card>
      <Card title={tr("Templates", "টেমপ্লেট")} actions={f.writable && <Button size="sm" icon="plus" onClick={() => setEdit({ id: uid("tpl"), name: "", en: "", bn: "" })}>{tr("New template", "নতুন টেমপ্লেট")}</Button>} pad={false}>
        <ul className="divide-y divide-neutral-100">
          {f.value.map(t => (
            <li key={t.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold">{t.name}</div>
                <p className="mt-0.5 line-clamp-2 text-[12.5px] text-neutral-600">{t.en}</p>
                <p className="line-clamp-2 text-[12.5px] text-neutral-600">{t.bn}</p>
                <div className="mt-1 flex flex-wrap gap-x-4"><SegmentCount text={t.en} /><SegmentCount text={t.bn} /></div>
              </div>
              {f.writable && <><IconButton icon="sliders" label={tr("Edit", "এডিট")} onClick={() => setEdit(t)} /><IconButton icon="trash" label={tr("Delete", "মুছুন")} onClick={async () => { if (await confirm({ title: tr(`Delete "${t.name}"?`, `"${t.name}" মুছবেন?`), confirmLabel: tr("Delete", "মুছুন"), tone: "danger" })) f.setValue(f.value.filter(x => x.id !== t.id)); }} /></>}
            </li>
          ))}
        </ul>
      </Card>
      {edit && (
        <Dialog open onClose={() => setEdit(null)} title={tr("SMS template", "এসএমএস টেমপ্লেট")} size="lg"
          footer={<><Button variant="secondary" onClick={() => setEdit(null)}>{tr("Cancel", "বাতিল")}</Button><Button onClick={saveTpl}>{tr("Done", "ঠিক আছে")}</Button></>}>
          <div className="space-y-3">
            <TextInput label={tr("Name", "নাম")} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} />
            <div className="flex flex-wrap gap-1.5" aria-label={tr("Variables", "ভেরিয়েবল")}>{VARS.map(x => <button key={x} type="button" onClick={() => setEdit({ ...edit, en: edit.en + x })} className="h-8 rounded-lg bg-neutral-100 px-2 font-mono text-[12px] hover:bg-neutral-200">{x}</button>)}</div>
            <Textarea label={tr("English", "ইংরেজি")} value={edit.en} onChange={x => setEdit({ ...edit, en: x })} rows={3} />
            <SegmentCount text={edit.en} />
            <Textarea label={tr("Bangla", "বাংলা")} value={edit.bn} onChange={x => setEdit({ ...edit, bn: x })} rows={3} />
            <SegmentCount text={edit.bn} />
            <p className="text-[12px] text-neutral-500">{tr("Promotional messages are only sent between 9 am and 9 pm. Credits used = SMS parts × people.", "প্রচারমূলক বার্তা শুধু সকাল ৯টা থেকে রাত ৯টার মধ্যে যায়। খরচ = এসএমএসের অংশ × মানুষ।")}</p>
          </div>
        </Dialog>
      )}
      {mask !== null && (
        <Dialog open onClose={() => setMask(null)} title={tr("Request a sender name", "প্রেরকের নামের আবেদন")} size="sm"
          footer={<><Button variant="secondary" onClick={() => setMask(null)}>{tr("Cancel", "বাতিল")}</Button><Button onClick={() => act(() => { run((d, c) => requestMaskingTx(d, mask, c)); setMask(null); }, tr("Request sent. We'll tell you when BTRC approves it.", "আবেদন পাঠানো হয়েছে। BTRC অনুমোদন দিলে জানাব।"))}>{tr("Send request", "আবেদন পাঠান")}</Button></>}>
          <div className="space-y-3">
            <TextInput label={tr("Sender name (3–11 letters)", "প্রেরকের নাম (৩–১১ অক্ষর)")} maxLength={11} value={mask} onChange={e => setMask(e.target.value)} placeholder="SELIMELEC" />
            <p className="text-[12.5px] text-neutral-600">{tr("We send your trade licence and NID from your shop application to BTRC. Meanwhile SMS go from the shared number.", "আপনার আবেদনের ট্রেড লাইসেন্স ও এনআইডি BTRC-তে পাঠানো হবে। ততদিন শেয়ার্ড নম্বর থেকে এসএমএস যাবে।")}</p>
          </div>
        </Dialog>
      )}
      {buy && (
        <Dialog open onClose={() => setBuy(false)} title={tr("Buy SMS credits", "এসএমএস ক্রেডিট কিনুন")} size="sm">
          <div className="space-y-2">
            {SMS_PACKS.map(p => (
              <button key={p.credits} onClick={() => act(() => { run((d, c) => buySmsTx(d, p.credits, c)); setBuy(false); }, tr(`${p.credits} credits added (demo payment)`, `${num(p.credits)} ক্রেডিট যোগ হয়েছে (ডেমো পেমেন্ট)`))}
                className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-neutral-200 px-4 text-left hover:border-black">
                <span className="text-[14px] font-semibold">{num(p.credits)} SMS</span><span className="text-[13.5px]">{money(p.price)} <span className="text-neutral-500">· {money(Math.round(p.price / p.credits))}/SMS</span></span>
              </button>
            ))}
            <p className="pt-1 text-[12px] text-neutral-500">{tr("Paid with bKash or card from Plan & billing. Demo: added instantly.", "প্ল্যান ও বিল থেকে বিকাশ বা কার্ডে পরিশোধ। ডেমো: সাথে সাথে যোগ হয়।")}</p>
          </div>
        </Dialog>
      )}
      <StickySaveBar dirty={f.dirty} saving={f.saving} onSave={() => f.save((d, x, base, c) => saveSettingsTx(d, "sms", { sms: { ...d.settings.sms, templates: x } }, base, c), undefined, x => ({ sms: { templates: x } }))} onDiscard={f.discard} />
    </div>
  );
}
