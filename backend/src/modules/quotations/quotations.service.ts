import { Inject, Injectable } from "@nestjs/common";
import type { QuotationInput, QuotationPage, QuotationQuery, QuotationView } from "@devengine/contracts/quotations";
import { roundingStep } from "@devengine/contracts/shop-settings";
import { canEditQuote, priceQuote, quoteCanMove, type QuoteStatus } from "@devengine/core/quotes";
import { effectiveDiscountPct, isBelowFloor, overDiscountCap, resolvePrice } from "@devengine/core/sales";
import { dhakaDay } from "@devengine/core/time";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextBranchNumber } from "../../db/doc-number.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { findGroups } from "../customers/customers.service.js";
import { Approvals } from "../sales/approvals.service.js";
import { keepsStock, loadGoods, nameOf, need, priceLists, type SoldProduct } from "../sales/goods.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";
import { findQuotes, quoteView, statusOf, type QuoteRow } from "./quote-view.js";

const OPEN = ["draft", "sent", "accepted"];
const LIVE_SALE = { OR: [{ saleId: null }, { sale: { status: "void" } }] };
/** The stored words behind what the screens call it (quote-view.ts statusOf). */
function ofStatus(s: QuoteStatus, today: Date): object {
  if (s === "converted") return { status: s, sale: { status: { not: "void" } } };
  if (s === "refused") return { status: s };
  if (s === "expired") return { validUntil: { lt: today }, OR: [{ status: { in: OPEN } }, { status: "converted", sale: { status: "void" } }] };
  return { validUntil: { gte: today }, OR: [{ status: s }, ...(s === "accepted" ? [{ status: "converted", sale: { status: "void" } }] : [])] };
}

/** Price offers. They move no stock and no money: that happens when a sale is made from one (quote-sale.ts). */
@Injectable()
export class QuotationsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  list(who: Who, q: QuotationQuery): Promise<QuotationPage> {
    if (q.branchId && who.branchIds && !who.branchIds.includes(q.branchId)) throw new AppError("forbidden", "You don't work at this branch.", { reason: "branch_scope" });
    const today = new Date(`${dhakaDay(new Date())}T00:00:00Z`), and: object[] = [inScope(who)];
    if (q.branchId) and.push({ branchId: q.branchId });
    if (q.customerId) and.push({ customerId: q.customerId });
    if (q.saleId) and.push({ saleId: q.saleId });
    if (q.q) {
      const like = { contains: q.q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
      and.push({ OR: [{ number: like }, { name: like }, { phone: like }] });
    }
    return this.db.run(async (tx) => {
      const base = { AND: and }, after = q.cursor ? readTimeCursor(q.cursor) : null, filter = q.status ? [...and, ofStatus(q.status, today)] : and;
      const found = await findQuotes(tx, { AND: after ? [...filter, { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] }] : filter }, q.limit + 1);
      const page = found.slice(0, q.limit), last = page.at(-1), n = (s: QuoteStatus) => tx.quotation.count({ where: { AND: [base, ofStatus(s, today)] } });
      let summary: QuotationPage["summary"] = null;
      if (!after) {
        const open = await tx.quotation.aggregate({ where: { AND: [base, LIVE_SALE, { validUntil: { gte: today } }, { status: { in: [...OPEN, "converted"] } }] }, _count: true, _sum: { total: true } });
        summary = { open: open._count, openValue: Number(open._sum.total ?? 0), accepted: await n("accepted"), converted: await n("converted"), expired: await n("expired") };
      }
      return { items: page.map(quoteView), nextCursor: found.length > q.limit && last ? timeCursor(last.createdAt, last.id) : null, summary };
    });
  }

  one(who: Who, id: string): Promise<QuotationView> {
    return this.db.run(async (tx) => quoteView(await this.row(tx, who, id)));
  }

  save(who: Who, i: QuotationInput, id?: string): Promise<QuotationView> {
    const until = new Date(`${i.validUntil}T00:00:00Z`);
    if (i.validUntil < dhakaDay(new Date())) throw new AppError("validation_failed", "The last day can't be in the past.", [{ path: "validUntil", message: "past" }]);
    return this.db.run(async (tx) => {
      await assertBranches(tx, who, [i.branchId]);
      const old = id ? await this.lock(tx, who, id) : null;
      if (old && !canEditQuote(statusOf(old))) throw new AppError("version_conflict", "The customer already answered this quotation. Copy it to make a new one.", { status: statusOf(old) });
      if (old && old.branchId !== i.branchId) throw new AppError("validation_failed", "A quotation stays at its branch.", [{ path: "branchId", message: "fixed" }]);
      if (i.customerId && !(await tx.customer.count({ where: { id: i.customerId } }))) throw new AppError("not_found", "Customer not found.", { customerId: i.customerId });
      const quoteId = id ?? newId(), approvals = new Approvals(tx, who, i.approvalIds), { lines, cart } = await this.price(tx, who, i, quoteId, approvals);
      const head = {
        customerId: i.customerId, name: i.name, phone: i.phone ?? null, address: i.address ?? null, validUntil: until, terms: i.terms ?? null, note: i.note ?? null, cartDiscount: i.cartDiscount, subtotal: BigInt(cart.subtotal), discountTotal: BigInt(cart.discountTotal),
        sdTotal: BigInt(cart.sdTotal), vatTotal: BigInt(cart.vatTotal), rounding: BigInt(cart.rounding), total: BigInt(cart.total), approvedBy: approvals.approvedBy,
      };
      if (old) {
        // Changed prices are a new offer: it has to be sent again.
        await tx.quotation.update({ where: { id }, data: { ...head, status: "draft", sentAt: null } });
        await tx.quotationLine.deleteMany({ where: { quotationId: id } });
      } else await tx.quotation.create({ data: { id: quoteId, tenantId: who.tenantId, number: await nextBranchNumber(tx, who.tenantId, "quotation", i.branchId), branchId: i.branchId, ...head, byId: who.userId, byName: who.name } });
      await tx.quotationLine.createMany({ data: lines.map((l, pos) => ({ tenantId: who.tenantId, quotationId: quoteId, pos, ...l, unitPrice: BigInt(l.unitPrice), lineDiscount: BigInt(cart.lines[pos].lineDiscount), total: BigInt(cart.lines[pos].total) })) });
      const [row] = await findQuotes(tx, { id: quoteId }, 1);
      await auditAs(tx, who, old ? "quotation.update" : "quotation.create", `quotation:${quoteId}`, { number: row.number, total: cart.total, lines: lines.length });
      return quoteView(row);
    });
  }

  setStatus(who: Who, id: string, to: "sent" | "accepted" | "refused"): Promise<QuotationView> {
    return this.db.run(async (tx) => {
      const q = await this.lock(tx, who, id, true), from = statusOf(q);
      if (!quoteCanMove(from, to)) throw new AppError("version_conflict", from === "expired" ? "This quotation is no longer valid. Change its date first." : `This quotation is already ${from === "converted" ? "sold" : from}.`, { status: from });
      const now = new Date();
      await tx.quotation.update({ where: { id }, data: { status: to, ...(to === "sent" ? { sentAt: now } : { decidedAt: now }) } });
      await auditAs(tx, who, `quotation.${to}`, `quotation:${id}`, { number: q.number });
      return quoteView((await findQuotes(tx, { id }, 1))[0]);
    });
  }

  /** What was written as free text got a product: the quoted price and VAT stay as they are. */
  pickProduct(who: Who, id: string, pos: number, productId: string): Promise<QuotationView> {
    return this.db.run(async (tx) => {
      const q = await this.lock(tx, who, id), line = q.lines.find((l) => l.pos === pos);
      if (!line || line.productId) throw new AppError("not_found", "This line has its product already.");
      if (["converted", "refused"].includes(statusOf(q))) throw new AppError("version_conflict", "This quotation is closed.", { status: statusOf(q) });
      const p = await tx.product.findFirst({ where: { id: productId, archivedAt: null, kind: { not: "variant_parent" } }, select: { id: true } });
      if (!p) throw new AppError("not_found", "Product not found.");
      await tx.quotationLine.update({ where: { tenantId_quotationId_pos: { tenantId: who.tenantId, quotationId: id, pos } }, data: { productId } });
      await auditAs(tx, who, "quotation.product", `quotation:${id}`, { number: q.number, line: pos + 1 });
      return quoteView((await findQuotes(tx, { id }, 1))[0]);
    });
  }

  // ── parts ─────────────────────────────────────────────────────────────────────────────
  private async row(tx: Tx, who: Who, id: string): Promise<QuoteRow> {
    const [q] = await findQuotes(tx, { id, ...inScope(who) }, 1);
    if (!q) throw new AppError("not_found", "Quotation not found.");
    return q;
  }
  /** `answer`: writing down what the customer said. Changing the offer itself is for its maker and who may edit. */
  private async lock(tx: Tx, who: Who, id: string, answer = false): Promise<QuoteRow> {
    await tx.$queryRaw`select id from quotations where id = ${id}::uuid for update`;
    const q = await this.row(tx, who, id);
    if (!answer && !who.can("quotations.edit") && q.byId !== who.userId) throw new AppError("forbidden", "Somebody else made this quotation.", { permission: "quotations.edit" });
    return q;
  }

  /** The sums of a sale without its stock, and the same limits: a big discount or a price below the floor needs the right, or a manager's PIN. */
  private async price(tx: Tx, who: Who, i: QuotationInput, id: string, approvals: Approvals) {
    const ids = i.lines.flatMap((l) => l.productId ?? []), goods = await loadGoods(tx, ids), lists = await priceLists(tx, who, ids);
    const customer = i.customerId ? await tx.customer.findFirst({ where: { id: i.customerId }, select: { priceListId: true, groupId: true } }) : null;
    const group = customer?.groupId && who.has("customers.groups") ? (await findGroups(tx)).find((g) => g.id === customer.groupId) : null;
    const levels = new Map((await tx.stockLevel.findMany({ where: { productId: { in: [...goods.keys()] }, branchId: i.branchId }, select: { productId: true, avgCost: true } })).map((l) => [l.productId, Number(l.avgCost)]));
    const cost = (p: SoldProduct): number => p.kind === "service" ? 0 : p.kind === "bundle" ? Math.round(p.bundleItems.reduce((s, b) => s + Number(b.qty) * cost(need(goods, b.productId)), 0)) : keepsStock(p) ? (levels.get(p.id) ?? Number(p.cost)) : Number(p.cost);
    const lines = i.lines.map((l, n) => {
      if (!l.productId) return { productId: null, name: l.name, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, vatRate: l.vatRate, sdRate: 0, inclusive: true };
      const p = need(goods, l.productId), wrong = p.kind === "variant_parent" ? `Pick a size or colour for ${p.nameEn}.` : p.archivedAt ? `${p.nameEn} is no longer sold.` : null;
      if (wrong) throw new AppError("validation_failed", wrong, [{ path: `lines.${n}`, message: wrong }]);
      return { productId: p.id, name: nameOf(p), qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, vatRate: Number(p.vatRate), sdRate: Number(p.sdRate), inclusive: p.priceIncludesVat };
    });
    const cart = priceQuote(lines, i.cartDiscount, roundingStep((await readSettings(tx, who.tenantId)).language.value));
    if (cart.total !== i.total) throw new AppError("price_changed", "The total changed. Check the lines and try again.", { total: cart.total });
    const list = (l: (typeof lines)[number]) => { const p = l.productId ? need(goods, l.productId) : null; return p ? resolvePrice({ id: p.id, price: Number(p.price) }, l.qty, customer?.priceListId ?? group?.priceListId, lists).price : l.unitPrice; };
    const pct = effectiveDiscountPct(lines.map((l) => ({ ...l, listPrice: list(l) })), i.cartDiscount), ref = `quotation:${id}`;
    const cheap = lines.find((l) => { const p = l.productId ? need(goods, l.productId) : null; return p && isBelowFloor(l, { kind: p.kind, minPrice: p.minPrice === null ? null : Number(p.minPrice), avgCost: cost(p) }); });
    if (overDiscountCap(pct, who.discountLimitPct)) await approvals.need("sales.discount.above_limit", ref, `A discount over ${who.discountLimitPct}% needs a manager's PIN.`);
    if (cheap) await approvals.need("sales.price.below_min", ref, `${cheap.name} is below its lowest price: needs a manager's PIN.`);
    return { lines, cart };
  }
}
