import { Inject, Injectable } from "@nestjs/common";
import type { ExchangeDone, ExchangeInput, ReceiptView, ReturnDone, ReturnInput, SaleDetail, SaleDone, SaleInput, SalePage, SaleQuery, SaleView, VoidInput } from "@devengine/contracts/sales";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import { bigDiscount, discountNotice, voidNotice } from "@devengine/core/notices";
import { outOfWindow, type SaleFlag } from "@devengine/core/sales";
import { searchText } from "@devengine/core/stock";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextBranchNumber } from "../../db/doc-number.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { lockSession, openSessionAt } from "../cash/sessions.js";
import { WITH_BALANCE, customerView } from "../customers/customers.service.js";
import { Notices } from "../notices/notices.service.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { cardView } from "../rewards/views.js";
import { StockBook } from "../stock/stock-book.js";
import { People, isMember } from "../tenancy/people.js";
import { closeQuote, takeQuote } from "../quotations/quote-sale.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";
import { Approvals } from "./approvals.service.js";
import { priceReturn, takeBack, writeCreditNote, type Refund } from "./returning.js";
import { findReturns, findSales, saleView, stockAfter, type PartUse, type SaleRow } from "./sale-view.js";
import { loadGoods, stockOf } from "./goods.js";
import { sell, type Sold } from "./selling.js";
import { moneyOf, payBack, undoClaim } from "./settling.js";

/** A busy counter queues behind the same product for a moment; better to wait than to fail. */
const TX = { maxWait: 15_000, timeout: 30_000 };
const DAY_MS = 86_400_000;
const dhakaDay = (d: string) => new Date(`${d}T00:00:00+06:00`);

/**
 * Sales at the counter. Locks are always taken in this order, so nothing can deadlock: the sale → its quotation → the register
 * session → stock (by product id) → offers with a limit → customer balances → gift cards → the document number.
 */
@Injectable()
export class SalesService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(People) private readonly people: People, @Inject(Notices) private readonly notices: Notices) {}

  // ── selling ───────────────────────────────────────────────────────────────────────────
  async complete(who: Who, input: SaleInput): Promise<SaleDone> {
    const offline = input.offline;
    const cashier = offline && offline.cashierId !== who.userId ? { id: offline.cashierId, name: (await this.people.names([offline.cashierId])).get(offline.cashierId) ?? "" } : { id: who.userId, name: who.name };
    return this.db.run(async (tx) => {
      let again = await this.lockNew(tx, who, input.id);
      // The till lost the connection before our answer: it printed its own number, so that one must find the sale too.
      if (again && offline && !again.receiptNo) {
        await tx.sale.update({ where: { id: input.id }, data: { receiptNo: offline.receiptNo } });
        again = await this.one(tx, who, input.id);
      }
      if (again) return { sale: again, stock: await stockAfter(tx, who, again.lines.map((l) => l.productId), again.branchId), customer: await this.buyer(tx, who, again.customerId) };
      await this.checkRegister(tx, who, input.branchId, input.registerId, !!offline);
      if (cashier.id !== who.userId && !(await isMember(tx, cashier.id))) throw new AppError("validation_failed", "Unknown cashier.", [{ path: "offline.cashierId", message: "unknown" }]);
      const flags = new Set<SaleFlag>();
      const quoted = await takeQuote(tx, who, input);
      const sessionId = await this.saleSession(tx, who, input, flags);
      const settings = await readSettings(tx, who.tenantId);
      const goods = await loadGoods(tx, input.lines.map((l) => l.productId));
      const book = await StockBook.open(tx, who, input.lines.flatMap((l) => stockOf(goods, l.productId)), [input.branchId], { mayGoBelowZero: !!offline || settings.selling.value.allowNegativeStock });
      const approvals = new Approvals(tx, who, input.approvalIds);
      await this.tellDiscount(tx, who, input, await sell(tx, who, input, { book, goods, settings, approvals, sessionId, cashier, flags, quoted }), approvals.approvedBy);
      if (quoted) await closeQuote(tx, quoted.id, input.id);
      await book.close();
      return { sale: await this.one(tx, who, input.id), stock: await stockAfter(tx, who, book.changed(), input.branchId), customer: await this.buyer(tx, who, input.customerId) };
    }, TX);
  }

  /**
   * A sale that belongs to another document and commits with it: the bill of a repair. `before` gets the open stock book
   * first, to put goods back on the shelf that this bill sells. The caller has checked that the person may sell.
   */
  async within(tx: Tx, who: Who, input: SaleInput, before: (book: StockBook) => Promise<void>): Promise<void> {
    if (await this.lockNew(tx, who, input.id)) throw new AppError("already_exists", "This bill is already made.");
    await this.checkRegister(tx, who, input.branchId, input.registerId);
    const sessionId = await this.saleSession(tx, who, input, new Set());
    const settings = await readSettings(tx, who.tenantId);
    const goods = await loadGoods(tx, input.lines.map((l) => l.productId));
    const book = await StockBook.open(tx, who, input.lines.flatMap((l) => stockOf(goods, l.productId)), [input.branchId], { mayGoBelowZero: settings.selling.value.allowNegativeStock });
    await before(book);
    const approvals = new Approvals(tx, who, input.approvalIds);
    await this.tellDiscount(tx, who, input, await sell(tx, who, input, { book, goods, settings, approvals, sessionId, cashier: { id: who.userId, name: who.name }, flags: new Set(), forJob: true }), approvals.approvedBy);
    await book.close();
  }

  private async tellDiscount(tx: Tx, who: Who, sale: { id: string; branchId: string }, s: Sold, approvedBy: string | null): Promise<void> {
    if (s.discount > 0) await this.notices.raise(tx, who.tenantId, (prefs) => {
      const pct = bigDiscount(prefs, s);
      return pct ? discountNotice({ id: sale.id, invoiceNo: s.invoiceNo, discount: s.discount, pct, approvedBy }) : null;
    }, { branchId: sale.branchId });
  }

  /** The till's id is the sale: whoever comes second with it gets the sale that is already there. */
  private async lockNew(tx: Tx, who: Who, id: string): Promise<SaleView | null> {
    await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`sale:${id}`}, 0))::text`;
    const [row] = await findSales(tx, { id });
    return row ? saleView(who, row) : null;
  }

  private async checkRegister(tx: Tx, who: Who, branchId: string, registerId: string, offline = false): Promise<void> {
    // A sale that already happened isn't lost because somebody was moved to another branch since.
    await assertBranches(tx, who, [branchId], { anyScope: offline });
    const r = await tx.register.findFirst({ where: { id: registerId } });
    if (!r || ((r.branchId !== branchId || r.archivedAt) && !offline)) throw new AppError("not_found", "This register isn't in use at this branch. Pick another one.");
  }

  private async saleSession(tx: Tx, who: Who, i: Pick<SaleInput, "sessionId" | "registerId" | "offline">, flags: Set<SaleFlag>): Promise<string | null> {
    if (!who.has("pos.register_sessions")) return null;
    if (!i.offline) return this.openSession(tx, i.registerId, i.sessionId);
    const s = i.sessionId ? await lockSession(tx, i.sessionId, "share").catch(() => null) : null;
    if (s?.status === "open") return s.id;
    flags.add("session"); // the drawer was counted before this sale arrived
    return (await openSessionAt(tx, i.registerId))?.id ?? null;
  }

  private async openSession(tx: Tx, registerId: string, sessionId: string | null): Promise<string> {
    const s = sessionId ? await lockSession(tx, sessionId, "share") : await openSessionAt(tx, registerId);
    if (!s || s.status !== "open" || s.register_id !== registerId) throw new AppError("validation_failed", "This register isn't open: count the float first.", { reason: "session_closed" });
    return s.id;
  }

  // ── returns, exchanges, voids ─────────────────────────────────────────────────────────
  giveBack(who: Who, id: string, i: ReturnInput): Promise<ReturnDone> {
    return this.db.run(async (tx) => {
      const sale = await this.lockSale(tx, who, id);
      const back = priceReturn(sale, i.lines);
      const settings = await readSettings(tx, who.tenantId);
      const approvals = new Approvals(tx, who, i.approvalIds);
      const returnId = newId();
      await this.inWindow(sale, settings, approvals, returnId);
      const refunds = i.refunds.filter((r) => r.amount > 0);
      if (refunds.reduce((s, r) => s + r.amount, 0) !== back.total) throw new AppError("price_changed", "The refund must add up to what the goods cost.", { total: back.total });
      const sessionId = await this.refundSession(tx, who, sale, i.sessionId, refunds);
      const book = await StockBook.open(tx, who, stockTouched(sale), [sale.branchId]);
      await takeBack(tx, book, sale, returnId, back.lines);
      const paid = await payBack(tx, who, sale, { returnId, total: back.total, refunds, at: book.now });
      const number = await nextBranchNumber(tx, who.tenantId, "return", sale.branchId, book.now);
      await writeCreditNote(tx, who, sale, { id: returnId, number, total: back.total, reason: i.reason, sessionId, approvedBy: approvals.approvedBy, lines: back.lines, ...paid, at: book.now });
      await book.close();
      await auditAs(tx, who, "sale.return", `sale:${id}`, { number, total: back.total, refunds: refunds.map((r) => r.method) });
      return { sale: await this.one(tx, who, id), ret: (await findReturns(tx, { id: returnId }))[0], stock: await stockAfter(tx, who, book.changed(), sale.branchId), customer: await this.buyer(tx, who, sale.customerId), storeCredit: await this.credit(tx, paid.storeCreditId) };
    }, TX);
  }

  /** A return and a new sale that commit together; both use one stock book, so goods can be swapped for the same product. */
  exchange(who: Who, id: string, i: ExchangeInput): Promise<ExchangeDone> {
    return this.db.run(async (tx) => {
      const sale = await this.lockSale(tx, who, id);
      const again = await this.lockNew(tx, who, i.sale.id);
      if (again) return { original: saleView(who, sale), sale: again, ret: (await findReturns(tx, { exchangeSaleId: again.id }))[0], stock: { levels: [], batches: [] }, customer: await this.buyer(tx, who, again.customerId), storeCredit: null };
      if (i.sale.branchId !== sale.branchId) throw new AppError("validation_failed", "Exchange goods at the branch that sold them.");
      await this.checkRegister(tx, who, sale.branchId, i.sale.registerId);
      const back = priceReturn(sale, i.lines);
      const settings = await readSettings(tx, who.tenantId);
      const approvals = new Approvals(tx, who, i.approvalIds);
      const returnId = newId();
      await this.inWindow(sale, settings, approvals, returnId);
      const sessionId = who.has("pos.register_sessions") ? await this.openSession(tx, i.sale.registerId, i.sessionId) : null;
      const goods = await loadGoods(tx, i.sale.lines.map((l) => l.productId));
      const book = await StockBook.open(tx, who, [...stockTouched(sale), ...i.sale.lines.flatMap((l) => stockOf(goods, l.productId))], [sale.branchId], { mayGoBelowZero: settings.selling.value.allowNegativeStock });
      await takeBack(tx, book, sale, returnId, back.lines);
      const sold = await sell(tx, who, { ...i.sale, customerId: i.sale.customerId ?? sale.customerId }, {
        book, goods, settings, approvals, sessionId, credit: back.total, exchangeOf: sale.id, also: moneyOf(sale), cashier: { id: who.userId, name: who.name }, flags: new Set(),
      });
      await this.tellDiscount(tx, who, i.sale, sold, approvals.approvedBy);
      const used = sold.total - sold.due;
      const refunds: Refund[] = [{ method: "exchange", amount: used }, { method: i.refundMethod, amount: back.total - used, trxId: i.refundTrxId }];
      const paid = await payBack(tx, who, sale, { returnId, total: back.total, refunds, at: book.now });
      const number = await nextBranchNumber(tx, who.tenantId, "return", sale.branchId, book.now);
      await writeCreditNote(tx, who, sale, { id: returnId, number, total: back.total, reason: i.reason, sessionId, approvedBy: approvals.approvedBy, exchangeSaleId: i.sale.id, lines: back.lines, ...paid, at: book.now });
      await book.close();
      await auditAs(tx, who, "sale.exchange", `sale:${id}`, { number, credit: back.total, total: sold.total, newSale: i.sale.id });
      return {
        original: await this.one(tx, who, id), sale: await this.one(tx, who, i.sale.id), ret: (await findReturns(tx, { id: returnId }))[0], stock: await stockAfter(tx, who, book.changed(), sale.branchId),
        customer: await this.buyer(tx, who, i.sale.customerId ?? sale.customerId), storeCredit: await this.credit(tx, paid.storeCreditId),
      };
    }, TX);
  }

  /** Undoes a sale nobody has returned anything of: stock, serials and the money, out of the drawer that is open now. */
  void(who: Who, id: string, i: VoidInput): Promise<SaleDone> {
    return this.db.run(async (tx) => {
      const sale = await this.lockSale(tx, who, id);
      if (sale.status !== "completed") throw new AppError("validation_failed", "Only a completed sale without returns can be voided.", { reason: "sale_closed" });
      if (sale.orderId) throw new AppError("validation_failed", "This is the invoice of an online order: cancel the order, or take the goods back with a return.", { reason: "online_order" });
      if (sale.exchangeOf) throw new AppError("validation_failed", "This sale was part of an exchange: take the goods back with a return.");
      if (await tx.debitNote.count({ where: { saleId: id } })) throw new AppError("validation_failed", "A debit note was issued for this sale: take the goods back with a return.", { reason: "debit_note" });
      // A piece that was swapped under warranty, or bought back, isn't this sale's any more: putting it on the shelf would be wrong.
      const pieces = sale.lines.reduce((n, l) => n + l.serialIds.length, 0);
      if (pieces && (await tx.serial.count({ where: { saleId: id, status: "sold" } })) !== pieces || (await tx.serviceJob.count({ where: { saleId: id, result: "replaced" } }))) throw new AppError("validation_failed", "A piece of this sale was replaced or came back since: take the goods back with a return.", { reason: "serial_moved" });
      const approvals = new Approvals(tx, who, i.approvalIds);
      await approvals.need("sales.void", `void:${id}`, "Voiding a sale needs a manager's PIN.");
      const paid = sale.payments.filter((p) => p.kind === "payment");
      const voidSessionId = await this.refundSession(tx, who, sale, i.sessionId, paid.map((p) => ({ method: p.method, amount: Number(p.amount) })));
      const book = await StockBook.open(tx, who, stockTouched(sale), [sale.branchId]);
      for (const m of await tx.stockMovement.findMany({ where: { refId: id, refType: "sale" }, orderBy: { id: "asc" } })) {
        book.post({ productId: m.productId, branchId: m.branchId, qty: -Number(m.qty), unitCost: Number(m.unitCost), reason: "void", refType: "void", refId: id, batchId: m.batchId ?? undefined, serialIds: m.serialIds });
      }
      await tx.serial.updateMany({ where: { saleId: id }, data: { status: "in_stock", saleId: null, warrantyUntil: null } });
      await undoClaim(tx, who, sale, book.now);
      await tx.salePayment.createMany({ data: paid.map((p) => ({ id: newId(), tenantId: who.tenantId, saleId: id, sessionId: voidSessionId, kind: "void", method: p.method, amount: -p.amount, giftCardId: p.giftCardId, points: p.points, at: book.now })) });
      await tx.sale.update({ where: { id }, data: { status: "void", voidedAt: book.now, voidReason: i.reason, voidSessionId, approvedBy: approvals.approvedBy ?? who.name, flags: [] } });
      await book.close();
      await auditAs(tx, who, "sale.void", `sale:${id}`, { invoiceNo: sale.invoiceNo, total: Number(sale.total), approved: !!approvals.approvedBy });
      await this.notices.raise(tx, who.tenantId, voidNotice({ id, invoiceNo: sale.invoiceNo, total: Number(sale.total), reason: i.reason }), { branchId: sale.branchId });
      return { sale: await this.one(tx, who, id), stock: await stockAfter(tx, who, book.changed(), sale.branchId), customer: await this.buyer(tx, who, sale.customerId) };
    }, TX);
  }

  /** Somebody looked at a flagged offline sale and it's fine (or fixed elsewhere). */
  review(who: Who, id: string): Promise<SaleView> {
    return this.db.run(async (tx) => {
      const sale = await this.lockSale(tx, who, id);
      if (sale.flags.length) {
        await tx.sale.update({ where: { id }, data: { flags: [] } });
        await auditAs(tx, who, "sale.review", `sale:${id}`, { flags: sale.flags });
      }
      return this.one(tx, who, id);
    });
  }

  private async lockSale(tx: Tx, who: Who, id: string): Promise<SaleRow> {
    await tx.$queryRaw`select id from sales where id = ${id}::uuid for update`;
    const [row] = await findSales(tx, { id });
    if (!row) throw new AppError("not_found", "Sale not found.");
    await assertBranches(tx, who, [row.branchId]);
    return row;
  }

  private async inWindow(sale: SaleRow, settings: ShopSettingsView, approvals: Approvals, returnId: string): Promise<void> {
    const days = settings.selling.value.returnWindowDays;
    if (outOfWindow(sale.soldAt, new Date(), days)) await approvals.need("sales.return.after_window", `return:${returnId}`, `This sale is older than ${days} days: the return needs a manager's PIN.`);
  }

  /** Cash given back comes out of an open drawer, so the count at closing is right. Other refunds only remember it. */
  private async refundSession(tx: Tx, who: Who, sale: SaleRow, sessionId: string | null, refunds: Refund[]): Promise<string | null> {
    if (!who.has("pos.register_sessions")) return null;
    const cash = refunds.some((r) => r.method === "cash" && r.amount > 0);
    if (!sessionId) {
      if (cash) throw new AppError("validation_failed", "Open a register to give cash back.", { reason: "session_closed" });
      return null;
    }
    const s = await lockSession(tx, sessionId, "share");
    if (s.status !== "open" || s.branch_id !== sale.branchId) throw new AppError("validation_failed", s.status === "open" ? "Give the money back at the branch that sold the goods." : "This register session is closed.", { reason: "session_closed" });
    return s.id;
  }

  // ── reading ───────────────────────────────────────────────────────────────────────────
  /** Cashiers see their own sales; `sales.view_all` sees everybody's at the branches the person works at. */
  list(who: Who, q: SaleQuery): Promise<SalePage> {
    if (q.branchId && who.branchIds && !who.branchIds.includes(q.branchId)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    const own = who.can("sales.view_all") ? {} : { cashierId: who.userId };
    const and: object[] = [inScope(who), own, matching(q.q)];
    if (q.from) and.push({ soldAt: { gte: dhakaDay(q.from) } });
    if (q.to) and.push({ soldAt: { lt: new Date(dhakaDay(q.to).getTime() + DAY_MS) } });
    if (q.branchId) and.push({ branchId: q.branchId });
    if (q.status) and.push({ status: q.status });
    if (q.cashierId) and.push({ cashierId: q.cashierId });
    if (q.customerId) and.push({ customerId: q.customerId });
    if (q.sessionId) and.push({ sessionId: q.sessionId });
    if (q.method) and.push({ payments: { some: { kind: "payment", method: q.method } } });
    if (q.flagged) and.push({ NOT: { flags: { isEmpty: true } } });
    return this.db.run(async (tx) => {
      const after = q.cursor ? readTimeCursor(q.cursor) : null;
      const rows = await findSales(tx, { AND: after ? [...and, { OR: [{ soldAt: { lt: after.at } }, { soldAt: after.at, id: { lt: after.id } }] }] : and }, q.limit + 1);
      const page = rows.slice(0, q.limit);
      const last = page.at(-1);
      let summary: SalePage["summary"] = null;
      if (!after) {
        const live = { AND: [...and, { status: { not: "void" } }] };
        const sum = await tx.sale.aggregate({ where: live, _count: true, _sum: { total: true, discountTotal: true, vatTotal: true } });
        const back = await tx.saleReturn.aggregate({ where: { sale: live }, _sum: { total: true } });
        const flagged = await tx.sale.count({ where: { AND: [...and, { NOT: { flags: { isEmpty: true } } }] } });
        summary = { count: sum._count, total: Number(sum._sum.total ?? 0), discount: Number(sum._sum.discountTotal ?? 0), vat: Number(sum._sum.vatTotal ?? 0), refunded: Number(back._sum.total ?? 0), flagged };
      }
      return { items: page.map((s) => ({ ...saleView(who, s), customerName: s.customer?.nameEn ?? null })), nextCursor: rows.length > q.limit && last ? timeCursor(last.soldAt, last.id) : null, summary };
    });
  }

  /** For returns: any cashier's sale that still has something to give back, by number, receipt, IMEI, name or phone. */
  lookup(who: Who, q: string): Promise<SalePage["items"]> {
    return this.db.run(async (tx) => {
      const rows = await findSales(tx, { AND: [inScope(who), { status: { in: ["completed", "partially_returned"] } }, matching(q)] }, 12);
      return rows.map((s) => ({ ...saleView(who, s), customerName: s.customer?.nameEn ?? null }));
    });
  }

  detail(who: Who, id: string): Promise<SaleDetail> {
    return this.db.run(async (tx) => {
      const [row] = await findSales(tx, { AND: [{ id }, inScope(who)] });
      if (!row) throw new AppError("not_found", "Sale not found.");
      // People who may take returns open any sale at their branch; others only their own.
      if (!who.can("sales.view_all") && !who.can("pos.create") && row.cashierId !== who.userId) throw new AppError("not_found", "Sale not found.");
      const customer = row.customerId && who.can("customers.view") ? await tx.customer.findFirst({ where: { id: row.customerId }, include: WITH_BALANCE }) : null;
      const exchangeSales = await tx.sale.findMany({ where: { exchangeOf: id }, select: { id: true, invoiceNo: true }, orderBy: { soldAt: "asc" } });
      const exchangeFrom = row.exchangeOf ? await tx.sale.findFirst({ where: { id: row.exchangeOf }, select: { id: true, invoiceNo: true } }) : null;
      return { sale: saleView(who, row), returns: await findReturns(tx, { saleId: id }), customer: customer && customerView(customer), exchangeSales, exchangeFrom, quotation: await tx.quotation.findFirst({ where: { saleId: id }, select: { id: true, number: true } }) };
    });
  }

  /** Data for a 58/80 mm receipt or an A4 invoice, with the template the sale was issued under. */
  async receipt(who: Who, id: string): Promise<ReceiptView> {
    const d = await this.detail(who, id);
    return this.db.run(async (tx) => {
      const s = await readSettings(tx, who.tenantId);
      const branch = await tx.branch.findFirstOrThrow({ where: { id: d.sale.branchId } });
      const register = d.sale.orderId ? null : await tx.register.findFirstOrThrow({ where: { id: d.sale.registerId } });
      const r = s.receipts.value;
      const used = r.receiptVersions.find((v) => v.version === d.sale.receiptVersion);
      return {
        sale: d.sale, returns: d.returns, customer: d.customer && { nameEn: d.customer.nameEn, nameBn: d.customer.nameBn, phone: d.customer.phone }, branch: { nameEn: branch.nameEn, nameBn: branch.nameBn }, registerName: register?.name ?? "Online",
        business: s.business.value, tax: { vat: s.tax.value.vat }, template: used ? { receipt: used.receipt, extra: used.extra } : { receipt: r.receipt, extra: r.receiptX },
      };
    });
  }

  /** The customer with their balances after the change, so the till shows them without asking again. */
  private async buyer(tx: Tx, who: Who, id: string | null) {
    const c = id && who.can("customers.view") ? await tx.customer.findFirst({ where: { id }, include: WITH_BALANCE }) : null;
    return c && customerView(c);
  }
  private async credit(tx: Tx, id: string | null) {
    return id ? cardView(await tx.giftCard.findFirstOrThrow({ where: { id } })) : null;
  }

  private async one(tx: Tx, who: Who, id: string): Promise<SaleView> {
    return saleView(who, (await findSales(tx, { id }))[0]);
  }
}

/** Products whose stock this sale moved. */
const stockTouched = (s: SaleRow) => s.lines.flatMap((l) => (l.parts ? (l.parts as PartUse[]).map((p) => p.productId) : [l.productId]));

function matching(q: string | undefined): object {
  const text = searchText(q ?? "");
  if (!text) return {};
  const like = { contains: text.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
  return {
    OR: [
      { invoiceNo: like }, { receiptNo: like }, { customer: { AND: text.split(" ").map((w) => ({ searchText: { contains: w } })) } },
      { lines: { some: { serialNos: { has: (q ?? "").trim() } } } }, { payments: { some: { trxId: { equals: (q ?? "").trim(), mode: "insensitive" } } } },
    ],
  };
}
