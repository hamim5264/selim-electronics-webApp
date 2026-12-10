import { Badge, BadgeVariant, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { DeliveryMethod, OrderPayStatus, orderPayMap } from "../orders/OnlineOrdersPage";
import { DropFilter, FilterBar, FilterChip, KpiRow, PageHeader, Pagination, SelectField, TableWrap } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export type DeliveryStatus = "pending" | "assigned" | "out_for_delivery" | "delivered" | "failed" | "rescheduled" | "cancelled";
export interface Delivery {
  id: string; orderId: string; customer: string; phone: string;
  address: string; area: string; city: string; postalCode: string;
  items: number; total: number; payStatus: OrderPayStatus;
  deliveryMethod: DeliveryMethod; assignedTo: string;
  status: DeliveryStatus; expected: string; notes?: string;
  cashOnDelivery?: boolean; codAmount?: number;
}

export const deliveryStatusMap: Record<DeliveryStatus, { v: BadgeVariant; l: string }> = {
  pending: { v: "muted", l: "Pending" }, assigned: { v: "info", l: "Assigned" },
  out_for_delivery: { v: "warning", l: "Out for Delivery" }, delivered: { v: "success", l: "Delivered" },
  failed: { v: "error", l: "Failed" }, rescheduled: { v: "partial", l: "Rescheduled" }, cancelled: { v: "error", l: "Cancelled" },
};

export const allDeliveries: Delivery[] = [
  { id: "DEL-004821", orderId: "ORD-4821", customer: "Farhan Ahmed", phone: "01712 345678", address: "House 12, Road 4", area: "Mirpur", city: "Dhaka", postalCode: "1216", items: 4, total: 5710, payStatus: "paid", deliveryMethod: "Home Delivery", assignedTo: "Rahim", status: "out_for_delivery", expected: "Today · 6 PM" },
  { id: "DEL-004820", orderId: "ORD-4820", customer: "Nusrat Jahan", phone: "01812 456789", address: "Flat 3A, Block C", area: "Dhanmondi", city: "Dhaka", postalCode: "1209", items: 2, total: 2510, payStatus: "paid", deliveryMethod: "Home Delivery", assignedTo: "Mahbub", status: "assigned", expected: "Today · 4 PM" },
  { id: "DEL-004819", orderId: "ORD-4819", customer: "Tanvir Islam", phone: "01912 567890", address: "Plot 5, Sector 7", area: "Uttara", city: "Dhaka", postalCode: "1230", items: 6, total: 11550, payStatus: "paid", deliveryMethod: "Express", assignedTo: "Karim", status: "pending", expected: "Today · 2 PM" },
  { id: "DEL-004815", orderId: "ORD-4815", customer: "Ratan Das", phone: "01611 234567", address: "House 3, Rd 12", area: "Mohammadpur", city: "Dhaka", postalCode: "1207", items: 2, total: 8400, payStatus: "due", deliveryMethod: "Home Delivery", assignedTo: "Rahim", status: "failed", expected: "3 Sep · 3 PM", cashOnDelivery: true, codAmount: 8400, notes: "Customer unavailable at address." },
  { id: "DEL-004813", orderId: "ORD-4813", customer: "Salim Mia", phone: "01512 345678", address: "House 8A", area: "Motijheel", city: "Dhaka", postalCode: "1000", items: 1, total: 4200, payStatus: "paid", deliveryMethod: "Home Delivery", assignedTo: "Karim", status: "delivered", expected: "3 Sep · 1 PM" },
];

export const deliveryTimeline = [
  { time: "4 Sep · 3:00 PM", label: "Order ready", done: true },
  { time: "4 Sep · 3:15 PM", label: "Assigned to Rahim", done: true },
  { time: "4 Sep · 3:40 PM", label: "Picked up", done: true },
  { time: "4 Sep · 3:45 PM", label: "Out for delivery", done: true },
  { time: "Pending", label: "Delivered", done: false },
];

export const deliveryStaff = ["Rahim", "Mahbub", "Karim"];

export type DeliveryView = "list" | "detail";

export function DeliveryPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<DeliveryView>("list");
  const [selected, setSelected] = useState<Delivery | null>(null);
  const [deliveryStatuses, setDeliveryStatuses] = useState<Record<string, DeliveryStatus>>({});
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<Delivery | null>(null);
  const [markDeliveredOpen, setMarkDeliveredOpen] = useState(false);
  const [failOpen, setFailOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [assignStaff, setAssignStaff] = useState("Rahim");
  const [assignMethod, setAssignMethod] = useState<DeliveryMethod>("Home Delivery");
  const [assignDate, setAssignDate] = useState("2026-09-04");
  const [assignTime, setAssignTime] = useState("18:00");
  const [deliveredBy, setDeliveredBy] = useState("");
  const [deliveredNote, setDeliveredNote] = useState("");
  const [failReason, setFailReason] = useState("Customer unavailable");
  const [reschedDate, setReschedDate] = useState("2026-09-05");
  const [reschedTime, setReschedTime] = useState("14:00");

  const getStatus = (d: Delivery): DeliveryStatus => deliveryStatuses[d.id] ?? d.status;

  const filtered = allDeliveries.filter(d => {
    const q = searchQ.toLowerCase();
    const mQ = !q || d.id.toLowerCase().includes(q) || d.customer.toLowerCase().includes(q) || d.phone.includes(q) || d.orderId.toLowerCase().includes(q);
    const mS = filterStatus === "all" || getStatus(d) === filterStatus;
    return mQ && mS;
  });

  const openAssign = (d: Delivery) => { setAssignTarget(d); setAssignOpen(true); };

  if (view === "detail" && selected) {
    const status = getStatus(selected);
    return (
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-6 max-w-[1000px] mx-auto">
          <div className="flex items-center gap-3 mb-6">
            <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Delivery</Btn>
            <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
            <span className="text-[13px] font-mono font-medium text-[var(--foreground)]">#{selected.id}</span>
            <Badge variant={deliveryStatusMap[status].v} dot>{deliveryStatusMap[status].l}</Badge>
            <div className="flex-1" />
            {status === "assigned" && <Btn variant="secondary" size="sm" onClick={() => setDeliveryStatuses(p => ({ ...p, [selected.id]: "out_for_delivery" }))}>Start Delivery</Btn>}
            {status === "out_for_delivery" && <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.check} size={13} />} onClick={() => setMarkDeliveredOpen(true)}>Mark Delivered</Btn>}
            {(status === "pending" || status === "assigned") && <Btn variant="primary" size="sm" onClick={() => openAssign(selected)}>Assign Delivery</Btn>}
            {status === "out_for_delivery" && <Btn variant="ghost" size="sm" onClick={() => setFailOpen(true)}>Mark Failed</Btn>}
            {status === "failed" && <Btn variant="secondary" size="sm" onClick={() => setRescheduleOpen(true)}>Reschedule</Btn>}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 space-y-5">
              {status === "failed" && (
                <div className="border border-[var(--error-border)] bg-[var(--error-bg)] rounded-xl px-5 py-4">
                  <div className="text-[13px] font-semibold text-[var(--error)] mb-1">Delivery Failed</div>
                  <div className="text-[12px] text-[var(--muted-foreground)] mb-3">{selected.notes || "Delivery could not be completed."}</div>
                  <div className="flex gap-2"><Btn variant="secondary" size="sm" onClick={() => setRescheduleOpen(true)}>Reschedule</Btn></div>
                </div>
              )}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Delivery information</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px]">
                  {[{ label: "Delivery ID", value: `#${selected.id}`, mono: true }, { label: "Order", value: `#${selected.orderId}`, mono: true }, { label: "Method", value: selected.deliveryMethod }, { label: "Assigned to", value: selected.assignedTo }, { label: "Expected", value: selected.expected }, { label: "Payment", value: <Badge variant={orderPayMap[selected.payStatus].v}>{orderPayMap[selected.payStatus].l}</Badge> }].map((f, i) => (
                    <div key={i}><div className="text-[11px] text-[var(--muted-foreground)] mb-0.5">{f.label}</div><div className={`font-medium text-[var(--foreground)] ${f.mono ? "font-mono text-[12px]" : ""}`}>{f.value}</div></div>
                  ))}
                </div>
                {selected.cashOnDelivery && (
                  <div className="mt-4 bg-[var(--warning-bg)] border border-[var(--warning-border)] rounded-lg px-4 py-3 flex justify-between items-center">
                    <div className="text-[12px] font-medium text-[var(--warning)]">Cash on Delivery</div>
                    <div className="text-[14px] font-bold text-[var(--foreground)]">{fmt(selected.codAmount || 0)} to collect</div>
                  </div>
                )}
              </div>
              {/* Timeline */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Delivery timeline</div>
                <div className="space-y-0">
                  {deliveryTimeline.map((step, i) => (
                    <div key={i} className="flex gap-4">
                      <div className="flex flex-col items-center">
                        <div className={`h-6 w-6 rounded-full border-2 flex items-center justify-center shrink-0 ${step.done ? "bg-[var(--foreground)] border-[var(--foreground)]" : "bg-[var(--background)] border-[var(--border)]"}`}>
                          {step.done && <Icon d={icons.check} size={10} stroke={2.5} />}
                        </div>
                        {i < deliveryTimeline.length - 1 && <div className={`w-px flex-1 min-h-[24px] ${step.done ? "bg-[var(--foreground)]" : "bg-[var(--border)]"}`} />}
                      </div>
                      <div className="pb-5"><div className={`text-[13px] font-medium ${step.done ? "text-[var(--foreground)]" : "text-[var(--muted-foreground)]"}`}>{step.label}</div><div className="text-[11px] text-[var(--muted-foreground)]">{step.time}</div></div>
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
                  <div className="text-[var(--muted-foreground)] text-[12px] leading-relaxed">{selected.address}<br />{selected.area}, {selected.city} {selected.postalCode}</div>
                </div>
              </div>
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Order</div>
                <div className="space-y-2 text-[13px]">
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Order</span><span className="font-mono text-[12px] font-medium text-[var(--foreground)]">#{selected.orderId}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Items</span><span>{selected.items} items</span></div>
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Total</span><span className="font-bold">{fmt(selected.total)}</span></div>
                </div>
                <button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] mt-2 transition-colors" onClick={() => onNavigate("orders")}>View order →</button>
              </div>
            </div>
          </div>
        </div>
        {/* Modals */}
        <Modal open={markDeliveredOpen} onClose={() => setMarkDeliveredOpen(false)} title="Mark as Delivered" size="sm">
          <div className="space-y-3 mb-5">
            <Input label="Received by (optional)" value={deliveredBy} onChange={e => setDeliveredBy(e.target.value)} placeholder="e.g. Farhan Ahmed" />
            <div><label className="text-[12px] font-medium text-[var(--foreground)]">Delivery note</label><textarea value={deliveredNote} onChange={e => setDeliveredNote(e.target.value)} rows={2} placeholder="Delivered successfully." className="mt-1.5 w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] placeholder:text-[var(--muted-foreground)] resize-none focus:outline-none focus:border-[var(--foreground)]" /></div>
          </div>
          <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setMarkDeliveredOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { setMarkDeliveredOpen(false); setDeliveryStatuses(p => ({ ...p, [selected.id]: "delivered" })); setView("list"); }}>Mark Delivered</Btn></div>
        </Modal>
        <Modal open={failOpen} onClose={() => setFailOpen(false)} title="Mark delivery as failed" size="sm">
          <SelectField label="Reason" value={failReason} onChange={setFailReason} options={["Customer unavailable","Wrong address","Customer refused","Other"].map(r => ({ value: r, label: r }))} />
          <div className="flex gap-2 justify-end mt-5"><Btn variant="secondary" onClick={() => setFailOpen(false)}>Cancel</Btn><Btn variant="destructive" onClick={() => { setFailOpen(false); setDeliveryStatuses(p => ({ ...p, [selected.id]: "failed" })); }}>Confirm Failed</Btn></div>
        </Modal>
        <Modal open={rescheduleOpen} onClose={() => setRescheduleOpen(false)} title="Reschedule Delivery" size="sm">
          <div className="space-y-3 mb-5">
            <Input label="New date" type="date" value={reschedDate} onChange={e => setReschedDate(e.target.value)} />
            <Input label="Time" type="time" value={reschedTime} onChange={e => setReschedTime(e.target.value)} />
            <SelectField label="Reason" value={failReason} onChange={setFailReason} options={["Customer unavailable","Customer request","Staff unavailable","Other"].map(r => ({ value: r, label: r }))} />
          </div>
          <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setRescheduleOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { setRescheduleOpen(false); setDeliveryStatuses(p => ({ ...p, [selected.id]: "rescheduled" })); }}>Reschedule Delivery</Btn></div>
        </Modal>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        <PageHeader title="Delivery" subtitle="Manage online order deliveries and fulfillment." actions={<><Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.filter} size={13} />}>Filter</Btn><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => assignTarget && setAssignOpen(true)}>Assign Delivery</Btn></>} />
        <KpiRow cards={[{ label: "Pending", value: "8", warn: true }, { label: "Ready for Delivery", value: "5" }, { label: "Out for Delivery", value: "7" }, { label: "Delivered Today", value: "32" }]} />
        <FilterBar>
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search order, customer or phone…" iconLeft={<Icon d={icons.search} size={13} />} className="w-72" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["all","pending","assigned","out_for_delivery","delivered","failed"].map(f => (
              <FilterChip key={f} label={f === "all" ? "All" : deliveryStatusMap[f as DeliveryStatus]?.l || f} active={filterStatus === f} onClick={() => setFilterStatus(f)} />
            ))}
          </div>
          <DropFilter label="Method" /><DropFilter label="Staff" /><DropFilter label="Area" />
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> deliveries</span>
        </FilterBar>
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.delivery} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No deliveries found</div>
            <div className="text-[13px] text-[var(--muted-foreground)]">Assigned online orders will appear here.</div>
          </div>
        ) : (
          <TableWrap
            head={[{ label: "Order" }, { label: "Customer" }, { label: "Area" }, { label: "Method" }, { label: "Assigned To" }, { label: "Status" }, { label: "Expected" }, { label: "" }]}
            footer={<><span className="text-[12px] text-[var(--muted-foreground)]">{filtered.length} deliveries</span><Pagination total={filtered.length} /></>}
          >
            {filtered.map(d => {
              const status = getStatus(d);
              return (
                <tr key={d.id} onClick={() => { setSelected(d); setView("detail"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                  <td className="px-4 py-3"><div className="font-mono text-[12px] font-semibold text-[var(--foreground)]">#{d.orderId}</div><div className="font-mono text-[10px] text-[var(--muted-foreground)]">#{d.id}</div></td>
                  <td className="px-4 py-3"><div className="font-medium text-[var(--foreground)]">{d.customer}</div><div className="font-mono text-[11px] text-[var(--muted-foreground)]">{d.phone}</div></td>
                  <td className="px-4 py-3 text-[var(--muted-foreground)] text-[12px]">{d.area}, {d.city}</td>
                  <td className="px-4 py-3 text-[var(--muted-foreground)] text-[12px]">{d.deliveryMethod}</td>
                  <td className="px-4 py-3 text-[var(--foreground)] font-medium">{d.assignedTo}</td>
                  <td className="px-4 py-3"><Badge variant={deliveryStatusMap[status].v} dot>{deliveryStatusMap[status].l}</Badge></td>
                  <td className="px-4 py-3 text-[var(--muted-foreground)] text-[12px] whitespace-nowrap">{d.expected}</td>
                  <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                    {status === "pending" && <button onClick={() => openAssign(d)} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors whitespace-nowrap">Assign →</button>}
                    {status === "out_for_delivery" && <button onClick={() => { setSelected(d); setMarkDeliveredOpen(true); }} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors whitespace-nowrap">Delivered →</button>}
                  </td>
                </tr>
              );
            })}
          </TableWrap>
        )}
      </div>
      {/* Assign modal */}
      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Assign Delivery" size="sm">
        {assignTarget && <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 mb-4 flex justify-between"><div className="font-mono text-[12px] font-medium text-[var(--foreground)]">#{assignTarget.orderId}</div><div className="text-[12px] text-[var(--muted-foreground)]">{assignTarget.customer} · {assignTarget.area}</div></div>}
        <div className="space-y-3 mb-5">
          <SelectField label="Delivery Staff" value={assignStaff} onChange={setAssignStaff} options={deliveryStaff.map(s => ({ value: s, label: s }))} />
          <div><div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Delivery method</div><div className="flex gap-2">{(["Home Delivery","Store Pickup"] as const).map(m => <button key={m} onClick={() => setAssignMethod(m)} className={`flex-1 h-9 rounded-lg border text-[12px] transition-all ${assignMethod === m ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{m}</button>)}</div></div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Input label="Expected date" type="date" value={assignDate} onChange={e => setAssignDate(e.target.value)} />
            <Input label="Expected time" type="time" value={assignTime} onChange={e => setAssignTime(e.target.value)} />
          </div>
        </div>
        <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setAssignOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => { setAssignOpen(false); if (assignTarget) setDeliveryStatuses(p => ({ ...p, [assignTarget.id]: "assigned" })); }}>Assign Delivery</Btn></div>
      </Modal>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 16 — EXPENSE MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

