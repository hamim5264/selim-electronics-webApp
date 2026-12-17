import { Inject, Injectable } from "@nestjs/common";
import { PRE_SHIP, holdsStock, type OrderStatus, type RiskSnapshot } from "@devengine/core/orders";
import { parseOrderMessage, type PasteResult } from "@devengine/core/smartPaste";
import { searchText } from "@devengine/core/stock";
import type { HoldInput, LiveEvent, OrderDone, OrderEditInput, OrderInput, OrderPage, OrderQuery, OrderView, PackInput, RiskQuery, RtoInput, ShipToInput } from "@devengine/contracts/orders";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import { readTimeCursor, timeCursor } from "../../common/cursor.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { nextBranchNumber } from "../../db/doc-number.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { setUsage } from "../../db/usage.js";
import { customerView, WITH_BALANCE } from "../customers/customers.service.js";
import { newToken } from "../khata/messages.service.js";
import { Live } from "../live/live.module.js";
import { findSales, saleView, stockAfter } from "../sales/sale-view.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import type { StockBook } from "../stock/stock-book.js";
import { assertBranches, auditAs, inScope, type Who } from "../tenancy/who.js";
import { heldBy, hold, letGo, openBook, receive } from "./holding.js";
import { notBooking, undoInvoice } from "./invoice.js";
import { BOOKING_MS, editable, findOrders, orderView, parcelOf, readCouriers, type OrderRow } from "./order-view.js";
import { Parcels, lockOrder, note, without } from "./parcels.js";
import { priceOrder, type PricedOrder } from "./pricing.js";
import { Risk } from "./risk.js";

export const TX = { timeout: 30_000 } as const;
const DAY = 86_400_000, DHAKA = 6 * 3_600_000;
const dhakaDay = (d: string) => new Date(`${d}T00:00:00+06:00`);
/** Midnight in Dhaka, today or on the first of this month. */
export const dhakaStart = (now: Date, of: "day" | "month"): Date => {
  const d = new Date(now.getTime() + DHAKA);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), of === "day" ? d.getUTCDate() : 1) - DHAKA);
};
export const ordersThisMonth = (tx: Tx, now: Date) => tx.order.count({ where: { createdAt: { gte: dhakaStart(now, "month") } } });
const wrong = (message: string, reason = "status") => new AppError("validation_failed", message, { reason });
const st = (o: OrderRow) => ({ status: o.status as OrderStatus, holdFrom: o.holdFrom as OrderStatus | null });

/**
 * Online orders, up to the moment a courier takes over (booking.service.ts). Locks are always taken in this order: the
 * order → stock by product id → its invoice → a document number, so nothing can deadlock with the till.
 */
@Injectable()
export class OrdersService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(Risk) private readonly risks: Risk, @Inject(Parcels) private readonly parcels: Parcels, @Inject(Live) private readonly live: Live) {}

  // ── reading ───────────────────────────────────────────────────────────────────────────
  list(who: Who, q: OrderQuery): Promise<OrderPage> {
    const and: object[] = [inScope(who)];
    if (q.status) and.push({ status: q.status });
    if (q.source) and.push({ source: q.source });
    if (q.risk) and.push({ riskLevel: q.risk });
    if (q.courier) and.push({ shipments: { some: { courier: q.courier, status: { notIn: ["failed", "cancelled"] } } } });
    if (q.customerId) and.push({ customerId: q.customerId });
    if (q.from) and.push({ createdAt: { gte: dhakaDay(q.from) } });
    if (q.to) and.push({ createdAt: { lt: new Date(dhakaDay(q.to).getTime() + DAY) } });
    const text = searchText(q.q ?? "");
    if (text) and.push({ OR: [{ AND: text.split(" ").map((w) => ({ searchText: { contains: w } })) }, { shipments: { some: { OR: [{ consignmentId: { equals: q.q!, mode: "insensitive" } }, { trackingCode: { equals: q.q!, mode: "insensitive" } }] } } }] });
    return this.db.run(async (tx) => {
      const after = q.cursor ? readTimeCursor(q.cursor) : null;
      const rows = await findOrders(tx, { AND: after ? [...and, { OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }] }] : and }, q.limit + 1);
      const last = rows[q.limit - 1];
      const now = new Date();
      let summary: OrderPage["summary"] = null;
      if (!q.cursor) {
        const by = await tx.order.groupBy({ by: ["status"], where: inScope(who), _count: true });
        const road = await tx.order.aggregate({ where: { ...inScope(who), status: "shipped" }, _sum: { codAmount: true } });
        summary = { counts: Object.fromEntries(by.map((b) => [b.status, b._count])), newToday: await tx.order.count({ where: { ...inScope(who), createdAt: { gte: dhakaStart(now, "day") } } }), onRoadCod: Number(road._sum.codAmount ?? 0), month: await ordersThisMonth(tx, now) };
      }
      return { items: await this.views(tx, rows.slice(0, q.limit)), nextCursor: rows.length > q.limit ? timeCursor(last.createdAt, last.id) : null, summary };
    });
  }

  get(who: Who, id: string): Promise<OrderView> {
    return this.db.run((tx) => this.one(tx, who, id));
  }

  risk(who: Who, q: RiskQuery): Promise<RiskSnapshot> {
    return this.db.run(async (tx) => this.risks.of(tx, q.phone, { network: (await readSettings(tx, who.tenantId)).orders.value.orders.networkSharing, except: q.except }));
  }

  /** A message from Facebook or WhatsApp → what the form can fill in. */
  parse(text: string): Promise<PasteResult> {
    return this.db.run(async (tx) => {
      const products = await tx.product.findMany({ where: { archivedAt: null, kind: { not: "variant_parent" } }, select: { id: true, kind: true, nameEn: true, nameBn: true, sku: true, parent: { select: { nameEn: true } }, attributes: true }, take: 20_000 });
      return parseOrderMessage(text, products.map((p) => ({ id: p.id, kind: p.kind, nameEn: p.parent && p.attributes && !p.nameEn.includes(p.parent.nameEn) ? `${p.parent.nameEn} ${Object.values(p.attributes as Record<string, string>).join(" ")}` : p.nameEn, nameBn: p.nameBn ?? undefined, sku: p.sku })));
    });
  }

  // ── taking an order ───────────────────────────────────────────────────────────────────
  async create(who: Who, i: OrderInput): Promise<OrderDone> {
    let isNew = false;
    const done = await this.db.run(async (tx): Promise<OrderDone> => {
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`order:${i.id}`}, 0))::text`;
      const [again] = await findOrders(tx, { id: i.id }, 1);
      if (again) return this.done(tx, who, again.id, null);
      isNew = true;
      const now = new Date();
      await this.withinPlan(tx, who, now);
      const settings = await readSettings(tx, who.tenantId), s = settings.orders.value.orders;
      const branchId = await this.branch(tx, who, i.branchId ?? s.branchId);
      const customerId = await this.customer(tx, who, i.shipTo, i.customerId);
      const p = await priceOrder(tx, who, i, { shipTo: i.shipTo, branchId, customerId, settings });
      const risk = who.has("delivery.cod_risk") ? await this.risks.of(tx, i.shipTo.phone, { network: s.networkSharing, now }) : null;
      const held = s.autoHoldHigh && risk?.level === "high";
      const status = held ? "on_hold" : i.confirm ? "confirmed" : "new";
      const book = status === "confirmed" ? await openBook(tx, who, branchId, p.lines.flatMap((l) => l.stock)) : null;
      if (book) hold(book, branchId, p.lines.flatMap((l) => l.stock), settings);
      await book?.close();
      const orderNo = await nextBranchNumber(tx, who.tenantId, "order", branchId, now);
      await tx.order.create({
        data: {
          id: i.id, tenantId: who.tenantId, orderNo, source: i.source, customerId, branchId, ...this.columns(i, p, orderNo), status, holdFrom: held ? "new" : null, tags: advanceTag([...new Set(i.tags)], p, settings),
          risk: (risk ?? undefined) as JsonInput | undefined, riskLevel: risk?.level ?? null, trackToken: newToken(), byId: who.userId, byName: who.name,
        },
      });
      await this.saveLines(tx, who, i.id, p);
      await note(tx, who, i, { from: null, to: "new" });
      if (held) await note(tx, who, i, { from: "new", to: "on_hold", note: "Held automatically: high COD risk" });
      else if (i.confirm) await note(tx, who, i, { from: "new", to: "confirmed" });
      await setUsage(tx, who.tenantId, "limit.orders_month", await ordersThisMonth(tx, now));
      await auditAs(tx, who, "order.create", `order:${i.id}`, { orderNo, source: i.source, total: p.total, risk: risk?.level ?? null });
      return this.done(tx, who, i.id, book, { customer: true });
    }, TX);
    if (isNew) this.tell(who.tenantId, "order.created", done.order);
    return done;
  }

  /** Items, address and money can change until the order is packed. */
  edit(who: Who, id: string, i: OrderEditInput): Promise<OrderDone> {
    return this.change(who, id, async (tx, o, now) => {
      if (o.updatedAt.toISOString() !== new Date(i.seen).toISOString()) throw new AppError("version_conflict", "Somebody else changed this order. Open it again.");
      if (!editable(o)) throw wrong("Items can't change once the order is packed.");
      const settings = await readSettings(tx, who.tenantId);
      const phone = i.shipTo.phone !== o.phone;
      const customerId = phone ? await this.customer(tx, who, i.shipTo, null) : o.customerId;
      const p = await priceOrder(tx, who, i, { shipTo: i.shipTo, branchId: o.branchId, customerId, settings, agreed: { prices: new Map(o.lines.map((l) => [l.productId, Number(l.unitPrice)])), discount: Number(o.discount) } });
      const before = heldBy(o.lines), after = p.lines.flatMap((l) => l.stock);
      const book = holdsStock(st(o)) ? await openBook(tx, who, o.branchId, [...before, ...after]) : null;
      if (book) {
        letGo(book, o.branchId, before);
        hold(book, o.branchId, after, settings);
        await book.close();
      }
      const risk = phone && who.has("delivery.cod_risk") ? await this.risks.of(tx, i.shipTo.phone, { network: settings.orders.value.orders.networkSharing, except: id, now }) : null;
      await tx.order.update({ where: { id }, data: { customerId, ...this.columns(i, p, o.orderNo), tags: advanceTag(o.tags, p, settings), ...(risk ? { risk: risk as unknown as JsonInput, riskLevel: risk.level } : {}) } });
      await tx.orderLine.deleteMany({ where: { orderId: id } });
      await this.saveLines(tx, who, id, p);
      await auditAs(tx, who, "order.edit", `order:${id}`, { orderNo: o.orderNo, totalFrom: Number(o.total), totalTo: p.total });
      return book;
    });
  }

  // ── workflow ──────────────────────────────────────────────────────────────────────────
  confirm(who: Who, id: string): Promise<OrderDone> {
    return this.change(who, id, async (tx, o) => {
      if (o.status === "confirmed") return null; // pressed twice
      if (o.status !== "new") throw wrong(o.status === "on_hold" ? "Release the hold first." : "Only a new order can be confirmed.");
      const stock = heldBy(o.lines), book = await openBook(tx, who, o.branchId, stock);
      hold(book, o.branchId, stock, await readSettings(tx, who.tenantId));
      await book.close();
      await this.set(tx, who, o, "confirmed");
      return book;
    });
  }

  /** Serial numbers are picked now; from here nobody else can sell or move them. */
  pack(who: Who, id: string, i: PackInput): Promise<OrderDone> {
    return this.change(who, id, async (tx, o) => {
      if (o.status === "packed") return null;
      if (o.status !== "confirmed") throw wrong("Confirm the order before packing.");
      const book = await openBook(tx, who, o.branchId, heldBy(o.lines));
      for (const l of o.lines) {
        if (!book.has(l.productId) || book.product(l.productId).tracking !== "serial") continue;
        const ids = i.serials[String(l.pos)] ?? [], qty = Number(l.qty);
        if (ids.length !== qty || new Set(ids).size !== qty) throw new AppError("validation_failed", `Pick ${qty} serial number${qty === 1 ? "" : "s"} for ${l.name}.`, [{ path: `serials.${l.pos}`, message: "count" }]);
        await book.setSerials(l.productId, ids, { status: "in_stock", branchId: o.branchId }, { status: "picked" });
        const nos = new Map((await tx.serial.findMany({ where: { id: { in: ids } }, select: { id: true, serial: true } })).map((s) => [s.id, s.serial]));
        await tx.orderLine.updateMany({ where: { orderId: id, pos: l.pos }, data: { serialIds: ids, serialNos: ids.map((x) => nos.get(x)!) } });
      }
      await this.set(tx, who, o, "packed");
      return null;
    });
  }

  /** An order on hold keeps the stock it was promised. */
  hold(who: Who, id: string, i: HoldInput): Promise<OrderDone> {
    return this.change(who, id, async (tx, o) => {
      if (!["new", "confirmed", "packed"].includes(o.status)) throw wrong("Only an order that hasn't shipped can be held.");
      await this.set(tx, who, o, "on_hold", i.note, { holdFrom: o.status });
      return null;
    });
  }
  release(who: Who, id: string): Promise<OrderDone> {
    return this.change(who, id, async (tx, o) => {
      if (o.status !== "on_hold") throw wrong("This order isn't on hold.");
      if (o.tags.includes("check_payment")) throw wrong("Check the payment first: confirm or refuse it.");
      await this.set(tx, who, o, o.holdFrom as OrderStatus, "Hold released", { holdFrom: null });
      return null;
    });
  }

  /** `only`: nothing happens when the order is in another status by now. */
  cancel(who: Who, id: string, reason: string, only?: OrderStatus): Promise<OrderDone> {
    return this.change(who, id, async (tx, o, now) => {
      if (only && o.status !== only) throw wrong("The order moved on.");
      if (!PRE_SHIP.includes(o.status as OrderStatus)) throw wrong("A shipped order can't be cancelled: cancel the courier booking, or wait for the parcel to come back.");
      const stock = holdsStock(st(o)) ? heldBy(o.lines) : [];
      const book = stock.length ? await openBook(tx, who, o.branchId, stock) : null;
      if (book) {
        letGo(book, o.branchId, stock);
        for (const l of o.lines) {
          if (!l.serialIds.length) continue;
          await book.setSerials(l.productId, l.serialIds, { status: "picked" }, { status: "in_stock" });
          await tx.orderLine.updateMany({ where: { orderId: id, pos: l.pos }, data: { serialIds: [], serialNos: [] } });
        }
        await book.close();
      }
      await undoInvoice(tx, who, o, "cancelled", now);
      // Somebody who never paid did not refuse a parcel: it says nothing about them.
      const counted = o.status === "pending_payment" ? false : await this.parcels.count(tx, who, o, "cancelled");
      await tx.promotionRedemption.updateMany({ where: { orderId: id, releasedAt: null }, data: { releasedAt: now } });
      await this.set(tx, who, o, "cancelled", reason, { cancelReason: reason, holdFrom: null, payUntil: null, endedAt: now, riskCounted: counted });
      return book;
    });
  }

  comment(who: Who, id: string, text: string): Promise<OrderDone> {
    return this.change(who, id, async (tx, o) => {
      await tx.orderEvent.create({ data: { id: newId(), tenantId: who.tenantId, orderId: o.id, kind: "comment", note: text, byName: who.name } });
      return null;
    }, { whileBooking: true });
  }

  /** An online payment came too late or twice (tag `refund_due`) and the shop sent it back from its own gateway account. */
  refunded(who: Who, id: string, text: string): Promise<OrderDone> {
    return this.change(who, id, async (tx, o) => {
      if (!o.tags.includes("refund_due")) throw wrong("There is no payment to give back on this order.");
      await tx.order.update({ where: { id }, data: { tags: o.tags.filter((t) => t !== "refund_due") } });
      await tx.orderEvent.create({ data: { id: newId(), tenantId: who.tenantId, orderId: o.id, kind: "comment", note: `Payment given back: ${text}`, byName: who.name } });
      await auditAs(tx, who, "order.refunded", `order:${id}`, { orderNo: o.orderNo });
      return null;
    }, { whileBooking: true });
  }

  /** The returned parcel is back and opened. A prepaid order's goods are credited; the shop pays the customer back itself. */
  receiveReturn(who: Who, id: string, i: RtoInput): Promise<OrderDone> {
    return this.change(who, id, async (tx, o, now) => {
      const s = parcelOf(o);
      if (o.status !== "returned" || !s) throw wrong("Only a returned order can be received.");
      if (s.rtoReceivedAt) throw wrong("This return was already received.");
      const book = await openBook(tx, who, o.branchId, heldBy(o.lines));
      await receive(tx, book, o, i.lines);
      await book.close();
      await tx.shipment.update({ where: { id: s.id }, data: { rtoReceivedAt: now } });
      const n = (k: "good" | "damaged") => i.lines.reduce((x, l) => x + l[k], 0);
      await tx.order.update({ where: { id }, data: { updatedAt: now } });
      await note(tx, who, o, { from: "returned", to: "returned", note: `Received: ${n("good")} good, ${n("damaged")} damaged` });
      await undoInvoice(tx, who, o, "returned", now);
      await auditAs(tx, who, "order.return_receive", `order:${id}`, { orderNo: o.orderNo, good: n("good"), damaged: n("damaged") });
      return book;
    });
  }

  /** Job: orders nobody confirmed within the days the shop chose. */
  async autoCancel(who: Who, now = new Date()): Promise<number> {
    const stale = await this.db.runAs(who.tenantId, async (tx) => {
      const days = (await readSettings(tx, who.tenantId)).orders.value.orders.autoCancelDays;
      return days > 0 ? { days, ids: await tx.order.findMany({ where: { status: "new", createdAt: { lt: new Date(now.getTime() - days * DAY) } }, select: { id: true }, orderBy: { id: "asc" }, take: 500 }) } : null;
    });
    let n = 0;
    for (const { id } of stale?.ids ?? []) {
      try {
        await this.cancel(who, id, `Not confirmed within ${stale!.days} days`);
        n++;
      } catch (e) {
        if (!(e instanceof AppError)) throw e; // confirmed by somebody a moment ago
      }
    }
    return n;
  }

  // ── shared steps ──────────────────────────────────────────────────────────────────────
  async change(who: Who, id: string, f: (tx: Tx, o: OrderRow, now: Date) => Promise<StockBook | null>, opts: { whileBooking?: boolean } = {}): Promise<OrderDone> {
    const done = await this.db.runAs(who.tenantId, async (tx) => {
      const o = await lockOrder(tx, who, id), now = new Date();
      if (!opts.whileBooking) notBooking(o, now, BOOKING_MS);
      return this.done(tx, who, id, await f(tx, o, now));
    }, TX);
    this.tell(who.tenantId, "order.updated", done.order);
    return done;
  }

  /** The order after a change, with the stock it touched and its invoice. */
  async done(tx: Tx, who: Who, id: string, book: StockBook | null, more: { customer?: boolean } = {}): Promise<OrderDone> {
    const order = await this.one(tx, who, id);
    const c = more.customer && order.customerId && who.can("customers.view") ? await tx.customer.findFirst({ where: { id: order.customerId }, include: WITH_BALANCE }) : undefined;
    const [sale] = order.saleId ? await findSales(tx, { id: order.saleId }, 1) : [];
    return { order, stock: await stockAfter(tx, who, book?.changed() ?? [], order.branchId), ...(c ? { customer: customerView(c) } : {}), ...(sale ? { sale: saleView(who, sale) } : {}) };
  }

  tell(tenantId: string, type: "order.created" | "order.updated", o: Pick<OrderView, "id" | "branchId">): void {
    this.live.tell(tenantId, { type, id: o.id, branchId: o.branchId });
  }

  private async one(tx: Tx, who: Who, id: string): Promise<OrderView> {
    const [o] = await findOrders(tx, { id, ...inScope(who) }, 1);
    if (!o) throw new AppError("not_found", "Order not found.");
    return (await this.views(tx, [o]))[0];
  }
  private async views(tx: Tx, rows: OrderRow[]): Promise<OrderView[]> {
    const couriers = await readCouriers(tx), connected = new Set((await tx.courierAccount.findMany({ select: { courier: true } })).map((a) => a.courier));
    return rows.map((o) => orderView(o, couriers, connected));
  }

  async set(tx: Tx, who: Who, o: OrderRow, to: OrderStatus, why?: string, more: object = {}): Promise<void> {
    await tx.order.update({ where: { id: o.id }, data: { status: to, ...more } });
    await note(tx, who, o, { from: o.status, to, note: why });
    await auditAs(tx, who, `order.${to}`, `order:${o.id}`, { orderNo: o.orderNo, from: o.status });
  }

  columns(i: { shipTo: ShipToInput; weightKg: number; notes?: string }, p: PricedOrder, orderNo: string) {
    const t = i.shipTo;
    return {
      name: t.name, phone: t.phone, division: t.division, district: t.district, upazila: t.upazila, area: t.area ?? null, line: t.line, subtotal: BigInt(p.subtotal), discount: BigInt(p.discount), vatTotal: BigInt(p.vatTotal), sdTotal: BigInt(p.sdTotal), rounding: BigInt(p.rounding),
      deliveryCharge: BigInt(p.deliveryCharge), total: BigInt(p.total), weightKg: i.weightKg, advance: BigInt(p.payment.advance), codAmount: BigInt(p.payment.codAmount), payMethod: p.payment.method ?? null, trxId: p.payment.trxId ?? null, notes: i.notes ?? null,
      searchText: searchText(orderNo, t.name, t.phone, t.upazila, t.district),
    };
  }
  async saveLines(tx: Tx, who: Who, orderId: string, p: PricedOrder): Promise<void> {
    await tx.orderLine.createMany({
      data: p.lines.map(({ unitPrice, cartDiscount, vatAmount, sdAmount, total, stock, ...l }, pos) => ({ ...l, tenantId: who.tenantId, orderId, pos, unitPrice: BigInt(unitPrice), cartDiscount: BigInt(cartDiscount), vatAmount: BigInt(vatAmount), sdAmount: BigInt(sdAmount), total: BigInt(total), stock: stock as JsonInput })),
    });
  }

  /** Orders of one shop are counted one after the other, so two can't both be the last one the plan allows. */
  async withinPlan(tx: Tx, who: Who, now: Date): Promise<void> {
    await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`orders-month:${who.tenantId}`}, 0))::text`;
    const max = who.max("limit.orders_month");
    if (max === undefined || who.overage) return;
    const used = await ordersThisMonth(tx, now);
    if (used >= max) throw new AppError("limit_reached", `This month's ${max} online orders are used: upgrade to take more.`, { limit: "limit.orders_month", used, max });
  }

  /** Where the order is packed: what was asked, the shop's usual branch, or the first one this person works at. */
  private async branch(tx: Tx, who: Who, id: string | null): Promise<string> {
    if (id) {
      await assertBranches(tx, who, [id], { anyScope: true });
      if (!who.branchIds || who.branchIds.includes(id)) return id;
    }
    const first = await tx.branch.findFirst({ where: { archivedAt: null, ...(who.branchIds ? { id: { in: who.branchIds } } : {}) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
    if (!first) throw new AppError("not_found", "Branch not found.");
    return first.id;
  }

  async customer(tx: Tx, who: Who, to: ShipToInput, id: string | null): Promise<string> {
    if (id) {
      if (!(await tx.customer.count({ where: { id } }))) throw new AppError("not_found", "Customer not found.");
      return id;
    }
    const phone = `+88${to.phone}`;
    const had = await tx.customer.findFirst({ where: { phone }, select: { id: true, archivedAt: true } });
    if (had) {
      if (had.archivedAt) await tx.customer.update({ where: { id: had.id }, data: { archivedAt: null } });
      return had.id;
    }
    // Two orders from a new customer at the same moment: whoever is second finds the first one's.
    const { count } = await tx.customer.createMany({ data: [{ id: newId(), tenantId: who.tenantId, nameEn: to.name, phone, searchText: searchText(to.name, phone) }], skipDuplicates: true });
    const c = await tx.customer.findFirstOrThrow({ where: { phone }, select: { id: true } });
    if (count) {
      await tx.customerAddress.create({ data: { id: newId(), tenantId: who.tenantId, customerId: c.id, label: "Delivery", line: to.line.slice(0, 300), area: to.upazila || null, district: to.district } });
      await auditAs(tx, who, "customer.create", `customer:${c.id}`, { from: "order" });
    }
    return c.id;
  }
}

function advanceTag(tags: string[], p: PricedOrder, settings: ShopSettingsView): string[] {
  const above = settings.orders.value.orders.advanceAbove, rest = without(tags, "needs_advance");
  return above !== null && p.payment.codAmount > above && p.payment.advance === 0 ? [...rest, "needs_advance"] : rest;
}
