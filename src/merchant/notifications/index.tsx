// Notification centre and the header bell (docs/phase-G §3). Notices come from scanNoticesTx; who sees which
// kind follows Settings → Notifications (owner rules for the owner, manager rules for managers).
import { useEffect, useMemo, useState } from "react";
import { useShopRun } from "../../data/shop/actions";
import { markNoticesTx, noticeAudience, scanNoticesTx, type UsageAlert } from "../../data/shop/config";
import { useShop } from "../../data/shop/store";
import type { Notice, NoticeKind } from "../../data/shop/types";
import { LIMITS, LIMITS_BN, LIMIT_KEYS, useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { EmptyState } from "../../ui/States";
import { useNoticeAudience } from "../access";
import { FilterSelect, Page, Tabs, useMerchantNav } from "../kit";
import { NOTICE_LABEL } from "../settings/sections/Messages";

const ICON: Record<NoticeKind, string> = { online_order: "orders", low_stock: "inventory", large_discount: "tag", void: "receipt", khata_due: "book", session_variance: "banknote", plan_usage: "zap", leave_request: "calendar" };

export function useVisibleNotices(): Notice[] {
  const who = useNoticeAudience();
  const notices = useShop(d => d.notices);
  const prefs = useShop(d => d.settings.notify);
  return useMemo(() => notices.filter(n => noticeAudience(prefs, n.kind, who)), [notices, prefs, who]);
}

/** Raise notices on load and every minute (phase H: the jobs that cause them raise them). */
export function useNoticeScanner() {
  const run = useShopRun();
  const ent = useEntitlement();
  const { bn } = useLocale();
  useEffect(() => {
    const usage = (): UsageAlert[] => LIMIT_KEYS.map(k => ({ k, l: ent.limit(k) })).filter(x => !x.l.unlimited && x.l.max > 0 && x.l.used >= x.l.max * 0.8)
      .map(x => ({ key: x.k, label: LIMITS[x.k].label, labelBn: LIMITS_BN[x.k], used: x.l.used, max: x.l.max }));
    const scan = () => { try { run((d, c) => scanNoticesTx(d, c, usage())); } catch { /* read-only shop */ } };
    scan();
    const id = setInterval(scan, 60000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ent.tenant.id, ent.effective.mode, bn]);
}

export function NoticeList({ items, onOpen, compact }: { items: Notice[]; onOpen: (n: Notice) => void; compact?: boolean }) {
  const { bn, date, tr } = useLocale();
  return (
    <ul className="divide-y divide-neutral-100">
      {items.map(n => (
        <li key={n.id}>
          <button onClick={() => onOpen(n)} className={`flex w-full items-start gap-3 px-4 text-left hover:bg-neutral-50 ${compact ? "py-2.5" : "py-3"}`}>
            <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${n.readAt ? "bg-neutral-100 text-neutral-600" : "bg-black text-brand"}`}><Icon name={ICON[n.kind]} size={16} /></span>
            <span className="min-w-0 flex-1">
              <span className={`block text-[13.5px] ${n.readAt ? "text-neutral-700" : "font-semibold text-black"}`}>{bn ? n.titleBn : n.title}</span>
              <span className="block truncate text-[12.5px] text-neutral-500">{bn ? n.bodyBn : n.body}</span>
              <span className="block text-[11.5px] text-neutral-400">{date(n.at, true)}</span>
            </span>
            {!n.readAt && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand" aria-label={tr("unread", "অপঠিত")} />}
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function NotificationCentre() {
  const { tr, bn } = useLocale();
  const { go } = useMerchantNav();
  const run = useShopRun();
  const all = useVisibleNotices();
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [kind, setKind] = useState("all");
  const rows = all.filter(n => (tab === "all" || !n.readAt) && (kind === "all" || n.kind === kind));
  const unread = all.filter(n => !n.readAt).length;
  const open = (n: Notice) => { run((d, c) => markNoticesTx(d, [n.id], c)); if (n.link) go(n.link); };
  return (
    <Page title={tr("Notifications", "নোটিফিকেশন")} wide={false}
      actions={<>
        <Button variant="secondary" disabled={!unread} onClick={() => run((d, c) => markNoticesTx(d, all.filter(n => !n.readAt).map(n => n.id), c))}>{tr("Mark all read", "সব পড়া হয়েছে")}</Button>
        <Button variant="ghost" icon="settings" onClick={() => go("settings/notifications")}>{tr("Settings", "সেটিংস")}</Button>
      </>}
      tabs={<Tabs value={tab} onChange={setTab} tabs={[{ value: "all", label: tr("All", "সব"), count: all.length }, { value: "unread", label: tr("Unread", "অপঠিত"), count: unread }]} />}>
      <FilterSelect label={tr("Type", "ধরন")} value={kind} onChange={setKind} options={[{ value: "all", label: tr("All types", "সব ধরন") }, ...(Object.keys(NOTICE_LABEL) as NoticeKind[]).map(k => ({ value: k, label: bn ? NOTICE_LABEL[k][1] : NOTICE_LABEL[k][0] }))]} />
      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
        {rows.length ? <NoticeList items={rows} onOpen={open} /> : <EmptyState icon="bell" title={tab === "unread" ? tr("You're all caught up", "সব পড়া হয়ে গেছে") : tr("No notifications yet", "এখনো কোনো নোটিফিকেশন নেই")} />}
      </div>
    </Page>
  );
}
