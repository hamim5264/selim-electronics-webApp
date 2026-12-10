import { useLocale } from "../../i18n";

const greetingKey = () => { const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Dhaka" }).format(new Date())); return h < 12 ? "dash.goodMorning" as const : h < 17 ? "dash.goodAfternoon" as const : "dash.goodEvening" as const; };
import { Badge, BadgeVariant, Btn, Skeleton } from "../../ui/legacy/primitives";
import { Icon, icons } from "../../ui/legacy/icons";
import { useState } from "react";

export const salesChartData = [18200,24500,19800,32100,28400,15600,22300,35800,41200,38600,29400,44100,52300,48700,39200,33600,45800,58200,62400,55100,49800,43200,38900,52700,61300,57800,48200,53400,67800,71200];

export function SalesChart({ period }: { period: string }) {
  const w = 680, h = 180, pad = { top: 16, right: 16, bottom: 32, left: 52 };
  const iw = w - pad.left - pad.right, ih = h - pad.top - pad.bottom;
  const slices: Record<string, number[]> = { Today: salesChartData.slice(-1), "7d": salesChartData.slice(-7), "30d": salesChartData, "3m": salesChartData, "1y": salesChartData };
  const data = slices[period] || salesChartData;
  const min = Math.min(...data) * 0.9, max = Math.max(...data) * 1.05;
  const x = (i: number) => pad.left + (i / Math.max(data.length - 1, 1)) * iw;
  const y = (v: number) => pad.top + ih - ((v - min) / (max - min)) * ih;
  const linePath = data.map((v, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(v)}`).join(" ");
  const areaPath = `${linePath} L${x(data.length - 1)},${h - pad.bottom} L${x(0)},${h - pad.bottom} Z`;
  const ticks = 4;
  const yTicks = Array.from({ length: ticks + 1 }, (_, i) => min + ((max - min) * i) / ticks).reverse();
  const xLabels = data.length > 7 ? [0, 7, 14, 21, 29].filter(i => i < data.length) : data.map((_, i) => i);
  const getLabel = (i: number) => { if (data.length <= 7) return ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][i % 7]; const d = new Date(2026, 7, i + 5); return `${d.getDate()} ${d.toLocaleString("en", { month: "short" })}`; };
  const fmtK = (v: number) => v >= 100000 ? `৳${(v / 100000).toFixed(1)}L` : `৳${(v / 1000).toFixed(0)}k`;
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} className="overflow-visible">
      <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--foreground)" stopOpacity="0.08" /><stop offset="100%" stopColor="var(--foreground)" stopOpacity="0" /></linearGradient></defs>
      {yTicks.map((v, i) => <g key={i}><line x1={pad.left} y1={y(v)} x2={w - pad.right} y2={y(v)} stroke="var(--border)" strokeWidth={0.8} strokeDasharray="4 4" /><text x={pad.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle" fontSize={10} fill="var(--muted-foreground)">{fmtK(v)}</text></g>)}
      {xLabels.map(i => <text key={i} x={x(i)} y={h - 4} textAnchor="middle" fontSize={10} fill="var(--muted-foreground)">{getLabel(i)}</text>)}
      <path d={areaPath} fill="url(#cg)" />
      <path d={linePath} fill="none" stroke="var(--foreground)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(data.length - 1)} cy={y(data[data.length - 1])} r={3} fill="var(--foreground)" />
    </svg>
  );
}

export const topProducts = [
  { name: "Walton Ceiling Fan 56\"", category: "Fan", units: 142, revenue: "৳ 7,10,000" },
  { name: "Philips LED Bulb 12W", category: "Lighting", units: 896, revenue: "৳ 4,48,000" },
  { name: "Vision Table Fan", category: "Fan", units: 204, revenue: "৳ 3,26,400" },
  { name: "Super Star LED Tube Light", category: "Lighting", units: 512, revenue: "৳ 2,56,000" },
  { name: "Walton Switch 2 Gang", category: "Electrical", units: 738, revenue: "৳ 2,21,400" },
];
export const recentSalesDash = [
  { invoice: "#SE-20483", customer: "Walk-in Customer", amount: "৳ 8,450", payment: "Cash", status: "paid" as const, time: "11:42 AM" },
  { invoice: "#SE-20482", customer: "Rahim Electronics", amount: "৳ 12,300", payment: "bKash", status: "paid" as const, time: "10:58 AM" },
  { invoice: "#SE-20481", customer: "MD. Karim", amount: "৳ 3,200", payment: "Cash", status: "paid" as const, time: "10:21 AM" },
  { invoice: "#SE-20480", customer: "City Electric House", amount: "৳ 28,500", payment: "Credit", status: "due" as const, time: "9:45 AM" },
];
export const onlineOrders = [
  { id: "#OD-4821", customer: "Farhan Ahmed", amount: "৳ 14,200", payment: "bKash", status: "new" as const },
  { id: "#OD-4820", customer: "Nusrat Jahan", amount: "৳ 6,800", payment: "Card", status: "confirmed" as const },
  { id: "#OD-4819", customer: "Tanvir Islam", amount: "৳ 22,500", payment: "bKash", status: "preparing" as const },
];
export const invAlerts = [
  { name: "Philips LED Bulb 12W", qty: 6, level: "low" as const },
  { name: "Walton Fan 56\"", qty: 2, level: "critical" as const },
  { name: "Super Star LED Tube 36W", qty: 0, level: "out" as const },
  { name: "Vision Table Fan 12\"", qty: 4, level: "low" as const },
];
export const activityFeed = [
  { icon: icons.boxOpen, title: "Purchase order received", desc: "PO-2048 from Walton Bangladesh — 240 units", time: "12 min ago" },
  { icon: icons.shoppingCart, title: "New online order", desc: "#OD-4821 · Farhan Ahmed · ৳ 14,200", time: "28 min ago" },
  { icon: icons.package, title: "Stock adjusted", desc: "Walton Fan 56\" — quantity corrected to 18", time: "1 hr ago" },
  { icon: icons.receipt, title: "Payment received", desc: "Rahim Electronics settled ৳ 12,300 due", time: "2 hr ago" },
];
export const orderBadge: Record<string, { v: BadgeVariant; l: string }> = { new: { v: "info", l: "New" }, confirmed: { v: "default", l: "Confirmed" }, preparing: { v: "warning", l: "Preparing" }, out_for_delivery: { v: "warning", l: "Out for delivery" }, delivered: { v: "success", l: "Delivered" }, paid: { v: "success", l: "Paid" }, due: { v: "error", l: "Due" } };

export type DashView = "populated" | "loading" | "empty";
export function DashboardPage({ onNavigate, businessName }: { onNavigate: (id: string) => void; businessName: string }) {
  const { t, date } = useLocale();
  const [period, setPeriod] = useState("30d");
  const [view, setView] = useState<DashView>("populated");
  const periods = ["Today", "7d", "30d", "3m", "1y"];
  if (view === "loading") return <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5"><div className="flex justify-between"><div className="space-y-2"><Skeleton className="h-7 w-56" /><Skeleton className="h-4 w-72" /></div><div className="flex gap-2"><Skeleton className="h-8 w-24" /><Skeleton className="h-8 w-28" /></div></div><div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">{[...Array(4)].map((_, i) => <div key={i} className="border border-[var(--border)] rounded-xl p-5 space-y-3"><Skeleton className="h-3 w-20" /><Skeleton className="h-8 w-32" /><Skeleton className="h-3 w-16" /></div>)}</div><div className="border border-[var(--border)] rounded-xl p-5 space-y-4"><Skeleton className="h-4 w-40" /><Skeleton className="h-44 w-full" /></div></div>;
  if (view === "empty") return <div className="flex-1 flex items-center justify-center p-12"><div className="text-center max-w-xs"><div className="h-12 w-12 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center mx-auto mb-4 text-[var(--muted-foreground)]"><Icon d={icons.activity} size={20} /></div><div className="text-[15px] font-semibold text-[var(--foreground)] mb-1 tracking-tight">No business activity yet</div><div className="text-[13px] text-[var(--muted-foreground)] mb-5">Start by adding products and recording your first sale.</div><div className="flex gap-2 justify-center"><Btn variant="primary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />}>Add Product</Btn><Btn variant="secondary" size="sm" onClick={() => onNavigate("pos")}>New Sale</Btn></div></div></div>;
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-4 sm:p-6 max-w-[1280px] mx-auto space-y-5">
        <div className="flex items-center gap-2 p-2 bg-[var(--secondary)] border border-[var(--border)] rounded-lg text-[11px] text-[var(--muted-foreground)] w-fit">
          {(["populated","loading","empty"] as DashView[]).map(v => <button key={v} onClick={() => setView(v)} className={`px-2.5 py-1 rounded-md font-medium capitalize transition-colors ${view === v ? "bg-[var(--background)] text-[var(--foreground)] shadow-sm" : "hover:text-[var(--foreground)]"}`}>{v}</button>)}
          <span className="pl-1 opacity-50">state preview</span>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div><h1 className="text-[22px] font-semibold tracking-tight text-[var(--foreground)] leading-tight">{t(greetingKey(), { name: businessName })}</h1><p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">Here&apos;s what&apos;s happening across your business today — <span className="text-[var(--foreground)]">{date(new Date())}</span></p></div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Btn variant="secondary" size="sm" iconLeft={<Icon d={icons.plus} size={13} />}>Add Product</Btn>
            <Btn variant="primary" size="sm" iconLeft={<Icon d={icons.zap} size={13} />} onClick={() => onNavigate("pos")}>New Sale</Btn>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[{ label: "Today's Sales", value: "৳ 2,84,500", change: "12.4%", pos: true }, { label: "Today's Orders", value: "47", change: "3.1%", pos: true }, { label: "Gross Profit", value: "৳ 62,800", change: "8.6%", pos: true }, { label: "Outstanding Dues", value: "৳ 6,12,300", change: "4.2%", pos: false }].map(c => (
            <div key={c.label} className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5">
              <div className="text-[10px] font-semibold tracking-widest text-[var(--muted-foreground)] uppercase mb-3">{c.label}</div>
              <div className="text-[26px] font-semibold tracking-tight text-[var(--foreground)] leading-none mb-2">{c.value}</div>
              <div className={`flex items-center gap-1 text-[12px] font-medium ${c.pos ? "text-[var(--success)]" : "text-[var(--error)]"}`}><Icon d={c.pos ? icons.arrowUp : icons.arrowDown} size={12} />{c.change} vs last month</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[{ label: "Products in stock", value: "1,248" }, { label: "Low stock", value: "18", warn: true }, { label: "Out of stock", value: "7", err: true }, { label: "Pending orders", value: "12" }, { label: "Pending deliveries", value: "8" }].map(s => (
            <div key={s.label} className="flex items-center justify-between border border-[var(--border)] rounded-lg px-4 py-3">
              <span className="text-[12px] text-[var(--muted-foreground)]">{s.label}</span>
              <span className={`text-[15px] font-semibold ml-2 ${s.err ? "text-[var(--error)]" : s.warn ? "text-[var(--warning)]" : "text-[var(--foreground)]"}`}>{s.value}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold tracking-widest text-[var(--muted-foreground)] uppercase mr-1">Quick actions</span>
          {[{ label: "New Sale", icon: icons.zap, nav: "pos" }, { label: "Add Product", icon: icons.plus }, { label: "Create Purchase", icon: icons.purchases }, { label: "Add Customer", icon: icons.customers }].map(a => (
            <Btn key={a.label} variant="tertiary" size="sm" iconLeft={<Icon d={a.icon} size={12} />} onClick={() => a.nav ? onNavigate(a.nav) : undefined}>{a.label}</Btn>
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
            <div className="flex items-center justify-between mb-4">
              <div><h2 className="text-[14px] font-semibold text-[var(--foreground)] tracking-tight">Sales performance</h2><div className="text-[12px] text-[var(--muted-foreground)]">Revenue overview</div></div>
              <div className="flex items-center gap-1 p-1 bg-[var(--secondary)] rounded-lg border border-[var(--border)]">
                {periods.map(p => <button key={p} onClick={() => setPeriod(p)} className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${period === p ? "bg-[var(--background)] text-[var(--foreground)] shadow-sm border border-[var(--border)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"}`}>{p}</button>)}
              </div>
            </div>
            <SalesChart period={period} />
          </div>
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] p-5">
            <div className="flex items-center justify-between mb-4"><h2 className="text-[14px] font-semibold text-[var(--foreground)] tracking-tight">Financial snapshot</h2><span className="text-[11px] text-[var(--muted-foreground)]">Today</span></div>
            <div className="space-y-0">
              {[{ label: "Revenue", value: "৳ 2,84,500", cls: "text-[var(--foreground)]" }, { label: "Expenses", value: "৳ 48,200", cls: "text-[var(--error)]" }, { label: "Gross profit", value: "৳ 62,800", cls: "text-[var(--foreground)]" }, { label: "Customer dues", value: "৳ 3,41,200", cls: "text-[var(--warning)]" }, { label: "Supplier dues", value: "৳ 2,71,100", cls: "text-[var(--warning)]" }].map(item => (
                <div key={item.label} className="flex items-center justify-between py-2.5 border-b border-[var(--border)] last:border-b-0"><span className="text-[13px] text-[var(--muted-foreground)]">{item.label}</span><span className={`text-[13px] font-semibold ${item.cls}`}>{item.value}</span></div>
              ))}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]"><h2 className="text-[14px] font-semibold text-[var(--foreground)] tracking-tight">Top selling products</h2><button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors flex items-center gap-1" onClick={() => onNavigate("sales")}>View all <Icon d={icons.arrowRight} size={11} /></button></div>
            <div className="divide-y divide-[var(--border)]">{topProducts.map((p, i) => <div key={i} className="flex items-center gap-3 px-5 py-3 hover:bg-[var(--secondary)] transition-colors"><span className="text-[11px] font-mono text-[var(--muted-foreground)] w-4 shrink-0">{i + 1}</span><div className="flex-1 min-w-0"><div className="text-[12px] font-medium text-[var(--foreground)] truncate">{p.name}</div><div className="text-[11px] text-[var(--muted-foreground)]">{p.category} · {p.units} units</div></div><div className="text-[12px] font-semibold text-[var(--foreground)] shrink-0">{p.revenue}</div></div>)}</div>
          </div>
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]"><h2 className="text-[14px] font-semibold text-[var(--foreground)] tracking-tight">Recent sales</h2><button className="text-[12px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors flex items-center gap-1" onClick={() => onNavigate("sales")}>View all <Icon d={icons.arrowRight} size={11} /></button></div>
            <div className="divide-y divide-[var(--border)]">{recentSalesDash.map((s, i) => <div key={i} className="flex items-center gap-3 px-5 py-3 hover:bg-[var(--secondary)] transition-colors"><div className="flex-1 min-w-0"><div className="flex items-center gap-2"><span className="font-mono text-[11px] text-[var(--foreground)]">{s.invoice}</span><Badge variant={orderBadge[s.status].v} dot>{orderBadge[s.status].l}</Badge></div><div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">{s.customer} · {s.payment}</div></div><div className="text-right shrink-0"><div className="text-[12px] font-semibold text-[var(--foreground)]">{s.amount}</div><div className="text-[10px] text-[var(--muted-foreground)]">{s.time}</div></div></div>)}</div>
          </div>
          <div className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]"><h2 className="text-[14px] font-semibold text-[var(--foreground)] tracking-tight">Online orders</h2><Badge variant="info" dot>{onlineOrders.length} new</Badge></div>
              <div className="divide-y divide-[var(--border)]">{onlineOrders.map((o, i) => <div key={i} className="flex items-center gap-3 px-5 py-3 hover:bg-[var(--secondary)] transition-colors"><div className="flex-1 min-w-0"><div className="flex items-center justify-between gap-2"><span className="font-mono text-[11px] text-[var(--foreground)]">{o.id}</span><Badge variant={orderBadge[o.status].v}>{orderBadge[o.status].l}</Badge></div><div className="text-[11px] text-[var(--muted-foreground)] mt-0.5 truncate">{o.customer} · {o.payment}</div></div><div className="text-[12px] font-semibold text-[var(--foreground)] shrink-0">{o.amount}</div></div>)}</div>
            </div>
            <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]"><h2 className="text-[14px] font-semibold text-[var(--foreground)] tracking-tight">Inventory alerts</h2><Badge variant="warning" dot>{invAlerts.length} items</Badge></div>
              <div className="divide-y divide-[var(--border)]">{invAlerts.map((a, i) => <div key={i} className="flex items-center justify-between px-5 py-2.5 hover:bg-[var(--secondary)] transition-colors"><div className="flex-1 min-w-0"><div className="text-[12px] font-medium text-[var(--foreground)] truncate">{a.name}</div><div className={`text-[11px] font-medium ${a.level === "out" || a.level === "critical" ? "text-[var(--error)]" : "text-[var(--warning)]"}`}>{a.level === "out" ? "Out of stock" : `Only ${a.qty} left`}</div></div><Badge variant={a.level === "out" || a.level === "critical" ? "error" : "warning"}>{a.level === "out" ? "Out" : a.level === "critical" ? "Critical" : "Low"}</Badge></div>)}</div>
            </div>
          </div>
        </div>
        <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border)]"><h2 className="text-[14px] font-semibold text-[var(--foreground)] tracking-tight">Recent activity</h2></div>
          <div className="divide-y divide-[var(--border)]">{activityFeed.map((a, i) => <div key={i} className="flex items-start gap-4 px-5 py-3.5 hover:bg-[var(--secondary)] transition-colors"><div className="h-7 w-7 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--muted-foreground)] shrink-0 mt-0.5"><Icon d={a.icon} size={13} /></div><div className="flex-1 min-w-0"><div className="text-[13px] font-medium text-[var(--foreground)]">{a.title}</div><div className="text-[12px] text-[var(--muted-foreground)] mt-0.5">{a.desc}</div></div><div className="text-[11px] text-[var(--muted-foreground)] shrink-0 mt-0.5">{a.time}</div></div>)}</div>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROMPT 04 — POS / NEW SALE
// ══════════════════════════════════════════════════════════════════════════════

