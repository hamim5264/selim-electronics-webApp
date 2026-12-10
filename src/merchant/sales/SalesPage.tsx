import { Badge, BadgeVariant, Btn, Checkbox, Input, Modal } from "../../ui/legacy/primitives";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export type SaleStatus = "paid" | "partial" | "due" | "returned" | "refunded" | "cancelled";
export interface Sale {
  id: string; customer: string; phone?: string; address?: string; customerDue?: number;
  items: { name: string; sku: string; qty: number; price: number; discount: number }[];
  payment: string; cashier: string; date: string; time: string;
  status: SaleStatus; paid: number; grandTotal: number;
}

export const salesStatusBadge: Record<SaleStatus, { v: BadgeVariant; l: string }> = {
  paid: { v: "success", l: "Paid" }, partial: { v: "partial", l: "Partially Paid" }, due: { v: "error", l: "Due" },
  returned: { v: "muted", l: "Returned" }, refunded: { v: "info", l: "Refunded" }, cancelled: { v: "muted", l: "Cancelled" },
};

export const allSales: Sale[] = [
  { id: "#SE-20483", customer: "Walk-in Customer", items: [{ name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", qty: 3, price: 150, discount: 0 }, { name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", qty: 1, price: 4800, discount: 200 }, { name: "Electrical Holder B22", sku: "EH-B22-STD", qty: 6, price: 45, discount: 0 }], payment: "Cash", cashier: "MD. SELIM", date: "4 Sep 2026", time: "11:42 AM", status: "paid", paid: 5320, grandTotal: 5320 },
  { id: "#SE-20482", customer: "Rahim Electronics", phone: "01712 345678", address: "123 Mirpur Road, Dhaka", customerDue: 12300, items: [{ name: "Super Star LED Tube 36W", sku: "SSL-TUB-36", qty: 5, price: 380, discount: 50 }, { name: "Walton Switch 2 Gang", sku: "WAL-SW-2G", qty: 10, price: 180, discount: 0 }, { name: "Butterfly Socket 3Pin", sku: "BUT-SOC-3P", qty: 8, price: 130, discount: 0 }, { name: "Electrical Holder B22", sku: "EH-B22-STD", qty: 20, price: 45, discount: 5 }, { name: "Havells Cable 2.5mm", sku: "HAV-CAB-25", qty: 2, price: 620, discount: 0 }], payment: "bKash", cashier: "Mahbub", date: "4 Sep 2026", time: "10:58 AM", status: "paid", paid: 5990, grandTotal: 5990 },
  { id: "#SE-20481", customer: "City Electric House", phone: "01811 234567", address: "45 Banani, Dhaka", items: [{ name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", qty: 4, price: 4800, discount: 200 }, { name: "Vision Table Fan 12\"", sku: "VIS-TF-12", qty: 2, price: 2450, discount: 100 }, { name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", qty: 12, price: 150, discount: 10 }], payment: "Due", cashier: "MD. SELIM", date: "4 Sep 2026", time: "9:45 AM", status: "partial", paid: 20000, grandTotal: 28500 },
  { id: "#SE-20480", customer: "MD. Karim", items: [{ name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", qty: 6, price: 150, discount: 0 }, { name: "Walton Switch 2 Gang", sku: "WAL-SW-2G", qty: 2, price: 180, discount: 0 }], payment: "Cash", cashier: "Mahbub", date: "4 Sep 2026", time: "9:12 AM", status: "paid", paid: 1260, grandTotal: 1260 },
  { id: "#SE-20479", customer: "Noor Lighting", phone: "01613 456789", items: [{ name: "Super Star LED Tube 36W", sku: "SSL-TUB-36", qty: 8, price: 380, discount: 30 }, { name: "Havells Cable 2.5mm", sku: "HAV-CAB-25", qty: 3, price: 620, discount: 0 }], payment: "Nagad", cashier: "MD. SELIM", date: "3 Sep 2026", time: "5:30 PM", status: "paid", paid: 4700, grandTotal: 4700 },
  { id: "#SE-20478", customer: "Walk-in Customer", items: [{ name: "Vision Table Fan 12\"", sku: "VIS-TF-12", qty: 1, price: 2450, discount: 0 }], payment: "Card", cashier: "Mahbub", date: "3 Sep 2026", time: "4:15 PM", status: "returned", paid: 2450, grandTotal: 2450 },
];

export type SalesView = "list" | "detail" | "invoice" | "return" | "payment";

export function SalesPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<SalesView>("list");
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [searchQ, setSearchQ] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterDate, setFilterDate] = useState("Today");
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Cash");

  const filtered = allSales.filter(s => {
    const q = searchQ.toLowerCase();
    const matchQ = !q || s.id.toLowerCase().includes(q) || s.customer.toLowerCase().includes(q) || s.phone?.includes(q) || s.items.some(i => i.name.toLowerCase().includes(q));
    const matchStatus = filterStatus === "all" || s.status === filterStatus;
    return matchQ && matchStatus;
  });

  const openDetail = (sale: Sale) => { setSelectedSale(sale); setView("detail"); };

  const saleCalc = (s: Sale) => {
    const sub = s.items.reduce((acc, i) => acc + i.price * i.qty, 0);
    const disc = s.items.reduce((acc, i) => acc + i.discount * i.qty, 0);
    return { sub, disc, grand: sub - disc };
  };

  if (view === "invoice" && selectedSale) {
    const c = saleCalc(selectedSale);
    return (
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-[680px] mx-auto">
          <div className="flex items-center gap-3 mb-6">
            <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("detail")}>Back to sale</Btn>
            <div className="flex-1" />
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.printer} size={13} />}>Print</Btn>
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.send} size={13} />}>Send</Btn>
          </div>
          <div className="bg-[var(--background)] border border-[var(--border)] rounded-2xl overflow-hidden shadow-[var(--shadow-md)]">
            <div className="px-10 py-8 border-b border-[var(--border)]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div><div className="text-[16px] font-bold tracking-[0.08em] text-[var(--foreground)]">SELIM ELECTRONICS</div><div className="text-[11px] text-[var(--muted-foreground)] mt-1">Main Store · Mirpur, Dhaka, Bangladesh</div><div className="text-[11px] text-[var(--muted-foreground)]">+880 1712 000000 · selimelectronics@email.com</div></div>
                <div className="text-right"><div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Invoice</div><div className="text-[22px] font-bold font-mono text-[var(--foreground)] mt-1">{selectedSale.id}</div></div>
              </div>
            </div>
            <div className="px-10 py-6 border-b border-[var(--border)] grid grid-cols-1 md:grid-cols-2 gap-6">
              <div><div className="text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">Bill to</div><div className="text-[13px] font-medium text-[var(--foreground)]">{selectedSale.customer}</div>{selectedSale.phone && <div className="text-[12px] text-[var(--muted-foreground)]">{selectedSale.phone}</div>}{selectedSale.address && <div className="text-[12px] text-[var(--muted-foreground)]">{selectedSale.address}</div>}</div>
              <div className="text-right"><div className="text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">Details</div><div className="text-[12px] text-[var(--muted-foreground)]">Date: <span className="text-[var(--foreground)]">{selectedSale.date}</span></div><div className="text-[12px] text-[var(--muted-foreground)]">Time: <span className="text-[var(--foreground)]">{selectedSale.time}</span></div><div className="text-[12px] text-[var(--muted-foreground)]">Cashier: <span className="text-[var(--foreground)]">{selectedSale.cashier}</span></div></div>
            </div>
            <div className="px-10 py-6 border-b border-[var(--border)]">
              <table className="w-full text-[13px]">
                <thead><tr className="border-b border-[var(--border)]"><th className="text-left py-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Product</th><th className="text-center py-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Qty</th><th className="text-right py-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Unit Price</th><th className="text-right py-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Discount</th><th className="text-right py-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Total</th></tr></thead>
                <tbody>{selectedSale.items.map((item, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0"><td className="py-3"><div className="font-medium text-[var(--foreground)]">{item.name}</div><div className="font-mono text-[10px] text-[var(--muted-foreground)]">{item.sku}</div></td><td className="py-3 text-center text-[var(--muted-foreground)]">{item.qty}</td><td className="py-3 text-right text-[var(--foreground)]">{fmt(item.price)}</td><td className="py-3 text-right text-[var(--success)]">{item.discount > 0 ? `−${fmt(item.discount)}` : "—"}</td><td className="py-3 text-right font-semibold text-[var(--foreground)]">{fmt(item.price * item.qty - item.discount * item.qty)}</td></tr>)}</tbody>
              </table>
            </div>
            <div className="px-10 py-6 border-b border-[var(--border)]">
              <div className="flex justify-end"><div className="w-60 space-y-1.5">
                <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Subtotal</span><span>{fmt(c.sub)}</span></div>
                <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Discount</span><span className="text-[var(--success)]">−{fmt(c.disc)}</span></div>
                <div className="flex justify-between text-[15px] font-bold border-t border-[var(--border)] pt-2 mt-2"><span>Grand Total</span><span>{fmt(c.grand)}</span></div>
                <div className="flex justify-between text-[13px] pt-1"><span className="text-[var(--muted-foreground)]">Paid</span><span className="text-[var(--success)]">{fmt(selectedSale.paid)}</span></div>
                {selectedSale.grandTotal - selectedSale.paid > 0 && <div className="flex justify-between text-[13px]"><span className="text-[var(--warning)]">Due</span><span className="text-[var(--warning)] font-semibold">{fmt(selectedSale.grandTotal - selectedSale.paid)}</span></div>}
              </div></div>
            </div>
            <div className="px-10 py-5 text-center"><div className="text-[12px] text-[var(--muted-foreground)]">Thank you for shopping with Selim Electronics.</div></div>
          </div>
        </div>
      </div>
    );
  }

  if (view === "detail" && selectedSale) {
    const c = saleCalc(selectedSale);
    const dueAmount = c.grand - selectedSale.paid;
    const payments = selectedSale.payment === "Due"
      ? [{ method: "Due", amount: selectedSale.paid, time: `${selectedSale.date} · ${selectedSale.time}` }]
      : [{ method: selectedSale.payment, amount: selectedSale.paid, time: `${selectedSale.date} · ${selectedSale.time}` }];
    return (
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-6 max-w-[1100px] mx-auto">
          {/* Header */}
          <div className="flex items-center gap-3 mb-6">
            <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Sales</Btn>
            <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
            <span className="text-[13px] font-medium text-[var(--foreground)] font-mono">{selectedSale.id}</span>
            <Badge variant={salesStatusBadge[selectedSale.status].v} dot>{salesStatusBadge[selectedSale.status].l}</Badge>
            <div className="flex-1" />
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.eye} size={13} />} onClick={() => setView("invoice")}>Invoice</Btn>
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.printer} size={13} />}>Print</Btn>
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.rotateCcw} size={13} />} onClick={() => setShowReturnModal(true)}>Return</Btn>
            {dueAmount > 0 && <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => setShowPaymentModal(true)}>Record payment</Btn>}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 space-y-5">
              {/* Sale info */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Sale information</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px]">
                  {[{ label: "Invoice", value: selectedSale.id, mono: true }, { label: "Date", value: selectedSale.date }, { label: "Time", value: selectedSale.time }, { label: "Cashier", value: selectedSale.cashier }, { label: "Store", value: "Main Store" }, { label: "Payment", value: selectedSale.payment }].map(f => (
                    <div key={f.label}><div className="text-[11px] text-[var(--muted-foreground)] mb-0.5">{f.label}</div><div className={`font-medium text-[var(--foreground)] ${f.mono ? "font-mono" : ""}`}>{f.value}</div></div>
                  ))}
                </div>
              </div>

              {/* Items */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)]"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Sale items</div></div>
                <table className="w-full text-[13px]">
                  <thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]"><th className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Product</th><th className="px-4 py-3 text-center text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Qty</th><th className="px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Unit Price</th><th className="px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Discount</th><th className="px-5 py-3 text-right text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Total</th></tr></thead>
                  <tbody>{selectedSale.items.map((item, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors"><td className="px-5 py-3"><div className="font-medium text-[var(--foreground)]">{item.name}</div><div className="font-mono text-[11px] text-[var(--muted-foreground)]">{item.sku}</div></td><td className="px-4 py-3 text-center text-[var(--foreground)]">{item.qty}</td><td className="px-4 py-3 text-right text-[var(--foreground)]">{fmt(item.price)}</td><td className="px-4 py-3 text-right text-[var(--success)]">{item.discount > 0 ? `−${fmt(item.discount)}` : "—"}</td><td className="px-5 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(item.price * item.qty - item.discount * item.qty)}</td></tr>)}</tbody>
                </table>
                <div className="border-t border-[var(--border)] px-5 py-4 bg-[var(--secondary)]">
                  <div className="flex justify-end"><div className="w-56 space-y-1.5 text-[13px]">
                    <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Subtotal</span><span>{fmt(c.sub)}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Discount</span><span className="text-[var(--success)]">−{fmt(c.disc)}</span></div>
                    <div className="flex justify-between text-[15px] font-bold border-t border-[var(--border)] pt-2"><span>Grand Total</span><span>{fmt(c.grand)}</span></div>
                  </div></div>
                </div>
              </div>
            </div>

            {/* Right column */}
            <div className="space-y-4">
              {/* Totals */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Payment summary</div>
                <div className="space-y-2 text-[13px]">
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Grand Total</span><span className="font-bold text-[var(--foreground)]">{fmt(c.grand)}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Paid</span><span className="text-[var(--success)] font-semibold">{fmt(selectedSale.paid)}</span></div>
                  {dueAmount > 0 && <div className="flex justify-between border-t border-[var(--border)] pt-2"><span className="text-[var(--warning)]">Due remaining</span><span className="text-[var(--warning)] font-bold">{fmt(dueAmount)}</span></div>}
                </div>
                {dueAmount > 0 && <Btn variant="primary" size="sm" className="w-full mt-3" onClick={() => setShowPaymentModal(true)}>Record payment</Btn>}
              </div>

              {/* Payment history */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Payment history</div>
                <div className="space-y-2">
                  {payments.map((p, i) => (
                    <div key={i} className="flex items-center justify-between py-2 border-b border-[var(--border)] last:border-b-0">
                      <div><div className="text-[13px] font-medium text-[var(--foreground)]">{p.method}</div><div className="text-[11px] text-[var(--muted-foreground)]">{p.time}</div></div>
                      <div className="text-[13px] font-semibold text-[var(--foreground)]">{fmt(p.amount)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Customer */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Customer</div>
                <div className="text-[13px] font-medium text-[var(--foreground)]">{selectedSale.customer}</div>
                {selectedSale.phone && <div className="text-[12px] text-[var(--muted-foreground)] mt-0.5">{selectedSale.phone}</div>}
                {selectedSale.address && <div className="text-[12px] text-[var(--muted-foreground)] mt-0.5">{selectedSale.address}</div>}
                {selectedSale.customerDue && <div className="mt-2 text-[12px] font-medium text-[var(--warning)]">Outstanding due: {fmt(selectedSale.customerDue)}</div>}
              </div>
            </div>
          </div>
        </div>

        {/* Return modal */}
        <Modal open={showReturnModal} onClose={() => setShowReturnModal(false)} title="Return items" size="md">
          <div className="space-y-3 mb-4">
            {selectedSale.items.map((item, i) => (
              <div key={i} className="flex items-center gap-4 border border-[var(--border)] rounded-lg p-3">
                <div className="flex-1 min-w-0"><div className="text-[13px] font-medium text-[var(--foreground)]">{item.name}</div><div className="text-[11px] text-[var(--muted-foreground)]">Purchased: {item.qty}</div></div>
                <div className="flex items-center gap-2 text-[12px] text-[var(--muted-foreground)]">Return:
                  <div className="flex items-center border border-[var(--border)] rounded-lg overflow-hidden">
                    <button onClick={() => setReturnQtys(p => ({ ...p, [item.sku]: Math.max(0, (p[item.sku] || 0) - 1) }))} className="h-7 w-7 flex items-center justify-center hover:bg-[var(--secondary)] transition-colors"><Icon d={icons.minus} size={11} /></button>
                    <span className="w-8 text-center text-[13px] font-medium text-[var(--foreground)]">{returnQtys[item.sku] || 0}</span>
                    <button onClick={() => setReturnQtys(p => ({ ...p, [item.sku]: Math.min(item.qty, (p[item.sku] || 0) + 1) }))} className="h-7 w-7 flex items-center justify-center hover:bg-[var(--secondary)] transition-colors"><Icon d={icons.plus} size={11} /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mb-4">
            <div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Return reason</div>
            <div className="flex flex-wrap gap-2">{["Damaged", "Customer request", "Wrong item", "Other"].map(r => <button key={r} onClick={() => setReturnReason(r)} className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-all ${returnReason === r ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{r}</button>)}</div>
          </div>
          <div className="bg-[var(--secondary)] rounded-lg p-3 mb-4">
            <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Return value</span><span className="font-semibold text-[var(--foreground)]">{fmt(selectedSale.items.reduce((s, i) => s + (i.price - i.discount) * (returnQtys[i.sku] || 0), 0))}</span></div>
          </div>
          <div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Refund method</div>
          <div className="flex flex-wrap gap-2 mb-4">{["Original payment", "Cash", "bKash", "Nagad"].map(m => <button key={m} className="px-3 py-1.5 rounded-lg text-[12px] border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all">{m}</button>)}</div>
          <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setShowReturnModal(false)}>Cancel</Btn><Btn variant="primary" onClick={() => setShowReturnModal(false)}>Confirm return</Btn></div>
        </Modal>

        {/* Record payment modal */}
        <Modal open={showPaymentModal} onClose={() => setShowPaymentModal(false)} title="Record payment" size="sm">
          <div className="bg-[var(--secondary)] rounded-lg p-3 mb-4 space-y-1.5 text-[13px]">
            <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Invoice total</span><span className="font-semibold">{fmt(c.grand)}</span></div>
            <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Paid</span><span className="text-[var(--success)] font-semibold">{fmt(selectedSale.paid)}</span></div>
            <div className="flex justify-between border-t border-[var(--border)] pt-1.5"><span className="text-[var(--warning)]">Remaining due</span><span className="text-[var(--warning)] font-bold">{fmt(dueAmount)}</span></div>
          </div>
          <div className="space-y-3">
            <Input label="Amount" type="number" placeholder={String(dueAmount)} value={payAmount} onChange={e => setPayAmount(e.target.value)} />
            <div><div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Payment method</div><div className="flex flex-wrap gap-2">{["Cash", "bKash", "Nagad", "Card", "Bank"].map(m => <button key={m} onClick={() => setPayMethod(m)} className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-all ${payMethod === m ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{m}</button>)}</div></div>
          </div>
          <div className="flex gap-2 justify-end mt-5"><Btn variant="secondary" onClick={() => setShowPaymentModal(false)}>Cancel</Btn><Btn variant="primary" onClick={() => setShowPaymentModal(false)}>Record payment</Btn></div>
        </Modal>
      </div>
    );
  }

  // Sales list view
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        {/* Page header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div><h1 className="text-[20px] font-semibold tracking-tight text-[var(--foreground)]">Sales</h1><p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">View and manage completed sales.</p></div>
          <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.zap} size={13} />} onClick={() => onNavigate("pos")}>New Sale</Btn>
        </div>

        {/* KPI cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[{ label: "Today's Sales", value: "৳ 2,84,500" }, { label: "Transactions", value: "47" }, { label: "Paid", value: "৳ 2,56,000" }, { label: "Due", value: "৳ 28,500" }].map(c => (
            <div key={c.label} className="border border-[var(--border)] rounded-xl p-4 bg-[var(--card)]">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">{c.label}</div>
              <div className="text-[22px] font-semibold text-[var(--foreground)] tracking-tight">{c.value}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 flex-wrap">
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search invoice, customer, product…" iconLeft={<Icon d={icons.search} size={13} />} className="w-64" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["Today", "Yesterday", "7 days", "30 days"].map(d => <button key={d} onClick={() => setFilterDate(d)} className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${filterDate === d ? "bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] shadow-sm" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{d}</button>)}
          </div>
          <div className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[var(--border)] text-[12px] text-[var(--muted-foreground)] cursor-pointer hover:bg-[var(--secondary)] transition-colors">
            Status <Icon d={icons.chevronDown} size={12} />
          </div>
          <div className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[var(--border)] text-[12px] text-[var(--muted-foreground)] cursor-pointer hover:bg-[var(--secondary)] transition-colors">
            Payment <Icon d={icons.chevronDown} size={12} />
          </div>
          <div className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[var(--border)] text-[12px] text-[var(--muted-foreground)] cursor-pointer hover:bg-[var(--secondary)] transition-colors">
            Cashier <Icon d={icons.chevronDown} size={12} />
          </div>
          <div className="flex-1" />
          <div className="text-[12px] text-[var(--muted-foreground)]">
            <strong className="text-[var(--foreground)]">{filtered.length} sales</strong>
            {(searchQ || filterDate !== "Today") && <span> · Filtered: {[filterDate, searchQ].filter(Boolean).join(" · ")}</span>}
          </div>
          {searchQ && <button onClick={() => setSearchQ("")} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center gap-1"><Icon d={icons.x} size={12} />Clear</button>}
        </div>

        {/* Table */}
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.receipt} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No sales found</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">Try changing your filters or create a new sale.</div>
            <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.zap} size={13} />} onClick={() => onNavigate("pos")}>New Sale</Btn>
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border)] overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--secondary)]">
                  <th className="w-9 px-4 py-3"><Checkbox checked={selectedRows.length === filtered.length} onChange={() => setSelectedRows(selectedRows.length === filtered.length ? [] : filtered.map(s => s.id))} /></th>
                  {["Invoice", "Customer", "Items", "Total", "Paid", "Due", "Payment", "Cashier", "Time", "Status", ""].map(h => (
                    <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${h === "Total" || h === "Paid" || h === "Due" ? "text-right" : "text-left"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((s, i) => {
                  const c = saleCalc(s);
                  const dueAmt = c.grand - s.paid;
                  return (
                    <tr key={s.id} onClick={() => openDetail(s)} className={`border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors ${i % 2 === 0 ? "" : ""}`}>
                      <td className="px-4 py-3" onClick={e => e.stopPropagation()}><Checkbox checked={selectedRows.includes(s.id)} onChange={() => setSelectedRows(p => p.includes(s.id) ? p.filter(x => x !== s.id) : [...p, s.id])} /></td>
                      <td className="px-4 py-3 font-mono text-[12px] text-[var(--foreground)] whitespace-nowrap">{s.id}</td>
                      <td className="px-4 py-3"><div className="text-[var(--foreground)] font-medium truncate max-w-[140px]">{s.customer}</div>{s.phone && <div className="text-[11px] text-[var(--muted-foreground)]">{s.phone}</div>}</td>
                      <td className="px-4 py-3 text-[var(--muted-foreground)]">{s.items.length} items</td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(c.grand)}</td>
                      <td className="px-4 py-3 text-right text-[var(--success)]">{fmt(s.paid)}</td>
                      <td className="px-4 py-3 text-right">{dueAmt > 0 ? <span className="text-[var(--warning)] font-medium">{fmt(dueAmt)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                      <td className="px-4 py-3 text-[var(--muted-foreground)]">{s.payment}</td>
                      <td className="px-4 py-3 text-[var(--muted-foreground)]">{s.cashier}</td>
                      <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap">{s.time}</td>
                      <td className="px-4 py-3"><Badge variant={salesStatusBadge[s.status].v} dot>{salesStatusBadge[s.status].l}</Badge></td>
                      <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                        <button className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"><Icon d={icons.moreVertical} size={15} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--border)] bg-[var(--secondary)]">
              <span className="text-[12px] text-[var(--muted-foreground)]">Showing {filtered.length} of 47 sales today</span>
              <div className="flex items-center gap-1">
                <button className="h-7 w-7 flex items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--background)] transition-colors disabled:opacity-40" disabled><Icon d={icons.chevronLeft} size={13} /></button>
                {[1, 2, 3].map(p => <button key={p} className={`h-7 min-w-7 px-2 flex items-center justify-center rounded-md text-[12px] transition-colors ${p === 1 ? "bg-[var(--foreground)] text-[var(--background)]" : "border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--background)]"}`}>{p}</button>)}
                <span className="text-[12px] text-[var(--muted-foreground)] px-1">…</span>
                <button className="h-7 w-7 flex items-center justify-center rounded-md border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--background)] transition-colors"><Icon d={icons.chevronRight} size={13} /></button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SHARED PRIMITIVES
// ══════════════════════════════════════════════════════════════════════════════
