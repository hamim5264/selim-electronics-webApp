// What the Super Admin pushes into a shop's admin (phase B): support-session banner with a timer,
// the owner's consent prompt, and targeted announcements (banner + one-time pop-up).
import { useEffect, useState } from "react";
import { mockNow, useMockDb } from "../../data/mock/store";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import { Dialog } from "../../ui/Sheet";
import { activeSession, endSupportSession, respondSupportAccess } from "../../workspace/actions";
import { announcementMatches } from "../../workspace/logic";
import { say } from "../../brand";

const DISMISS_KEY = "devengine_dismissed_announcements";
const readDismissed = (): string[] => { try { return JSON.parse(localStorage.getItem(DISMISS_KEY) || "[]") as string[]; } catch { return []; } };

export default function PlatformBanners() {
  const { tenant } = useEntitlement();
  const { t, settings } = useLocale();
  const bn = settings.lang === "bn";
  const db = useMockDb(d => d);
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(id); }, []);
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);
  const dismiss = (id: string) => { const next = [...dismissed, id]; setDismissed(next); localStorage.setItem(DISMISS_KEY, JSON.stringify(next)); };

  const session = activeSession(db, tenant.id);
  const request = db.platform.sessions.find(s => s.tenantId === tenant.id && s.status === "requested");
  const staff = (id: string) => db.platform.members.find(m => m.id === id)?.name ?? say("DevEngine");
  const now = mockNow();
  const left = session?.endsAt ? Math.max(0, (new Date(session.endsAt).getTime() - now.getTime()) / 1000) : 0;
  const leftLabel = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, "0")}`;

  const live = db.platform.announcements.filter(a => !dismissed.includes(a.id) && announcementMatches(a, tenant, db, now));
  const banners = live.filter(a => a.kind === "banner");
  const modal = live.find(a => a.kind === "modal");
  const tone = (x: string) => (x === "warning" ? "bg-amber-400 text-black" : x === "success" ? "bg-brand text-black" : "bg-black text-white");

  return (
    <>
      {session && (
        <div role="status" className="flex flex-wrap items-center gap-2 bg-red-600 px-4 py-2 text-[12.5px] font-medium text-white sm:px-5">
          <Icon name={session.emergency ? "alertCircle" : "eye"} size={14} />
          <span className="flex-1">{t(session.emergency ? "shell.supportEmergency" : "shell.supportLive", { left: leftLabel })} · {staff(session.staffId)}</span>
          <button onClick={() => endSupportSession(session.id)} className="rounded-lg bg-white px-3 py-1 text-[11.5px] font-bold text-red-700">{t("shell.endSession")}</button>
        </div>
      )}
      {request && !session && (
        <div className="flex flex-wrap items-center gap-2 bg-black px-4 py-2.5 text-[12.5px] text-white sm:px-5">
          <Icon name="shield" size={14} className="text-brand" />
          <span className="min-w-0 flex-1"><b>{t("shell.supportAsk")}</b> · {staff(request.staffId)}: “{request.reason}”</span>
          <button onClick={() => respondSupportAccess(request.id, true, `${tenant.ownerName} (owner)`)} className="rounded-lg bg-brand px-3 py-1 text-[11.5px] font-bold text-black">{t("shell.allow60")}</button>
          <button onClick={() => respondSupportAccess(request.id, false, `${tenant.ownerName} (owner)`)} className="rounded-lg px-2 py-1 text-[11.5px] font-semibold text-neutral-300 hover:text-white">{t("shell.decline")}</button>
        </div>
      )}
      {banners.map(a => (
        <div key={a.id} className={`flex items-center gap-2 px-4 py-2 text-[12.5px] sm:px-5 ${tone(a.tone)}`}>
          <Icon name="bell" size={14} />
          <span className="min-w-0 flex-1"><b>{bn ? a.titleBn || a.titleEn : a.titleEn}</b> {bn ? a.bodyBn || a.bodyEn : a.bodyEn}</span>
          {a.ctaLabel && a.ctaUrl && <a href={a.ctaUrl} className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-bold text-black">{a.ctaLabel}</a>}
          <button onClick={() => dismiss(a.id)} aria-label={t("shell.dismiss")} className="shrink-0 rounded-lg p-1 opacity-70 hover:opacity-100"><Icon name="x" size={14} /></button>
        </div>
      ))}
      {modal && (
        <Dialog open onClose={() => dismiss(modal.id)} title={bn ? modal.titleBn || modal.titleEn : modal.titleEn} size="sm" footer={<Button onClick={() => dismiss(modal.id)}>{modal.ctaLabel ?? t("shell.dismiss")}</Button>}>
          <p className="text-[14px] leading-relaxed text-neutral-700">{bn ? modal.bodyBn || modal.bodyEn : modal.bodyEn}</p>
        </Dialog>
      )}
    </>
  );
}
