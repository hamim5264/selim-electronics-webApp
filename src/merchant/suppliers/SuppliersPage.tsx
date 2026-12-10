import { Badge, BadgeVariant, Btn, Input } from "../../ui/legacy/primitives";
import { DropFilter, FilterBar, KpiRow, PageHeader, Pagination, PaymentModal, SelectField, TableWrap } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export type SupplierStatus = "active" | "inactive" | "on_hold";
export interface Supplier {
  id: number; name: string; contact: string; phone: string; altPhone?: string; email?: string;
  address: string; city: string; type: string; products: number; totalPurchased: number;
  totalPaid: number; outstanding: number; lastPurchase: string; status: SupplierStatus; notes: string;
}

export const supplierStatusMap: Record<SupplierStatus, { v: BadgeVariant; l: string }> = {
  active: { v: "success", l: "Active" }, inactive: { v: "muted", l: "Inactive" }, on_hold: { v: "warning", l: "On Hold" },
};

export const allSuppliers: Supplier[] = [
  { id: 1, name: "Walton Distributor — Dhaka", contact: "Abdul Karim", phone: "01712 345678", altPhone: "01712 345679", email: "walton.dist@email.com", address: "35 Mirpur Road", city: "Dhaka", type: "Distributor", products: 126, totalPurchased: 1850000, totalPaid: 1600000, outstanding: 250000, lastPurchase: "4 Sep 2026", status: "active", notes: "Usually supplies Walton fans and switches. Payment terms: 30 days." },
  { id: 2, name: "Philips Bangladesh Ltd.", contact: "Rahman Ahmed", phone: "01812 456789", email: "philips@email.com", address: "12 Gulshan Ave", city: "Dhaka", type: "Distributor", products: 48, totalPurchased: 920000, totalPaid: 920000, outstanding: 0, lastPurchase: "28 Aug 2026", status: "active", notes: "Philips branded LED and lighting products." },
  { id: 3, name: "Vision Electronics Dist.", contact: "Mizanur Rahman", phone: "01911 567890", email: "", address: "78 Banani", city: "Dhaka", type: "Dealer", products: 78, totalPurchased: 680000, totalPaid: 360000, outstanding: 320000, lastPurchase: "1 Sep 2026", status: "active", notes: "" },
  { id: 4, name: "Havells Bangladesh", contact: "Tariq Islam", phone: "01611 678901", email: "havells@email.com", address: "Chittagong Road", city: "Dhaka", type: "Distributor", products: 36, totalPurchased: 450000, totalPaid: 450000, outstanding: 0, lastPurchase: "15 Aug 2026", status: "active", notes: "Cable and electrical components." },
  { id: 5, name: "Super Star Trading", contact: "Nurul Haque", phone: "01511 789012", email: "", address: "Old Town", city: "Dhaka", type: "Dealer", products: 62, totalPurchased: 380000, totalPaid: 280000, outstanding: 100000, lastPurchase: "20 Aug 2026", status: "active", notes: "" },
  { id: 6, name: "Butterfly Electric Co.", contact: "Kamal Ahmed", phone: "01712 890123", email: "", address: "Narayanganj", city: "Narayanganj", type: "Manufacturer", products: 44, totalPurchased: 210000, totalPaid: 210000, outstanding: 0, lastPurchase: "10 Aug 2026", status: "inactive", notes: "Manufacturer of sockets and fittings." },
];

export const supplierProducts = [
  { name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", lastPrice: 4300, lastDate: "4 Sep 2026", totalPurchased: 120 },
  { name: "Walton Table Fan 12\"", sku: "WAL-TF-12", lastPrice: 2100, lastDate: "28 Aug 2026", totalPurchased: 80 },
  { name: "Walton Switch 2 Gang", sku: "WAL-SW-2G", lastPrice: 140, lastDate: "4 Sep 2026", totalPurchased: 350 },
  { name: "Walton Socket 3 Pin", sku: "WAL-SOC-3P", lastPrice: 95, lastDate: "28 Aug 2026", totalPurchased: 280 },
];
export const supplierPurchaseHistory = [
  { id: "PO-2048", date: "4 Sep 2026", items: 24, total: 450000, paid: 400000, due: 50000, status: "partial" as const },
  { id: "PO-2031", date: "28 Aug 2026", items: 18, total: 280000, paid: 280000, due: 0, status: "paid" as const },
  { id: "PO-2019", date: "15 Aug 2026", items: 12, total: 320000, paid: 320000, due: 0, status: "paid" as const },
];
export const supplierPayments = [
  { date: "4 Sep 2026", ref: "PAY-0091", amount: 300000, method: "Bank", user: "MD. SELIM" },
  { date: "2 Sep 2026", ref: "PAY-0082", amount: 100000, method: "Cash", user: "MD. SELIM" },
  { date: "28 Aug 2026", ref: "PAY-0078", amount: 280000, method: "Bank", user: "Mahbub" },
];

export const supPurchaseStatusBadge: Record<string, { v: BadgeVariant; l: string }> = {
  paid: { v: "success", l: "Paid" }, partial: { v: "partial", l: "Partially Paid" }, unpaid: { v: "error", l: "Unpaid" },
};

export function SuppliersPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<"list" | "detail" | "form">("list");
  const [selected, setSelected] = useState<Supplier | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [formMode, setFormMode] = useState<"add" | "edit">("add");
  const [form, setForm] = useState({ name: "", contact: "", phone: "", altPhone: "", email: "", address: "", city: "", type: "Dealer", notes: "", status: "active" });

  const filtered = allSuppliers.filter(s => {
    const q = searchQ.toLowerCase();
    return !q || s.name.toLowerCase().includes(q) || s.contact.toLowerCase().includes(q) || s.phone.includes(q);
  });

  const openAdd = () => { setFormMode("add"); setForm({ name: "", contact: "", phone: "", altPhone: "", email: "", address: "", city: "", type: "Dealer", notes: "", status: "active" }); setView("form"); };
  const openEdit = (s: Supplier) => { setFormMode("edit"); setSelected(s); setForm({ name: s.name, contact: s.contact, phone: s.phone, altPhone: s.altPhone || "", email: s.email || "", address: s.address, city: s.city, type: s.type, notes: s.notes, status: s.status }); setView("form"); };
  const ff = (field: string) => (v: string) => setForm(f => ({ ...f, [field]: v }));

  if (view === "form") return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[800px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Suppliers</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">{formMode === "add" ? "Add Supplier" : "Edit Supplier"}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Supplier information</div>
              <Input label="Supplier / Company Name" value={form.name} onChange={e => ff("name")(e.target.value)} placeholder="e.g. Walton Distributor — Dhaka" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Contact Person" value={form.contact} onChange={e => ff("contact")(e.target.value)} placeholder="Full name" />
                <SelectField label="Supplier Type" value={form.type} onChange={ff("type")} options={["Dealer", "Distributor", "Manufacturer", "Other"].map(t => ({ value: t, label: t }))} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Phone" value={form.phone} onChange={e => ff("phone")(e.target.value)} placeholder="01712 345678" />
                <Input label="Alternative Phone" value={form.altPhone} onChange={e => ff("altPhone")(e.target.value)} placeholder="Optional" />
              </div>
              <Input label="Email" type="email" value={form.email} onChange={e => ff("email")(e.target.value)} placeholder="supplier@email.com" />
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Address</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Address" value={form.address} onChange={e => ff("address")(e.target.value)} placeholder="Street address" />
                <Input label="City" value={form.city} onChange={e => ff("city")(e.target.value)} placeholder="e.g. Dhaka" />
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Notes</div>
              <textarea value={form.notes} onChange={e => ff("notes")(e.target.value)} rows={3} placeholder="Internal notes about this supplier…" className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] placeholder:text-[var(--muted-foreground)] resize-none focus:outline-none focus:border-[var(--foreground)]" />
            </div>
          </div>
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Status</div>
              <SelectField value={form.status} onChange={ff("status")} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }, { value: "on_hold", label: "On Hold" }]} />
            </div>
            <div className="space-y-2">
              <Btn variant="primary" className="w-full" onClick={() => setView("list")} iconLeft={<Icon d={icons.check} size={14} />}>{formMode === "add" ? "Add Supplier" : "Save Changes"}</Btn>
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
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Suppliers</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">{selected.name}</span>
          <Badge variant={supplierStatusMap[selected.status].v} dot>{supplierStatusMap[selected.status].l}</Badge>
          <div className="flex-1" />
          {selected.outstanding > 0 && <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => setPaymentOpen(true)}>Record Payment</Btn>}
          <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.sliders} size={13} />} onClick={() => openEdit(selected)}>Edit</Btn>
          <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => onNavigate("purchases")}>New Purchase</Btn>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            {/* Financial summary */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Financial summary</div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-center">
                {[{ label: "Total Purchases", value: fmt(selected.totalPurchased) }, { label: "Paid", value: fmt(selected.totalPaid) }, { label: "Outstanding", value: fmt(selected.outstanding), warn: selected.outstanding > 0 }, { label: "Last Purchase", value: selected.lastPurchase }].map(f => (
                  <div key={f.label} className="border border-[var(--border)] rounded-lg p-3">
                    <div className="text-[11px] text-[var(--muted-foreground)] mb-1">{f.label}</div>
                    <div className={`text-[14px] font-bold ${f.warn ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{f.value}</div>
                  </div>
                ))}
              </div>
            </div>
            {/* Products */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex justify-between items-center"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Products supplied</div><span className="text-[12px] text-[var(--muted-foreground)]">{selected.products} products</span></div>
              <table className="w-full text-[13px]"><thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Product", "SKU", "Last Price", "Last Date", "Total Purchased"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Last Price", "Total Purchased"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                <tbody>{supplierProducts.map((p, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors"><td className="px-4 py-3 font-medium text-[var(--foreground)]">{p.name}</td><td className="px-4 py-3 font-mono text-[11px] text-[var(--muted-foreground)]">{p.sku}</td><td className="px-4 py-3 text-right text-[var(--foreground)]">{fmt(p.lastPrice)}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.lastDate}</td><td className="px-4 py-3 text-right text-[var(--muted-foreground)]">{p.totalPurchased} units</td></tr>)}</tbody>
              </table>
            </div>
            {/* Purchase history */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex justify-between"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Purchase history</div><button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]" onClick={() => onNavigate("purchases")}>View all →</button></div>
              <table className="w-full text-[13px]"><thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Purchase", "Date", "Items", "Total", "Paid", "Due", "Status"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Total", "Paid", "Due"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                <tbody>{supplierPurchaseHistory.map((p, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors cursor-pointer" onClick={() => onNavigate("purchases")}><td className="px-4 py-3 font-mono text-[12px] text-[var(--foreground)]">{p.id}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.date}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.items} items</td><td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(p.total)}</td><td className="px-4 py-3 text-right text-[var(--success)]">{fmt(p.paid)}</td><td className="px-4 py-3 text-right">{p.due > 0 ? <span className="text-[var(--warning)] font-medium">{fmt(p.due)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td><td className="px-4 py-3"><Badge variant={supPurchaseStatusBadge[p.status].v} dot>{supPurchaseStatusBadge[p.status].l}</Badge></td></tr>)}</tbody>
              </table>
            </div>
          </div>
          {/* Right panel */}
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Contact information</div>
              <div className="space-y-2.5 text-[13px]">
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Contact person</div><div className="font-medium text-[var(--foreground)]">{selected.contact}</div></div>
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Phone</div><div className="font-medium text-[var(--foreground)]">{selected.phone}</div></div>
                {selected.altPhone && <div><div className="text-[11px] text-[var(--muted-foreground)]">Alternative</div><div className="text-[var(--foreground)]">{selected.altPhone}</div></div>}
                {selected.email && <div><div className="text-[11px] text-[var(--muted-foreground)]">Email</div><div className="text-[var(--foreground)]">{selected.email}</div></div>}
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Address</div><div className="text-[var(--foreground)]">{selected.address}, {selected.city}</div></div>
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Type</div><div className="text-[var(--foreground)]">{selected.type}</div></div>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Payment history</div>
              <div className="space-y-2">
                {supplierPayments.map((p, i) => <div key={i} className="flex items-center justify-between py-2 border-b border-[var(--border)] last:border-b-0">
                  <div><div className="text-[12px] font-medium text-[var(--foreground)]">{p.method} · {p.ref}</div><div className="text-[11px] text-[var(--muted-foreground)]">{p.date} · {p.user}</div></div>
                  <span className="text-[13px] font-semibold text-[var(--foreground)]">{fmt(p.amount)}</span>
                </div>)}
              </div>
            </div>
            {selected.notes && <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">Notes</div>
              <p className="text-[13px] text-[var(--muted-foreground)] leading-relaxed">{selected.notes}</p>
            </div>}
          </div>
        </div>
      </div>
      <PaymentModal open={paymentOpen} onClose={() => setPaymentOpen(false)} title={`Record payment — ${selected.name}`} outstanding={selected.outstanding} />
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        <PageHeader title="Suppliers" subtitle="Manage dealers, distributors and supplier relationships." actions={<><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openAdd}>Add Supplier</Btn></>} />
        <KpiRow cards={[{ label: "Total Suppliers", value: "48" }, { label: "Active", value: "42" }, { label: "Outstanding Payables", value: "৳ 27,10,000", warn: true }, { label: "Purchases This Month", value: "৳ 48,50,000" }]} />
        <FilterBar>
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search by name, phone or company…" iconLeft={<Icon d={icons.search} size={13} />} className="w-72" />
          <DropFilter label="Status" /><DropFilter label="Type" /><DropFilter label="Outstanding Balance" />
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> suppliers</span>
        </FilterBar>
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.suppliers} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No suppliers yet</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">Add your first dealer or supplier to start tracking purchases.</div>
            <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openAdd}>Add Supplier</Btn>
          </div>
        ) : (
          <TableWrap
            head={[{ label: "Supplier" }, { label: "Contact" }, { label: "Phone" }, { label: "Products", right: true }, { label: "Purchases", right: true }, { label: "Paid", right: true }, { label: "Outstanding", right: true }, { label: "Last Purchase" }, { label: "Status" }, { label: "" }]}
            footer={<><span className="text-[12px] text-[var(--muted-foreground)]">{filtered.length} suppliers</span><Pagination total={filtered.length} /></>}
          >
            {filtered.map(s => (
              <tr key={s.id} onClick={() => { setSelected(s); setView("detail"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3"><div className="h-8 w-8 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[10px] font-bold text-[var(--muted-foreground)] shrink-0">{s.name.slice(0, 2).toUpperCase()}</div><div className="font-semibold text-[var(--foreground)] truncate max-w-[160px]">{s.name}</div></div>
                </td>
                <td className="px-4 py-3 text-[var(--muted-foreground)]">{s.contact}</td>
                <td className="px-4 py-3 font-mono text-[12px] text-[var(--muted-foreground)]">{s.phone}</td>
                <td className="px-4 py-3 text-right text-[var(--muted-foreground)]">{s.products}</td>
                <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(s.totalPurchased)}</td>
                <td className="px-4 py-3 text-right text-[var(--success)]">{fmt(s.totalPaid)}</td>
                <td className="px-4 py-3 text-right">{s.outstanding > 0 ? <span className="text-[var(--warning)] font-semibold">{fmt(s.outstanding)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap">{s.lastPurchase}</td>
                <td className="px-4 py-3"><Badge variant={supplierStatusMap[s.status].v} dot>{supplierStatusMap[s.status].l}</Badge></td>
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
// PROMPT 10 — PURCHASES / PROCUREMENT MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

