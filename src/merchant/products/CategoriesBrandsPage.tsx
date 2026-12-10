import { Badge, Btn, Input, Modal } from "../../ui/legacy/primitives";
import { Icon, icons } from "../../ui/legacy/icons";
import { Toggle } from "../../ui/legacy/blocks";
import { useState } from "react";

export interface Category { id: number; name: string; parent: string | null; level: number; products: number; status: "active" | "inactive"; children?: Category[]; }
export interface Brand { id: number; name: string; description: string; products: number; status: "active" | "inactive"; }

export const categoryTree: Category[] = [
  { id: 1, name: "Electrical", parent: null, level: 0, products: 624, status: "active", children: [
    { id: 2, name: "Lighting", parent: "Electrical", level: 1, products: 184, status: "active", children: [
      { id: 5, name: "LED Bulb", parent: "Lighting", level: 2, products: 86, status: "active" },
      { id: 6, name: "Tube Light", parent: "Lighting", level: 2, products: 52, status: "active" },
      { id: 7, name: "Panel Light", parent: "Lighting", level: 2, products: 18, status: "active" },
      { id: 8, name: "Holder", parent: "Lighting", level: 2, products: 28, status: "active" },
    ]},
    { id: 3, name: "Switches & Sockets", parent: "Electrical", level: 1, products: 138, status: "active", children: [
      { id: 9, name: "Switch", parent: "Switches & Sockets", level: 2, products: 64, status: "active" },
      { id: 10, name: "Socket", parent: "Switches & Sockets", level: 2, products: 42, status: "active" },
      { id: 11, name: "Extension", parent: "Switches & Sockets", level: 2, products: 32, status: "active" },
    ]},
    { id: 4, name: "Wires & Cables", parent: "Electrical", level: 1, products: 96, status: "active", children: [
      { id: 12, name: "House Wire", parent: "Wires & Cables", level: 2, products: 48, status: "active" },
      { id: 13, name: "Cable", parent: "Wires & Cables", level: 2, products: 30, status: "active" },
    ]},
  ]},
  { id: 14, name: "Home Appliances", parent: null, level: 0, products: 412, status: "active", children: [
    { id: 15, name: "Fans", parent: "Home Appliances", level: 1, products: 142, status: "active", children: [
      { id: 18, name: "Ceiling Fan", parent: "Fans", level: 2, products: 48, status: "active" },
      { id: 19, name: "Wall Fan", parent: "Fans", level: 2, products: 24, status: "active" },
      { id: 20, name: "Table Fan", parent: "Fans", level: 2, products: 36, status: "active" },
      { id: 21, name: "Pedestal Fan", parent: "Fans", level: 2, products: 14, status: "active" },
    ]},
    { id: 16, name: "Other Appliances", parent: "Home Appliances", level: 1, products: 270, status: "active" },
  ]},
  { id: 17, name: "Batteries & Accessories", parent: null, level: 0, products: 98, status: "active" },
];

export const allBrands: Brand[] = [
  { id: 1, name: "Walton", description: "Bangladeshi consumer electronics and appliances", products: 126, status: "active" },
  { id: 2, name: "Philips", description: "Global lighting and electronics brand", products: 94, status: "active" },
  { id: 3, name: "Vision", description: "Bangladesh-based electronics manufacturer", products: 78, status: "active" },
  { id: 4, name: "Super Star", description: "Bangladeshi electrical products brand", products: 62, status: "active" },
  { id: 5, name: "Havells", description: "Electrical equipment and cables", products: 48, status: "active" },
  { id: 6, name: "Panasonic", description: "Japanese multinational electronics corporation", products: 36, status: "active" },
  { id: 7, name: "Butterfly", description: "Electrical accessories and fittings", products: 44, status: "active" },
  { id: 8, name: "Standard", description: "Electrical components and accessories", products: 30, status: "active" },
];

export function CatRow({ cat, searchQ, onEdit, onArchive, expanded, onToggle }: { cat: Category; searchQ: string; onEdit: (c: Category) => void; onArchive: (c: Category) => void; expanded: Set<number>; onToggle: (id: number) => void }) {
  const indentPx = cat.level * 20;
  const hasChildren = cat.children && cat.children.length > 0;
  const isExpanded = expanded.has(cat.id);
  const q = searchQ.toLowerCase();
  const visible = !q || cat.name.toLowerCase().includes(q);
  if (!visible && !cat.children?.some(c => c.name.toLowerCase().includes(q) || c.children?.some(cc => cc.name.toLowerCase().includes(q)))) return null;
  return (
    <>
      <tr className="border-b border-[var(--border)] hover:bg-[var(--secondary)] transition-colors group">
        <td className="px-4 py-3">
          <div className="flex items-center gap-2" style={{ paddingLeft: `${indentPx}px` }}>
            {hasChildren ? (
              <button onClick={() => onToggle(cat.id)} className="h-5 w-5 flex items-center justify-center rounded text-[var(--muted-foreground)] hover:bg-[var(--border)] transition-colors shrink-0">
                <Icon d={isExpanded ? icons.chevronDown : icons.chevronRight} size={12} />
              </button>
            ) : <span className="w-5 shrink-0" />}
            <span className={`text-[13px] font-medium text-[var(--foreground)] ${cat.level === 0 ? "font-semibold" : ""}`}>{cat.name}</span>
          </div>
        </td>
        <td className="px-4 py-3 text-[12px] text-[var(--muted-foreground)]">{cat.parent || <span className="opacity-40">—</span>}</td>
        <td className="px-4 py-3 text-[13px] text-[var(--muted-foreground)] text-right">{cat.products.toLocaleString()}</td>
        <td className="px-4 py-3"><Badge variant={cat.status === "active" ? "success" : "muted"} dot>{cat.status === "active" ? "Active" : "Inactive"}</Badge></td>
        <td className="px-4 py-3 opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="flex items-center gap-1">
            <Btn variant="ghost" size="sm" onClick={() => onEdit(cat)}>Edit</Btn>
            <button className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors p-1"><Icon d={icons.moreVertical} size={14} /></button>
          </div>
        </td>
      </tr>
      {isExpanded && cat.children?.map(child => (
        <CatRow key={child.id} cat={child} searchQ={searchQ} onEdit={onEdit} onArchive={onArchive} expanded={expanded} onToggle={onToggle} />
      ))}
    </>
  );
}

export function CategoriesBrandsPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [tab, setTab] = useState<"categories" | "brands">("categories");
  const [searchQ, setSearchQ] = useState("");
  const [expanded, setExpanded] = useState<Set<number>>(new Set([1, 14]));
  const [catModal, setCatModal] = useState(false);
  const [brandModal, setBrandModal] = useState(false);
  const [archiveModal, setArchiveModal] = useState(false);
  const [editTarget, setEditTarget] = useState<Category | Brand | null>(null);
  const [catForm, setCatForm] = useState({ name: "", parent: "", description: "", status: "active" });
  const [brandForm, setBrandForm] = useState({ name: "", description: "", status: "active" });

  const toggleExpand = (id: number) => setExpanded(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const openCatEdit = (c: Category) => { setEditTarget(c); setCatForm({ name: c.name, parent: c.parent || "", description: "", status: c.status }); setCatModal(true); };
  const openCatAdd = () => { setEditTarget(null); setCatForm({ name: "", parent: "", description: "", status: "active" }); setCatModal(true); };
  const openBrandEdit = (b: Brand) => { setEditTarget(b); setBrandForm({ name: b.name, description: b.description, status: b.status }); setBrandModal(true); };
  const openBrandAdd = () => { setEditTarget(null); setBrandForm({ name: "", description: "", status: "active" }); setBrandModal(true); };

  const filteredBrands = allBrands.filter(b => !searchQ || b.name.toLowerCase().includes(searchQ.toLowerCase()));

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1100px] mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <button onClick={() => onNavigate("products")} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">Products</button>
              <span className="text-[var(--muted-foreground)]"><Icon d={icons.chevronRight} size={11} /></span>
              <span className="text-[12px] text-[var(--foreground)] font-medium">Categories & Brands</span>
            </div>
            <h1 className="text-[20px] font-semibold tracking-tight text-[var(--foreground)]">Categories & Brands</h1>
            <p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">Organize your product catalog.</p>
          </div>
          <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => tab === "categories" ? openCatAdd() : openBrandAdd()}>
            {tab === "categories" ? "Add Category" : "Add Brand"}
          </Btn>
        </div>
        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-[var(--border)]">
          {(["categories", "brands"] as const).map(t => (
            <button key={t} onClick={() => { setTab(t); setSearchQ(""); }} className={`px-4 py-2.5 text-[13px] font-medium capitalize transition-all border-b-2 -mb-px ${tab === t ? "border-[var(--foreground)] text-[var(--foreground)]" : "border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{t}</button>
          ))}
        </div>
        {/* Search */}
        <div className="flex items-center gap-3">
          <Input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder={tab === "categories" ? "Search categories…" : "Search brands…"} iconLeft={<Icon d={icons.search} size={13} />} className="w-64" />
          {searchQ && <button onClick={() => setSearchQ("")} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center gap-1"><Icon d={icons.x} size={12} />Clear</button>}
          {tab === "categories" && (
            <div className="flex items-center gap-2 ml-auto">
              <button onClick={() => setExpanded(new Set([1, 14, 2, 3, 4, 15]))} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">Expand all</button>
              <span className="opacity-40 text-[12px]">·</span>
              <button onClick={() => setExpanded(new Set())} className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">Collapse all</button>
            </div>
          )}
        </div>

        {tab === "categories" ? (
          <div className="rounded-xl border border-[var(--border)] overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--secondary)]">
                  {["Category", "Parent", "Products", "Status", ""].map(h => (
                    <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${h === "Products" ? "text-right" : "text-left"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {categoryTree.map(cat => (
                  <CatRow key={cat.id} cat={cat} searchQ={searchQ} onEdit={openCatEdit} onArchive={c => { setEditTarget(c); setArchiveModal(true); }} expanded={expanded} onToggle={toggleExpand} />
                ))}
              </tbody>
            </table>
            <div className="px-4 py-3 border-t border-[var(--border)] bg-[var(--secondary)]">
              <span className="text-[12px] text-[var(--muted-foreground)]">{categoryTree.length} parent categories · {categoryTree.reduce((s, c) => s + (c.children?.length || 0), 0)} subcategories</span>
            </div>
          </div>
        ) : (
          filteredBrands.length === 0 ? (
            <div className="border border-[var(--border)] rounded-xl p-16 text-center bg-[var(--card)]">
              <div className="h-10 w-10 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.package} size={18} /></div>
              <div className="text-[14px] font-semibold text-[var(--foreground)] mb-1">No brands found</div>
              <div className="text-[13px] text-[var(--muted-foreground)] mb-4">Create a brand to organize your products.</div>
              <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />} onClick={openBrandAdd}>Add Brand</Btn>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border)] overflow-hidden">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--secondary)]">
                    {["Brand", "Description", "Products", "Status", ""].map(h => (
                      <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${h === "Products" ? "text-right" : "text-left"}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredBrands.map(b => (
                    <tr key={b.id} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] cursor-pointer transition-colors group">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--muted-foreground)] shrink-0 text-[10px] font-bold">{b.name.slice(0, 2).toUpperCase()}</div>
                          <span className="font-semibold text-[var(--foreground)]">{b.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[var(--muted-foreground)] max-w-[280px] truncate">{b.description}</td>
                      <td className="px-4 py-3 text-right font-medium text-[var(--foreground)]">{b.products}</td>
                      <td className="px-4 py-3"><Badge variant={b.status === "active" ? "success" : "muted"} dot>{b.status === "active" ? "Active" : "Inactive"}</Badge></td>
                      <td className="px-4 py-3 opacity-0 group-hover:opacity-100 transition-opacity">
                        <div className="flex items-center gap-1">
                          <Btn variant="ghost" size="sm" onClick={() => openBrandEdit(b)}>Edit</Btn>
                          <Btn variant="ghost" size="sm" onClick={() => onNavigate("products")}>View products</Btn>
                          <button onClick={() => { setEditTarget(b); setArchiveModal(true); }} className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors p-1"><Icon d={icons.moreVertical} size={14} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-4 py-3 border-t border-[var(--border)] bg-[var(--secondary)]">
                <span className="text-[12px] text-[var(--muted-foreground)]">{filteredBrands.length} brands</span>
              </div>
            </div>
          )
        )}
      </div>

      {/* Add/Edit Category modal */}
      <Modal open={catModal} onClose={() => setCatModal(false)} title={editTarget ? "Edit Category" : "Add Category"} size="sm">
        <div className="space-y-3">
          <Input label="Category Name" value={catForm.name} onChange={e => setCatForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. LED Bulb" />
          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-medium text-[var(--foreground)]">Parent Category</label>
            <select value={catForm.parent} onChange={e => setCatForm(f => ({ ...f, parent: e.target.value }))} className="h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] text-[var(--foreground)] focus:outline-none focus:border-[var(--foreground)]">
              <option value="">None (top-level)</option>
              {["Electrical", "Lighting", "Switches & Sockets", "Wires & Cables", "Home Appliances", "Fans"].map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-medium text-[var(--foreground)]">Description</label>
            <textarea value={catForm.description} onChange={e => setCatForm(f => ({ ...f, description: e.target.value }))} rows={2} placeholder="Optional description…" className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] resize-none focus:outline-none focus:border-[var(--foreground)]" />
          </div>
          <div className="flex items-center justify-between"><span className="text-[13px] text-[var(--foreground)]">Status</span><Toggle checked={catForm.status === "active"} onChange={v => setCatForm(f => ({ ...f, status: v ? "active" : "inactive" }))} label={catForm.status === "active" ? "Active" : "Inactive"} /></div>
        </div>
        <div className="flex gap-2 justify-end mt-5">
          <Btn variant="secondary" onClick={() => setCatModal(false)}>Cancel</Btn>
          <Btn variant="primary" onClick={() => setCatModal(false)}>{editTarget ? "Save Changes" : "Add Category"}</Btn>
        </div>
      </Modal>

      {/* Add/Edit Brand modal */}
      <Modal open={brandModal} onClose={() => setBrandModal(false)} title={editTarget ? "Edit Brand" : "Add Brand"} size="sm">
        <div className="space-y-3">
          <Input label="Brand Name" value={brandForm.name} onChange={e => setBrandForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Walton" />
          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-medium text-[var(--foreground)]">Description</label>
            <textarea value={brandForm.description} onChange={e => setBrandForm(f => ({ ...f, description: e.target.value }))} rows={2} placeholder="Short description…" className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] resize-none focus:outline-none focus:border-[var(--foreground)]" />
          </div>
          <div className="border-2 border-dashed border-[var(--border)] rounded-lg p-4 text-center hover:border-[var(--foreground)]/20 transition-colors cursor-pointer">
            <div className="text-[12px] text-[var(--muted-foreground)] mb-1">Brand logo (optional)</div>
            <Btn variant="secondary" size="sm">Upload logo</Btn>
          </div>
          <div className="flex items-center justify-between"><span className="text-[13px] text-[var(--foreground)]">Status</span><Toggle checked={brandForm.status === "active"} onChange={v => setBrandForm(f => ({ ...f, status: v ? "active" : "inactive" }))} label={brandForm.status === "active" ? "Active" : "Inactive"} /></div>
        </div>
        <div className="flex gap-2 justify-end mt-5">
          <Btn variant="secondary" onClick={() => setBrandModal(false)}>Cancel</Btn>
          <Btn variant="primary" onClick={() => setBrandModal(false)}>{editTarget ? "Save Changes" : "Add Brand"}</Btn>
        </div>
      </Modal>

      {/* Archive confirmation */}
      <Modal open={archiveModal} onClose={() => setArchiveModal(false)} title={tab === "categories" ? "Archive category?" : "Archive brand?"} size="sm">
        <p className="text-[13px] text-[var(--muted-foreground)] mb-5">
          {tab === "categories" ? "Products in this category will remain available, but the category will no longer be active." : "Products under this brand will remain available, but the brand will no longer be active."}
        </p>
        <div className="flex gap-2 justify-end"><Btn variant="secondary" onClick={() => setArchiveModal(false)}>Cancel</Btn><Btn variant="destructive" onClick={() => setArchiveModal(false)}>Archive</Btn></div>
      </Modal>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 08 — INVENTORY MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

