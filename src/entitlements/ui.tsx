// Entitlement-aware UI: UpgradeCard, FeatureGate, LimitGate, LifecycleBanner, UsagePanel.
import { say } from "../brand";
import { FEATURES, FEATURES_BN, LIMITS, LIMITS_BN, LIMIT_KEYS, type FeatureKey, type LimitKey } from "./catalogue";
import { useEntitlement } from "./index";
import { useLocale } from "../i18n";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { Meter } from "../ui/Display";

export function UpgradeCard({ feature, onUpgrade, compact }: { feature: FeatureKey; onUpgrade?: () => void; compact?: boolean }) {
  const { t, settings, money } = useLocale();
  const { plansWith, addonsWith, plan, pausedInfo } = useEntitlement();
  const meta = settings.lang === "bn" ? FEATURES_BN[feature] : FEATURES[feature];
  const paused = pausedInfo(feature);
  if (paused) {
    return (
      <div role="status" className={`mx-auto w-full max-w-xl rounded-3xl border border-neutral-200 bg-white text-center ${compact ? "p-6" : "p-8 sm:p-10"}`}>
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-neutral-100 text-black">
          <Icon name="pause" size={22} />
        </span>
        <h2 className="mt-5 text-[22px] font-bold tracking-tight text-black">{t("plan.pausedTitle", { feature: meta.label })}</h2>
        <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-neutral-600">{t("plan.pausedBody")}</p>
        <p className="mx-auto mt-4 max-w-md rounded-2xl bg-neutral-50 px-4 py-3 text-[13px] text-neutral-700"><b>{t("plan.pausedReason")}:</b> {paused.reason}</p>
      </div>
    );
  }
  const plans = plansWith(feature);
  const addon = addonsWith(feature)[0];
  const planNames = plans.map(p => (settings.lang === "bn" ? p.nameBn : p.nameEn)).join(", ");
  return (
    <div className={`mx-auto w-full max-w-xl rounded-3xl border border-neutral-200 bg-white text-center ${compact ? "p-6" : "p-8 sm:p-10"}`}>
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-black text-brand">
        <Icon name="lock" size={22} />
      </span>
      <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-500">
        {t("plan.plan")}: {plan ? (settings.lang === "bn" ? plan.nameBn : plan.nameEn) : "—"}
      </p>
      <h2 className="mt-2 text-[22px] font-bold tracking-tight text-black">{t("plan.lockedTitle", { feature: meta.label })}</h2>
      <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-neutral-600">{t("plan.lockedBody", { description: meta.description })}</p>
      {planNames && (
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-cyan-50 px-3 py-1 text-[12px] font-semibold text-cyan-800">
          <Icon name="sparkle" size={13} /> {t("plan.includedIn", { plans: planNames })}
        </p>
      )}
      <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <Button onClick={onUpgrade} icon="zap">{t("plan.upgrade")}</Button>
        {addon && (
          <Button variant="secondary" onClick={onUpgrade}>
            {t("plan.addon")} · {say(settings.lang === "bn" ? addon.nameBn : addon.nameEn)} {money(addon.price)}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Renders children only if the feature is entitled; otherwise the fallback (default: UpgradeCard). */
export function FeatureGate({ feature, children, fallback, onUpgrade }: { feature: FeatureKey; children: React.ReactNode; fallback?: React.ReactNode; onUpgrade?: () => void }) {
  const { can } = useEntitlement();
  if (can(feature)) return <>{children}</>;
  return <>{fallback ?? <UpgradeCard feature={feature} onUpgrade={onUpgrade} />}</>;
}

/** Disables create buttons when the limit is full. Child receives `blocked`. */
export function LimitGate({ limit, adding = 1, children }: { limit: LimitKey; adding?: number; children: (blocked: boolean, message: string | null) => React.ReactNode }) {
  const { canAdd, limit: info } = useEntitlement();
  const { t, settings } = useLocale();
  const ok = canAdd(limit, adding);
  const l = info(limit);
  return <>{children(!ok, ok ? null : l.state === "full" ? t("plan.limitFull", { limit: settings.lang === "bn" ? LIMITS_BN[limit] : LIMITS[limit].label }) : t("state.readOnly"))}</>;
}

export function LifecycleBanner({ onAction }: { onAction?: () => void }) {
  const { effective, trialDaysLeft } = useEntitlement();
  const { t, num } = useLocale();
  const s = effective.status;
  if (s === "active") return null;
  if (s === "trialing" && (trialDaysLeft ?? 99) > 7) return null;
  const tone =
    s === "trialing" || s === "pending_review" ? "border-neutral-200 bg-white text-black" : s === "past_due" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-800";
  const text =
    s === "trialing" ? t("life.trialing", { days: num(trialDaysLeft ?? 0) })
    : s === "past_due" ? t("life.past_due")
    : s === "restricted" ? t("life.restricted")
    : s === "pending_review" ? t("life.pending_review")
    : t("life.suspended");
  const action = s === "trialing" ? t("life.choosePlan") : s === "pending_review" ? null : t("life.payNow");
  return (
    <div role="status" className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-[13px] ${tone}`}>
      <span className="flex items-center gap-2 font-medium">
        <Icon name={s === "trialing" ? "clock" : s === "pending_review" ? "shield" : "alertCircle"} size={16} />
        {text}
      </span>
      {action && (
        <button onClick={onAction} className="rounded-lg bg-black px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-neutral-800">
          {action}
        </button>
      )}
    </div>
  );
}

export function UsagePanel({ keys = LIMIT_KEYS }: { keys?: LimitKey[] }) {
  const { limit } = useEntitlement();
  const { t, num, settings } = useLocale();
  return (
    <div className="space-y-4">
      {keys.map(k => {
        const l = limit(k);
        if (!l.unlimited && l.max === 0) return null;
        return (
          <div key={k}>
            <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px]">
              <span className="font-medium text-neutral-700">{settings.lang === "bn" ? LIMITS_BN[k] : LIMITS[k].label}</span>
              <span className={`tabular-nums ${l.state === "full" ? "font-semibold text-red-600" : l.state === "warn" ? "font-semibold text-amber-700" : "text-neutral-500"}`}>
                {num(l.used)} / {l.unlimited ? t("plan.unlimited") : num(l.max)}
                {LIMITS[k].unit ? ` ${LIMITS[k].unit}` : ""}
              </span>
            </div>
            <Meter used={l.used} max={l.max} state={l.state} />
          </div>
        );
      })}
    </div>
  );
}
