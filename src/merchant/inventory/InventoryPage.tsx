import { Badge, BadgeVariant, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { DropFilter, FilterBar, FilterChip, KpiRow, PageHeader, Pagination, SelectField, TableWrap } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export type InvStatus = "in_stock" | "low_stock" | "out_of_stock";
export interface InvItem { id: number; name: string; sku: string; barcode: string; category: string; brand: string; stock: number; reserved: number; threshold: number; buyingPrice: number; sellingPrice: number; status: InvStatus; lastSupplier: string; }

export const invStatusMap: Record<InvStatus, { v: BadgeVariant; l: string }> = {
  in_stock: { v: "success", l: "In Stock" }, low_stock: { v: "warning", l: "Low Stock" }, out_of_stock: { v: "error", l: "Out of Stock" },
};

export const inventoryData: InvItem[] = [
  { id: 1, name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", barcode: "8901234567890", category: "Lighting", brand: "Philips", stock: 86, reserved: 4, threshold: 20, buyingPrice: 100, sellingPrice: 150, status: "in_stock", lastSupplier: "Philips Bangladesh Ltd." },
  { id: 2, name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", barcode: "8801234567891", category: "Fans", brand: "Walton", stock: 18, reserved: 2, threshold: 10, buyingPrice: 4300, sellingPrice: 4800, status: "in_stock", lastSupplier: "Walton Distributor — Dhaka" },
  { id: 3, name: "Vision Table Fan 12\"", sku: "VIS-TF-12", barcode: "8801234567892", category: "Fans", brand: "Vision", stock: 24, reserved: 1, threshold: 10, buyingPrice: 2100, sellingPrice: 2450, status: "in_stock", lastSupplier: "Vision Electronics Dist." },
  { id: 4, name: "Super Star LED Tube 36W", sku: "SSL-TUB-36", barcode: "8801234567893", category: "Lighting", brand: "Super Star", stock: 0, reserved: 0, threshold: 10, buyingPrice: 320, sellingPrice: 380, status: "out_of_stock", lastSupplier: "Super Star Trading" },
  { id: 5, name: "Walton Switch 2 Gang", sku: "WAL-SW-2G", barcode: "8801234567894", category: "Switches & Sockets", brand: "Walton", stock: 3, reserved: 0, threshold: 15, buyingPrice: 140, sellingPrice: 180, status: "low_stock", lastSupplier: "Walton Distributor — Dhaka" },
  { id: 6, name: "Electrical Holder B22", sku: "EH-B22-STD", barcode: "8801234567895", category: "Lighting", brand: "Standard", stock: 210, reserved: 0, threshold: 30, buyingPrice: 32, sellingPrice: 45, status: "in_stock", lastSupplier: "Butterfly Electric Co." },
  { id: 7, name: "Havells Cable 2.5mm", sku: "HAV-CAB-25", barcode: "8801234567896", category: "Wires & Cables", brand: "Havells", stock: 45, reserved: 3, threshold: 20, buyingPrice: 520, sellingPrice: 620, status: "in_stock", lastSupplier: "Havells Bangladesh" },
  { id: 8, name: "Butterfly Socket 3 Pin", sku: "BUT-SOC-3P", barcode: "8801234567897", category: "Switches & Sockets", brand: "Butterfly", stock: 92, reserved: 0, threshold: 20, buyingPrice: 95, sellingPrice: 130, status: "in_stock", lastSupplier: "Butterfly Electric Co." },
  { id: 9, name: "Panasonic Wall Fan 16\"", sku: "PAN-WF-16", barcode: "8901234567898", category: "Fans", brand: "Panasonic", stock: 8, reserved: 0, threshold: 8, buyingPrice: 3100, sellingPrice: 3600, status: "low_stock", lastSupplier: "Walton Distributor — Dhaka" },
];

export const movementHistory = [
  { date: "4 Sep", type: "Purchase Received", ref: "PO-2048", qty: 50, after: 86, user: "MD. SELIM" },
  { date: "4 Sep", type: "POS Sale", ref: "SE-20483", qty: -3, after: 83, user: "Mahbub" },
  { date: "4 Sep", type: "POS Sale", ref: "SE-20481", qty: -2, after: 81, user: "MD. SELIM" },
  { date: "3 Sep", type: "Stock Adjustment", ref: "ADJ-018", qty: -1, after: 83, user: "MD. SELIM" },
  { date: "28 Aug", type: "Purchase Received", ref: "PO-2041", qty: 30, after: 84, user: "Mahbub" },
  { date: "22 Aug", type: "Customer Return", ref: "RET-012", qty: 1, after: 54, user: "MD. SELIM" },
];

export const mvTypeStyle: Record<string, string> = {
  "Purchase Received": "text-[var(--success)]", "POS Sale": "text-[var(--foreground)]",
  "Stock Adjustment": "text-[var(--warning)]", "Customer Return": "text-[var(--info)]", "Supplier Return": "text-[var(--info)]",
};

export function InventoryPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<"list" | "detail">("list");
  const [selected, setSelected] = useState<InvItem | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<InvItem | null>(null);
  const [adjType, setAdjType] = useState<"increase" | "decrease">("decrease");
  const [adjQty, setAdjQty] = useState("");
  const [adjReason, setAdjReason] = useState("Damaged");
  const [adjNotes, setAdjNotes] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [filterStock, setFilterStock] = useState("All");

  const filtered = inventoryData.filter(p => {
    const q = searchQ.toLowerCase();
    const matchQ = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode.includes(q);
    const matchS = filterStock === "All" || (filterStock === "In Stock" && p.status === "in_stock") || (filterStock === "Low Stock" && p.status === "low_stock") || (filterStock === "Out of Stock" && p.status === "out_of_stock");
    return matchQ && matchS;
  });

  const openAdjust = (item: InvItem) => { setAdjustTarget(item); setAdjQty(""); setAdjNotes(""); setAdjReason("Damaged"); setAdjType("decrease"); setAdjustOpen(true); };
  const newStock = adjustTarget ? Math.max(0, adjustTarget.stock + (adjType === "increase" ? 1 : -1) * (Number(adjQty) || 0)) : 0;

  if (view === "detail" && selected) {
    const value = selected.stock * selected.buyingPrice;
    return (
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-6 max-w-[1100px] mx-auto">
          <div className="flex items-center gap-3 mb-6">
            <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Inventory</Btn>
            <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
            <span className="text-[13px] font-medium text-[var(--foreground)] truncate">{selected.name}</span>
            <Badge variant={invStatusMap[selected.status].v} dot>{invStatusMap[selected.status].l}</Badge>
            <div className="flex-1" />
            <Btn variant="secondary" size="sm" onClick={() => onNavigate("products")}>View Product</Btn>
            <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.sliders} size={13} />} onClick={() => openAdjust(selected)}>Adjust Stock</Btn>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 space-y-5">
              {/* Stock summary */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Stock summary</div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-center">
                  {[{ label: "Current Stock", value: selected.stock, big: true }, { label: "Reserved", value: selected.reserved }, { label: "Available", value: selected.stock - selected.reserved }, { label: "Low Stock At", value: selected.threshold }].map(f => (
                    <div key={f.label} className="border border-[var(--border)] rounded-lg p-3">
                      <div className="text-[11px] text-[var(--muted-foreground)] mb-1">{f.label}</div>
                      <div className={`font-bold ${f.big ? "text-[28px]" : "text-[18px]"} ${f.value === 0 && f.label !== "Reserved" ? "text-[var(--error)]" : "text-[var(--foreground)]"}`}>{f.value}</div>
                    </div>
                  ))}
                </div>
              </div>
              {/* Movement history */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--border)]"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Stock movement history</div></div>
                <table className="w-full text-[13px]">
                  <thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">
                    {["Date", "Type", "Reference", "Quantity", "Stock After", "User"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Quantity", "Stock After"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {movementHistory.map((m, i) => (
                      <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors">
                        <td className="px-4 py-3 text-[var(--muted-foreground)]">{m.date}</td>
                        <td className="px-4 py-3"><span className={`font-medium ${mvTypeStyle[m.type] || "text-[var(--foreground)]"}`}>{m.type}</span></td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--muted-foreground)]">{m.ref}</td>
                        <td className="px-4 py-3 text-right"><span className={`font-semibold ${m.qty > 0 ? "text-[var(--success)]" : "text-[var(--foreground)]"}`}>{m.qty > 0 ? `+${m.qty}` : m.qty}</span></td>
                        <td className="px-4 py-3 text-right text-[var(--foreground)]">{m.after}</td>
                        <td className="px-4 py-3 text-[var(--muted-foreground)]">{m.user}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {/* Right panel */}
            <div className="space-y-4">
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-1">Valuation</div>
                <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Buying cost</span><span>{fmt(selected.buyingPrice)}</span></div>
                <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Selling price</span><span>{fmt(selected.sellingPrice)}</span></div>
                <div className="flex justify-between text-[13px] border-t border-[var(--border)] pt-2"><span className="text-[var(--muted-foreground)]">Inventory value</span><span className="font-bold text-[var(--foreground)]">{fmt(value)}</span></div>
              </div>
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4 space-y-2.5 text-[13px]">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-1">Activity</div>
                {[{ label: "Last Purchase", value: "4 Sep 2026", sub: "PO-2048" }, { label: "Last Sale", value: "4 Sep 2026", sub: "SE-20483" }, { label: "Last Adjustment", value: "3 Sep 2026", sub: "ADJ-018" }].map(a => (
                  <div key={a.label} className="border-b border-[var(--border)] pb-2 last:border-b-0 last:pb-0">
                    <div className="text-[11px] text-[var(--muted-foreground)]">{a.label}</div>
                    <div className="font-medium text-[var(--foreground)]">{a.value}</div>
                    <div className="font-mono text-[10px] text-[var(--muted-foreground)]">{a.sub}</div>
                  </div>
                ))}
              </div>
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">Last supplier</div>
                <div className="text-[13px] font-medium text-[var(--foreground)]">{selected.lastSupplier}</div>
                <button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] mt-1 transition-colors" onClick={() => onNavigate("suppliers")}>View supplier →</button>
              </div>
            </div>
          </div>
        </div>
        {/* Stock adjustment modal */}
        <Modal open={adjustOpen} onClose={() => setAdjustOpen(false)} title="Adjust Stock" size="sm">
          {adjustTarget && (
            <>
              <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 mb-4 flex items-center justify-between">
                <div><div className="text-[13px] font-medium text-[var(--foreground)]">{adjustTarget.name}</div><div className="font-mono text-[11px] text-[var(--muted-foreground)]">{adjustTarget.sku}</div></div>
                <div className="text-right"><div className="text-[11px] text-[var(--muted-foreground)]">Current stock</div><div className="text-[20px] font-bold text-[var(--foreground)]">{adjustTarget.stock}</div></div>
              </div>
              <div className="space-y-3">
                <div><div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Adjustment type</div>
                  <div className="flex gap-2">{(["increase", "decrease"] as const).map(t => <button key={t} onClick={() => setAdjType(t)} className={`flex-1 h-9 rounded-lg border text-[13px] font-medium capitalize transition-all ${adjType === t ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{t}</button>)}</div>
                </div>
                <Input label="Quantity" type="number" value={adjQty} onChange={e => setAdjQty(e.target.value)} placeholder="0" />
                <SelectField label="Reason" value={adjReason} onChange={setAdjReason} options={["Damaged", "Lost", "Found", "Counting correction", "Internal use", "Other"].map(r => ({ value: r, label: r }))} />
                <div className="flex flex-col gap-1.5"><label className="text-[12px] font-medium text-[var(--foreground)]">Notes (optional)</label><textarea value={adjNotes} onChange={e => setAdjNotes(e.target.value)} rows={2} className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] placeholder:text-[var(--muted-foreground)] resize-none focus:outline-none focus:border-[var(--foreground)]" placeholder="Optional details…" /></div>
              </div>
              {adjQty && (
                <div className={`mt-3 px-4 py-3 rounded-lg border flex justify-between text-[13px] ${adjType === "increase" ? "bg-[var(--success-bg)] border-[var(--success-border)]" : "bg-[var(--warning-bg)] border-[var(--warning-border)]"}`}>
                  <span className="text-[var(--muted-foreground)]">New stock after adjustment</span>
                  <span className="font-bold text-[var(--foreground)]">{newStock}</span>
                </div>
              )}
              <div className="flex gap-2 justify-end mt-5"><Btn variant="secondary" onClick={() => setAdjustOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => setAdjustOpen(false)} disabled={!adjQty}>Confirm Adjustment</Btn></div>
            </>
          )}
        </Modal>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        <PageHeader title="Inventory" subtitle="Monitor stock levels and inventory movement." actions={<><Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.arrowDown} size={13} />}>Export</Btn><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.sliders} size={13} />} onClick={() => openAdjust(inventoryData[0])}>Adjust Stock</Btn></>} />
        <KpiRow cards={[{ label: "Total Units", value: "4,826" }, { label: "Inventory Value", value: "৳ 1,84,50,000" }, { label: "Low Stock", value: "18", warn: true }, { label: "Out of Stock", value: "7", err: true }]} />
        <FilterBar>
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search by name, SKU or barcode…" iconLeft={<Icon d={icons.search} size={13} />} className="w-72" />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {["All", "In Stock", "Low Stock", "Out of Stock"].map(f => <FilterChip key={f} label={f} active={filterStock === f} onClick={() => setFilterStock(f)} />)}
          </div>
          <DropFilter label="Category" /><DropFilter label="Brand" /><DropFilter label="Supplier" />
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> products</span>
        </FilterBar>
        {/* Alerts row */}
        <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
          <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Needs attention</div>
          <div className="flex flex-wrap gap-3">
            {inventoryData.filter(p => p.status !== "in_stock").map(p => (
              <div key={p.id} className={`flex items-center gap-3 px-3 py-2 rounded-lg border ${p.status === "out_of_stock" ? "border-[var(--error-border)] bg-[var(--error-bg)]" : "border-[var(--warning-border)] bg-[var(--warning-bg)]"}`}>
                <div><div className={`text-[12px] font-medium ${p.status === "out_of_stock" ? "text-[var(--error)]" : "text-[var(--warning)]"}`}>{p.name}</div><div className="text-[11px] text-[var(--muted-foreground)]">{p.status === "out_of_stock" ? "Out of stock" : `${p.stock} remaining`}</div></div>
                <button className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] whitespace-nowrap transition-colors" onClick={() => { setSelected(p); setView("detail"); }}>View →</button>
              </div>
            ))}
          </div>
        </div>
        <TableWrap
          head={[{ label: "" }, { label: "Product" }, { label: "SKU" }, { label: "Category" }, { label: "Stock", right: true }, { label: "Reserved", right: true }, { label: "Available", right: true }, { label: "Threshold", right: true }, { label: "Value", right: true }, { label: "Status" }, { label: "" }]}
          footer={<><span className="text-[12px] text-[var(--muted-foreground)]">Showing {filtered.length} of 1,248 products</span><Pagination total={1248} /></>}
        >
          {filtered.map(p => (
            <tr key={p.id} onClick={() => { setSelected(p); setView("detail"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
              <td className="px-4 py-3"><div className="h-7 w-7 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--muted-foreground)]"><Icon d={icons.package} size={12} /></div></td>
              <td className="px-4 py-3 font-medium text-[var(--foreground)] max-w-[180px] truncate">{p.name}</td>
              <td className="px-4 py-3 font-mono text-[11px] text-[var(--muted-foreground)]">{p.sku}</td>
              <td className="px-4 py-3 text-[var(--muted-foreground)]">{p.category}</td>
              <td className="px-4 py-3 text-right"><span className={`font-bold ${p.stock === 0 ? "text-[var(--error)]" : p.status === "low_stock" ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{p.stock}</span></td>
              <td className="px-4 py-3 text-right text-[var(--muted-foreground)]">{p.reserved}</td>
              <td className="px-4 py-3 text-right font-medium text-[var(--foreground)]">{p.stock - p.reserved}</td>
              <td className="px-4 py-3 text-right text-[var(--muted-foreground)]">{p.threshold}</td>
              <td className="px-4 py-3 text-right text-[var(--foreground)]">{fmt(p.stock * p.buyingPrice)}</td>
              <td className="px-4 py-3"><Badge variant={invStatusMap[p.status].v} dot>{invStatusMap[p.status].l}</Badge></td>
              <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                <button onClick={() => openAdjust(p)} className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors text-[12px]">Adjust</button>
              </td>
            </tr>
          ))}
        </TableWrap>
      </div>
      <Modal open={adjustOpen && !selected} onClose={() => setAdjustOpen(false)} title="Adjust Stock" size="sm">
        {adjustTarget && (
          <>
            <div className="bg-[var(--secondary)] rounded-lg px-4 py-3 mb-4 flex items-center justify-between">
              <div><div className="text-[13px] font-medium text-[var(--foreground)]">{adjustTarget.name}</div><div className="font-mono text-[11px] text-[var(--muted-foreground)]">{adjustTarget.sku}</div></div>
              <div className="text-right"><div className="text-[11px] text-[var(--muted-foreground)]">Current stock</div><div className="text-[20px] font-bold text-[var(--foreground)]">{adjustTarget.stock}</div></div>
            </div>
            <div className="space-y-3">
              <div><div className="text-[12px] font-medium text-[var(--foreground)] mb-2">Adjustment type</div><div className="flex gap-2">{(["increase", "decrease"] as const).map(t => <button key={t} onClick={() => setAdjType(t)} className={`flex-1 h-9 rounded-lg border text-[13px] font-medium capitalize transition-all ${adjType === t ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{t}</button>)}</div></div>
              <Input label="Quantity" type="number" value={adjQty} onChange={e => setAdjQty(e.target.value)} placeholder="0" />
              <SelectField label="Reason" value={adjReason} onChange={setAdjReason} options={["Damaged", "Lost", "Found", "Counting correction", "Internal use", "Other"].map(r => ({ value: r, label: r }))} />
            </div>
            {adjQty && <div className={`mt-3 px-4 py-3 rounded-lg border flex justify-between text-[13px] ${adjType === "increase" ? "bg-[var(--success-bg)] border-[var(--success-border)]" : "bg-[var(--warning-bg)] border-[var(--warning-border)]"}`}><span className="text-[var(--muted-foreground)]">New stock</span><span className="font-bold text-[var(--foreground)]">{newStock}</span></div>}
            <div className="flex gap-2 justify-end mt-5"><Btn variant="secondary" onClick={() => setAdjustOpen(false)}>Cancel</Btn><Btn variant="primary" onClick={() => setAdjustOpen(false)} disabled={!adjQty}>Confirm Adjustment</Btn></div>
          </>
        )}
      </Modal>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 09 — SUPPLIERS / DEALERS MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

