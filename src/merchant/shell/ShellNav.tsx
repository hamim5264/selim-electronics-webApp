// Sidebar (desktop), icon rail (tablet), drawer (tablet overlay), bottom tabs + More sheet (phone).
import { useEntitlement } from "../../entitlements";
import { useLocale } from "../../i18n";
import Icon from "../../ui/Icon";
import Sheet from "../../ui/Sheet";
import { BOTTOM_TABS, MERCHANT_NAV, type NavItem } from "./nav";

type NavProps = { active: string; onNavigate: (id: string) => void; isLocked: (item: NavItem) => boolean };

function ShopMark({ name, compact }: { name: string; compact?: boolean }) {
  const { tenant, plan } = useEntitlement();
  const { settings } = useLocale();
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black text-[11px] font-bold text-white">
        {name.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase()}
      </span>
      {!compact && (
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[13.5px] font-bold text-black">{settings.lang === "bn" ? tenant.nameBn || name : name}</span>
          <span className="block truncate text-[10.5px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
            {plan ? (settings.lang === "bn" ? plan.nameBn : plan.nameEn) : "DevEngine POS"}
          </span>
        </span>
      )}
    </div>
  );
}

function NavButton({ item, active, locked, onClick, rail }: { item: NavItem; active: boolean; locked: boolean; onClick: () => void; rail?: boolean }) {
  const { t } = useLocale();
  const label = t(item.label);
  return (
    <button
      onClick={onClick}
      title={rail ? label + (locked ? ` · ${t("shell.locked")}` : "") : undefined}
      aria-current={active ? "page" : undefined}
      className={`group relative flex w-full items-center rounded-xl transition-colors ${rail ? "h-11 justify-center" : "h-10 gap-3 px-3"} ${
        active ? "bg-black text-white" : locked ? "text-neutral-400 hover:bg-neutral-100" : "text-neutral-600 hover:bg-neutral-100 hover:text-black"
      }`}
    >
      {active && !rail && <span className="absolute -left-3 top-2 h-6 w-1 rounded-r-full bg-brand" />}
      <Icon name={item.icon} size={rail ? 19 : 17} />
      {!rail && <span className="flex-1 truncate text-left text-[13.5px] font-medium">{label}</span>}
      {locked && (rail ? <span className="absolute right-1.5 top-1.5 text-neutral-400"><Icon name="lock" size={10} /></span> : <Icon name="lock" size={13} className="opacity-70" />)}
    </button>
  );
}

export function Sidebar({ active, onNavigate, isLocked, businessName, collapsed, onToggle }: NavProps & { businessName: string; collapsed: boolean; onToggle: () => void }) {
  const { t } = useLocale();
  return (
    <aside className={`hidden h-full shrink-0 flex-col border-r border-neutral-200 bg-white transition-[width] duration-200 lg:flex ${collapsed ? "w-[76px]" : "w-[256px]"}`}>
      <div className={`flex h-16 shrink-0 items-center border-b border-neutral-100 ${collapsed ? "justify-center" : "justify-between px-4"}`}>
        {!collapsed && <ShopMark name={businessName} />}
        <button onClick={onToggle} aria-label={collapsed ? t("shell.expand") : t("shell.collapse")} className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-black">
          <Icon name={collapsed ? "chevronRight" : "chevronLeft"} size={16} />
        </button>
      </div>
      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 py-3">
        {MERCHANT_NAV.map(g => (
          <div key={g.key} className="mb-3">
            {collapsed ? <div className="mx-2 mb-2 border-t border-neutral-100" /> : <div className="px-3 pb-1.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-neutral-400">{t(g.label)}</div>}
            <div className="space-y-0.5">
              {g.items.map(i => <NavButton key={i.id} item={i} rail={collapsed} active={active === i.id} locked={isLocked(i)} onClick={() => onNavigate(i.id)} />)}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
}

export function Rail({ active, onNavigate, isLocked, onOpenDrawer }: NavProps & { onOpenDrawer: () => void }) {
  const { t } = useLocale();
  return (
    <aside className="hidden h-full w-[76px] shrink-0 flex-col items-center border-r border-neutral-200 bg-white sm:flex lg:hidden">
      <button onClick={onOpenDrawer} aria-label={t("nav.allModules")} className="mt-3 flex h-11 w-11 items-center justify-center rounded-xl text-black hover:bg-neutral-100">
        <Icon name="menu" size={20} />
      </button>
      <nav className="no-scrollbar mt-2 w-full flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {MERCHANT_NAV.flatMap(g => g.items).map(i => <NavButton key={i.id} item={i} rail active={active === i.id} locked={isLocked(i)} onClick={() => onNavigate(i.id)} />)}
      </nav>
    </aside>
  );
}

export function Drawer({ open, onClose, active, onNavigate, isLocked, businessName }: NavProps & { open: boolean; onClose: () => void; businessName: string }) {
  const { t } = useLocale();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div className="ui-fade-in absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="ui-drawer absolute inset-y-0 left-0 flex w-[300px] max-w-[86vw] flex-col bg-white shadow-2xl">
        <div className="flex h-16 items-center justify-between border-b border-neutral-100 px-4">
          <ShopMark name={businessName} />
          <button onClick={onClose} aria-label={t("act.close")} className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-neutral-100"><Icon name="x" size={18} /></button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-3">
          {MERCHANT_NAV.map(g => (
            <div key={g.key} className="mb-3">
              <div className="px-3 pb-1.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-neutral-400">{t(g.label)}</div>
              {g.items.map(i => <NavButton key={i.id} item={i} active={active === i.id} locked={isLocked(i)} onClick={() => { onNavigate(i.id); onClose(); }} />)}
            </div>
          ))}
        </nav>
      </div>
    </div>
  );
}

export function BottomTabs({ active, onNavigate, onMore }: { active: string; onNavigate: (id: string) => void; onMore: () => void }) {
  const { t } = useLocale();
  const inTabs = BOTTOM_TABS.some(b => b.id === active);
  return (
    <nav className="grid shrink-0 grid-cols-5 border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden" aria-label="Primary">
      {BOTTOM_TABS.map(tab => {
        const isActive = tab.id === "more" ? !inTabs : active === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => (tab.id === "more" ? onMore() : onNavigate(tab.id))}
            aria-current={isActive ? "page" : undefined}
            className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[10.5px] font-semibold ${isActive ? "text-black" : "text-neutral-500"}`}
          >
            {isActive && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-brand" />}
            <Icon name={tab.icon} size={21} stroke={isActive ? 2 : 1.6} />
            <span className="max-w-full truncate px-1">{t(tab.label)}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function MoreSheet({ open, onClose, active, onNavigate, isLocked }: NavProps & { open: boolean; onClose: () => void }) {
  const { t } = useLocale();
  return (
    <Sheet open={open} onClose={onClose} title={t("nav.allModules")}>
      <div className="space-y-5 pb-2">
        {MERCHANT_NAV.map(g => (
          <section key={g.key}>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-400">{t(g.label)}</h3>
            <div className="grid grid-cols-3 gap-2">
              {g.items.map(i => {
                const locked = isLocked(i);
                return (
                  <button
                    key={i.id}
                    onClick={() => { onNavigate(i.id); onClose(); }}
                    className={`relative flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-center text-[11.5px] font-semibold ${active === i.id ? "border-black bg-black text-white" : "border-neutral-200 text-neutral-800 active:bg-neutral-50"}`}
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
