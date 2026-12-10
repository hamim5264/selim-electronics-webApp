import Icon from "./Icon";
import Button from "./Button";
import { useT } from "../i18n";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-neutral-100 ${className}`} />;
}

export function EmptyState({ icon = "boxOpen", title, body, action }: { icon?: string; title?: string; body?: string; action?: React.ReactNode }) {
  const t = useT();
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-200 px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-500">
        <Icon name={icon} size={22} />
      </span>
      <h3 className="mt-4 text-[15px] font-bold text-black">{title ?? t("state.emptyTitle")}</h3>
      {body && <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-neutral-500">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-col items-center justify-center rounded-2xl border border-red-200 bg-red-50/60 px-6 py-10 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-red-600">
        <Icon name="alertCircle" size={22} />
      </span>
      <h3 className="mt-4 text-[15px] font-bold text-black">{t("state.errorTitle")}</h3>
      {message && <p className="mt-1 max-w-sm text-[13px] text-neutral-600">{message}</p>}
      {onRetry && (
        <Button className="mt-5" variant="secondary" icon="rotateCcw" onClick={onRetry}>
          {t("state.retry")}
        </Button>
      )}
    </div>
  );
}
