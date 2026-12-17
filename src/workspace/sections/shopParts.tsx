// Small parts of Shop 360 that more than one of its tabs uses.
import { connected } from "../wsData";
import { SHOP_LOGOS } from "../../data/mock/catalog";
import { LIMITS, UNLIMITED, usageState, type LimitKey } from "../../entitlements";
import { useLocale } from "../../i18n";
import type { Tenant } from "../../data/types";
import Avatar from "../../ui/Avatar";
import { Meter } from "../../ui/Display";

/** A shop's own icon, or its whole logo, or its initials. The same picture on every Super Admin screen. */
export function ShopPicture({ t, size = 24 }: { t: Tenant | undefined; size?: number }) {
  if (!t) return null;
  const src = connected ? t.favicon ?? t.logo : SHOP_LOGOS[t.slug];
  return <Avatar src={src} name={t.name} size={size} square whole={connected && !t.favicon} />;
}

export function UsageRow({ k, used, max }: { k: LimitKey; used: number; max: number }) {
  const { num } = useLocale();
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-[12.5px]"><span className="font-medium text-black">{LIMITS[k].label}</span><span className="tabular-nums text-neutral-600">{num(used)} / {max === UNLIMITED ? "∞" : num(max)}{LIMITS[k].unit && ` ${LIMITS[k].unit}`}</span></div>
      <Meter used={used} max={max} state={usageState(used, max)} />
    </div>
  );
}

export function HealthRing({ score }: { score: number }) {
  return (
    <div className="relative h-20 w-20 shrink-0">
      <svg viewBox="0 0 36 36" className="h-20 w-20 -rotate-90" aria-hidden><circle cx="18" cy="18" r="15.5" fill="none" stroke="#f0f0f0" strokeWidth="3.5" /><circle cx="18" cy="18" r="15.5" fill="none" stroke={score >= 70 ? "#00A9CC" : score >= 40 ? "#f59e0b" : "#dc2626"} strokeWidth="3.5" strokeDasharray={`${(score / 100) * 97.4} 97.4`} strokeLinecap="round" /></svg>
      <span className="absolute inset-0 flex items-center justify-center text-[20px] font-bold">{score}</span>
    </div>
  );
}
