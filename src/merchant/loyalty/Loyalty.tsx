// Loyalty programme (docs/phase-D §5.3): earn floor(net/100) × rate points, redeem them as a tender, expire
// after N months. Settings, members and the liability the shop carries.
import { useState } from "react";
import { mockNow } from "../../data/mock/store";
import { errorText, useShopRun } from "../../data/shop/actions";
import { shopConnected } from "../../data/shop/connected";
import { expirePointsTx, loyaltyLiability, pointsValue } from "../../data/shop/money";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { useSaving } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import type { LoyaltyConfig } from "../../data/shop/types";
import { useLoyalty } from "../../data/shop/useMoney";
import { useLocale } from "../../i18n";
import Avatar from "../../ui/Avatar";
import Button from "../../ui/Button";
import { StatCard } from "../../ui/Display";
import { Select, TextInput, Toggle } from "../../ui/Form";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { Card, Page, SearchBox, useMerchantNav } from "../kit";
import { WhenLoaded } from "../money/shared";
import { TakaInput } from "../inventory/shared";

export default function Loyalty() {
  const { tr, bn, money, num } = useLocale();
  const writable = useCan()("settings.manage", { write: true });
  const loaded = useLoyalty();
  const { go } = useMerchantNav();
  const run = useShopRun();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const db = useShop(d => d);
  const [f, setF] = useState<LoyaltyConfig>(db.settings.loyalty);
  const [q, setQ] = useState("");
  const dirty = JSON.stringify(f) !== JSON.stringify(db.settings.loyalty);
  const set = <K extends keyof LoyaltyConfig>(k: K, v: LoyaltyConfig[K]) => setF(x => ({ ...x, [k]: v }));
  const month = mockNow().toISOString().slice(0, 7);
  const txMonth = db.loyaltyTxns.filter(t => t.at.slice(0, 7) === month);
  const members = db.customers.filter(c => c.loyaltyPoints > 0 && (!q || `${c.nameEn} ${c.nameBn ?? ""} ${c.phone}`.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => b.loyaltyPoints - a.loyaltyPoints);
  const save = () => void saving(async () => { await actions.saveLoyalty(f); toast(tr("Programme saved", "প্রোগ্রাম সংরক্ষিত"), "success"); });
  const server = db.figures?.points;
  const points = server?.points ?? db.customers.reduce((t, c) => t + Math.max(0, c.loyaltyPoints), 0);
  const earned = server?.month.earned ?? txMonth.filter(t => t.kind === "earn").reduce((t, x) => t + x.points, 0);
  const spent = server?.month.redeemed ?? -txMonth.filter(t => t.kind === "redeem").reduce((t, x) => t + x.points, 0);
  const expire = () => { try { const r = run((d, ctx) => expirePointsTx(d, ctx)); toast(r.expired ? tr(`${r.expired} points expired for ${r.customers} customers`, `${num(r.customers)} জনের ${num(r.expired)} পয়েন্ট মেয়াদোত্তীর্ণ`) : tr("Nothing to expire", "মেয়াদোত্তীর্ণ কিছু নেই")); } catch (e) { toast(errorText(e), "error"); } };
  const example = 125000;
  const earn = Math.floor(example / 10000) * f.earnPer100;

  return (
    <Page title={tr("Loyalty points", "লয়্যালটি পয়েন্ট")} subtitle={tr("Reward regulars: points on every sale, spent like cash", "নিয়মিত ক্রেতাদের পুরস্কার: প্রতি কেনায় পয়েন্ট")}>
      <WhenLoaded of={[loaded]}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Members with points", "পয়েন্টধারী")} value={num(server?.members ?? db.customers.filter(c => c.loyaltyPoints > 0).length)} icon="customers" />
        <StatCard label={tr("Points outstanding", "বকেয়া পয়েন্ট")} value={num(points)} icon="sparkle" />
        <StatCard label={tr("Liability", "দায়")} value={money(server ? pointsValue(server.points, db.settings.loyalty.redeemValuePerPoint) : loyaltyLiability(db))} icon="wallet" sub={tr("what the points are worth", "পয়েন্টের মূল্য")} />
        <StatCard label={tr("Redeemed this month", "এ মাসে ব্যবহৃত")} value={num(spent)} icon="pos" sub={tr(`${num(earned)} earned`, `${num(earned)} অর্জিত`)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        <Card title={tr("Programme", "প্রোগ্রাম")} actions={writable ? <Button size="sm" loading={busy} disabled={!dirty} onClick={save}>{tr("Save", "সংরক্ষণ")}</Button> : undefined}>
          <div className="space-y-3">
            <Toggle checked={f.enabled} onChange={v => set("enabled", v)} label={tr("Programme on", "প্রোগ্রাম চালু")} description={tr("Customers earn and spend points at the till", "ক্যাশে পয়েন্ট অর্জন ও ব্যবহার")} />
            <TextInput label={tr("Points per ৳100 spent", "প্রতি ৳১০০ কেনায় পয়েন্ট")} inputMode="numeric" value={String(f.earnPer100)} onChange={e => set("earnPer100", Number(e.target.value.replace(/\D/g, "")) || 0)} />
            <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("One point is worth", "এক পয়েন্টের মূল্য")}</span><TakaInput className="w-40" paisa={f.redeemValuePerPoint} onChange={v => set("redeemValuePerPoint", v)} label={tr("Point value", "পয়েন্টের মূল্য")} /></label>
            <TextInput label={tr("Minimum points to redeem", "ব্যবহারের ন্যূনতম পয়েন্ট")} inputMode="numeric" value={String(f.minRedeem)} onChange={e => set("minRedeem", Number(e.target.value.replace(/\D/g, "")) || 0)} />
            <Select label={tr("Points expire after", "পয়েন্টের মেয়াদ")} value={String(f.expiryMonths ?? 0)} onChange={v => set("expiryMonths", Number(v) || null)} options={[{ value: "0", label: tr("Never", "কখনো নয়") }, ...[6, 12, 18, 24].map(n => ({ value: String(n), label: tr(`${n} months`, `${num(n)} মাস`) }))]} />
            <Toggle checked={f.excludePromoItems} onChange={v => set("excludePromoItems", v)} label={tr("No points on discounted items", "ছাড়ের পণ্যে পয়েন্ট নয়")} />
            <p className="rounded-xl bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-600">{tr(`Example: a ${money(example)} sale earns ${earn} points, worth ${money(pointsValue(earn, f.redeemValuePerPoint))} next time.`, `উদাহরণ: ${money(example)} কেনায় ${num(earn)} পয়েন্ট, যার মূল্য ${money(pointsValue(earn, f.redeemValuePerPoint))}।`)}</p>
            {/* the server takes old points away every night */}
            {writable && !shopConnected && f.expiryMonths ? <Button size="sm" variant="ghost" onClick={expire}>{tr("Run expiry now", "এখনই মেয়াদ শেষ করুন")}</Button> : null}
          </div>
        </Card>
        <div className="min-w-0 space-y-3">
          <SearchBox value={q} onChange={setQ} placeholder={tr("Find a member", "সদস্য খুঁজুন")} />
          {members.length ? (
            <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white">
              {members.slice(0, 100).map(c => (
                <li key={c.id}><button onClick={() => go(`customers/${c.id}`)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-neutral-50">
                  <Avatar src={c.avatar} name={c.nameEn} size={34} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold">{bn && c.nameBn ? c.nameBn : c.nameEn}</span><span className="block text-[12px] text-neutral-500">{c.phone}</span></span>
                  <span className="text-right"><span className="block text-[14px] font-bold tabular-nums">{num(c.loyaltyPoints)}</span><span className="block text-[11.5px] text-neutral-500">{money(pointsValue(c.loyaltyPoints, db.settings.loyalty.redeemValuePerPoint))}</span></span>
                </button></li>
              ))}
            </ul>
          ) : <EmptyState icon="sparkle" title={tr("No members with points yet", "এখনো কোনো পয়েন্টধারী নেই")} body={tr("Attach a customer to a sale at the till and they start earning.", "ক্যাশে বিক্রিতে গ্রাহক যুক্ত করলে পয়েন্ট শুরু হবে।")} />}
        </div>
      </div>
      </WhenLoaded>
    </Page>
  );
}
