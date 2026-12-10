import { useEffect, useRef, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";
import Avatar from "../../ui/Avatar";
import { IconButton } from "../../ui/Button";
import { CURRENT_USER } from "../../data/mock/catalog";
import { NotifDropdown, sampleNotifications } from "../notifications/NotificationsPage";
import { MERCHANT_NAV, navItem } from "./nav";
import { ShopLogo } from "./ShellNav";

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
    <div role="group" aria-label={t("shell.language")} className="flex h-10 items-center rounded-xl bg-neutral-100 p-1 text-[12.5px] font-semibold">
      {(["en", "bn"] as const).map(l => (
        <button key={l} onClick={() => setSettings({ lang: l })} aria-pressed={settings.lang === l} className={`h-8 rounded-lg px-2.5 transition-colors ${settings.lang === l ? "bg-white text-black shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-neutral-600 hover:text-black"}`}>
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
        <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex h-10 max-w-[200px] items-center gap-2 rounded-xl border border-neutral-200 px-3 text-[13px] font-semibold text-black transition-colors hover:border-black">
          <Icon name="mapPin" size={15} className="text-brand-deep" />
          <span className="truncate">{label}</span>
          <Icon name="chevronDown" size={14} className="text-neutral-500" />
        </button>
      )}
      {open && (
        <div className="ui-pop absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-neutral-200 bg-white py-1.5 shadow-xl">
          <div className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{t("shell.branch")}</div>
          {[{ id: "all", label: t("shell.allBranches") }, ...tenant.branches.map(b => ({ id: b.id, label: name(b) }))].map(o => (
            <button key={o.id} onClick={() => { onChange(o.id); setOpen(false); }} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-[13.5px] text-black hover:bg-neutral-50">
              <span className="truncate">{o.label}</span>
              {o.id === branchId && <Icon name="check" size={15} className="text-brand-deep" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Bell({ onNavigate }: { onNavigate: (id: string) => void }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const unread = sampleNotifications.filter(n => !n.read).length;
  return (
    <div ref={ref} className="relative">
      <IconButton icon="bell" label={t("nav.notifications")} badge={unread > 0} onClick={() => setOpen(o => !o)} />
      {open && <NotifDropdown onNavigate={id => { onNavigate(id); setOpen(false); }} onClose={() => setOpen(false)} />}
    </div>
  );
}

function UserMenu({ onNavigate, onSignOut, onDemo }: { onNavigate: (id: string) => void; onSignOut: () => void; onDemo: () => void }) {
  const { t, settings } = useLocale();
  const { tenant } = useEntitlement();
  const bn = settings.lang === "bn";
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, () => setOpen(false));
  const name = bn ? CURRENT_USER.nameBn : CURRENT_USER.nameEn;
  const role = bn ? CURRENT_USER.tagBn : CURRENT_USER.tagEn;
  const items = [
    { icon: "user", label: t("shell.profile"), action: () => onNavigate("employees") },
    { icon: "settings", label: t("nav.settings"), action: () => onNavigate("settings") },
    { icon: "zap", label: t("nav.subscription"), action: () => onNavigate("subscription") },
    { icon: "sliders", label: t("shell.demoControls"), action: onDemo },
  ];
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={name} className="flex h-10 items-center gap-2.5 rounded-xl pl-1 pr-1 transition-colors hover:bg-neutral-100 xl:pr-2.5">
        <span className="relative">
          <Avatar src={CURRENT_USER.avatar} name={name} size={32} />
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-white" />
        </span>
        <span className="hidden text-left leading-tight xl:block">
          <span className="block text-[13px] font-semibold text-black">{name}</span>
          <span className="block text-[11.5px] text-neutral-600">{role}</span>
        </span>
        <Icon name="chevronDown" size={14} className="hidden text-neutral-500 xl:block" />
      </button>
      {open && (
        <div className="ui-pop absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-neutral-200 bg-white py-1.5 shadow-xl">
          <div className="flex items-center gap-3 border-b border-neutral-100 px-3.5 pb-3 pt-2">
            <Avatar src={CURRENT_USER.avatar} name={name} size={40} />
            <div className="min-w-0">
              <div className="truncate text-[14px] font-semibold text-black">{name}</div>
              <div className="truncate text-[12px] text-neutral-600">{role} · {bn ? tenant.nameBn : tenant.name}</div>
            </div>
          </div>
          {items.map(i => (
            <button key={i.label} onClick={() => { i.action(); setOpen(false); }} className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-[13.5px] text-black hover:bg-neutral-50">
              <Icon name={i.icon} size={16} className="text-neutral-600" /> {i.label}
            </button>
          ))}
          <div className="mt-1 border-t border-neutral-100 pt-1">
            <button onClick={onSignOut} className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-[13.5px] text-red-600 hover:bg-red-50">
              <Icon name="logout" size={16} /> {t("shell.signOut")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TopBar({
  active, branchId, onBranch, onNavigate, onSignOut, onDemo, onSearch,
}: {
  active: string; branchId: string; onBranch: (id: string) => void;
  onNavigate: (id: string) => void; onSignOut: () => void; onDemo: () => void; onSearch: () => void;
}) {
  const { t, settings } = useLocale();
  const { tenant } = useEntitlement();
  const item = navItem(active);
  const group = MERCHANT_NAV.find(g => g.items.some(i => i.id === active));
  const title = item ? t(item.label) : active.replace(/-/g, " ");
  const shop = settings.lang === "bn" ? tenant.nameBn || tenant.name : tenant.name;
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-neutral-200 bg-white px-3 sm:h-16 sm:gap-3 sm:px-5">
      {/* phone: shop identity · tablet+: breadcrumb + page title */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 md:flex-none md:basis-[200px] lg:basis-[240px]">
        <span className="sm:hidden"><ShopLogo size={34} /></span>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[14.5px] font-semibold text-black sm:hidden">{shop}</div>
          <div className="truncate text-[12px] text-neutral-600 sm:hidden">{title}</div>
          {group && group.key !== "main" && <div className="hidden truncate text-[12px] font-medium text-neutral-500 sm:block">{t(group.label)}</div>}
          <h1 className="hidden truncate text-[18px] font-semibold tracking-[-0.01em] text-black sm:block">{title}</h1>
        </div>
      </div>

      {/* search: wide bar from md, icon on phones */}
      <div className="hidden min-w-0 flex-1 justify-center md:flex">
        <button onClick={onSearch} className="group flex h-10 w-full max-w-[440px] items-center gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-left text-[13.5px] text-neutral-600 transition-colors hover:border-neutral-400 hover:bg-white">
          <Icon name="search" size={16} className="text-neutral-500 group-hover:text-black" />
          <span className="flex-1 truncate">{t("cmd.placeholder")}</span>
          <kbd className="rounded-md border border-neutral-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-neutral-600">⌘K</kbd>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <div className="md:hidden"><IconButton icon="search" label={t("shell.searchShort")} onClick={onSearch} /></div>
        <div className="hidden lg:block"><BranchPicker branchId={branchId} onChange={onBranch} /></div>
        <div className="lg:hidden"><BranchPicker compact branchId={branchId} onChange={onBranch} /></div>
        <div className="hidden sm:block"><LanguageSwitch /></div>
        <div className="sm:hidden"><LanguageSwitch compact /></div>
        <Bell onNavigate={onNavigate} />
        <span className="mx-0.5 hidden h-6 w-px bg-neutral-200 sm:block" />
        <UserMenu onNavigate={onNavigate} onSignOut={onSignOut} onDemo={onDemo} />
      </div>
    </header>
  );
}
