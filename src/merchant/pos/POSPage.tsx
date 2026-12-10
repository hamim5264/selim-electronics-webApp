import { Btn, Input, Modal } from "../../ui/legacy/primitives";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { useRef, useState } from "react";

export const posProducts = [
  { id: 1, name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", price: 150, stock: 86, category: "Lighting" },
  { id: 2, name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", price: 4800, stock: 18, category: "Fan" },
  { id: 3, name: "Vision Table Fan 12\"", sku: "VIS-TF-12", price: 2450, stock: 24, category: "Fan" },
  { id: 4, name: "Super Star LED Tube 36W", sku: "SSL-TUB-36", price: 380, stock: 0, category: "Lighting" },
  { id: 5, name: "Walton Switch 2 Gang", sku: "WAL-SW-2G", price: 180, stock: 3, category: "Electrical" },
  { id: 6, name: "Electrical Holder B22", sku: "EH-B22-STD", price: 45, stock: 210, category: "Electrical" },
  { id: 7, name: "Havells Cable 2.5mm", sku: "HAV-CAB-25", price: 620, stock: 45, category: "Cable" },
  { id: 8, name: "Butterfly Socket 3Pin", sku: "BUT-SOC-3P", price: 130, stock: 92, category: "Electrical" },
];

export const quickCategories = ["LED Bulbs", "Fans", "Switches", "Sockets", "Cables", "Holders", "Tubes", "All"];

export type CartItem = { id: number; name: string; sku: string; price: number; qty: number; discount: number; stock: number };
export type PayMethod = "Cash" | "bKash" | "Nagad" | "Card" | "Bank" | "Due";

export function POSPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [searchQ, setSearchQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([
    { id: 1, name: "Philips LED Bulb 12W", sku: "PHI-LED-12W", price: 150, qty: 3, discount: 0, stock: 86 },
    { id: 2, name: "Walton Ceiling Fan 56\"", sku: "WAL-FAN-56", price: 4800, qty: 1, discount: 200, stock: 18 },
  ]);
  const [customer, setCustomer] = useState<{ name: string; phone?: string; due?: number } | null>(null);
  const [payMethod, setPayMethod] = useState<PayMethod>("Cash");
  const [received, setReceived] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [showHold, setShowHold] = useState(false);
  const [activeCategory, setActiveCategory] = useState("All");
  const searchRef = useRef<HTMLInputElement>(null);

  const searchResults = searchQ.length > 1 ? posProducts.filter(p => p.name.toLowerCase().includes(searchQ.toLowerCase()) || p.sku.toLowerCase().includes(searchQ.toLowerCase())) : [];

  const addToCart = (p: typeof posProducts[0]) => {
    if (p.stock === 0) return;
    setCart(prev => {
      const ex = prev.find(c => c.id === p.id);
      if (ex) return prev.map(c => c.id === p.id ? { ...c, qty: Math.min(c.qty + 1, p.stock) } : c);
      return [...prev, { id: p.id, name: p.name, sku: p.sku, price: p.price, qty: 1, discount: 0, stock: p.stock }];
    });
    setSearchQ(""); setSearchOpen(false);
  };

  const updateQty = (id: number, delta: number) => {
    setCart(prev => prev.map(c => c.id === id ? { ...c, qty: Math.max(1, Math.min(c.qty + delta, c.stock)) } : c).filter(c => c.qty > 0));
  };
  const removeItem = (id: number) => setCart(prev => prev.filter(c => c.id !== id));

  const subtotal = cart.reduce((s, c) => s + (c.price * c.qty), 0);
  const totalDiscount = cart.reduce((s, c) => s + (c.discount * c.qty), 0);
  const grandTotal = subtotal - totalDiscount;
  const change = Math.max(0, Number(received) - grandTotal);
  const due = payMethod === "Due" ? Math.max(0, grandTotal - Number(received || 0)) : 0;

  const payMethods: PayMethod[] = ["Cash", "bKash", "Nagad", "Card", "Bank", "Due"];

  const holdSales = [
    { id: "H-1024", customer: "City Electric House", items: 4, total: 12400, time: "10:32 AM" },
    { id: "H-1023", customer: "Walk-in Customer", items: 2, total: 5200, time: "9:15 AM" },
  ];

  return (
    <div className="flex-1 overflow-hidden flex flex-col">
      {/* POS toolbar */}
      <div className="border-b border-[var(--border)] px-3 sm:px-5 py-3 flex items-center justify-between gap-2 bg-[var(--background)] shrink-0">
        <div className="flex min-w-0 items-center gap-4">
          <div className="hidden sm:block"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">New Sale</div><div className="text-[11px] text-[var(--muted-foreground)]">Create a counter sale</div></div>
          <div className="hidden lg:block w-px h-8 bg-[var(--border)]" />
          <div className="hidden lg:flex items-center gap-3 text-[12px] text-[var(--muted-foreground)]">
            <span className="flex items-center gap-1.5"><Icon d={icons.mapPin} size={12} /> Main Store</span>
            <span className="opacity-40">·</span>
            <span>Cashier: <strong className="text-[var(--foreground)]">MD. SELIM</strong></span>
            <span className="opacity-40">·</span>
            <span className="font-mono text-[11px]">Invoice: <strong className="text-[var(--foreground)]">#SE-20484</strong></span>
            <span className="opacity-40">·</span>
            <span>4 Sep 2026, 2:14 PM</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Btn variant="ghost" size="sm" iconLeft={<Icon d={icons.pause} size={13} />} onClick={() => setShowHold(true)}>Hold Sale</Btn>
          <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.receipt} size={13} />} onClick={() => setShowHold(true)}>Held ({holdSales.length})</Btn>
          <Btn variant="secondary" size="sm" onClick={() => onNavigate("sales")}>Sales History</Btn>
        </div>
      </div>

      {/* Main POS layout */}
      <div className="flex-1 overflow-hidden flex">

        {/* LEFT: Product search + quick add */}
        <div className="flex-1 flex flex-col border-r border-[var(--border)] overflow-hidden">

          {/* Search */}
          <div className="p-4 border-b border-[var(--border)] shrink-0">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"><Icon d={icons.search} size={14} /></span>
              <input
                ref={searchRef}
                value={searchQ}
                onChange={e => { setSearchQ(e.target.value); setSearchOpen(true); }}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
                placeholder="Search product by name, SKU or barcode…"
                className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] pl-9 pr-10 text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-[var(--foreground)] focus:ring-2 focus:ring-[var(--foreground)]/10 transition-all"
              />
              <button className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors" title="Scan barcode"><Icon d={icons.barcode} size={15} /></button>
              <kbd className="absolute right-10 top-1/2 -translate-y-1/2 text-[10px] text-[var(--muted-foreground)] font-mono border border-[var(--border)] rounded px-1 hidden md:block">F2</kbd>
            </div>

            {/* Search results dropdown */}
            {searchOpen && searchResults.length > 0 && (
              <div className="absolute z-30 mt-1 left-4 right-4 max-w-[calc(100%-2rem)] bg-[var(--background)] border border-[var(--border)] rounded-xl shadow-[var(--shadow-lg)] overflow-hidden" style={{ width: "calc(55% - 2rem)" }}>
                {searchResults.map(p => (
                  <button key={p.id} onMouseDown={() => addToCart(p)} className={`w-full flex items-center gap-4 px-4 py-3 hover:bg-[var(--secondary)] transition-colors text-left ${p.stock === 0 ? "opacity-50 cursor-not-allowed" : ""}`}>
                    <div className="flex-1 min-w-0">
                      <div className="text-[13px] font-medium text-[var(--foreground)] truncate">{p.name}</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono text-[11px] text-[var(--muted-foreground)]">{p.sku}</span>
                        <span className="opacity-40">·</span>
                        <span className={`text-[11px] font-medium ${p.stock === 0 ? "text-[var(--error)]" : p.stock <= 5 ? "text-[var(--warning)]" : "text-[var(--muted-foreground)]"}`}>
                          {p.stock === 0 ? "Out of stock" : p.stock <= 5 ? `Low stock — ${p.stock} left` : `Stock: ${p.stock}`}
                        </span>
                      </div>
                    </div>
                    <div className="text-[14px] font-semibold text-[var(--foreground)] shrink-0">{fmt(p.price)}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quick categories */}
          <div className="flex items-center gap-1.5 px-4 py-3 border-b border-[var(--border)] overflow-x-auto shrink-0">
            {quickCategories.map(cat => (
              <button key={cat} onClick={() => setActiveCategory(cat)} className={`px-3 py-1.5 rounded-md text-[12px] font-medium whitespace-nowrap transition-all ${activeCategory === cat ? "bg-[var(--foreground)] text-[var(--background)]" : "border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{cat}</button>
            ))}
          </div>

          {/* Product grid */}
          <div className="flex-1 overflow-y-auto p-4">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {posProducts.filter(p => activeCategory === "All" || p.category === activeCategory || (activeCategory === "LED Bulbs" && p.category === "Lighting")).map(p => (
                <button key={p.id} onClick={() => addToCart(p)} disabled={p.stock === 0} className={`flex flex-col items-start p-4 rounded-xl border text-left transition-all duration-150 ${p.stock === 0 ? "opacity-40 cursor-not-allowed border-[var(--border)]" : "border-[var(--border)] hover:border-[var(--foreground)]/30 hover:bg-[var(--secondary)] active:scale-[0.98]"}`}>
                  <div className="h-8 w-8 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mb-3 text-[var(--muted-foreground)]">
                    <Icon d={p.category === "Fan" ? icons.activity : p.category === "Lighting" ? icons.zap : icons.package} size={15} />
                  </div>
                  <div className="text-[13px] font-medium text-[var(--foreground)] leading-snug mb-1">{p.name}</div>
                  <div className="font-mono text-[10px] text-[var(--muted-foreground)] mb-2">{p.sku}</div>
                  <div className="flex items-center justify-between w-full">
                    <span className="text-[13px] font-semibold text-[var(--foreground)]">{fmt(p.price)}</span>
                    <span className={`text-[10px] font-medium ${p.stock === 0 ? "text-[var(--error)]" : p.stock <= 5 ? "text-[var(--warning)]" : "text-[var(--muted-foreground)]"}`}>
                      {p.stock === 0 ? "Out" : p.stock <= 5 ? `${p.stock} left` : `${p.stock} in stock`}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT: Cart + Summary + Payment */}
        <div className="w-[400px] xl:w-[420px] flex flex-col bg-[var(--background)] shrink-0 overflow-hidden">

          {/* Customer */}
          <div className="px-4 py-3 border-b border-[var(--border)] shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex-1 min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-1">Customer <kbd className="text-[9px] border border-[var(--border)] rounded px-1 font-mono ml-1">F4</kbd></div>
                {customer ? (
                  <div><div className="text-[13px] font-medium text-[var(--foreground)]">{customer.name}</div><div className="text-[11px] text-[var(--muted-foreground)]">{customer.phone}{customer.due ? <span className="text-[var(--warning)] ml-2">Due: {fmt(customer.due)}</span> : null}</div></div>
                ) : (
                  <div className="text-[13px] text-[var(--muted-foreground)]">Walk-in Customer</div>
                )}
              </div>
              <div className="flex gap-1.5">
                <Btn variant="secondary" size="sm" onClick={() => setCustomer({ name: "Rahim Electronics", phone: "01712 345678", due: 12300 })}>Change</Btn>
                {customer && <Btn variant="ghost" size="sm" onClick={() => setCustomer(null)}><Icon d={icons.x} size={12} /></Btn>}
              </div>
            </div>
          </div>

          {/* Cart */}
          <div className="flex-1 overflow-y-auto">
            {cart.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full p-8 text-center">
                <div className="h-12 w-12 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mb-4 text-[var(--muted-foreground)]"><Icon d={icons.shoppingCart} size={20} /></div>
                <div className="text-[14px] font-medium text-[var(--foreground)] mb-1">No products added</div>
                <div className="text-[12px] text-[var(--muted-foreground)]">Search for a product or scan a barcode to start a sale.</div>
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {cart.map(item => (
                  <div key={item.id} className="px-4 py-3">
                    <div className="flex items-start gap-2 mb-2">
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-medium text-[var(--foreground)] truncate">{item.name}</div>
                        <div className="font-mono text-[10px] text-[var(--muted-foreground)]">{item.sku}</div>
                        {item.stock <= 5 && item.stock > 0 && <div className="text-[10px] text-[var(--warning)] font-medium mt-0.5">Only {item.stock} units available</div>}
                      </div>
                      <button onClick={() => removeItem(item.id)} className="text-[var(--muted-foreground)] hover:text-[var(--error)] transition-colors mt-0.5 shrink-0"><Icon d={icons.trash} size={13} /></button>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-0 border border-[var(--border)] rounded-lg overflow-hidden">
                        <button onClick={() => updateQty(item.id, -1)} className="h-7 w-7 flex items-center justify-center text-[var(--muted-foreground)] hover:bg-[var(--secondary)] transition-colors"><Icon d={icons.minus} size={12} /></button>
                        <input type="number" value={item.qty} onChange={e => setCart(prev => prev.map(c => c.id === item.id ? { ...c, qty: Math.max(1, Math.min(Number(e.target.value) || 1, c.stock)) } : c))} className="w-10 h-7 text-center text-[13px] font-medium text-[var(--foreground)] bg-transparent outline-none border-x border-[var(--border)]" />
                        <button onClick={() => updateQty(item.id, 1)} className="h-7 w-7 flex items-center justify-center text-[var(--muted-foreground)] hover:bg-[var(--secondary)] transition-colors"><Icon d={icons.plus} size={12} /></button>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-[12px] text-[var(--muted-foreground)]">{fmt(item.price)} × {item.qty}</div>
                        <div className="text-[13px] font-semibold text-[var(--foreground)] w-20 text-right">{fmt(item.price * item.qty - item.discount * item.qty)}</div>
                      </div>
                    </div>
                    {item.discount > 0 && <div className="text-[10px] text-[var(--success)] mt-1">Discount: −{fmt(item.discount)} per unit</div>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Summary + Payment */}
          <div className="border-t border-[var(--border)] shrink-0">
            {/* Totals */}
            <div className="px-4 py-3 space-y-1 border-b border-[var(--border)]">
              <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Subtotal</span><span className="text-[var(--foreground)]">{fmt(subtotal)}</span></div>
              <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Discount</span><span className="text-[var(--success)]">−{fmt(totalDiscount)}</span></div>
              <div className="flex justify-between pt-2 border-t border-[var(--border)] mt-1">
                <span className="text-[15px] font-bold text-[var(--foreground)]">Total</span>
                <span className="text-[18px] font-bold text-[var(--foreground)]">{fmt(grandTotal)}</span>
              </div>
            </div>

            {/* Payment method */}
            <div className="px-4 py-3 border-b border-[var(--border)]">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-2">Payment <kbd className="text-[9px] border border-[var(--border)] rounded px-1 font-mono ml-1">F8</kbd></div>
              <div className="flex flex-wrap gap-1.5">
                {payMethods.map(m => (
                  <button key={m} onClick={() => setPayMethod(m)} className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-all ${payMethod === m ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)]" : "border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{m}</button>
                ))}
              </div>
            </div>

            {/* Cash/Due fields */}
            {payMethod === "Cash" && (
              <div className="px-4 py-3 border-b border-[var(--border)] space-y-2">
                <Input label="Amount received" type="number" placeholder={String(grandTotal)} value={received} onChange={e => setReceived(e.target.value)} />
                {Number(received) >= grandTotal && Number(received) > 0 && (
                  <div className="flex justify-between bg-[var(--secondary)] rounded-lg px-3 py-2">
                    <span className="text-[12px] text-[var(--muted-foreground)]">Change</span>
                    <span className="text-[14px] font-bold text-[var(--foreground)]">{fmt(change)}</span>
                  </div>
                )}
              </div>
            )}
            {payMethod === "Due" && (
              <div className="px-4 py-3 border-b border-[var(--border)] space-y-2">
                <Input label="Paid now" type="number" placeholder="0" value={received} onChange={e => setReceived(e.target.value)} />
                <div className="flex justify-between bg-[var(--warning-bg)] border border-[var(--warning-border)] rounded-lg px-3 py-2">
                  <span className="text-[12px] text-[var(--warning)]">Remaining due</span>
                  <span className="text-[14px] font-bold text-[var(--warning)]">{fmt(due)}</span>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="p-4 space-y-2">
              <Btn variant="primary" className="w-full !h-11 text-[14px]" iconLeft={<Icon d={icons.check} size={15} />} onClick={() => setShowSuccess(true)} disabled={cart.length === 0}>
                Complete Sale <kbd className="text-[11px] border border-[var(--background)]/30 rounded px-1.5 font-mono ml-1 opacity-70">Enter</kbd>
              </Btn>
              <div className="flex gap-2">
                <Btn variant="secondary" size="sm" className="flex-1" iconLeft={<Icon d={icons.trash} size={12} />} onClick={() => setCart([])}>Clear Cart</Btn>
                <Btn variant="secondary" size="sm" className="flex-1" iconLeft={<Icon d={icons.pause} size={12} />} onClick={() => setShowHold(true)}>Hold Sale</Btn>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sale success modal */}
      <Modal open={showSuccess} onClose={() => { setShowSuccess(false); setCart([]); setReceived(""); }} title="Sale completed" size="sm">
        <div className="text-center">
          <div className="h-12 w-12 rounded-full bg-[var(--success-bg)] border border-[var(--success-border)] flex items-center justify-center mx-auto mb-4"><Icon d={icons.checkCircle} size={22} /></div>
          <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-1">Invoice</div>
          <div className="text-[20px] font-bold text-[var(--foreground)] mb-4 font-mono">#SE-20484</div>
          <div className="space-y-2 text-left bg-[var(--secondary)] rounded-xl p-4 mb-5">
            <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Total</span><span className="font-semibold text-[var(--foreground)]">{fmt(grandTotal)}</span></div>
            <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Payment</span><span className="text-[var(--foreground)]">{payMethod}</span></div>
            {payMethod === "Cash" && Number(received) > 0 && <div className="flex justify-between text-[13px]"><span className="text-[var(--muted-foreground)]">Change</span><span className="text-[var(--foreground)]">{fmt(change)}</span></div>}
            {payMethod === "Due" && <div className="flex justify-between text-[13px]"><span className="text-[var(--warning)]">Due remaining</span><span className="text-[var(--warning)] font-semibold">{fmt(due)}</span></div>}
          </div>
          <div className="flex gap-2">
            <Btn variant="secondary" size="sm" className="flex-1" iconLeft={<Icon d={icons.printer} size={13} />}>Print</Btn>
            <Btn variant="secondary" size="sm" className="flex-1" iconLeft={<Icon d={icons.send} size={13} />}>Send</Btn>
            <Btn variant="primary" size="sm" className="flex-1" iconLeft={<Icon d={icons.plus} size={13} />} onClick={() => { setShowSuccess(false); setCart([]); setReceived(""); }}>New Sale</Btn>
          </div>
        </div>
      </Modal>

      {/* Hold sales modal */}
      <Modal open={showHold} onClose={() => setShowHold(false)} title="Held sales" size="sm">
        <div className="space-y-2 mb-4">
          {holdSales.map(h => (
            <div key={h.id} className="flex items-center gap-3 border border-[var(--border)] rounded-xl p-3">
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-semibold text-[var(--foreground)] font-mono">#{h.id}</div>
                <div className="text-[12px] text-[var(--muted-foreground)]">{h.customer} · {h.items} items · {h.time}</div>
                <div className="text-[13px] font-semibold text-[var(--foreground)] mt-1">{fmt(h.total)}</div>
              </div>
              <div className="flex flex-col gap-1">
                <Btn variant="primary" size="sm" onClick={() => setShowHold(false)}>Resume</Btn>
                <Btn variant="ghost" size="sm"><Icon d={icons.trash} size={13} /></Btn>
              </div>
            </div>
          ))}
        </div>
        {cart.length > 0 && (
          <div className="pt-3 border-t border-[var(--border)]">
            <div className="text-[12px] text-[var(--muted-foreground)] mb-2">Hold current sale ({cart.length} items · {fmt(grandTotal)})?</div>
            <Btn variant="secondary" size="sm" className="w-full" onClick={() => { setShowHold(false); setCart([]); }}>Hold and clear</Btn>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 05 — SALES MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════

