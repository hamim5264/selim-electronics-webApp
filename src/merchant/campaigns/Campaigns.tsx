// SMS campaigns: an offer to a chosen group of customers. Nothing is sent before the person has seen the exact number
// of people and what it costs, and said yes. Routes: campaigns · campaigns/new
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CAMPAIGN_VARS, fillText } from "@devengine/core/growth";
import type { Audience, CampaignActInput, CampaignDraft, CampaignInput, CampaignPage, CampaignPreview, CampaignStatus, CampaignView } from "@devengine/contracts/campaigns";
import type { SmsUsage } from "@devengine/contracts/khata";
import { ApiError } from "../../api/client";
import { ALL_DISTRICTS, DISTRICT_BN } from "@devengine/core/address";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { postOnce } from "../../data/shop/once";
import { useSaving } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import { FeatureGate } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { SegmentedControl, StatCard, StatusBadge, type Tone } from "../../ui/Display";
import { Field, MoneyInput, Select, TextInput, Toggle } from "../../ui/Form";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { WordList } from "../growth/useGrowth";
import { Card, KV, Page, Textarea, useMerchantNav } from "../kit";
import { SegmentCount } from "../settings/sections/Messages";

const STATUS: Record<CampaignStatus, [Tone, string, string]> = { scheduled: ["brand", "Planned", "নির্ধারিত"], sending: ["warning", "Sending", "যাচ্ছে"], paused: ["neutral", "Paused", "থামানো"], done: ["success", "Done", "শেষ"], cancelled: ["neutral", "Cancelled", "বাতিল"] };
type Offer = { id: string; name: string; couponCode?: string | null; active: boolean };

export default function Campaigns({ sub }: { sub: string[] }) {
  return <FeatureGate feature="promo.sms_campaigns">{sub[0] === "new" ? <New /> : <List />}</FeatureGate>;
}
/** What is left to send with: this month's own and bought parts. */
const leftOf = (s: SmsUsage) => (s.limit === null ? null : Math.max(0, s.limit - s.used) + s.credits);

function List() {
  const { tr, num } = useLocale();
  const t = useShopTenant(), { go } = useMerchantNav(), can = useCan();
  const [rows, setRows] = useState<CampaignView[] | null>(null), [next, setNext] = useState<string | null>(null), [sms, setSms] = useState<SmsUsage | null>(null), [error, setError] = useState(""), [paged, setPaged] = useState(false);
  const load = useCallback((cursor?: string) => shopApi<CampaignPage>(t, "GET", `/campaigns${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`).then(r => { setError(""); setRows(x => (cursor && x ? [...x, ...r.items] : r.items)); setNext(r.nextCursor); if (r.sms) setSms(r.sms); }, e => setError(errorText(e))), [t.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  const running = rows?.some(c => c.status === "sending" || c.status === "scheduled");
  useEffect(() => { // numbers move while messages go out
    if (!running || paged) return;
    const i = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30_000);
    return () => clearInterval(i);
  }, [running, paged, load]); // eslint-disable-line react-hooks/exhaustive-deps
  const left = sms && leftOf(sms);
  return (
    <Page title={tr("SMS campaigns", "এসএমএস ক্যাম্পেইন")} subtitle={tr("Send an offer to the customers you choose, between 10:00 and 20:00", "বাছাই করা গ্রাহকদের অফার পাঠান, সকাল ১০টা থেকে রাত ৮টার মধ্যে")}
      actions={can("promotions.create", { write: true }) && <Button icon="plus" onClick={() => go("campaigns/new")}>{tr("New campaign", "নতুন ক্যাম্পেইন")}</Button>}>
      {sms && <div className="grid grid-cols-2 gap-3 sm:max-w-lg"><StatCard icon="send" label={tr("SMS left", "এসএমএস বাকি")} value={left === null ? tr("No limit", "সীমা নেই") : num(left)} /><StatCard icon="activity" label={tr("Used this month", "এ মাসে গেছে")} value={num(sms.used)} /></div>}
      {error && !rows ? <ErrorState message={error} onRetry={() => void load()} /> : !rows ? <div className="space-y-2">{[0, 1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
        : !rows.length ? <EmptyState icon="send" title={tr("No campaigns yet", "এখনো কোনো ক্যাম্পেইন নেই")} body={tr("Tell people who bought from you about a new offer.", "যারা আপনার কাছে কিনেছেন তাদের নতুন অফার জানান।")} />
        : <ul className="grid gap-3 xl:grid-cols-2">{rows.map(c => <li key={c.id}><One c={c} onDone={() => void load()} /></li>)}</ul>}
      {next && <div className="flex justify-center"><Button variant="secondary" onClick={() => { setPaged(true); void load(next); }}>{tr("Show more", "আরও দেখুন")}</Button></div>}
    </Page>
  );
}

function One({ c, onDone }: { c: CampaignView; onDone: () => void }) {
  const { tr, num, money, date } = useLocale();
  const t = useShopTenant(), can = useCan(), confirm = useConfirm(), toast = useToast(), { go } = useMerchantNav();
  const [busy, saving] = useSaving();
  const r = c.result, live = c.status === "scheduled" || c.status === "sending", may = can("promotions.edit", { write: true });
  const act = (action: CampaignActInput["action"], done: string) => void saving(async () => { await shopApi(t, "POST", `/campaigns/${c.id}/act`, { action }); toast(done, "success"); onDone(); });
  const stop = async () => { if (await confirm({ title: tr("Cancel this campaign?", "ক্যাম্পেইন বাতিল করবেন?"), body: tr(`${r.waiting} people who haven't got it yet get nothing.`, `যারা এখনো পাননি (${num(r.waiting)} জন) তারা কিছু পাবেন না।`), confirmLabel: tr("Cancel the campaign", "ক্যাম্পেইন বাতিল"), cancelLabel: tr("Keep it", "রাখুন"), tone: "danger" })) act("cancel", tr("Cancelled", "বাতিল হয়েছে")); };
  return (
    <div className="flex h-full flex-col rounded-2xl border border-neutral-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2"><b className="min-w-0 flex-1 truncate text-[15px]">{c.name}</b><StatusBadge tone={STATUS[c.status][0]}>{tr(STATUS[c.status][1], STATUS[c.status][2])}</StatusBadge></div>
      <p className="mt-1 text-[12.5px] text-neutral-500">{c.status === "scheduled" ? tr(`Goes out ${date(c.sendAt, true)}`, `যাবে ${date(c.sendAt, true)}`) : date(c.startedAt ?? c.sendAt, true)} · {c.by}{c.coupon ? ` · ${c.coupon}` : ""}</p>
      <p className="mt-2 line-clamp-3 whitespace-pre-line break-words rounded-xl bg-neutral-50 px-3 py-2 text-[13px] text-neutral-700">{c.body}</p>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center sm:grid-cols-5">{([[tr("People", "জন"), c.people], [tr("Sent", "গেছে"), r.sent], [tr("Delivered", "পৌঁছেছে"), r.delivered], [tr("Failed", "ব্যর্থ"), r.failed], [tr("Left out", "বাদ"), r.skipped]] as const).map(([k, v]) => <div key={k}><dd className="text-[16px] font-bold tabular-nums">{num(v)}</dd><dt className="text-[11.5px] text-neutral-500">{k}</dt></div>)}</dl>
      <p className="mt-2 text-[12.5px] text-neutral-600">{tr(`${r.parts} SMS used`, `${num(r.parts)}টি এসএমএস খরচ`)}{c.sales && ` · ${tr(`${c.sales.count} sales with the coupon, ${money(c.sales.amount)}`, `কুপনে ${num(c.sales.count)}টি বিক্রি, ${money(c.sales.amount)}`)}`}</p>
      {c.reason === "credits" && <p className="mt-2 text-[12.5px] font-medium text-amber-700">{tr(`SMS credit ran out with ${r.waiting} people to go. Buy SMS, then go on.`, `${num(r.waiting)} জন বাকি থাকতে এসএমএস ক্রেডিট শেষ। এসএমএস কিনে আবার চালান।`)} <button type="button" className="underline" onClick={() => go("settings/sms")}>{tr("Buy SMS", "এসএমএস কিনুন")}</button></p>}
      {c.reason === "plan" && <p className="mt-2 text-[12.5px] font-medium text-amber-700">{tr("It stopped because your plan no longer has SMS campaigns.", "আপনার প্ল্যানে এসএমএস ক্যাম্পেইন আর নেই, তাই থেমেছে।")}</p>}
      {may && (live || c.status === "paused") && <div className="mt-auto flex flex-wrap gap-2 pt-3">{live ? <Button size="sm" variant="secondary" loading={busy} onClick={() => act("pause", tr("Paused", "থামানো হয়েছে"))}>{tr("Pause", "থামান")}</Button> : <Button size="sm" loading={busy} onClick={() => act("resume", tr("It goes on", "আবার চলছে"))}>{tr("Go on", "চালান")}</Button>}<Button size="sm" variant="ghost" loading={busy} onClick={() => void stop()}>{tr("Cancel", "বাতিল")}</Button></div>}
    </div>
  );
}

const START = { bn: "{shop}: প্রিয় {name}, আপনার জন্য বিশেষ অফার! অফার বন্ধ: {stop}", en: "{shop}: Dear {name}, a special offer for you! No more offers: {stop}" };
function New() {
  const { tr, bn, num, date } = useLocale();
  const t = useShopTenant(), { go } = useMerchantNav(), confirm = useConfirm(), toast = useToast();
  const groups = useShop(d => d.customerGroups), customers = useShop(d => d.customers);
  const tags = useMemo(() => [...new Set(customers.flatMap(c => c.tags ?? []))].sort(), [customers]);
  const id = useRef(crypto.randomUUID());
  const [offers, setOffers] = useState<Offer[]>([]);
  useEffect(() => { shopApi<Offer[]>(t, "GET", "/promotions").then(x => setOffers(x.filter(p => p.active && p.couponCode)), () => undefined); }, [t.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const [name, setName] = useState(""), [body, setBody] = useState(bn ? START.bn : START.en), [promotionId, setPromotion] = useState("");
  const [a, setA] = useState<Audience>({ hasDue: false, tag: undefined, district: undefined, area: undefined });
  const [later, setLater] = useState(false), [at, setAt] = useState("");
  const [seen, setSeen] = useState<{ for: string; p: CampaignPreview } | null>(null), [problem, setProblem] = useState(""), [again, setAgain] = useState(0);
  const [busy, saving] = useSaving();
  const draft: CampaignDraft = { audience: a, body: body.trim(), promotionId: promotionId || null }, ask = JSON.stringify([draft, again]);
  useEffect(() => {
    if (body.trim().length < 5) return;
    let live = true;
    const x = setTimeout(() => shopApi<CampaignPreview>(t, "POST", "/campaigns/preview", draft).then(p => { if (live) { setSeen({ for: ask, p }); setProblem(""); } }, e => { if (live) setProblem(errorText(e)); }), 500);
    return () => { live = false; clearTimeout(x); };
  }, [ask, t.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = seen?.p ?? null, fresh = seen?.for === ask && !problem, sendAt = later && at ? new Date(`${at}:00+06:00`) : null;
  const days = (v: number | null | undefined, put: (n: number | null) => void, label: string) => <TextInput label={label} inputMode="numeric" value={v ? String(v) : ""} onChange={e => { const n = Number(e.target.value.replace(/\D/g, "").slice(0, 4)); put(n > 0 ? Math.min(n, 3650) : null); }} placeholder={tr("Any", "যেকোনো")} />;
  const noStop = !body.includes("{stop}"), noCoupon = body.includes("{coupon}") !== !!promotionId;
  const wrong = name.trim().length < 2 ? tr("Give it a name", "একটি নাম দিন") : later && (!sendAt || sendAt.getTime() < Date.now()) ? tr("Choose a time that is still to come", "সামনের একটি সময় দিন") : noCoupon ? (promotionId ? tr("Put {coupon} in the text", "লেখায় {coupon} দিন") : tr("Choose the offer behind {coupon}", "{coupon} এর অফার বাছুন")) : p && !p.people ? tr("Nobody is in this group", "এই দলে কেউ নেই") : p && !p.enough ? tr("Not enough SMS credit for everybody", "সবার জন্য এসএমএস ক্রেডিট নেই") : "";
  const send = async () => {
    if (!p || !fresh || wrong) return;
    const when = sendAt ? tr(`It starts ${date(sendAt.toISOString(), true)}.`, `শুরু হবে ${date(sendAt.toISOString(), true)}।`) : Date.parse(p.firstAt) > Date.now() + 60_000 ? tr(`It starts ${date(p.firstAt, true)}, because offers go out between 10:00 and 20:00.`, `শুরু হবে ${date(p.firstAt, true)}, কারণ অফার যায় সকাল ১০টা থেকে রাত ৮টায়।`) : tr("It starts now.", "এখনই শুরু হবে।");
    if (!(await confirm({ title: tr(`Send to ${p.people} people?`, `${num(p.people)} জনকে পাঠাবেন?`), body: <><p>{tr(`This uses ${p.parts} SMS.`, `এতে ${num(p.parts)}টি এসএমএস লাগবে।`)} {when}</p>{noStop && <p className="mt-2 font-medium">{tr("The text has no link to stop offers.", "লেখায় অফার বন্ধের লিংক নেই।")}</p>}</>, confirmLabel: tr(`Send, use ${p.parts} SMS`, `পাঠান, ${num(p.parts)}টি এসএমএস`) }))) return;
    void saving(async () => {
      try {
        await postOnce<CampaignView>(t, "/campaigns", { ...draft, id: id.current, name: name.trim(), sendAt: sendAt?.toISOString() ?? null, people: p.people, parts: p.parts } satisfies CampaignInput, 60_000);
        toast(tr("Campaign saved", "ক্যাম্পেইন সেভ হয়েছে"), "success"); go("campaigns");
      } catch (e) { if (e instanceof ApiError && (e.code === "price_changed" || e.code === "limit_reached")) setAgain(n => n + 1); throw e; }
    });
  };
  return (
    <Page title={tr("New campaign", "নতুন ক্যাম্পেইন")} back={{ label: tr("SMS campaigns", "এসএমএস ক্যাম্পেইন"), to: "campaigns" }}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card title={tr("Who gets it", "কারা পাবেন")} subtitle={tr("Everything you fill in must be true for a person. Empty = everybody with a mobile number. People who said no to offers are always left out.", "যা পূরণ করবেন সবই মিলতে হবে। খালি = মোবাইল নম্বর আছে এমন সবাই। যারা অফার চান না তারা সবসময় বাদ।")}>
            <div className="grid gap-3 sm:grid-cols-2">
              {groups.length > 0 && <Select label={tr("Group", "গ্রুপ")} value={a.groupId ?? ""} onChange={v => setA({ ...a, groupId: v || null })} options={[{ value: "", label: tr("Any", "যেকোনো") }, ...groups.map(g => ({ value: g.id, label: bn ? g.nameBn : g.name }))]} />}
              {tags.length > 0 && <Select label={tr("Tag", "ট্যাগ")} value={a.tag ?? ""} onChange={v => setA({ ...a, tag: v || undefined })} options={[{ value: "", label: tr("Any", "যেকোনো") }, ...tags.map(x => ({ value: x, label: x }))]} />}
              {days(a.boughtDays, boughtDays => setA({ ...a, boughtDays }), tr("Bought in the last … days", "গত … দিনে কিনেছেন"))}
              {days(a.quietDays, quietDays => setA({ ...a, quietDays }), tr("Bought nothing for … days", "… দিন ধরে কেনেননি"))}
              <MoneyInput label={tr("Spent at least in total", "মোট কেনাকাটা অন্তত")} paisa={a.spentOver ?? 0} onChange={v => setA({ ...a, spentOver: v > 0 ? v : null })} />
              <Select label={tr("District (from online orders)", "জেলা (অনলাইন অর্ডার থেকে)")} value={a.district ?? ""} onChange={v => setA({ ...a, district: v || undefined, area: undefined })} options={[{ value: "", label: tr("Any", "যেকোনো") }, ...[...ALL_DISTRICTS].sort().map(d => ({ value: d, label: bn ? DISTRICT_BN[d] ?? d : d }))]} />
              {a.district && <TextInput label={tr("Area / upazila", "এলাকা / উপজেলা")} maxLength={80} value={a.area ?? ""} onChange={e => setA({ ...a, area: e.target.value || undefined })} />}
              <div className="sm:col-span-2"><Toggle checked={a.hasDue} onChange={hasDue => setA({ ...a, hasDue })} label={tr("Only people who owe money", "শুধু যাদের বাকি আছে")} /></div>
            </div>
          </Card>
          <Card title={tr("What it says", "কী লেখা থাকবে")}>
            <div className="space-y-3">
              <TextInput label={tr("Name of the campaign (for you)", "ক্যাম্পেইনের নাম (আপনার জন্য)")} maxLength={80} value={name} onChange={e => setName(e.target.value)} />
              <Textarea label={tr("Text", "লেখা")} rows={5} value={body} onChange={v => setBody(v.slice(0, 900))} hint={tr("Bangla letters fit 70 in one SMS, English 160.", "এক এসএমএসে বাংলা ৭০, ইংরেজি ১৬০ অক্ষর।")} />
              <WordList words={CAMPAIGN_VARS} />
              <Select label={tr("Offer behind {coupon}", "{coupon} এর অফার")} value={promotionId} onChange={setPromotion} options={[{ value: "", label: tr("No coupon", "কুপন নেই") }, ...offers.map(o => ({ value: o.id, label: `${o.name} · ${o.couponCode}` }))]} hint={offers.length ? undefined : tr("Make an offer with a coupon code under Promotions to use one.", "কুপন দিতে প্রমোশনে কুপন কোডসহ অফার বানান।")} />
              {noStop && <p className="text-[12.5px] font-medium text-amber-700">{tr("Keep {stop} in the text: people must be able to say no to offers.", "লেখায় {stop} রাখুন: মানুষ যেন অফার বন্ধ করতে পারেন।")}</p>}
            </div>
          </Card>
          <Card title={tr("When", "কখন")}>
            <SegmentedControl value={later ? "later" : "now"} onChange={v => setLater(v === "later")} options={[{ value: "now", label: tr("As soon as possible", "যত দ্রুত সম্ভব") }, { value: "later", label: tr("At a time", "নির্দিষ্ট সময়ে") }]} />
            {later && <div className="mt-3 sm:max-w-xs"><TextInput label={tr("Start", "শুরু")} type="datetime-local" value={at} onChange={e => setAt(e.target.value)} /></div>}
            <p className="mt-3 text-[12.5px] text-neutral-500">{tr("Offers only go out between 10:00 and 20:00. What is left goes the next day.", "অফার শুধু সকাল ১০টা থেকে রাত ৮টায় যায়। বাকিগুলো পরদিন যায়।")}</p>
          </Card>
        </div>
        <div className="h-fit space-y-4 lg:sticky lg:top-4">
          <Card title={tr("Before you send", "পাঠানোর আগে")}>
            {problem ? <div role="alert" className="text-[13px] text-red-600">{problem} <button type="button" className="font-semibold underline" onClick={() => setAgain(n => n + 1)}>{tr("Try again", "আবার চেষ্টা")}</button></div> : !p ? <Skeleton className="h-32 w-full" /> : (
              <div className={fresh ? "" : "opacity-60"} aria-busy={!fresh}>
                <KV k={tr("People", "জন")} v={<b>{num(p.people)}</b>} />
                {p.optedOut > 0 && <KV k={tr("Left out: no offers", "বাদ: অফার চান না")} v={num(p.optedOut)} />}
                <KV k={tr("SMS per person", "প্রতি জনে এসএমএস")} v={p.each.min === p.each.max ? num(p.each.max) : `${num(p.each.min)}–${num(p.each.max)}`} />
                <KV k={tr("SMS in total", "মোট এসএমএস")} v={<b>{num(p.parts)}</b>} />
                <KV k={tr("You have", "আপনার আছে")} v={leftOf(p.sms) === null ? tr("No limit", "সীমা নেই") : num(leftOf(p.sms)!)} />
                <div className="mt-3"><Field label={tr("Example", "নমুনা")}><p className="whitespace-pre-line break-words rounded-xl bg-neutral-50 px-3 py-2 text-[13px]">{p.sample || fillText(body, {})}</p>{p.sample && <SegmentCount text={p.sample} />}</Field></div>
              </div>
            )}
            <div className="mt-4"><Button block icon="send" loading={busy} disabled={!p || !fresh || !!wrong} onClick={() => void send()}>{later ? tr("Plan it", "নির্ধারণ করুন") : tr("Send", "পাঠান")}</Button></div>
            {wrong && <p className="mt-2 text-[12.5px] text-neutral-500">{wrong}{p && !p.enough && p.people > 0 && <> <button type="button" className="font-semibold underline" onClick={() => go("settings/sms")}>{tr("Buy SMS", "এসএমএস কিনুন")}</button></>}</p>}
          </Card>
        </div>
      </div>
    </Page>
  );
}
