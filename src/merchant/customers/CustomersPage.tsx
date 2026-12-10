import { Badge, BadgeVariant, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { DropFilter, FilterBar, FilterChip, KpiRow, PageHeader, Pagination, PaymentModal, SelectField, TableWrap } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { SaleStatus, salesStatusBadge } from "../sales/SalesPage";
import { useState } from "react";

export type CustomerStatus = "active" | "inactive";
export type CustomerType = "Regular" | "Business";
export interface Customer {
  id: number; customerId: string; name: string; phone: string; email?: string;
  address?: string; city?: string; area?: string; postalCode?: string; addressType?: string;
  type: CustomerType; orders: number; totalSpent: number; totalPaid: number;
  outstanding: number; lastPurchase: string; status: CustomerStatus; notes?: string;
}

export const custStatusMap: Record<CustomerStatus, { v: BadgeVariant; l: string }> = {
  active: { v: "success", l: "Active" }, inactive: { v: "muted", l: "Inactive" },
};

export const allCustomers: Customer[] = [
  { id: 1, customerId: "CUS-002841", name: "Rahim Electronics", phone: "01712 345678", email: "rahim@email.com", address: "House 12, Road 4", city: "Dhaka", area: "Mirpur", postalCode: "1216", addressType: "Business", type: "Business", orders: 84, totalSpent: 1850000, totalPaid: 1837700, outstanding: 12300, lastPurchase: "4 Sep 2026", status: "active", notes: "Regular business client. Usually pays within 7 days." },
  { id: 2, customerId: "CUS-002840", name: "Nusrat Jahan", phone: "01812 456789", email: "", address: "Flat 3A, Block C", city: "Dhaka", area: "Dhanmondi", postalCode: "1209", addressType: "Home", type: "Regular", orders: 12, totalSpent: 48500, totalPaid: 48500, outstanding: 0, lastPurchase: "3 Sep 2026", status: "active" },
  { id: 3, customerId: "CUS-002839", name: "City Electric House", phone: "01912 567890", email: "city@email.com", address: "78 Main Road", city: "Chittagong", area: "Agrabad", postalCode: "4100", addressType: "Business", type: "Business", orders: 46, totalSpent: 720000, totalPaid: 691500, outstanding: 28500, lastPurchase: "1 Sep 2026", status: "active" },
  { id: 4, customerId: "CUS-002838", name: "Karim Traders", phone: "01611 678901", email: "", address: "Plot 5", city: "Dhaka", area: "Uttara", postalCode: "1230", addressType: "Business", type: "Business", orders: 23, totalSpent: 340000, totalPaid: 340000, outstanding: 0, lastPurchase: "28 Aug 2026", status: "active" },
  { id: 5, customerId: "CUS-002837", name: "Mohammad Hasan", phone: "01511 789012", email: "", address: "", city: "Dhaka", area: "Mohammadpur", postalCode: "1207", addressType: "Home", type: "Regular", orders: 4, totalSpent: 18600, totalPaid: 18600, outstanding: 0, lastPurchase: "20 Aug 2026", status: "inactive" },
];

export const custPurchaseHistory = [
  { ref: "SE-20483", date: "4 Sep 2026", items: 3, total: 8450, paid: 8450, due: 0, status: "paid" as SaleStatus },
  { ref: "SE-20420", date: "29 Aug 2026", items: 5, total: 12300, paid: 0, due: 12300, status: "due" as SaleStatus },
  { ref: "SE-20381", date: "14 Aug 2026", items: 2, total: 5200, paid: 5200, due: 0, status: "paid" as SaleStatus },
];
export const custPaymentHistory = [
  { date: "4 Sep 2026", ref: "PAY-C-0081", amount: 5000, method: "Cash", remaining: 7300 },
  { date: "28 Aug 2026", ref: "PAY-C-0074", amount: 8450, method: "bKash", remaining: 0 },
];

export type CustomerView = "list" | "detail" | "form";

export function CustomersPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<CustomerView>("list");
  const [selected, setSelected] = useState<Customer | null>(null);
  const [formMode, setFormMode] = useState<"add" | "edit">("add");
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterType, setFilterType] = useState("All");
  const [form, setForm] = useState({ name: "", phone: "", email: "", type: "Regular", address: "", city: "", area: "", postalCode: "", notes: "", status: "active" });

  const filtered = allCustomers.filter(c => {
    const q = searchQ.toLowerCase();
    const mQ = !q || c.name.toLowerCase().includes(q) || c.phone.includes(q) || c.customerId.toLowerCase().includes(q);
    const mS = filterStatus === "All" || c.status === filterStatus.toLowerCase();
    const mT = filterType === "All" || c.type === filterType;
    return mQ && mS && mT;
  });

  const ff = (f: string) => (v: string) => setForm(p => ({ ...p, [f]: v }));
  const openAdd = () => { setFormMode("add"); setForm({ name: "", phone: "", email: "", type: "Regular", address: "", city: "", area: "", postalCode: "", notes: "", status: "active" }); setView("form"); };
  const openEdit = (c: Customer) => { setFormMode("edit"); setSelected(c); setForm({ name: c.name, phone: c.phone, email: c.email || "", type: c.type, address: c.address || "", city: c.city || "", area: c.area || "", postalCode: c.postalCode || "", notes: c.notes || "", status: c.status }); setView("form"); };

  if (view === "form") return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[800px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Customers</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">{formMode === "add" ? "Add Customer" : "Edit Customer"}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Customer information</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Full Name" value={form.name} onChange={e => ff("name")(e.target.value)} placeholder="Customer or company name" />
                <SelectField label="Customer Type" value={form.type} onChange={ff("type")} options={[{ value: "Regular", label: "Regular" }, { value: "Business", label: "Business" }]} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Phone" value={form.phone} onChange={e => ff("phone")(e.target.value)} placeholder="01712 345678" />
                <Input label="Email" type="email" value={form.email} onChange={e => ff("email")(e.target.value)} placeholder="Optional" />
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Address</div>
              <Input label="Street address" value={form.address} onChange={e => ff("address")(e.target.value)} placeholder="House/building, road" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Input label="Area" value={form.area} onChange={e => ff("area")(e.target.value)} placeholder="e.g. Mirpur" />
                <Input label="City" value={form.city} onChange={e => ff("city")(e.target.value)} placeholder="e.g. Dhaka" />
                <Input label="Postal code" value={form.postalCode} onChange={e => ff("postalCode")(e.target.value)} placeholder="1216" />
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Internal notes</div>
              <textarea value={form.notes} onChange={e => ff("notes")(e.target.value)} rows={3} placeholder="Optional internal notes…" className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] placeholder:text-[var(--muted-foreground)] resize-none focus:outline-none focus:border-[var(--foreground)]" />
            </div>
          </div>
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Status</div>
              <SelectField value={form.status} onChange={ff("status")} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
            </div>
            {formMode === "add" && (
              <div className="border border-[var(--border)] rounded-xl bg-[var(--secondary)] p-4 text-[12px] text-[var(--muted-foreground)]">
                Customer ID will be generated automatically (e.g. CUS-002842).
              </div>
            )}
            <div className="space-y-2">
              <Btn variant="primary" className="w-full" onClick={() => setView("list")} iconLeft={<Icon d={icons.check} size={14} />}>{formMode === "add" ? "Add Customer" : "Save Changes"}</Btn>
              <Btn variant="secondary" className="w-full" onClick={() => setView("list")}>Cancel</Btn>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (view === "detail" && selected) return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1100px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Customers</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">{selected.name}</span>
          <Badge variant={custStatusMap[selected.status].v} dot>{custStatusMap[selected.status].l}</Badge>
          <Badge variant="default">{selected.type}</Badge>
          <div className="flex-1" />
          {selected.outstanding > 0 && <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => { setPayOpen(true); }}>Record Payment</Btn>}
          <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.sliders} size={13} />} onClick={() => openEdit(selected)}>Edit</Btn>
          <Btn variant="ghost" size="sm" onClick={() => setDeactivateOpen(true)}>Deactivate</Btn>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Financial summary</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
                {[{ label: "Total Purchases", value: fmt(selected.totalSpent) }, { label: "Total Paid", value: fmt(selected.totalPaid) }, { label: "Outstanding", value: fmt(selected.outstanding), warn: selected.outstanding > 0 }].map(f => (
                  <div key={f.label} className="border border-[var(--border)] rounded-lg p-4">
                    <div className="text-[11px] text-[var(--muted-foreground)] mb-1">{f.label}</div>
                    <div className={`text-[15px] font-bold ${f.warn ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{f.value}</div>
                  </div>
                ))}
              </div>
            </div>
            {/* Purchase history */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex justify-between"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Purchase history</div><button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]" onClick={() => onNavigate("sales")}>View all →</button></div>
              <table className="w-full text-[13px]"><thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Reference","Date","Items","Total","Paid","Due","Status"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Total","Paid","Due"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                <tbody>{custPurchaseHistory.map((p, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors cursor-pointer" onClick={() => onNavigate("sales")}><td className="px-4 py-3 font-mono text-[12px] text-[var(--foreground)]">{p.ref}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.date}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.items} items</td><td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(p.total)}</td><td className="px-4 py-3 text-right text-[var(--success)]">{fmt(p.paid)}</td><td className="px-4 py-3 text-right">{p.due > 0 ? <span className="text-[var(--warning)] font-medium">{fmt(p.due)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td><td className="px-4 py-3"><Badge variant={salesStatusBadge[p.status].v} dot>{salesStatusBadge[p.status].l}</Badge></td></tr>)}</tbody>
              </table>
            </div>
            {/* Payment history */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)]"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Payment history</div></div>
              <table className="w-full text-[13px]"><thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Date","Reference","Amount","Method","Remaining Due"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Amount","Remaining Due"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                <tbody>{custPaymentHistory.map((p, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors"><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.date}</td><td className="px-4 py-3 font-mono text-[12px] text-[var(--foreground)]">{p.ref}</td><td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(p.amount)}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.method}</td><td className="px-4 py-3 text-right">{p.remaining > 0 ? <span className="text-[var(--warning)]">{fmt(p.remaining)}</span> : <span className="text-[var(--success)]">Settled</span>}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
          {/* Right panel */}
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Contact information</div>
              <div className="space-y-2.5 text-[13px]">
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Customer ID</div><div className="font-mono font-medium text-[var(--foreground)]">{selected.customerId}</div></div>
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Phone</div><div className="font-medium text-[var(--foreground)]">{selected.phone}</div></div>
                {selected.email && <div><div className="text-[11px] text-[var(--muted-foreground)]">Email</div><div className="text-[var(--foreground)]">{selected.email}</div></div>}
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Type</div><div className="text-[var(--foreground)]">{selected.type}</div></div>
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Member since</div><div className="text-[var(--foreground)]">Jan 2024</div></div>
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Total orders</div><div className="font-medium text-[var(--foreground)]">{selected.orders} orders</div></div>
              </div>
            </div>
            {selected.address && (
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">Address</div>
                <div className="text-[13px] text-[var(--foreground)]">{selected.address}</div>
                <div className="text-[13px] text-[var(--muted-foreground)]">{selected.area}, {selected.city} {selected.postalCode}</div>
                <div className="text-[11px] text-[var(--muted-foreground)] mt-1">{selected.addressType}</div>
              </div>
            )}
            {selected.notes && (
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">Notes</div>
                <p className="text-[13px] text-[var(--muted-foreground)] leading-relaxed">{selected.notes}</p>
              </div>
            )}
            <Btn variant="secondary" className="w-full" size="sm" onClick={() => onNavigate("customer-dues")}>View Due Statement</Btn>
          </div>
        </div>
      </div>
      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} title={`Record payment — ${selected.name}`} outstanding={selected.outstanding} />
      <Modal open={deactivateOpen} onClose={() => setDeactivateOpen(false)} title="Deactivate customer?" size="sm">
        <p className="text-[13px] text-[var(--muted-foreground)] mb-5">The customer will no longer be available for new transactions, but historical records will remain available.</p>
        <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setDeactivateOpen(false)}>Cancel</Btn><Btn variant="destructive" onClick={() => { setDeactivateOpen(false); setView("list"); }}>Deactivate</Btn></div>
      </Modal>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        <PageHeader title="Customers" subtitle="Manage customer profiles, purchase history and outstanding balances." actions={<><Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.arrowDown} size={13} />}>Export</Btn><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openAdd}>Add Customer</Btn></>} />
        <KpiRow cards={[{ label: "Total Customers", value: "2,840" }, { label: "Active", value: "2,610" }, { label: "Customers with Due", value: "184", warn: true }, { label: "Outstanding Dues", value: "৳ 34,10,200", warn: true }]} />
        <FilterBar>
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search by name, phone or customer ID…" iconLeft={<Icon d={icons.search} size={13} />} className="w-72" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["All","Active","Inactive"].map(f => <FilterChip key={f} label={f} active={filterStatus === f} onClick={() => setFilterStatus(f)} />)}
          </div>
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["All","Regular","Business"].map(f => <FilterChip key={f} label={f} active={filterType === f} onClick={() => setFilterType(f)} />)}
          </div>
          <DropFilter label="Outstanding" />
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> customers</span>
        </FilterBar>
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.customers} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No customers found</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">Add a customer or change your search and filters.</div>
            <div className="flex gap-2 justify-center"><Btn variant="secondary" size="sm" onClick={() => { setSearchQ(""); setFilterStatus("All"); setFilterType("All"); }}>Clear Filters</Btn><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openAdd}>Add Customer</Btn></div>
          </div>
        ) : (
          <TableWrap
            head={[{ label: "Customer" }, { label: "Phone" }, { label: "Type" }, { label: "Orders", right: true }, { label: "Total Spent", right: true }, { label: "Outstanding", right: true }, { label: "Last Purchase" }, { label: "Status" }, { label: "" }]}
            footer={<><span className="text-[12px] text-[var(--muted-foreground)]">{filtered.length} of 2,840 customers</span><Pagination total={2840} /></>}
          >
            {filtered.map(c => (
              <tr key={c.id} onClick={() => { setSelected(c); setView("detail"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3"><div className="h-8 w-8 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[10px] font-bold text-[var(--muted-foreground)] shrink-0">{c.name.slice(0,2).toUpperCase()}</div><div><div className="font-semibold text-[var(--foreground)]">{c.name}</div><div className="font-mono text-[10px] text-[var(--muted-foreground)]">{c.customerId}</div></div></div>
                </td>
                <td className="px-4 py-3 font-mono text-[12px] text-[var(--muted-foreground)]">{c.phone}</td>
                <td className="px-4 py-3"><Badge variant="default">{c.type}</Badge></td>
                <td className="px-4 py-3 text-right text-[var(--muted-foreground)]">{c.orders}</td>
                <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(c.totalSpent)}</td>
                <td className="px-4 py-3 text-right">{c.outstanding > 0 ? <span className="text-[var(--warning)] font-semibold">{fmt(c.outstanding)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap">{c.lastPurchase}</td>
                <td className="px-4 py-3"><Badge variant={custStatusMap[c.status].v} dot>{custStatusMap[c.status].l}</Badge></td>
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}><button className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"><Icon d={icons.moreVertical} size={15} /></button></td>
              </tr>
            ))}
          </TableWrap>
        )}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 13 — CUSTOMER DUES & COLLECTIONS
// ══════════════════════════════════════════════════════════════════════════════

