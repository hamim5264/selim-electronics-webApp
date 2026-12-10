import { Badge, BadgeVariant, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { FilterBar, FilterChip, KpiRow, PageHeader, Pagination, TableWrap } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { supplierPayments } from "../purchases/legacySupplierData";
import { useState } from "react";

export type PayableDueStatus = "outstanding" | "paid" | "overdue";
export interface SupplierPayable { id: number; name: string; contact: string; phone: string; totalPurchased: number; totalPaid: number; outstanding: number; lastPayment: string; dueStatus: PayableDueStatus; }

export const payableDueMap: Record<PayableDueStatus, { v: BadgeVariant; l: string }> = {
  outstanding: { v: "warning", l: "Outstanding" }, paid: { v: "success", l: "Paid" }, overdue: { v: "error", l: "Overdue" },
};

export const supplierPayables: SupplierPayable[] = [
  { id: 1, name: "Walton Distributor — Dhaka", contact: "Abdul Karim", phone: "01712 345678", totalPurchased: 1850000, totalPaid: 1600000, outstanding: 250000, lastPayment: "2 Sep 2026", dueStatus: "outstanding" },
  { id: 2, name: "Philips Bangladesh Ltd.", contact: "Rahman Ahmed", phone: "01812 456789", totalPurchased: 920000, totalPaid: 920000, outstanding: 0, lastPayment: "28 Aug 2026", dueStatus: "paid" },
  { id: 3, name: "Vision Electronics Dist.", contact: "Mizanur Rahman", phone: "01911 567890", totalPurchased: 680000, totalPaid: 360000, outstanding: 320000, lastPayment: "1 Sep 2026", dueStatus: "overdue" },
  { id: 4, name: "Havells Bangladesh", contact: "Tariq Islam", phone: "01611 678901", totalPurchased: 450000, totalPaid: 450000, outstanding: 0, lastPayment: "15 Aug 2026", dueStatus: "paid" },
  { id: 5, name: "Super Star Trading", contact: "Nurul Haque", phone: "01511 789012", totalPurchased: 380000, totalPaid: 280000, outstanding: 100000, lastPayment: "20 Aug 2026", dueStatus: "outstanding" },
];

export const supplierStatement = [
  { date: "4 Sep 2026", ref: "PO-2048", type: "Purchase", debit: 450000, credit: 0, balance: 450000 },
  { date: "4 Sep 2026", ref: "PAY-0091", type: "Payment", debit: 0, credit: 300000, balance: 150000 },
  { date: "2 Sep 2026", ref: "PAY-0082", type: "Payment", debit: 0, credit: 100000, balance: 50000 },
  { date: "28 Aug 2026", ref: "PO-2031", type: "Purchase", debit: 280000, credit: 0, balance: 330000 },
  { date: "28 Aug 2026", ref: "PAY-0078", type: "Payment", debit: 0, credit: 280000, balance: 50000 },
];

export function SupplierPayablesPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<"list" | "statement">("list");
  const [selected, setSelected] = useState<SupplierPayable | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<SupplierPayable | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Bank");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [paySuccess, setPaySuccess] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");

  const filtered = supplierPayables.filter(s => {
    const q = searchQ.toLowerCase();
    const mQ = !q || s.name.toLowerCase().includes(q) || s.phone.includes(q);
    const mS = filterStatus === "All" || s.dueStatus === filterStatus.toLowerCase();
    return mQ && mS;
  });

  const openPay = (s: SupplierPayable) => { setPayTarget(s); setPayAmount(""); setPayRef(""); setPayNotes(""); setPayMethod("Bank"); setPaySuccess(false); setPayOpen(true); };
  const payAmtNum = Number(payAmount) || 0;
  const payExceeds = payTarget ? payAmtNum > payTarget.outstanding : false;
  const remaining = payTarget ? payTarget.outstanding - payAmtNum : 0;

  if (view === "statement" && selected) return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1000px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Payables</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)] truncate">{selected.name}</span>
          <Badge variant={payableDueMap[selected.dueStatus].v} dot>{payableDueMap[selected.dueStatus].l}</Badge>
          <div className="flex-1" />
          {selected.outstanding > 0 && <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => openPay(selected)}>Record Payment</Btn>}
          <Btn variant="secondary" size="sm" onClick={() => onNavigate("suppliers")}>View Supplier</Btn>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            {/* Financial summary */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Account summary</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
                {[{ label: "Total Purchases", value: fmt(selected.totalPurchased) }, { label: "Total Paid", value: fmt(selected.totalPaid) }, { label: "Outstanding Payable", value: fmt(selected.outstanding), warn: selected.outstanding > 0 }].map(f => (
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
                <div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Account statement</div>
                <button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">Export</button>
              </div>
              <table className="w-full text-[13px]">
                <thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">
                  {["Date", "Reference", "Type", "Debit", "Credit", "Balance"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Debit","Credit","Balance"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {supplierStatement.map((row, i) => (
                    <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors">
                      <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap">{row.date}</td>
                      <td className="px-4 py-3">
                        <button className="font-mono text-[12px] text-[var(--foreground)] hover:underline" onClick={() => onNavigate(row.type === "Purchase" ? "purchases" : "suppliers")}>{row.ref}</button>
                      </td>
                      <td className="px-4 py-3"><Badge variant={row.type === "Purchase" ? "default" : "success"}>{row.type}</Badge></td>
                      <td className="px-4 py-3 text-right">{row.debit > 0 ? <span className="text-[var(--foreground)] font-medium">{fmt(row.debit)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                      <td className="px-4 py-3 text-right">{row.credit > 0 ? <span className="text-[var(--success)] font-medium">{fmt(row.credit)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(row.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-[var(--border)] px-5 py-3 bg-[var(--secondary)] flex justify-end">
                <div className="flex items-center gap-8 text-[13px]">
                  <div className="text-[var(--muted-foreground)]">Total debits: <span className="font-semibold text-[var(--foreground)]">{fmt(supplierStatement.reduce((s, r) => s + r.debit, 0))}</span></div>
                  <div className="text-[var(--muted-foreground)]">Total credits: <span className="font-semibold text-[var(--success)]">{fmt(supplierStatement.reduce((s, r) => s + r.credit, 0))}</span></div>
                  <div className="text-[var(--muted-foreground)]">Current balance: <span className={`font-bold ${selected.outstanding > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"}`}>{fmt(selected.outstanding)}</span></div>
                </div>
              </div>
            </div>
            {/* Payment history */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)]"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Payment history</div></div>
              <table className="w-full text-[13px]"><thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Date","Reference","Amount","Method","Recorded by"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${h === "Amount" ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                <tbody>{supplierPayments.map((p, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors"><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.date}</td><td className="px-4 py-3 font-mono text-[12px] text-[var(--foreground)]">{p.ref}</td><td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(p.amount)}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.method}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">{p.user}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
          {/* Right panel */}
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Contact</div>
              <div className="space-y-2 text-[13px]">
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Contact person</div><div className="font-medium text-[var(--foreground)]">{selected.contact}</div></div>
                <div><div className="text-[11px] text-[var(--muted-foreground)]">Phone</div><div className="font-medium text-[var(--foreground)]">{selected.phone}</div></div>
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
            {selected.outstanding > 0 && (
              <Btn variant="primary" className="w-full" onClick={() => openPay(selected)}>Record Payment</Btn>
            )}
          </div>
        </div>
      </div>
      {/* Payment modal */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={paySuccess ? "Payment recorded" : "Record supplier payment"} size="sm">
        {paySuccess && payTarget ? (
          <div className="text-center py-4">
            <div className="h-12 w-12 rounded-full bg-[var(--success-bg)] border border-[var(--success-border)] flex items-center justify-center mx-auto mb-4"><Icon d={icons.checkCircle} size={22} /></div>
            <div className="text-[15px] font-semibold text-[var(--foreground)] mb-1">Payment recorded</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">{payTarget.name}</div>
            <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 text-[13px] mb-5">
              <div className="flex justify-between mb-1"><span className="text-[var(--muted-foreground)]">Amount paid</span><span className="font-bold text-[var(--foreground)]">{fmt(payAmtNum)}</span></div>
              <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Remaining payable</span><span className={`font-bold ${remaining > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"}`}>{fmt(remaining)}</span></div>
            </div>
            <div className="flex gap-2"><Btn variant="secondary" className="flex-1" onClick={() => { setPayOpen(false); setView("statement"); }}>View Statement</Btn><Btn variant="primary" className="flex-1" onClick={() => setPayOpen(false)}>Done</Btn></div>
          </div>
        ) : payTarget ? (
          <>
            <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 mb-4 flex justify-between">
              <div><div className="text-[13px] font-medium text-[var(--foreground)]">{payTarget.name}</div><div className="text-[11px] text-[var(--muted-foreground)]">{payTarget.contact}</div></div>
              <div className="text-right"><div className="text-[11px] text-[var(--muted-foreground)]">Outstanding</div><div className="text-[16px] font-bold text-[var(--warning)]">{fmt(payTarget.outstanding)}</div></div>
            </div>
            <div className="space-y-3">
              <Input label="Payment amount (৳)" type="number" value={payAmount} onChange={e => setPayAmount(e.target.value)} placeholder="0" error={payExceeds ? "Payment exceeds outstanding balance." : undefined} />
              <div><div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Payment method</div><div className="flex flex-wrap gap-1.5">{["Cash","Bank","bKash","Nagad","Other"].map(m => <button key={m} onClick={() => setPayMethod(m)} className={`px-3 py-1.5 rounded-lg border text-[12px] transition-all ${payMethod === m ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{m}</button>)}</div></div>
              <Input label="Reference" value={payRef} onChange={e => setPayRef(e.target.value)} placeholder="e.g. TRX-123456" />
              <Input label="Notes (optional)" value={payNotes} onChange={e => setPayNotes(e.target.value)} placeholder="Optional" />
            </div>
            {payAmount && !payExceeds && (
              <div className="mt-3 bg-[var(--secondary)] border border-[var(--border)] rounded-lg px-4 py-3 flex justify-between text-[13px]">
                <span className="text-[var(--muted-foreground)]">Remaining after payment</span>
                <span className={`font-bold ${remaining > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"}`}>{fmt(remaining)}</span>
              </div>
            )}
            <div className="flex gap-2 justify-end mt-5"><Btn variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Btn><Btn variant="primary" disabled={!payAmount || payExceeds} onClick={() => setPaySuccess(true)}>Record Payment</Btn></div>
          </>
        ) : null}
      </Modal>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        <PageHeader title="Supplier Payables" subtitle="Track outstanding supplier balances and payments." actions={<><Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.arrowDown} size={13} />}>Export</Btn><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => openPay(supplierPayables[0])}>Record Payment</Btn></>} />
        <KpiRow cards={[{ label: "Total Payables", value: "৳ 27,10,000", warn: true }, { label: "Due This Month", value: "৳ 8,50,000" }, { label: "Paid This Month", value: "৳ 41,20,000" }, { label: "Overdue", value: "৳ 3,20,000", err: true }]} />
        <FilterBar>
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search suppliers…" iconLeft={<Icon d={icons.search} size={13} />} className="w-64" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["All","Outstanding","Paid","Overdue"].map(f => <FilterChip key={f} label={f} active={filterStatus === f} onClick={() => setFilterStatus(f)} />)}
          </div>
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> suppliers</span>
        </FilterBar>
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--success)]"><Icon d={icons.checkCircle} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No outstanding supplier payments</div>
            <div className="text-[13px] text-[var(--muted-foreground)]">All supplier balances are currently settled.</div>
          </div>
        ) : (
          <TableWrap
            head={[{ label: "Supplier" }, { label: "Total Purchases", right: true }, { label: "Paid", right: true }, { label: "Outstanding", right: true }, { label: "Last Payment" }, { label: "Status" }, { label: "" }]}
            footer={<><span className="text-[12px] text-[var(--muted-foreground)]">{filtered.length} suppliers</span><Pagination total={filtered.length} /></>}
          >
            {filtered.map(s => (
              <tr key={s.id} onClick={() => { setSelected(s); setView("statement"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3"><div className="h-8 w-8 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[10px] font-bold text-[var(--muted-foreground)] shrink-0">{s.name.slice(0,2).toUpperCase()}</div><div><div className="font-semibold text-[var(--foreground)]">{s.name}</div><div className="text-[11px] text-[var(--muted-foreground)]">{s.contact} · {s.phone}</div></div></div>
                </td>
                <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(s.totalPurchased)}</td>
                <td className="px-4 py-3 text-right text-[var(--success)]">{fmt(s.totalPaid)}</td>
                <td className="px-4 py-3 text-right">{s.outstanding > 0 ? <span className={`font-bold ${s.dueStatus === "overdue" ? "text-[var(--error)]" : "text-[var(--warning)]"}`}>{fmt(s.outstanding)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap">{s.lastPayment}</td>
                <td className="px-4 py-3"><Badge variant={payableDueMap[s.dueStatus].v} dot>{payableDueMap[s.dueStatus].l}</Badge></td>
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                  {s.outstanding > 0 && <button onClick={() => openPay(s)} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors whitespace-nowrap">Pay →</button>}
                </td>
              </tr>
            ))}
          </TableWrap>
        )}
      </div>
      <Modal open={payOpen && !selected} onClose={() => setPayOpen(false)} title={paySuccess ? "Payment recorded" : "Record supplier payment"} size="sm">
        {paySuccess && payTarget ? (
          <div className="text-center py-4">
            <div className="h-12 w-12 rounded-full bg-[var(--success-bg)] border border-[var(--success-border)] flex items-center justify-center mx-auto mb-4"><Icon d={icons.checkCircle} size={22} /></div>
            <div className="text-[15px] font-semibold text-[var(--foreground)] mb-1">Payment recorded</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">{payTarget.name}</div>
            <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 text-[13px] mb-5">
              <div className="flex justify-between mb-1"><span className="text-[var(--muted-foreground)]">Amount paid</span><span className="font-bold text-[var(--foreground)]">{fmt(payAmtNum)}</span></div>
              <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Remaining payable</span><span className={`font-bold ${remaining > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"}`}>{fmt(remaining)}</span></div>
            </div>
            <div className="flex gap-2"><Btn variant="secondary" className="flex-1" onClick={() => { setPayOpen(false); setSelected(supplierPayables.find(x => x.id === payTarget.id) || null); setView("statement"); }}>View Statement</Btn><Btn variant="primary" className="flex-1" onClick={() => setPayOpen(false)}>Done</Btn></div>
          </div>
        ) : payTarget ? (
          <>
            <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 mb-4 flex justify-between">
              <div><div className="text-[13px] font-medium text-[var(--foreground)]">{payTarget.name}</div><div className="text-[11px] text-[var(--muted-foreground)]">{payTarget.contact}</div></div>
              <div className="text-right"><div className="text-[11px] text-[var(--muted-foreground)]">Outstanding</div><div className="text-[16px] font-bold text-[var(--warning)]">{fmt(payTarget.outstanding)}</div></div>
            </div>
            <div className="space-y-3">
              <Input label="Payment amount (৳)" type="number" value={payAmount} onChange={e => setPayAmount(e.target.value)} placeholder="0" error={payExceeds ? "Payment exceeds outstanding balance." : undefined} />
              <div><div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Payment method</div><div className="flex flex-wrap gap-1.5">{["Cash","Bank","bKash","Nagad","Other"].map(m => <button key={m} onClick={() => setPayMethod(m)} className={`px-3 py-1.5 rounded-lg border text-[12px] transition-all ${payMethod === m ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{m}</button>)}</div></div>
              <Input label="Reference" value={payRef} onChange={e => setPayRef(e.target.value)} placeholder="e.g. TRX-123456" />
            </div>
            {payAmount && !payExceeds && <div className="mt-3 bg-[var(--secondary)] border border-[var(--border)] rounded-lg px-4 py-3 flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Remaining after payment</span><span className={`font-bold ${remaining > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"}`}>{fmt(remaining)}</span></div>}
            <div className="flex gap-2 justify-end mt-5"><Btn variant="secondary" onClick={() => setPayOpen(false)}>Cancel</Btn><Btn variant="primary" disabled={!payAmount || payExceeds} onClick={() => setPaySuccess(true)}>Record Payment</Btn></div>
          </>
        ) : null}
      </Modal>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 12 — CUSTOMER MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

