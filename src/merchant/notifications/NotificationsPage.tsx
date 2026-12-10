import { Badge, BadgeVariant, Btn, Input } from "../../ui/legacy/primitives";
import { FilterBar, FilterChip, Pagination, TableWrap } from "../../ui/legacy/blocks";
import { Icon, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export interface Notification {
  id: number; type: "order" | "inventory" | "payment" | "purchase" | "delivery" | "customer" | "system";
  title: string; body: string; time: string; read: boolean; nav?: string;
}

export const notifTypeIcon: Record<Notification["type"], string> = {
  order: icons.orders, inventory: icons.inventory, payment: icons.wallet,
  purchase: icons.purchases, delivery: icons.delivery, customer: icons.customers, system: icons.settings,
};

export const sampleNotifications: Notification[] = [
  { id: 1, type: "order", title: "New online order", body: "#ORD-4821 · ৳14,200", time: "2 min ago", read: false, nav: "orders" },
  { id: 2, type: "inventory", title: "Low stock alert", body: "Philips LED Bulb 12W has only 6 units remaining.", time: "18 min ago", read: false, nav: "inventory" },
  { id: 3, type: "payment", title: "Payment received", body: "Rahim Electronics paid ৳5,000.", time: "42 min ago", read: false, nav: "customer-dues" },
  { id: 4, type: "purchase", title: "Purchase received", body: "PO-2048 was received and inventory updated.", time: "1 hr ago", read: false, nav: "purchases" },
  { id: 5, type: "delivery", title: "Delivery update", body: "Order #ORD-4818 is out for delivery.", time: "2 hr ago", read: true, nav: "delivery" },
  { id: 6, type: "inventory", title: "Out of stock", body: "Vision Table Fan 12\" is now out of stock.", time: "3 hr ago", read: true, nav: "inventory" },
  { id: 7, type: "order", title: "New online order", body: "#ORD-4819 · ৳8,500", time: "4 hr ago", read: true, nav: "orders" },
  { id: 8, type: "system", title: "System update", body: "System was backed up successfully.", time: "Yesterday", read: true },
];

export interface AuditEvent {
  id: number; time: string; employee: string; action: string; module: string; ref: string; details: string;
  extra?: { label: string; value: string }[];
}

export const auditData: AuditEvent[] = [
  { id: 1, time: "4 Sep · 2:14 PM", employee: "Mahbub Rahman", action: "Created Sale", module: "Sales", ref: "SE-20483", details: "POS sale ৳8,450", extra: [{ label: "Channel", value: "POS" }, { label: "Payment", value: "Cash" }, { label: "Items", value: "3 products" }] },
  { id: 2, time: "4 Sep · 1:50 PM", employee: "MD. SELIM", action: "Received Purchase", module: "Purchases", ref: "PO-2048", details: "240 units received", extra: [{ label: "Supplier", value: "Walton Distributor" }, { label: "Total", value: "৳86,000" }] },
  { id: 3, time: "4 Sep · 1:30 PM", employee: "MD. SELIM", action: "Recorded Payment", module: "Customers", ref: "PAY-C-0081", details: "৳5,000 received", extra: [{ label: "Customer", value: "Rahim Electronics" }, { label: "Method", value: "bKash" }] },
  { id: 4, time: "4 Sep · 1:20 PM", employee: "Rahim Ahmed", action: "Stock Adjustment", module: "Inventory", ref: "ADJ-018", details: "Walton Fan −1", extra: [{ label: "Product", value: "Walton Ceiling Fan 56\"" }, { label: "Change", value: "18 → 17" }, { label: "Reason", value: "Damaged" }] },
  { id: 5, time: "4 Sep · 12:40 PM", employee: "Mahbub Rahman", action: "Updated Customer", module: "Customers", ref: "CUS-002841", details: "Contact info updated", extra: [] },
  { id: 6, time: "4 Sep · 11:15 AM", employee: "MD. SELIM", action: "Created Employee", module: "Employees", ref: "EMP-00015", details: "Jamal Uddin added", extra: [{ label: "Role", value: "Delivery Staff" }] },
  { id: 7, time: "4 Sep · 10:48 AM", employee: "Nasrin Akter", action: "Order Status Changed", module: "Orders", ref: "ORD-4818", details: "Confirmed → Preparing", extra: [{ label: "Order", value: "#ORD-4818" }, { label: "Customer", value: "Farhan Ahmed" }] },
  { id: 8, time: "3 Sep · 5:22 PM", employee: "MD. SELIM", action: "Settings Changed", module: "Settings", ref: "SYS", details: "Low stock threshold updated", extra: [{ label: "Changed", value: "Low stock threshold" }, { label: "From", value: "5" }, { label: "To", value: "10" }] },
];

export const actionBadgeVariant = (action: string): BadgeVariant => {
  if (action.startsWith("Created") || action.startsWith("Received")) return "success";
  if (action.startsWith("Deleted") || action.startsWith("Removed") || action.startsWith("Cancelled")) return "error";
  if (action.startsWith("Updated") || action.startsWith("Changed") || action.startsWith("Adjusted")) return "warning";
  return "default";
};

export type NotifView = "list" | "activity" | "auditDetail";

export function NotificationsPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<NotifView>("list");
  const [notifFilter, setNotifFilter] = useState("All");
  const [activitySearch, setActivitySearch] = useState("");
  const [activityModule, setActivityModule] = useState("All");
  const [selectedAudit, setSelectedAudit] = useState<AuditEvent | null>(null);
  const [notifs, setNotifs] = useState(sampleNotifications);

  const unreadCount = notifs.filter(n => !n.read).length;
  const markAllRead = () => setNotifs(prev => prev.map(n => ({ ...n, read: true })));
  const markRead = (id: number) => setNotifs(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));

  const filteredNotifs = notifs.filter(n => {
    if (notifFilter === "All") return true;
    if (notifFilter === "Unread") return !n.read;
    return n.type === notifFilter.toLowerCase();
  });

  const filteredAudit = auditData.filter(a => {
    const q = activitySearch.toLowerCase();
    const mQ = !q || a.employee.toLowerCase().includes(q) || a.ref.toLowerCase().includes(q) || a.action.toLowerCase().includes(q) || a.module.toLowerCase().includes(q);
    const mM = activityModule === "All" || a.module === activityModule;
    return mQ && mM;
  });

  // Audit detail view
  if (view === "auditDetail" && selectedAudit) return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[700px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("activity")}>Activity</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">Activity Detail</span>
        </div>
        <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Badge variant={actionBadgeVariant(selectedAudit.action)}>{selectedAudit.action}</Badge>
              <span className="text-[12px] text-[var(--muted-foreground)]">{selectedAudit.module}</span>
            </div>
            <span className="font-mono text-[12px] text-[var(--muted-foreground)]">{selectedAudit.ref}</span>
          </div>
          <div className="px-5 py-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
            {[{ l: "Employee", v: selectedAudit.employee }, { l: "Date & Time", v: selectedAudit.time }, { l: "Module", v: selectedAudit.module }, { l: "Reference", v: selectedAudit.ref }, { l: "Description", v: selectedAudit.details }].map(f => (
              <div key={f.l}><div className="text-[11px] text-[var(--muted-foreground)] mb-0.5">{f.l}</div><div className="text-[13px] font-medium text-[var(--foreground)]">{f.v}</div></div>
            ))}
          </div>
          {selectedAudit.extra && selectedAudit.extra.length > 0 && (
            <div className="px-5 pb-5 border-t border-[var(--border)] pt-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Additional details</div>
              <div className="space-y-2">
                {selectedAudit.extra.map(e => (
                  <div key={e.label} className="flex items-center justify-between text-[13px]">
                    <span className="text-[var(--muted-foreground)]">{e.label}</span>
                    <span className="font-medium text-[var(--foreground)]">{e.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="mt-4 border border-[var(--border)] rounded-xl bg-[var(--secondary)] px-4 py-3 text-[12px] text-[var(--muted-foreground)] flex items-center gap-2">
          <Icon d={icons.shield} size={13} />
          Activity records are read-only. Historical actions cannot be modified.
        </div>
      </div>
    </div>
  );

  // Activity/audit view
  if (view === "activity") return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1100px] mx-auto space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Notifications</Btn>
              <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
              <span className="text-[13px] font-medium text-[var(--foreground)]">Activity</span>
            </div>
            <h1 className="text-[22px] font-bold text-[var(--foreground)] tracking-tight">Activity</h1>
            <p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">Review important actions and changes across the business.</p>
          </div>
          <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.arrowDown} size={13} />}>Export</Btn>
        </div>
        <FilterBar>
          <Input value={activitySearch} onChange={e => setActivitySearch(e.target.value)} placeholder="Search activity…" iconLeft={<Icon d={icons.search} size={13} />} className="w-72" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            <span className="px-2 text-[11px] text-[var(--muted-foreground)]">Module:</span>
            {["All","Sales","Inventory","Purchases","Customers","Orders","Delivery","Expenses","Employees","Settings"].map(m => (
              <FilterChip key={m} label={m} active={activityModule === m} onClick={() => setActivityModule(m)} />
            ))}
          </div>
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filteredAudit.length}</strong> events</span>
        </FilterBar>
        <TableWrap head={[{ label: "Date & Time" }, { label: "Employee" }, { label: "Action" }, { label: "Module" }, { label: "Reference" }, { label: "Details" }, { label: "" }]} footer={<><span className="text-[12px] text-[var(--muted-foreground)]">{filteredAudit.length} events</span><Pagination total={filteredAudit.length} /></>}>
          {filteredAudit.map(a => (
            <tr key={a.id} onClick={() => { setSelectedAudit(a); setView("auditDetail"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
              <td className="px-4 py-3 text-[12px] text-[var(--muted-foreground)] whitespace-nowrap font-mono">{a.time}</td>
              <td className="px-4 py-3 font-medium text-[var(--foreground)] text-[13px]">{a.employee}</td>
              <td className="px-4 py-3"><Badge variant={actionBadgeVariant(a.action)}>{a.action}</Badge></td>
              <td className="px-4 py-3 text-[var(--muted-foreground)] text-[12px]">{a.module}</td>
              <td className="px-4 py-3 font-mono text-[12px] text-[var(--foreground)]">{a.ref}</td>
              <td className="px-4 py-3 text-[var(--muted-foreground)] text-[12px]">{a.details}</td>
              <td className="px-4 py-3"><Icon d={icons.chevronRight} size={12} /></td>
            </tr>
          ))}
        </TableWrap>
      </div>
    </div>
  );

  // Notifications list view
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[900px] mx-auto space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-[22px] font-bold text-[var(--foreground)] tracking-tight">Notifications</h1>
            <p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">Stay updated on important business activity.</p>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && <Btn variant="secondary" size="sm" onClick={markAllRead}>Mark all as read</Btn>}
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.activity} size={13} />} onClick={() => setView("activity")}>Activity log</Btn>
          </div>
        </div>

        {/* Filter chips */}
        <FilterBar>
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["All","Unread","order","inventory","payment","purchase","delivery"].map(f => (
              <FilterChip key={f} label={f === "All" || f === "Unread" ? f : f.charAt(0).toUpperCase() + f.slice(1) + "s"} active={notifFilter === f} onClick={() => setNotifFilter(f)} />
            ))}
          </div>
          {unreadCount > 0 && <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{unreadCount}</strong> unread</span>}
        </FilterBar>

        {filteredNotifs.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.bell} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">You"re all caught up</div>
            <div className="text-[13px] text-[var(--muted-foreground)]">No new notifications.</div>
          </div>
        ) : (
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
            <div className="divide-y divide-[var(--border)]">
              {filteredNotifs.map(n => (
                <div key={n.id} onClick={() => { markRead(n.id); if (n.nav) onNavigate(n.nav); }} className={`flex items-start gap-4 px-5 py-4 hover:bg-[var(--secondary)] cursor-pointer transition-colors ${n.read ? "" : "bg-[var(--secondary)]"}`}>
                  <div className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${n.read ? "bg-[var(--secondary)] border-[var(--border)] text-[var(--muted-foreground)]" : "bg-[var(--foreground)] border-[var(--foreground)] text-[var(--background)]"}`}>
                    <Icon d={notifTypeIcon[n.type]} size={14} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-[13px] font-semibold ${n.read ? "text-[var(--muted-foreground)]" : "text-[var(--foreground)]"}`}>{n.title}</span>
                      {!n.read && <span className="h-1.5 w-1.5 rounded-full bg-[var(--foreground)] shrink-0" />}
                    </div>
                    <div className="text-[12px] text-[var(--muted-foreground)] mt-0.5">{n.body}</div>
                  </div>
                  <div className="text-[11px] text-[var(--muted-foreground)] whitespace-nowrap shrink-0">{n.time}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Notification dropdown (rendered inside Header)
export function NotifDropdown({ onNavigate, onClose }: { onNavigate: (id: string) => void; onClose: () => void }) {
  const [notifs, setNotifs] = useState(sampleNotifications.slice(0, 6));
  const markAllRead = (e: React.MouseEvent) => { e.stopPropagation(); setNotifs(prev => prev.map(n => ({ ...n, read: true }))); };
  const unread = notifs.filter(n => !n.read).length;
  return (
    <div className="absolute right-0 top-full mt-2 w-80 bg-[var(--background)] border border-[var(--border)] rounded-xl shadow-[var(--shadow-lg)] overflow-hidden z-50">
      <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-[var(--foreground)]">Notifications</span>
          {unread > 0 && <span className="text-[10px] font-bold bg-[var(--foreground)] text-[var(--background)] rounded-full px-1.5 py-0.5">{unread}</span>}
        </div>
        {unread > 0 && <button onClick={markAllRead} className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">Mark all read</button>}
      </div>
      <div className="max-h-[320px] overflow-y-auto divide-y divide-[var(--border)]">
        {notifs.map(n => (
          <div key={n.id} onClick={() => { setNotifs(prev => prev.map(x => x.id === n.id ? { ...x, read: true } : x)); if (n.nav) { onNavigate(n.nav); onClose(); } }} className={`flex items-start gap-3 px-4 py-3 hover:bg-[var(--secondary)] cursor-pointer transition-colors ${n.read ? "" : "bg-[var(--secondary)]"}`}>
            <div className={`h-7 w-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${n.read ? "bg-[var(--secondary)] border-[var(--border)] text-[var(--muted-foreground)]" : "bg-[var(--foreground)] border-[var(--foreground)] text-[var(--background)]"}`}>
              <Icon d={notifTypeIcon[n.type]} size={12} />
            </div>
            <div className="flex-1 min-w-0">
              <div className={`text-[12px] font-semibold leading-snug ${n.read ? "text-[var(--muted-foreground)]" : "text-[var(--foreground)]"}`}>{n.title}</div>
              <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5 leading-snug">{n.body}</div>
            </div>
            <div className="text-[10px] text-[var(--muted-foreground)] whitespace-nowrap shrink-0">{n.time}</div>
          </div>
        ))}
      </div>
      <div className="border-t border-[var(--border)] px-4 py-2.5">
        <button onClick={() => { onNavigate("notifications"); onClose(); }} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">View all notifications →</button>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 21 — SETTINGS & BUSINESS CONFIGURATION
// ══════════════════════════════════════════════════════════════════════════════

