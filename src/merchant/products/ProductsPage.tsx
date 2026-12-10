import { Badge, BadgeVariant, Btn, Checkbox, Input, Modal } from "../../ui/legacy/primitives";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { Toggle } from "../../ui/legacy/blocks";
import { useState } from "react";

export type ProductStatus = "active" | "low_stock" | "out_of_stock" | "archived";
export interface Product {
  id: number; name: string; sku: string; barcode: string; brand: string;
  category: string; subcategory: string; model: string; unit: string;
  stock: number; lowStockThreshold: number; buyingPrice: number; sellingPrice: number;
  status: ProductStatus; posAvailable: boolean; onlineAvailable: boolean; description: string;
}

export const allProducts: Product[] = [
  { id: 1, name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", barcode: "8901234567890", brand: "Philips", category: "Lighting", subcategory: "LED Bulb", model: "PH-12W", unit: "Piece", stock: 86, lowStockThreshold: 20, buyingPrice: 100, sellingPrice: 150, status: "active", posAvailable: true, onlineAvailable: true, description: "12W LED bulb for general household and commercial lighting." },
  { id: 2, name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", barcode: "8801234567891", brand: "Walton", category: "Fans", subcategory: "Ceiling Fan", model: "WCF-56", unit: "Piece", stock: 18, lowStockThreshold: 10, buyingPrice: 4300, sellingPrice: 4800, status: "active", posAvailable: true, onlineAvailable: true, description: "56-inch ceiling fan for residential and commercial use." },
  { id: 3, name: "Vision Table Fan 12\"", sku: "VIS-TF-12", barcode: "8801234567892", brand: "Vision", category: "Fans", subcategory: "Table Fan", model: "VTF-12", unit: "Piece", stock: 24, lowStockThreshold: 10, buyingPrice: 2100, sellingPrice: 2450, status: "active", posAvailable: true, onlineAvailable: false, description: "12-inch portable table fan." },
  { id: 4, name: "Super Star LED Tube 36W", sku: "SSL-TUB-36", barcode: "8801234567893", brand: "Super Star", category: "Lighting", subcategory: "Tube Light", model: "SSL-T36", unit: "Piece", stock: 0, lowStockThreshold: 10, buyingPrice: 320, sellingPrice: 380, status: "out_of_stock", posAvailable: false, onlineAvailable: false, description: "36W LED tube light for commercial spaces." },
  { id: 5, name: "Walton Switch 2 Gang", sku: "WAL-SW-2G", barcode: "8801234567894", brand: "Walton", category: "Switches & Sockets", subcategory: "Switch", model: "WSW-2G", unit: "Piece", stock: 3, lowStockThreshold: 15, buyingPrice: 140, sellingPrice: 180, status: "low_stock", posAvailable: true, onlineAvailable: true, description: "2-gang modular switch for residential wiring." },
  { id: 6, name: "Electrical Holder B22", sku: "EH-B22-STD", barcode: "8801234567895", brand: "Standard", category: "Lighting", subcategory: "Holder", model: "EH-B22", unit: "Piece", stock: 210, lowStockThreshold: 30, buyingPrice: 32, sellingPrice: 45, status: "active", posAvailable: true, onlineAvailable: true, description: "B22 standard electrical bulb holder." },
  { id: 7, name: "Havells Cable 2.5mm", sku: "HAV-CAB-25", barcode: "8801234567896", brand: "Havells", category: "Wires & Cables", subcategory: "House Wire", model: "HC-2.5", unit: "Meter", stock: 45, lowStockThreshold: 20, buyingPrice: 520, sellingPrice: 620, status: "active", posAvailable: true, onlineAvailable: false, description: "2.5mm copper house wire, per meter." },
  { id: 8, name: "Butterfly Socket 3 Pin", sku: "BUT-SOC-3P", barcode: "8801234567897", brand: "Butterfly", category: "Switches & Sockets", subcategory: "Socket", model: "BS-3P", unit: "Piece", stock: 92, lowStockThreshold: 20, buyingPrice: 95, sellingPrice: 130, status: "active", posAvailable: true, onlineAvailable: true, description: "3-pin electrical socket for home use." },
  { id: 9, name: "Panasonic Wall Fan 16\"", sku: "PAN-WF-16", barcode: "8901234567898", brand: "Panasonic", category: "Fans", subcategory: "Wall Fan", model: "PWF-16", unit: "Piece", stock: 11, lowStockThreshold: 8, buyingPrice: 3100, sellingPrice: 3600, status: "active", posAvailable: true, onlineAvailable: true, description: "16-inch wall-mounted fan for space-saving installation." },
  { id: 10, name: "Philips LED Bulb 7W", sku: "PHI-LED-7W", barcode: "8901234567899", brand: "Philips", category: "Lighting", subcategory: "LED Bulb", model: "PH-7W", unit: "Piece", stock: 142, lowStockThreshold: 25, buyingPrice: 70, sellingPrice: 110, status: "active", posAvailable: true, onlineAvailable: true, description: "7W energy-saving LED bulb." },
];

export const productStatusMap: Record<ProductStatus, { v: BadgeVariant; l: string }> = {
  active: { v: "success", l: "Active" },
  low_stock: { v: "warning", l: "Low Stock" },
  out_of_stock: { v: "error", l: "Out of Stock" },
  archived: { v: "muted", l: "Archived" },
};

export type ProductView = "list" | "detail" | "form";

export function ProductsPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [view, setView] = useState<ProductView>("list");
  const [selected, setSelected] = useState<Product | null>(null);
  const [selectedRows, setSelectedRows] = useState<number[]>([]);
  const [searchQ, setSearchQ] = useState("");
  const [filterStock, setFilterStock] = useState("All");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [formMode, setFormMode] = useState<"add" | "edit">("add");

  // Form state
  const [form, setForm] = useState({ name: "", sku: "", barcode: "", brand: "", category: "", subcategory: "", model: "", unit: "Piece", sellingPrice: "", lowStockThreshold: "10", description: "", posAvailable: true, onlineAvailable: true, featuredProduct: false, active: true });

  const stockFilters = ["All", "In Stock", "Low Stock", "Out of Stock"];
  const filtered = allProducts.filter(p => {
    const q = searchQ.toLowerCase();
    const matchQ = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode.includes(q) || p.model.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q);
    const matchStock = filterStock === "All" || (filterStock === "In Stock" && p.stock > p.lowStockThreshold) || (filterStock === "Low Stock" && p.status === "low_stock") || (filterStock === "Out of Stock" && p.status === "out_of_stock");
    return matchQ && matchStock;
  });

  const openAdd = () => { setFormMode("add"); setForm({ name: "", sku: "", barcode: "", brand: "", category: "", subcategory: "", model: "", unit: "Piece", sellingPrice: "", lowStockThreshold: "10", description: "", posAvailable: true, onlineAvailable: true, featuredProduct: false, active: true }); setView("form"); };
  const openEdit = (p: Product) => { setFormMode("edit"); setSelected(p); setForm({ name: p.name, sku: p.sku, barcode: p.barcode, brand: p.brand, category: p.category, subcategory: p.subcategory, model: p.model, unit: p.unit, sellingPrice: String(p.sellingPrice), lowStockThreshold: String(p.lowStockThreshold), description: p.description, posAvailable: p.posAvailable, onlineAvailable: p.onlineAvailable, featuredProduct: false, active: p.status !== "archived" }); setView("form"); };

  // Detail view
  if (view === "detail" && selected) {
    const margin = selected.sellingPrice - selected.buyingPrice;
    const marginPct = ((margin / selected.sellingPrice) * 100).toFixed(1);
    return (
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-6 max-w-[1100px] mx-auto">
          <div className="flex items-center gap-3 mb-6">
            <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Products</Btn>
            <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
            <span className="text-[13px] font-medium text-[var(--foreground)] truncate">{selected.name}</span>
            <Badge variant={productStatusMap[selected.status].v} dot>{productStatusMap[selected.status].l}</Badge>
            <div className="flex-1" />
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.sliders} size={13} />}>Adjust Stock</Btn>
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.trash} size={13} />} onClick={() => setArchiveOpen(true)}>Archive</Btn>
            <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.sliders} size={13} />} onClick={() => openEdit(selected)}>Edit Product</Btn>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 space-y-5">
              {/* Product info */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="flex items-start gap-5">
                  <div className="h-20 w-20 rounded-xl border-2 border-dashed border-[var(--border)] bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)] shrink-0">
                    <Icon d={icons.package} size={24} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h1 className="text-[18px] font-semibold text-[var(--foreground)] tracking-tight mb-1">{selected.name}</h1>
                    <div className="flex items-center gap-3 text-[12px] text-[var(--muted-foreground)] mb-3">
                      <span className="font-mono">{selected.sku}</span><span className="opacity-40">·</span>
                      <span>{selected.brand}</span><span className="opacity-40">·</span>
                      <span>{selected.category} / {selected.subcategory}</span>
                    </div>
                    <p className="text-[13px] text-[var(--muted-foreground)] leading-relaxed">{selected.description}</p>
                  </div>
                </div>
              </div>
              {/* Info grid */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Product information</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[13px]">
                  {[{ label: "Brand", value: selected.brand }, { label: "Category", value: `${selected.category} / ${selected.subcategory}` }, { label: "Model", value: selected.model }, { label: "Unit", value: selected.unit }, { label: "Barcode", value: selected.barcode }, { label: "SKU", value: selected.sku }].map(f => (
                    <div key={f.label}><div className="text-[11px] text-[var(--muted-foreground)] mb-0.5">{f.label}</div><div className="font-medium text-[var(--foreground)] font-mono text-[12px]">{f.value}</div></div>
                  ))}
                </div>
              </div>
              {/* Availability */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Availability</div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between py-2.5 border-b border-[var(--border)]">
                    <div><div className="text-[13px] font-medium text-[var(--foreground)]">Available in POS</div><div className="text-[11px] text-[var(--muted-foreground)]">Show this product in the point of sale terminal</div></div>
                    <Toggle checked={selected.posAvailable} onChange={() => {}} />
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <div><div className="text-[13px] font-medium text-[var(--foreground)]">Available Online</div><div className="text-[11px] text-[var(--muted-foreground)]">List this product in the customer-facing store</div></div>
                    <Toggle checked={selected.onlineAvailable} onChange={() => {}} />
                  </div>
                </div>
              </div>
            </div>
            {/* Right column */}
            <div className="space-y-4">
              {/* Pricing */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Pricing</div>
                <div className="space-y-2.5">
                  <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Buying cost</span><span className="text-[var(--foreground)] font-medium">{fmt(selected.buyingPrice)}</span></div>
                  <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Selling price</span><span className="text-[var(--foreground)] font-semibold text-[15px]">{fmt(selected.sellingPrice)}</span></div>
                  <div className="pt-2 border-t border-[var(--border)]">
                    <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Gross margin</span><span className="text-[var(--success)] font-semibold">{fmt(margin)} · {marginPct}%</span></div>
                  </div>
                </div>
              </div>
              {/* Inventory */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Inventory</div>
                <div className="space-y-2.5 text-[13px]">
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Current stock</span><span className={`font-bold text-[18px] ${selected.stock === 0 ? "text-[var(--error)]" : selected.stock <= selected.lowStockThreshold ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{selected.stock}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Low stock at</span><span className="text-[var(--foreground)]">{selected.lowStockThreshold} {selected.unit}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Unit</span><span className="text-[var(--foreground)]">{selected.unit}</span></div>
                  <div className="flex justify-between"><span className="text-[var(--muted-foreground)]">Location</span><span className="text-[var(--foreground)]">Main Store</span></div>
                </div>
                <Btn variant="secondary" size="sm" className="w-full mt-3" iconLeft={<Icon d={icons.plus} size={12} />}>Adjust Stock</Btn>
              </div>
              {/* Status */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Status</div>
                <Badge variant={productStatusMap[selected.status].v} dot>{productStatusMap[selected.status].l}</Badge>
              </div>
            </div>
          </div>
        </div>
        <Modal open={archiveOpen} onClose={() => setArchiveOpen(false)} title="Archive product?" size="sm">
          <p className="text-[13px] text-[var(--muted-foreground)] mb-5">This product will no longer appear as an active product, but its historical records will remain available.</p>
          <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setArchiveOpen(false)}>Cancel</Btn><Btn variant="destructive" onClick={() => { setArchiveOpen(false); setView("list"); }}>Archive Product</Btn></div>
        </Modal>
      </div>
    );
  }

  // Add / Edit form view
  if (view === "form") {
    const ff = (field: keyof typeof form) => (val: string | boolean) => setForm(f => ({ ...f, [field]: val }));
    return (
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-6 max-w-[880px] mx-auto">
          <div className="flex items-center gap-3 mb-6">
            <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.chevronLeft} size={13} />} onClick={() => setView("list")}>Products</Btn>
            <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={12} /></span>
            <span className="text-[13px] font-medium text-[var(--foreground)]">{formMode === "add" ? "Add Product" : "Edit Product"}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 space-y-5">
              {/* Basic info */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Basic information</div>
                <Input label="Product Name" value={form.name} onChange={e => ff("name")(e.target.value)} placeholder="e.g. Philips LED Bulb 12W" />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Input label="Brand" value={form.brand} onChange={e => ff("brand")(e.target.value)} placeholder="e.g. Philips" />
                  <Input label="Model" value={form.model} onChange={e => ff("model")(e.target.value)} placeholder="e.g. PH-12W" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12px] font-medium text-[var(--foreground)]">Category</label>
                    <select value={form.category} onChange={e => ff("category")(e.target.value)} className="h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] text-[var(--foreground)] focus:outline-none focus:border-[var(--foreground)]">
                      <option value="">Select category</option>
                      {["Lighting", "Fans", "Switches & Sockets", "Wires & Cables", "Home Appliances"].map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12px] font-medium text-[var(--foreground)]">Subcategory</label>
                    <select value={form.subcategory} onChange={e => ff("subcategory")(e.target.value)} className="h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] text-[var(--foreground)] focus:outline-none focus:border-[var(--foreground)]">
                      <option value="">Select subcategory</option>
                      {["LED Bulb", "Tube Light", "Panel Light", "Ceiling Fan", "Table Fan", "Wall Fan", "Switch", "Socket", "House Wire", "Cable"].map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] font-medium text-[var(--foreground)]">Description</label>
                  <textarea value={form.description} onChange={e => ff("description")(e.target.value)} rows={3} placeholder="Short product description…" className="w-full px-3 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] resize-none focus:outline-none focus:border-[var(--foreground)] transition-all" />
                </div>
              </div>
              {/* SKU / Barcode */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">SKU & Barcode</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <Input label="SKU" value={form.sku} onChange={e => ff("sku")(e.target.value)} placeholder="e.g. PHI-LED-12W" iconRight={<Icon d={icons.zap} size={13} />} />
                    <button className="mt-1 text-[11px] text-[var(--info)] hover:underline">Generate SKU</button>
                  </div>
                  <div>
                    <Input label="Barcode" value={form.barcode} onChange={e => ff("barcode")(e.target.value)} placeholder="e.g. 8901234567890" iconRight={<Icon d={icons.barcode} size={13} />} />
                    <button className="mt-1 text-[11px] text-[var(--info)] hover:underline">Scan barcode</button>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12px] font-medium text-[var(--foreground)]">Unit</label>
                    <select value={form.unit} onChange={e => ff("unit")(e.target.value)} className="h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] text-[var(--foreground)] focus:outline-none focus:border-[var(--foreground)]">
                      {["Piece", "Meter", "Box", "Roll", "Set", "Dozen"].map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                  <Input label="Low Stock Threshold" type="number" value={form.lowStockThreshold} onChange={e => ff("lowStockThreshold")(e.target.value)} placeholder="10" />
                </div>
              </div>
              {/* Pricing */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5 space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Pricing</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Input label="Selling Price (৳)" type="number" value={form.sellingPrice} onChange={e => ff("sellingPrice")(e.target.value)} placeholder="0" />
                  <div className="flex flex-col gap-1.5 justify-end">
                    <div className="h-9 px-3 rounded-lg border border-dashed border-[var(--border)] bg-[var(--secondary)] flex items-center text-[12px] text-[var(--muted-foreground)]">Buying cost set via Purchases module</div>
                  </div>
                </div>
              </div>
              {/* Image */}
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Product image</div>
                <div className="border-2 border-dashed border-[var(--border)] rounded-xl p-8 text-center hover:border-[var(--foreground)]/30 transition-colors cursor-pointer">
                  <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] flex items-center justify-center mx-auto mb-3 text-[var(--muted-foreground)]"><Icon d={icons.package} size={18} /></div>
                  <div className="text-[13px] font-medium text-[var(--foreground)] mb-1">Upload product image</div>
                  <div className="text-[12px] text-[var(--muted-foreground)]">JPG, PNG or WEBP · Max 5MB</div>
                  <Btn variant="secondary" size="sm" className="mt-4">Choose file</Btn>
                </div>
              </div>
            </div>
            {/* Right sidebar */}
            <div className="space-y-4">
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4 space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Status</div>
                <Toggle checked={form.active} onChange={v => ff("active")(v)} label={form.active ? "Active" : "Archived"} />
              </div>
              <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4 space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)]">Availability</div>
                <div className="space-y-3">
                  <div><Toggle checked={form.posAvailable} onChange={v => ff("posAvailable")(v)} label="Show in POS" /><div className="text-[11px] text-[var(--muted-foreground)] ml-[44px] mt-0.5">Display in counter sales</div></div>
                  <div><Toggle checked={form.onlineAvailable} onChange={v => ff("onlineAvailable")(v)} label="Available Online" /><div className="text-[11px] text-[var(--muted-foreground)] ml-[44px] mt-0.5">List in customer store</div></div>
                  <div><Toggle checked={form.featuredProduct} onChange={v => ff("featuredProduct")(v)} label="Featured Product" /><div className="text-[11px] text-[var(--muted-foreground)] ml-[44px] mt-0.5">Highlight in online store</div></div>
                </div>
              </div>
              <div className="space-y-2">
                <Btn variant="primary" className="w-full" iconLeft={<Icon d={icons.check} size={14} />} onClick={() => setView("list")}>{formMode === "add" ? "Add Product" : "Save Changes"}</Btn>
                <Btn variant="secondary" className="w-full" onClick={() => setView("list")}>Cancel</Btn>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Products list
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div><h1 className="text-[20px] font-semibold tracking-tight text-[var(--foreground)]">Products</h1><p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">Manage your product catalog, pricing and availability.</p></div>
          <div className="flex items-center gap-2">
            <Btn variant="ghost" size="sm" onClick={() => onNavigate("categories")}>Categories & Brands</Btn>
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.arrowUp} size={13} />}>Import Products</Btn>
            <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openAdd}>Add Product</Btn>
          </div>
        </div>
        {/* Summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[{ label: "Total Products", value: "1,248" }, { label: "Active", value: "1,182" }, { label: "Low Stock", value: "18" }, { label: "Out of Stock", value: "7" }].map(c => (
            <div key={c.label} className="border border-[var(--border)] rounded-xl p-4 bg-[var(--card)]">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">{c.label}</div>
              <div className="text-[22px] font-semibold text-[var(--foreground)] tracking-tight">{c.value}</div>
            </div>
          ))}
        </div>
        {/* Filters */}
        <div className="flex items-center gap-3 flex-wrap">
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Search by name, SKU, barcode or model…" iconLeft={<Icon d={icons.search} size={13} />} className="w-72" iconRight={<Icon d={icons.barcode} size={13} />} />
          <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
            {stockFilters.map(f => <button key={f} onClick={() => setFilterStock(f)} className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${filterStock === f ? "bg-[var(--background)] text-[var(--foreground)] border border-[var(--border)] shadow-sm" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{f}</button>)}
          </div>
          {["Category", "Brand", "Price Range"].map(f => (
            <div key={f} className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[var(--border)] text-[12px] text-[var(--muted-foreground)] cursor-pointer hover:bg-[var(--secondary)] transition-colors">{f} <Icon d={icons.chevronDown} size={12} /></div>
          ))}
          <div className="flex-1" />
          <span className="text-[12px] text-[var(--muted-foreground)]"><strong className="text-[var(--foreground)]">{filtered.length}</strong> products</span>
          {searchQ && <button onClick={() => setSearchQ("")} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center gap-1"><Icon d={icons.x} size={12} />Clear</button>}
        </div>
        {/* Bulk action bar */}
        {selectedRows.length > 0 && (
          <div className="flex items-center gap-3 px-4 py-3 bg-[var(--foreground)] text-[var(--background)] rounded-xl">
            <span className="text-[13px] font-medium">{selectedRows.length} selected</span>
            <div className="flex-1" />
            {["Archive", "Update Status", "Export"].map(a => <button key={a} className="text-[12px] font-medium px-3 py-1.5 rounded-lg border border-[var(--background)]/20 hover:bg-[var(--background)]/10 transition-colors">{a}</button>)}
            <button onClick={() => setSelectedRows([])} className="text-[var(--background)]/60 hover:text-[var(--background)] transition-colors ml-1"><Icon d={icons.x} size={15} /></button>
          </div>
        )}
        {/* Table */}
        {filtered.length === 0 ? (
          <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
            <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.package} size={18} /></div>
            <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No products found</div>
            <div className="text-[13px] text-[var(--muted-foreground)] mb-4">Try changing your filters or add a new product.</div>
            <div className="flex gap-2 justify-center">
              <Btn variant="secondary" size="sm" onClick={() => { setSearchQ(""); setFilterStock("All"); }}>Clear filters</Btn>
              <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openAdd}>Add Product</Btn>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border)] overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--secondary)]">
                  <th className="w-9 px-4 py-3"><Checkbox checked={selectedRows.length === filtered.length && filtered.length > 0} onChange={() => setSelectedRows(selectedRows.length === filtered.length ? [] : filtered.map(p => p.id))} /></th>
                  {["Product", "SKU", "Brand", "Category", "Stock", "Buying Price", "Selling Price", "Status", ""].map(h => (
                    <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Stock", "Buying Price", "Selling Price"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(p => (
                  <tr key={p.id} onClick={() => { setSelected(p); setView("detail"); }} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors">
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}><Checkbox checked={selectedRows.includes(p.id)} onChange={() => setSelectedRows(prev => prev.includes(p.id) ? prev.filter(x => x !== p.id) : [...prev, p.id])} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--muted-foreground)] shrink-0"><Icon d={icons.package} size={13} /></div>
                        <div className="font-medium text-[var(--foreground)] truncate max-w-[180px]">{p.name}</div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--muted-foreground)]">{p.sku}</td>
                    <td className="px-4 py-3 text-[var(--muted-foreground)]">{p.brand}</td>
                    <td className="px-4 py-3 text-[var(--muted-foreground)]">{p.category}</td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-semibold ${p.stock === 0 ? "text-[var(--error)]" : p.stock <= p.lowStockThreshold ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{p.stock}</span>
                    </td>
                    <td className="px-4 py-3 text-right text-[var(--muted-foreground)]">{fmt(p.buyingPrice)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(p.sellingPrice)}</td>
                    <td className="px-4 py-3"><Badge variant={productStatusMap[p.status].v} dot>{productStatusMap[p.status].l}</Badge></td>
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      <button className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"><Icon d={icons.moreVertical} size={15} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--border)] bg-[var(--secondary)]">
              <span className="text-[12px] text-[var(--muted-foreground)]">Showing {filtered.length} of 1,248 products</span>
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
// PROMPT 07 — CATEGORIES & BRANDS MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

