// The messages one webhook address was sent in the last 30 days, with what it answered.
import { useState } from "react";
import type { DeliveryView, EndpointView } from "@devengine/contracts/open-data";
import { EVENT_TEXT } from "@devengine/core/openData";
import { errorText } from "../../../data/shop/actions";
import { deliveries, sendAgain } from "../../../data/shop/ownData";
import { useShopTenant } from "../../../data/shop/store";
import { useRemote } from "../../../data/shop/useRemote";
import { useLocale } from "../../../i18n";
import Button from "../../../ui/Button";
import { StatusBadge } from "../../../ui/Display";
import Sheet from "../../../ui/Sheet";
import { EmptyState, ErrorState, Skeleton } from "../../../ui/States";
import { useToast } from "../../../ui/Toast";

export default function Deliveries({ endpoint: e, edit, onClose }: { endpoint: EndpointView; edit: boolean; onClose: () => void }) {
  const { tr, bn, date, num } = useLocale();
  const t = useShopTenant(), toast = useToast(), list = useRemote(e.id, () => deliveries(t, e.id));
  const [busy, setBusy] = useState("");
  const act = async (key: string, f: () => Promise<void>) => { setBusy(key); try { await f(); } catch (x) { toast(errorText(x), "error"); } finally { setBusy(""); } };
  const again = (d: DeliveryView) => act(d.id, async () => { const v = await sendAgain(t, d.id); list.set(now => ({ ...now, items: now.items.map(x => (x.id === d.id ? v : x)) })); });
  const more = () => act("more", async () => { const p = await deliveries(t, e.id, list.data!.nextCursor); list.set(now => ({ items: [...now.items, ...p.items], nextCursor: p.nextCursor })); });
  const name = (d: DeliveryView) => (d.event === "test" ? tr("Test", "টেস্ট") : bn ? EVENT_TEXT[d.event].bn : EVENT_TEXT[d.event].en);
  return (
    <Sheet open onClose={onClose} title={tr("Messages sent", "পাঠানো মেসেজ")} width={520}>
      <p className="mb-3 break-all font-mono text-[12px] text-neutral-500">{e.url}</p>
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={() => void list.reload()} />
        : !list.data ? <div className="space-y-2">{[0, 1, 2].map(i => <Skeleton key={i} className="h-14 w-full" />)}</div>
        : !list.data.items.length ? <EmptyState icon="send" title={tr("Nothing in the last 30 days", "গত ৩০ দিনে কিছু নেই")} />
        : (
          <ul className="divide-y divide-neutral-100">
            {list.data.items.map(d => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3">
                <span className="min-w-0 flex-1 basis-44">
                  <span className="block text-[13.5px] font-semibold text-black">{name(d)}</span>
                  <span className="block text-[12px] text-neutral-500">{date(d.createdAt, true)} · {tr(d.tries === 1 ? "1 try" : `${d.tries} tries`, `${num(d.tries)} বার চেষ্টা`)}{d.httpStatus ? ` · HTTP ${d.httpStatus}` : ""}</span>
                  {d.error && d.status !== "sent" && <span className="block break-words text-[12px] text-red-700">{d.error}</span>}
                  {d.status === "waiting" && d.nextTryAt && <span className="block text-[12px] text-neutral-500">{tr("Next try", "পরের চেষ্টা")}: {date(d.nextTryAt, true)}</span>}
                </span>
                <StatusBadge tone={d.status === "sent" ? "success" : d.status === "failed" ? "danger" : "warning"}>{d.status === "sent" ? tr("Arrived", "পৌঁছেছে") : d.status === "failed" ? tr("Given up", "হয়নি") : tr("Waiting", "অপেক্ষায়")}</StatusBadge>
                {edit && d.status === "failed" && <Button size="sm" variant="secondary" loading={busy === d.id} disabled={!!busy} onClick={() => void again(d)}>{tr("Send again", "আবার পাঠান")}</Button>}
              </li>
            ))}
          </ul>
        )}
      {list.data?.nextCursor && <div className="pt-3 text-center"><Button variant="secondary" loading={busy === "more"} onClick={() => void more()}>{tr("Older", "আরও পুরোনো")}</Button></div>}
    </Sheet>
  );
}
