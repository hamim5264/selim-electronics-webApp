// Online store → Sales pages: one product, one address (/l/<name>), the order form on the page. The list and the editor.
import { useCallback, useEffect, useRef, useState } from "react";
import { emptySalesPage, type SalesPageDoc, type SalesPageFull, type SalesPageInput, type SalesPageRow } from "@devengine/contracts/sales-pages";
import { videoEmbed } from "@devengine/core/growth";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { useSaving } from "../../data/shop/shopActions";
import { useShop, useShopTenant } from "../../data/shop/store";
import { FeatureGate } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { useConfirm } from "../../ui/Confirm";
import { StatusBadge } from "../../ui/Display";
import { StickySaveBar, TextInput, Toggle } from "../../ui/Form";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { CopyLine } from "../growth/useGrowth";
import { Card, ProductPicker, Textarea, productName, useMerchantNav } from "../kit";
import ImageField from "./ImageField";

export default function SalesPages({ id }: { id?: string }) {
  return <FeatureGate feature="storefront.builder">{id ? <Open key={id} id={id} /> : <List />}</FeatureGate>;
}

function List() {
  const { tr, date } = useLocale();
  const { go } = useMerchantNav(), t = useShopTenant(), can = useCan();
  const [rows, setRows] = useState<SalesPageRow[] | null>(null), [error, setError] = useState("");
  const load = useCallback(() => { setError(""); shopApi<SalesPageRow[]>(t, "GET", "/sales-pages").then(setRows, e => setError(errorText(e))); }, [t.slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const add = can("store.edit", { write: true }) && <Button icon="plus" onClick={() => go("online-store/sales-pages/new")}>{tr("New sales page", "নতুন সেলস পেজ")}</Button>;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!rows) return <div className="space-y-2">{[0, 1, 2].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>;
  if (!rows.length) return <EmptyState icon="store" title={tr("No sales pages yet", "এখনো কোনো সেলস পেজ নেই")} body={tr("A page that sells one product. Send your adverts there: people order without leaving it.", "এক পণ্যের পেজ। বিজ্ঞাপন সেখানে পাঠান: ওই পেজেই অর্ডার হয়।")} action={add || undefined} />;
  return (
    <div className="space-y-3">
      <div className="flex justify-end">{add}</div>
      <ul className="space-y-2">{rows.map(r => (
        <li key={r.id}><button type="button" onClick={() => go(`online-store/sales-pages/${r.id}`)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-neutral-200 bg-white p-4 text-left hover:border-neutral-300">
          <span className="min-w-0 flex-1"><b className="block truncate text-[14.5px]">{r.title}</b><span className="block truncate text-[12.5px] text-neutral-500">{r.productName} · /l/{r.slug}</span></span>
          <span className="text-[12.5px] text-neutral-500">{date(r.updatedAt)}</span><StatusBadge tone={r.published ? "success" : "neutral"}>{r.published ? tr("Published", "প্রকাশিত") : tr("Draft", "খসড়া")}</StatusBadge>
        </button></li>
      ))}</ul>
    </div>
  );
}

function Open({ id }: { id: string }) {
  const t = useShopTenant();
  const [page, setPage] = useState<SalesPageFull | null>(null), [error, setError] = useState("");
  const load = useCallback(() => { if (id === "new") return; setError(""); shopApi<SalesPageFull>(t, "GET", `/sales-pages/${encodeURIComponent(id)}`).then(setPage, e => setError(errorText(e))); }, [t.slug, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (id !== "new" && !page) return <Skeleton className="h-96 w-full" />;
  return <Editor page={page} />;
}

const toLocal = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 6 * 3_600_000).toISOString().slice(0, 16) : "");
const fromLocal = (v: string) => (v ? new Date(`${v}:00+06:00`).toISOString() : null);
type Form = { title: string; slug: string; productId: string; doc: SalesPageDoc; published: boolean };
const formOf = (p: SalesPageFull | null): Form => (p ? { title: p.title, slug: p.slug, productId: p.productId, doc: { ...emptySalesPage(), ...p.doc }, published: p.published } : { title: "", slug: "", productId: "", doc: emptySalesPage(), published: false });

function Editor({ page }: { page: SalesPageFull | null }) {
  const { tr, bn, num } = useLocale();
  const { go } = useMerchantNav(), t = useShopTenant(), toast = useToast(), confirm = useConfirm(), can = useCan();
  const writable = can("store.edit", { write: true });
  const id = useRef(page?.id ?? crypto.randomUUID());
  const [saved, setSaved] = useState(page);
  const [f, setF] = useState(() => formOf(page));
  const [picking, setPicking] = useState(false);
  const [busy, saving] = useSaving();
  const db = useShop(d => d), product = db.products.find(p => p.id === f.productId);
  const doc = f.doc, setDoc = (d: Partial<SalesPageDoc>) => setF(x => ({ ...x, doc: { ...x.doc, ...d } }));
  const dirty = JSON.stringify(f) !== JSON.stringify(formOf(saved));
  const videoBad = !!doc.video && !videoEmbed(doc.video), slugBad = !/^[a-z0-9-]*$/.test(f.slug);
  const missing = f.title.trim().length < 2 ? tr("Type a name", "নাম লিখুন") : !f.productId ? tr("Choose the product", "পণ্য বাছুন") : videoBad || slugBad ? tr("Check the address and the video link", "ঠিকানা ও ভিডিও লিংক দেখুন") : "";
  const save = () => void saving(async () => {
    if (missing) throw new Error(missing);
    const clean: SalesPageDoc = { ...doc, photos: doc.photos.filter(Boolean), benefits: doc.benefits.map(b => b.trim()).filter(Boolean), quotes: doc.quotes.filter(q => q.name.trim() && q.text.trim()), faq: doc.faq.filter(q => q.q.trim() && q.a.trim()) };
    const r = await shopApi<SalesPageFull>(t, "PUT", `/sales-pages/${id.current}`, { title: f.title.trim(), slug: f.slug, productId: f.productId, doc: clean, published: f.published, seen: saved?.version ?? 0 } satisfies SalesPageInput);
    setSaved(r); setF(formOf(r));
    toast(tr("Saved", "সেভ হয়েছে"), "success");
  });
  const remove = async () => {
    if (!(await confirm({ title: tr("Delete this page?", "পেজটি মুছবেন?"), body: tr("Its address stops working. Adverts that point to it lead nowhere.", "ঠিকানাটি আর কাজ করবে না। এই পেজের বিজ্ঞাপন কোথাও যাবে না।"), confirmLabel: tr("Delete", "মুছুন"), tone: "danger" }))) return;
    void saving(async () => { await shopApi(t, "DELETE", `/sales-pages/${id.current}`); go("online-store/sales-pages"); });
  };
  const ended = !!doc.offer.endsAt && Date.parse(doc.offer.endsAt) <= Date.now();
  return (
    <fieldset disabled={!writable} className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" icon="chevronLeft" onClick={() => go("online-store/sales-pages")}>{tr("All sales pages", "সব সেলস পেজ")}</Button>
        <span className="ml-auto" />
        {saved?.published && saved.url && <a href={saved.url} target="_blank" rel="noreferrer"><Button variant="secondary">{tr("Open the page", "পেজ খুলুন")}</Button></a>}
        {saved && writable && <Button variant="ghost" icon="trash" onClick={() => void remove()}>{tr("Delete", "মুছুন")}</Button>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={tr("Page", "পেজ")}>
          <div className="space-y-3">
            <TextInput label={tr("Name (for you)", "নাম (আপনার জন্য)")} maxLength={120} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
            <TextInput label={tr("Address", "ঠিকানা")} maxLength={80} value={f.slug} onChange={e => setF({ ...f, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })} placeholder={tr("Made from the name", "নাম থেকে তৈরি হয়")} error={slugBad ? tr("Small letters, digits and -", "ছোট হাতের অক্ষর, সংখ্যা ও -") : undefined} hint={`/l/${f.slug || "…"}`} />
            <div><div className="mb-1 text-[12.5px] font-semibold">{tr("Product", "পণ্য")}</div><div className="flex items-center gap-3"><span className="min-w-0 flex-1 truncate text-[13.5px]">{product ? productName(db, product, bn) : saved?.productId === f.productId && saved ? saved.productName : tr("Not chosen yet", "এখনো বাছা হয়নি")}</span><Button size="sm" variant="secondary" onClick={() => setPicking(true)}>{tr("Choose", "বাছুন")}</Button></div></div>
            <Toggle checked={f.published} onChange={published => setF({ ...f, published })} label={tr("Published", "প্রকাশিত")} description={tr("Anybody with the address can order", "ঠিকানা থাকলে যে কেউ অর্ডার করতে পারবে")} />
            {saved && <CopyLine label={tr("Link for your adverts", "বিজ্ঞাপনের লিংক")} value={saved.url} />}
          </div>
        </Card>
        <Card title={tr("Top of the page", "পেজের উপরে")}>
          <div className="space-y-3">
            <TextInput label={tr("Headline", "শিরোনাম")} maxLength={160} value={doc.headline} onChange={e => setDoc({ headline: e.target.value })} placeholder={product ? productName(db, product, bn) : ""} />
            <TextInput label={tr("Line under it", "নিচের লাইন")} maxLength={300} value={doc.subline} onChange={e => setDoc({ subline: e.target.value })} />
            <div className="grid gap-3 sm:grid-cols-2"><TextInput label={tr("Small badge", "ছোট ব্যাজ")} maxLength={60} value={doc.badge} onChange={e => setDoc({ badge: e.target.value })} placeholder={tr("Free delivery", "ফ্রি ডেলিভারি")} /><TextInput label={tr("Button text", "বাটনের লেখা")} maxLength={40} value={doc.button} onChange={e => setDoc({ button: e.target.value })} placeholder={tr("Order now", "এখনই অর্ডার করুন")} /></div>
          </div>
        </Card>
        <Card title={tr("Offer with a timer", "টাইমারসহ অফার")} subtitle={tr("The timer counts to this real time and then goes away. It never starts again by itself.", "টাইমার এই আসল সময় পর্যন্ত গোনে, তারপর চলে যায়। নিজে থেকে আবার শুরু হয় না।")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput label={tr("Offer text", "অফারের লেখা")} maxLength={160} value={doc.offer.text} onChange={e => setDoc({ offer: { ...doc.offer, text: e.target.value } })} />
            <TextInput label={tr("Ends at", "শেষ সময়")} type="datetime-local" value={toLocal(doc.offer.endsAt)} onChange={e => setDoc({ offer: { ...doc.offer, endsAt: fromLocal(e.target.value) } })} hint={ended ? tr("This time is over: visitors see no timer.", "সময় শেষ: টাইমার দেখাবে না।") : undefined} />
          </div>
          <p className="mt-2 text-[12.5px] text-neutral-500">{tr("The price itself is the product's price. Change that or make an offer under Promotions.", "দাম পণ্যের দামই থাকে। সেটি বদলান বা প্রমোশনে অফার বানান।")}</p>
        </Card>
        <Card title={tr("Pictures and video", "ছবি ও ভিডিও")}>
          <div className="space-y-3">
            {doc.photos.map((x, i) => <ImageField key={i} label={tr(`Picture ${i + 1}`, `ছবি ${num(i + 1)}`)} value={x} onChange={url => setF(y => ({ ...y, doc: { ...y.doc, photos: url ? y.doc.photos.map((p, k) => (k === i ? url : p)) : y.doc.photos.filter((_, k) => k !== i) } }))} />)}
            {doc.photos.length < 10 && <ImageField key={`new-${doc.photos.length}`} label={doc.photos.length ? tr("One more picture", "আরেকটি ছবি") : tr("Add a picture (otherwise the product's own)", "ছবি দিন (না দিলে পণ্যের ছবি)")} value="" onChange={url => { if (url) setF(y => ({ ...y, doc: { ...y.doc, photos: [...y.doc.photos, url] } })); }} />}
            <TextInput label={tr("Video link (YouTube or Facebook)", "ভিডিও লিংক (ইউটিউব বা ফেসবুক)")} maxLength={400} value={doc.video} onChange={e => setDoc({ video: e.target.value.trim() })} error={videoBad ? tr("A YouTube or Facebook video link", "ইউটিউব বা ফেসবুক ভিডিওর লিংক দিন") : undefined} />
          </div>
        </Card>
        <Card title={tr("Why buy it", "কেন কিনবেন")}>
          <div className="space-y-3">
            <Textarea label={tr("Good points, one per line", "ভালো দিক, প্রতি লাইনে একটি")} rows={5} value={doc.benefits.join("\n")} onChange={v => setDoc({ benefits: v.split("\n").slice(0, 12).map(x => x.slice(0, 200)) })} />
            <Textarea label={tr("More about it", "আরও লেখা")} rows={5} value={doc.body} onChange={v => setDoc({ body: v.slice(0, 5000) })} />
            <TextInput label={tr("Small note under the form", "ফর্মের নিচে ছোট নোট")} maxLength={300} value={doc.note} onChange={e => setDoc({ note: e.target.value })} />
          </div>
        </Card>
        <Card title={tr("What customers told you", "ক্রেতারা আপনাকে যা বলেছেন")} subtitle={tr("Only write what a customer really said. The page says that the shop wrote it down.", "শুধু ক্রেতা সত্যি যা বলেছেন তা লিখুন। পেজে লেখা থাকে যে দোকান এটি লিখেছে।")}
          actions={doc.quotes.length < 12 && <Button size="sm" variant="secondary" icon="plus" onClick={() => setDoc({ quotes: [...doc.quotes, { name: "", text: "" }] })}>{tr("Add", "যোগ")}</Button>}>
          <ul className="space-y-4">{doc.quotes.map((q, i) => <li key={i} className="space-y-2">
            <div className="flex items-end gap-2"><div className="flex-1"><TextInput label={tr("Name", "নাম")} maxLength={80} value={q.name} onChange={e => setDoc({ quotes: doc.quotes.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })} /></div><Button variant="ghost" icon="trash" aria-label={tr("Remove", "সরান")} onClick={() => setDoc({ quotes: doc.quotes.filter((_, k) => k !== i) })} /></div>
            <Textarea label={tr("What they said", "কী বলেছেন")} rows={2} value={q.text} onChange={v => setDoc({ quotes: doc.quotes.map((x, k) => (k === i ? { ...x, text: v.slice(0, 500) } : x)) })} /></li>)}</ul>
          {!doc.quotes.length && <p className="text-[13px] text-neutral-500">{tr("None. Approved website reviews show by themselves.", "নেই। অনুমোদিত ওয়েবসাইট রিভিউ নিজে থেকেই দেখায়।")}</p>}
        </Card>
        <Card title={tr("Questions and answers", "প্রশ্ন ও উত্তর")} actions={doc.faq.length < 15 && <Button size="sm" variant="secondary" icon="plus" onClick={() => setDoc({ faq: [...doc.faq, { q: "", a: "" }] })}>{tr("Add", "যোগ")}</Button>}>
          <ul className="space-y-4">{doc.faq.map((q, i) => <li key={i} className="space-y-2">
            <div className="flex items-end gap-2"><div className="flex-1"><TextInput label={tr("Question", "প্রশ্ন")} maxLength={200} value={q.q} onChange={e => setDoc({ faq: doc.faq.map((x, k) => (k === i ? { ...x, q: e.target.value } : x)) })} /></div><Button variant="ghost" icon="trash" aria-label={tr("Remove", "সরান")} onClick={() => setDoc({ faq: doc.faq.filter((_, k) => k !== i) })} /></div>
            <Textarea label={tr("Answer", "উত্তর")} rows={2} value={q.a} onChange={v => setDoc({ faq: doc.faq.map((x, k) => (k === i ? { ...x, a: v.slice(0, 1000) } : x)) })} /></li>)}</ul>
          {!doc.faq.length && <p className="text-[13px] text-neutral-500">{tr("None yet.", "এখনো নেই।")}</p>}
        </Card>
      </div>
      <ProductPicker open={picking} onClose={() => setPicking(false)} showStock={false} title={tr("Which product?", "কোন পণ্য?")} onPick={p => { setF({ ...f, productId: p.parentId ?? p.id }); setPicking(false); }} />
      <StickySaveBar dirty={dirty} saving={busy} onSave={save} onDiscard={() => setF(formOf(saved))} />
    </fieldset>
  );
}
