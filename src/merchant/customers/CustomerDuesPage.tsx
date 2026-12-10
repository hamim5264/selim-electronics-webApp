import { Badge, BadgeVariant, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { CustomerType } from "./CustomersPage";
import { DropFilter, FilterBar, FilterChip, KpiRow, PageHeader, Pagination, TableWrap } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export type DueStatus = "outstanding" | "paid" | "overdue";
export interface CustomerDue { id: number; customerId: string; name: string; phone: string; type: CustomerType; totalPurchases: number; totalPaid: number; outstanding: number; lastPayment: string; dueStatus: DueStatus; }

export const dueStatusMap: Record<DueStatus, { v: BadgeVariant; l: string }> = {
  outstanding: { v: "warning", l: "Outstanding" }, paid: { v: "success", l: "Paid" }, overdue: { v: "error", l: "Overdue" },
};

export const customerDues: CustomerDue[] = [
  { id: 1, customerId: "CUS-002841", name: "Rahim Electronics", phone: "01712 345678", type: "Business", totalPurchases: 1850000, totalPaid: 1837700, outstanding: 12300, lastPayment: "4 Sep 2026", dueStatus: "outstanding" },
  { id: 2, customerId: "CUS-002839", name: "City Electric House", phone: "01912 567890", type: "Business", totalPurchases: 720000, totalPaid: 691500, outstanding: 28500, lastPayment: "1 Sep 2026", dueStatus: "overdue" },
  { id: 3, customerId: "CUS-002840", name: "Nusrat Jahan", phone: "01812 456789", type: "Regular", totalPurchases: 48500, totalPaid: 48500, outstanding: 0, lastPayment: "3 Sep 2026", dueStatus: "paid" },
  { id: 4, customerId: "CUS-002835", name: "Al-Amin Hardware", phone: "01711 234567", type: "Business", totalPurchases: 285000, totalPaid: 248000, outstanding: 37000, lastPayment: "25 Aug 2026", dueStatus: "overdue" },
  { id: 5, customerId: "CUS-002820", name: "Farid Traders", phone: "01612 345678", type: "Business", totalPurchases: 420000, totalPaid: 405800, outstanding: 14200, lastPayment: "28 Aug 2026", dueStatus: "outstanding" },
];

export const custStatement = [
  { date: "29 Aug 2026", ref: "SE-20420", type: "Sale", debit: 12300, credit: 0, balance: 12300 },
  { date: "4 Sep 2026", ref: "PAY-C-0081", type: "Payment", debit: 0, credit: 5000, balance: 7300 },
  { date: "4 Sep 2026", ref: "SE-20483", type: "Sale", debit: 8450, credit: 0, balance: 15750 },
  { date: "4 Sep 2026", ref: "PAY-C-0082", type: "Payment", debit: 0, credit: 3450, balance: 12300 },
];

export const custDuePayments = [
  { date: "4 Sep 2026", ref: "PAY-C-0081", amount: 5000, method: "Cash", recordedBy: "MD. SELIM" },
  { date: "4 Sep 2026", ref: "PAY-C-0082", amount: 3450, method: "bKash", recordedBy: "Mahbub" },
];

export function CustomerDuesPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<"list" | "statement">("list");
  const [selected, setSelected] = useState<CustomerDue | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<CustomerDue | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Cash");
  const [payRef, setPayRef] = useState("");
  const [paySuccess, setPaySuccess] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");

  const filtered = customerDues.filter(c => {
    const q = searchQ.toLowerCase();
    const mQ = !q || c.name.toLowerCase().includes(q) || c.phone.includes(q) || c.customerId.toLowerCase().includes(q);
    const mS = filterStatus === "All" || c.dueStatus === filterStatus.toLowerCase();
    return mQ && mS;
  });

  const openPay = (c: CustomerDue) => { setPayTarget(c); setPayAmount(""); setPayRef(""); setPayMethod("Cash"); setPaySuccess(false); setPayOpen(true); };
  const payAmtNum = Number(payAmount) || 0;
  const payExceeds = payTarget ? payAmtNum > payTarget.outstanding : false;
  const remaining = payTarget ? payTarget.outstanding - payAmtNum : 0;

  if (view === "statement" && selected) return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1000px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Customer Dues</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">{selected.name}</span>
          <Badge variant={dueStatusMap[selected.dueStatus].v} dot>{dueStatusMap[selected.dueStatus].l}</Badge>
          <div className="flex-1" />
          {selected.outstanding > 0 && <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => openPay(selected)}>Record Payment</Btn>}
          <Btn variant="secondary" size="sm" onClick={() => onNavigate("customers")}>View Customer</Btn>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            {/* Summary */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Account summary</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
                {[{ label: "Total Purchases", value: fmt(selected.totalPurchases) }, { label: "Total Paid", value: fmt(selected.totalPaid) }, { label: "Outstanding Due", value: fmt(selected.outstanding), warn: selected.outstanding > 0 }].map(f => (
                  <div key={f.label} className="border border-[var(--border)] rounded-lg p-4">
                    <div className="text-[11px] text-[var(--muted-foreground)] mb-1">{f.label}</div>
                    <div className={`text-[16px] font-bold ${f.warn ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{f.value}</div>
                  </div>
                ))}
              </div>
            </div>
            {/* Statement */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex justify-between items-center">
                <div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Customer statement</div>
                <button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">Export</button>
              </div>
              <table className="w-full text-[13px]">
                <thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">
                  {["Date","Reference","Type","Debit","Credit","Balance"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Debit","Credit","Balance"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {custStatement.map((row, i) => (
                    <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors">
                      <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap">{row.date}</td>
                      <td className="px-4 py-3"><button className="font-mono text-[12px] text-[var(--foreground)] hover:underline" onClick={() => onNavigate(row.type === "Sale" ? "sales" : "customers")}>{row.ref}</button></td>
                      <td className="px-4 py-3"><Badge variant={row.type === "Sale" ? "default" : "success"}>{row.type}</Badge></td>
                      <td className="px-4 py-3 text-right">{row.debit > 0 ? <span className="text-[var(--foreground)] font-medium">{fmt(row.debit)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                      <td className="px-4 py-3 text-right">{row.credit > 0 ? <span className="text-[var(--success)] font-medium">{fmt(row.credit)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(row.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-[var(--border)] px-5 py-3 bg-[var(--secondary)] flex justify-end">
                <div className="flex items-center gap-8 text-[13px]">
                  <div className="text-[var(--muted-foreground)]">Total sales: <span className="font-semibold text-[var(--foreground)]">{fmt(custStatement.reduce((s, r) => s + r.debit, 0))}</span></div>
                  <div className="text-[var(--muted-foreground)]">Total received: <span className="font-semibold text-[var(--success)]">{fmt(custStatement.reduce((s, r) => s + r.credit, 0))}</span></div>
                  <div className="text-[var(--muted-foreground)]">Current due: <span className={`font-bold ${selected.outstanding > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"}`}>{fmt(selected.outstanding)}</span></div>
                </div>
              </div>
            </div>
            {/* Payment history */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)]"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Payment history</div></div>
              <table className="w-full text-[13px]"><thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Date","Reference","Amount","Method","Recorded by"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${h === "Amount" ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                <tbody>{custDuePayments.map((p, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors"><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.date}</td><td className="px-4 py-3 font-mono text-[12px] text-[var(--foreground)]">{p.ref}</td><td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(p.amount)}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.method}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.recordedBy}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
          {/* Right panel */}
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Customer</div>
              <div className="space-y-2 text-[13px]">
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Customer ID</div><div className="font-mono font-medium text-[var(--foreground)]">{selected.customerId}</div></div>
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Phone</div><div className="font-medium text-[var(--foreground)]">{selected.phone}</div></div>
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Type</div><div className="text-[var(--foreground)]">{selected.type}</div></div>
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Last payment</div><div className="text-[var(--foreground)]">{selected.lastPayment}</div></div>
              </div>
            </div>
            {selected.dueStatus === "overdue" && (
              <div className="border border-[var(--warning-border)] bg-[var(--warning-bg)] rounded-xl p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--warning)] mb-2">Overdue</div>
                <div className="text-[13px] text-[var(--foreground)]">Outstanding: <span className="font-bold">{fmt(selected.outstanding)}</span></div>
                <div className="text-[12px] text-[var(--muted-foreground)] mt-1">Due date: 31 Aug 2026</div>
              </div>
            )}
            {selected.outstanding > 0 && <Btn variant="primary" className="w-full" onClick={() => openPay(selected)}>Record Payment</Btn>}
          </div>
        </div>
      </div>
      {/* Payment modal */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={paySuccess ? "Payment recorded" : "Record customer payment"} size="sm">
        {paySuccess && payTarget ? (
          <div className="text-center py-4">
            <div className="h-12 w-12 rounded-full bg-[var(--success-bg)] border border-[var(--success-border)] flex items-center justify-center mx-auto mb-4"><Icon d={icons.checkCircle} size={22} /></div>
            <div className="text-[15px] font-semibold text-[var(--foreground)] mb-1">Payment recorded</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">{payTarget.name}</div>
            <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 text-[13px] mb-5">
              <div className="flex justify-between mb-1"><span className="text-[var(--muted-foreground)]">Received</span><span className="font-bold text-[var(--foreground)]">{fmt(payAmtNum)}</span></div>
              <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Remaining due</span><span className={`font-bold ${remaining > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"}`}>{remaining > 0 ? fmt(remaining) : "Settled"}</span></div>
            </div>
            <div className="flex gap-2"><Btn variant="secondary" className="flex-1" onClick={() => { setPayOpen(false); }}>View Statement</Btn><Btn variant="primary" className="flex-1" onClick={() => setPayOpen(false)}>Done</Btn></div>
          </div>
        ) : payTarget ? (
          <>
            <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 mb-4 flex justify-between">
              <div><div className="text-[13px] font-medium text-[var(--foreground)]">{payTarget.name}</div><div className="font-mono text-[11px] text-[var(--muted-foreground)]">{payTarget.customerId}</div></div>
              <div className="text-right"><div className="text-[11px] text-[var(--muted-foreground)]">Outstanding due</div><div className="text-[16px] font-bold text-[var(--warning)]">{fmt(payTarget.outstanding)}</div></div>
            </div>
            <div className="space-y-3">
              <Input label="Payment amount (৳)" type="number" value={payAmount} onChange={e => setPayAmount(e.target.value)} placeholder="0" error={payExceeds ? "Payment exceeds outstanding due." : undefined} />
              <div><div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Payment method</div><div className="flex flex-wrap gap-1.5">{["Cash","Bank","bKash","Nagad","Other"].map(m => <button key={m} onClick={() => setPayMethod(m)} className={`px-3 py-1.5 rounded-lg border text-[12px] transition-all ${payMethod === m ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{m}</button>)}</div></div>
              <Input label="Reference" value={payRef} onChange={e => setPayRef(e.target.value)} placeholder="e.g. PAY-C-0083" />
            </div>
            {payAmount && !payExceeds && <div className="mt-3 bg-[var(--secondary)] border border-[var(--border)] rounded-lg px-4 py-3 flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Remaining after payment</span><span className={`font-bold ${remaining > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"}`}>{remaining > 0 ? fmt(remaining) : "Settled"}</span></div>}
            <div className="flex gap-2 justify-end mt-5"><Btn variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Btn><Btn variant="primary" disabled={!payAmount || payExceeds} onClick={() => setPaySuccess(true)}>Record Payment</Btn></div>
          </>
        ) : null}
      </Modal>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        <PageHeader title="Customer Dues" subtitle="Track outstanding customer balances and collections." actions={<><Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.arrowDown} size={13} />}>Export</Btn><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => customerDues[0].outstanding > 0 && openPay(customerDues[0])}>Record Payment</Btn></>} />
        <KpiRow cards={[{ label: "Total Outstanding", value: "৳ 34,10,200", warn: true }, { label: "Due Customers", value: "184", warn: true }, { label: "Collected This Month", value: "৳ 12,80,000" }, { label: "Overdue", value: "৳ 4,20,000", err: true }]} />
        <FilterBar>
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search customers…" iconLeft={<Icon d={icons.search} size={13} />} className="w-64" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["All","Outstanding","Paid","Overdue"].map(f => <FilterChip key={f} label={f} active={filterStatus === f} onClick={() => setFilterStatus(f)} />)}
          </div>
          <DropFilter label="Customer Type" /><DropFilter label="Due Date" />
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> customers</span>
        </FilterBar>
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--success)]"><Icon d={icons.checkCircle} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No outstanding customer dues</div>
            <div className="text-[13px] text-[var(--muted-foreground)]">All customer balances are currently settled.</div>
          </div>
        ) : (
          <TableWrap
            head={[{ label: "Customer" }, { label: "Total Purchases", right: true }, { label: "Paid", right: true }, { label: "Outstanding", right: true }, { label: "Last Payment" }, { label: "Status" }, { label: "" }]}
            footer={<><span className="text-[12px] text-[var(--muted-foreground)]">{filtered.length} customers with balances</span><Pagination total={184} /></>}
          >
            {filtered.map(c => (
              <tr key={c.id} onClick={() => { setSelected(c); setView("statement"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3"><div className="h-8 w-8 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[10px] font-bold text-[var(--muted-foreground)] shrink-0">{c.name.slice(0,2).toUpperCase()}</div><div><div className="font-semibold text-[var(--foreground)]">{c.name}</div><div className="font-mono text-[10px] text-[var(--muted-foreground)]">{c.customerId} · {c.phone}</div></div></div>
                </td>
                <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(c.totalPurchases)}</td>
                <td className="px-4 py-3 text-right text-[var(--success)]">{fmt(c.totalPaid)}</td>
                <td className="px-4 py-3 text-right">{c.outstanding > 0 ? <span className={`font-bold ${c.dueStatus === "overdue" ? "text-[var(--error)]" : "text-[var(--warning)]"}`}>{fmt(c.outstanding)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap">{c.lastPayment}</td>
                <td className="px-4 py-3"><Badge variant={dueStatusMap[c.dueStatus].v} dot>{dueStatusMap[c.dueStatus].l}</Badge></td>
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                  {c.outstanding > 0 && <button onClick={() => openPay(c)} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors whitespace-nowrap">Collect →</button>}
                </td>
              </tr>
            ))}
          </TableWrap>
        )}
      </div>
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={paySuccess ? "Payment recorded" : "Record customer payment"} size="sm">
        {paySuccess && payTarget ? (
          <div className="text-center py-4">
            <div className="h-12 w-12 rounded-full bg-[var(--success-bg)] border border-[var(--success-border)] flex items-center justify-center mx-auto mb-4"><Icon d={icons.checkCircle} size={22} /></div>
            <div className="text-[15px] font-semibold text-[var(--foreground)] mb-1">Payment recorded</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">{payTarget.name}</div>
            <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 text-[13px] mb-5">
              <div className="flex justify-between mb-1"><span className="text-[var(--muted-foreground)]">Received</span><span className="font-bold text-[var(--foreground)]">{fmt(payAmtNum)}</span></div>
              <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Remaining due</span><span className={`font-bold ${remaining > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"}`}>{remaining > 0 ? fmt(remaining) : "Settled"}</span></div>
            </div>
            <div className="flex gap-2"><Btn variant="secondary" className="flex-1" onClick={() => { setPayOpen(false); setSelected(customerDues.find(x => x.id === payTarget.id) || null); setView("statement"); }}>View Statement</Btn><Btn variant="primary" className="flex-1" onClick={() => setPayOpen(false)}>Done</Btn></div>
          </div>
        ) : payTarget ? (
          <>
            <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 mb-4 flex justify-between">
              <div><div className="text-[13px] font-medium text-[var(--foreground)]">{payTarget.name}</div><div className="font-mono text-[11px] text-[var(--muted-foreground)]">{payTarget.customerId}</div></div>
              <div className="text-right"><div className="text-[11px] text-[var(--muted-foreground)]">Outstanding due</div><div className="text-[16px] font-bold text-[var(--warning)]">{fmt(payTarget.outstanding)}</div></div>
            </div>
            <div className="space-y-3">
              <Input label="Payment amount (৳)" type="number" value={payAmount} onChange={e => setPayAmount(e.target.value)} placeholder="0" error={payExceeds ? "Payment exceeds outstanding due." : undefined} />
              <div><div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Payment method</div><div className="flex flex-wrap gap-1.5">{["Cash","Bank","bKash","Nagad","Other"].map(m => <button key={m} onClick={() => setPayMethod(m)} className={`px-3 py-1.5 rounded-lg border text-[12px] transition-all ${payMethod === m ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{m}</button>)}</div></div>
              <Input label="Reference" value={payRef} onChange={e => setPayRef(e.target.value)} placeholder="e.g. PAY-C-0083" />
            </div>
            {payAmount && !payExceeds && <div className="mt-3 bg-[var(--secondary)] border border-[var(--border)] rounded-lg px-4 py-3 flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Remaining after payment</span><span className={`font-bold ${remaining > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"}`}>{remaining > 0 ? fmt(remaining) : "Settled"}</span></div>}
            <div className="flex gap-2 justify-end mt-5"><Btn variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Btn><Btn variant="primary" disabled={!payAmount || payExceeds} onClick={() => setPaySuccess(true)}>Record Payment</Btn></div>
          </>
        ) : null}
      </Modal>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 14 — ONLINE ORDERS MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

