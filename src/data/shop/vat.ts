// The demo's VAT facts (docs/phase-D §5.5), debit notes, the turnover monitor and single Mushak forms. The rules and the
// forms are in packages/core (vat.ts, reports/vat.ts), so the server makes the same figures from the same rules.
import { bookFact, shareOut, type BookLine, type BookMove } from "@devengine/core/reports/book";
import type { BookFact, Facts } from "@devengine/core/reports/facts";
import { noteForm, transferForm, type MushakDoc, type MushakSide, type NoteFact } from "@devengine/core/reports/vat";
import { VAT_RULES, alertOf, debitVat, purchaseVat, turnoverOf, type Turnover, type TurnoverAlert } from "@devengine/core/vat";
import { audit, branchCode, fail, nextNo, uid, type Ctx } from "./base";
import { custName, dhakaDay, inBranch, inRange, lineBase, pname, returnedLines, returnsIn, round3, salesIn, sumBy, type FactsOf, type ReportParams } from "./reportKit";
import type { DebitNote, Grn, Sale, ShopDb, ShopSettings, StockMovement } from "./types";

const gross = (g: Grn) => g.lines.map(l => Math.round(l.qty * l.cost));
const rateOf = (db: ShopDb, id: string) => db.products.find(p => p.id === id)?.vatRate ?? 0;
/** What one goods receipt brings to the VAT return: its value, the VAT on the supplier's invoice, and how much of it counts. */
export function grnVat(db: ShopDb, g: Grn) {
  const sums = gross(g);
  return purchaseVat(g.lines.map((l, i) => ({ gross: sums[i], rate: rateOf(db, l.productId) })), g.vatInvoice ?? null, db.suppliers.find(s => s.id === g.supplierId)?.bin || null);
}
const grnsIn = (db: ShopDb, p: ReportParams) => db.grns.filter(g => inRange(g.at, p) && inBranch(g.branchId, p));
const saleOf = (db: ShopDb, id: string) => db.sales.find(s => s.id === id);
const debitsIn = (db: ShopDb, p: ReportParams) => db.debitNotes.filter(n => inRange(n.at, p) && inBranch(saleOf(db, n.saleId)?.branchId, p));

const seller = (db: ShopDb, id: string) => { const s = db.suppliers.find(x => x.id === id); return { name: s?.name ?? "—", address: s?.address ?? "", id: s?.bin ?? "" }; };
const buyer = (db: ShopDb, id?: string | null) => {
  const c = id ? db.customers.find(x => x.id === id) : undefined, a = c?.addresses?.[0];
  return { name: custName(db, id), address: a ? [a.line, a.area, a.district].filter(Boolean).join(", ") : "", id: c?.taxId ?? "" };
};
const keepsStock = (db: ShopDb, id: string) => { const p = db.products.find(x => x.id === id); return !!p && p.trackStock && p.kind === "standard"; };

function returnFacts(db: ShopDb, p: ReportParams): Facts["vat-9.1"] {
  const rates = new Map<number, { rate: number; value: number; sd: number; vat: number }>();
  for (const l of salesIn(db, p).flatMap(s => s.lines)) {
    const a = rates.get(l.vatRate) ?? { rate: l.vatRate, value: 0, sd: 0, vat: 0 };
    rates.set(l.vatRate, { rate: l.vatRate, value: a.value + lineBase(l), sd: a.sd + l.sdAmount, vat: a.vat + l.vatAmount });
  }
  const back = returnsIn(db, p).flatMap(r => returnedLines(db, r)), debit = debitsIn(db, p);
  return {
    status: db.settings.vat.status, sales: [...rates.values()], credit: { value: sumBy(back, x => x.base), sd: sumBy(back, x => x.sd), vat: sumBy(back, x => x.vat) },
    debit: { value: sumBy(debit, n => n.amount - n.vat), vat: sumBy(debit, n => n.vat) }, purchases: grnsIn(db, p).map(g => grnVat(db, g)),
  };
}

function book(db: ShopDb, p: ReportParams): BookFact {
  const sales = new Map(db.sales.map(s => [s.id, s])), opening: BookFact["opening"] = {}, moves = new Map<string, BookMove>();
  // a sale's goods count on the day of the sale, also when it reached the server later
  const when = (m: StockMovement) => (m.refType === "sale" ? sales.get(m.refId)?.createdAt ?? m.at : m.at);
  const numbers = new Map<string, string>([...db.sales.map(s => [s.id, s.invoiceNo] as const), ...db.grns.map(g => [g.id, g.number] as const), ...db.returns.map(r => [r.id, r.number] as const), ...db.transfers.map(t => [t.id, t.number] as const), ...db.orders.map(o => [o.id, o.orderNo] as const)]);
  for (const m of db.movements) {
    if (!inBranch(m.branchId, p)) continue;
    const at = when(m), value = Math.round(m.qty * m.unitCost);
    if (new Date(at) < p.from) { const o = opening[m.productId] ?? { qty: 0, value: 0 }; opening[m.productId] = { qty: round3(o.qty + m.qty), value: o.value + value }; continue; }
    if (!inRange(at, p)) continue;
    const k = `${m.refId}|${m.productId}|${m.reason}`, a = moves.get(k);
    if (a) { a.qty = round3(a.qty + m.qty); a.value += value; }
    else moves.set(k, { ref: m.refId, productId: m.productId, product: pname(db, m.productId), at, reason: m.reason, doc: numbers.get(m.refId) ?? "", qty: m.qty, value });
  }
  const bought = grnsIn(db, p).flatMap((g): BookLine[] => {
    const sums = gross(g), vat = shareOut(g.vatInvoice?.vat ?? 0, sums);
    return g.lines.map((l, i) => ({
      kind: "purchase", ref: g.id, productId: l.productId, product: pname(db, l.productId), at: g.at, qty: l.qty, value: sums[i] - vat[i], sd: 0, vat: vat[i], cost: Math.round(l.qty * l.landedCost), kept: keepsStock(db, l.productId),
      party: seller(db, g.supplierId), doc: g.vatInvoice?.no ?? g.number, docAt: g.vatInvoice?.date ?? dhakaDay(g.at), remark: g.vatInvoice ? g.number : "",
    }));
  });
  const sold = salesIn(db, p).flatMap(s => s.lines.map((l): BookLine => ({
    kind: "sale", ref: s.id, productId: l.productId, product: pname(db, l.productId), at: s.createdAt, qty: l.qty, value: lineBase(l), sd: l.sdAmount, vat: l.vatAmount, cost: Math.round(l.qty * l.costSnapshot), kept: keepsStock(db, l.productId),
    party: buyer(db, s.customerId), doc: s.invoiceNo, docAt: dhakaDay(s.createdAt), remark: "",
  })));
  return bookFact(opening, [...bought, ...sold], [...moves.values()]);
}

const sentCost = (db: ShopDb, t: ShopDb["transfers"][number], productId: string) => -sumBy(db.movements.filter(m => m.refId === t.id && m.reason === "transfer_out" && m.productId === productId), m => Math.round(m.qty * m.unitCost));

// ── turnover monitor ─────────────────────────────────────────────────────────────
export function rollingTurnover(db: ShopDb, now: Date): Turnover {
  const sales: Record<string, number> = {};
  const add = (at: string, n: number) => { const m = dhakaDay(at).slice(0, 7); sales[m] = (sales[m] ?? 0) + n; };
  for (const s of db.sales) if (s.status !== "void") add(s.createdAt, s.total);
  for (const r of db.returns) add(r.at, -r.total);
  return turnoverOf(now, sales, db.turnoverBefore);
}
export const turnoverAlert = (db: ShopDb, now: Date): TurnoverAlert | null => alertOf(rollingTurnover(db, now), db.settings.vat.status);

export const VAT_FACTS: Pick<FactsOf, "vat-9.1" | "mushak-6.1" | "mushak-6.2" | "mushak-6.2.1" | "mushak-6.10" | "mushak-6.7" | "mushak-6.8" | "mushak-6.5" | "turnover"> = {
  "vat-9.1": returnFacts,
  "mushak-6.1": book, "mushak-6.2": book, "mushak-6.2.1": book,
  "mushak-6.10": (db, p) => ({
    rows: [
      ...grnsIn(db, p).map(g => ({ side: "purchase" as const, doc: g.vatInvoice?.no ?? g.number, at: g.vatInvoice?.date ?? g.at, value: sumBy(gross(g), x => x), party: seller(db, g.supplierId) })),
      ...salesIn(db, p).map(s => ({ side: "sale" as const, doc: s.invoiceNo, at: s.createdAt, value: s.total, party: buyer(db, s.customerId) })),
    ].filter(r => r.value > VAT_RULES.bigInvoice),
  }),
  "mushak-6.7": (db, p) => ({
    rows: returnsIn(db, p).sort((a, b) => b.at.localeCompare(a.at)).map(r => {
      const s = saleOf(db, r.saleId), xs = returnedLines(db, r);
      return { id: r.id, number: r.number, at: r.at, invoiceNo: s?.invoiceNo ?? "—", buyer: custName(db, s?.customerId), value: sumBy(xs, x => x.base), sd: sumBy(xs, x => x.sd), vat: sumBy(xs, x => x.vat), total: r.total, reason: r.reason };
    }),
  }),
  "mushak-6.8": (db, p) => ({ rows: debitsIn(db, p).sort((a, b) => b.at.localeCompare(a.at)).map(n => { const s = saleOf(db, n.saleId); return { id: n.id, number: n.number, at: n.at, invoiceNo: s?.invoiceNo ?? "—", buyer: custName(db, s?.customerId), amount: n.amount, vat: n.vat, reason: n.reason }; }) }),
  "mushak-6.5": (db, p) => ({
    rows: db.transfers.filter(t => t.sentAt && inRange(t.sentAt, p) && (p.branchId === "all" || t.fromBranchId === p.branchId || t.toBranchId === p.branchId)).sort((a, b) => b.sentAt!.localeCompare(a.sentAt!)).map(t => ({
      id: t.id, number: t.number, at: t.sentAt!, from: p.names.branch(t.fromBranchId), to: p.names.branch(t.toBranchId), items: t.lines.map(l => `${pname(db, l.productId)} ×${l.qty}`).join(", "),
      value: sumBy([...new Set(t.lines.map(l => l.productId))], id => sentCost(db, t, id)), status: t.status,
    })),
  }),
  turnover: (db, p) => ({ status: db.settings.vat.status, turnover: rollingTurnover(db, p.now) }),
};

// ── debit note (Mushak-6.8) ──────────────────────────────────────────────────────
/** The price of a sale went up after the invoice: a debit note for the extra (VAT inclusive) amount. */
export function debitNoteTx(db: ShopDb, n: { saleId: string; amount: number; reason: string }, ctx: Ctx): { db: ShopDb; note: DebitNote } {
  const sale = saleOf(db, n.saleId) ?? fail("not_found", "Sale not found");
  if (sale.status === "void") fail("state", "This sale was voided");
  const amount = Math.round(n.amount);
  if (!(amount > 0)) fail("invalid", "Enter the extra amount");
  if (n.reason.trim().length < 3) fail("invalid", "Give a reason");
  const d: ShopDb = { ...db, seq: { ...db.seq } };
  const note: DebitNote = { id: uid("dn"), number: nextNo(d, sale.branchId, "debit", ctx.now, `DN${branchCode(d, sale.branchId, d.branchIds).slice(2)}`), saleId: sale.id, amount, vat: debitVat(amount, sale), reason: n.reason.trim(), at: ctx.now.toISOString(), by: ctx.by };
  d.debitNotes = [note, ...d.debitNotes];
  audit(d, ctx, "vat.debit_note", note.number, { detail: `${sale.invoiceNo} +৳${(amount / 100).toFixed(2)} · ${note.reason}`, customerId: sale.customerId ?? null });
  return { db: d, note };
}
/** The supplier's tax invoice for goods already received, or the correction of one. */
export function vatInvoiceTx(db: ShopDb, grnId: string, vatInvoice: NonNullable<Grn["vatInvoice"]> | null, ctx: Ctx): ShopDb {
  const g = db.grns.find(x => x.id === grnId) ?? fail("not_found", "Goods receipt not found");
  if (vatInvoice && vatInvoice.vat >= sumBy(gross(g), x => x)) fail("invalid", "The VAT can't be more than the goods cost");
  const d = { ...db, grns: db.grns.map(x => (x.id === grnId ? { ...x, vatInvoice } : x)) };
  audit(d, ctx, "purchase.vat_invoice", g.number, {});
  return d;
}
export function turnoverBeforeTx(db: ShopDb, before: Record<string, number>, ctx: Ctx): ShopDb {
  const d = { ...db, turnoverBefore: before };
  audit(d, ctx, "settings.update", "turnover", {});
  return d;
}

// ── one document on its form ─────────────────────────────────────────────────────
export const shopSide = (s: ShopSettings): MushakSide => ({ name: s.business?.legalName || s.nameEn, bin: s.vat.bin ?? "", address: [s.address.area, s.address.upazila, s.address.district].filter(Boolean).join(", ") });
const side = (b: ReturnType<typeof buyer>): MushakSide => ({ name: b.name, bin: b.id, address: b.address });
const saleSum = (s: Sale, ids?: number[]) => { const ls = ids ? ids.map(i => s.lines[i]) : s.lines; return { qty: round3(sumBy(ls, l => l.qty)), value: sumBy(ls, lineBase), vat: sumBy(ls, l => l.vatAmount), sd: sumBy(ls, l => l.sdAmount) }; };
export function mushakDoc(db: ShopDb, kind: "transfer" | "credit" | "debit", id: string, branch: (id: string) => { name: string; address: string }): MushakDoc | null {
  const own = shopSide(db.settings);
  if (kind === "transfer") {
    const t = db.transfers.find(x => x.id === id);
    if (!t) return null;
    return transferForm({
      number: t.number, at: t.sentAt ?? t.createdAt, owner: own, from: branch(t.fromBranchId), to: branch(t.toBranchId),
      lines: t.lines.map(l => { const value = sentCost(db, t, l.productId); return { name: pname(db, l.productId), qty: l.qty, value, tax: Math.round((value * rateOf(db, l.productId)) / 100), remark: "" }; }),
    });
  }
  const doc = (n: { number: string; at: string; reason: string }, s: Sale, supply: NoteFact["supply"], change: NoteFact["change"]) => noteForm({ kind, number: n.number, at: n.at, seller: own, buyer: side(buyer(db, s.customerId)), invoice: { no: s.invoiceNo, at: s.createdAt }, reason: n.reason, supply, change });
  if (kind === "debit") {
    const n = db.debitNotes.find(x => x.id === id), s = n && saleOf(db, n.saleId);
    return n && s ? doc(n, s, saleSum(s), { qty: null, value: n.amount - n.vat, vat: n.vat, sd: 0 }) : null;
  }
  const r = db.returns.find(x => x.id === id), s = r && saleOf(db, r.saleId);
  if (!r || !s) return null;
  const xs = returnedLines(db, r);
  return doc(r, s, saleSum(s, [...new Set(xs.map(x => s.lines.indexOf(x.l!)).filter(i => i >= 0))]), { qty: round3(sumBy(xs, x => x.qty)), value: sumBy(xs, x => x.base), vat: sumBy(xs, x => x.vat), sd: sumBy(xs, x => x.sd) });
}
