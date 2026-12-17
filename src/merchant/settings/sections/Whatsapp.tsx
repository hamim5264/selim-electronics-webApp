// Settings → WhatsApp Business: the shop's own number at Meta (Cloud API), the templates Meta approved, and which
// messages go that way first. Keys are typed in once and never shown again.
import { useState } from "react";
import { WA_USES, WA_VARS, waTemplateOk, type WaTemplate, type WaTemplates, type WaUse } from "@devengine/core/growth";
import type { GrowthView, WhatsappConnectInput, WhatsappTestInput } from "@devengine/contracts/growth";
import { errorText } from "../../../data/shop/actions";
import { shopApi } from "../../../data/shop/connected";
import { useSaving } from "../../../data/shop/shopActions";
import { useShopTenant } from "../../../data/shop/store";
import { FeatureGate } from "../../../entitlements/ui";
import { useLocale } from "../../../i18n";
import Button from "../../../ui/Button";
import { useConfirm, usePrompt } from "../../../ui/Confirm";
import { SegmentedControl, StatusBadge } from "../../../ui/Display";
import { Select, TextInput, Toggle } from "../../../ui/Form";
import { useToast } from "../../../ui/Toast";
import { useCan } from "../../access";
import { CopyLine, SaveRow, WithGrowth, useDraftOf, type Growth } from "../../growth/useGrowth";
import { Card, useWritable } from "../../kit";

const USE: Record<WaUse, [string, string]> = { receipt: ["Receipts", "রসিদ"], reminder: ["Due reminders", "বাকির রিমাইন্ডার"], order: ["Order messages", "অর্ডারের মেসেজ"] };
const LANGS = [{ value: "bn", label: "বাংলা (bn)" }, { value: "en", label: "English (en)" }, { value: "en_US", label: "English US (en_US)" }, { value: "en_GB", label: "English UK (en_GB)" }];

export default function WhatsappSection() {
  return <FeatureGate feature="messages.whatsapp_api"><WithGrowth>{g => <Parts g={g} />}</WithGrowth></FeatureGate>;
}
function Parts({ g }: { g: Growth }) {
  const { tr } = useLocale();
  const can = useCan(), writable = useWritable() && can("settings.manage", { write: true });
  return (
    <fieldset disabled={!writable} className="space-y-4">
      <p className="rounded-xl bg-neutral-100 px-3 py-2.5 text-[13px] text-neutral-700">{tr("WhatsApp messages from your own number are billed to you by Meta, by kind of message and country. They use no SMS credit.", "নিজের নম্বর থেকে হোয়াটসঅ্যাপ মেসেজের খরচ মেটা সরাসরি আপনার কাছ থেকে নেয়, মেসেজের ধরন ও দেশ অনুযায়ী। এতে এসএমএস ক্রেডিট লাগে না।")}</p>
      <Connection g={g} />
      {g.view.whatsapp && <><Hook g={g} /><Templates key={g.view.whatsapp.connectedAt} g={g} /><Channels g={g} /></>}
    </fieldset>
  );
}

function Connection({ g }: { g: Growth }) {
  const { tr, date } = useLocale();
  const t = useShopTenant(), toast = useToast(), confirm = useConfirm();
  const [busy, saving] = useSaving();
  const wa = g.view.whatsapp;
  const [open, setOpen] = useState(!wa);
  const [v, setV] = useState({ phoneNumberId: wa?.phoneNumberId ?? "", businessId: wa?.businessId ?? "", accessToken: "", appSecret: "" });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value.trim() });
  const ok = /^\d{5,25}$/.test(v.phoneNumberId) && /^\d{5,25}$/.test(v.businessId) && (!!wa || (v.accessToken.length >= 20 && v.appSecret.length >= 20));
  const connect = () => void saving(async () => {
    const body: WhatsappConnectInput = { phoneNumberId: v.phoneNumberId, businessId: v.businessId, ...(v.accessToken ? { accessToken: v.accessToken } : {}), ...(v.appSecret ? { appSecret: v.appSecret } : {}) };
    g.setView(await shopApi<GrowthView>(t, "PUT", "/growth/whatsapp", body, undefined, 60_000));
    setV(x => ({ ...x, accessToken: "", appSecret: "" })); setOpen(false);
    toast(tr("WhatsApp is connected", "হোয়াটসঅ্যাপ যুক্ত হয়েছে"), "success");
  });
  const leave = async () => {
    if (!(await confirm({ title: tr("Disconnect WhatsApp?", "হোয়াটসঅ্যাপ বিচ্ছিন্ন করবেন?"), body: tr("The keys are deleted. Messages go by SMS again.", "কীগুলো মুছে যাবে। মেসেজ আবার এসএমএসে যাবে।"), confirmLabel: tr("Disconnect", "বিচ্ছিন্ন করুন"), tone: "danger" }))) return;
    void saving(async () => { g.setView(await shopApi<GrowthView>(t, "DELETE", "/growth/whatsapp")); setV({ phoneNumberId: "", businessId: "", accessToken: "", appSecret: "" }); setOpen(true); });
  };
  return (
    <Card title={tr("Your WhatsApp Business number", "আপনার হোয়াটসঅ্যাপ বিজনেস নম্বর")} actions={wa ? <StatusBadge tone={wa.problem ? "danger" : "success"}>{wa.problem ? tr("Needs attention", "দেখুন") : tr("Connected", "যুক্ত")}</StatusBadge> : <StatusBadge>{tr("Not connected", "যুক্ত নয়")}</StatusBadge>}>
      {wa && (
        <div className="space-y-1 text-[13.5px]">
          <p><b>{wa.number ?? wa.phoneNumberId}</b> · {tr(`connected ${date(wa.connectedAt)}`, `যুক্ত ${date(wa.connectedAt)}`)}</p>
          {wa.problem && <p role="alert" className="text-[13px] font-medium text-red-600">{wa.problem}</p>}
          {!open && <div className="flex flex-wrap gap-2 pt-2"><Button size="sm" variant="secondary" onClick={() => setOpen(true)}>{tr("Change the keys", "কী বদলান")}</Button><Button size="sm" variant="ghost" loading={busy} onClick={() => void leave()}>{tr("Disconnect", "বিচ্ছিন্ন করুন")}</Button></div>}
        </div>
      )}
      {open && (
        <div className="mt-3 space-y-3">
          {!wa && <p className="text-[13px] text-neutral-600">{tr("In Meta for Developers open your app → WhatsApp → API Setup. Make a permanent token for a system user, with the permissions whatsapp_business_messaging and whatsapp_business_management.", "Meta for Developers-এ আপনার অ্যাপ → WhatsApp → API Setup খুলুন। সিস্টেম ইউজারের স্থায়ী টোকেন বানান, whatsapp_business_messaging ও whatsapp_business_management অনুমতিসহ।")}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput label="Phone number ID" inputMode="numeric" value={v.phoneNumberId} onChange={set("phoneNumberId")} />
            <TextInput label="WhatsApp Business Account ID" inputMode="numeric" value={v.businessId} onChange={set("businessId")} />
            <TextInput label="Access token" type="password" autoComplete="off" value={v.accessToken} onChange={set("accessToken")} placeholder={wa ? tr("Leave empty to keep it", "একই রাখতে খালি রাখুন") : ""} />
            <TextInput label="App Secret" type="password" autoComplete="off" value={v.appSecret} onChange={set("appSecret")} placeholder={wa ? tr("Leave empty to keep it", "একই রাখতে খালি রাখুন") : ""} hint={tr("App settings → Basic. It proves that delivery reports come from Meta.", "App settings → Basic। ডেলিভারি রিপোর্ট যে মেটা থেকে এসেছে তা প্রমাণ করে।")} />
          </div>
          <div className="flex justify-end gap-2">{wa && <Button variant="ghost" onClick={() => setOpen(false)}>{tr("Cancel", "বাতিল")}</Button>}<Button loading={busy} disabled={!ok} onClick={connect}>{wa ? tr("Save", "সেভ") : tr("Connect", "যুক্ত করুন")}</Button></div>
        </div>
      )}
    </Card>
  );
}

function Hook({ g }: { g: Growth }) {
  const { tr, date } = useLocale();
  const t = useShopTenant();
  const [busy, saving] = useSaving();
  const wa = g.view.whatsapp!;
  return (
    <Card title={tr("Delivery reports", "ডেলিভারি রিপোর্ট")} subtitle={tr("Type these in at Meta: WhatsApp → Configuration → Webhook, then subscribe to “messages”.", "মেটায় লিখুন: WhatsApp → Configuration → Webhook, তারপর “messages” সাবস্ক্রাইব করুন।")}>
      <div className="space-y-3">
        <CopyLine label="Callback URL" value={wa.webhookUrl} />
        {wa.verifyToken ? <><CopyLine label="Verify token" value={wa.verifyToken} /><p className="text-[12.5px] font-medium text-amber-700">{tr("Copy it now: it is shown only this once.", "এখনই কপি করুন: এটি একবারই দেখানো হয়।")}</p></>
          : <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[13px] text-neutral-600">{wa.heardAt ? tr(`Last report from Meta: ${date(wa.heardAt, true)}`, `মেটার শেষ রিপোর্ট: ${date(wa.heardAt, true)}`) : tr("Nothing came from Meta yet.", "মেটা থেকে এখনো কিছু আসেনি।")}</span>
            <Button size="sm" variant="secondary" loading={busy} onClick={() => void saving(async () => g.setView(await shopApi<GrowthView>(t, "POST", "/growth/whatsapp/verify-token")))}>{tr("Make a new verify token", "নতুন verify token বানান")}</Button></div>}
      </div>
    </Card>
  );
}

const WORD: Record<string, [string, string]> = { customer: ["Customer's name", "গ্রাহকের নাম"], shop: ["Shop's name", "দোকানের নাম"], message: ["The whole message", "পুরো মেসেজ"], amount: ["Amount", "টাকা"], pay_link: ["Link to pay", "পরিশোধের লিংক"], order: ["Order number", "অর্ডার নম্বর"], courier: ["Courier", "কুরিয়ার"], tracking: ["Tracking link", "ট্র্যাকিং লিংক"] };
const blank = (): WaTemplate => ({ name: "", lang: "bn", params: [] });
function Templates({ g }: { g: Growth }) {
  const { tr, num } = useLocale();
  const t = useShopTenant(), toast = useToast(), ask = usePrompt();
  const [busy, saving] = useSaving();
  const wa = g.view.whatsapp!;
  const f = useDraftOf<WaTemplates>(wa.templates);
  const at = (u: WaUse) => f.value[u] ?? blank();
  const set = (u: WaUse, x: WaTemplate) => f.set(x.name || x.params.length ? { ...f.value, [u]: x } : Object.fromEntries(Object.entries(f.value).filter(([k]) => k !== u)));
  const ok = WA_USES.every(u => !f.value[u] || waTemplateOk(u, f.value[u]!));
  const save = () => void saving(async () => { g.setView(await shopApi<GrowthView>(t, "PUT", "/growth/whatsapp/templates", { templates: f.value })); toast(tr("Saved", "সেভ হয়েছে"), "success"); });
  const test = async (use: WaUse) => {
    const to = await ask({ title: tr("Send a test", "পরীক্ষামূলক মেসেজ"), body: tr("Meta bills it like a real message.", "মেটা আসল মেসেজের মতোই টাকা নেবে।"), label: tr("Mobile number with WhatsApp", "হোয়াটসঅ্যাপ আছে এমন নম্বর"), placeholder: "01XXXXXXXXX", inputMode: "tel", confirmLabel: tr("Send", "পাঠান") });
    if (!to) return;
    try { await shopApi(t, "POST", "/growth/whatsapp/test", { use, to } satisfies WhatsappTestInput); toast(tr("Meta took the message. Check the phone.", "মেটা মেসেজ নিয়েছে। ফোন দেখুন।"), "success"); } catch (e) { toast(errorText(e), "error"); }
  };
  return (
    <Card title={tr("Templates", "টেমপ্লেট")} subtitle={tr("Make them in WhatsApp Manager and wait until Meta approves them. Then type the name here and say which word goes into {{1}}, {{2}} …", "WhatsApp Manager-এ বানিয়ে মেটার অনুমোদন নিন। তারপর নাম লিখে বলুন {{1}}, {{2}}… এ কোন শব্দ যাবে।")}>
      <ul className="divide-y divide-neutral-100">{WA_USES.map(u => { const x = at(u), bad = !!f.value[u] && !waTemplateOk(u, x); return (
        <li key={u} className="space-y-3 py-4 first:pt-0">
          <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-[13.5px]">{tr(...USE[u])}</b>{wa.templates[u] && !f.dirty && <Button size="sm" variant="secondary" icon="send" onClick={() => void test(u)}>{tr("Send a test", "পরীক্ষা করুন")}</Button>}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput label={tr("Template name", "টেমপ্লেটের নাম")} value={x.name} onChange={e => set(u, { ...x, name: e.target.value.trim().toLowerCase() })} error={bad ? tr("Small letters, digits and _", "ছোট হাতের অক্ষর, সংখ্যা ও _") : undefined} placeholder="order_update" />
            <Select label={tr("Language at Meta", "মেটায় ভাষা")} value={x.lang} onChange={lang => set(u, { ...x, lang })} options={LANGS.some(l => l.value === x.lang) ? LANGS : [...LANGS, { value: x.lang, label: x.lang }]} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {x.params.map((p, i) => <span key={i} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 py-1 pl-2 pr-1 text-[12.5px]"><code>{`{{${num(i + 1)}}}`}</code>
              <select aria-label={tr(`Word ${i + 1}`, `শব্দ ${num(i + 1)}`)} className="bg-transparent py-1 font-medium outline-none" value={p} onChange={e => set(u, { ...x, params: x.params.map((q, k) => (k === i ? e.target.value : q)) })}>{WA_VARS[u].map(w => <option key={w} value={w}>{tr(...WORD[w])}</option>)}</select>
              <button type="button" aria-label={tr("Remove", "সরান")} className="px-1.5 text-neutral-500 hover:text-black" onClick={() => set(u, { ...x, params: x.params.filter((_, k) => k !== i) })}>×</button></span>)}
            {x.params.length < 10 && <Button size="sm" variant="ghost" icon="plus" onClick={() => set(u, { ...x, params: [...x.params, WA_VARS[u][Math.min(x.params.length, WA_VARS[u].length - 1)]] })}>{tr("Add a word", "শব্দ যোগ")}</Button>}
          </div>
        </li>
      ); })}</ul>
      <SaveRow dirty={f.dirty} busy={busy} ok={ok} onSave={save} onReset={f.reset} />
    </Card>
  );
}

function Channels({ g }: { g: Growth }) {
  const { tr } = useLocale();
  const f = useDraftOf({ channels: g.view.settings.channels, smsFallback: g.view.settings.smsFallback }), ready = g.view.whatsapp!.templates;
  return (
    <Card title={tr("What goes over WhatsApp", "কোনটি হোয়াটসঅ্যাপে যাবে")}>
      <ul className="space-y-3">{WA_USES.map(u => (
        <li key={u} className="flex flex-wrap items-center justify-between gap-2"><span className="text-[13.5px]">{tr(...USE[u])}{!ready[u] && <span className="block text-[12px] text-neutral-500">{tr("Needs a template first", "আগে টেমপ্লেট লাগবে")}</span>}</span>
          {ready[u] ? <SegmentedControl size="sm" value={f.value.channels[u]} onChange={v => f.set({ ...f.value, channels: { ...f.value.channels, [u]: v } })} options={[{ value: "sms", label: tr("SMS", "এসএমএস") }, { value: "whatsapp", label: "WhatsApp" }]} /> : <StatusBadge>{tr("SMS", "এসএমএস")}</StatusBadge>}</li>
      ))}</ul>
      <div className="mt-4"><Toggle checked={f.value.smsFallback} onChange={smsFallback => f.set({ ...f.value, smsFallback })} label={tr("Send an SMS when WhatsApp can't deliver", "হোয়াটসঅ্যাপে না গেলে এসএমএস পাঠান")} description={tr("One time, with your SMS credit", "একবার, আপনার এসএমএস ক্রেডিটে")} /></div>
      <SaveRow dirty={f.dirty} busy={g.busy} onSave={() => void g.save("channels", f.value)} onReset={f.reset} />
    </Card>
  );
}
