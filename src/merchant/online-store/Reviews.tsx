// Online store → Reviews: what buyers wrote after their order arrived. Nothing shows on the website before the shop
// lets it through.
import { useCallback, useEffect, useState } from "react";
import type { ReviewView } from "@devengine/contracts/sales-pages";
import { errorText } from "../../data/shop/actions";
import { shopApi } from "../../data/shop/connected";
import { useSaving } from "../../data/shop/shopActions";
import { useShopTenant } from "../../data/shop/store";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import { SegmentedControl } from "../../ui/Display";
import { Toggle } from "../../ui/Form";
import Icon from "../../ui/Icon";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { WithGrowth } from "../growth/useGrowth";
import { Card } from "../kit";

type State = ReviewView["status"];
export default function Reviews() {
  const { tr, num, date } = useLocale();
  const t = useShopTenant(), toast = useToast(), can = useCan(), writable = can("store.edit", { write: true });
  const [state, setState] = useState<State>("waiting");
  const [rows, setRows] = useState<ReviewView[] | null>(null), [error, setError] = useState("");
  const [busy, saving] = useSaving();
  const load = useCallback(() => {
    let live = true;
    setError(""); setRows(null);
    shopApi<ReviewView[]>(t, "GET", `/reviews?status=${state}`).then(r => { if (live) setRows(r); }, e => { if (live) setError(errorText(e)); });
    return () => { live = false; };
  }, [t.slug, state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const decide = (r: ReviewView, approve: boolean) => void saving(async () => {
    await shopApi(t, "POST", `/reviews/${r.id}`, { approve });
    setRows(x => x && x.filter(y => y.id !== r.id));
    toast(approve ? tr("It is on the website", "ওয়েবসাইটে দেখা যাচ্ছে") : tr("It stays off the website", "ওয়েবসাইটে দেখাবে না"), "success");
  });
  return (
    <div className="space-y-4">
      <Card><WithGrowth>{g => <fieldset disabled={!writable || g.busy}><Toggle checked={g.view.settings.reviews.on} onChange={on => void g.save("reviews", { on })} label={tr("Reviews on the website", "ওয়েবসাইটে রিভিউ")} description={tr("A buyer can write one after the order arrived, from the link of the order", "অর্ডার হাতে পাওয়ার পর ক্রেতা অর্ডারের লিংক থেকে লিখতে পারেন")} /></fieldset>}</WithGrowth></Card>
      <SegmentedControl value={state} onChange={setState} options={[{ value: "waiting", label: tr("To read", "পড়তে হবে") }, { value: "approved", label: tr("Shown", "দেখানো হচ্ছে") }, { value: "refused", label: tr("Not shown", "দেখানো হয় না") }]} />
      {error ? <ErrorState message={error} onRetry={load} /> : !rows ? <div className="space-y-2">{[0, 1].map(i => <Skeleton key={i} className="h-24 w-full" />)}</div> : !rows.length ? <EmptyState icon="star" title={state === "waiting" ? tr("Nothing to read", "পড়ার কিছু নেই") : tr("None here", "এখানে কিছু নেই")} /> : (
        <ul className="grid gap-3 lg:grid-cols-2">{rows.map(r => (
          <li key={r.id} className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2 text-[13.5px]"><b>{r.name}</b><span role="img" aria-label={tr(`${r.stars} of 5 stars`, `৫-এ ${num(r.stars)} তারা`)} className="inline-flex">{[1, 2, 3, 4, 5].map(i => <Icon key={i} name="star" size={14} className={i <= r.stars ? "fill-current text-black" : "text-neutral-300"} />)}</span></div>
            <p className="text-[12.5px] text-neutral-500">{r.productName} · {r.orderNo} · {date(r.at)}</p>
            <p className="mt-2 flex-1 whitespace-pre-line break-words text-[13.5px] text-neutral-800">{r.text || <span className="text-neutral-500">{tr("Only stars, no words", "শুধু তারা, লেখা নেই")}</span>}</p>
            {writable && <div className="mt-3 flex gap-2">{r.status !== "approved" && <Button size="sm" icon="check" loading={busy} onClick={() => decide(r, true)}>{tr("Show it", "দেখান")}</Button>}{r.status !== "refused" && <Button size="sm" variant="secondary" loading={busy} onClick={() => decide(r, false)}>{r.status === "approved" ? tr("Take it off", "সরান") : tr("Don't show", "দেখাবেন না")}</Button>}</div>}
          </li>
        ))}</ul>
      )}
    </div>
  );
}
