import { Badge, BadgeVariant, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { DropFilter, FilterBar, FilterChip, KpiRow, PageHeader, Pagination, PaymentModal, SelectField, TableWrap } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { allSuppliers } from "../suppliers/SuppliersPage";
import { useState } from "react";

export type ReceivingStatus = "draft" | "ordered" | "partial" | "received" | "cancelled";
export type PurchasePayStatus = "unpaid" | "partial" | "paid";

export interface PurchaseItem { name: string; sku: string; qty: number; ordered: number; received: number; unitCost: number; discount: number; }
export interface Purchase { id: string; supplier: string; supplierId: number; items: PurchaseItem[]; total: number; paid: number; date: string; receivingStatus: ReceivingStatus; paymentStatus: PurchasePayStatus; notes?: string; }

export const recvStatusMap: Record<ReceivingStatus, { v: BadgeVariant; l: string }> = {
  draft: { v: "muted", l: "Draft" }, ordered: { v: "info", l: "Ordered" }, partial: { v: "warning", l: "Partially Received" },
  received: { v: "success", l: "Received" }, cancelled: { v: "error", l: "Cancelled" },
};
export const payStatusMap: Record<PurchasePayStatus, { v: BadgeVariant; l: string }> = {
  unpaid: { v: "error", l: "Unpaid" }, partial: { v: "partial", l: "Partially Paid" }, paid: { v: "success", l: "Paid" },
};

export const allPurchases: Purchase[] = [
  { id: "PO-2048", supplier: "Walton Distributor — Dhaka", supplierId: 1, items: [{ name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", qty: 20, ordered: 20, received: 20, unitCost: 4300, discount: 0 }, { name: "Walton Switch 2 Gang", sku: "WAL-SW-2G", qty: 50, ordered: 50, received: 50, unitCost: 140, discount: 500 }], total: 450000, paid: 400000, date: "4 Sep 2026", receivingStatus: "received", paymentStatus: "partial" },
  { id: "PO-2047", supplier: "Philips Bangladesh Ltd.", supplierId: 2, items: [{ name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", qty: 100, ordered: 100, received: 100, unitCost: 100, discount: 0 }, { name: "Philips LED Bulb 7W", sku: "PHI-LED-7W", qty: 80, ordered: 80, received: 80, unitCost: 70, discount: 0 }], total: 180000, paid: 180000, date: "3 Sep 2026", receivingStatus: "received", paymentStatus: "paid" },
  { id: "PO-2046", supplier: "Vision Electronics Dist.", supplierId: 3, items: [{ name: "Vision Table Fan 12\"", sku: "VIS-TF-12", qty: 30, ordered: 30, received: 20, unitCost: 2100, discount: 0 }], total: 320000, paid: 0, date: "1 Sep 2026", receivingStatus: "partial", paymentStatus: "unpaid" },
  { id: "PO-2045", supplier: "Havells Bangladesh", supplierId: 4, items: [{ name: "Havells Cable 2.5mm", sku: "HAV-CAB-25", qty: 60, ordered: 60, received: 60, unitCost: 520, discount: 1200 }], total: 180000, paid: 180000, date: "28 Aug 2026", receivingStatus: "received", paymentStatus: "paid" },
  { id: "PO-2044", supplier: "Super Star Trading", supplierId: 5, items: [{ name: "Super Star LED Tube 36W", sku: "SSL-TUB-36", qty: 50, ordered: 50, received: 0, unitCost: 320, discount: 0 }], total: 160000, paid: 60000, date: "20 Aug 2026", receivingStatus: "ordered", paymentStatus: "partial" },
];

export const purchPayments = [
  { date: "4 Sep 2026", ref: "PAY-0091", method: "Cash", amount: 300000 },
  { date: "2 Sep 2026", ref: "PAY-0082", method: "Bank", amount: 100000 },
];
export const purchReceiving = [
  { date: "4 Sep 2026", by: "MD. SELIM", product: "Walton Ceiling Fan 56\"", qty: 20 },
  { date: "4 Sep 2026", by: "MD. SELIM", product: "Walton Switch 2 Gang", qty: 50 },
];

export type PurchasesView = "list" | "detail" | "new";

export function PurchasesPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<PurchasesView>("list");
  const [selected, setSelected] = useState<Purchase | null>(null);
  const [searchQ, setSearchQ] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [filterRecv, setFilterRecv] = useState("all");
  const [filterPay, setFilterPay] = useState("all");

  // New purchase form state
  const [newSupplier, setNewSupplier] = useState(allSuppliers[0]);
  const [newRef, setNewRef] = useState("PO-2049");
  const [newDate, setNewDate] = useState("2026-09-04");
  const [newItems, setNewItems] = useState<PurchaseItem[]>([{ name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", qty: 10, ordered: 10, received: 0, unitCost: 4300, discount: 0 }]);
  const [addingItem, setAddingItem] = useState(false);
  const [itemSearch, setItemSearch] = useState("");
  const [newPaid, setNewPaid] = useState("");
  const [newPayMethod, setNewPayMethod] = useState("Bank");

  const filtered = allPurchases.filter(p => {
    const q = searchQ.toLowerCase();
    const matchQ = !q || p.id.toLowerCase().includes(q) || p.supplier.toLowerCase().includes(q);
    const matchR = filterRecv === "all" || p.receivingStatus === filterRecv;
    const matchP = filterPay === "all" || p.paymentStatus === filterPay;
    return matchQ && matchR && matchP;
  });

  const newSubtotal = newItems.reduce((s, i) => s + i.qty * i.unitCost, 0);
  const newDiscount = newItems.reduce((s, i) => s + i.discount, 0);
  const newTotal = newSubtotal - newDiscount;

  const itemResults = [{ name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", stock: 18, lastCost: 4200 }, { name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", stock: 86, lastCost: 98 }, { name: "Vision Table Fan 12\"", sku: "VIS-TF-12", stock: 24, lastCost: 2050 }].filter(p => p.name.toLowerCase().includes(itemSearch.toLowerCase()) && itemSearch);

  const addItem = (p: typeof itemResults[0]) => { setNewItems(prev => [...prev, { name: p.name, sku: p.sku, qty: 1, ordered: 1, received: 0, unitCost: p.lastCost, discount: 0 }]); setItemSearch(""); setAddingItem(false); };

  // New Purchase view
  if (view === "new") return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1000px] mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Purchases</Btn>
          <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
          <span className="text-[13px] font-medium text-[var(--foreground)]">New Purchase</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            {/* Supplier */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Supplier</div>
              <div className="flex flex-col gap-1.5 mb-3">
                <select value={newSupplier.id} onChange={e => setNewSupplier(allSuppliers.find(s => s.id === Number(e.target.value)) || allSuppliers[0])} className="h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] text-[var(--foreground)] focus:outline-none focus:border-[var(--foreground)]">
                  {allSuppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="flex items-center gap-4 text-[12px] text-[var(--muted-foreground)] bg-[var(--secondary)] rounded-lg px-4 py-3">
                <span>{newSupplier.contact} · {newSupplier.phone}</span>
                {newSupplier.outstanding > 0 && <span className="text-[var(--warning)]">Outstanding: {fmt(newSupplier.outstanding)}</span>}
              </div>
            </div>
            {/* Purchase info */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Purchase information</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Input label="Purchase Reference" value={newRef} onChange={e => setNewRef(e.target.value)} />
                <Input label="Purchase Date" type="date" value={newDate} onChange={e => setNewDate(e.target.value)} />
                <SelectField label="Store" value="Main Store" onChange={() => {}} options={[{ value: "Main Store", label: "Main Store" }]} />
              </div>
            </div>
            {/* Items */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Purchase items</div><Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.plus} size={12} />} onClick={() => setAddingItem(true)}>Add Product</Btn></div>
              {/* Item search */}
              {addingItem && (
                <div className="border-b border-[var(--border)] p-4 bg-[var(--secondary)]">
                  <div className="relative">
                    <Input value={itemSearch} onChange={e => setItemSearch(e.target.value)} placeholder="Search products to add…" iconLeft={<Icon d={icons.search} size={13} />} />
                    {itemResults.length > 0 && (
                      <div className="absolute top-full left-0 right-0 z-20 mt-1 bg-[var(--background)] border border-[var(--border)] rounded-xl shadow-[var(--shadow-lg)] overflow-hidden">
                        {itemResults.map(p => (
                          <button key={p.sku} onMouseDown={() => addItem(p)} className="w-full flex items-center gap-4 px-4 py-3 hover:bg-[var(--secondary)] transition-colors text-left">
                            <div className="flex-1"><div className="text-[13px] font-medium text-[var(--foreground)]">{p.name}</div><div className="text-[11px] text-[var(--muted-foreground)]">{p.sku} · Stock: {p.stock} · Last cost: {fmt(p.lastCost)}</div></div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <Btn variant="ghost" size="sm" className="mt-2" onClick={() => { setAddingItem(false); setItemSearch(""); }}>Cancel</Btn>
                </div>
              )}
              <table className="w-full text-[13px]">
                <thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Product", "SKU", "Qty", "Unit Cost (৳)", "Discount (৳)", "Total", ""].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Qty", "Unit Cost (৳)", "Discount (৳)", "Total"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                <tbody>
                  {newItems.map((item, i) => (
                    <tr key={i} className="border-b border-[var(--border)] last:border-b-0">
                      <td className="px-4 py-3 font-medium text-[var(--foreground)]">{item.name}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[var(--muted-foreground)]">{item.sku}</td>
                      <td className="px-4 py-3"><input type="number" value={item.qty} onChange={e => setNewItems(p => p.map((x, j) => j === i ? { ...x, qty: Number(e.target.value) || 1, ordered: Number(e.target.value) || 1 } : x))} className="w-16 h-7 text-center rounded border border-[var(--border)] bg-[var(--background)] text-[13px] focus:outline-none focus:border-[var(--foreground)]" /></td>
                      <td className="px-4 py-3"><input type="number" value={item.unitCost} onChange={e => setNewItems(p => p.map((x, j) => j === i ? { ...x, unitCost: Number(e.target.value) || 0 } : x))} className="w-24 h-7 text-right rounded border border-[var(--border)] bg-[var(--background)] text-[13px] px-2 focus:outline-none focus:border-[var(--foreground)]" /></td>
                      <td className="px-4 py-3"><input type="number" value={item.discount} onChange={e => setNewItems(p => p.map((x, j) => j === i ? { ...x, discount: Number(e.target.value) || 0 } : x))} className="w-20 h-7 text-right rounded border border-[var(--border)] bg-[var(--background)] text-[13px] px-2 focus:outline-none focus:border-[var(--foreground)]" /></td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(item.qty * item.unitCost - item.discount)}</td>
                      <td className="px-4 py-3"><button onClick={() => setNewItems(p => p.filter((_, j) => j !== i))} className="text-[var(--muted-foreground)] hover:text-[var(--error)] transition-colors"><Icon d={icons.trash} size={13} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-[var(--border)] px-5 py-4 bg-[var(--secondary)]">
                <div className="flex justify-end"><div className="w-56 space-y-1.5 text-[13px]">
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Subtotal</span><span>{fmt(newSubtotal)}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Discount</span><span className="text-[var(--success)]">−{fmt(newDiscount)}</span></div>
                  <div className="flex justify-between text-[15px] font-bold border-t border-[var(--border)] pt-2"><span>Grand Total</span><span>{fmt(newTotal)}</span></div>
                </div></div>
              </div>
            </div>
          </div>
          {/* Right sidebar */}
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Initial payment</div>
              <Input label="Amount paid" type="number" value={newPaid} onChange={e => setNewPaid(e.target.value)} placeholder="0" />
              <div><div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Method</div><div className="flex flex-wrap gap-1.5">{["Cash", "Bank", "bKash", "Nagad"].map(m => <button key={m} onClick={() => setNewPayMethod(m)} className={`px-2.5 py-1 rounded-lg text-[12px] border transition-all ${newPayMethod === m ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{m}</button>)}</div></div>
              {newPaid && <div className="bg-[var(--warning-bg)] border border-[var(--warning-border)] rounded-lg px-3 py-2 text-[12px] text-[var(--warning)]">Outstanding: {fmt(newTotal - Number(newPaid))}</div>}
            </div>
            <div className="space-y-2">
              <Btn variant="primary" className="w-full" iconLeft={<Icon d={icons.check} size={14} />} onClick={() => setView("list")}>Save Purchase</Btn>
              <Btn variant="secondary" className="w-full" iconLeft={<Icon d={icons.check} size={14} />} onClick={() => setView("list")}>Save as Draft</Btn>
              <Btn variant="ghost" className="w-full" onClick={() => setView("list")}>Cancel</Btn>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--secondary)] p-4 text-[12px] text-[var(--muted-foreground)]">
              <span className="inline-block mr-1"><Icon d={icons.info} size={13} /></span>
              Historical purchase prices are preserved per item. Saving this purchase will not overwrite previous cost records.
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // Purchase detail view
  if (view === "detail" && selected) {
    const outstanding = selected.total - selected.paid;
    return (
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-6 max-w-[1100px] mx-auto">
          <div className="flex items-center gap-3 mb-6">
            <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Purchases</Btn>
            <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
            <span className="text-[13px] font-mono font-medium text-[var(--foreground)]">{selected.id}</span>
            <Badge variant={recvStatusMap[selected.receivingStatus].v} dot>{recvStatusMap[selected.receivingStatus].l}</Badge>
            <Badge variant={payStatusMap[selected.paymentStatus].v}>{payStatusMap[selected.paymentStatus].l}</Badge>
            <div className="flex-1" />
            {selected.receivingStatus !== "received" && selected.receivingStatus !== "cancelled" && <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.checkCircle} size={13} />} onClick={() => setReceiveOpen(true)}>Receive Stock</Btn>}
            {outstanding > 0 && <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => setPaymentOpen(true)}>Record Payment</Btn>}
            {selected.receivingStatus !== "cancelled" && <Btn variant="ghost" size="sm" onClick={() => setCancelOpen(true)}>Cancel</Btn>}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 space-y-5">
              {/* Info */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Purchase information</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px]">
                  {[{ label: "Reference", value: selected.id, mono: true }, { label: "Date", value: selected.date }, { label: "Store", value: "Main Store" }, { label: "Supplier", value: selected.supplier }, { label: "Receiving", value: recvStatusMap[selected.receivingStatus].l }, { label: "Payment", value: payStatusMap[selected.paymentStatus].l }].map(f => (
                    <div key={f.label}><div className="text-[11px] text-[var(--muted-foreground)] mb-0.5">{f.label}</div><div className={`font-medium text-[var(--foreground)] ${f.mono ? "font-mono text-[12px]" : ""}`}>{f.value}</div></div>
                  ))}
                </div>
              </div>
              {/* Items */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)]"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Purchase items</div></div>
                <table className="w-full text-[13px]">
                  <thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Product", "SKU", "Ordered", "Received", "Unit Cost", "Discount", "Total"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Ordered","Received","Unit Cost","Discount","Total"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                  <tbody>{selected.items.map((item, i) => (
                    <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors">
                      <td className="px-4 py-3 font-medium text-[var(--foreground)]">{item.name}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[var(--muted-foreground)]">{item.sku}</td>
                      <td className="px-4 py-3 text-right text-[var(--foreground)]">{item.ordered}</td>
                      <td className="px-4 py-3 text-right"><span className={item.received < item.ordered ? "text-[var(--warning)] font-medium" : "text-[var(--success)] font-medium"}>{item.received}</span></td>
                      <td className="px-4 py-3 text-right text-[var(--foreground)]">{fmt(item.unitCost)}</td>
                      <td className="px-4 py-3 text-right text-[var(--success)]">{item.discount > 0 ? `−${fmt(item.discount)}` : "—"}</td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(item.qty * item.unitCost - item.discount)}</td>
                    </tr>
                  ))}</tbody>
                </table>
                <div className="border-t border-[var(--border)] px-5 py-4 bg-[var(--secondary)]">
                  <div className="flex justify-end"><div className="w-56 space-y-1.5 text-[13px]">
                    <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Subtotal</span><span>{fmt(selected.items.reduce((s, i) => s + i.qty * i.unitCost, 0))}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Discount</span><span className="text-[var(--success)]">−{fmt(selected.items.reduce((s, i) => s + i.discount, 0))}</span></div>
                    <div className="flex justify-between text-[15px] font-bold border-t border-[var(--border)] pt-2"><span>Grand Total</span><span>{fmt(selected.total)}</span></div>
                  </div></div>
                </div>
              </div>
              {/* Receiving history */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)]"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Receiving history</div></div>
                <table className="w-full text-[13px]"><thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Date", "Received by", "Product", "Qty"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${h === "Qty" ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                  <tbody>{purchReceiving.map((r, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors"><td className="px-4 py-3 text-[var(--muted-foreground)]">{r.date}</td><td className="px-4 py-3 text-[var(--foreground)]">{r.by}</td><td className="px-4 py-3 font-medium text-[var(--foreground)]">{r.product}</td><td className="px-4 py-3 text-right text-[var(--success)] font-semibold">+{r.qty}</td></tr>)}</tbody>
                </table>
              </div>
            </div>
            {/* Right */}
            <div className="space-y-4">
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4 space-y-2.5 text-[13px]">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-1">Payment summary</div>
                <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Grand Total</span><span className="font-bold text-[var(--foreground)]">{fmt(selected.total)}</span></div>
                <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Paid</span><span className="text-[var(--success)] font-semibold">{fmt(selected.paid)}</span></div>
                {outstanding > 0 && <div className="flex justify-between border-t border-[var(--border)] pt-2"><span className="text-[var(--warning)]">Outstanding payable</span><span className="text-[var(--warning)] font-bold">{fmt(outstanding)}</span></div>}
                {outstanding > 0 && <Btn variant="primary" size="sm" className="w-full mt-2" onClick={() => setPaymentOpen(true)}>Record Payment</Btn>}
              </div>
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Payment history</div>
                <div className="space-y-2">
                  {purchPayments.map((p, i) => <div key={i} className="flex items-center justify-between py-2 border-b border-[var(--border)] last:border-b-0">
                    <div><div className="text-[12px] font-medium text-[var(--foreground)]">{p.method} · {p.ref}</div><div className="text-[11px] text-[var(--muted-foreground)]">{p.date}</div></div>
                    <span className="text-[13px] font-semibold text-[var(--foreground)]">{fmt(p.amount)}</span>
                  </div>)}
                </div>
              </div>
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">Supplier</div>
                <div className="text-[13px] font-medium text-[var(--foreground)] mb-0.5">{selected.supplier}</div>
                <button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors" onClick={() => onNavigate("suppliers")}>View supplier →</button>
              </div>
            </div>
          </div>
        </div>
        <PaymentModal open={paymentOpen} onClose={() => setPaymentOpen(false)} title={`Record payment — ${selected.id}`} outstanding={selected.total - selected.paid} />
        {/* Receive stock modal */}
        <Modal open={receiveOpen} onClose={() => setReceiveOpen(false)} title="Receive Stock" size="md">
          <div className="space-y-3 mb-4">
            {selected.items.map((item, i) => (
              <div key={i} className="border border-[var(--border)] rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <div><div className="text-[13px] font-medium text-[var(--foreground)]">{item.name}</div><div className="font-mono text-[11px] text-[var(--muted-foreground)]">{item.sku}</div></div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-center text-[12px]">
                  {[{ label: "Ordered", value: item.ordered }, { label: "Previously received", value: item.received }, { label: "Remaining", value: item.ordered - item.received }].map(f => (
                    <div key={f.label} className="border border-[var(--border)] rounded-lg p-2"><div className="text-[10px] text-[var(--muted-foreground)] mb-0.5">{f.label}</div><div className="font-bold text-[var(--foreground)]">{f.value}</div></div>
                  ))}
                  <div className="border border-[var(--foreground)]/20 rounded-lg p-2 bg-[var(--secondary)]"><div className="text-[10px] text-[var(--muted-foreground)] mb-0.5">Receive now</div><input type="number" defaultValue={item.ordered - item.received} className="w-full text-center font-bold text-[var(--foreground)] bg-transparent outline-none text-[14px]" /></div>
                </div>
              </div>
            ))}
          </div>
          <div className="bg-[var(--info-bg)] border border-[var(--info-border)] rounded-lg px-4 py-3 text-[12px] text-[var(--info)] mb-4">Confirming receiving will increase inventory by the received quantities.</div>
          <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setReceiveOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => setReceiveOpen(false)}>Confirm Receiving</Btn></div>
        </Modal>
        {/* Cancel modal */}
        <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel purchase?" size="sm">
          <p className="text-[13px] text-[var(--muted-foreground)] mb-5">This purchase will be marked as cancelled. Received stock and historical records will remain traceable.</p>
          <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setCancelOpen(false)}>Keep purchase</Btn><Btn variant="destructive" onClick={() => { setCancelOpen(false); setView("list"); }}>Cancel Purchase</Btn></div>
        </Modal>
      </div>
    );
  }

  // Purchases list
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        <PageHeader title="Purchases" subtitle="Track purchases, stock receiving and supplier payables." actions={<><Btn variant="secondary" size="sm" onClick={() => onNavigate("suppliers")}>Suppliers</Btn><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => setView("new")}>New Purchase</Btn></>} />
        <KpiRow cards={[{ label: "This Month", value: "৳ 48,50,000" }, { label: "Pending Receiving", value: "6", warn: true }, { label: "Paid", value: "৳ 41,20,000" }, { label: "Outstanding", value: "৳ 7,30,000", warn: true }]} />
        <FilterBar>
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search by PO number, supplier or product…" iconLeft={<Icon d={icons.search} size={13} />} className="w-72" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg text-[11px]">
            <span className="px-2 text-[var(--muted-foreground)]">Receiving:</span>
            {["all", "ordered", "partial", "received"].map(f => <FilterChip key={f} label={f === "all" ? "All" : recvStatusMap[f as ReceivingStatus]?.l || f} active={filterRecv === f} onClick={() => setFilterRecv(f)} />)}
          </div>
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg text-[11px]">
            <span className="px-2 text-[var(--muted-foreground)]">Payment:</span>
            {["all", "unpaid", "partial", "paid"].map(f => <FilterChip key={f} label={f === "all" ? "All" : payStatusMap[f as PurchasePayStatus]?.l || f} active={filterPay === f} onClick={() => setFilterPay(f)} />)}
          </div>
          <DropFilter label="Supplier" /><DropFilter label="Date" />
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> purchases</span>
        </FilterBar>
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.purchases} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No purchases yet</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">Record your first purchase from a supplier to begin tracking procurement.</div>
            <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => setView("new")}>New Purchase</Btn>
          </div>
        ) : (
          <TableWrap
            head={[{ label: "Purchase" }, { label: "Supplier" }, { label: "Items" }, { label: "Total", right: true }, { label: "Paid", right: true }, { label: "Outstanding", right: true }, { label: "Receiving" }, { label: "Payment" }, { label: "Date" }, { label: "" }]}
            footer={<><span className="text-[12px] text-[var(--muted-foreground)]">{filtered.length} purchases</span><Pagination total={filtered.length} /></>}
          >
            {filtered.map(p => {
              const outstanding = p.total - p.paid;
              return (
                <tr key={p.id} onClick={() => { setSelected(p); setView("detail"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                  <td className="px-4 py-3 font-mono text-[12px] font-semibold text-[var(--foreground)]">{p.id}</td>
                  <td className="px-4 py-3 text-[var(--foreground)] max-w-[160px] truncate">{p.supplier}</td>
                  <td className="px-4 py-3 text-[var(--muted-foreground)]">{p.items.reduce((s, i) => s + i.qty, 0)} units</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(p.total)}</td>
                  <td className="px-4 py-3 text-right text-[var(--success)]">{fmt(p.paid)}</td>
                  <td className="px-4 py-3 text-right">{outstanding > 0 ? <span className="text-[var(--warning)] font-medium">{fmt(outstanding)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                  <td className="px-4 py-3"><Badge variant={recvStatusMap[p.receivingStatus].v} dot>{recvStatusMap[p.receivingStatus].l}</Badge></td>
                  <td className="px-4 py-3"><Badge variant={payStatusMap[p.paymentStatus].v}>{payStatusMap[p.paymentStatus].l}</Badge></td>
                  <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap">{p.date}</td>
                  <td className="px-4 py-3" onClick={e => e.stopPropagation()}><button className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"><Icon d={icons.moreVertical} size={15} /></button></td>
                </tr>
              );
            })}
          </TableWrap>
        )}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 11 — SUPPLIER PAYABLES & PAYMENTS
// ══════════════════════════════════════════════════════════════════════════════

