import { Badge, Btn } from "../../ui/legacy/primitives";
import { FilterChip } from "../../ui/legacy/blocks";
import { Icon, fmt, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export const finPeriods = ["Today", "7 Days", "30 Days", "3 Months", "1 Year"];

export const finTransactions = [
  { date: "4 Sep", ref: "SE-20483", type: "Sale", desc: "POS Sale — Mahbub", amount: 8450, positive: true },
  { date: "4 Sep", ref: "ORD-4821", type: "Online Sale", desc: "Online Order — Farhan Ahmed", amount: 5710, positive: true },
  { date: "4 Sep", ref: "PAY-C-0081", type: "Customer Payment", desc: "Rahim Electronics", amount: 5000, positive: true },
  { date: "4 Sep", ref: "PAY-0091", type: "Supplier Payment", desc: "Walton Distributor — Dhaka", amount: 300000, positive: false },
  { date: "4 Sep", ref: "EXP-00990", type: "Expense", desc: "Electricity Bill — DESCO", amount: 18500, positive: false },
  { date: "3 Sep", ref: "SE-20481", type: "Sale", desc: "POS Sale — MD. SELIM", amount: 14200, positive: true },
  { date: "3 Sep", ref: "PAY-C-0080", type: "Customer Payment", desc: "City Electric House", amount: 12000, positive: true },
  { date: "2 Sep", ref: "EXP-00989", type: "Expense", desc: "Internet Bill", amount: 3500, positive: false },
];

// Minimal SVG sparkline for finance chart
export function FinanceChart({ period }: { period: string }) {
  const W = 700; const H = 160; const P = 32;
  const rev =    [180, 220, 195, 240, 210, 284, 260, 275, 310, 284];
  const exp =    [ 60,  70,  65,  80,  72,  85,  78,  82,  90,  85];
  const profit = rev.map((r, i) => r - exp[i]);
  const all = [...rev, ...exp, ...profit];
  const maxV = Math.max(...all); const minV = Math.min(...all);
  const scaleY = (v: number) => P + (H - 2 * P) * (1 - (v - minV) / (maxV - minV));
  const scaleX = (i: number) => P + (i / (rev.length - 1)) * (W - 2 * P);
  const line = (data: number[]) => data.map((v, i) => `${i === 0 ? "M" : "L"}${scaleX(i).toFixed(1)},${scaleY(v).toFixed(1)}`).join(" ");
  const labels = period === "Today" ? ["9AM","10AM","11AM","12PM","1PM","2PM","3PM","4PM","5PM","6PM"]
    : period === "7 Days" ? ["Mon","Tue","Wed","Thu","Fri","Sat","Sun","","",""]
    : ["1","","","","7","","","","","30"];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: 160 }}>
      <path d={line(rev)} fill="none" stroke="var(--foreground)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d={line(exp)} fill="none" stroke="var(--muted-foreground)" strokeWidth="1" strokeDasharray="4,3" strokeLinecap="round" strokeLinejoin="round" />
      <path d={line(profit)} fill="none" stroke="var(--success)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {rev.map((_, i) => i % 3 === 0 && (
        <line key={i} x1={scaleX(i)} y1={P} x2={scaleX(i)} y2={H - P} stroke="var(--border)" strokeWidth="0.5" />
      ))}
      {labels.filter(Boolean).map((l, i) => i % 2 === 0 && <text key={i} x={scaleX(i * 1)} y={H - 6} textAnchor="middle" fontSize="9" fill="var(--muted-foreground)" fontFamily="var(--font-sans)">{l}</text>)}
    </svg>
  );
}

export function FinancePage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [period, setPeriod] = useState("30 Days");
  const [txFilter, setTxFilter] = useState("All");

  const filteredTx = finTransactions.filter(t => txFilter === "All" || t.type === txFilter || (txFilter === "Sales" && t.type.includes("Sale")) || (txFilter === "Customer Payments" && t.type === "Customer Payment") || (txFilter === "Supplier Payments" && t.type === "Supplier Payment") || (txFilter === "Expenses" && t.type === "Expense"));

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1200px] mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div><h1 className="text-[22px] font-bold text-[var(--foreground)] tracking-tight">Finance</h1><p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">Monitor revenue, expenses, profit and outstanding balances.</p></div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
              {finPeriods.map(p => <FilterChip key={p} label={p} active={period === p} onClick={() => setPeriod(p)} />)}
            </div>
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.arrowDown} size={13} />}>Export</Btn>
          </div>
        </div>

        {/* KPI row — 5 cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {[
            { label: "Revenue", value: "৳ 2,84,500", sub: "↑ 8.6% vs prev" },
            { label: "Cost of Goods Sold", value: "৳ 2,21,700", sub: "" },
            { label: "Gross Profit", value: "৳ 62,800", sub: "22.1% margin" },
            { label: "Expenses", value: "৳ 18,500", sub: "" },
            { label: "Net Profit", value: "৳ 44,300", sub: "15.6% margin" },
          ].map(c => (
            <div key={c.label} className="border border-[var(--border)] rounded-xl bg-[var(--card)] px-4 py-3">
              <div className="text-[11px] text-[var(--muted-foreground)] mb-1">{c.label}</div>
              <div className="text-[18px] font-bold text-[var(--foreground)] leading-tight">{c.value}</div>
              {c.sub && <div className="text-[11px] text-[var(--success)] mt-0.5">{c.sub}</div>}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 space-y-5">
            {/* Financial Overview chart */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Financial overview</div>
                <div className="flex items-center gap-4 text-[11px]">
                  <span className="flex items-center gap-1.5"><span className="inline-block h-px w-5 bg-[var(--foreground)]" /> Revenue</span>
                  <span className="flex items-center gap-1.5"><span className="inline-block h-px w-5 border-t border-dashed border-[var(--muted-foreground)]" /> Expenses</span>
                  <span className="flex items-center gap-1.5"><span className="inline-block h-px w-5 bg-[var(--success)]" /> Net Profit</span>
                </div>
              </div>
              <FinanceChart period={period} />
            </div>

            {/* Cash flow */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
              <div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight mb-4">Cash flow</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[{ label: "Money In", value: "৳ 31,20,000", sub: "Customer payments · Sales", pos: true },
                  { label: "Money Out", value: "৳ 26,80,000", sub: "Supplier payments · Expenses", pos: false },
                  { label: "Net Cash Flow", value: "৳ 4,40,000", sub: "Positive cash position", pos: true }].map(c => (
                  <div key={c.label} className="border border-[var(--border)] rounded-lg p-4">
                    <div className="text-[11px] text-[var(--muted-foreground)] mb-1">{c.label}</div>
                    <div className={`text-[17px] font-bold ${c.label === "Net Cash Flow" ? "text-[var(--success)]" : "text-[var(--foreground)]"}`}>{c.value}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)] mt-1">{c.sub}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent transactions */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
                <div className="text-[13px] font-semibold text-[var(--foreground)] tracking-tight">Recent financial activity</div>
                <div className="flex items-center gap-1 p-0.5 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
                  {["All","Sales","Customer Payments","Supplier Payments","Expenses"].map(f => <FilterChip key={f} label={f === "All" ? "All" : f.replace(" Payments","").replace("Supplier","Supplier")} active={txFilter === f} onClick={() => setTxFilter(f)} />)}
                </div>
              </div>
              <table className="w-full text-[13px]">
                <thead><tr className="border-b border-[var(--border)] bg-[var(--secondary)]">{["Date","Reference","Type","Description","Amount"].map(h => <th key={h} className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] ${h === "Amount" ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
                <tbody>
                  {filteredTx.map((t, i) => (
                    <tr key={i} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--secondary)] transition-colors">
                      <td className="px-4 py-3 text-[var(--muted-foreground)] whitespace-nowrap">{t.date}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[var(--foreground)]">{t.ref}</td>
                      <td className="px-4 py-3"><Badge variant={t.positive ? "success" : "default"}>{t.type}</Badge></td>
                      <td className="px-4 py-3 text-[var(--muted-foreground)]">{t.desc}</td>
                      <td className="px-4 py-3 text-right"><span className={`font-semibold ${t.positive ? "text-[var(--success)]" : "text-[var(--foreground)]"}`}>{t.positive ? "+" : "−"}{fmt(t.amount)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right column */}
          <div className="space-y-4">
            {/* Business position */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-4">Business position</div>
              <div className="space-y-3">
                {[{ label: "Customer Receivables", value: "৳ 34,10,200", action: "View Customer Dues", nav: "customer-dues", color: "text-[var(--warning)]" },
                  { label: "Supplier Payables", value: "৳ 27,10,000", action: "View Supplier Payables", nav: "supplier-payables", color: "text-[var(--warning)]" },
                  { label: "Inventory Value", value: "৳ 1,84,50,000", action: "View Inventory", nav: "inventory", color: "text-[var(--foreground)]" }].map(item => (
                  <div key={item.label} className="border border-[var(--border)] rounded-lg p-3">
                    <div className="text-[11px] text-[var(--muted-foreground)] mb-0.5">{item.label}</div>
                    <div className={`text-[15px] font-bold mb-2 ${item.color}`}>{item.value}</div>
                    <button className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors" onClick={() => onNavigate(item.nav)}>{item.action} →</button>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick breakdown */}
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Revenue by channel</div>
              <div className="space-y-2.5">
                {[{ label: "POS Sales", value: 240000, pct: 84 }, { label: "Online Orders", value: 44500, pct: 16 }].map(c => (
                  <div key={c.label}>
                    <div className="flex justify-between text-[12px] mb-1"><span className="text-[var(--muted-foreground)]">{c.label}</span><span className="font-medium text-[var(--foreground)]">{fmt(c.value)}</span></div>
                    <div className="h-1.5 rounded-full bg-[var(--secondary)] border border-[var(--border)]"><div className="h-full rounded-full bg-[var(--foreground)]" style={{ width: `${c.pct}%` }} /></div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[var(--muted-foreground)] mb-3">Expense breakdown</div>
              <div className="space-y-2">
                {[{ label: "Rent", pct: 61 }, { label: "Utilities", pct: 14 }, { label: "Salaries", pct: 16 }, { label: "Other", pct: 9 }].map(e => (
                  <div key={e.label} className="flex items-center gap-2 text-[12px]">
                    <span className="text-[var(--muted-foreground)] w-20 shrink-0">{e.label}</span>
                    <div className="flex-1 h-1.5 rounded-full bg-[var(--secondary)] border border-[var(--border)]"><div className="h-full rounded-full bg-[var(--muted-foreground)]" style={{ width: `${e.pct}%` }} /></div>
                    <span className="text-[var(--muted-foreground)] w-8 text-right">{e.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 18 — REPORTS & ANALYTICS
// ══════════════════════════════════════════════════════════════════════════════

