// The demo's report facts (docs/phase-D §3.3), gathered from the shop kept in this browser. The server gathers the same
// facts in SQL (backend/src/modules/reports); the presenters in packages/core turn both into the same report.
import type { DayFact, ItemFact } from "@devengine/core/reports/facts";
import { REPORT_LIST } from "@devengine/core/reports/catalogue";
import { DEAD_DAYS, EXPIRY_DAYS } from "@devengine/core/reports/stock";
import { courierMeta } from "./couriers";
import { courierPerformance } from "./delivery";
import { customerAgeing, supplierAgeing } from "./ledger";
import { cardProblem, sessionSummary } from "./money";
import {
  DAY, DHAKA, NON_MONEY, brandName, buildWith, catName, custName, daysOf, dhakaDay, inBranch, inRange, lineBase, pname, returnedLines, returnsIn, round3, salesIn, sumBy, type FactsOf, type ReportDef, type ReportParams,
} from "./reportKit";
import { batchQty, onHand } from "./stock";
import type { Product, Sale, ShopDb, Tender } from "./types";
import { VAT_FACTS } from "./vat";

export * from "./reportKit";
export { REPORT_GROUPS } from "@devengine/core/reports/catalogue";

const group = <T,>(xs: T[], key: (x: T) => string) => {
  const m = new Map<string, T[]>();
  for (const x of xs) { const k = key(x); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); }
  return m;
};

// ── sales and profit ─────────────────────────────────────────────────────────────
export function dayFacts(db: ShopDb, p: ReportParams): DayFact[] {
  const sales = group(salesIn(db, p), s => dhakaDay(s.createdAt)), rets = group(returnsIn(db, p), r => dhakaDay(r.at));
  return daysOf(p).map(day => {
    const s = sales.get(day) ?? [], r = rets.get(day) ?? [], lines = s.flatMap(x => x.lines), back = r.flatMap(x => returnedLines(db, x));
    return {
      day, count: s.length, subtotal: sumBy(s, x => x.subtotal), discount: sumBy(s, x => x.discountTotal), vat: sumBy(s, x => x.vatTotal), total: sumBy(s, x => x.total),
      base: sumBy(lines, lineBase), cost: sumBy(lines, l => Math.round(l.costSnapshot * l.qty)), returns: r.length, returned: sumBy(r, x => x.total), returnBase: sumBy(back, x => x.base), returnCost: sumBy(back, x => x.cost),
    };
  });
}
function itemFacts(db: ShopDb, p: ReportParams, keyOf: (l: Sale["lines"][number], pr?: Product) => [string, string]): ItemFact[] {
  const products = new Map(db.products.map(x => [x.id, x])), m = new Map<string, ItemFact>();
  const add = (l: Sale["lines"][number], sign: 1 | -1, x: { qty: number; revenue: number; base: number; cost: number }) => {
    const [key, label] = keyOf(l, products.get(l.productId));
    const a = m.get(key) ?? { label, qty: 0, revenue: 0, base: 0, cost: 0 };
    m.set(key, { label, qty: round3(a.qty + sign * x.qty), revenue: a.revenue + sign * x.revenue, base: a.base + sign * x.base, cost: a.cost + sign * x.cost });
  };
  for (const s of salesIn(db, p)) for (const l of s.lines) add(l, 1, { qty: l.qty, revenue: l.total, base: lineBase(l), cost: Math.round(l.costSnapshot * l.qty) });
  for (const r of returnsIn(db, p)) for (const x of returnedLines(db, r)) if (x.l) add(x.l, -1, { qty: x.qty, revenue: x.amount, base: x.base, cost: x.cost });
  return [...m.values()];
}
const ofProduct = (db: ShopDb, p: ReportParams) => ({ items: itemFacts(db, p, l => [l.productId, pname(db, l.productId)]) });
const parentOf = (db: ShopDb, pr?: Product) => (pr?.parentId ? db.products.find(x => x.id === pr.parentId) : undefined);

function discountFacts(db: ShopDb, p: ReportParams) {
  const sales = salesIn(db, p), m = new Map<string, { label: string; n: number; amount: number }>();
  const add = (k: string, label: string, amount: number) => { if (!amount) return; const a = m.get(k) ?? { label, n: 0, amount: 0 }; a.n++; a.amount += amount; m.set(k, a); };
  for (const s of sales) {
    add("manual", "Manual line discounts", sumBy(s.lines, l => l.discount));
    add("cart", "Cart discounts", sumBy(s.lines, l => l.cartDiscount));
    for (const pr of s.promotions ?? []) add(pr.id, pr.id.startsWith("group:") ? `Group price: ${pr.name}` : `Promotion: ${pr.name}`, pr.amount);
  }
  return { gross: sumBy(sales, s => s.subtotal), sales: sales.filter(s => s.discountTotal > 0).length, rows: [...m.values()] };
}

// ── stock (as of now) ────────────────────────────────────────────────────────────
const stockProducts = (db: ShopDb) => db.products.filter(p => !p.archivedAt && p.trackStock && p.kind !== "variant_parent" && p.kind !== "service" && p.kind !== "bundle");
const branchesOf = (db: ShopDb, p: ReportParams) => (p.branchId === "all" ? db.branchIds : [p.branchId]);
function held(db: ShopDb, p: ReportParams, id: string) {
  let qty = 0, value = 0;
  for (const b of branchesOf(db, p)) { const l = db.levels[`${id}|${b}`]; if (l) { qty += l.onHand; value += Math.round(l.onHand * l.avgCost); } }
  return { qty: round3(qty), value };
}
function deadFacts(db: ShopDb, p: ReportParams) {
  const since = p.now.getTime() - DEAD_DAYS * DAY, last = new Map<string, string>();
  for (const s of db.sales) if (s.status !== "void" && inBranch(s.branchId, p)) for (const l of s.lines) if (s.createdAt > (last.get(l.productId) ?? "")) last.set(l.productId, s.createdAt);
  return { rows: stockProducts(db).map(pr => ({ name: pname(db, pr.id), ...held(db, p, pr.id), last: last.get(pr.id) ?? null })).filter(r => r.qty > 0 && (!r.last || new Date(r.last).getTime() < since)) };
}

// ── cash ─────────────────────────────────────────────────────────────────────────
const real = (x: { method: string }) => x.method !== "store_credit" && !NON_MONEY.includes(x.method as Tender);
const COLLECTED = ["collection", "manual", "payment_link"];
const anyBranch = (b: string | null | undefined, p: ReportParams) => p.branchId === "all" || !b || b === p.branchId;
const collected = (db: ShopDb, p: ReportParams) => db.khata.filter(e => e.kind === "got" && !e.reverses && !e.reversedBy && COLLECTED.includes(e.refType) && inRange(e.at, p) && anyBranch(e.branchId, p));
const paidSuppliers = (db: ShopDb, p: ReportParams) => db.supplierEntries.filter(e => e.kind === "payment" && !e.reverses && !e.reversedBy && inRange(e.at, p) && anyBranch(e.branchId, p));
const spent = (db: ShopDb, p: ReportParams) => db.expenses.filter(e => !e.voidedAt && inRange(e.at, p) && inBranch(e.branchId, p));
export function cashDays(db: ShopDb, p: ReportParams) {
  const days = new Map(daysOf(p).map(day => [day, { day, salesIn: 0, collected: 0, cards: 0, cod: 0, refunds: 0, expenses: 0, suppliers: 0 }]));
  const add = (at: string, k: "salesIn" | "collected" | "cards" | "cod" | "refunds" | "expenses" | "suppliers", n: number) => { const d = days.get(dhakaDay(at)); if (d) d[k] += n; };
  for (const s of db.sales) if (inBranch(s.branchId, p)) {
    const paid = sumBy(s.payments.filter(real), x => x.amount);
    if (inRange(s.createdAt, p)) add(s.createdAt, "salesIn", paid); // a sale cancelled later did bring the money in on its day
    if (s.status === "void" && s.voidedAt && inRange(s.voidedAt, p)) add(s.voidedAt, "refunds", paid);
  }
  for (const e of collected(db, p)) add(e.at, "collected", e.amount);
  for (const t of db.giftCardTxns) if ((t.kind === "issue" || t.kind === "topup") && t.method && inRange(t.at, p) && inBranch(t.branchId, p)) add(t.at, "cards", t.amount);
  // COD arrives with the courier's payout (what was collected; the courier's fees are an expense of their own)
  if (p.branchId === "all") for (const x of db.payouts) if (inRange(x.receivedAt, p)) add(x.receivedAt, "cod", sumBy(x.lines, l => l.collected));
  for (const r of returnsIn(db, p)) add(r.at, "refunds", sumBy(r.refunds.filter(real), x => x.amount));
  for (const e of spent(db, p)) add(e.at, "expenses", e.amount);
  for (const e of paidSuppliers(db, p)) add(e.at, "suppliers", e.amount);
  return [...days.values()];
}
export function expenseFacts(db: ShopDb, p: ReportParams) {
  const by = group(spent(db, p), e => e.categoryId);
  return db.expenseCategories.flatMap(c => { const xs = by.get(c.id); return xs ? [{ en: c.nameEn, bn: c.nameBn, n: xs.length, amount: sumBy(xs, e => e.amount), drawer: sumBy(xs.filter(e => e.fromDrawer), e => e.amount) }] : []; });
}

export const FACTS: FactsOf = {
  "sales-summary": (db, p) => ({ days: dayFacts(db, p) }),
  "sales-by-product": ofProduct,
  "sales-by-category": (db, p) => ({ items: itemFacts(db, p, (l, pr) => { const id = l.categoryId ?? pr?.categoryId ?? parentOf(db, pr)?.categoryId ?? "none"; return [id, catName(db, id)]; }) }),
  "sales-by-brand": (db, p) => ({ items: itemFacts(db, p, (l, pr) => { const id = l.brandId ?? pr?.brandId ?? parentOf(db, pr)?.brandId ?? "none"; return [id, brandName(db, id)]; }) }),
  "sales-by-payment": (db, p) => ({ tenders: [...group(salesIn(db, p).flatMap(s => s.payments), x => x.method)].map(([k, xs]) => ({ method: k as Tender, n: xs.length, amount: sumBy(xs, x => x.amount), mdr: db.settings.mdr[k as Tender] ?? 0 })) }),
  "sales-hourly": (db, p) => ({
    hours: [...group(salesIn(db, p), s => { const t = new Date(new Date(s.createdAt).getTime() + DHAKA); return `${t.getUTCDay()}:${t.getUTCHours()}`; })].map(([k, xs]) => ({ dow: Number(k.split(":")[0]), hour: Number(k.split(":")[1]), n: xs.length, amount: sumBy(xs, s => s.total) })),
  }),
  returns: (db, p) => ({
    sold: sumBy(salesIn(db, p), s => s.total),
    rows: returnsIn(db, p).sort((a, b) => b.at.localeCompare(a.at)).map(r => ({
      id: r.id, number: r.number, at: r.at, invoiceNo: db.sales.find(s => s.id === r.saleId)?.invoiceNo ?? "—", items: r.lines.map(l => `${pname(db, l.productId)} ×${l.qty}`).join(", "), refunds: r.refunds.map(x => x.method), reason: r.reason, total: r.total,
    })),
  }),
  "gross-profit": (db, p) => ({ days: dayFacts(db, p) }),
  "profit-by-product": ofProduct,
  discounts: discountFacts,
  "stock-value": (db, p) => ({
    rows: stockProducts(db).map(pr => { const h = held(db, p, pr.id); return { name: pname(db, pr.id), sku: pr.sku, category: catName(db, pr.categoryId ?? parentOf(db, pr)?.categoryId), ...h, retail: Math.round(h.qty * pr.price) }; }).filter(r => r.qty !== 0),
  }),
  "low-stock": (db, p) => ({
    rows: stockProducts(db).filter(pr => pr.reorderLevel != null).map(pr => ({ name: pname(db, pr.id), sku: pr.sku, qty: onHand(db, pr.id, p.branchId, db.branchIds), reorder: pr.reorderLevel ?? 0, cost: pr.cost })).filter(r => r.qty <= r.reorder),
  }),
  "dead-stock": deadFacts,
  expiring: (db, p) => ({
    rows: db.batches.filter(b => inBranch(b.branchId, p)).map(b => { const qty = batchQty(db.movements, b.id); return { name: pname(db, b.productId), batch: b.batchNo, branch: p.names.branch(b.branchId), expiry: b.expiryDate, days: Math.floor((new Date(b.expiryDate).getTime() - p.now.getTime()) / DAY), qty, value: Math.round(qty * (db.levels[`${b.productId}|${b.branchId}`]?.avgCost ?? 0)) }; })
      .filter(r => r.qty > 0 && r.days <= EXPIRY_DAYS),
  }),
  serials: (db, p) => {
    const list = db.serials.filter(s => inBranch(s.branchId, p));
    return {
      counts: Object.fromEntries([...group(list, s => s.status)].map(([k, xs]) => [k, xs.length])),
      rows: list.map(s => ({ serial: s.serial, name: pname(db, s.productId), status: s.status, branch: p.names.branch(s.branchId), invoiceNo: s.saleId ? db.sales.find(x => x.id === s.saleId)?.invoiceNo ?? "" : "", warranty: s.warrantyUntil ?? null })),
    };
  },
  movements: (db, p) => {
    const list = db.movements.filter(m => inRange(m.at, p) && inBranch(m.branchId, p)).sort((a, b) => b.at.localeCompare(a.at));
    return {
      count: list.length, unitsIn: round3(sumBy(list, m => Math.max(0, m.qty))), unitsOut: round3(sumBy(list, m => Math.max(0, -m.qty))),
      rows: list.slice(0, 2000).map(m => ({ at: m.at, name: pname(db, m.productId), branch: p.names.branch(m.branchId), reason: m.reason, qty: m.qty, cost: m.unitCost, by: p.names.staff(m.by) })),
    };
  },
  "dues-ageing": (db, p) => ({ rows: db.customers.filter(c => c.due > 0).map(c => ({ name: c.nameEn, phone: c.phone, due: c.due, ageing: customerAgeing(db, c.id, p.now) })) }),
  "top-customers": (db, p) => {
    const sales = salesIn(db, p);
    return { all: sumBy(sales, s => s.total), rows: [...group(sales.filter(s => s.customerId), s => s.customerId!)].map(([id, xs]) => ({ name: custName(db, id), n: xs.length, amount: sumBy(xs, s => s.total), last: xs.reduce((m, s) => (s.createdAt > m ? s.createdAt : m), ""), due: db.customers.find(c => c.id === id)?.due ?? 0 })) };
  },
  collections: (db, p) => ({ rows: collected(db, p).sort((a, b) => b.at.localeCompare(a.at)).map(e => ({ at: e.at, customer: custName(db, e.customerId), method: e.method ?? "cash", ref: e.trxId ?? "", source: e.refType, amount: e.amount })) }),
  "loyalty-liability": (db, p) => {
    const txns = db.loyaltyTxns.filter(t => new Date(t.at).getTime() >= p.now.getTime() - 30 * DAY);
    return {
      perPoint: db.settings.loyalty.redeemValuePerPoint, holders: db.customers.filter(c => c.loyaltyPoints > 0).map(c => ({ name: c.nameEn, points: c.loyaltyPoints })),
      cards: db.giftCards.filter(g => g.balance > 0 && !cardProblem(g, p.now)).map(g => ({ label: `${g.code}${g.customerId ? ` · ${custName(db, g.customerId)}` : ""}`, kind: g.kind, balance: g.balance })),
      earned: sumBy(txns.filter(t => t.kind === "earn"), t => t.points), redeemed: -sumBy(txns.filter(t => t.kind === "redeem"), t => t.points),
    };
  },
  "payables-ageing": (db, p) => ({ rows: db.suppliers.filter(s => s.payable > 0).map(s => ({ name: s.name, phone: s.phone, due: s.payable, ageing: supplierAgeing(db, s.id, p.now) })) }),
  "purchase-summary": (db, p) => {
    const grns = group(db.grns.filter(g => inRange(g.at, p) && inBranch(g.branchId, p)), g => g.supplierId), pays = group(paidSuppliers(db, p), e => e.supplierId);
    return {
      payable: sumBy(db.suppliers, s => s.payable),
      rows: db.suppliers.map(s => { const g = grns.get(s.id) ?? []; return { name: s.name, n: g.length, units: round3(sumBy(g, x => sumBy(x.lines, l => l.qty))), bought: sumBy(g, x => x.total), paid: sumBy(pays.get(s.id) ?? [], e => e.amount), payable: s.payable }; }).filter(r => r.n || r.paid),
    };
  },
  "register-sessions": (db, p) => ({
    rows: db.sessions.filter(s => inRange(s.openedAt, p) && inBranch(s.branchId, p)).sort((a, b) => b.openedAt.localeCompare(a.openedAt)).map(s => {
      const sm = sessionSummary(db, s), open = s.status === "open";
      return { number: s.number, register: p.names.register(s.registerId), openedAt: s.openedAt, closedAt: s.closedAt ?? null, sales: sm.salesTotal, expected: open ? sm.expected : s.expected ?? 0, counted: s.counted ?? null, variance: s.variance ?? null, note: s.note ?? null, open };
    }),
  }),
  "expenses-by-category": (db, p) => ({ rows: expenseFacts(db, p) }),
  "cash-flow": (db, p) => ({ days: cashDays(db, p) }),
  // accounts live on the server only: the demo keeps none
  "other-income": () => ({ rows: [] }), loans: () => ({ rows: [] }),
  "service-jobs": () => ({ status: {}, rows: [] }), // jobs exist only on the server
  "staff-sales": (db, p) => ({ rows: [...group(salesIn(db, p), s => s.cashierId)].map(([id, xs]) => ({ name: p.names.staff(id), n: xs.length, amount: sumBy(xs, s => s.total), items: sumBy(xs, s => s.lines.length) })) }),
  "staff-discounts-voids": (db, p) => {
    const rets = returnsIn(db, p);
    return {
      capPct: db.settings.cashierDiscountCapPct,
      rows: [...group(db.sales.filter(s => inRange(s.createdAt, p) && inBranch(s.branchId, p)), s => s.cashierId)].map(([id, mine]) => {
        const live = mine.filter(s => s.status !== "void"), voids = mine.filter(s => s.status === "void");
        return {
          name: p.names.staff(id), live: live.length, manual: sumBy(live, s => sumBy(s.lines, l => l.discount + l.cartDiscount)), gross: sumBy(live, s => s.subtotal), voids: voids.length, voided: sumBy(voids, s => s.total),
          approved: live.filter(s => s.approvedBy).length, returns: rets.filter(r => r.by === id).length,
        };
      }),
    };
  },
  couriers: (db, p) => ({ rows: courierPerformance({ orders: db.orders.filter(o => inBranch(o.branchId, p)) }, p.from, new Date(p.to.getTime() - 1)).map(({ courier, ...r }) => ({ name: courierMeta(courier).name, ...r })) }),
  ...VAT_FACTS,
};

const build = buildWith(FACTS);
export const REPORTS: ReportDef[] = REPORT_LIST.map(r => ({ ...r, build: build(r.key) }));
export const reportByKey = (key: string) => REPORTS.find(r => r.key === key);
