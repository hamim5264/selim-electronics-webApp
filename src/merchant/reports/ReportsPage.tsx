import { Badge, Btn } from "../../ui/legacy/primitives";
import { FilterChip } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { allCustomers } from "../customers/CustomersPage";
import { invStatusMap, inventoryData } from "../inventory/legacyInventoryData";
import { useState } from "react";

export type ReportTab = "sales" | "products" | "inventory" | "purchases" | "customers" | "expenses" | "finance";

export const reportTabLabels: Record<ReportTab, string> = {
  sales: "Sales", products: "Products", inventory: "Inventory",
  purchases: "Purchases", customers: "Customers", expenses: "Expenses", finance: "Finance",
};

// Simple horizontal bar helper
export function HBar({ label, value, max, formatted }: { label: string; value: number; max: number; formatted: string }) {
  return (
    <div className="flex items-center gap-3 text-[12px]">
      <span className="text-[var(--muted-foreground)] w-28 shrink-0 truncate">{label}</span>
      <div className="flex-1 h-1.5 rounded-full bg-[var(--secondary)] border border-[var(--border)]"><div className="h-full rounded-full bg-[var(--foreground)]" style={{ width: `${(value / max) * 100}%` }} /></div>
      <span className="font-medium text-[var(--foreground)] w-24 text-right">{formatted}</span>
    </div>
  );
}

// Compact sparkline for sales report
export function ReportSparkline() {
  const data = [420, 580, 510, 640, 720, 680, 810, 750, 920, 840, 1080, 960];
  const W = 600; const H = 100; const P = 16;
  const max = Math.max(...data); const min = Math.min(...data);
  const sx = (i: number) => P + (i / (data.length - 1)) * (W - 2 * P);
  const sy = (v: number) => P + (H - 2 * P) * (1 - (v - min) / (max - min));
  const d = data.map((v, i) => `${i === 0 ? "M" : "L"}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" ");
  const area = d + ` L${sx(data.length - 1).toFixed(1)},${H - P} L${sx(0).toFixed(1)},${H - P} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: 100 }}>
      <defs><linearGradient id="rg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--foreground)" stopOpacity="0.06" /><stop offset="100%" stopColor="var(--foreground)" stopOpacity="0" /></linearGradient></defs>
      <path d={area} fill="url(#rg)" />
      <path d={d} fill="none" stroke="var(--foreground)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ReportsPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [tab, setTab] = useState<ReportTab>("sales");
  const [period, setPeriod] = useState("This Month");

  const reportPeriods = ["Today", "This Week", "This Month", "Last Month", "3 Months", "1 Year"];

  const renderReport = () => {
    switch (tab) {
      case "sales": return (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[{ label: "Total Sales", value: "৳ 84,20,000" }, { label: "Orders", value: "1,284" }, { label: "Avg. Order Value", value: "৳ 6,557" }, { label: "Total Discounts", value: "৳ 1,84,500" }].map(c => (
              <div key={c.label} className="border border-[var(--border)] rounded-xl bg-[var(--card)] px-4 py-3"><div className="text-[11px] text-[var(--muted-foreground)] mb-1">{c.label}</div><div className="text-[18px] font-bold text-[var(--foreground)]">{c.value}</div></div>
            ))}
          </div>
          {/* Sales trend */}
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
            <div className="flex items-center justify-between mb-3"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Sales performance</div><div className="flex items-center gap-1 p-0.5 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">{["7d","30d","3m","1y"].map(p => <FilterChip key={p} label={p} active={p === "30d"} onClick={() => {}} />)}</div></div>
            <ReportSparkline />
          </div>
          {/* Top products */}
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border)] flex justify-between"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Top products by revenue</div><button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]" onClick={() => setTab("products")}>See product report →</button></div>
            <table className="w-full text-[13px]"><thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["#","Product","Units Sold","Revenue","Profit"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Units Sold","Revenue","Profit"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
              <tbody>{[{ n: "Walton Ceiling Fan 56\"", u: 142, rev: 681600, profit: 71000 }, { n: "Philips LED Bulb 12W", u: 896, rev: 134400, profit: 44800 }, { n: "Vision Table Fan 12\"", u: 204, rev: 499800, profit: 71400 }, { n: "Butterfly Socket 3 Pin", u: 418, rev: 54340, profit: 14630 }, { n: "Havells Cable 2.5mm", u: 88, rev: 54560, profit: 8800 }].map((p, i) => (
                <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors"><td className="px-4 py-3 text-[var(--muted-foreground)] font-mono text-[11px]">{i + 1}</td><td className="px-4 py-3 font-medium text-[var(--foreground)]">{p.n}</td><td className="px-4 py-3 text-right text-[var(--foreground)]">{p.u.toLocaleString()}</td><td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(p.rev)}</td><td className="px-4 py-3 text-right text-[var(--success)]">{fmt(p.profit)}</td></tr>
              ))}</tbody>
            </table>
          </div>
          {/* Sales channel */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight mb-4">Sales by channel</div>
              <div className="space-y-3">
                <HBar label="POS" value={6840000} max={8420000} formatted="৳ 68,40,000" />
                <HBar label="Online" value={1580000} max={8420000} formatted="৳ 15,80,000" />
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight mb-4">Payment method distribution</div>
              <div className="space-y-3">
                {[{ l: "Cash", v: 3200000 }, { l: "bKash", v: 2100000 }, { l: "Bank", v: 1480000 }, { l: "SSLCommerz", v: 1080000 }, { l: "Nagad", v: 560000 }].map(r => <HBar key={r.l} label={r.l} value={r.v} max={3200000} formatted={fmt(r.v)} />)}
              </div>
            </div>
          </div>
        </div>
      );

      case "products": return (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[{ label: "Total Products", value: "248" }, { label: "Top Sellers", value: "28" }, { label: "Slow Moving", value: "42" }, { label: "Out of Stock", value: "7" }].map(c => (
              <div key={c.label} className="border border-[var(--border)] rounded-xl bg-[var(--card)] px-4 py-3"><div className="text-[11px] text-[var(--muted-foreground)] mb-1">{c.label}</div><div className="text-[18px] font-bold text-[var(--foreground)]">{c.value}</div></div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[13px] font-semibold text-[var(--foreground)] mb-4">Top selling products</div>
              <div className="space-y-3">{[{ l: "Walton Ceiling Fan 56\"", v: 142 }, { l: "Philips LED Bulb 12W", v: 896 }, { l: "Vision Table Fan 12\"", v: 204 }, { l: "Butterfly Socket 3 Pin", v: 418 }].map(p => <HBar key={p.l} label={p.l} value={p.v} max={896} formatted={`${p.v} units`} />)}</div>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[13px] font-semibold text-[var(--foreground)] mb-4">Slow-moving items</div>
              <div className="space-y-2 text-[13px]">{[{ name: "Panasonic Wall Fan 16\"", days: 38 }, { name: "Super Star LED Tube 36W", days: 52 }, { name: "Standard Holder B22", days: 61 }].map(p => (
                <div key={p.name} className="flex items-center justify-between py-2 border-b border-[var(--border)] last:border-b-0"><span className="text-[var(--foreground)] font-medium">{p.name}</span><Badge variant="warning">{p.days}d no sale</Badge></div>
              ))}</div>
            </div>
          </div>
        </div>
      );

      case "inventory": return (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[{ label: "Total Inventory Value", value: "৳ 1,84,50,000" }, { label: "Total Units", value: "4,826" }, { label: "Low Stock Items", value: "18", warn: true }, { label: "Out of Stock", value: "7", err: true }].map(c => (
              <div key={c.label} className="border border-[var(--border)] rounded-xl bg-[var(--card)] px-4 py-3"><div className="text-[11px] text-[var(--muted-foreground)] mb-1">{c.label}</div><div className={`text-[18px] font-bold ${c.err ? "text-[var(--error)]" : c.warn ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{c.value}</div></div>
            ))}
          </div>
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border)] flex justify-between"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Inventory by product</div><button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]" onClick={() => onNavigate("inventory")}>Open inventory →</button></div>
            <table className="w-full text-[13px]"><thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Product","Stock","Inventory Value","Last Sale","Status"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Stock","Inventory Value"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
              <tbody>{inventoryData.slice(0, 6).map((p, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors"><td className="px-4 py-3 font-medium text-[var(--foreground)]">{p.name}</td><td className="px-4 py-3 text-right"><span className={p.status === "out_of_stock" ? "text-[var(--error)] font-bold" : p.status === "low_stock" ? "text-[var(--warning)] font-bold" : "text-[var(--foreground)]"}>{p.stock}</span></td><td className="px-4 py-3 text-right text-[var(--foreground)]">{fmt(p.stock * p.buyingPrice)}</td><td className="px-4 py-3 text-[var(--muted-foreground)]">4 Sep 2026</td><td className="px-4 py-3"><Badge variant={invStatusMap[p.status].v} dot>{invStatusMap[p.status].l}</Badge></td></tr>)}</tbody>
            </table>
          </div>
        </div>
      );

      case "purchases": return (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[{ label: "Total Purchases", value: "৳ 35,80,000" }, { label: "Purchase Orders", value: "86" }, { label: "Avg. PO Value", value: "৳ 41,628" }, { label: "Outstanding Payables", value: "৳ 27,10,000", warn: true }].map(c => (
              <div key={c.label} className={`border rounded-xl bg-[var(--card)] px-4 py-3 ${(c as any).warn ? "border-[var(--warning-border)]" : "border-[var(--border)]"}`}><div className="text-[11px] text-[var(--muted-foreground)] mb-1">{c.label}</div><div className={`text-[18px] font-bold ${(c as any).warn ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{c.value}</div></div>
            ))}
          </div>
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
            <div className="text-[13px] font-semibold text-[var(--foreground)] mb-4">Top suppliers by purchase value</div>
            <div className="space-y-3">{[{ l: "Walton Distributor — Dhaka", v: 1850000, p: 1600000, d: 250000 }, { l: "Philips Bangladesh Ltd.", v: 920000, p: 920000, d: 0 }, { l: "Vision Electronics Dist.", v: 680000, p: 360000, d: 320000 }, { l: "Havells Bangladesh", v: 450000, p: 450000, d: 0 }].map(s => (
              <div key={s.l} className="flex items-center justify-between py-2.5 border-b border-[var(--border)] last:border-b-0 text-[13px]">
                <div className="w-48 truncate text-[var(--foreground)] font-medium">{s.l}</div>
                <div className="flex gap-8 text-right"><div><div className="text-[10px] text-[var(--muted-foreground)]">Purchased</div><div className="font-semibold text-[var(--foreground)]">{fmt(s.v)}</div></div><div><div className="text-[10px] text-[var(--muted-foreground)]">Paid</div><div className="text-[var(--success)]">{fmt(s.p)}</div></div><div><div className="text-[10px] text-[var(--muted-foreground)]">Outstanding</div><div className={s.d > 0 ? "text-[var(--warning)] font-semibold" : "text-[var(--muted-foreground)]"}>{s.d > 0 ? fmt(s.d) : "—"}</div></div></div>
              </div>
            ))}</div>
          </div>
        </div>
      );

      case "customers": return (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[{ label: "Total Customers", value: "2,840" }, { label: "New This Month", value: "48" }, { label: "Active", value: "2,610" }, { label: "Customers With Due", value: "184", warn: true }].map(c => (
              <div key={c.label} className="border border-[var(--border)] rounded-xl bg-[var(--card)] px-4 py-3"><div className="text-[11px] text-[var(--muted-foreground)] mb-1">{c.label}</div><div className={`text-[18px] font-bold ${(c as any).warn ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{c.value}</div></div>
            ))}
          </div>
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border)] flex justify-between"><div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Top customers by spending</div><button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]" onClick={() => onNavigate("customers")}>Open customers →</button></div>
            <table className="w-full text-[13px]"><thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Customer","Orders","Total Spent","Outstanding"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${["Orders","Total Spent","Outstanding"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
              <tbody>{allCustomers.map((c, i) => <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors"><td className="px-4 py-3 font-medium text-[var(--foreground)]">{c.name}<div className="text-[10px] font-mono text-[var(--muted-foreground)]">{c.customerId}</div></td><td className="px-4 py-3 text-right text-[var(--muted-foreground)]">{c.orders}</td><td className="px-4 py-3 text-right font-semibold text-[var(--foreground)]">{fmt(c.totalSpent)}</td><td className="px-4 py-3 text-right">{c.outstanding > 0 ? <span className="text-[var(--warning)] font-semibold">{fmt(c.outstanding)}</span> : <span className="text-[var(--muted-foreground)]">—</span>}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      );

      case "expenses": return (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[{ label: "Total Expenses", value: "৳ 2,48,500" }, { label: "Unpaid", value: "৳ 35,000", warn: true }, { label: "Largest Category", value: "Rent · ৳ 80,000" }].map(c => (
              <div key={c.label} className="border border-[var(--border)] rounded-xl bg-[var(--card)] px-4 py-3"><div className="text-[11px] text-[var(--muted-foreground)] mb-1">{c.label}</div><div className={`text-[18px] font-bold ${(c as any).warn ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{c.value}</div></div>
            ))}
          </div>
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
            <div className="text-[13px] font-semibold text-[var(--foreground)] mb-4">Expenses by category</div>
            <div className="space-y-3">{[{ l: "Rent", v: 80000 }, { l: "Utilities", v: 18500 }, { l: "Salaries", v: 12000 }, { l: "Delivery", v: 4800 }, { l: "Internet", v: 3500 }, { l: "Office", v: 1700 }, { l: "Packaging", v: 0 }].filter(e => e.v > 0).map(e => <HBar key={e.l} label={e.l} value={e.v} max={80000} formatted={fmt(e.v)} />)}</div>
          </div>
        </div>
      );

      case "finance": return (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {[{ label: "Revenue", value: "৳ 2,84,500" }, { label: "COGS", value: "৳ 2,21,700" }, { label: "Gross Profit", value: "৳ 62,800" }, { label: "Expenses", value: "৳ 18,500" }, { label: "Net Profit", value: "৳ 44,300" }].map(c => (
              <div key={c.label} className="border border-[var(--border)] rounded-xl bg-[var(--card)] px-4 py-3"><div className="text-[11px] text-[var(--muted-foreground)] mb-1">{c.label}</div><div className="text-[16px] font-bold text-[var(--foreground)]">{c.value}</div></div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[13px] font-semibold text-[var(--foreground)] mb-4">Receivables</div>
              <div className="text-[24px] font-bold text-[var(--warning)] mb-1">৳ 34,10,200</div>
              <div className="text-[12px] text-[var(--muted-foreground)] mb-3">Outstanding dues from 184 customers</div>
              <button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors" onClick={() => onNavigate("customer-dues")}>View Customer Dues →</button>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[13px] font-semibold text-[var(--foreground)] mb-4">Payables</div>
              <div className="text-[24px] font-bold text-[var(--warning)] mb-1">৳ 27,10,000</div>
              <div className="text-[12px] text-[var(--muted-foreground)] mb-3">Outstanding amounts owed to suppliers</div>
              <button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors" onClick={() => onNavigate("supplier-payables")}>View Supplier Payables →</button>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl bg-[var(--secondary)] px-5 py-4 flex items-center gap-3">
            <Icon d={icons.info} size={14} />
            <p className="text-[12px] text-[var(--muted-foreground)]">This report is a read-only summary. To modify transactions, navigate to the source module.</p>
          </div>
        </div>
      );
    }
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1200px] mx-auto space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div><h1 className="text-[22px] font-bold text-[var(--foreground)] tracking-tight">Reports</h1><p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">Analyze sales, inventory, purchases and financial performance.</p></div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
              {reportPeriods.map(p => <FilterChip key={p} label={p} active={period === p} onClick={() => setPeriod(p)} />)}
            </div>
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.arrowDown} size={13} />}>Export Report</Btn>
          </div>
        </div>

        {/* Tab selector */}
        <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-xl w-fit">
          {(Object.keys(reportTabLabels) as ReportTab[]).map(t => (
            <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-lg text-[13px] font-medium transition-all ${tab === t ? "bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] shadow-sm" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>
              {reportTabLabels[t]}
            </button>
          ))}
        </div>

        {renderReport()}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 19 — EMPLOYEES, ROLES & PERMISSIONS
// ══════════════════════════════════════════════════════════════════════════════

