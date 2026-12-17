// The shop's couriers in connected mode. Which couriers exist, which keys they want and what they can do comes from
// Super Admin → Couriers, so this page never has to change for a new one. Keys go to the server and never come back.
import { useEffect, useState } from "react";
import type { CourierView, HookView, StoreList } from "@devengine/contracts/delivery";
import { errorText } from "../../data/shop/actions";
import { useOrderActions } from "../../data/shop/orderActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, PlanNote } from "../kit";
import { useOrderRights } from "../orders/shared";

export default function ServerCouriers() {
  const { tr, bn, date } = useLocale();
  const { can, planName } = useEntitlement();
  const toast = useToast();
  const confirm = useConfirm();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const { settings: writable } = useOrderRights();
  const couriers = useShop(d => d.couriers) ?? [];
  const [connecting, setConnecting] = useState<string | null>(null);
  const [hook, setHook] = useState<string | null>(null);
  const api = can("delivery.courier_api");
  const byKey = (k: string | null) => couriers.find(c => c.key === k);
  const title = (c: CourierView) => (bn ? c.nameBn : c.name);
  const help = (c: CourierView) => (bn && c.helpBn ? c.helpBn : c.help);

  const disconnect = (c: CourierView) => void saving(async () => {
    if (!(await confirm({ title: tr(`Disconnect ${c.name}?`, `${c.nameBn} বিচ্ছিন্ন করবেন?`), body: tr("Your keys are deleted. Parcels already on the road stay, but stop updating by themselves.", "আপনার কী মুছে যাবে। পথে থাকা পার্সেল থাকবে, তবে আপনাআপনি আপডেট হবে না।"), tone: "danger", confirmLabel: tr("Disconnect", "বিচ্ছিন্ন") }))) return;
    await actions.disconnect(c.key);
    toast(tr(`${c.name} disconnected`, `${c.nameBn} বিচ্ছিন্ন`), "success");
  });

  return (
    <div className="space-y-4">
      {!api && <PlanNote>{tr(`Connecting couriers by API (book from DevEngine, live tracking) is in the ${planName("delivery.courier_api", bn)} plan. On your plan, book on the courier's site and type the tracking number.`, `এপিআই দিয়ে কুরিয়ার যুক্ত করা (বুকিং, লাইভ ট্র্যাকিং) ${planName("delivery.courier_api", bn)} প্ল্যানে। আপনার প্ল্যানে কুরিয়ারের সাইটে বুক করে ট্র্যাকিং নম্বর লিখুন।`)}</PlanNote>}
      {couriers.length === 0 && <EmptyState icon="truck" title={tr("No couriers yet", "এখনো কোনো কুরিয়ার নেই")} />}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {couriers.map(c => {
          const a = c.account;
          return (
            <Card key={c.key}>
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-neutral-900 text-[13px] font-bold text-white">{c.name.slice(0, 2).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2"><span className="text-[14.5px] font-semibold text-black">{title(c)}</span>{a?.isDefault && <StatusBadge tone="brand" dot={false}>{tr("Default", "ডিফল্ট")}</StatusBadge>}{a?.sandbox && <StatusBadge tone="warning" dot={false}>{tr("Test server", "টেস্ট সার্ভার")}</StatusBadge>}{a?.status === "error" && <StatusBadge tone="danger">{tr("Keys refused", "কী নেয়নি")}</StatusBadge>}</span>
                  {help(c) && <span className="mt-0.5 block text-[12.5px] text-neutral-500">{help(c)}</span>}
                </span>
              </div>
              {a && c.api && (
                <div className="mt-3 space-y-2">
                  {a.problem && <p role="alert" className="text-[12.5px] font-semibold text-red-600">{a.problem}</p>}
                  <p className="text-[12.5px] text-neutral-600">{tr("Connected", "যুক্ত")} · {date(a.connectedAt)}{a.storeName ? ` · ${a.storeName}` : ""}</p>
                  {c.hasWebhook && <p className="text-[12px] text-neutral-500">{a.lastHookAt ? tr(`Last live update: ${date(a.lastHookAt, true)}`, `শেষ লাইভ আপডেট: ${date(a.lastHookAt, true)}`) : tr("No live update received yet", "এখনো কোনো লাইভ আপডেট আসেনি")}</p>}
                  {writable && <div className="flex flex-wrap gap-2">
                    {api && <Button size="sm" variant="secondary" icon="settings" onClick={() => setConnecting(c.key)}>{tr("Change keys", "কী বদলান")}</Button>}
                    {api && c.hasWebhook && <Button size="sm" variant="secondary" icon="zap" onClick={() => setHook(c.key)}>{tr("Live updates", "লাইভ আপডেট")}</Button>}
                    {api && !a.isDefault && <Button size="sm" variant="secondary" loading={busy} onClick={() => void saving(() => actions.makeDefault(c.key))}>{tr("Make default", "ডিফল্ট করুন")}</Button>}
                    <Button size="sm" variant="ghost" onClick={() => disconnect(c)}>{tr("Disconnect", "বিচ্ছিন্ন")}</Button>
                  </div>}
                </div>
              )}
              {!a && c.api && <div className="mt-3"><Button size="sm" icon="plus" disabled={!writable || !api} onClick={() => setConnecting(c.key)}>{tr("Connect", "যুক্ত করুন")}</Button></div>}
              {!c.api && <p className="mt-3 text-[12.5px] text-neutral-500">{tr("Always available: type the tracking number when you book.", "সবসময় ব্যবহার করা যায়: বুক করার সময় ট্র্যাকিং নম্বর লিখুন।")}</p>}
            </Card>
          );
        })}
      </div>
      <p className="text-[12px] text-neutral-500">{tr("Keys are checked with the courier and stored encrypted. Only the last four characters can be seen again.", "কী কুরিয়ারে যাচাই করে এনক্রিপ্ট করে রাখা হয়। পরে শুধু শেষ চার অক্ষর দেখা যায়।")}</p>
      {byKey(connecting) && <ConnectDialog courier={byKey(connecting)!} onClose={connected => { const k = connecting; setConnecting(null); if (connected && byKey(k)?.hasWebhook && !byKey(k)?.account?.lastHookAt) setHook(k); }} />}
      {byKey(hook) && <HookDialog courier={byKey(hook)!} onClose={() => setHook(null)} />}
    </div>
  );
}

function ConnectDialog({ courier: c, onClose }: { courier: CourierView; onClose: (connected: boolean) => void }) {
  const { tr, bn } = useLocale();
  const toast = useToast();
  const actions = useOrderActions();
  const [busy, saving] = useSaving();
  const had = c.account;
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(c.fields.filter(f => !f.secret).map(f => [f.key, had?.values[f.key] ?? ""])));
  const [sandbox, setSandbox] = useState(had?.sandbox ?? false);
  const [storeName, setStoreName] = useState(had?.storeName ?? "");
  const [stores, setStores] = useState<StoreList["items"] | null>(null);
  const [problem, setProblem] = useState("");
  const name = bn ? c.nameBn : c.name;
  const store = c.hasStores ? c.fields.find(f => f.store) : undefined;
  const has = (f: CourierView["fields"][number]) => !!values[f.key]?.trim() || f.optional || (f.secret && !!had?.values[f.key] && sandbox === had.sandbox);
  const keysReady = c.fields.every(f => f === store || has(f));
  const input = () => ({ sandbox, fields: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()])), storeName: storeName || undefined });
  const set = (k: string, v: string) => { setValues({ ...values, [k]: v }); setProblem(""); if (k !== store?.key) setStores(null); };
  const attempt = (fn: () => Promise<void>) => void saving(async () => { setProblem(""); try { await fn(); } catch (e) { setProblem(errorText(e)); } });
  const loadStores = () => attempt(async () => {
    const items = await actions.stores(c.key, input());
    setStores(items);
    const now = items.find(i => i.id === values[store!.key]) ?? items[0];
    setValues(v => ({ ...v, [store!.key]: now?.id ?? "" }));
    setStoreName(now?.name ?? "");
  });
  const connect = () => attempt(async () => {
    await actions.connect(c.key, input());
    toast(tr(`${c.name} connected`, `${c.nameBn} যুক্ত হয়েছে`), "success");
    onClose(true);
  });
  const ready = keysReady && (!store || !!values[store.key] || store.optional);
  return (
    <Dialog open onClose={() => onClose(false)} title={had ? tr(`${name}: keys`, `${name}: কী`) : tr(`Connect ${name}`, `${name} যুক্ত করুন`)}
      footer={<div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => onClose(false)}>{tr("Cancel", "বাতিল")}</Button>
        {store && !ready && !stores ? <Button loading={busy} disabled={!keysReady} onClick={loadStores}>{tr("Check the keys", "কী যাচাই করুন")}</Button> : <Button loading={busy} disabled={!ready} onClick={connect}>{tr("Test and connect", "যাচাই করে যুক্ত করুন")}</Button>}</div>}>
      <form className="space-y-3" autoComplete="off" onSubmit={e => e.preventDefault()}>
        {(c.help || c.website) && <p className="text-[12.5px] text-neutral-600">{bn && c.helpBn ? c.helpBn : c.help} {c.website && <a href={c.website} target="_blank" rel="noreferrer" className="font-semibold text-black underline">{tr("Open their site", "তাদের সাইট খুলুন")}</a>}</p>}
        {c.hasSandbox && <Toggle checked={sandbox} onChange={v => { setSandbox(v); setStores(null); setProblem(""); }} label={tr("Use their test server", "তাদের টেস্ট সার্ভার ব্যবহার করুন")} description={tr("For trying things out with test keys: no rider comes.", "টেস্ট কী দিয়ে পরীক্ষার জন্য: কেউ পার্সেল নিতে আসবে না।")} />}
        {c.fields.filter(f => f !== store).map(f => (
          <TextInput key={f.key} label={`${(bn && f.labelBn) || f.label}${f.optional ? tr(" (optional)", " (ঐচ্ছিক)") : ""}`} type={f.secret ? "password" : "text"} autoComplete={f.secret ? "new-password" : "off"} spellCheck={false} value={values[f.key] ?? ""}
            placeholder={f.secret && had?.values[f.key] ? had.values[f.key] : undefined} onChange={e => set(f.key, e.target.value)} hint={f.help ?? (f.secret && had?.values[f.key] ? tr("Leave it empty to keep the one you have", "আগেরটি রাখতে খালি রাখুন") : undefined)} />
        ))}
        {store && (stores ? (stores.length
          ? <Select label={(bn && store.labelBn) || store.label} value={values[store.key] ?? ""} options={stores.map(s => ({ value: s.id, label: s.name }))} onChange={id => { setValues({ ...values, [store.key]: id }); setStoreName(stores.find(s => s.id === id)?.name ?? ""); }} />
          : <p className="text-[12.5px] font-semibold text-red-600">{tr(`Add a pickup store in your ${name} panel first, then check again.`, `আগে ${name} প্যানেলে একটি পিকআপ স্টোর যোগ করুন, তারপর আবার যাচাই করুন।`)}</p>)
          : values[store.key] ? <p className="text-[12.5px] text-neutral-600">{(bn && store.labelBn) || store.label}: <strong className="text-black">{storeName || values[store.key]}</strong> · <button type="button" disabled={!keysReady || busy} className="font-semibold text-black underline disabled:opacity-40" onClick={loadStores}>{tr("Pick another", "অন্যটি বাছুন")}</button></p>
          : <p className="text-[12.5px] text-neutral-500">{tr("Your pickup stores show after the keys are checked.", "কী যাচাই হলে আপনার পিকআপ স্টোরগুলো দেখাবে।")}</p>)}
        {problem && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-700">{problem}</p>}
      </form>
    </Dialog>
  );
}

/** What to type into the courier's own panel, so that every step of a parcel arrives by itself. */
function HookDialog({ courier: c, onClose }: { courier: CourierView; onClose: () => void }) {
  const { tr, bn, date } = useLocale();
  const toast = useToast();
  const { webhook } = useOrderActions();
  const [h, setH] = useState<HookView | null>(null);
  const [error, setError] = useState("");
  const name = bn ? c.nameBn : c.name;
  useEffect(() => { webhook(c.key).then(setH, e => setError(errorText(e))); }, [webhook, c.key]);
  const row = (label: string, value: string) => (
    <div>
      <div className="mb-1 text-[12.5px] font-semibold text-neutral-800">{label}</div>
      <div className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-2 pl-3"><code className="min-w-0 flex-1 break-all text-[12px]">{value}</code>
        <button type="button" aria-label={tr(`Copy: ${label}`, `কপি: ${label}`)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg hover:bg-white" onClick={() => void navigator.clipboard.writeText(value).then(() => toast(tr("Copied", "কপি হয়েছে"), "success"))}><Icon name="copy" size={15} /></button></div>
    </div>
  );
  return (
    <Dialog open onClose={onClose} title={tr(`Live updates from ${name}`, `${name} থেকে লাইভ আপডেট`)} footer={<div className="flex justify-end"><Button onClick={onClose}>{tr("Done", "হয়ে গেছে")}</Button></div>}>
      <div className="space-y-3">
        <p className="text-[13px] text-neutral-600">{tr(`Paste this into the webhook (callback) settings of your ${name} panel. Then each step of a parcel shows here by itself. Without it DevEngine asks ${name} now and then, when it can.`, `আপনার ${name} প্যানেলের ওয়েবহুক (কলব্যাক) সেটিংসে এটি পেস্ট করুন। তাহলে পার্সেলের প্রতিটি ধাপ এখানে আপনাআপনি দেখাবে। না দিলে সম্ভব হলে ডেভইঞ্জিন নিজে মাঝে মাঝে জেনে নেয়।`)}</p>
        {!h && !error && <p className="text-[13px] text-neutral-500">{tr("Loading…", "লোড হচ্ছে…")}</p>}
        {error && <p role="alert" className="text-[12.5px] font-semibold text-red-600">{error}</p>}
        {h && <>
          {row(tr("Webhook address", "ওয়েবহুক ঠিকানা"), h.url)}
          {h.secret && row(h.header && h.header !== "Authorization" ? tr(`Secret (sent as ${h.header})`, `সিক্রেট (${h.header} হিসেবে আসে)`) : tr("Secret or token", "সিক্রেট বা টোকেন"), h.secret)}
          <p className="text-[12px] text-neutral-500">{tr("Keep it to yourself: whoever has it can change the status of your parcels.", "কাউকে দেবেন না: এটি পেলে যে কেউ আপনার পার্সেলের অবস্থা বদলাতে পারে।")}{h.lastAt ? ` ${tr(`Last update: ${date(h.lastAt, true)}.`, `শেষ আপডেট: ${date(h.lastAt, true)}।`)}` : ""}</p>
          {/^http:\/\/(localhost|127\.)/.test(h.url) && <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">{tr("This DevEngine runs on your own computer, so a courier can't reach this address yet. It works once DevEngine is online.", "এই ডেভইঞ্জিন আপনার কম্পিউটারে চলছে, তাই কুরিয়ার এই ঠিকানায় পৌঁছাতে পারবে না। অনলাইনে গেলে কাজ করবে।")}</p>}
        </>}
      </div>
    </Dialog>
  );
}
