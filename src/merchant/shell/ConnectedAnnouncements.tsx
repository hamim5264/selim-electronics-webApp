// API mode: announcements DevEngine sent to this shop (already targeted and live: the server
// decides). Closing one is remembered on the person's account, so it stays closed on every device.
import { useState } from "react";
import type { ShopAnnouncement } from "@devengine/contracts/engage";
import { api } from "../../api/client";
import { useShopSession } from "../../api/shopSession";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";

const TONE: Record<ShopAnnouncement["tone"], string> = { warning: "bg-amber-400 text-black", success: "bg-brand text-black", info: "bg-black text-white" };

/** "/admin/billing" means this shop's own page. */
const href = (url: string, slug: string) => (url.startsWith("/admin") ? `/${slug}${url}` : url);

export default function ConnectedAnnouncements({ items, slug }: { items: ShopAnnouncement[]; slug: string }) {
  const { me } = useShopSession();
  const { t, bn } = useLocale();
  const [closed, setClosed] = useState<string[]>([]);
  const hidden = new Set([...(me?.user.prefs.dismissed ?? []), ...closed]);
  const live = items.filter(a => !hidden.has(a.id));
  const title = (a: ShopAnnouncement) => (bn && a.titleBn) || a.titleEn;
  const body = (a: ShopAnnouncement) => (bn && a.bodyBn) || a.bodyEn;
  const dismiss = (id: string) => {
    setClosed(c => [...c, id]);
    // support staff have no account in the shop: closed for this tab only
    if (me) void api("PATCH", "/me/prefs", { dismissed: [id] }, "shop").catch(() => undefined);
  };
  const modal = live.find(a => a.kind === "modal");
  return (
    <>
      {live.filter(a => a.kind !== "modal").map(a => (
        <div key={a.id} className={`flex items-center gap-2 px-4 py-2 text-[12.5px] sm:px-5 ${TONE[a.tone]}`}>
          <Icon name="bell" size={14} className="shrink-0" />
          <span className="min-w-0 flex-1"><b>{title(a)}</b> {body(a)}</span>
          {a.ctaLabel && a.ctaUrl && <a href={href(a.ctaUrl, slug)} className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-bold text-black">{a.ctaLabel}</a>}
          <button onClick={() => dismiss(a.id)} aria-label={t("shell.dismiss")} className="shrink-0 rounded-lg p-1 opacity-70 hover:opacity-100"><Icon name="x" size={14} /></button>
        </div>
      ))}
      {modal && (
        <Dialog open onClose={() => dismiss(modal.id)} title={title(modal)} size="sm" footer={
          modal.ctaLabel && modal.ctaUrl
            ? <a href={href(modal.ctaUrl, slug)} onClick={() => dismiss(modal.id)} className="inline-flex h-10 items-center rounded-xl bg-black px-4 text-[13.5px] font-semibold text-white">{modal.ctaLabel}</a>
            : <Button onClick={() => dismiss(modal.id)}>{t("shell.dismiss")}</Button>
        }>
          <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-neutral-700">{body(modal)}</p>
        </Dialog>
      )}
    </>
  );
}
