import { Badge, BadgeVariant, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { DropFilter, FilterBar, FilterChip, KpiRow, PageHeader, Pagination, PaymentModal, SelectField, TableWrap } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export type ExpenseStatus = "paid" | "unpaid" | "partial";
export interface Expense {
  id: string; title: string; category: string; payee: string; amount: number;
  paid: number; payMethod: string; date: string; reference: string; status: ExpenseStatus;
  recordedBy: string; notes?: string; store: string;
}

export const expenseStatusMap: Record<ExpenseStatus, { v: BadgeVariant; l: string }> = {
  paid: { v: "success", l: "Paid" }, unpaid: { v: "error", l: "Unpaid" }, partial: { v: "partial", l: "Partially Paid" },
};

export const expenseCategories = ["Rent","Utilities","Salaries","Delivery","Transport","Maintenance","Packaging","Marketing","Internet","Office","Other"];

export const allExpenses: Expense[] = [
  { id: "EXP-00991", title: "Shop Rent", category: "Rent", payee: "Building Owner", amount: 80000, paid: 80000, payMethod: "Bank", date: "1 Sep 2026", reference: "RENT-SEP-2026", status: "paid", recordedBy: "MD. SELIM", store: "Main Store" },
  { id: "EXP-00990", title: "Electricity Bill", category: "Utilities", payee: "DESCO", amount: 18500, paid: 18500, payMethod: "bKash", date: "2 Sep 2026", reference: "DESCO-SEP-2026", status: "paid", recordedBy: "MD. SELIM", store: "Main Store" },
  { id: "EXP-00989", title: "Delivery Fuel", category: "Delivery", payee: "Rahim", amount: 4800, paid: 4800, payMethod: "Cash", date: "4 Sep 2026", reference: "", status: "paid", recordedBy: "Mahbub", store: "Main Store" },
  { id: "EXP-00988", title: "Internet Bill", category: "Internet", payee: "Banglalink Business", amount: 3500, paid: 3500, payMethod: "bKash", date: "3 Sep 2026", reference: "BL-SEP-2026", status: "paid", recordedBy: "MD. SELIM", store: "Main Store" },
  { id: "EXP-00987", title: "Office Supplies", category: "Office", payee: "Stationery Shop", amount: 3200, paid: 1500, payMethod: "Cash", date: "2 Sep 2026", reference: "", status: "partial", recordedBy: "Mahbub", store: "Main Store", notes: "Remaining ৳1,700 to be paid next week." },
  { id: "EXP-00986", title: "Security Guard Salary", category: "Salaries", payee: "Jamal Uddin", amount: 12000, paid: 0, payMethod: "", date: "1 Sep 2026", reference: "", status: "unpaid", recordedBy: "MD. SELIM", store: "Main Store" },
  { id: "EXP-00985", title: "Packaging Materials", category: "Packaging", payee: "Pak World", amount: 8500, paid: 8500, payMethod: "Cash", date: "28 Aug 2026", reference: "PAK-082026", status: "paid", recordedBy: "Mahbub", store: "Main Store" },
];

export type ExpenseView = "list" | "detail" | "form";

export function ExpensesPage({ onNavigate: _ }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<ExpenseView>("list");
  const [selected, setSelected] = useState<Expense | null>(null);
  const [formMode, setFormMode] = useState<"add" | "edit">("add");
  const [removeOpen, setRemoveOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Expense | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Cash");
  const [searchQ, setSearchQ] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterCat, setFilterCat] = useState("All");
  const [form, setForm] = useState({ title: "", category: "Utilities", payee: "", amount: "", payMethod: "Cash", date: "2026-09-04", reference: "", notes: "", store: "Main Store" });

  const ff = (f: string) => (v: string) => setForm(p => ({ ...p, [f]: v }));
  const filtered = allExpenses.filter(e => {
    const q = searchQ.toLowerCase();
    const mQ = !q || e.title.toLowerCase().includes(q) || e.category.toLowerCase().includes(q) || e.payee.toLowerCase().includes(q) || e.reference.toLowerCase().includes(q);
    const mS = filterStatus === "All" || e.status === filterStatus.toLowerCase();
    const mC = filterCat === "All" || e.category === filterCat;
    return mQ && mS && mC;
  });

  const openAdd = () => { setFormMode("add"); setForm({ title: "", category: "Utilities", payee: "", amount: "", payMethod: "Cash", date: "2026-09-04", reference: "", notes: "", store: "Main Store" }); setView("form"); };
  const openEdit = (e: Expense) => { setFormMode("edit"); setSelected(e); setForm({ title: e.title, category: e.category, payee: e.payee, amount: String(e.amount), payMethod: e.payMethod || "Cash", date: e.date, reference: e.reference, notes: e.notes || "", store: e.store }); setView("form"); };
  const openPay = (e: Expense) => { setPayTarget(e); setPayAmount(""); setPayMethod("Cash"); setPayOpen(true); };

  if (view === "form") return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[800px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView(selected ? "detail" : "list")}>{selected ? "Expense" : "Expenses"}</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">{formMode === "add" ? "Add Expense" : "Edit Expense"}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Expense details</div>
              <Input label="Expense title" value={form.title} onChange={e => ff("title")(e.target.value)} placeholder="e.g. Electricity Bill" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <SelectField label="Category" value={form.category} onChange={ff("category")} options={expenseCategories.map(c => ({ value: c, label: c }))} />
                <Input label="Payee" value={form.payee} onChange={e => ff("payee")(e.target.value)} placeholder="e.g. DESCO" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Amount (৳)" type="number" value={form.amount} onChange={e => ff("amount")(e.target.value)} placeholder="0" />
                <Input label="Expense date" type="date" value={form.date} onChange={e => ff("date")(e.target.value)} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Reference" value={form.reference} onChange={e => ff("reference")(e.target.value)} placeholder="e.g. DESCO-SEP-2026" />
                <SelectField label="Store" value={form.store} onChange={ff("store")} options={[{ value: "Main Store", label: "Main Store" }]} />
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Notes</div>
              <textarea value={form.notes} onChange={e => ff("notes")(e.target.value)} rows={2} placeholder="Optional notes…" className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] placeholder:text-[var(--muted-foreground)] resize-none focus:outline-none focus:border-[var(--foreground)]" />
            </div>
          </div>
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Payment method</div>
              <div className="flex flex-wrap gap-1.5">{["Cash","Bank","bKash","Nagad","Other"].map(m => <button key={m} onClick={() => ff("payMethod")(m)} className={`px-2.5 py-1.5 rounded-lg border text-[12px] transition-all ${form.payMethod === m ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{m}</button>)}</div>
            </div>
            <div className="space-y-2">
              <Btn variant="primary" className="w-full" onClick={() => setView("list")} iconLeft={<Icon d={icons.check} size={14} />}>Save Expense</Btn>
              <Btn variant="secondary" className="w-full" onClick={() => setView(selected ? "detail" : "list")}>Cancel</Btn>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--secondary)] p-4 text-[12px] text-[var(--muted-foreground)]">Expenses track operating costs only. Products purchased for resale are recorded under Purchases.</div>
          </div>
        </div>
      </div>
    </div>
  );

  if (view === "detail" && selected) {
    const outstanding = selected.amount - selected.paid;
    return (
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-6 max-w-[800px] mx-auto">
          <div className="flex items-center gap-3 mb-6">
            <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Expenses</Btn>
            <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
            <span className="text-[13px] font-medium text-[var(--foreground)] truncate">{selected.title}</span>
            <Badge variant={expenseStatusMap[selected.status].v} dot>{expenseStatusMap[selected.status].l}</Badge>
            <div className="flex-1" />
            {outstanding > 0 && <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => openPay(selected)}>Record Payment</Btn>}
            <Btn variant="secondary" size="sm" onClick={() => openEdit(selected)}>Edit</Btn>
            <Btn variant="ghost" size="sm" onClick={() => setRemoveOpen(true)}>Remove</Btn>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 space-y-5">
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Expense information</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 text-[13px]">
                  {[{ label: "Title", value: selected.title }, { label: "Category", value: selected.category }, { label: "Payee", value: selected.payee }, { label: "Date", value: selected.date }, { label: "Payment method", value: selected.payMethod || "—" }, { label: "Reference", value: selected.reference || "—" }, { label: "Recorded by", value: selected.recordedBy }, { label: "Store", value: selected.store }].map(f => (
                    <div key={f.label}><div className="text-[11px] text-[var(--muted-foreground)] mb-0.5">{f.label}</div><div className="font-medium text-[var(--foreground)]">{f.value}</div></div>
                  ))}
                </div>
                {selected.notes && <div className="mt-4 pt-4 border-t border-[var(--border)]"><div className="text-[11px] text-[var(--muted-foreground)] mb-1">Notes</div><p className="text-[13px] text-[var(--muted-foreground)] leading-relaxed">{selected.notes}</p></div>}
              </div>
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Payment summary</div>
                <div className="space-y-2 text-[13px]">
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Total amount</span><span className="font-bold text-[var(--foreground)]">{fmt(selected.amount)}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Paid</span><span className="text-[var(--success)] font-semibold">{fmt(selected.paid)}</span></div>
                  {outstanding > 0 && <div className="flex justify-between border-t border-[var(--border)] pt-2"><span className="text-[var(--warning)]">Outstanding</span><span className="text-[var(--warning)] font-bold">{fmt(outstanding)}</span></div>}
                </div>
                {outstanding > 0 && <Btn variant="primary" size="sm" className="w-full mt-4" onClick={() => openPay(selected)}>Record Payment</Btn>}
              </div>
            </div>
            <div className="space-y-4">
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4 text-center">
                <div className="text-[11px] text-[var(--muted-foreground)] mb-1">{selected.category}</div>
                <div className="text-[28px] font-bold text-[var(--foreground)]">{fmt(selected.amount)}</div>
                <div className="mt-2"><Badge variant={expenseStatusMap[selected.status].v} dot>{expenseStatusMap[selected.status].l}</Badge></div>
              </div>
            </div>
          </div>
        </div>
        <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} title={`Record payment — ${selected.title}`} outstanding={outstanding} />
        <Modal open={removeOpen} onClose={() => setRemoveOpen(false)} title="Remove expense?" size="sm">
          <p className="text-[13px] text-[var(--muted-foreground)] mb-5">This expense record will no longer be included in expense totals.</p>
          <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setRemoveOpen(false)}>Cancel</Btn><Btn variant="destructive" onClick={() => { setRemoveOpen(false); setView("list"); }}>Remove Expense</Btn></div>
        </Modal>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        <PageHeader title="Expenses" subtitle="Track operating costs and business expenses." actions={<><Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.arrowDown} size={13} />}>Export</Btn><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openAdd}>Add Expense</Btn></>} />
        <KpiRow cards={[{ label: "This Month", value: "৳ 2,48,500" }, { label: "Today", value: "৳ 12,800" }, { label: "Unpaid", value: "৳ 35,000", warn: true }, { label: "Largest Category", value: "Rent" }]} />
        <FilterBar>
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search by description, category or reference…" iconLeft={<Icon d={icons.search} size={13} />} className="w-72" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["All","Paid","Unpaid","Partially Paid"].map(f => <FilterChip key={f} label={f} active={filterStatus === f} onClick={() => setFilterStatus(f)} />)}
          </div>
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            <span className="px-2 text-[11px] text-[var(--muted-foreground)]">Category:</span>
            <FilterChip label="All" active={filterCat === "All"} onClick={() => setFilterCat("All")} />
            {["Rent","Utilities","Salaries","Delivery","Office"].map(c => <FilterChip key={c} label={c} active={filterCat === c} onClick={() => setFilterCat(c)} />)}
          </div>
          <DropFilter label="Date" /><DropFilter label="Payment" />
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> expenses</span>
        </FilterBar>
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.expenses} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No expenses recorded</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">Add an expense to start tracking business operating costs.</div>
            <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openAdd}>Add Expense</Btn>
          </div>
        ) : (
          <TableWrap
            head={[{ label: "Expense" }, { label: "Category" }, { label: "Payee" }, { label: "Amount", right: true }, { label: "Paid", right: true }, { label: "Payment" }, { label: "Status" }, { label: "Date" }, { label: "Recorded by" }, { label: "" }]}
            footer={<><span className="text-[12px] text-[var(--muted-foreground)]">{filtered.length} expenses</span><Pagination total={filtered.length} /></>}
          >
            {filtered.map(e => (
              <tr key={e.id} onClick={() => { setSelected(e); setView("detail"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                <td className="px-4 py-3"><div className="font-medium text-[var(--foreground)]">{e.title}</div><div className="font-mono text-[10px] text-[var(--muted-foreground)]">{e.id}</div></td>
                <td className="px-4 py-3"><Badge variant="default">{e.category}</Badge></td>
                <td className="px-4 py-3 text-[var(--muted-foreground)]">{e.payee}</td>
                <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(e.amount)}</td>
                <td className="px-4 py-3 text-right text-[var(--success)]">{e.paid > 0 ? fmt(e.paid) : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                <td className="px-4 py-3 text-[var(--muted-foreground)] text-[12px]">{e.payMethod || "—"}</td>
                <td className="px-4 py-3"><Badge variant={expenseStatusMap[e.status].v} dot>{expenseStatusMap[e.status].l}</Badge></td>
                <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap text-[12px]">{e.date}</td>
                <td className="px-4 py-3 text-[var(--muted-foreground)] text-[12px]">{e.recordedBy}</td>
                <td className="px-4 py-3" onClick={ev => ev.stopPropagation()}><button className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"><Icon d={icons.moreVertical} size={15} /></button></td>
              </tr>
            ))}
          </TableWrap>
        )}
      </div>
      <PaymentModal open={payOpen && !selected} onClose={() => setPayOpen(false)} title={payTarget ? `Record payment — ${payTarget.title}` : "Record payment"} outstanding={payTarget ? payTarget.amount - payTarget.paid : 0} />
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 17 — FINANCE MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

