// Promotions (docs/phase-D §3, §5.2): discount rules and coupons. Each card shows what it does, when it runs,
// how often it was used and what it gave away. Routes: promotions · promotions/new · promotions/:id
import { useState } from "react";
import { useEntitlement } from "../../entitlements";
import { mockNow } from "../../data/mock/store";
import { errorText, useShopRun } from "../../data/shop/actions";
import { describePromo, promoBlocked } from "../../data/shop/promotions";
import { setPromotionStateTx } from "../../data/shop/setup";
import { useShop } from "../../data/shop/store";
import type { Promotion } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatCard, StatusBadge, type Tone } from "../../ui/Display";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Page, SearchBox, Tabs, useMerchantNav, useWritable } from "../kit";
import PromotionEditor from "./PromotionEditor";

type State = "live" | "scheduled" | "paused" | "ended" | "archived";
export function promoState(p: Promotion, now: Date): State {
  if (p.archivedAt) return "archived";
  if (p.endsAt && new Date(p.endsAt) <= now) return "ended";
  if (!p.active) return "paused";
  if (new Date(p.startsAt) > now) return "scheduled";
  return "live";
}
const STATE: Record<State, [string, string, Tone]> = { live: ["Live", "চালু", "success"], scheduled: ["Scheduled", "নির্ধারিত", "brand"], paused: ["Paused", "বিরতি", "warning"], ended: ["Ended", "শেষ", "neutral"], archived: ["Archived", "আর্কাইভ", "neutral"] };
const TYPE: Record<Promotion["type"], [string, string]> = { percent_off: ["% off", "% ছাড়"], amount_off: ["৳ off", "৳ ছাড়"], bxgy: ["Buy X get Y", "X কিনলে Y"], bundle_price: ["Bundle price", "বান্ডেল দাম"], tiered: ["Spend more, save more", "বেশি কিনলে বেশি ছাড়"] };

export function usePromoLabel() {
  const db = useShop(d => d);
  const { money } = useLocale();
  return (p: Promotion) => describePromo(p, (id, kind) => (kind === "category" ? db.categories.find(c => c.id === id)?.nameEn : kind === "brand" ? db.brands.find(b => b.id === id)?.name : db.products.find(x => x.id === id)?.nameEn) ?? id, money);
}

export default function PromotionsModule({ sub }: { sub: string[] }) {
  return sub[0] ? <PromotionEditor id={sub[0] === "new" ? null : sub[0]} /> : <PromotionList />;
}

function PromotionList() {
  const { tr, bn, money, num, date } = useLocale();
  const { can } = useEntitlement();
  const writable = useWritable();
  const { go } = useMerchantNav();
  const run = useShopRun();
  const toast = useToast();
  const db = useShop(d => d);
  const label = usePromoLabel();
  const now = mockNow();
  const [tab, setTab] = useState<"current" | "ended" | "archived">("current");
  const [q, setQ] = useState("");
  const uses = (id: string) => db.promoRedemptions.filter(r => r.promotionId === id);
  const s = q.trim().toLowerCase();
  const list = db.promotions
    .filter(p => { const st = promoState(p, now); return tab === "current" ? ["live", "scheduled", "paused"].includes(st) : tab === "ended" ? st === "ended" : st === "archived"; })
    .filter(p => !s || `${p.name} ${p.nameBn ?? ""} ${p.couponCode ?? ""}`.toLowerCase().includes(s))
    .sort((a, b) => b.priority - a.priority);
  const month = now.toISOString().slice(0, 7);
  const givenMonth = db.promoRedemptions.filter(r => r.at.slice(0, 7) === month).reduce((t, r) => t + r.amount, 0);
  const live = db.promotions.filter(p => promoState(p, now) === "live");
  const act = (fn: () => void, msg: string) => { try { fn(); toast(msg); } catch (e) { toast(errorText(e), "error"); } };

  return (
    <Page title={tr("Promotions", "প্রোমোশন")} subtitle={tr("Automatic discounts at the till, and coupon codes", "ক্যাশে স্বয়ংক্রিয় ছাড় ও কুপন কোড")}
      actions={<Button icon="plus" disabled={!writable} onClick={() => go("promotions/new")}>{tr("New offer", "নতুন অফার")}</Button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Live now", "এখন চালু")} value={num(live.length)} icon="sparkle" />
        <StatCard label={tr("Coupons", "কুপন")} value={num(live.filter(p => p.couponCode).length)} icon="tag" sub={can("promo.coupons") ? undefined : tr("Growth plan", "গ্রোথ প্ল্যান")} />
        <StatCard label={tr("Given this month", "এ মাসে ছাড়")} value={money(givenMonth)} icon="wallet" />
        <StatCard label={tr("Times used this month", "এ মাসে ব্যবহার")} value={num(db.promoRedemptions.filter(r => r.at.slice(0, 7) === month).length)} icon="receipt" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: "current", label: tr("Current", "চলমান"), count: db.promotions.filter(p => ["live", "scheduled", "paused"].includes(promoState(p, now))).length },
        { value: "ended", label: tr("Ended", "শেষ"), count: db.promotions.filter(p => promoState(p, now) === "ended").length },
        { value: "archived", label: tr("Archived", "আর্কাইভ"), count: db.promotions.filter(p => p.archivedAt).length },
      ]} />
      <SearchBox value={q} onChange={setQ} placeholder={tr("Offer name or coupon code", "অফারের নাম বা কুপন")} />
      {list.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map(p => {
            const st = promoState(p, now);
            const u = uses(p.id);
            const why = st === "live" ? promoBlocked(p, { now, channel: "pos", customerId: null, group: null, redemptions: db.promoRedemptions }) : null;
            return (
              <div key={p.id} className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><div className="truncate text-[15px] font-bold text-black">{bn && p.nameBn ? p.nameBn : p.name}</div><div className="mt-0.5 text-[12.5px] text-neutral-600">{label(p)}</div></div>
                  <StatusBadge tone={STATE[st][2]}>{bn ? STATE[st][1] : STATE[st][0]}</StatusBadge>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <StatusBadge dot={false}>{bn ? TYPE[p.type][1] : TYPE[p.type][0]}</StatusBadge>
                  {p.couponCode && <StatusBadge tone="dark" dot={false}>{p.couponCode}</StatusBadge>}
                  {!p.stackable && <StatusBadge dot={false}>{tr("Not stackable", "একসাথে নয়")}</StatusBadge>}
                  {p.customerGroupIds?.length ? <StatusBadge tone="brand" dot={false}>{p.customerGroupIds.map(g => db.customerGroups.find(x => x.id === g)?.name ?? g).join(", ")}</StatusBadge> : null}
                  {p.channels.map(c => <StatusBadge key={c} dot={false}>{c === "pos" ? tr("In store", "দোকানে") : tr("Online", "অনলাইন")}</StatusBadge>)}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-[12.5px]">
                  <div><span className="block text-neutral-500">{tr("Used", "ব্যবহার")}</span><span className="font-semibold tabular-nums">{num(u.length)}{p.usageLimit ? ` / ${num(p.usageLimit)}` : ""}</span></div>
                  <div><span className="block text-neutral-500">{tr("Given away", "মোট ছাড়")}</span><span className="font-semibold tabular-nums">{money(u.reduce((t, r) => t + r.amount, 0))}</span></div>
                </div>
                <div className="mt-2 text-[12px] text-neutral-500">{date(p.startsAt)}{p.endsAt ? ` → ${date(p.endsAt)}` : ` → ${tr("no end", "শেষ নেই")}`}{p.daysOfWeek?.length ? ` · ${p.daysOfWeek.map(d => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ")}` : ""}{p.hours ? ` · ${p.hours[0]}:00–${p.hours[1]}:00` : ""}{why ? ` · ${why}` : ""}</div>
                {writable && (
                  <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                    <Button size="sm" variant="secondary" onClick={() => go(`promotions/${p.id}`)}>{tr("Edit", "সম্পাদনা")}</Button>
                    {!p.archivedAt && st !== "ended" && <Button size="sm" variant="ghost" onClick={() => act(() => run((d, ctx) => setPromotionStateTx(d, p.id, { active: !p.active }, ctx)), p.active ? tr("Paused", "বিরতি") : tr("Resumed", "চালু"))}>{p.active ? tr("Pause", "বিরতি") : tr("Resume", "চালু")}</Button>}
                    <Button size="sm" variant="ghost" onClick={() => act(() => run((d, ctx) => setPromotionStateTx(d, p.id, { archived: !p.archivedAt }, ctx)), p.archivedAt ? tr("Restored", "ফিরিয়ে আনা হয়েছে") : tr("Archived", "আর্কাইভ"))}>{p.archivedAt ? tr("Restore", "ফিরিয়ে আনুন") : tr("Archive", "আর্কাইভ")}</Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : <EmptyState icon="sparkle" title={tab === "current" ? tr("No offers running", "কোনো অফার চলছে না") : tr("Nothing here", "এখানে কিছু নেই")} action={writable && tab === "current" ? <Button icon="plus" onClick={() => go("promotions/new")}>{tr("New offer", "নতুন অফার")}</Button> : undefined} />}
    </Page>
  );
}
