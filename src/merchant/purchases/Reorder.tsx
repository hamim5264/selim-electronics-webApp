// Smart reorder: what runs out soon, how much to buy, and one press for a draft order to each supplier.
import { useState } from "react";
import type { ReorderItem } from "@devengine/contracts/reorder";
import { REORDER_WINDOWS } from "@devengine/core/reorder";
import { mockNow } from "../../data/mock/store";
import { orderAll, said, useReorder } from "../../data/shop/useBooks";
import { useShop, useShopTenant } from "../../data/shop/store";
import { useEntitlement } from "../../entitlements";
import { UpgradeCard } from "../../entitlements/ui";
import { useLocale } from "../../i18n";
import { exportTables } from "../../workspace/export";
import Button from "../../ui/Button";
import { StatCard } from "../../ui/Display";
import { EmptyState, ErrorState, Skeleton } from "../../ui/States";
import { useToast } from "../../ui/Toast";
import { useCan } from "../access";
import { Card, ExportMenu, FilterSelect, Page, QtyInput, SearchBox, useMerchantNav, useWritable } from "../kit";
import { BranchSelect, pn } from "../inventory/shared";

type Pick = { on?: boolean; qty?: number; supplierId?: string };
function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
}
const COVER = [7, 15, 30, 45, 60, 90];

export default function Reorder() {
  const { tr } = useLocale(), { can } = useEntitlement();
  if (!can("inventory.reorder")) return <Page title={tr("What to buy", "কী কিনবেন")} back={{ label: tr("Purchases", "ক্রয়"), to: "purchases" }}><UpgradeCard feature="inventory.reorder" /></Page>;
  return <Board />;
}

function Board() {
  const { tr, money, num } = useLocale();
  const { go, activeBranch, branches } = useMerchantNav(), { can } = useEntitlement(), may = useCan(), write = useWritable() && may("purchases.create", { write: true }) && can("purchases.orders");
  const t = useShopTenant(), suppliers = useShop(d => d.suppliers), toast = useToast();
  const [branchId, setBranch] = useState(activeBranch.id), [window, setWindow] = useState("30"), [days, setDays] = useState("30"), [q, setQ] = useState(""), [all, setAll] = useState(false);
  const [picks, setPicks] = useState<Record<string, Pick>>({}), [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useReorder(branchId, Number(window), Number(days));
  // another branch or period is another list: what was ticked belongs to the old one
  const fresh = (set: (v: string) => void) => (v: string) => { set(v); setPicks({}); };
  const items = data?.items ?? [], of = (x: ReorderItem) => {
    const p = picks[x.productId] ?? {}, known = (id: string | null | undefined) => (id && suppliers.some(s => s.id === id) ? id : ""), supplierId = known(p.supplierId ?? x.supplierId), qty = p.qty ?? x.suggested;
    return { supplierId, qty, on: !!supplierId && qty > 0 && (p.on ?? x.suggested > 0) };
  };
  const set = (id: string, p: Pick) => setPicks(m => ({ ...m, [id]: { ...m[id], ...p } }));
  const shown = items.filter(x => (all || x.suggested > 0 || picks[x.productId]) && (!q.trim() || `${x.name} ${x.sku}`.toLowerCase().includes(q.trim().toLowerCase())));
  const groups = [...groupBy(shown, x => of(x).supplierId)].map(([id, xs]) => ({ id, name: suppliers.find(s => s.id === id)?.name ?? "", xs })).sort((a, b) => Number(!a.id) - Number(!b.id) || a.name.localeCompare(b.name));
  const ticked = items.filter(x => of(x).on), orders = [...groupBy(ticked, x => of(x).supplierId)], value = (xs: ReorderItem[]) => xs.reduce((s, x) => s + Math.round(of(x).qty * x.cost), 0);
  const tooMany = orders.length > 50 || orders.some(([, xs]) => xs.length > 300);
  const create = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const made = await orderAll(t, { branchId, orders: orders.map(([supplierId, xs]) => ({ supplierId, lines: xs.map(x => ({ productId: x.productId, qty: of(x).qty, cost: x.cost })) })) });
      toast(tr("{n} draft orders made", "{n}টি খসড়া অর্ডার তৈরি হয়েছে", { n: num(made.length) }));
      setPicks({}); go("purchases");
    } catch (e) { toast(said(e), "error"); } finally { setBusy(false); }
  };
  const onExport = (f: "csv" | "pdf" | "xlsx") => exportTables(f, "what-to-buy", [{
    title: "What to buy", subtitle: `Sales of ${window} days, stock for ${days} days`, columns: [{ header: "Supplier" }, { header: "Product" }, { header: "SKU" }, { header: "Stock", align: "right" }, { header: "On order", align: "right" }, { header: "Sold", align: "right" }, { header: "Per day", align: "right" }, { header: "Days left", align: "right" }, { header: "Buy", align: "right" }, { header: "Last cost", align: "right", money: true }],
    rows: groups.flatMap(g => g.xs.map(x => [g.name, x.name, x.sku, x.onHand - x.reserved, x.onOrder, x.sold, x.perDay, x.daysLeft ?? "", of(x).qty, x.cost])),
  }], { kicker: "Purchases", now: mockNow() });
  return (
    <Page title={tr("What to buy", "কী কিনবেন")} back={{ label: tr("Purchases", "ক্রয়"), to: "purchases" }} subtitle={tr("From how fast each product sells, what is in stock and what is already on its way", "কত দ্রুত বিক্রি হয়, কত আছে আর কত আসছে, সেই হিসাবে")} actions={<ExportMenu onExport={onExport} disabled={!shown.length} />}>
      <div className="flex flex-wrap items-end gap-2">
        {branches.length > 1 && <BranchSelect label={tr("Branch", "শাখা")} value={branchId} onChange={fresh(setBranch)} />}
        <FilterSelect label={tr("Speed from", "বিক্রির গতি")} value={window} onChange={fresh(setWindow)} options={REORDER_WINDOWS.map(n => ({ value: String(n), label: tr("Last {n} days", "গত {n} দিন", { n: num(n) }) }))} />
        <FilterSelect label={tr("Stock for", "কত দিনের স্টক")} value={days} onChange={fresh(setDays)} options={COVER.map(n => ({ value: String(n), label: tr("Enough for {n} days", "{n} দিন চলার মতো", { n: num(n) }) }))} />
        <SearchBox value={q} onChange={setQ} placeholder={tr("Product or code", "পণ্য বা কোড")} />
        <label className="flex h-11 items-center gap-2 text-[13px]"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} className="h-4 w-4 accent-black" />{tr("Also what doesn't need buying", "যা কেনার দরকার নেই তাও")}</label>
      </div>
      {!data ? (loading ? <Skeleton className="h-80 w-full" /> : <ErrorState message={error} onRetry={reload} />) : (
        <div className={`space-y-4 ${loading ? "opacity-60 transition-opacity" : ""}`} aria-busy={loading}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={tr("To buy", "কিনতে হবে")} value={num(items.filter(x => x.suggested > 0).length)} sub={tr("products", "পণ্য")} icon="package" />
            <StatCard label={tr("Out of stock, still selling", "স্টক শেষ, চাহিদা আছে")} value={num(items.filter(x => x.onHand - x.reserved <= 0 && x.perDay > 0).length)} icon="alertCircle" />
            <StatCard label={tr("Runs out within 7 days", "৭ দিনে শেষ হবে")} value={num(items.filter(x => x.onHand - x.reserved > 0 && x.daysLeft !== null && x.daysLeft <= 7).length)} icon="clock" />
            <StatCard label={tr("Ticked", "বাছা হয়েছে")} value={money(value(ticked), { decimals: 0 })} sub={tr("{n} products", "{n}টি পণ্য", { n: num(ticked.length) })} icon="wallet" />
          </div>
          {data.more > 0 && <p className="text-[12.5px] text-neutral-500">{tr("{n} more products are not shown. Order the most urgent first.", "আরও {n}টি পণ্য দেখানো হয়নি। বেশি জরুরিগুলো আগে অর্ডার করুন।", { n: num(data.more) })}</p>}
          {!groups.length && <EmptyState icon="checkCircle" title={q.trim() ? tr("Nothing matches", "কিছু মেলেনি") : tr("Nothing to buy now", "এখন কিছু কেনার দরকার নেই")} body={q.trim() ? undefined : tr("What you have and what is on order is enough for these days.", "যা আছে আর যা আসছে, তাতে এই কদিন চলবে।")} />}
          {groups.map(g => (
            <Card key={g.id || "none"} title={g.name || tr("No supplier yet", "সরবরাহকারী ঠিক নেই")} subtitle={g.id ? `${money(value(g.xs.filter(x => of(x).on)))} · ${tr("by the last cost", "শেষ খরচ ধরে")}` : tr("Choose who to buy from, then it can be ticked.", "কার কাছ থেকে কিনবেন বাছুন, তারপর টিক দেওয়া যাবে।")} pad={false}>
              <ul className="divide-y divide-neutral-100">
                {g.xs.map(x => {
                  const p = of(x), free = x.onHand - x.reserved;
                  return (
                    <li key={x.productId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-[13.5px] sm:px-5">
                      <label className="flex min-w-0 flex-1 basis-56 cursor-pointer items-start gap-3">
                        <input type="checkbox" checked={p.on} disabled={!write || !p.supplierId || p.qty <= 0} onChange={e => set(x.productId, { on: e.target.checked })} className="mt-1 h-4 w-4 shrink-0 accent-black" />
                        <span className="min-w-0"><span className="block font-medium text-black">{x.name}</span>
                          <span className="block text-[12px] text-neutral-500">{tr("{a} in stock", "স্টকে {a}", { a: pn(free) })}{x.onOrder > 0 ? ` · ${tr("{a} on order", "আসছে {a}", { a: pn(x.onOrder) })}` : ""} · {tr("sold {a}, {b} a day", "বিক্রি {a}, দিনে {b}", { a: pn(x.sold), b: num(x.perDay, 2) })}{x.daysOut > 0 ? ` · ${tr("out of stock {n} days", "{n} দিন স্টক ছিল না", { n: num(x.daysOut) })}` : ""}</span></span>
                      </label>
                      <span className={`w-24 text-[12.5px] font-semibold ${x.daysLeft !== null && x.daysLeft <= 7 ? "text-red-600" : "text-neutral-600"}`}>{x.daysLeft === null ? tr("not selling", "বিক্রি নেই") : free <= 0 ? tr("finished", "শেষ") : tr("{n} days left", "{n} দিন চলবে", { n: num(x.daysLeft) })}</span>
                      {write && <select aria-label={tr("Supplier for {p}", "{p}-এর সরবরাহকারী", { p: x.name })} value={p.supplierId} onChange={e => set(x.productId, { supplierId: e.target.value })} className="h-10 w-40 min-w-0 rounded-xl border border-neutral-200 bg-white px-2 text-[13px] focus:border-black focus:outline-none"><option value="">{tr("Pick a supplier", "সরবরাহকারী বাছুন")}</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
                      {write ? <QtyInput value={p.qty} decimals={x.decimals} min={0} label={tr("Buy", "কিনব")} onChange={qty => set(x.productId, { qty, on: qty > 0 })} /> : <b className="tabular-nums">{pn(x.suggested)}</b>}
                      <span className="w-24 text-right tabular-nums text-neutral-600">{money(Math.round(p.qty * x.cost))}</span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
          {write && ticked.length > 0 && (
            <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-neutral-200 bg-white p-3 sm:px-5">
              <span className="text-[13.5px]">{tooMany ? <span className="text-red-600">{tr("At most 50 suppliers, with 300 products each, at once.", "একবারে সর্বোচ্চ ৫০ সরবরাহকারী, প্রতিটিতে ৩০০ পণ্য।")}</span> : tr("{n} orders, {m} together. Nothing is sent to anyone.", "{n}টি অর্ডার, মোট {m}। কাউকে কিছু পাঠানো হবে না।", { n: num(orders.length), m: money(value(ticked)) })}</span>
              <Button icon="purchases" loading={busy} disabled={tooMany || loading} onClick={() => void create()}>{tr("Make draft orders", "খসড়া অর্ডার তৈরি করুন")}</Button>
            </div>
          )}
        </div>
      )}
    </Page>
  );
}
