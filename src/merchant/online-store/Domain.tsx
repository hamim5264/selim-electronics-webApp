// Custom domain (docs/phase-F §4.4): add a hostname, show the DNS records, check (mock) until SSL is live.
import { useState } from "react";
import { mockNow } from "../../data/mock/store";
import { errorText, useShopRun } from "../../data/shop/actions";
import { checkDomainTx, removeDomainTx, setDomainTx } from "../../data/shop/storefront";
import { useShop } from "../../data/shop/store";
import type { DomainStatus } from "../../data/shop/types";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge, type Tone } from "../../ui/Display";
import { TextInput } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toast";
import { Card, useWritable } from "../kit";

export default function DomainPanel() {
  const { tr, date } = useLocale();
  const { tenant } = useEntitlement();
  const writable = useWritable();
  const run = useShopRun();
  const toast = useToast();
  const confirm = useConfirm();
  const dm = useShop(d => d.store.domain);
  const [host, setHost] = useState("");
  const STEPS: { key: DomainStatus; en: string; bn: string }[] = [
    { key: "pending_dns", en: "Waiting for DNS records", bn: "DNS রেকর্ডের অপেক্ষা" }, { key: "verifying", en: "Verifying ownership", bn: "মালিকানা যাচাই" },
    { key: "ssl", en: "Issuing the SSL certificate", bn: "SSL সার্টিফিকেট তৈরি" }, { key: "live", en: "Live", bn: "লাইভ" },
  ];
  const tone: Record<DomainStatus, Tone> = { pending_dns: "warning", verifying: "brand", ssl: "brand", live: "success", failed: "danger" };
  const act = (f: () => void, msg?: string) => { try { f(); if (msg) toast(msg); } catch (e) { toast(errorText(e), "error"); } };
  const copy = (t: string) => { void navigator.clipboard?.writeText(t); toast(tr("Copied", "কপি হয়েছে"), "info"); };
  if (!dm) {
    return (
      <Card title={tr("Connect your own domain", "নিজের ডোমেইন যুক্ত করুন")} subtitle={tr(`Your store is at devengine.app/${tenant.slug} until then.`, `ততদিন স্টোর devengine.app/${tenant.slug}-এ থাকবে।`)}>
        <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={e => { e.preventDefault(); act(() => run((d, c) => setDomainTx(d, host, c)), tr("Domain added: now add the DNS records", "ডোমেইন যোগ হয়েছে: এখন DNS রেকর্ড দিন")); }}>
          <div className="flex-1"><TextInput label={tr("Domain", "ডোমেইন")} placeholder="shop.example.com.bd" value={host} onChange={e => setHost(e.target.value)} /></div>
          <Button type="submit" disabled={!writable || !host.trim()}>{tr("Add domain", "ডোমেইন যোগ")}</Button>
        </form>
      </Card>
    );
  }
  const idx = STEPS.findIndex(s => s.key === dm.status);
  const records = [
    { type: "CNAME", name: dm.hostname.split(".").length > 2 ? dm.hostname.split(".")[0] : "www", value: "stores.devengine.app" },
    { type: "TXT", name: `_devengine.${dm.hostname}`, value: dm.token },
  ];
  return (
    <div className="space-y-4">
      <Card title={dm.hostname} actions={<StatusBadge tone={tone[dm.status]}>{STEPS.find(s => s.key === dm.status)?.en ?? dm.status}</StatusBadge>}>
        <ol className="grid gap-2 sm:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.key} className={`flex items-center gap-2 rounded-xl border p-3 text-[13px] ${i <= idx ? "border-black" : "border-neutral-200 text-neutral-500"}`}>
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${i < idx || dm.status === "live" ? "bg-black text-white" : i === idx ? "border-2 border-black" : "border border-neutral-300"}`}>{i < idx || dm.status === "live" ? <Icon name="check" size={11} /> : i + 1}</span>
              {tr(s.en, s.bn)}
            </li>
          ))}
        </ol>
        <p className="mt-3 text-[12.5px] text-neutral-500">{dm.checkedAt ? tr(`Last checked ${date(dm.checkedAt, true)}`, `সর্বশেষ যাচাই ${date(dm.checkedAt, true)}`) : tr(`Added ${date(dm.addedAt)}`, `যোগ হয়েছে ${date(dm.addedAt)}`)} · {tr("demo: each check moves one step", "ডেমো: প্রতি যাচাইয়ে এক ধাপ এগোয়")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {dm.status !== "live" && <Button icon="rotateCcw" disabled={!writable} onClick={() => act(() => run((d, c) => checkDomainTx(d, { ...c, now: mockNow() })), tr("Checked", "যাচাই হয়েছে"))}>{tr("Check now", "এখন যাচাই")}</Button>}
          {dm.status === "live" && <Button variant="secondary" icon="globe" onClick={() => window.open(`https://${dm.hostname}`, "_blank")}>{tr("Open", "খুলুন")}</Button>}
          <Button variant="ghost" icon="trash" disabled={!writable} onClick={async () => { if (await confirm({ title: tr(`Remove ${dm.hostname}?`, `${dm.hostname} সরাবেন?`), body: tr("Visitors to this domain will no longer reach your store. The store stays on its devengine.app address.", "এই ডোমেইনে আর স্টোর খুলবে না। স্টোর devengine.app ঠিকানায় থাকবে।"), confirmLabel: tr("Remove domain", "ডোমেইন সরান"), tone: "danger" })) act(() => run(d => removeDomainTx(d))); }}>{tr("Remove", "সরান")}</Button>
        </div>
      </Card>
      <Card title={tr("DNS records to add", "যে DNS রেকর্ড দিতে হবে")} subtitle={tr("Add these where you bought the domain. Changes can take up to 24 hours.", "যেখান থেকে ডোমেইন কিনেছেন সেখানে দিন। ২৪ ঘণ্টা পর্যন্ত লাগতে পারে।")} pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[13px]">
            <thead className="text-[11.5px] uppercase tracking-wide text-neutral-500"><tr><th className="px-5 py-2">{tr("Type", "ধরন")}</th><th className="px-5 py-2">{tr("Name", "নাম")}</th><th className="px-5 py-2">{tr("Value", "মান")}</th><th /></tr></thead>
            <tbody className="divide-y divide-neutral-100">{records.map(r => <tr key={r.type}><td className="px-5 py-3 font-semibold">{r.type}</td><td className="px-5 py-3 font-mono text-[12px]">{r.name}</td><td className="break-all px-5 py-3 font-mono text-[12px]">{r.value}</td><td className="px-5 py-3"><Button size="sm" variant="ghost" onClick={() => copy(r.value)}>{tr("Copy", "কপি")}</Button></td></tr>)}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
