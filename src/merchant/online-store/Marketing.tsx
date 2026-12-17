// Online store → Marketing: what Facebook and TikTok hear from the server, product feeds for their catalogues and
// Google, and money sent straight to the shop's own wallet number.
import { useCallback, useEffect, useState } from "react";
import type { GrowthInputs, TrackingLog, TrackingEventView } from "@devengine/contracts/growth";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { useShopTenant } from "../../data/shop/store";
import { FeatureGate } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { StatusBadge } from "../../ui/Display";
import { Select, TextInput, Toggle } from "../../ui/Form";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useCan } from "../access";
import { CopyLine, SaveRow, WithGrowth, useDraftOf, type Growth } from "../growth/useGrowth";
import { Card, useMerchantNav } from "../kit";

export default function Marketing() {
  return <WithGrowth>{g => <div className="space-y-4"><FeatureGate feature="storefront.server_tracking"><Tracking g={g} /><Log /></FeatureGate><Feeds g={g} /></div>}</WithGrowth>;
}

function Tracking({ g }: { g: Growth }) {
  const { tr } = useLocale();
  const can = useCan(), { go } = useMerchantNav(), writable = can("store.edit", { write: true });
  const t = g.view.settings.tracking, tokens = g.view.tokens;
  const f = useDraftOf<GrowthInputs["tracking"]>({ tiktokPixelId: t.tiktokPixelId, purchase: t.purchase, facebook: t.facebook, tiktok: t.tiktok });
  const v = f.value, fbToken = v.facebookToken, ttToken = v.tiktokToken;
  const fbReady = !!g.view.pixelId && (fbToken === undefined ? tokens.facebook : !!fbToken), ttReady = !!v.tiktokPixelId && (ttToken === undefined ? tokens.tiktok : !!ttToken);
  const ok = (!v.facebook.on || fbReady) && (!v.tiktok.on || ttReady) && (!fbToken || fbToken.length >= 20) && (!ttToken || ttToken.length >= 10) && /^[A-Z0-9]*$/.test(v.tiktokPixelId);
  const key = (has: boolean, value: string | null | undefined, put: (x: string | null | undefined) => void, label: string, hint: string) => (
    <div>
      <TextInput label={label} type="password" autoComplete="off" value={value ?? ""} onChange={e => put(e.target.value.trim() || undefined)} placeholder={has && value !== null ? tr("Saved. Type a new one to change it", "সেভ আছে। বদলাতে নতুনটি লিখুন") : ""} hint={hint} />
      {has && value === undefined && <button type="button" className="mt-1 text-[12.5px] font-semibold underline" onClick={() => put(null)}>{tr("Delete the saved one", "সেভ করাটি মুছুন")}</button>}
      {value === null && <p className="mt-1 text-[12.5px] font-medium text-amber-700">{tr("It is deleted when you save.", "সেভ করলে মুছে যাবে।")} <button type="button" className="underline" onClick={() => put(undefined)}>{tr("Keep it", "রাখুন")}</button></p>}
    </div>
  );
  const save = async () => { const done = await g.save("tracking", v); if (done) f.set({ tiktokPixelId: v.tiktokPixelId, purchase: v.purchase, facebook: v.facebook, tiktok: v.tiktok }); };
  return (
    <Card title={tr("Tell ad networks from the server", "সার্ভার থেকে বিজ্ঞাপন নেটওয়ার্ককে জানান")} subtitle={tr("Sales count even when a browser blocks the pixel. The same sale is never counted twice. Phone and name leave only in hashed form.", "ব্রাউজার পিক্সেল আটকালেও বিক্রি গোনা হয়। একই বিক্রি দুবার গোনা হয় না। ফোন ও নাম শুধু হ্যাশ আকারে যায়।")}>
      <fieldset disabled={!writable} className="space-y-6">
        <div className="space-y-3">
          <Toggle checked={v.facebook.on} onChange={on => f.set({ ...v, facebook: { ...v.facebook, on } })} disabled={!fbReady && !v.facebook.on} label="Facebook Conversions API" description={!g.view.pixelId ? tr("Set the Pixel ID first (Settings tab)", "আগে পিক্সেল আইডি দিন (সেটিংস ট্যাব)") : `Pixel ${g.view.pixelId}`} />
          {!g.view.pixelId && <Button size="sm" variant="secondary" onClick={() => go("online-store/settings")}>{tr("Open settings", "সেটিংস খুলুন")}</Button>}
          <div className="grid gap-3 sm:grid-cols-2">
            {key(tokens.facebook, fbToken, x => f.set({ ...v, facebookToken: x }), tr("Access token", "অ্যাক্সেস টোকেন"), "Events Manager → Settings → Conversions API → Generate access token")}
            <TextInput label={tr("Test event code (optional)", "টেস্ট ইভেন্ট কোড (ঐচ্ছিক)")} value={v.facebook.testCode} onChange={e => f.set({ ...v, facebook: { ...v.facebook, testCode: e.target.value.trim() } })} placeholder="TEST12345" hint={tr("While it is filled in, events only show under Test Events. Empty it afterwards.", "এটি থাকলে ইভেন্ট শুধু Test Events-এ দেখায়। পরে খালি করুন।")} />
          </div>
        </div>
        <div className="space-y-3 border-t border-neutral-100 pt-4">
          <TextInput label="TikTok Pixel ID" value={v.tiktokPixelId} onChange={e => f.set({ ...v, tiktokPixelId: e.target.value.trim().toUpperCase() })} hint={tr("Works in the browser as soon as it is saved.", "সেভ করলেই ব্রাউজারে কাজ করে।")} />
          <Toggle checked={v.tiktok.on} onChange={on => f.set({ ...v, tiktok: { ...v.tiktok, on } })} disabled={!ttReady && !v.tiktok.on} label="TikTok Events API" description={ttReady ? undefined : tr("Needs the Pixel ID and an access token", "পিক্সেল আইডি ও অ্যাক্সেস টোকেন লাগবে")} />
          <div className="grid gap-3 sm:grid-cols-2">
            {key(tokens.tiktok, ttToken, x => f.set({ ...v, tiktokToken: x }), tr("Access token", "অ্যাক্সেস টোকেন"), "TikTok Events Manager → Settings → Events API → Generate access token")}
            <TextInput label={tr("Test event code (optional)", "টেস্ট ইভেন্ট কোড (ঐচ্ছিক)")} value={v.tiktok.testCode} onChange={e => f.set({ ...v, tiktok: { ...v.tiktok, testCode: e.target.value.trim() } })} />
          </div>
        </div>
        <div className="border-t border-neutral-100 pt-4"><Select label={tr("When is it a sale?", "কখন বিক্রি ধরা হবে?")} value={v.purchase} onChange={x => f.set({ ...v, purchase: x as typeof v.purchase })} options={[{ value: "placed", label: tr("When the order is placed", "অর্ডার করলেই") }, { value: "confirmed", label: tr("When you confirm the order", "আপনি কনফার্ম করলে") }]} hint={tr("Confirmed: adverts learn from real orders, not from fake ones.", "কনফার্ম করলে: বিজ্ঞাপন আসল অর্ডার থেকে শেখে, ভুয়া থেকে নয়।")} /></div>
      </fieldset>
      {writable && <SaveRow dirty={f.dirty} busy={g.busy} ok={ok} onSave={() => void save()} onReset={f.reset} />}
      {!ok && f.dirty && <p className="mt-2 text-right text-[12.5px] text-neutral-500">{tr("Something is missing above: check the ids and tokens.", "উপরে কিছু বাকি আছে: আইডি ও টোকেন দেখুন।")}</p>}
    </Card>
  );
}

const STATE: Record<TrackingEventView["status"], ["neutral" | "success" | "danger" | "brand", string, string]> = { held: ["neutral", "Waits for the order to be confirmed", "অর্ডার কনফার্মের অপেক্ষায়"], waiting: ["brand", "On its way", "যাচ্ছে"], sent: ["success", "Sent", "গেছে"], failed: ["danger", "Failed", "ব্যর্থ"] };
function Log() {
  const { tr, num, date } = useLocale();
  const t = useShopTenant();
  const [log, setLog] = useState<TrackingLog | null>(null), [error, setError] = useState("");
  const load = useCallback(() => { setError(""); shopApi<TrackingLog>(t, "GET", "/growth/tracking-events").then(setLog, e => setError(errorText(e))); }, [t.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  return (
    <Card title={tr("What was sent", "কী পাঠানো হয়েছে")} actions={<Button size="sm" variant="ghost" icon="rotateCcw" onClick={load}>{tr("Refresh", "রিফ্রেশ")}</Button>}
      subtitle={log ? tr(`Last 24 hours: ${log.day.sent} sent, ${log.day.waiting} waiting, ${log.day.failed} failed`, `গত ২৪ ঘণ্টা: ${num(log.day.sent)} গেছে, ${num(log.day.waiting)} অপেক্ষায়, ${num(log.day.failed)} ব্যর্থ`) : undefined}>
      {error ? <ErrorState message={error} onRetry={load} /> : !log ? <Skeleton className="h-24 w-full" /> : !log.items.length ? <EmptyState icon="activity" title={tr("Nothing yet", "এখনো কিছু নেই")} body={tr("Events show here when people visit your website.", "মানুষ ওয়েবসাইটে এলে এখানে দেখা যাবে।")} /> : (
        <ul className="max-h-80 divide-y divide-neutral-100 overflow-y-auto">{log.items.map(e => (
          <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[13px]">
            <b>{e.event}</b><span className="text-neutral-500">{e.provider === "facebook" ? "Facebook" : "TikTok"}{e.orderNo ? ` · ${e.orderNo}` : ""} · {date(e.at, true)}</span>
            <span className="ml-auto"><StatusBadge tone={STATE[e.status][0]}>{tr(STATE[e.status][1], STATE[e.status][2])}</StatusBadge></span>
            {e.error && <span className="w-full break-words text-[12.5px] text-red-600">{e.error}</span>}
          </li>
        ))}</ul>
      )}
    </Card>
  );
}

function Feeds({ g }: { g: Growth }) {
  const { tr } = useLocale();
  return (
    <Card title={tr("Product feeds", "পণ্যের ফিড")} subtitle={tr("Give these addresses to Google Merchant Center and Facebook Commerce Manager. They read your products, prices and stock by themselves.", "Google Merchant Center ও Facebook Commerce Manager-এ এই ঠিকানা দিন। তারা নিজেরাই পণ্য, দাম ও স্টক পড়ে নেয়।")}>
      {g.view.feeds ? <div className="space-y-3"><CopyLine label="Google Merchant Center (XML)" value={g.view.feeds.google} /><CopyLine label={tr("Facebook / Instagram catalogue (CSV)", "ফেসবুক / ইনস্টাগ্রাম ক্যাটালগ (CSV)")} value={g.view.feeds.facebook} /><p className="text-[12.5px] text-neutral-500">{tr("Products without a picture or a price are left out.", "ছবি বা দাম নেই এমন পণ্য থাকে না।")}</p></div>
        : <p className="text-[13.5px] text-neutral-600">{tr("Publish your website first. Then the addresses are here.", "আগে ওয়েবসাইট প্রকাশ করুন। তারপর ঠিকানা এখানে থাকবে।")}</p>}
    </Card>
  );
}

/** Under the website's settings: money sent to the shop's own number at checkout. */
export function WalletCard() {
  const { tr } = useLocale();
  const can = useCan(), { go } = useMerchantNav();
  return <WithGrowth>{g => <WalletForm g={g} writable={can("store.edit", { write: true })} openPayments={() => go("settings/payments")} tr={tr} />}</WithGrowth>;
}
function WalletForm({ g, writable, openPayments, tr }: { g: Growth; writable: boolean; openPayments: () => void; tr: (en: string, bn: string) => string }) {
  const f = useDraftOf(g.view.settings.wallet), numbers = g.view.wallets;
  return (
    <Card title={tr("Money to your own bKash or Nagad number", "নিজের বিকাশ বা নগদ নম্বরে টাকা")} subtitle={tr("The buyer sends the money, types the TrxID, and the order waits until you have checked it.", "ক্রেতা টাকা পাঠিয়ে TrxID লেখেন, আপনি দেখা পর্যন্ত অর্ডার অপেক্ষা করে।")}>
      <p className="mb-3 text-[13px] text-neutral-700">{numbers.length ? numbers.map(n => `${n.method === "bkash" ? "bKash" : n.method === "nagad" ? "Nagad" : "Rocket"}: ${n.number}`).join(" · ") : tr("No number is set yet.", "এখনো কোনো নম্বর দেওয়া নেই।")} <button type="button" className="font-semibold underline" onClick={openPayments}>{tr("Payment methods", "পেমেন্ট পদ্ধতি")}</button></p>
      <fieldset disabled={!writable} className="space-y-3">
        <Toggle checked={f.value.full} onChange={full => f.set({ ...f.value, full })} disabled={!numbers.length && !f.value.full} label={tr("Pay the whole order this way", "পুরো অর্ডারের টাকা এভাবে")} />
        <Toggle checked={f.value.delivery} onChange={delivery => f.set({ ...f.value, delivery })} disabled={!numbers.length && !f.value.delivery} label={tr("Only the delivery charge, rest on delivery", "শুধু ডেলিভারি চার্জ, বাকি ডেলিভারিতে")} description={tr("Needs cash on delivery to be on", "ক্যাশ অন ডেলিভারি চালু থাকতে হবে")} />
      </fieldset>
      {writable && <SaveRow dirty={f.dirty} busy={g.busy} onSave={() => void g.save("wallet", f.value)} onReset={f.reset} />}
    </Card>
  );
}
