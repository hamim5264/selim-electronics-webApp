import { Icon, icons } from "../../ui/legacy/icons";
import { NotifDropdown, sampleNotifications } from "../notifications/NotificationsPage";
import { useEffect, useRef, useState } from "react";

export const searchSuggestions = [
  { type: "product", label: "Walton Ceiling Fan 56\"", sub: "SKU: WAL-CF-56 · 18 in stock", nav: "inventory" },
  { type: "product", label: "Philips LED Bulb 12W", sub: "SKU: PHI-LED-12W · 86 in stock", nav: "products" },
  { type: "product", label: "Vision Table Fan 12\"", sub: "SKU: VIS-TF-12 · 24 in stock", nav: "products" },
  { type: "customer", label: "Rahim Electronics", sub: "Customer · Due: ৳ 12,300", nav: "customers" },
  { type: "customer", label: "City Electric House", sub: "Customer · Regular", nav: "customers" },
  { type: "order", label: "Order #ORD-4821", sub: "New · ৳ 14,200", nav: "orders" },
  { type: "order", label: "Sale #SE-20483", sub: "Completed · ৳ 8,450", nav: "sales" },
  { type: "supplier", label: "Walton Distributor — Dhaka", sub: "Supplier · 240 units purchased", nav: "suppliers" },
  { type: "supplier", label: "Philips Bangladesh Ltd.", sub: "Supplier · 124 products", nav: "suppliers" },
  { type: "purchase", label: "PO-2048", sub: "Received · ৳ 86,000", nav: "purchases" },
];
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  const results = query.length > 0 ? searchSuggestions.filter(s => s.label.toLowerCase().includes(query.toLowerCase()) || s.sub.toLowerCase().includes(query.toLowerCase())) : searchSuggestions.slice(0, 5);
  const typeIcon: Record<string, string> = { product: icons.package, customer: icons.customers, order: icons.orders, supplier: icons.suppliers, purchase: icons.purchases };
  const typeLabel: Record<string, string> = { product: "Products", customer: "Customers", order: "Orders", supplier: "Suppliers", purchase: "Purchases" };
  const grouped = results.reduce((acc, r) => { (acc[r.type] = acc[r.type] || []).push(r); return acc; }, {} as Record<string, typeof results>);

  return (
    <div className="relative">
      <div
        onClick={() => setOpen(true)}
        className={`flex items-center h-[34px] rounded-[10px] border cursor-text transition-all duration-150 ${
          open
            ? "w-[280px] border-[var(--foreground)] bg-[var(--background)] shadow-[0_0_0_3px_rgba(0,0,0,0.06)]"
            : "w-[220px] border-[var(--border)] bg-[var(--secondary)] hover:border-[var(--foreground)] hover:bg-[var(--background)]"
        }`}
      >
        <span className="flex items-center justify-center w-8 shrink-0 text-[var(--muted-foreground)]">
          <Icon d={icons.search} size={13} stroke={1.75} />
        </span>
        <input
          ref={inputRef}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onBlur={() => { setTimeout(() => { setOpen(false); setQuery(""); }, 150); }}
          placeholder="Search anything…"
          className="flex-1 min-w-0 bg-transparent text-[12.5px] leading-none text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] placeholder:font-normal outline-none"
        />
        {!open && (
          <span className="flex items-center gap-0.5 mr-2.5 shrink-0">
            <kbd className="inline-flex items-center h-[18px] px-[5px] rounded-[5px] border border-[var(--border)] bg-[var(--background)] text-[10px] font-medium text-[var(--muted-foreground)] leading-none shadow-[0_1px_0_0_var(--border)]">⌘K</kbd>
          </span>
        )}
      </div>
      {open && (
        <div className="absolute top-full left-0 right-0 mt-1.5 bg-[var(--background)] border border-[var(--border)] rounded-xl shadow-[var(--shadow-lg)] overflow-hidden z-50 max-h-80 overflow-y-auto">
          {!query && <div className="px-3 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Quick jump</div>}
          {Object.entries(grouped).map(([type, items]) => (
            <div key={type}>
              <div className="px-3 pt-2 pb-1 text-[9px] font-bold uppercase tracking-widest text-[var(--muted-foreground)]">{typeLabel[type] || type}</div>
              {items.map((r, i) => (
                <div key={i} className="flex items-center gap-3 px-3 py-2 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                  {r.type === "product" ? (
                    <div className="h-7 w-7 rounded-md bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--muted-foreground)] shrink-0 text-[8px] font-bold">{r.label.slice(0, 2).toUpperCase()}</div>
                  ) : (
                    <span className="h-7 w-7 rounded-md bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--muted-foreground)] shrink-0"><Icon d={typeIcon[r.type]} size={12} /></span>
                  )}
                  <div><div className="text-[12px] font-medium text-[var(--foreground)]">{r.label}</div><div className="text-[11px] text-[var(--muted-foreground)]">{r.sub}</div></div>
                </div>
              ))}
            </div>
          ))}
          {results.length === 0 && <div className="px-3 py-6 text-center text-[12px] text-[var(--muted-foreground)]">No results for "{query}"</div>}
        </div>
      )}
    </div>
  );
}

// ─── User Menu ────────────────────────────────────────────────────────────────
export function NotifBell({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const unread = sampleNotifications.filter(n => !n.read).length;
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className="relative h-8 w-8 rounded-lg flex items-center justify-center hover:bg-[var(--secondary)] transition-colors text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
        <Icon d={icons.bell} size={15} />
        {unread > 0 && <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[var(--error)] ring-2 ring-[var(--background)]" />}
      </button>
      {open && <NotifDropdown onNavigate={id => { onNavigate(id); setOpen(false); }} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function UserMenu({ onSignOut, onNavigate, businessName = "Your business" }: { onSignOut: () => void; onNavigate: (id: string) => void; businessName?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-[var(--secondary)] transition-colors duration-150">
        <div className="h-7 w-7 rounded-full bg-[var(--foreground)] flex items-center justify-center text-[var(--background)] text-[11px] font-bold shrink-0">{businessName.slice(0, 2).toUpperCase()}</div>
        <div className="text-left leading-tight">
          <div className="text-[12px] font-semibold text-[var(--foreground)] whitespace-nowrap">Workspace Owner</div>
          <div className="text-[10px] text-[var(--muted-foreground)]">Owner</div>
        </div>
        <span className={`text-[var(--muted-foreground)] transition-transform duration-150 ${open ? "rotate-180" : ""}`}><Icon d={icons.chevronDown} size={13} /></span>
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-52 bg-[var(--background)] border border-[var(--border)] rounded-xl shadow-[var(--shadow-lg)] overflow-hidden z-50 py-1">
          <div className="px-3 py-2.5 border-b border-[var(--border)]">
            <div className="text-[12px] font-semibold text-[var(--foreground)]">Workspace Owner</div>
            <div className="text-[11px] text-[var(--muted-foreground)]">Owner · {businessName}</div>
          </div>
          {[{ icon: icons.user, label: "Profile", nav: "employees" }, { icon: icons.sliders, label: "Settings", nav: "settings" }, { icon: icons.shield, label: "Security", nav: "settings" }].map(item => (
            <button key={item.label} onClick={() => { onNavigate(item.nav); setOpen(false); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors">
              <span className="text-[var(--muted-foreground)]"><Icon d={item.icon} size={14} /></span>{item.label}
            </button>
          ))}
          <div className="border-t border-[var(--border)] mt-1">
            <button onClick={onSignOut} className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--error)] hover:bg-[var(--error-bg)] transition-colors">
              <Icon d={icons.logout} size={14} />Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────
export const navigation = [
  { group: "MAIN", items: [{ id: "dashboard", label: "Dashboard", icon: "dashboard" }, { id: "pos", label: "POS", icon: "pos" }, { id: "products", label: "Products", icon: "products" }, { id: "inventory", label: "Inventory", icon: "inventory" }, { id: "purchases", label: "Purchases", icon: "purchases" }, { id: "sales", label: "Sales", icon: "sales" }] },
  { group: "RELATIONSHIPS", items: [{ id: "customers", label: "Customers", icon: "customers" }, { id: "suppliers", label: "Suppliers", icon: "suppliers" }] },
  { group: "OPERATIONS", items: [{ id: "orders", label: "Orders", icon: "orders" }, { id: "delivery", label: "Delivery", icon: "delivery" }, { id: "expenses", label: "Expenses", icon: "expenses" }] },
  { group: "MULTI-LOCATION", items: [{ id: "branches", label: "Branches", icon: "mapPin" }, { id: "transfers", label: "Stock Transfers", icon: "truck" }, { id: "registers", label: "Registers & Shifts", icon: "receipt" }] },
  { group: "INSIGHTS", items: [{ id: "finance", label: "Finance", icon: "finance" }, { id: "reports", label: "Reports", icon: "reports" }] },
  { group: "ADMINISTRATION", items: [{ id: "employees", label: "Employees", icon: "employees" }, { id: "subscription", label: "Plan & Billing", icon: "wallet" }, { id: "notifications", label: "Notifications", icon: "notifications" }, { id: "settings", label: "Settings", icon: "settings" }] },
];

export function Sidebar({ collapsed, activeItem, onNavigate, onToggle, businessName = "Your business", restrictedIds = [] }: { collapsed: boolean; activeItem: string; onNavigate: (id: string) => void; onToggle: () => void; businessName?: string; restrictedIds?: string[] }) {
  return (
    <aside className="h-full border-r border-[var(--border)] bg-[var(--background)] flex flex-col transition-all duration-200 ease-in-out overflow-hidden shrink-0" style={{ width: collapsed ? "var(--sidebar-collapsed-width)" : "var(--sidebar-width)" }}>
      <div className={`flex items-center border-b border-[var(--border)] shrink-0 h-16 ${collapsed ? "justify-center" : "justify-between px-4"}`}>
        {!collapsed && <div className="flex items-center gap-2.5"><div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--foreground)] text-[10px] font-black text-[var(--background)]">{businessName.slice(0, 2).toUpperCase()}</div><div><div className="max-w-[135px] truncate text-[13px] font-bold tracking-[0.02em] text-[var(--foreground)] leading-tight">{businessName}</div><div className="text-[9px] font-semibold tracking-[0.18em] text-[var(--muted-foreground)]">DEVENGINE POS</div></div></div>}
        <button onClick={onToggle} className="h-7 w-7 flex items-center justify-center rounded-md text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-all duration-150" title={collapsed ? "Expand" : "Collapse"}>
          <Icon d={collapsed ? icons.chevronRight : icons.chevronLeft} size={14} />
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto py-2 px-2">
        {navigation.map((group, gi) => (
          <div key={group.group} className={gi > 0 ? "mt-1" : ""}>
            {!collapsed && <div className="px-2 pt-3 pb-1 text-[9px] font-semibold tracking-[0.16em] text-[var(--muted-foreground)]/50">{group.group}</div>}
            {collapsed && gi > 0 && <div className="my-2 border-t border-[var(--border)]/50 mx-1" />}
            {group.items.map(item => {
              const isActive = activeItem === item.id;
              const isRestricted = restrictedIds.includes(item.id);
              return (
                <button key={item.id} onClick={() => onNavigate(item.id)} title={collapsed ? (isRestricted ? `${item.label} (gated by Super Admin)` : item.label) : undefined} className={`w-full flex items-center gap-2.5 rounded-lg transition-all duration-150 mb-0.5 ${collapsed ? "justify-center h-9 w-9 mx-auto" : "h-9 px-2.5"} ${isActive ? "bg-[var(--foreground)] text-[var(--background)]" : isRestricted ? "text-[var(--muted-foreground)]/60 hover:bg-[var(--secondary)]/60" : "text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"}`}>
                  <span className="shrink-0"><Icon d={icons[item.icon]} size={15} /></span>
                  {!collapsed && <span className={`text-[13px] font-medium truncate flex-1 text-left ${isActive ? "text-[var(--background)]" : ""}`}>{item.label}</span>}
                  {!collapsed && isRestricted && <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wide ${isActive ? "bg-white/20 text-white" : "bg-[var(--secondary)] text-[var(--muted-foreground)]"}`}>Off</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      {!collapsed && (
        <div className="border-t border-[var(--border)] p-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-full bg-[var(--foreground)] flex items-center justify-center text-[var(--background)] text-[11px] font-bold shrink-0">{businessName.slice(0, 2).toUpperCase()}</div>
            <div className="flex-1 min-w-0"><div className="text-[12px] font-semibold text-[var(--foreground)] truncate">Workspace Owner</div><div className="text-[10px] text-[var(--muted-foreground)]">Owner · Main location</div></div>
          </div>
        </div>
      )}
    </aside>
  );
}

// ─── Header ───────────────────────────────────────────────────────────────────
export function Header({ activeItem, onSignOut, onNavigate, businessName = "Your business" }: { activeItem: string; onSignOut: () => void; onNavigate: (id: string) => void; businessName?: string }) {
  const pageInfo: Record<string, { breadcrumb: string[] }> = {
    dashboard: { breadcrumb: ["Home"] }, pos: { breadcrumb: ["Home", "POS"] }, products: { breadcrumb: ["Home", "Products"] }, categories: { breadcrumb: ["Home", "Products", "Categories & Brands"] }, inventory: { breadcrumb: ["Home", "Inventory"] }, suppliers: { breadcrumb: ["Home", "Suppliers"] }, purchases: { breadcrumb: ["Home", "Purchases"] }, "supplier-payables": { breadcrumb: ["Home", "Finance", "Supplier Payables"] }, customers: { breadcrumb: ["Home", "Customers"] }, "customer-dues": { breadcrumb: ["Home", "Finance", "Customer Dues"] }, orders: { breadcrumb: ["Home", "Orders"] }, delivery: { breadcrumb: ["Home", "Delivery"] }, expenses: { breadcrumb: ["Home", "Expenses"] },
    sales: { breadcrumb: ["Home", "Sales"] },
    finance: { breadcrumb: ["Home", "Finance"] },
    reports: { breadcrumb: ["Home", "Reports"] }, branches: { breadcrumb: ["Home", "Multi-location", "Branches"] }, transfers: { breadcrumb: ["Home", "Multi-location", "Stock Transfers"] }, registers: { breadcrumb: ["Home", "Multi-location", "Registers & Shifts"] }, subscription: { breadcrumb: ["Home", "Plan & Billing"] }, employees: { breadcrumb: ["Home", "Admin", "Employees"] }, notifications: { breadcrumb: ["Home", "Notifications"] }, activity: { breadcrumb: ["Home", "Notifications", "Activity"] }, settings: { breadcrumb: ["Home", "Settings"] },
  };
  const info = pageInfo[activeItem] || { breadcrumb: ["Home"] };
  return (
    <header className="h-14 border-b border-[var(--border)] bg-[var(--background)] flex items-center justify-between px-5 shrink-0">
      <div className="flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
        {info.breadcrumb.map((crumb, i) => (
          <span key={i} className="flex items-center gap-1.5">
            {i > 0 && <Icon d={icons.chevronRight} size={10} />}
            <span className={i === info.breadcrumb.length - 1 ? "text-[var(--foreground)] font-medium" : "hover:text-[var(--foreground)] cursor-pointer transition-colors"}>{crumb}</span>
          </span>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <GlobalSearch />
        <div className="w-px h-5 bg-[var(--border)]" />
        <NotifBell onNavigate={onNavigate} />
        <div className="w-px h-5 bg-[var(--border)]" />
        <UserMenu onSignOut={onSignOut} onNavigate={onNavigate} businessName={businessName} />
      </div>
    </header>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 02 — AUTHENTICATION
// ══════════════════════════════════════════════════════════════════════════════
