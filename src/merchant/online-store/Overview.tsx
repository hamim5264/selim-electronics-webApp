// Online store overview: live/draft, visits and orders, the launch checklist, publish and unpublish.
import { useEffect, useState } from "react";
import type { StoreStats } from "@devengine/contracts/online-store";
import { POLICY_KINDS } from "@devengine/core/storefront";
import { themeMeta } from "@devengine/core/themes";
import { errorText } from "../../data/shop/actions";
import { useSaving } from "../../data/shop/shopActions";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatCard, StatusBadge } from "../../ui/Display";
import Icon from "../../ui/Icon";
import { ErrorState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, useMerchantNav, useWritable } from "../kit";
import { useOnlineStore } from "./store";

export default function Overview() {
  const { tr, bn, num, money, date } = useLocale();
  const { go } = useMerchantNav();
  const writable = useWritable();
  const toast = useToast();
  const st = useOnlineStore();
  const [busy, saving] = useSaving();
  const [stats, setStats] = useState<StoreStats | null>(null);
  const [problem, setProblem] = useState("");
  const [turn, setTurn] = useState(0);
  const read = st.stats;
  useEffect(() => { let on = true; read().then(x => { if (on) { setStats(x); setProblem(""); } }, (e: unknown) => { if (on) setProblem(errorText(e)); }); return () => { on = false; }; }, [turn, st.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = stats?.visits.map(v => v.day) ?? [], visits = stats?.visits.map(v => v.visits) ?? [], orders = stats?.orders ?? 0, products = stats?.products ?? 0;
  const totalVisits = visits.reduce((a, b) => a + b, 0), wait = (v: string) => (stats ? v : "…");
  const max = Math.max(1, ...visits);
  const checks = [
    { ok: !!st.settings.logoText.trim(), en: "Store name set", bn: "স্টোরের নাম দেওয়া", to: "online-store/settings" },
    { ok: products > 0, en: `Products on the website (${products})`, bn: `ওয়েবসাইটে পণ্য (${num(products)})`, to: "products" },
    { ok: (stats?.zones ?? 0) > 0, en: "Delivery zones and charges", bn: "ডেলিভারি জোন ও চার্জ", to: "delivery/zones" },
    { ok: POLICY_KINDS.every(k => st.settings.policies[k].trim()), en: "Shipping, returns, privacy and terms written", bn: "নীতিমালা লেখা", to: "online-store/settings" },
    { ok: !!st.settings.phone || !!st.settings.whatsapp, en: "Contact phone or WhatsApp", bn: "যোগাযোগের ফোন বা হোয়াটসঅ্যাপ", to: "online-store/settings" },
    { ok: st.status === "live", en: "Store published", bn: "স্টোর প্রকাশিত", to: "online-store/editor" },
  ];
  const done = checks.filter(c => c.ok).length;
  const act = (f: () => Promise<void>, msg: string) => void saving(async () => { await f(); toast(msg); });
  const theme = st.published ?? st.draft;
  const unpublished = !!st.published && JSON.stringify(st.published) !== JSON.stringify(st.draft);
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[17px] font-bold">{st.settings.logoText}</span>
              {st.status === "live" ? <StatusBadge tone="success">{tr("Live", "লাইভ")}</StatusBadge> : <StatusBadge tone="warning">{tr("Not published", "প্রকাশিত নয়")}</StatusBadge>}
              {st.settings.closed.on && <StatusBadge tone="dark">{tr("Closed mode", "বন্ধ মোড")}</StatusBadge>}
              {unpublished && <StatusBadge tone="brand">{tr("Unpublished changes", "অপ্রকাশিত পরিবর্তন")}</StatusBadge>}
            </div>
            <a href={st.url} target="_blank" rel="noreferrer" className="mt-1 block truncate text-[13px] text-neutral-500 underline">{st.url}</a>
            <p className="mt-1 text-[12.5px] text-neutral-500">{tr("Theme", "থিম")}: {bn ? themeMeta(theme.themeKey).nameBn : themeMeta(theme.themeKey).name}{st.versions[0] ? ` · ${tr("last published", "সর্বশেষ প্রকাশ")} ${date(st.versions[0].at, true)}` : ""}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon="eye" onClick={() => window.open(st.url, "_blank", "noopener")}>{tr("View store", "স্টোর দেখুন")}</Button>
            <Button variant="secondary" icon="sparkle" onClick={() => go("online-store/editor/designs")}>{tr("Choose a design", "ডিজাইন বাছুন")}</Button>
            <Button variant="secondary" icon="layers" onClick={() => go("online-store/editor")}>{tr("Edit theme", "থিম এডিট")}</Button>
            {st.status === "live"
              ? <Button variant="ghost" disabled={!writable} loading={busy} onClick={() => act(st.unpublish, tr("Store taken offline", "স্টোর অফলাইন করা হয়েছে"))}>{tr("Unpublish", "অপ্রকাশ")}</Button>
              : <Button icon="globe" disabled={!writable} loading={busy} onClick={() => act(async () => void (await st.publish("Published from overview")), tr("Store is live", "স্টোর লাইভ"))}>{tr("Publish", "প্রকাশ")}</Button>}
          </div>
        </div>
      </Card>
      {problem && !stats && <ErrorState message={problem} onRetry={() => setTurn(t => t + 1)} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Visits (14 days)", "ভিজিট (১৪ দিন)")} value={wait(num(totalVisits))} icon="eye" />
        <StatCard label={tr("Online orders", "অনলাইন অর্ডার")} value={wait(num(orders))} icon="orders" sub={tr("last 14 days", "গত ১৪ দিন")} />
        <StatCard label={tr("Online sales", "অনলাইন বিক্রি")} value={wait(money(stats?.sales ?? 0))} icon="banknote" />
        <StatCard label={tr("Conversion", "কনভার্শন")} value={totalVisits ? `${num(Math.round((orders / totalVisits) * 1000) / 10, 1)}%` : "—"} icon="zap" sub={tr("orders ÷ visits", "অর্ডার ÷ ভিজিট")} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card title={tr("Visits per day", "দৈনিক ভিজিট")}>
          <div className="flex h-40 items-end gap-1" role="img" aria-label={tr(`${totalVisits} visits in 14 days`, `১৪ দিনে ${num(totalVisits)} ভিজিট`)}>
            {visits.map((v, i) => (
              <div key={days[i]} className="group relative flex h-full flex-1 flex-col justify-end">
                <div className="rounded-t bg-black transition group-hover:bg-cyan-500" style={{ height: `${Math.max(2, (v / max) * 100)}%` }} />
                <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-black px-1.5 py-0.5 text-[11px] text-white group-hover:block">{num(v)}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-neutral-500">{days.length > 0 && <><span>{date(days[0])}</span><span>{date(days[days.length - 1])}</span></>}</div>
        </Card>
        <Card title={tr("Launch checklist", "চালুর চেকলিস্ট")} subtitle={tr(`${done} of ${checks.length} done`, `${num(checks.length)}টির ${num(done)}টি সম্পন্ন`)}>
          <ul className="space-y-1">
            {checks.map(c => (
              <li key={c.en}>
                <button onClick={() => go(c.to)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-[13.5px] hover:bg-neutral-50">
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${c.ok ? "bg-black text-white" : "border border-neutral-300"}`}>{c.ok && <Icon name="check" size={12} />}</span>
                  <span className={c.ok ? "text-neutral-500" : "font-medium"}>{bn ? c.bn : c.en}</span>
                  <Icon name="chevronLeft" size={14} className="ml-auto rotate-180 text-neutral-400" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
