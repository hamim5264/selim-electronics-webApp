// Merchant navigation (docs/phase-A-foundation.md §3.1, redesigned after phase A review):
// laptop/desktop ≥ 1024 → black sidebar (expanded 264px or collapsed 76px with hover labels)
// tablet 640–1023 → collapsed sidebar + full drawer · phone < 640 → bottom tabs + More sheet.
import { useEffect, useState } from "react";
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import Avatar from "../../ui/Avatar";
import { SHOP_LOGOS } from "../../data/mock/catalog";
import { BOTTOM_TABS, MERCHANT_NAV, type NavItem } from "./nav";
import { say } from "../../brand";
import { useShopSwitch } from "../shops/switcher";
import { shopConnected } from "../../data/shop/connected";

type NavProps = { active: string; onNavigate: (id: string) => void; isLocked: (item: NavItem) => boolean; isHidden?: (item: NavItem) => boolean };
/** The nav a member's role allows; groups left empty disappear. */
export const visibleNav = (isHidden?: (item: NavItem) => boolean) =>
  MERCHANT_NAV.map(g => ({ ...g, items: isHidden ? g.items.filter(i => !isHidden(i)) : g.items })).filter(g => g.items.length > 0);

const GROUPS_KEY = "devengine_nav_groups_closed";

export function ShopLogo({ size = 36 }: { size?: number }) {
  const { tenant } = useEntitlement();
  const src = shopConnected ? tenant.favicon ?? tenant.logo : SHOP_LOGOS[tenant.slug];
  return <Avatar src={src} name={tenant.name} size={size} square light={!src} className={`ring-1 ring-white/20 ${shopConnected && src ? "!object-contain bg-white" : ""}`} />;
}

function ShopIdentity() {
  const { tenant, plan } = useEntitlement();
  const { settings } = useLocale();
  const bn = settings.lang === "bn", change = useShopSwitch();
  const Box = change ? "button" : "div";
  return (
    <Box {...(change ? { onClick: change.ask, "aria-haspopup": "dialog" as const } : {})} className={`flex min-w-0 items-center gap-3 text-left ${change ? "rounded-xl hover:opacity-90" : ""}`}>
      <ShopLogo />
      <span className="min-w-0 leading-tight">
        <span className="flex items-center gap-1.5 text-[14.5px] font-semibold text-white"><span className="truncate">{bn ? tenant.nameBn || tenant.name : tenant.name}</span>{change && <Icon name="chevronDown" size={14} className="shrink-0 text-neutral-400" />}</span>
        <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2 py-[2px] text-[11px] font-semibold text-neutral-200">
          <span className="h-1.5 w-1.5 rounded-full bg-brand" />
          {plan ? (bn ? plan.nameBn : plan.nameEn) : say("DevEngine POS")}
        </span>
      </span>
    </Box>
  );
}

/** Floating label for the collapsed sidebar (fixed-position so the scrolling nav can't clip it). */
function useTip() {
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const show = (label: string) => (e: React.MouseEvent | React.FocusEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2, left: r.right + 10 });
  };
  const node = tip && (
    <div className="pointer-events-none fixed z-[70] -translate-y-1/2 whitespace-nowrap rounded-lg bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-black shadow-[0_6px_24px_rgba(0,0,0,0.25)]" style={{ top: tip.top, left: tip.left }}>
      {tip.label}
    </div>
  );
  return { show, hide: () => setTip(null), node };
}

function NavButton({ item, active, locked, onClick, collapsed, tip }: { item: NavItem; active: boolean; locked: boolean; onClick: () => void; collapsed?: boolean; tip?: ReturnType<typeof useTip> }) {
  const { t } = useLocale();
  const label = t(item.label);
  const full = label + (locked ? ` · ${t("shell.locked")}` : "");
  return (
    <button
      onClick={onClick}
      aria-label={collapsed ? full : undefined}
      aria-current={active ? "page" : undefined}
      onMouseEnter={collapsed ? tip?.show(full) : undefined}
      onMouseLeave={collapsed ? tip?.hide : undefined}
      onFocus={collapsed ? tip?.show(full) : undefined}
      onBlur={collapsed ? tip?.hide : undefined}
      className={`relative flex w-full items-center rounded-xl transition-colors focus-visible:outline-brand ${collapsed ? "h-11 justify-center" : "h-10 gap-3 px-3"} ${
        active ? "bg-white text-black" : locked ? "text-neutral-500 hover:bg-white/[0.06] hover:text-neutral-300" : "text-neutral-300 hover:bg-white/[0.08] hover:text-white"
      }`}
    >
      <Icon name={item.icon} size={collapsed ? 20 : 18} stroke={active ? 2 : 1.7} className={active ? "text-brand-ink" : ""} />
      {!collapsed && <span className="flex-1 truncate text-left text-[14px] font-medium">{label}</span>}
      {!collapsed && active && <span className="h-1.5 w-1.5 rounded-full bg-brand" />}
      {locked && (collapsed ? <span className="absolute right-1.5 top-1.5"><Icon name="lock" size={10} /></span> : <Icon name="lock" size={13} className="opacity-80" />)}
    </button>
  );
}

function UsageCard({ onNavigate }: { onNavigate: (id: string) => void }) {
  const { t, num } = useLocale();
  const ent = useEntitlement();
  const l = ent.limit("limit.products");
  const pct = l.unlimited || !l.max ? 12 : Math.min(100, Math.round((l.used / l.max) * 100));
  return (
    <div className="rounded-2xl bg-white/[0.06] p-3.5">
      <div className="flex items-center justify-between text-[12.5px]">
        <span className="font-medium text-neutral-300">{t("shell.productsUsed")}</span>
        <span className="font-semibold text-white">{num(l.used)}{l.unlimited ? "" : ` / ${num(l.max)}`}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${l.state === "full" ? "bg-red-500" : l.state === "warn" ? "bg-amber-400" : "bg-brand"}`} style={{ width: `${pct}%` }} />
      </div>
      <button onClick={() => onNavigate("billing")} className="mt-3 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-white text-[12.5px] font-semibold text-black hover:bg-neutral-200">
        <Icon name="zap" size={13} /> {t("shell.upgrade")}
      </button>
    </div>
  );
}

function SidebarBody({ active, onNavigate, isLocked, isHidden, collapsed, onToggle, onClose }: NavProps & { collapsed: boolean; onToggle?: () => void; onClose?: () => void }) {
  const { t } = useLocale();
  const tip = useTip();
  const [closed, setClosed] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(GROUPS_KEY) || "[]") as string[]; } catch { return []; }
  });
  useEffect(() => localStorage.setItem(GROUPS_KEY, JSON.stringify(closed)), [closed]);
  const toggleGroup = (k: string) => setClosed(c => (c.includes(k) ? c.filter(x => x !== k) : [...c, k]));
  const go = (id: string) => { onNavigate(id); onClose?.(); tip.hide(); };

  return (
    <div className="flex h-full flex-col bg-[#0a0a0a] text-white">
      {/* identity */}
      <div className={`flex h-[72px] shrink-0 items-center ${collapsed ? "justify-center" : "justify-between gap-2 pl-4 pr-3"}`}>
        {collapsed ? (
          <button onClick={onToggle} aria-label={t("shell.expand")} onMouseEnter={tip.show(t("shell.expand"))} onMouseLeave={tip.hide} className="rounded-[10px]"><ShopLogo /></button>
        ) : (
          <>
            <ShopIdentity />
            {(onToggle || onClose) && (
              <button onClick={onClose ?? onToggle} aria-label={onClose ? t("act.close") : t("shell.collapse")} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-white/10 hover:text-white">
                <Icon name={onClose ? "x" : "chevronLeft"} size={17} />
              </button>
            )}
          </>
        )}
      </div>

      {/* primary action */}
      <div className={collapsed ? "flex justify-center px-3 pb-3" : "px-3 pb-3"}>
        <button
          onClick={() => go("pos")}
          onMouseEnter={collapsed ? tip.show(t("shell.newSale")) : undefined}
          onMouseLeave={collapsed ? tip.hide : undefined}
          aria-label={t("shell.newSale")}
          className={`flex items-center justify-center gap-2 rounded-xl bg-brand font-semibold text-black transition-colors hover:bg-[#5ee5f8] ${collapsed ? "h-11 w-11" : "h-11 w-full text-[14px]"}`}
        >
          <Icon name="plus" size={18} stroke={2.2} />
          {!collapsed && t("shell.newSale")}
        </button>
      </div>

      {/* navigation */}
      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-3" onScroll={tip.hide}>
        {visibleNav(isHidden).map(g => {
          const hasActive = g.items.some(i => i.id === active);
          const isClosed = !collapsed && closed.includes(g.key) && !hasActive;
          return (
            <div key={g.key} className="mt-2 first:mt-0">
              {collapsed ? (
                <div className="mx-3 my-2 h-px bg-white/10 first:hidden" />
              ) : g.key === "main" ? null : (
                <button onClick={() => toggleGroup(g.key)} aria-expanded={!isClosed} className="group flex w-full items-center justify-between rounded-lg px-3 pb-1.5 pt-3 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-neutral-500 hover:text-neutral-300">
                  {t(g.label)}
                  <Icon name="chevronDown" size={13} className={`transition-transform ${isClosed ? "-rotate-90" : ""}`} />
                </button>
              )}
              {!isClosed && (
                <div className="space-y-0.5">
                  {g.items.map(i => <NavButton key={i.id} item={i} collapsed={collapsed} tip={tip} active={active === i.id} locked={isLocked(i)} onClick={() => go(i.id)} />)}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* footer */}
      <div className="shrink-0 border-t border-white/10 p-3">
        {collapsed ? (
          <button onClick={onToggle} aria-label={t("shell.expand")} onMouseEnter={tip.show(t("shell.expand"))} onMouseLeave={tip.hide} className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl text-neutral-400 hover:bg-white/10 hover:text-white">
            <Icon name="chevronRight" size={18} />
          </button>
        ) : (
          <UsageCard onNavigate={go} />
        )}
      </div>
      {tip.node}
    </div>
  );
}

/** Laptop/desktop sidebar. On tablets it is always collapsed and its expand button opens the drawer. */
export function Sidebar({ active, onNavigate, isLocked, isHidden, collapsed, onToggle, onOpenDrawer }: NavProps & { collapsed: boolean; onToggle: () => void; onOpenDrawer: () => void }) {
  return (
    <>
      <aside className={`hidden h-full shrink-0 transition-[width] duration-200 lg:block ${collapsed ? "w-[76px]" : "w-[264px]"}`}>
        <SidebarBody active={active} onNavigate={onNavigate} isLocked={isLocked} isHidden={isHidden} collapsed={collapsed} onToggle={onToggle} />
      </aside>
      <aside className="hidden h-full w-[76px] shrink-0 sm:block lg:hidden">
        <SidebarBody active={active} onNavigate={onNavigate} isLocked={isLocked} isHidden={isHidden} collapsed onToggle={onOpenDrawer} />
      </aside>
    </>
  );
}

export function Drawer({ open, onClose, active, onNavigate, isLocked, isHidden }: NavProps & { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50">
      <div className="ui-fade-in absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="ui-drawer absolute inset-y-0 left-0 w-[290px] max-w-[86vw] shadow-2xl">
        <SidebarBody active={active} onNavigate={onNavigate} isLocked={isLocked} isHidden={isHidden} collapsed={false} onClose={onClose} />
      </div>
    </div>
  );
}

export function BottomTabs({ active, onNavigate, onMore, isHidden }: { active: string; onNavigate: (id: string) => void; onMore: () => void; isHidden?: (item: NavItem) => boolean }) {
  const { tr } = useLocale();
  const { t } = useLocale();
  const tabs = BOTTOM_TABS.filter(b => b.id === "more" || !isHidden?.(b as NavItem));
  const inTabs = tabs.some(b => b.id === active);
  return (
    <nav className="grid shrink-0 border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden" aria-label={tr("Primary", "প্রধান মেনু")} style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
      {tabs.map(tab => {
        const isActive = tab.id === "more" ? !inTabs : active === tab.id;
        if (tab.id === "pos") {
          return (
            <button key={tab.id} onClick={() => onNavigate("pos")} aria-current={isActive ? "page" : undefined} className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-black">
              <span className={`flex h-9 w-12 items-center justify-center rounded-2xl ${isActive ? "bg-black text-brand" : "bg-brand text-black"}`}><Icon name="pos" size={20} stroke={2} /></span>
              <span className="sr-only">{t(tab.label)}</span>
            </button>
          );
        }
        return (
          <button
            key={tab.id}
            onClick={() => (tab.id === "more" ? onMore() : onNavigate(tab.id))}
            aria-current={isActive ? "page" : undefined}
            className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${isActive ? "text-black" : "text-neutral-500"}`}
          >
            {isActive && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-brand" />}
            <Icon name={tab.icon} size={21} stroke={isActive ? 2 : 1.7} />
            <span className="max-w-full truncate px-1">{t(tab.label)}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function MoreSheet({ open, onClose, active, onNavigate, isLocked, isHidden }: NavProps & { open: boolean; onClose: () => void }) {
  const { t } = useLocale();
  return (
    <Sheet open={open} onClose={onClose} title={t("nav.allModules")}>
      <div className="space-y-5 pb-2">
        {visibleNav(isHidden).map(g => (
          <section key={g.key}>
            <h3 className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-neutral-500">{t(g.label)}</h3>
            <div className="grid grid-cols-3 gap-2">
              {g.items.map(i => {
                const locked = isLocked(i);
                return (
                  <button
                    key={i.id}
                    onClick={() => { onNavigate(i.id); onClose(); }}
                    className={`relative flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-center text-[12px] font-semibold ${active === i.id ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-800 active:bg-neutral-50"}`}
                  >
                    <Icon name={i.icon} size={20} />
                    <span className="leading-tight">{t(i.label)}</span>
                    {locked && <span className="absolute right-2 top-2 text-neutral-400"><Icon name="lock" size={11} /></span>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
