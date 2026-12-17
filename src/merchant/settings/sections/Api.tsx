// Settings → API: keys for other software, addresses that hear about changes (webhooks), and how to use both.
import { useState } from "react";
import type { ApiKeyView, EndpointView, OpenSetup } from "@devengine/contracts/open-data";
import { API_SCOPES, EVENT_TEXT, MAX_KEYS, OFF_AFTER, SCOPE_TEXT, WEBHOOK_EVENTS, type ApiScope, type WebhookEvent } from "@devengine/core/openData";
import { errorText } from "../../../data/shop/actions";
import { addEndpoint, dropEndpoint, makeKey, newSecret, openSetup, revokeKey, saveEndpoint, testEndpoint } from "../../../data/shop/ownData";
import { useShopTenant } from "../../../data/shop/store";
import { useRemote } from "../../../data/shop/useRemote";
import { useEntitlement } from "../../../entitlements";
import { UpgradeCard } from "../../../entitlements/ui";
import { useLocale } from "../../../i18n";
import Button from "../../../ui/Button";
import { useConfirm } from "../../../ui/Confirm";
import { SegmentedControl, StatusBadge } from "../../../ui/Display";
import { TextInput, Toggle } from "../../../ui/Form";
import Icon from "../../../ui/Icon";
import { Dialog } from "../../../ui/Sheet";
import { EmptyState, ErrorState, Skeleton } from "../../../ui/States";
import { useToast } from "../../../ui/Toast";
import { useCan } from "../../access";
import { Card, useMerchantNav } from "../../kit";
import ApiGuide from "./ApiGuide";
import Deliveries from "./Deliveries";

type Tab = "keys" | "webhooks" | "guide";
type Shown = { title: string; text: string; value: string };

export default function ApiSection() {
  const { tr } = useLocale();
  const t = useShopTenant(), ent = useEntitlement(), { go } = useMerchantNav();
  const has = ent.can("api.access");
  const setup = useRemote(has ? t.id : null, () => openSetup(t));
  const [tab, setTab] = useState<Tab>("keys"), [shown, setShown] = useState<Shown | null>(null);
  const edit = useCan()("settings.manage", { write: true });
  if (!has) return <UpgradeCard feature="api.access" onUpgrade={() => go("billing")} />;
  if (setup.error && !setup.data) return <ErrorState message={setup.error} onRetry={() => void setup.reload()} />;
  if (!setup.data) return <div className="space-y-3"><Skeleton className="h-11 w-full" /><Skeleton className="h-40 w-full" /></div>;
  const parts = { data: setup.data, set: setup.set, edit, show: setShown };
  return (
    <div className="space-y-4">
      <p className="text-[13.5px] text-neutral-600">{tr("Connect your own website, app or accounting software to this shop. If you don't have a developer, you don't need this page.", "নিজের ওয়েবসাইট, অ্যাপ বা হিসাবের সফটওয়্যার এই দোকানের সাথে যুক্ত করুন। ডেভেলপার না থাকলে এই পেজ লাগবে না।")}</p>
      <SegmentedControl value={tab} onChange={setTab} options={[{ value: "keys", label: tr("Keys", "কী") }, { value: "webhooks", label: tr("Webhooks", "ওয়েবহুক") }, { value: "guide", label: tr("How to use", "ব্যবহার") }]} />
      {tab === "keys" && <Keys {...parts} />}
      {tab === "webhooks" && <Webhooks {...parts} />}
      {tab === "guide" && <ApiGuide docsUrl={setup.data.docsUrl} />}
      {shown && <ShownOnce s={shown} onClose={() => setShown(null)} />}
    </div>
  );
}

type Part = { data: OpenSetup; set: (f: (now: OpenSetup) => OpenSetup) => void; edit: boolean; show: (s: Shown) => void };

/** A key or a secret, this one time. It can't be closed by a click beside it. */
function ShownOnce({ s, onClose }: { s: Shown; onClose: () => void }) {
  const { tr } = useLocale();
  const toast = useToast(), [copied, setCopied] = useState(false);
  const copy = () => void (navigator.clipboard?.writeText(s.value) ?? Promise.reject()).then(() => { setCopied(true); toast(tr("Copied", "কপি হয়েছে")); }, () => toast(tr("Select the text and copy it yourself", "লেখাটি সিলেক্ট করে নিজে কপি করুন"), "error"));
  return (
    <Dialog open onClose={() => undefined} title={s.title} footer={<><Button variant="secondary" icon="copy" onClick={copy}>{tr("Copy", "কপি")}</Button><Button onClick={onClose}>{copied ? tr("Done", "শেষ") : tr("I have kept it", "আমি রেখে দিয়েছি")}</Button></>}>
      <p className="text-[13.5px] text-neutral-700">{s.text}</p>
      <code className="mt-3 block select-all break-all rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 font-mono text-[13px] text-black">{s.value}</code>
      <p className="mt-3 flex items-start gap-2 text-[12.5px] font-medium text-neutral-700"><Icon name="alertCircle" size={14} className="mt-0.5 shrink-0" />{tr("It is shown only now. Keep it like a password.", "এটি শুধু এখনই দেখা যাবে। পাসওয়ার্ডের মতো রাখুন।")}</p>
    </Dialog>
  );
}

function Checks<T extends string>({ all, value, text, onChange }: { all: readonly T[]; value: T[]; text: (k: T) => string; onChange: (v: T[]) => void }) {
  return (
    <div className="grid gap-1 sm:grid-cols-2">
      {all.map(k => (
        <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2 text-[13.5px] text-black hover:bg-neutral-50">
          <input type="checkbox" checked={value.includes(k)} onChange={e => onChange(e.target.checked ? [...value, k] : value.filter(x => x !== k))} className="h-4 w-4 accent-black" />
          <span className="min-w-0"><span className="block">{text(k)}</span><span className="block font-mono text-[11px] text-neutral-400">{k}</span></span>
        </label>
      ))}
    </div>
  );
}

function Keys({ data, set, edit, show }: Part) {
  const { tr, bn, date } = useLocale();
  const t = useShopTenant(), toast = useToast(), confirm = useConfirm();
  const [adding, setAdding] = useState(false), [name, setName] = useState(""), [scopes, setScopes] = useState<ApiScope[]>([]), [busy, setBusy] = useState(false);
  const live = data.keys.filter(k => !k.revokedAt), old = data.keys.filter(k => k.revokedAt);
  const add = async () => {
    setBusy(true);
    try {
      const made = await makeKey(t, { name: name.trim(), scopes });
      set(d => ({ ...d, keys: [made.item, ...d.keys] }));
      setAdding(false); setName(""); setScopes([]);
      show({ title: tr("Your new key", "আপনার নতুন কী"), text: tr(`Put this key in "${made.item.name}".`, `"${made.item.name}"-এ এই কী বসান।`), value: made.key });
    } catch (e) { toast(errorText(e), "error"); } finally { setBusy(false); }
  };
  const revoke = async (k: ApiKeyView) => {
    if (!(await confirm({ title: tr(`Stop the key "${k.name}"?`, `"${k.name}" কী বন্ধ করবেন?`), body: tr("Software that uses it stops working at once. This can't be undone.", "যে সফটওয়্যার এটি ব্যবহার করে তা সাথে সাথে বন্ধ হবে। আর ফেরানো যাবে না।"), tone: "danger", confirmLabel: tr("Stop the key", "কী বন্ধ করুন") }))) return;
    try { const v = await revokeKey(t, k.id); set(d => ({ ...d, keys: d.keys.map(x => (x.id === k.id ? v : x)) })); } catch (e) { toast(errorText(e), "error"); }
  };
  const row = (k: ApiKeyView) => (
    <li key={k.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5 ${k.revokedAt ? "opacity-60" : ""}`}>
      <span className="min-w-0 flex-1 basis-56">
        <span className="block text-[13.5px] font-semibold text-black">{k.name} <span className="ml-1 font-mono text-[12px] font-normal text-neutral-500">{k.hint}…</span></span>
        <span className="block text-[12px] text-neutral-600">{k.scopes.map(s => (bn ? SCOPE_TEXT[s].bn : SCOPE_TEXT[s].en)).join(" · ")}</span>
        <span className="block text-[12px] text-neutral-500">{k.by} · {date(k.createdAt)} · {k.lastUsedAt ? `${tr("last used", "শেষ ব্যবহার")} ${date(k.lastUsedAt, true)}` : tr("never used", "কখনো ব্যবহার হয়নি")}</span>
      </span>
      {k.revokedAt ? <StatusBadge>{tr("Stopped", "বন্ধ")} {date(k.revokedAt)}</StatusBadge> : edit && <Button size="sm" variant="ghost" onClick={() => void revoke(k)}>{tr("Stop", "বন্ধ করুন")}</Button>}
    </li>
  );
  return (
    <Card title={tr("API keys", "API কী")} pad={false} actions={edit && <Button size="sm" icon="plus" disabled={live.length >= MAX_KEYS} onClick={() => setAdding(true)}>{tr("New key", "নতুন কী")}</Button>}>
      {data.keys.length ? <ul className="divide-y divide-neutral-100">{[...live, ...old].map(row)}</ul> : <div className="p-4"><EmptyState icon="lock" title={tr("No keys yet", "এখনো কোনো কী নেই")} body={tr("Make one key for each program, so you can stop one without the others.", "প্রতিটি সফটওয়্যারের জন্য আলাদা কী করুন, যাতে একটি বন্ধ করলে অন্যটি চলে।")} /></div>}
      <Dialog open={adding} onClose={() => setAdding(false)} title={tr("New key", "নতুন কী")} footer={<><Button variant="secondary" onClick={() => setAdding(false)}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy} disabled={name.trim().length < 2 || !scopes.length} onClick={() => void add()}>{tr("Make the key", "কী তৈরি করুন")}</Button></>}>
        <div className="space-y-4">
          <TextInput label={tr("What is it for?", "কীসের জন্য?")} value={name} maxLength={60} placeholder={tr("Our website", "আমাদের ওয়েবসাইট")} onChange={e => setName(e.target.value)} />
          <div><p className="mb-1.5 text-[12.5px] font-semibold text-neutral-800">{tr("What may it do?", "কী করতে পারবে?")}</p><Checks all={API_SCOPES} value={scopes} onChange={setScopes} text={k => (bn ? SCOPE_TEXT[k].bn : SCOPE_TEXT[k].en)} /></div>
          <p className="text-[12.5px] text-neutral-500">{tr("Cost prices and profit are never given out.", "কেনা দাম ও লাভ কখনো দেওয়া হয় না।")}</p>
        </div>
      </Dialog>
    </Card>
  );
}

function Webhooks({ data, set, edit, show }: Part) {
  const { tr, bn, date, num } = useLocale();
  const t = useShopTenant(), toast = useToast(), confirm = useConfirm();
  const [form, setForm] = useState<{ id: string | null; url: string; events: WebhookEvent[]; active: boolean } | null>(null), [busy, setBusy] = useState(""), [log, setLog] = useState<EndpointView | null>(null);
  const put = (v: EndpointView) => set(d => ({ ...d, endpoints: d.endpoints.some(x => x.id === v.id) ? d.endpoints.map(x => (x.id === v.id ? v : x)) : [...d.endpoints, v] }));
  const act = async (key: string, f: () => Promise<void>) => { setBusy(key); try { await f(); } catch (e) { toast(errorText(e), "error"); } finally { setBusy(""); } };
  const secret = (value: string) => show({ title: tr("Signing secret", "সাইনিং সিক্রেট"), text: tr("Your software uses this to check that a message really comes from this shop.", "মেসেজটি সত্যিই এই দোকান থেকে কি না, আপনার সফটওয়্যার এটি দিয়ে যাচাই করবে।"), value });
  const save = () => act("save", async () => {
    const { id, ...input } = form!;
    if (id) put(await saveEndpoint(t, id, input));
    else { const made = await addEndpoint(t, input); put(made.item); secret(made.secret); }
    setForm(null);
  });
  const test = (e: EndpointView) => act(`test${e.id}`, async () => {
    const r = await testEndpoint(t, e.id);
    if (r.status === "sent") toast(tr("It answered. The address works.", "উত্তর এসেছে। ঠিকানাটি কাজ করে।")); else toast(`${tr("It didn't work:", "কাজ হয়নি:")} ${r.error ?? (r.httpStatus ? `HTTP ${r.httpStatus}` : tr("no answer", "উত্তর নেই"))}`, "error");
  });
  const renew = async (e: EndpointView) => {
    if (!(await confirm({ title: tr("Make a new secret?", "নতুন সিক্রেট করবেন?"), body: tr("The old one stops at once: change it in your software right after.", "পুরোনোটি সাথে সাথে বন্ধ হবে: এরপরই আপনার সফটওয়্যারে বদলে নিন।"), tone: "danger", confirmLabel: tr("Make a new one", "নতুন করুন") }))) return;
    void act(`secret${e.id}`, async () => { const m = await newSecret(t, e.id); put(m.item); secret(m.secret); });
  };
  const drop = async (e: EndpointView) => {
    if (!(await confirm({ title: tr("Remove this address?", "ঠিকানাটি মুছবেন?"), body: e.url, tone: "danger", confirmLabel: tr("Remove", "মুছুন") }))) return;
    void act(`drop${e.id}`, async () => { await dropEndpoint(t, e.id); set(d => ({ ...d, endpoints: d.endpoints.filter(x => x.id !== e.id) })); });
  };
  const okUrl = /^https:\/\/[^\s/]+\.[^\s]+$/i.test(form?.url.trim() ?? "");
  return (
    <>
      <Card title={tr("Webhooks", "ওয়েবহুক")} subtitle={tr("We send a message to your address the moment something happens.", "কিছু ঘটলেই আপনার ঠিকানায় মেসেজ যায়।")} pad={false}
        actions={edit && <Button size="sm" icon="plus" disabled={data.endpoints.length >= data.maxEndpoints} onClick={() => setForm({ id: null, url: "", events: [], active: true })}>{tr("Add an address", "ঠিকানা যোগ")}</Button>}>
        {!data.endpoints.length ? <div className="p-4"><EmptyState icon="send" title={tr("No addresses yet", "এখনো কোনো ঠিকানা নেই")} /></div> : (
          <ul className="divide-y divide-neutral-100">
            {data.endpoints.map(e => (
              <li key={e.id} className="space-y-2 px-4 py-3.5 sm:px-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0 flex-1 basis-56"><span className="block break-all font-mono text-[12.5px] font-semibold text-black">{e.url}</span><span className="block text-[12px] text-neutral-600">{e.events.map(x => (bn ? EVENT_TEXT[x].bn : EVENT_TEXT[x].en)).join(" · ")}</span>
                    <span className="block text-[12px] text-neutral-500">{e.lastOkAt ? `${tr("Last worked", "শেষ কাজ করেছে")} ${date(e.lastOkAt, true)}` : tr("Nothing sent yet", "এখনো কিছু যায়নি")}</span></span>
                  {e.offAt ? <StatusBadge tone="danger">{tr("Switched off by itself", "নিজে থেকে বন্ধ")}</StatusBadge> : e.active ? <StatusBadge tone="brand">{tr("On", "চালু")}</StatusBadge> : <StatusBadge>{tr("Off", "বন্ধ")}</StatusBadge>}
                </div>
                {e.offAt && <p className="text-[12.5px] text-red-700">{tr(`${num(OFF_AFTER)} messages in a row never arrived. Fix the address, then turn it on again under Change.`, `পরপর ${num(OFF_AFTER)}টি মেসেজ পৌঁছায়নি। ঠিকানা ঠিক করে "বদলান" থেকে আবার চালু করুন।`)}</p>}
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => setLog(e)}>{tr("Messages", "মেসেজ")}</Button>
                  {edit && <>
                    <Button size="sm" variant="secondary" loading={busy === `test${e.id}`} disabled={!!busy} onClick={() => void test(e)}>{tr("Send a test", "টেস্ট পাঠান")}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setForm({ id: e.id, url: e.url, events: e.events, active: e.active && !e.offAt })}>{tr("Change", "বদলান")}</Button>
                    <Button size="sm" variant="ghost" loading={busy === `secret${e.id}`} disabled={!!busy} onClick={() => void renew(e)}>{tr("New secret", "নতুন সিক্রেট")}</Button>
                    <Button size="sm" variant="ghost" loading={busy === `drop${e.id}`} disabled={!!busy} onClick={() => void drop(e)}>{tr("Remove", "মুছুন")}</Button>
                  </>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {form && (
        <Dialog open onClose={() => setForm(null)} title={form.id ? tr("Change the address", "ঠিকানা বদলান") : tr("Add an address", "ঠিকানা যোগ")}
          footer={<><Button variant="secondary" onClick={() => setForm(null)}>{tr("Cancel", "বাতিল")}</Button><Button loading={busy === "save"} disabled={!okUrl || !form.events.length} onClick={() => void save()}>{tr("Save", "সেভ")}</Button></>}>
          <div className="space-y-4">
            <TextInput label={tr("Address", "ঠিকানা")} type="url" inputMode="url" placeholder="https://example.com/hooks/shop" maxLength={500} value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} error={form.url && !okUrl ? tr("Use an address that starts with https://", "https:// দিয়ে শুরু এমন ঠিকানা দিন") : undefined} />
            <div><p className="mb-1.5 text-[12.5px] font-semibold text-neutral-800">{tr("Tell it about", "যা জানাবে")}</p><Checks all={WEBHOOK_EVENTS} value={form.events} onChange={events => setForm({ ...form, events })} text={k => (bn ? EVENT_TEXT[k].bn : EVENT_TEXT[k].en)} /></div>
            <Toggle checked={form.active} onChange={active => setForm({ ...form, active })} label={tr("On", "চালু")} />
          </div>
        </Dialog>
      )}
      {log && <Deliveries endpoint={log} edit={edit} onClose={() => setLog(null)} />}
    </>
  );
}
