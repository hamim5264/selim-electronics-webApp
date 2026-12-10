import { useEffect, useRef, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";
import { IconButton } from "../../ui/Button";
import { GlobalSearch, NotifBell } from "./legacyChrome";
import { navItem } from "./nav";

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open, close]);
  return ref;
}

export function LanguageSwitch({ compact }: { compact?: boolean }) {
  const { settings, setSettings, t } = useLocale();
  if (compact) {
    return (
      <button
        onClick={() => setSettings({ lang: settings.lang === "en" ? "bn" : "en" })}
        aria-label={t("shell.language")}
        className="flex h-10 min-w-10 items-center justify-center rounded-xl px-2 text-[13px] font-bold text-black hover:bg-neutral-100"
      >
        {settings.lang === "en" ? "বাং" : "EN"}
      </button>
    );
  }
  return (
    <div role="group" aria-label={t("shell.language")} className="flex rounded-xl border border-neutral-200 bg-neutral-50 p-0.5 text-[12px] font-bold">
      {(["en", "bn"] as const).map(l => (
        <button key={l} onClick={() => setSettings({ lang: l })} aria-pressed={settings.lang === l} className={`rounded-[10px] px-2.5 py-1.5 ${settings.lang === l ? "bg-black text-white" : "text-neutral-600 hover:text-black"}`}>
          {l === "en" ? "EN" : "বাংলা"}
        </button>
      ))}
    </div>
  );
}

export function BranchPicker({ branchId, onChange, compact }: { branchId: string; onChange: (id: string) => void; compact?: boolean }) {
  const { tenant } = useEntitlement();
  const { settings, t } = useLocale();
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const name = (b: (typeof tenant.branches)[number]) => (settings.lang === "bn" ? b.nameBn : b.nameEn);
  const current = tenant.branches.find(b => b.id === branchId);
  const label = current ? name(current) : t("shell.allBranches");
  return (
    <div ref={ref} className="relative">
      {compact ? (
        <IconButton icon="mapPin" label={`${t("shell.branch")}: ${label}`} onClick={() => setOpen(o => !o)} />
      ) : (
        <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex h-10 max-w-[220px] items-center gap-2 rounded-xl border border-neutral-200 px-3 text-[13px] font-semibold text-black hover:border-black">
          <Icon name="mapPin" size={15} />
          <span className="truncate">{label}</span>
          <Icon name="chevronDown" size={14} className="text-neutral-400" />
        </button>
      )}
      {open && (
        <div className="ui-pop absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-neutral-200 bg-white py-1.5 shadow-xl">
          <div className="px-3 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-neutral-400">{t("shell.branch")}</div>
          {[{ id: "all", label: t("shell.allBranches") }, ...tenant.branches.map(b => ({ id: b.id, label: name(b) }))].map(o => (
            <button key={o.id} onClick={() => { onChange(o.id); setOpen(false); }} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-[13px] hover:bg-neutral-50">
              <span className="truncate">{o.label}</span>
              {o.id === branchId && <Icon name="check" size={15} className="text-brand-deep" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu({ businessName, onNavigate, onSignOut, onDemo }: { businessName: string; onNavigate: (id: string) => void; onSignOut: () => void; onDemo: () => void }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const items = [
    { icon: "user", label: t("shell.profile"), action: () => onNavigate("employees") },
    { icon: "settings", label: t("nav.settings"), action: () => onNavigate("settings") },
    { icon: "zap", label: t("nav.subscription"), action: () => onNavigate("subscription") },
    { icon: "sliders", label: t("shell.demoControls"), action: onDemo },
  ];
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label="Account" className="flex h-10 items-center gap-2 rounded-xl px-1.5 hover:bg-neutral-100">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-[11px] font-bold text-white">WO</span>
        <span className="hidden text-left leading-tight xl:block">
          <span className="block text-[12.5px] font-semibold text-black">Workspace Owner</span>
          <span className="block text-[11px] text-neutral-500">Owner</span>
        </span>
      </button>
      {open && (
        <div className="ui-pop absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-neutral-200 bg-white py-1.5 shadow-xl">
          <div className="border-b border-neutral-100 px-3.5 pb-2.5 pt-1.5">
            <div className="text-[13px] font-semibold text-black">Workspace Owner</div>
            <div className="truncate text-[12px] text-neutral-500">Owner · {businessName}</div>
          </div>
          {items.map(i => (
            <button key={i.label} onClick={() => { i.action(); setOpen(false); }} className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-[13px] text-black hover:bg-neutral-50">
              <Icon name={i.icon} size={15} className="text-neutral-500" /> {i.label}
            </button>
          ))}
          <div className="mt-1 border-t border-neutral-100 pt-1">
            <button onClick={onSignOut} className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-[13px] text-red-600 hover:bg-red-50">
              <Icon name="logout" size={15} /> {t("shell.signOut")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TopBar({
  active, businessName, branchId, onBranch, onNavigate, onSignOut, onDemo,
}: {
  active: string; businessName: string; branchId: string; onBranch: (id: string) => void;
  onNavigate: (id: string) => void; onSignOut: () => void; onDemo: () => void;
}) {
  const { t, settings } = useLocale();
  const { tenant } = useEntitlement();
  const item = navItem(active);
  const title = item ? t(item.label) : active.replace(/-/g, " ");
  const shop = settings.lang === "bn" ? tenant.nameBn || businessName : businessName;
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-neutral-200 bg-white px-3 sm:h-16 sm:px-5">
      {/* phone: shop identity; tablet+: page title */}
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black text-[11px] font-bold text-white sm:hidden">
          {businessName.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase()}
        </span>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[14px] font-bold text-black sm:hidden">{shop}</div>
          <div className="truncate text-[11.5px] text-neutral-500 sm:hidden">{title}</div>
          <h1 className="hidden truncate text-[17px] font-bold tracking-tight text-black sm:block">{title}</h1>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <div className="hidden xl:block"><GlobalSearch /></div>
        <div className="hidden md:block"><BranchPicker branchId={branchId} onChange={onBranch} /></div>
        <div className="md:hidden"><BranchPicker compact branchId={branchId} onChange={onBranch} /></div>
        <div className="hidden sm:block"><LanguageSwitch /></div>
        <div className="sm:hidden"><LanguageSwitch compact /></div>
        <div className="hidden sm:block"><NotifBell onNavigate={onNavigate} /></div>
        <div className="sm:hidden"><IconButton icon="bell" label={t("nav.notifications")} badge onClick={() => onNavigate("notifications")} /></div>
        <UserMenu businessName={businessName} onNavigate={onNavigate} onSignOut={onSignOut} onDemo={onDemo} />
      </div>
    </header>
  );
}
