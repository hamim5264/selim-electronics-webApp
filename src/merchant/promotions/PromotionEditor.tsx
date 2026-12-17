// Offer editor: type, what it applies to, when it runs, who gets it, coupon and limits, plus a live check
// against a sample cart so the owner sees exactly what the till will do.
import { useMemo, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { mockNow } from "../../data/mock/store";
import { useMoneyActions } from "../../data/shop/moneyActions";
import { useSaving } from "../../data/shop/shopActions";
import { evaluatePromotions } from "../../data/shop/promotions";
import { promotionProblem, type PromotionInput } from "../../data/shop/setup";
import { useShop } from "../../data/shop/store";
import type { Promotion, PromoType } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput, Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { Card, Page, PlanNote, ProductPicker, productName, useMerchantNav } from "../kit";
import { useCan } from "../access";
import { TakaInput } from "../inventory/shared";

const DAYS: [string, string][] = [["Sun", "রবি"], ["Mon", "সোম"], ["Tue", "মঙ্গল"], ["Wed", "বুধ"], ["Thu", "বৃহঃ"], ["Fri", "শুক্র"], ["Sat", "শনি"]];
const toLocal = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() + 6 * 3600000).toISOString().slice(0, 16) : "");
const fromLocal = (v: string) => (v ? new Date(`${v}:00+06:00`).toISOString() : null);

function blank(now: Date): PromotionInput {
  return { name: "", type: "percent_off", scope: { all: true }, value: 10, channels: ["pos"], startsAt: now.toISOString(), endsAt: null, priority: 10, stackable: true, active: true, couponCode: null };
}

export default function PromotionEditor({ id }: { id: string | null }) {
  const { tr, bn, money } = useLocale();
  const { can, planName } = useEntitlement();
  const writable = useCan()(id ? "promotions.edit" : "promotions.create", { write: true });
  const { go } = useMerchantNav();
  const actions = useMoneyActions();
  const [busy, saving] = useSaving();
  const toast = useToast();
  const db = useShop(d => d);
  const existing = id ? db.promotions.find(p => p.id === id) : undefined;
  const [f, setF] = useState<PromotionInput>(() => (existing ? { ...existing } : blank(mockNow())));
  const [picking, setPicking] = useState(false);
  const set = <K extends keyof PromotionInput>(k: K, v: PromotionInput[K]) => setF(x => ({ ...x, [k]: v }));
  const setScope = (patch: Partial<Promotion["scope"]>) => setF(x => ({ ...x, scope: { ...x.scope, ...patch } }));
  const problem = promotionProblem(db, f, mockNow());

  // a sample cart: two of the first matching stocked product and one other, priced at retail
  const sample = useMemo(() => {
    const live = db.products.filter(p => !p.archivedAt && p.kind !== "variant_parent" && p.price > 0);
    const match = live.find(p => f.scope.all || f.scope.productIds?.includes(p.id) || (p.categoryId && f.scope.categoryIds?.includes(p.categoryId)) || (p.brandId && f.scope.brandIds?.includes(p.brandId)));
    const other = live.find(p => p.id !== match?.id);
    const qty = f.type === "bxgy" ? (f.buyQty ?? 1) + (f.getQty ?? 1) : f.type === "bundle_price" ? f.bundleQty ?? 2 : 2;
    return [match && { p: match, qty }, other && { p: other, qty: 1 }].filter(Boolean) as { p: typeof live[number]; qty: number }[];
  }, [db.products, f.scope, f.type, f.buyQty, f.getQty, f.bundleQty]);
  const preview = useMemo(() => {
    if (problem) return null;
    const promo = { ...f, id: "preview", createdAt: "", active: true, startsAt: new Date(0).toISOString(), endsAt: null, daysOfWeek: undefined, hours: null, customerGroupIds: undefined, usageLimit: null, perCustomerLimit: null } as Promotion;
    return evaluatePromotions({
      lines: sample.map(x => ({ productId: x.p.id, parentId: x.p.parentId, categoryId: x.p.categoryId, brandId: x.p.brandId, qty: x.qty, unitPrice: x.p.price, net: x.p.price * x.qty, minPrice: x.p.minPrice })),
      promotions: [promo], redemptions: [], now: mockNow(), channel: f.channels[0] ?? "pos", coupon: f.couponCode, enabled: { rules: true, coupons: true, groups: true },
    });
  }, [f, sample, problem]);

  if (id && !existing) return <Page title={tr("Offer", "অফার")} back={{ label: tr("Promotions", "প্রোমোশন"), to: "promotions" }}><EmptyState title={tr("Offer not found", "অফার পাওয়া যায়নি")} /></Page>;
  const save = () => void saving(async () => { await actions.savePromotion({ ...f, id: existing?.id }); toast(tr("Offer saved", "অফার সংরক্ষিত"), "success"); go("promotions"); });
  const TYPES: { value: PromoType; label: string }[] = [
    { value: "percent_off", label: tr("Percent off", "শতাংশ ছাড়") }, { value: "amount_off", label: tr("Taka off", "টাকা ছাড়") },
    { value: "bxgy", label: tr("Buy X get Y", "X কিনলে Y") }, { value: "bundle_price", label: tr("Bundle price", "বান্ডেল দাম") }, { value: "tiered", label: tr("Spend more, save more", "বেশি কিনলে বেশি ছাড়") },
  ];
  const chip = (on: boolean, text: string, onClick: () => void) => <button key={text} type="button" onClick={onClick} aria-pressed={on} className={`h-9 rounded-xl border px-3 text-[12.5px] font-semibold ${on ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-700 hover:border-black"}`}>{text}</button>;
  const toggleIn = (arr: string[] | undefined, v: string) => (arr?.includes(v) ? arr.filter(x => x !== v) : [...(arr ?? []), v]);

  return (
    <Page title={existing ? tr("Edit offer", "অফার সম্পাদনা") : tr("New offer", "নতুন অফার")} back={{ label: tr("Promotions", "প্রোমোশন"), to: "promotions" }}
      actions={<Button loading={busy} disabled={!writable || !!problem} onClick={save}>{tr("Save offer", "অফার সংরক্ষণ")}</Button>}>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          <Card title={tr("The offer", "অফার")}>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label={tr("Name (shown on the receipt)", "নাম (রসিদে দেখাবে)")} value={f.name} onChange={e => set("name", e.target.value)} />
              <TextInput label={tr("Name in Bangla", "বাংলায় নাম")} value={f.nameBn ?? ""} onChange={e => set("nameBn", e.target.value)} />
              <Select label={tr("Type", "ধরন")} value={f.type} onChange={v => set("type", v as PromoType)} options={TYPES} />
              {f.type === "percent_off" && <TextInput label={tr("Percent off", "শতাংশ ছাড়")} inputMode="decimal" value={String(f.value)} onChange={e => set("value", Number(e.target.value.replace(/[^0-9.]/g, "")) || 0)} />}
              {f.type === "amount_off" && <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Amount off", "ছাড়ের পরিমাণ")}</span><TakaInput className="w-full" paisa={f.value} onChange={v => set("value", v)} label={tr("Amount off", "ছাড়ের পরিমাণ")} /></label>}
              {f.type === "bundle_price" && <><TextInput label={tr("Any how many", "যেকোনো কয়টি")} inputMode="numeric" value={String(f.bundleQty ?? 2)} onChange={e => set("bundleQty", Number(e.target.value.replace(/\D/g, "")) || 0)} /><label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("For", "দাম")}</span><TakaInput className="w-full" paisa={f.value} onChange={v => set("value", v)} label={tr("Bundle price", "বান্ডেল দাম")} /></label></>}
              {f.type === "bxgy" && <>
                <TextInput label={tr("Buy", "কিনলে")} inputMode="numeric" value={String(f.buyQty ?? 2)} onChange={e => set("buyQty", Number(e.target.value.replace(/\D/g, "")) || 0)} />
                <TextInput label={tr("Get", "পাবেন")} inputMode="numeric" value={String(f.getQty ?? 1)} onChange={e => set("getQty", Number(e.target.value.replace(/\D/g, "")) || 0)} />
                <TextInput label={tr("…at % off (100 = free)", "…% ছাড়ে (১০০ = ফ্রি)")} inputMode="numeric" value={String(f.getPercentOff ?? 100)} onChange={e => set("getPercentOff", Number(e.target.value.replace(/\D/g, "")) || 0)} />
              </>}
            </div>
            {f.type === "amount_off" && <div className="mt-3 flex flex-wrap gap-1.5">{chip((f.applyTo ?? "each") === "each", tr("Off each item", "প্রতিটিতে"), () => set("applyTo", "each"))}{chip(f.applyTo === "order", tr("Once off the order", "পুরো অর্ডারে একবার"), () => set("applyTo", "order"))}</div>}
            {f.type === "tiered" && (
              <div className="mt-3 space-y-2">
                {(f.tiers ?? []).map((t, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span>{tr("Spend over", "এর বেশি কিনলে")}</span><TakaInput className="w-32" paisa={t.minAmount} onChange={v => set("tiers", (f.tiers ?? []).map((x, j) => (j === i ? { ...x, minAmount: v } : x)))} label={tr("Spend over", "এর বেশি")} />
                    <input aria-label="%" inputMode="numeric" value={t.pct || ""} onChange={e => set("tiers", (f.tiers ?? []).map((x, j) => (j === i ? { ...x, pct: Number(e.target.value.replace(/\D/g, "")) || 0 } : x)))} className="h-10 w-16 rounded-xl border border-neutral-200 text-center" /><span>% {tr("off", "ছাড়")}</span>
                    <button aria-label={tr("Remove", "মুছুন")} onClick={() => set("tiers", (f.tiers ?? []).filter((_, j) => j !== i))} className="text-neutral-400 hover:text-black"><Icon name="x" size={16} /></button>
                  </div>
                ))}
                <Button size="sm" variant="secondary" icon="plus" onClick={() => set("tiers", [...(f.tiers ?? []), { minAmount: ((f.tiers ?? []).at(-1)?.minAmount ?? 0) + 200000, pct: ((f.tiers ?? []).at(-1)?.pct ?? 0) + 5 }])}>{tr("Add tier", "স্তর যোগ")}</Button>
              </div>
            )}
          </Card>

          <Card title={tr("Applies to", "যেগুলোতে প্রযোজ্য")}>
            <div className="flex flex-wrap gap-1.5">{chip(!!f.scope.all, tr("Everything", "সব পণ্য"), () => setScope({ all: !f.scope.all }))}</div>
            {!f.scope.all && (
              <div className="mt-3 space-y-3">
                <div><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Categories", "ক্যাটাগরি")}</span><div className="flex flex-wrap gap-1.5">{db.categories.filter(c => !c.archivedAt).map(c => chip(!!f.scope.categoryIds?.includes(c.id), bn ? c.nameBn : c.nameEn, () => setScope({ categoryIds: toggleIn(f.scope.categoryIds, c.id) })))}</div></div>
                {db.brands.length > 0 && <div><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Brands", "ব্র্যান্ড")}</span><div className="flex flex-wrap gap-1.5">{db.brands.filter(b => !b.archivedAt).map(b => chip(!!f.scope.brandIds?.includes(b.id), b.name, () => setScope({ brandIds: toggleIn(f.scope.brandIds, b.id) })))}</div></div>}
                <div><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Products", "পণ্য")}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(f.scope.productIds ?? []).map(pid => <span key={pid} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-neutral-100 px-3 text-[12.5px] font-semibold">{productName(db, db.products.find(p => p.id === pid), bn)}<button aria-label={tr("Remove", "মুছুন")} onClick={() => setScope({ productIds: f.scope.productIds!.filter(x => x !== pid) })}><Icon name="x" size={13} /></button></span>)}
                    <Button size="sm" variant="secondary" icon="plus" onClick={() => setPicking(true)}>{tr("Add product", "পণ্য যোগ")}</Button>
                  </div>
                </div>
              </div>
            )}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <TextInput label={tr("Minimum quantity (optional)", "ন্যূনতম পরিমাণ (ঐচ্ছিক)")} inputMode="numeric" value={f.minQty ? String(f.minQty) : ""} onChange={e => set("minQty", Number(e.target.value.replace(/\D/g, "")) || undefined)} />
              <label className="block"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Minimum spend (optional)", "ন্যূনতম কেনা (ঐচ্ছিক)")}</span><TakaInput className="w-full" paisa={f.minAmount ?? 0} onChange={v => set("minAmount", v || undefined)} label={tr("Minimum spend", "ন্যূনতম কেনা")} /></label>
            </div>
          </Card>

          <Card title={tr("When and who", "কখন ও কার জন্য")}>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput type="datetime-local" label={tr("Starts", "শুরু")} value={toLocal(f.startsAt)} onChange={e => set("startsAt", fromLocal(e.target.value) ?? mockNow().toISOString())} />
              <TextInput type="datetime-local" label={tr("Ends (optional)", "শেষ (ঐচ্ছিক)")} value={toLocal(f.endsAt)} onChange={e => set("endsAt", fromLocal(e.target.value))} />
            </div>
            <div className="mt-3"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Only on (leave empty for every day)", "শুধু এই দিনে (খালি = প্রতিদিন)")}</span><div className="flex flex-wrap gap-1.5">{DAYS.map((d, i) => chip(!!f.daysOfWeek?.includes(i), bn ? d[1] : d[0], () => set("daysOfWeek", (f.daysOfWeek?.includes(i) ? f.daysOfWeek.filter(x => x !== i) : [...(f.daysOfWeek ?? []), i]).sort())))}</div></div>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <Toggle checked={!!f.hours} onChange={v => set("hours", v ? [16, 20] : null)} label={tr("Happy hours only", "নির্দিষ্ট সময়ে")} />
              {f.hours && <><select aria-label={tr("From", "থেকে")} value={f.hours[0]} onChange={e => set("hours", [Number(e.target.value), f.hours![1]])} className="h-10 rounded-xl border border-neutral-200 px-2">{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}</select><span>–</span><select aria-label={tr("To", "পর্যন্ত")} value={f.hours[1]} onChange={e => set("hours", [f.hours![0], Number(e.target.value)])} className="h-10 rounded-xl border border-neutral-200 px-2">{Array.from({ length: 24 }, (_, h) => <option key={h + 1} value={h + 1}>{h + 1}:00</option>)}</select></>}
            </div>
            <div className="mt-3"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Channels", "চ্যানেল")}</span><div className="flex flex-wrap gap-1.5">{chip(f.channels.includes("pos"), tr("In store (POS)", "দোকানে (POS)"), () => set("channels", f.channels.includes("pos") ? f.channels.filter(c => c !== "pos") : [...f.channels, "pos"]))}{chip(f.channels.includes("online"), tr("Online store", "অনলাইন স্টোর"), () => set("channels", f.channels.includes("online") ? f.channels.filter(c => c !== "online") : [...f.channels, "online"]))}</div></div>
            {can("customers.groups") && db.customerGroups.length > 0 && <div className="mt-3"><span className="mb-1.5 block text-[12.5px] font-semibold">{tr("Only for groups (leave empty for everyone)", "শুধু এই গ্রুপে (খালি = সবার জন্য)")}</span><div className="flex flex-wrap gap-1.5">{db.customerGroups.map(g => chip(!!f.customerGroupIds?.includes(g.id), bn ? g.nameBn : g.name, () => set("customerGroupIds", toggleIn(f.customerGroupIds, g.id))))}</div></div>}
          </Card>

          <Card title={tr("Coupon and limits", "কুপন ও সীমা")}>
            {can("promo.coupons") ? (
              <div className="grid gap-3 sm:grid-cols-3">
                <TextInput label={tr("Coupon code (optional)", "কুপন কোড (ঐচ্ছিক)")} value={f.couponCode ?? ""} onChange={e => set("couponCode", e.target.value.toUpperCase() || null)} placeholder="EID500" hint={tr("Applies only when the cashier enters it", "ক্যাশিয়ার লিখলে তবেই প্রযোজ্য")} />
                <TextInput label={tr("Total uses (optional)", "মোট ব্যবহার (ঐচ্ছিক)")} inputMode="numeric" value={f.usageLimit ? String(f.usageLimit) : ""} onChange={e => set("usageLimit", Number(e.target.value.replace(/\D/g, "")) || null)} />
                <TextInput label={tr("Per customer (optional)", "প্রতি গ্রাহক (ঐচ্ছিক)")} inputMode="numeric" value={f.perCustomerLimit ? String(f.perCustomerLimit) : ""} onChange={e => set("perCustomerLimit", Number(e.target.value.replace(/\D/g, "")) || null)} />
              </div>
            ) : <PlanNote>{tr(`Coupons and usage limits are on the ${planName("promo.coupons", bn)} plan`, `কুপন ${planName("promo.coupons", bn)} প্ল্যানে`)}</PlanNote>}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <TextInput label={tr("Priority (higher runs first)", "অগ্রাধিকার (বেশি = আগে)")} inputMode="numeric" value={String(f.priority)} onChange={e => set("priority", Number(e.target.value.replace(/[^0-9-]/g, "")) || 0)} />
              <div className="space-y-2 pt-1">
                <Toggle checked={f.stackable} onChange={v => set("stackable", v)} label={tr("Can combine with other offers", "অন্য অফারের সাথে চলবে")} />
                <Toggle checked={!!f.allowBelowMin} onChange={v => set("allowBelowMin", v)} label={tr("May go below the minimum price", "ন্যূনতম দামের নিচে যেতে পারে")} />
                <Toggle checked={f.active} onChange={v => set("active", v)} label={tr("Active", "সক্রিয়")} />
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <Card title={tr("What the till will do", "ক্যাশে যা হবে")}>
            {problem ? <p className="flex items-start gap-2 text-[13px] text-amber-800"><Icon name="alertCircle" size={15} /> {problem}</p> : preview && (
              <div className="space-y-2 text-[13px]">
                {sample.map((x, i) => (
                  <div key={x.p.id} className="flex items-start justify-between gap-2">
                    <span className="min-w-0"><span className="block truncate font-semibold">{productName(db, x.p, bn)} × {x.qty}</span><span className="text-[12px] text-neutral-500">{money(x.p.price * x.qty)}</span></span>
                    {preview.perLine[i] ? <StatusBadge tone="success" dot={false}>−{money(preview.perLine[i])}</StatusBadge> : <span className="text-[12px] text-neutral-400">{tr("no discount", "ছাড় নেই")}</span>}
                  </div>
                ))}
                <div className="flex justify-between border-t border-neutral-100 pt-2 font-bold"><span>{tr("Discount", "ছাড়")}</span><span>{money(preview.perLine.reduce((a, b) => a + b, 0))}</span></div>
                {f.couponCode && <p className="text-[12px] text-neutral-500">{tr(`Checked as if ${f.couponCode} was entered.`, `${f.couponCode} লেখা হয়েছে ধরে নিয়ে।`)}</p>}
                {(f.minAmount || f.minQty) && !preview.perLine.some(Boolean) ? <p className="text-[12px] text-neutral-500">{tr("This sample cart is below the minimum.", "এই নমুনা কার্ট ন্যূনতমের নিচে।")}</p> : null}
              </div>
            )}
          </Card>
          <p className="px-1 text-[12px] text-neutral-500">{tr("The till re-checks every offer when the sale is saved, so a paused or expired offer never applies.", "বিক্রি সংরক্ষণের সময় প্রতিটি অফার আবার যাচাই হয়।")}</p>
        </div>
      </div>
      <ProductPicker open={picking} onClose={() => setPicking(false)} title={tr("Add a product", "পণ্য যোগ")} showStock={false}
        filter={p => !p.archivedAt && !p.parentId && !(f.scope.productIds ?? []).includes(p.id)}
        onPick={p => { setScope({ productIds: [...(f.scope.productIds ?? []), p.id] }); setPicking(false); }} />
    </Page>
  );
}
