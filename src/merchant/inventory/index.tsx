// Inventory module: stock by branch, movement ledger, adjustments, transfers, counts, serial and batch registers.
// Routes (after /inventory): [] · movements[/pid] · adjustments · transfers[/new|/id] · counts[/id] · serials · batches
import { useMemo, useState } from "react";
import { mockNow } from "../../data/mock/store";
import { avgCost, expiring, onHand, reservedQty } from "../../data/shop/stock";
import { shopConnected } from "../../data/shop/connected";
import { useSaving, useShopActions } from "../../data/shop/shopActions";
import { useShop } from "../../data/shop/store";
import { useMovements } from "../../data/shop/useMovements";
import type { MovementReason, Product, ShopDb, StockMovement } from "../../data/shop/types";
import { useLocale } from "../../i18n";
import { exportTables } from "../../workspace/export";
import Button from "../../ui/Button";
import DataView, { type Column } from "../../ui/DataView";
import { StatCard, StatusBadge } from "../../ui/Display";
import { useToast } from "../../ui/Toast";
import { ExportMenu, FilterSelect, Page, SearchBox, branchLabel, productName, useMerchantNav } from "../kit";
import { useSeesCost } from "../access";
import Adjustments from "./Adjustments";
import Counts from "./Counts";
import { Batches, Serials } from "./Registers";
import ServerSerials from "./ServerSerials";
import Transfers from "./Transfers";
import { InventoryTabs, REASON, isStocked } from "./shared";

export default function InventoryModule({ sub }: { sub: string[] }) {
  const [head, id] = sub;
  switch (head) {
    case "movements": return <Movements productId={id} />;
    case "adjustments": return <Adjustments />;
    case "transfers": return <Transfers id={id} />;
    case "counts": return <Counts id={id} />;
    case "serials": return shopConnected ? <ServerSerials id={id} /> : <Serials />;
    case "batches": return <Batches />;
    default: return <Stock />;
  }
}

type Row = { p: Product; name: string; per: Record<string, number>; total: number; value: number; status: "ok" | "low" | "out"; expiring: boolean; /** held for confirmed online orders */ reserved: number };

const categoryOf = (db: ShopDb, p: Product) => p.categoryId ?? db.products.find(x => x.id === p.parentId)?.categoryId ?? null;

// ── stock ───────────────────────────────────────────────────────────────────────
function Stock() {
  const { tr, bn, money, num } = useLocale();
  const { go, branchId, branches, branchOf } = useMerchantNav();
  const toast = useToast();
  const actions = useShopActions();
  const [verifying, saving] = useSaving();
  const seesCost = useSeesCost();
  const db = useShop(d => d);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [filter, setFilter] = useState<"all" | "low" | "out" | "expiring">("all");
  const ids = branchId === "all" ? branches.map(b => b.id) : [branchId];
  const perBranch = branchId === "all" && branches.length > 1;
  const now = mockNow();

  const rows = useMemo<Row[]>(() => {
    const exp = new Set(expiring(db, now, 60).filter(x => ids.includes(x.batch.branchId)).map(x => x.batch.productId));
    return db.products.filter(isStocked).map(p => {
      const per: Record<string, number> = {};
      let total = 0, value = 0, reserved = 0;
      for (const b of ids) {
        const qn = onHand(db, p.id, b);
        reserved += reservedQty(db, p.id, b);
        per[b] = qn;
        total += qn;
        value += Math.max(0, qn) * avgCost(db, p.id, b, p.cost);
      }
      total = Math.round(total * 1000) / 1000;
      const status: Row["status"] = total <= 0 ? "out" : (p.reorderLevel ?? 0) > 0 && total <= (p.reorderLevel ?? 0) ? "low" : "ok";
      return { p, name: productName(db, p, bn), per, total, value, status, expiring: exp.has(p.id), reserved };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, ids.join(","), bn]);

  const shown = rows.filter(r => {
    const s = q.trim().toLowerCase();
    if (s && !`${r.name} ${r.p.sku} ${r.p.barcode ?? ""}`.toLowerCase().includes(s)) return false;
    if (cat !== "all" && categoryOf(db, r.p) !== cat) return false;
    if (filter === "low") return r.status === "low";
    if (filter === "out") return r.status === "out";
    if (filter === "expiring") return r.expiring;
    return true;
  });
  const totals = { units: shown.reduce((s, r) => s + Math.max(0, r.total), 0), value: shown.reduce((s, r) => s + r.value, 0) };
  const counts = { low: rows.filter(r => r.status === "low").length, out: rows.filter(r => r.status === "out").length, exp: rows.filter(r => r.expiring).length };
  const tone = { ok: "success", low: "warning", out: "danger" } as const;
  const label = { ok: tr("In stock", "স্টকে আছে"), low: tr("Low", "কম"), out: tr("Out", "শেষ") };

  const verify = () => void saving(async () => {
    const r = await actions.verify();
    if (r.ok) toast(tr(`Stock verified: ${r.checked} levels match their movements`, `স্টক যাচাই হয়েছে: ${r.checked}টি হিসাব মিলেছে`));
    else toast(tr(`${r.mismatches.length} level(s) don't match their movements`, `${r.mismatches.length}টি হিসাব মেলেনি`), "error");
  });
  const bName = (id: string) => branchLabel(branchOf(id), bn);

  const columns: Column<Row>[] = [
    { key: "p", header: tr("Product", "পণ্য"), render: r => <span className="block min-w-0"><span className="block truncate font-semibold text-black">{r.name}</span><span className="block text-[12px] text-neutral-500">{r.p.sku}{r.p.shelf ? ` · ${r.p.shelf}` : ""}</span></span> },
    ...(perBranch ? branches.map(b => ({ key: b.id, header: branchLabel(b, bn), align: "right" as const, hideMd: true, render: (r: Row) => <span className="tabular-nums">{num(r.per[b.id] ?? 0)}</span> })) : []),
    { key: "qty", header: perBranch ? tr("Total", "মোট") : tr("On hand", "হাতে আছে"), align: "right", render: r => <span className="tabular-nums"><span className="block font-semibold">{num(r.total)}</span>{r.reserved > 0 && <span className="block text-[11.5px] text-neutral-500">{tr(`${num(r.reserved)} reserved`, `${num(r.reserved)} সংরক্ষিত`)}</span>}</span> },
    { key: "re", header: tr("Reorder at", "রিঅর্ডার"), align: "right", hideMd: true, render: r => <span className="text-neutral-500 tabular-nums">{r.p.reorderLevel ? num(r.p.reorderLevel) : "—"}</span> },
    ...(seesCost ? [{ key: "v", header: tr("Value (avg cost)", "মূল্য (গড় খরচ)"), align: "right" as const, render: (r: Row) => <span className="tabular-nums">{money(r.value)}</span> }] : []),
    { key: "s", header: tr("Status", "অবস্থা"), render: r => <span className="flex flex-wrap gap-1"><StatusBadge tone={tone[r.status]}>{label[r.status]}</StatusBadge>{r.expiring && <StatusBadge tone="warning" dot={false}>{tr("Expiring", "মেয়াদ শেষ হচ্ছে")}</StatusBadge>}</span> },
  ];

  const doExport = (f: "csv" | "pdf" | "xlsx") => exportTables(f, "stock", [{
    title: tr("Stock on hand", "হাতে থাকা স্টক"), subtitle: branchId === "all" ? tr("All branches", "সব শাখা") : bName(branchId),
    columns: [{ header: "Product" }, { header: "SKU" }, ...(perBranch ? branches.map(b => ({ header: b.nameEn, align: "right" as const })) : []), { header: "On hand", align: "right" }, ...(seesCost ? [{ header: "Value", align: "right" as const, money: true }] : []), { header: "Status" }],
    rows: shown.map(r => [r.name, r.p.sku, ...(perBranch ? branches.map(b => r.per[b.id] ?? 0) : []), r.total, ...(seesCost ? [r.value] : []), r.status]),
    totals: ["Total", "", ...(perBranch ? branches.map(() => "") : []), totals.units, ...(seesCost ? [totals.value] : []), ""],
  }], { kicker: "Inventory", landscape: perBranch });

  return (
    <Page title={tr("Inventory", "ইনভেন্টরি")} subtitle={branchId === "all" ? tr("All branches", "সব শাখা") : bName(branchId)} tabs={<InventoryTabs value="stock" />}
      actions={<>
        <Button variant="secondary" icon="checkCircle" loading={verifying} onClick={verify}>{tr("Verify stock", "স্টক যাচাই")}</Button>
        <ExportMenu onExport={doExport} />
      </>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={tr("Products tracked", "ট্র্যাক করা পণ্য")} value={num(rows.length)} icon="package" />
        {seesCost ? <StatCard label={tr("Stock value", "স্টকের মূল্য")} value={money(rows.reduce((s, r) => s + r.value, 0))} icon="wallet" />
          : <StatCard label={tr("Units in stock", "স্টকে মোট ইউনিট")} value={num(rows.reduce((s, r) => s + Math.max(0, r.total), 0))} icon="layers" />}
        <button onClick={() => setFilter("low")} className="text-left"><StatCard label={tr("Low stock", "কম স্টক")} value={num(counts.low)} icon="alertCircle" /></button>
        <button onClick={() => setFilter("out")} className="text-left"><StatCard label={tr("Out of stock", "স্টক শেষ")} value={num(counts.out)} icon="boxOpen" /></button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={tr("Search name, SKU, barcode", "নাম, SKU, বারকোড")} />
        <FilterSelect label={tr("Category", "ক্যাটাগরি")} value={cat} onChange={setCat} options={[{ value: "all", label: tr("All categories", "সব ক্যাটাগরি") }, ...db.categories.filter(c => !c.archivedAt).map(c => ({ value: c.id, label: bn ? c.nameBn : c.nameEn }))]} />
        <FilterSelect label={tr("Stock filter", "স্টক ফিল্টার")} value={filter} onChange={v => setFilter(v as typeof filter)} options={[
          { value: "all", label: tr("All stock", "সব স্টক") }, { value: "low", label: `${tr("Low stock", "কম স্টক")} (${counts.low})` },
          { value: "out", label: `${tr("Out of stock", "স্টক শেষ")} (${counts.out})` }, { value: "expiring", label: `${tr("Expiring in 60 days", "৬০ দিনে মেয়াদ শেষ")} (${counts.exp})` },
        ]} />
        <span className="ml-auto text-[12.5px] text-neutral-500">{num(shown.length)} {tr("items", "আইটেম")} · {num(totals.units)} {tr("units", "ইউনিট")}{seesCost ? ` · ${money(totals.value)}` : ""}</span>
      </div>
      <DataView rows={shown} columns={columns} rowKey={r => r.p.id} onRowClick={r => go(`inventory/movements/${r.p.id}`)}
        renderCard={r => (
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-semibold text-black">{r.name}</span>
              <span className="block text-[12px] text-neutral-500">{r.p.sku}{seesCost ? ` · ${money(r.value)}` : ""}</span>
              {perBranch && <span className="mt-1 block text-[12px] text-neutral-600">{branches.map(b => `${branchLabel(b, bn)}: ${num(r.per[b.id] ?? 0)}`).join(" · ")}</span>}
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-[16px] font-bold tabular-nums">{num(r.total)}</span>{r.reserved > 0 && <span className="block text-[11px] text-neutral-500">{tr(`${num(r.reserved)} reserved`, `${num(r.reserved)} সংরক্ষিত`)}</span>}
              <StatusBadge tone={tone[r.status]}>{label[r.status]}</StatusBadge>
            </span>
          </div>
        )} />
    </Page>
  );
}

// ── movement ledger ─────────────────────────────────────────────────────────────
type MRow = StockMovement & { balance?: number };

export function refLabel(db: ShopDb, m: Pick<StockMovement, "refType" | "refId">): { text: string; to?: string } {
  const short = m.refId.slice(0, 8);
  switch (m.refType) {
    case "sale": case "void": { const s = db.sales.find(x => x.id === m.refId); return { text: s?.invoiceNo ?? short, to: s ? `sales/${s.id}` : undefined }; }
    case "return": return { text: db.returns.find(x => x.id === m.refId)?.number ?? short };
    case "grn": { const g = db.grns.find(x => x.id === m.refId); return { text: g?.number ?? short, to: g ? `purchases/grns/${g.id}` : undefined }; }
    case "transfer_in": case "transfer_out": { const t = db.transfers.find(x => x.id === m.refId); return { text: t?.number ?? short, to: t ? `inventory/transfers/${t.id}` : undefined }; }
    case "count": { const c = db.counts.find(x => x.id === m.refId); return { text: c?.number ?? short, to: c ? `inventory/counts/${c.id}` : undefined }; }
    case "adjustment": return { text: db.adjustments.find(x => x.id === m.refId)?.number ?? short, to: "inventory/adjustments" };
    default: return { text: "—" };
  }
}

function Movements({ productId }: { productId?: string }) {
  const { tr, bn, money, num, date } = useLocale();
  const { go, branchId, branches, branchOf } = useMerchantNav();
  const db = useShop(d => d);
  const [reason, setReason] = useState("all");
  const p = productId ? db.products.find(x => x.id === productId) : undefined;
  const seesCost = useSeesCost();
  const ids = branchId === "all" ? branches.map(b => b.id) : [branchId];
  const current = p ? onHand(db, p.id, branchId === "all" ? "all" : branchId, ids) : 0;
  const list = useMovements({ productId, branchId: branchId === "all" ? undefined : branchId, reason: reason === "all" ? undefined : (reason as MovementReason) });

  // the newest movement left today's stock; walking back from it gives the balance after each one
  const withBalance = !!productId && reason === "all";
  const rows = useMemo<MRow[]>(() => {
    if (!withBalance) return list.rows;
    let bal = current;
    return list.rows.map(m => {
      const row = { ...m, balance: bal };
      bal = Math.round((bal - m.qty) * 1000) / 1000;
      return row;
    });
  }, [list.rows, withBalance, current]);

  const bName = (id: string) => branchLabel(branchOf(id), bn);
  const ref = (m: MRow) => {
    const r = refLabel(db, m);
    return r.to ? <button onClick={e => { e.stopPropagation(); go(r.to!); }} className="font-mono text-[12.5px] font-semibold text-black underline decoration-neutral-300 underline-offset-2 hover:decoration-black">{r.text}</button> : <span className="font-mono text-[12.5px]">{r.text}</span>;
  };
  const qtyCell = (q: number) => <span className={`font-semibold tabular-nums ${q < 0 ? "text-red-600" : "text-emerald-700"}`}>{q > 0 ? "+" : ""}{num(q)}</span>;
  const columns: Column<MRow>[] = [
    { key: "at", header: tr("Date", "তারিখ"), render: m => <span className="whitespace-nowrap text-neutral-600">{date(m.at, true)}</span> },
    ...(!productId ? [{ key: "p", header: tr("Product", "পণ্য"), render: (m: MRow) => <span className="font-semibold text-black">{productName(db, db.products.find(x => x.id === m.productId), bn)}</span> }] : []),
    { key: "r", header: tr("Reason", "কারণ"), render: m => tr(...REASON[m.reason]) },
    { key: "ref", header: tr("Reference", "রেফারেন্স"), render: ref },
    ...(branchId === "all" ? [{ key: "b", header: tr("Branch", "শাখা"), hideMd: true, render: (m: MRow) => bName(m.branchId) }] : []),
    { key: "q", header: tr("Qty", "পরিমাণ"), align: "right", render: m => qtyCell(m.qty) },
    ...(withBalance ? [{ key: "bal", header: tr("Balance", "ব্যালেন্স"), align: "right" as const, render: (m: MRow) => <span className="font-semibold tabular-nums">{num(m.balance ?? 0)}</span> }] : []),
    ...(seesCost ? [{ key: "c", header: tr("Unit cost", "একক খরচ"), align: "right" as const, hideMd: true, render: (m: MRow) => <span className="tabular-nums text-neutral-600">{money(m.unitCost)}</span> }] : []),
    { key: "by", header: tr("By", "করেছেন"), hideMd: true, render: m => <span className="text-neutral-600">{m.by}</span> },
  ];

  return (
    <Page title={p ? productName(db, p, bn) : tr("Stock movements", "স্টক চলাচল")}
      subtitle={p ? <>{p.sku} · {tr("On hand", "হাতে আছে")} <b className="text-black">{num(current)}</b>{branchId === "all" ? ` · ${tr("all branches", "সব শাখা")}` : ` · ${bName(branchId)}`}</> : tr("Every change to stock, newest first", "স্টকের প্রতিটি পরিবর্তন, নতুনটি আগে")}
      back={p ? { label: tr("Stock", "স্টক"), to: "inventory" } : undefined}
      tabs={p ? undefined : <InventoryTabs value="movements" />}
      actions={p ? <Button variant="secondary" icon="products" onClick={() => go(`products/${p.parentId ?? p.id}`)}>{tr("Open product", "পণ্য খুলুন")}</Button> : undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect label={tr("Reason", "কারণ")} value={reason} onChange={setReason} options={[{ value: "all", label: tr("All reasons", "সব কারণ") }, ...Object.entries(REASON).map(([k, v]) => ({ value: k, label: tr(...v) }))]} />
        <span className="ml-auto text-[12.5px] text-neutral-500">{num(rows.length)}{list.more ? "+" : ""} {tr("movements", "চলাচল")}</span>
      </div>
      <DataView rows={rows} columns={columns} rowKey={m => m.id} onRowClick={productId ? undefined : m => go(`inventory/movements/${m.productId}`)}
        empty={<p className="rounded-2xl border border-dashed border-neutral-200 p-10 text-center text-[13px] text-neutral-500">{list.error || (list.loading ? tr("Loading…", "লোড হচ্ছে…") : tr("No movements yet", "এখনো কোনো চলাচল নেই"))}</p>}
        renderCard={m => (
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              {!productId && <span className="block truncate text-[14px] font-semibold text-black">{productName(db, db.products.find(x => x.id === m.productId), bn)}</span>}
              <span className="block text-[13px] text-neutral-700">{tr(...REASON[m.reason])} · {ref(m)}</span>
              <span className="block text-[12px] text-neutral-500">{date(m.at, true)}{branchId === "all" ? ` · ${bName(m.branchId)}` : ""}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block">{qtyCell(m.qty)}</span>
              {m.balance !== undefined && <span className="block text-[12px] text-neutral-500">{tr("Bal.", "ব্যালেন্স")} {num(m.balance)}</span>}
            </span>
          </div>
        )} />
      {list.error && rows.length > 0 && <p className="text-center text-[13px] text-red-600">{list.error}</p>}
      {list.more && <div className="flex justify-center"><Button variant="secondary" onClick={list.more}>{tr("Show older movements", "আগের চলাচল দেখুন")}</Button></div>}
    </Page>
  );
}
