import { Badge, BadgeVariant, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { FilterBar, FilterChip, KpiRow, PageHeader, Pagination, TableWrap } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export type OrderStatus = "new" | "confirmed" | "preparing" | "ready" | "out_for_delivery" | "delivered" | "cancelled" | "payment_failed";
export type OrderPayStatus = "paid" | "pending" | "failed" | "due";
export type DeliveryMethod = "Home Delivery" | "Express" | "Store Pickup";

export interface OrderItem { name: string; sku: string; qty: number; unitPrice: number; discount: number; }
export interface OnlineOrder {
  id: string; customer: string; customerId: string; phone: string;
  address: string; area: string; city: string; postalCode: string;
  items: OrderItem[]; subtotal: number; deliveryFee: number; discount: number; total: number;
  payMethod: string; payStatus: OrderPayStatus; payRef: string;
  deliveryMethod: DeliveryMethod; status: OrderStatus; date: string; time: string;
  notes?: string;
}

export const orderStatusMap: Record<OrderStatus, { v: BadgeVariant; l: string }> = {
  new: { v: "info", l: "New" }, confirmed: { v: "default", l: "Confirmed" },
  preparing: { v: "warning", l: "Preparing" }, ready: { v: "partial", l: "Ready" },
  out_for_delivery: { v: "info", l: "Out for Delivery" }, delivered: { v: "success", l: "Delivered" },
  cancelled: { v: "error", l: "Cancelled" }, payment_failed: { v: "error", l: "Payment Failed" },
};
export const orderPayMap: Record<OrderPayStatus, { v: BadgeVariant; l: string }> = {
  paid: { v: "success", l: "Paid" }, pending: { v: "warning", l: "Pending" },
  failed: { v: "error", l: "Failed" }, due: { v: "partial", l: "Due" },
};

export const orderNextAction: Partial<Record<OrderStatus, { label: string; next: OrderStatus }>> = {
  new: { label: "Confirm Order", next: "confirmed" },
  confirmed: { label: "Start Preparing", next: "preparing" },
  preparing: { label: "Mark Ready", next: "ready" },
  ready: { label: "Assign Delivery", next: "out_for_delivery" },
  out_for_delivery: { label: "Mark Delivered", next: "delivered" },
};

export const allOrders: OnlineOrder[] = [
  { id: "ORD-4821", customer: "Farhan Ahmed", customerId: "CUS-002844", phone: "01712 345678", address: "House 12, Road 4", area: "Mirpur", city: "Dhaka", postalCode: "1216", items: [{ name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", qty: 1, unitPrice: 4800, discount: 0 }, { name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", qty: 3, unitPrice: 150, discount: 0 }, { name: "Walton Switch 2 Gang", sku: "WAL-SW-2G", qty: 2, unitPrice: 180, discount: 0 }], subtotal: 5610, deliveryFee: 100, discount: 0, total: 5710, payMethod: "SSLCommerz", payStatus: "paid", payRef: "SSL-20260904-4821", deliveryMethod: "Home Delivery", status: "new", date: "4 Sep 2026", time: "2:14 PM", notes: "Customer requested delivery after 6 PM." },
  { id: "ORD-4820", customer: "Nusrat Jahan", customerId: "CUS-002840", phone: "01812 456789", address: "Flat 3A, Block C", area: "Dhanmondi", city: "Dhaka", postalCode: "1209", items: [{ name: "Vision Table Fan 12\"", sku: "VIS-TF-12", qty: 1, unitPrice: 2450, discount: 200 }, { name: "Electrical Holder B22", sku: "EH-B22-STD", qty: 4, unitPrice: 45, discount: 0 }], subtotal: 2630, deliveryFee: 80, discount: 200, total: 2510, payMethod: "SSLCommerz", payStatus: "paid", payRef: "SSL-20260904-4820", deliveryMethod: "Home Delivery", status: "confirmed", date: "4 Sep 2026", time: "1:52 PM" },
  { id: "ORD-4819", customer: "Tanvir Islam", customerId: "CUS-002843", phone: "01912 567890", address: "Plot 5, Sector 7", area: "Uttara", city: "Dhaka", postalCode: "1230", items: [{ name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", qty: 2, unitPrice: 4800, discount: 0 }, { name: "Butterfly Socket 3 Pin", sku: "BUT-SOC-3P", qty: 4, unitPrice: 130, discount: 0 }, { name: "Havells Cable 2.5mm", sku: "HAV-CAB-25", qty: 2, unitPrice: 620, discount: 0 }], subtotal: 11400, deliveryFee: 150, discount: 0, total: 11550, payMethod: "SSLCommerz", payStatus: "paid", payRef: "SSL-20260904-4819", deliveryMethod: "Express", status: "preparing", date: "4 Sep 2026", time: "11:30 AM" },
  { id: "ORD-4818", customer: "Karim Traders", customerId: "CUS-002838", phone: "01611 678901", address: "Plot 5", area: "Uttara", city: "Dhaka", postalCode: "1230", items: [{ name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", qty: 10, unitPrice: 150, discount: 0 }], subtotal: 1500, deliveryFee: 0, discount: 0, total: 1500, payMethod: "SSLCommerz", payStatus: "paid", payRef: "SSL-20260904-4818", deliveryMethod: "Store Pickup", status: "ready", date: "3 Sep 2026", time: "4:00 PM" },
  { id: "ORD-4817", customer: "Salma Begum", customerId: "CUS-002842", phone: "01511 789012", address: "House 8, Lane 3", area: "Mohammadpur", city: "Dhaka", postalCode: "1207", items: [{ name: "Panasonic Wall Fan 16\"", sku: "PAN-WF-16", qty: 1, unitPrice: 3600, discount: 0 }], subtotal: 3600, deliveryFee: 100, discount: 0, total: 3700, payMethod: "SSLCommerz", payStatus: "failed", payRef: "", deliveryMethod: "Home Delivery", status: "payment_failed", date: "3 Sep 2026", time: "10:15 AM" },
  { id: "ORD-4816", customer: "Rahim Electronics", customerId: "CUS-002841", phone: "01712 345678", address: "House 12, Road 4", area: "Mirpur", city: "Dhaka", postalCode: "1216", items: [{ name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", qty: 3, unitPrice: 4800, discount: 0 }], subtotal: 14400, deliveryFee: 200, discount: 0, total: 14600, payMethod: "SSLCommerz", payStatus: "paid", payRef: "SSL-20260903-4816", deliveryMethod: "Home Delivery", status: "out_for_delivery", date: "3 Sep 2026", time: "9:00 AM" },
];

export const orderTimeline = [
  { time: "4 Sep · 2:14 PM", label: "Order placed", done: true },
  { time: "4 Sep · 2:16 PM", label: "Payment confirmed", done: true },
  { time: "4 Sep · 2:25 PM", label: "Order confirmed", done: true },
  { time: "4 Sep · 3:10 PM", label: "Preparing", done: false },
  { time: "Pending", label: "Out for Delivery", done: false },
  { time: "Pending", label: "Delivered", done: false },
];

export type OrderView = "list" | "detail";

export function OnlineOrdersPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<OrderView>("list");
  const [selected, setSelected] = useState<OnlineOrder | null>(null);
  const [orderStatuses, setOrderStatuses] = useState<Record<string, OrderStatus>>({});
  const [cancelOpen, setCancelOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");

  const getStatus = (o: OnlineOrder): OrderStatus => orderStatuses[o.id] ?? o.status;

  const filtered = allOrders.filter(o => {
    const q = searchQ.toLowerCase();
    const mQ = !q || o.id.toLowerCase().includes(q) || o.customer.toLowerCase().includes(q) || o.phone.includes(q);
    const mS = filterStatus === "all" || getStatus(o) === filterStatus;
    return mQ && mS;
  });

  const advance = (o: OnlineOrder) => {
    const next = orderNextAction[getStatus(o)];
    if (next) setOrderStatuses(p => ({ ...p, [o.id]: next.next }));
  };

  if (view === "detail" && selected) {
    const status = getStatus(selected);
    const nextAction = orderNextAction[status];
    return (
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-6 max-w-[1100px] mx-auto">
          <div className="flex items-center gap-3 mb-6">
            <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Orders</Btn>
            <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
            <span className="text-[13px] font-mono font-medium text-[var(--foreground)]">#{selected.id}</span>
            <Badge variant={orderStatusMap[status].v} dot>{orderStatusMap[status].l}</Badge>
            <Badge variant={orderPayMap[selected.payStatus].v}>{orderPayMap[selected.payStatus].l}</Badge>
            <div className="flex-1" />
            {status !== "cancelled" && status !== "delivered" && status !== "payment_failed" && (
              <Btn variant="ghost" size="sm" onClick={() => setCancelOpen(true)}>Cancel</Btn>
            )}
            {nextAction && <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.check} size={13} />} onClick={() => { advance(selected); setSelected({ ...selected }); }}>{nextAction.label}</Btn>}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 space-y-5">
              {/* Payment failed banner */}
              {selected.payStatus === "failed" && (
                <div className="border border-[var(--error-border)] bg-[var(--error-bg)] rounded-xl px-5 py-4">
                  <div className="text-[13px] font-semibold text-[var(--error)] mb-1">Payment Failed</div>
                  <div className="text-[12px] text-[var(--muted-foreground)]">The payment could not be confirmed. Amount: {fmt(selected.total)}. The order will not be processed until payment is resolved.</div>
                </div>
              )}
              {/* Order items */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)]"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Order items</div></div>
                <table className="w-full text-[13px]">
                  <thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Product","SKU","Qty","Unit Price","Discount","Total"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Qty","Unit Price","Discount","Total"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                  <tbody>{selected.items.map((item, i) => (
                    <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors">
                      <td className="px-4 py-3 font-medium text-[var(--foreground)]">{item.name}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[var(--muted-foreground)]">{item.sku}</td>
                      <td className="px-4 py-3 text-right text-[var(--foreground)]">{item.qty}</td>
                      <td className="px-4 py-3 text-right text-[var(--foreground)]">{fmt(item.unitPrice)}</td>
                      <td className="px-4 py-3 text-right">{item.discount > 0 ? <span className="text-[var(--success)]">−{fmt(item.discount)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td>
                      <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(item.qty * item.unitPrice - item.discount)}</td>
                    </tr>
                  ))}</tbody>
                </table>
                <div className="border-t border-[var(--border)] px-5 py-4 bg-[var(--secondary)] flex justify-end">
                  <div className="w-52 space-y-1.5 text-[13px]">
                    <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Subtotal</span><span>{fmt(selected.subtotal)}</span></div>
                    <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Delivery fee</span><span>{fmt(selected.deliveryFee)}</span></div>
                    {selected.discount > 0 && <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Discount</span><span className="text-[var(--success)]">−{fmt(selected.discount)}</span></div>}
                    <div className="flex justify-between font-bold text-[15px] border-t border-[var(--border)] pt-2"><span>Grand Total</span><span>{fmt(selected.total)}</span></div>
                  </div>
                </div>
              </div>
              {/* Timeline */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Order timeline</div>
                <div className="space-y-0">
                  {orderTimeline.map((step, i) => (
                    <div key={i} className="flex gap-4">
                      <div className="flex flex-col items-center">
                        <div className={`h-6 w-6 rounded-full border-2 flex items-center justify-center shrink-0 ${step.done ? "bg-[var(--foreground)] border-[var(--foreground)]" : "bg-[var(--background)] border-[var(--border)]"}`}>
                          {step.done && <Icon d={icons.check} size={10} stroke={2.5} />}
                        </div>
                        {i < orderTimeline.length - 1 && <div className={`w-px flex-1 min-h-[24px] ${step.done ? "bg-[var(--foreground)]" : "bg-[var(--border)]"}`} />}
                      </div>
                      <div className="pb-5">
                        <div className={`text-[13px] font-medium ${step.done ? "text-[var(--foreground)]" : "text-[var(--muted-foreground)]"}`}>{step.label}</div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">{step.time}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            {/* Right panel */}
            <div className="space-y-4">
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Customer</div>
                <div className="space-y-2 text-[13px]">
                  <div className="font-semibold text-[var(--foreground)]">{selected.customer}</div>
                  <div className="font-mono text-[12px] text-[var(--muted-foreground)]">{selected.phone}</div>
                  <div className="font-mono text-[10px] text-[var(--muted-foreground)]">{selected.customerId}</div>
                  <button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors" onClick={() => onNavigate("customers")}>View customer →</button>
                </div>
              </div>
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Delivery</div>
                <div className="space-y-2 text-[13px]">
                  <div><div className="text-[11px] text-[var(--muted-foreground)]">Method</div><div className="font-medium text-[var(--foreground)]">{selected.deliveryMethod}</div></div>
                  <div><div className="text-[11px] text-[var(--muted-foreground)]">Address</div><div className="text-[var(--foreground)]">{selected.address}</div><div className="text-[var(--muted-foreground)]">{selected.area}, {selected.city} {selected.postalCode}</div></div>
                  <div><div className="text-[11px] text-[var(--muted-foreground)]">Fee</div><div className="text-[var(--foreground)]">{fmt(selected.deliveryFee)}</div></div>
                </div>
                {(status === "ready" || status === "out_for_delivery") && <button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] mt-2 transition-colors" onClick={() => onNavigate("delivery")}>View in delivery →</button>}
              </div>
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Payment</div>
                <div className="space-y-2 text-[13px]">
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Method</span><span>{selected.payMethod}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Status</span><Badge variant={orderPayMap[selected.payStatus].v}>{orderPayMap[selected.payStatus].l}</Badge></div>
                  {selected.payRef && <div><div className="text-[11px] text-[var(--muted-foreground)]">Transaction</div><div className="font-mono text-[11px] text-[var(--foreground)]">{selected.payRef}</div></div>}
                </div>
              </div>
              {selected.notes && (
                <div className="border border-[var(--border)] rounded-xl bg-[var(--secondary)] p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">Internal notes</div>
                  <p className="text-[12px] text-[var(--muted-foreground)] leading-relaxed">{selected.notes}</p>
                </div>
              )}
            </div>
          </div>
        </div>
        <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel order?" size="sm">
          <p className="text-[13px] text-[var(--muted-foreground)] mb-3">Are you sure you want to cancel this order?</p>
          {selected.payStatus === "paid" && <div className="bg-[var(--warning-bg)] border border-[var(--warning-border)] rounded-lg px-4 py-3 text-[12px] text-[var(--warning)] mb-4">Any eligible refund will be handled through the payment/refund workflow.</div>}
          <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setCancelOpen(false)}>Keep Order</Btn><Btn variant="destructive" onClick={() => { setCancelOpen(false); setOrderStatuses(p => ({ ...p, [selected.id]: "cancelled" })); setView("list"); }}>Cancel Order</Btn></div>
        </Modal>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        <PageHeader title="Orders" subtitle="Manage online customer orders and fulfillment." actions={<><Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.filter} size={13} />}>Filter</Btn><Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.arrowDown} size={13} />}>Export</Btn></>} />
        <KpiRow cards={[{ label: "New Orders", value: "12", warn: true }, { label: "Preparing", value: "8" }, { label: "Out for Delivery", value: "5" }, { label: "Today's Online Sales", value: "৳ 1,84,500" }]} />
        <FilterBar>
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search order, customer or phone…" iconLeft={<Icon d={icons.search} size={13} />} className="w-72" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["all","new","confirmed","preparing","ready","out_for_delivery","delivered","cancelled"].map(f => (
              <FilterChip key={f} label={f === "all" ? "All" : orderStatusMap[f as OrderStatus]?.l || f} active={filterStatus === f} onClick={() => setFilterStatus(f)} />
            ))}
          </div>
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> orders</span>
        </FilterBar>
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.orders} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No online orders</div>
            <div className="text-[13px] text-[var(--muted-foreground)]">New orders from the customer app will appear here.</div>
          </div>
        ) : (
          <TableWrap
            head={[{ label: "Order" }, { label: "Customer" }, { label: "Items" }, { label: "Total", right: true }, { label: "Payment" }, { label: "Delivery" }, { label: "Status" }, { label: "Date" }, { label: "" }]}
            footer={<><span className="text-[12px] text-[var(--muted-foreground)]">{filtered.length} orders</span><Pagination total={filtered.length} /></>}
          >
            {filtered.map(o => {
              const status = getStatus(o);
              return (
                <tr key={o.id} onClick={() => { setSelected(o); setView("detail"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[12px] font-semibold text-[var(--foreground)]">#{o.id}</span>
                      {status === "new" && <span className="h-1.5 w-1.5 rounded-full bg-[var(--info)] animate-pulse" />}
                    </div>
                  </td>
                  <td className="px-4 py-3"><div className="font-medium text-[var(--foreground)]">{o.customer}</div><div className="font-mono text-[11px] text-[var(--muted-foreground)]">{o.phone}</div></td>
                  <td className="px-4 py-3 text-[var(--muted-foreground)]">{o.items.reduce((s, i) => s + i.qty, 0)} items</td>
                  <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(o.total)}</td>
                  <td className="px-4 py-3"><Badge variant={orderPayMap[o.payStatus].v}>{orderPayMap[o.payStatus].l}</Badge></td>
                  <td className="px-4 py-3 text-[var(--muted-foreground)] text-[12px]">{o.deliveryMethod}</td>
                  <td className="px-4 py-3"><Badge variant={orderStatusMap[status].v} dot>{orderStatusMap[status].l}</Badge></td>
                  <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap text-[12px]">{o.date}</td>
                  <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                    {orderNextAction[status] && <button onClick={() => advance(o)} className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] whitespace-nowrap transition-colors">{orderNextAction[status]!.label} →</button>}
                  </td>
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
// PROMPT 15 — DELIVERY MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

