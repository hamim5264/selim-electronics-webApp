// Unfinished orders: people who typed their number in the website's checkout and left. Call them, note what they said,
// or make the order for them. Kept for some days, then deleted by itself.
import { useCallback, useEffect, useRef, useState } from "react";
import { fillText } from "@devengine/core/growth";
import type { DraftPage, DraftStatus, DraftUpdateInput, DraftView, GrowthInputs } from "@devengine/contracts/growth";
import { DISTRICT_BN } from "../../data/bdAddress";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { useSaving } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import { FeatureGate } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge, type Tone } from "../../ui/Display";
import { Field, Select, Toggle } from "../../ui/Form";
import Sheet from "../../ui/Sheet";
import { EmptyState } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { SaveRow, WithGrowth, useDraftOf, type Growth } from "../growth/useGrowth";
import { Card, KV, Page, SearchBox, Tabs, Textarea, useMerchantNav } from "../kit";
import { waLink } from "../money/shared";
import { SegmentCount } from "../settings/sections/Messages";
import { telLink, useOrderRights } from "./shared";

const STATUS: Record<DraftStatus, { tone: Tone; en: string; bn: string }> = {
  new: { tone: "brand", en: "New", bn: "নতুন" }, called: { tone: "warning", en: "Called", bn: "কল করা হয়েছে" }, won: { tone: "success", en: "Ordered", bn: "অর্ডার হয়েছে" }, lost: { tone: "neutral", en: "Lost", bn: "হয়নি" },
};
const ALL: DraftStatus[] = ["new", "called", "won", "lost"];

export default function Unfinished({ sub }: { sub: string[] }) {
  const { tr } = useLocale();
  return (
    <FeatureGate feature="orders.incomplete">{sub[0] === "settings"
      ? <Page wide={false} title={tr("Unfinished order settings", "অসম্পূর্ণ অর্ডারের সেটিংস")} back={{ label: tr("Unfinished orders", "অসম্পূর্ণ অর্ডার"), to: "unfinished" }}><WithGrowth>{g => <Settings g={g} />}</WithGrowth></Page>
      : <List />}</FeatureGate>
  );
}

function List() {
  const { tr, bn, money, num, date } = useLocale();
  const t = useShopTenant(), { go } = useMerchantNav(), rights = useOrderRights(), can = useCan();
  const [tab, setTab] = useState<DraftStatus | "all">("new");
  const [q, setQ] = useState(""), [ask, setAsk] = useState("");
  const [rows, setRows] = useState<DraftView[] | undefined>(), [next, setNext] = useState<string | null>(null), [sum, setSum] = useState<DraftPage["summary"]>(null), [error, setError] = useState("");
  const [open, setOpen] = useState<DraftView | null>(null), [more, setMore] = useState(false);
  const turn = useRef(0);
  useEffect(() => { const x = setTimeout(() => setAsk(q.trim()), 300); return () => clearTimeout(x); }, [q]);
  const load = useCallback((cursor?: string) => {
    const mine = ++turn.current, p = new URLSearchParams({ ...(tab === "all" ? {} : { status: tab }), ...(ask ? { q: ask } : {}), ...(cursor ? { cursor } : {}) });
    setError(""); if (cursor) setMore(true); else setRows(undefined);
    return shopApi<DraftPage>(t, "GET", `/unfinished?${p}`).then(r => {
      if (mine !== turn.current) return;
      setRows(x => (cursor ? [...(x ?? []), ...r.items] : r.items)); setNext(r.nextCursor); if (r.summary) setSum(r.summary);
    }, e => { if (mine === turn.current) setError(errorText(e)); }).finally(() => setMore(false));
  }, [t.slug, tab, ask]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  const place = (d: DraftView) => [d.upazila, bn ? DISTRICT_BN[d.district] ?? d.district : d.district].filter(Boolean).join(", ");
  const what = (d: DraftView) => d.items.map(i => `${num(i.qty)}× ${i.name}`).join(", ");
  const badge = (d: DraftView) => <StatusBadge tone={STATUS[d.status].tone}>{tr(STATUS[d.status].en, STATUS[d.status].bn)}</StatusBadge>;
  const columns: Column<DraftView>[] = [
    { key: "c", header: tr("Customer", "গ্রাহক"), render: d => <span><span className="block font-semibold text-black">{d.name || tr("No name yet", "নাম নেই")}</span><span className="block text-[12px] tabular-nums text-neutral-500">{d.phone}{place(d) ? ` · ${place(d)}` : ""}</span></span> },
    { key: "i", header: tr("Wanted", "যা চেয়েছেন"), hideMd: true, render: d => <span className="block max-w-[280px] truncate text-neutral-600">{what(d)}</span> },
    { key: "t", header: tr("Left", "চলে গেছেন"), render: d => <span className="text-[12.5px] text-neutral-600">{date(d.seenAt, true)}</span> },
    { key: "s", header: tr("Status", "অবস্থা"), render: d => <span className="flex flex-col items-start gap-1">{badge(d)}{d.smsAt && <span className="text-[11.5px] text-neutral-500">{tr("SMS sent", "এসএমএস গেছে")}</span>}</span> },
    { key: "v", header: tr("Value", "মূল্য"), align: "right", render: d => <span className="font-semibold tabular-nums text-black">{money(d.value)}</span> },
  ];
  return (
    <Page title={tr("Unfinished orders", "অসম্পূর্ণ অর্ডার")} subtitle={tr("They typed their number on your website and left before ordering", "ওয়েবসাইটে নম্বর লিখে অর্ডার না করেই চলে গেছেন")}
      actions={can("orders.edit") && <Button variant="secondary" icon="settings" onClick={() => go("unfinished/settings")}>{tr("Settings", "সেটিংস")}</Button>}
      tabs={<Tabs value={tab} onChange={setTab} tabs={[...ALL.map(s => ({ value: s, label: tr(STATUS[s].en, STATUS[s].bn), count: sum?.counts[s] ?? 0 })), { value: "all" as const, label: tr("All", "সব") }]} />}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label={tr("Can still be won back", "এখনো ফেরানো যায়")} value={sum ? money(sum.open) : "…"} icon="shoppingCart" />
        <StatCard label={tr("Won back, 30 days", "ফেরত এসেছে, ৩০ দিন")} value={sum ? money(sum.won) : "…"} icon="check" />
        <StatCard label={tr("Lost, 30 days", "হারিয়েছে, ৩০ দিন")} value={sum ? money(sum.lost) : "…"} icon="x" />
      </div>
      <SearchBox value={q} onChange={setQ} placeholder={tr("Name or phone", "নাম বা ফোন")} />
      <DataView rows={rows} columns={columns} rowKey={d => d.id} loading={!rows && !error} error={error || null} onRetry={() => void load()} onRowClick={setOpen}
        renderCard={d => <div className="w-full text-left"><span className="flex items-center justify-between gap-2"><b className="truncate text-[14px]">{d.name || d.phone}</b>{badge(d)}</span><span className="block text-[12.5px] tabular-nums text-neutral-500">{d.phone} · {date(d.seenAt, true)}</span><span className="mt-1 flex justify-between gap-3 text-[13px]"><span className="min-w-0 truncate text-neutral-600">{what(d)}</span><b className="tabular-nums">{money(d.value)}</b></span></div>}
        empty={<EmptyState icon="shoppingCart" title={ask || tab !== "new" ? tr("None here", "এখানে কিছু নেই") : tr("Nobody left without ordering", "কেউ অর্ডার না করে চলে যায়নি")} body={ask || tab !== "new" ? undefined : tr("When somebody types their number in your website's checkout and leaves, they show up here.", "কেউ ওয়েবসাইটের চেকআউটে নম্বর লিখে চলে গেলে এখানে দেখা যাবে।")} />} />
      {next && <div className="flex justify-center"><Button variant="secondary" loading={more} onClick={() => void load(next)}>{tr("Show more", "আরও দেখুন")}</Button></div>}
      {open && <Detail key={open.id} d={open} writable={rights.edit} onClose={() => setOpen(null)} onSaved={d => { setOpen(d); void load(); }} />}
    </Page>
  );
}

function Detail({ d, writable, onClose, onSaved }: { d: DraftView; writable: boolean; onClose: () => void; onSaved: (d: DraftView) => void }) {
  const { tr, bn, money, num, date } = useLocale();
  const t = useShopTenant(), { go } = useMerchantNav(), rights = useOrderRights(), toast = useToast(), shop = useShop(s => s.settings);
  const [busy, saving] = useSaving();
  const [status, setStatus] = useState<DraftStatus>(d.status), [note, setNote] = useState(d.note ?? "");
  const name = (bn && shop.nameBn) || shop.nameEn;
  const text = tr(`Hello${d.name ? ` ${d.name}` : ""}, this is ${name}. You started an order on our website. Can we help you finish it?`, `আসসালামু আলাইকুম${d.name ? ` ${d.name}` : ""}, ${name} থেকে বলছি। আপনি আমাদের ওয়েবসাইটে একটি অর্ডার শুরু করেছিলেন। শেষ করতে সাহায্য করব?`);
  const save = () => void saving(async () => { const r = await shopApi<DraftView>(t, "PUT", `/unfinished/${d.id}`, { status, note: note.trim() || undefined, ...(d.orderId ? { orderId: d.orderId } : {}) } satisfies DraftUpdateInput); toast(tr("Saved", "সেভ হয়েছে"), "success"); onSaved(r); });
  return (
    <Sheet open onClose={onClose} title={d.name || d.phone} width={460} footer={writable && <div className="flex flex-wrap justify-end gap-2">{rights.create && !d.orderId && <Button variant="secondary" icon="orders" onClick={() => go(`orders/new/${d.id}`)}>{tr("Make the order", "অর্ডার তৈরি করুন")}</Button>}<Button loading={busy} disabled={status === d.status && note.trim() === (d.note ?? "")} onClick={save}>{tr("Save", "সেভ")}</Button></div>}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2"><a href={telLink(d.phone)}><Button icon="phone">{tr("Call", "কল")} {d.phone}</Button></a><a href={waLink(d.phone, text)} target="_blank" rel="noreferrer"><Button variant="secondary" icon="send">{tr("WhatsApp", "হোয়াটসঅ্যাপ")}</Button></a></div>
        <div>
          <KV k={tr("Address", "ঠিকানা")} v={[d.line, d.upazila, d.district].filter(Boolean).join(", ") || tr("Not typed", "লেখা হয়নি")} />
          <KV k={tr("Started", "শুরু")} v={date(d.createdAt, true)} /><KV k={tr("Last seen", "শেষ দেখা")} v={date(d.seenAt, true)} />
          {d.smsAt && <KV k={tr("SMS sent", "এসএমএস গেছে")} v={date(d.smsAt, true)} />}
          {d.orderId && <KV k={tr("Order", "অর্ডার")} v={<button type="button" className="font-semibold underline" onClick={() => go(`orders/${d.orderId}`)}>{d.orderNo}</button>} />}
        </div>
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">{d.items.map(i => <li key={i.productId} className="flex justify-between gap-3 px-3 py-2 text-[13px]"><span className="min-w-0">{i.name} × {num(i.qty)}</span><span className="tabular-nums">{money(i.price * i.qty)}</span></li>)}<li className="flex justify-between px-3 py-2 text-[13.5px] font-semibold"><span>{tr("Value", "মূল্য")}</span><span className="tabular-nums">{money(d.value)}</span></li></ul>
        <fieldset disabled={!writable} className="space-y-3">
          <Select label={tr("What happened", "কী হলো")} value={status} onChange={v => setStatus(v as DraftStatus)} options={ALL.map(s => ({ value: s, label: tr(STATUS[s].en, STATUS[s].bn) }))} />
          <Textarea label={tr("Note", "নোট")} value={note} onChange={v => setNote(v.slice(0, 500))} />
        </fieldset>
        {d.by && <p className="text-[12.5px] text-neutral-500">{tr(`Last changed by ${d.by}`, `শেষ বদলেছেন ${d.by}`)}</p>}
      </div>
    </Sheet>
  );
}

function Settings({ g }: { g: Growth }) {
  const { tr, num } = useLocale();
  const can = useCan(), writable = can("orders.edit", { write: true }), shop = useShop(s => s.settings);
  const u = g.view.settings.unfinished;
  const f = useDraftOf<GrowthInputs["unfinished"]>({ on: u.on, keepDays: u.keepDays, sms: { on: u.sms.on, afterMinutes: u.sms.afterMinutes, text: u.sms.text } });
  const v = f.value, sample = fillText(v.sms.text, { shop: shop.nameBn || shop.nameEn, link: "https://example.com/checkout" });
  return (
    <Card>
      <fieldset disabled={!writable} className="space-y-4">
        <Toggle checked={v.on} onChange={on => f.set({ ...v, on })} label={tr("Keep unfinished orders", "অসম্পূর্ণ অর্ডার রাখুন")} description={tr("The checkout tells visitors that their details are kept", "চেকআউটে লেখা থাকে যে তথ্য রাখা হচ্ছে")} />
        <Select label={tr("Delete them after", "যত দিন পর মুছবে")} value={String(v.keepDays)} onChange={x => f.set({ ...v, keepDays: Number(x) })} options={[...new Set([7, 14, 30, 60, 90, v.keepDays])].sort((a, b) => a - b).map(n => ({ value: String(n), label: tr(`${n} days`, `${num(n)} দিন`) }))} />
        <div className="space-y-3 border-t border-neutral-100 pt-4">
          <Toggle checked={v.sms.on} onChange={on => f.set({ ...v, sms: { ...v.sms, on } })} label={tr("Send one SMS by itself", "নিজে থেকে একটি এসএমএস পাঠান")} description={tr("One time per person, with your SMS credit, outside quiet hours. Only for people who leave after you switch it on.", "প্রতি জনকে একবার, আপনার এসএমএস ক্রেডিটে, নীরব সময়ের বাইরে। শুধু চালুর পরে যারা চলে যাবেন।")} />
          {v.sms.on && <>
            <Select label={tr("Wait", "অপেক্ষা")} value={String(v.sms.afterMinutes)} onChange={x => f.set({ ...v, sms: { ...v.sms, afterMinutes: Number(x) } })} options={[...new Set([15, 30, 60, 120, 360, 1440, v.sms.afterMinutes])].sort((a, b) => a - b).map(n => ({ value: String(n), label: n < 60 ? tr(`${n} minutes`, `${num(n)} মিনিট`) : tr(`${n / 60} hours`, `${num(n / 60)} ঘণ্টা`) }))} />
            <Textarea label={tr("Text", "লেখা")} value={v.sms.text} onChange={text => f.set({ ...v, sms: { ...v.sms, text: text.slice(0, 600) } })} hint="{shop} {link}" />
            <Field label={tr("How it looks", "যেমন দেখাবে")}><p className="whitespace-pre-line break-words rounded-xl bg-neutral-50 px-3 py-2 text-[13px]">{sample}</p><SegmentCount text={sample} /></Field>
          </>}
        </div>
      </fieldset>
      {writable && <SaveRow dirty={f.dirty} busy={g.busy} ok={v.sms.text.trim().length >= 5} onSave={() => void g.save("unfinished", v)} onReset={f.reset} />}
    </Card>
  );
}
