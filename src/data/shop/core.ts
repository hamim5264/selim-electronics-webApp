// Shop transactions (pure). Each takes the current ShopDb and returns the next one, or throws ShopError.
// They are the browser mock of the phase-H Postgres functions: rpc_complete_sale, rpc_return_sale,
// rpc_receive_grn, rpc_send_transfer, rpc_receive_transfer, rpc_post_count (docs/phase-C §6).
import { ShopError, audit, branchCode, fail, nextNo, uid, type Ctx } from "./base";
import { postKhata, postSupplier } from "./ledger";
import { addStoreCredit, cardProblem, postCard, postPoints, pointsFor, pointsToEarn } from "./money";
import { computeCart, discountAmount, landedPerUnit, roundHalfUp, weightedAvgCost, type Discount } from "./posMath";
import { evaluatePromotions, type PromoResult } from "./promotions";
import { allocateFefo, avgCost, batchesFor, batchState, levelKey, onHand, reservedQty, round3, sellable } from "./stock";
import type {
  Adjustment, Batch, CartLine, Customer, Grn, GrnLine, HeldSale, MovementReason, Product, PurchaseOrder, RefType, RefundMethod, Sale, SaleLine,
  SalePayment, SaleReturn, Serial, ShopDb, StockCount, StockMovement, Supplier, SupplierReturn, Tender, Transfer,
} from "./types";

export { ShopError, fail, uid, nextNo, branchCode, type Ctx, type ShopErrorCode } from "./base";

/** Copy the parts a transaction changes, so updates stay immutable without deep clones. */
function draft(db: ShopDb): ShopDb {
  return { ...db, levels: { ...db.levels }, movements: [...db.movements], serials: [...db.serials], batches: [...db.batches], seq: { ...db.seq } };
}

/** Append a movement and keep the cached level (on-hand and weighted average cost) in step. */
export function move(d: ShopDb, m: Omit<StockMovement, "id">): StockMovement {
  const mv: StockMovement = { ...m, id: uid("mv"), qty: round3(m.qty) };
  d.movements.push(mv);
  const k = levelKey(m.productId, m.branchId);
  const cur = d.levels[k] ?? { onHand: 0, avgCost: m.unitCost };
  const inbound = mv.qty > 0 && ["opening", "grn", "transfer_in", "found", "return", "count", "correction", "void"].includes(mv.reason);
  d.levels[k] = { onHand: round3(cur.onHand + mv.qty), avgCost: inbound && m.unitCost > 0 ? weightedAvgCost(cur.onHand, cur.avgCost, mv.qty, m.unitCost) : cur.avgCost };
  return mv;
}

const product = (d: ShopDb, id: string) => d.products.find(p => p.id === id) ?? fail("not_found", "Product not found");
export const displayName = (p: Product, parent?: Product) => (parent && p.attributes ? `${parent.nameEn} (${Object.values(p.attributes).join(" / ")})` : p.nameEn);

// ── sale ────────────────────────────────────────────────────────────────────────
/**
 * What the shop's plan switches on for this sale (phase D). The server derives it from the entitlements;
 * the browser passes it from useEntitlement(). Everything is off when omitted (seeds, phase C tests).
 */
export type SaleFeatures = {
  promotions?: boolean; coupons?: boolean; groups?: boolean; loyalty?: boolean; giftCards?: boolean; creditLimits?: boolean;
  /** pos.register_sessions: a sale needs an open register session */ requireSession?: boolean;
};
export type SaleInput = {
  idempotencyKey: string; branchId: string; registerId: string; cashierId: string; customerId?: string | null;
  lines: CartLine[]; cartDiscount?: Discount; payments: SalePayment[];
  /** set when a manager PIN approved a below-floor price, a big discount, a credit-limit overrun or an out-of-window return */
  approvedBy?: string | null; discountCapPct?: number; note?: string; exchangeOf?: string | null;
  sessionId?: string | null; couponCode?: string | null; features?: SaleFeatures;
};
const NEEDS_TRX: Tender[] = ["bkash", "nagad", "rocket", "upay", "card", "bangla_qr"];

export type PromoCtx = { now: Date; customerId?: string | null; coupon?: string | null; features?: SaleFeatures; channel?: "pos" | "online" };
/** Run the promotions engine over a cart (null when no promotion feature is on). */
export function evaluateCart(db: ShopDb, lines: CartLine[], pc?: PromoCtx): PromoResult | null {
  const f = pc?.features ?? {};
  if (!pc || (!f.promotions && !f.coupons && !f.groups)) return null;
  const cust = pc.customerId ? db.customers.find(c => c.id === pc.customerId) : undefined;
  const group = cust?.groupId ? db.customerGroups.find(g => g.id === cust.groupId) ?? null : null;
  return evaluatePromotions({
    lines: lines.map(l => {
      const p = db.products.find(x => x.id === l.productId);
      const parent = p?.parentId ? db.products.find(x => x.id === p.parentId) : undefined;
      const gross = roundHalfUp(l.unitPrice * l.qty);
      return { productId: l.productId, parentId: p?.parentId ?? null, categoryId: p?.categoryId ?? parent?.categoryId ?? null, brandId: p?.brandId ?? parent?.brandId ?? null, qty: l.qty, unitPrice: l.unitPrice, net: gross - discountAmount(l.discount, gross), minPrice: p?.minPrice };
    }),
    promotions: db.promotions, redemptions: db.promoRedemptions, now: pc.now, channel: pc.channel ?? "pos", customerId: pc.customerId ?? null, group,
    coupon: pc.coupon ?? null, enabled: { rules: !!f.promotions, coupons: !!f.coupons, groups: !!f.groups },
  });
}

/** Price the cart exactly as completeSale will (the POS shows this). Pass `promo` to apply promotions. */
export function priceCart(db: ShopDb, lines: CartLine[], cartDiscount?: Discount, promo?: PromoCtx) {
  const pr = evaluateCart(db, lines, promo);
  const items = lines.map((l, i) => {
    const p = db.products.find(x => x.id === l.productId);
    return { unitPrice: l.unitPrice, qty: l.qty, discount: l.discount, promoDiscount: pr?.perLine[i] ?? 0, vatRate: p?.vatRate ?? 0, sdRate: p?.sdRate ?? 0, priceIncludesVat: p?.priceIncludesVat ?? true };
  });
  return { ...computeCart(items, cartDiscount, { rounding: db.settings.rounding, step: db.settings.roundingStep ?? 1 }), promos: pr?.applied ?? [], coupon: pr?.coupon ?? null };
}

/** Discount % over the line's gross: used for the cashier cap. */
export function effectiveDiscountPct(lines: CartLine[], cartDiscount?: Discount) {
  const gross = lines.reduce((s, l) => s + roundHalfUp(l.unitPrice * l.qty), 0);
  if (!gross) return 0;
  const lineD = lines.reduce((s, l) => s + discountAmount(l.discount, roundHalfUp(l.unitPrice * l.qty)), 0);
  const cartD = discountAmount(cartDiscount, gross - lineD);
  return ((lineD + cartD) / gross) * 100;
}

/** Lines whose price is under the product's floor (min price, or cost) and so need a manager PIN. */
export function belowFloor(db: ShopDb, lines: CartLine[], branchId: string) {
  return lines.filter(l => {
    const p = db.products.find(x => x.id === l.productId);
    if (!p) return false;
    const unitNet = l.unitPrice - discountAmount(l.discount, roundHalfUp(l.unitPrice * l.qty)) / Math.max(l.qty, 0.001);
    const floor = Math.max(p.minPrice ?? 0, p.kind === "service" ? 0 : avgCost(db, p.id, branchId, p.cost));
    return unitNet < floor;
  });
}

export function completeSaleTx(db: ShopDb, input: SaleInput, ctx: Ctx): { db: ShopDb; sale: Sale } {
  const existing = db.sales.find(s => s.idempotencyKey === input.idempotencyKey);
  if (existing) return { db, sale: existing }; // retry with the same key returns the same sale (§5.2)
  if (!input.lines.length) fail("empty", "The cart is empty");
  const d = draft(db);
  const { branchId } = input;
  const f = input.features ?? {};
  const sessionId = input.sessionId ?? null;
  if (sessionId) {
    const ses = d.sessions.find(x => x.id === sessionId);
    if (!ses || ses.status !== "open" || ses.registerId !== input.registerId) fail("state", "This register's session is closed: open it again");
  } else if (f.requireSession) fail("state", "Open the register (count the float) before selling");
  const cap = input.discountCapPct ?? d.settings.cashierDiscountCapPct;
  if (!input.approvedBy && effectiveDiscountPct(input.lines, input.cartDiscount) > cap + 1e-9) fail("approval", `Discount over ${cap}% needs a manager PIN`);
  if (!input.approvedBy && belowFloor(d, input.lines, branchId).length) fail("approval", "Price below the minimum needs a manager PIN");

  // stock: aggregate by product (the same product can be on two lines)
  const need = new Map<string, number>();
  const addNeed = (id: string, q: number) => need.set(id, round3((need.get(id) ?? 0) + q));
  for (const l of input.lines) {
    const p = product(d, l.productId);
    if (p.archivedAt) fail("invalid", `${p.nameEn} is archived`);
    if (p.kind === "variant_parent") fail("invalid", `Pick a size or colour for ${p.nameEn}`);
    if (!(l.qty > 0)) fail("invalid", "Quantity must be more than 0");
    if (p.kind === "bundle") (p.bundleItems ?? []).forEach(bi => addNeed(bi.productId, bi.qty * l.qty));
    else if (p.trackStock && p.kind !== "service") addNeed(p.id, l.qty);
    if (p.tracking === "serial") {
      const ids = l.serialIds ?? [];
      if (ids.length !== l.qty) fail("serial", `Pick ${l.qty} serial number${l.qty === 1 ? "" : "s"} for ${p.nameEn}`);
      ids.forEach(id => {
        const s = d.serials.find(x => x.id === id);
        if (!s || s.productId !== p.id || s.branchId !== branchId || s.status !== "in_stock") fail("serial", `Serial ${s?.serial ?? id} is not in stock here`);
      });
      if (new Set(ids).size !== ids.length) fail("serial", "The same serial is on the cart twice");
    }
  }
  const allSerials = input.lines.flatMap(l => l.serialIds ?? []);
  if (new Set(allSerials).size !== allSerials.length) fail("serial", "The same serial is on the cart twice");
  need.forEach((q, id) => {
    const p = product(d, id);
    if (p.tracking === "batch") {
      const { shortfall } = allocateFefo(d, id, branchId, q, ctx.now);
      if (shortfall > 0) fail("batch", `Only ${round3(q - shortfall)} of ${p.nameEn} in unexpired batches`);
    } else if (!d.settings.allowNegativeStock && p.tracking !== "serial" && onHand(d, id, branchId) - reservedQty(d, id, branchId) < q) {
      const free = round3(onHand(d, id, branchId) - reservedQty(d, id, branchId));
      fail("stock", free < onHand(d, id, branchId) ? `Only ${free} ${p.nameEn} free: the rest is reserved for online orders` : `Only ${free} ${p.nameEn} in stock`);
    }
  });

  // money
  const priced = priceCart(d, input.lines, input.cartDiscount, { now: ctx.now, customerId: input.customerId, coupon: input.couponCode, features: f });
  if (input.couponCode && !priced.coupon?.valid) fail("invalid", `Coupon ${input.couponCode}: ${priced.coupon?.reason ?? "not valid"}`);
  const paid = input.payments.reduce((s, p) => s + p.amount, 0);
  if (input.payments.some(p => p.amount <= 0)) fail("payment", "Each payment needs an amount");
  if (paid < priced.total) fail("payment", "The payments don't cover the total");
  const cash = input.payments.filter(p => p.method === "cash").reduce((s, p) => s + p.amount, 0);
  if (paid - priced.total > cash) fail("payment", "Only cash can be more than the amount due");
  for (const p of input.payments) if (NEEDS_TRX.includes(p.method) && !p.trxId?.trim()) fail("trx", `Enter the TrxID or last 4 digits for ${p.method}`);
  const khata = input.payments.filter(p => p.method === "khata").reduce((s, p) => s + p.amount, 0);
  if (khata && !input.customerId) fail("customer", "Credit (khata) needs a customer");
  const cust = input.customerId ? d.customers.find(c => c.id === input.customerId) ?? fail("customer", "Customer not found") : null;
  if (khata && f.creditLimits && cust?.creditLimit != null && cust.due + khata > cust.creditLimit && !input.approvedBy) {
    fail("approval", `Over ${cust.nameEn}'s credit limit of ৳${(cust.creditLimit / 100).toLocaleString("en-IN")}: needs a manager PIN`);
  }
  // gift cards: each card covers at most its balance
  const cardUse = new Map<string, number>();
  for (const p of input.payments.filter(x => x.method === "gift_card")) {
    if (!f.giftCards) fail("payment", "Gift cards aren't on your plan");
    const card = d.giftCards.find(g => g.id === p.giftCardId);
    const why = cardProblem(card, ctx.now);
    if (why) fail("payment", why);
    cardUse.set(card!.id, (cardUse.get(card!.id) ?? 0) + p.amount);
    if (cardUse.get(card!.id)! > card!.balance) fail("payment", `Card ${card!.code} has only ৳${(card!.balance / 100).toLocaleString("en-IN")}`);
  }
  // loyalty points as a tender
  const loyaltyPaid = input.payments.filter(p => p.method === "loyalty").reduce((s, p) => s + p.amount, 0);
  let pointsUsed = 0;
  if (loyaltyPaid) {
    const cfg = d.settings.loyalty;
    if (!f.loyalty || !cfg.enabled) fail("payment", "Loyalty points aren't switched on");
    if (!cust) fail("customer", "Points need a customer");
    pointsUsed = pointsFor(loyaltyPaid, cfg.redeemValuePerPoint);
    if (pointsUsed < cfg.minRedeem) fail("payment", `Use at least ${cfg.minRedeem} points`);
    if (pointsUsed > cust!.loyaltyPoints) fail("payment", `${cust!.nameEn} has only ${cust!.loyaltyPoints} points`);
  }

  const saleId = uid("sale");
  const lines: SaleLine[] = input.lines.map((l, i) => {
    const p = product(d, l.productId);
    const parent = p.parentId ? d.products.find(x => x.id === p.parentId) : undefined;
    const r = priced.lines[i];
    const line: SaleLine = {
      productId: p.id, nameSnapshot: displayName(p, parent), qty: l.qty, unitId: p.unitId, unitPrice: l.unitPrice,
      discount: r.lineDiscount, cartDiscount: r.cartDiscount, vatRate: p.vatRate, vatAmount: r.vat, sdAmount: r.sd, total: r.total,
      costSnapshot: p.kind === "service" ? 0 : avgCost(d, p.id, branchId, p.cost), priceListId: l.priceListId ?? null,
      categoryId: p.categoryId ?? parent?.categoryId ?? null, brandId: p.brandId ?? parent?.brandId ?? null,
    };
    if (r.promoDiscount) line.promoDiscount = r.promoDiscount;
    const base = { branchId, reason: "sale" as MovementReason, refType: "sale" as RefType, refId: saleId, at: ctx.now.toISOString(), by: ctx.by };
    if (p.kind === "bundle") {
      (p.bundleItems ?? []).forEach(bi => {
        const c = product(d, bi.productId);
        if (c.tracking === "batch") allocateFefo(d, c.id, branchId, bi.qty * l.qty, ctx.now).allocations.forEach(a => move(d, { ...base, productId: c.id, qty: -a.qty, batchId: a.batchId, unitCost: avgCost(d, c.id, branchId, c.cost) }));
        else if (c.trackStock) move(d, { ...base, productId: c.id, qty: -bi.qty * l.qty, unitCost: avgCost(d, c.id, branchId, c.cost) });
      });
    } else if (p.tracking === "batch") {
      const alloc = allocateFefo(d, p.id, branchId, l.qty, ctx.now).allocations;
      line.batchAllocations = alloc.map(a => ({ batchId: a.batchId, qty: a.qty }));
      alloc.forEach(a => move(d, { ...base, productId: p.id, qty: -a.qty, batchId: a.batchId, unitCost: line.costSnapshot }));
    } else if (p.trackStock && p.kind !== "service") {
      line.serialIds = l.serialIds;
      move(d, { ...base, productId: p.id, qty: -l.qty, unitCost: line.costSnapshot, serialIds: l.serialIds });
    }
    return line;
  });
  if (allSerials.length) {
    d.serials = d.serials.map(s => {
      if (!allSerials.includes(s.id)) return s;
      const p = d.products.find(x => x.id === s.productId);
      return { ...s, status: "sold", saleId, warrantyUntil: p?.warrantyMonths ? new Date(ctx.now.getFullYear(), ctx.now.getMonth() + p.warrantyMonths, ctx.now.getDate()).toISOString() : null };
    });
  }
  const at = ctx.now.toISOString();
  if (khata) postKhata(d, { customerId: cust!.id, kind: "gave", amount: khata, refType: "sale", refId: saleId, branchId, at, by: ctx.by });
  cardUse.forEach((amount, cardId) => postCard(d, { cardId, kind: "redeem", amount: -amount, saleId, branchId, sessionId, at, by: ctx.by }));
  if (pointsUsed) postPoints(d, { customerId: cust!.id, kind: "redeem", points: -pointsUsed, saleId, at, by: ctx.by });

  // change goes back from the cash tender
  const change = paid - priced.total;
  const payments = input.payments
    .map(p => (p.method === "cash" && change > 0 ? { ...p, tendered: p.amount, change, amount: p.amount - change } : p))
    .map(p => (p.method === "loyalty" ? { ...p, points: pointsFor(p.amount, d.settings.loyalty.redeemValuePerPoint) } : p))
    .filter(p => p.amount > 0 || p.method === "cash");
  const sale: Sale = {
    id: saleId, invoiceNo: nextNo(d, branchId, "sale", ctx.now, branchCode(d, branchId, branchOrder(d))), branchId,
    registerId: input.registerId, cashierId: input.cashierId, customerId: input.customerId ?? null, lines,
    subtotal: priced.subtotal, discountTotal: priced.discountTotal, vatTotal: priced.vatTotal, sdTotal: priced.sdTotal,
    rounding: priced.rounding, total: priced.total, payments, status: "completed", createdAt: ctx.now.toISOString(),
    idempotencyKey: input.idempotencyKey, note: input.note, exchangeOf: input.exchangeOf ?? null, approvedBy: input.approvedBy ?? null,
    sessionId, couponCode: input.couponCode ? priced.coupon?.code ?? null : null, receiptVersion: d.settings.receiptX?.version,
  };
  if (priced.promos.length) {
    sale.promotions = priced.promos;
    d.promoRedemptions = [...d.promoRedemptions, ...priced.promos.filter(x => !x.id.startsWith("group:")).map(x => ({ promotionId: x.id, saleId, customerId: cust?.id ?? null, amount: x.amount, at }))];
  }
  if (cust && f.loyalty && d.settings.loyalty.enabled) {
    const earned = pointsToEarn(d, sale);
    if (earned > 0) postPoints(d, { customerId: cust.id, kind: "earn", points: earned, saleId, at, by: ctx.by });
    sale.loyalty = { earned, redeemed: pointsUsed };
  }
  d.sales = [sale, ...d.sales];
  return { db: d, sale };
}

/** Branch order fixes the BR1/BR2 codes. It is stored on the db by the seed (the tenant owns the list). */
export const branchOrder = (d: ShopDb) => d.branchIds;

// ── void ────────────────────────────────────────────────────────────────────────
export function voidSaleTx(db: ShopDb, saleId: string, reason: string, approvedBy: string, ctx: Ctx, opts: { sessionId?: string | null } = {}): ShopDb {
  const sale = db.sales.find(s => s.id === saleId) ?? fail("not_found", "Sale not found");
  if (sale.status !== "completed") fail("state", "Only a completed sale without returns can be voided");
  if (!approvedBy) fail("approval", "Voiding needs a manager PIN");
  if (reason.trim().length < 5) fail("invalid", "Give a reason");
  const d = draft(db);
  d.movements.filter(m => m.refType === "sale" && m.refId === saleId).forEach(m => move(d, { ...m, qty: -m.qty, reason: "void", refType: "void", at: ctx.now.toISOString(), by: ctx.by }));
  d.serials = d.serials.map(s => (s.saleId === saleId ? { ...s, status: "in_stock", saleId: null, warrantyUntil: null } : s));
  const at = ctx.now.toISOString();
  const khata = sale.payments.filter(p => p.method === "khata").reduce((s, p) => s + p.amount, 0);
  if (khata && sale.customerId) postKhata(d, { customerId: sale.customerId, kind: "got", amount: khata, refType: "void", refId: sale.id, branchId: sale.branchId, note: `Void of ${sale.invoiceNo}`, at, by: ctx.by });
  sale.payments.filter(p => p.method === "gift_card" && p.giftCardId).forEach(p => postCard(d, { cardId: p.giftCardId!, kind: "refund", amount: p.amount, saleId: sale.id, branchId: sale.branchId, at, by: ctx.by, note: "Sale voided" }));
  if (sale.customerId && sale.loyalty) {
    if (sale.loyalty.redeemed) postPoints(d, { customerId: sale.customerId, kind: "refund", points: sale.loyalty.redeemed, saleId: sale.id, at, by: ctx.by, note: "Sale voided" });
    const have = d.customers.find(c => c.id === sale.customerId)?.loyaltyPoints ?? 0;
    const back = Math.min(sale.loyalty.earned, Math.max(0, have));
    if (back) postPoints(d, { customerId: sale.customerId, kind: "reverse", points: -back, saleId: sale.id, at, by: ctx.by, note: "Sale voided" });
  }
  d.promoRedemptions = d.promoRedemptions.filter(r => r.saleId !== sale.id);
  d.sales = d.sales.map(s => (s.id === saleId ? { ...s, status: "void", voidReason: reason, voidedAt: at, approvedBy, voidSessionId: opts.sessionId ?? null } : s));
  audit(d, ctx, "sale.void", sale.invoiceNo, { detail: `৳${(sale.total / 100).toFixed(2)} · ${reason} · approved by ${approvedBy}`, customerId: sale.customerId ?? null });
  return d;
}

// ── returns and exchanges ───────────────────────────────────────────────────────
export type ReturnInput = {
  saleId: string; lines: { index: number; qty: number; restock: boolean; serialIds?: string[] }[];
  refunds: { method: RefundMethod; amount: number }[]; reason: string; approvedBy?: string | null;
  /** register session the cash refund comes out of */ sessionId?: string | null;
};
export function returnable(sale: Sale) {
  return sale.lines.map((l, index) => ({ index, line: l, left: round3(l.qty - (l.returnedQty ?? 0)) }));
}
/** Refund value of `qty` units of a line (its paid total pro rata). */
export const refundFor = (l: SaleLine, qty: number) => roundHalfUp((l.total * qty) / l.qty);

export function returnSaleTx(db: ShopDb, input: ReturnInput, ctx: Ctx): { db: ShopDb; ret: SaleReturn } {
  const sale = db.sales.find(s => s.id === input.saleId) ?? fail("not_found", "Sale not found");
  if (sale.status === "void" || sale.status === "returned") fail("state", "Nothing left to return on this sale");
  const ageDays = (ctx.now.getTime() - new Date(sale.createdAt).getTime()) / 86400000;
  if (ageDays > db.settings.returnWindowDays && !input.approvedBy) fail("window", `Older than ${db.settings.returnWindowDays} days: needs a manager PIN`);
  if (input.reason.trim().length < 3) fail("invalid", "Give a reason");
  const lines = input.lines.filter(l => l.qty > 0);
  if (!lines.length) fail("empty", "Pick at least one item to return");
  const d = draft(db);
  const retId = uid("ret");
  const out: SaleReturn["lines"] = [];
  const updated = sale.lines.map(l => ({ ...l }));
  for (const rl of lines) {
    const sl = updated[rl.index] ?? fail("not_found", "Line not found");
    const left = round3(sl.qty - (sl.returnedQty ?? 0));
    if (rl.qty > left) fail("invalid", `Only ${left} of ${sl.nameSnapshot} can be returned`);
    const p = product(d, sl.productId);
    if (p.tracking === "serial") {
      const ids = rl.serialIds ?? [];
      if (ids.length !== rl.qty || ids.some(id => !(sl.serialIds ?? []).includes(id) || d.serials.find(s => s.id === id)?.status !== "sold")) fail("serial", `Pick which serial${rl.qty === 1 ? "" : "s"} of ${sl.nameSnapshot} came back`);
    }
    const amount = refundFor(sl, rl.qty);
    const base = { branchId: sale.branchId, reason: "return" as MovementReason, refType: "return" as RefType, refId: retId, at: ctx.now.toISOString(), by: ctx.by, unitCost: sl.costSnapshot };
    let alloc: { batchId: string; qty: number }[] | undefined;
    if (rl.restock && p.kind === "bundle") {
      (p.bundleItems ?? []).forEach(bi => { const c = product(d, bi.productId); if (c.trackStock) move(d, { ...base, productId: c.id, qty: bi.qty * rl.qty, unitCost: avgCost(d, c.id, sale.branchId, c.cost) }); });
    } else if (rl.restock && p.tracking === "batch") {
      // goes back to the batches it came from, latest-expiring first
      let left2 = rl.qty;
      alloc = [];
      for (const a of [...(sl.batchAllocations ?? [])].reverse()) {
        if (left2 <= 0) break;
        const take = Math.min(a.qty, left2);
        alloc.push({ batchId: a.batchId, qty: take });
        move(d, { ...base, productId: p.id, qty: take, batchId: a.batchId });
        left2 = round3(left2 - take);
      }
    } else if (rl.restock && p.trackStock && p.kind !== "service") {
      move(d, { ...base, productId: p.id, qty: rl.qty, serialIds: rl.serialIds });
    }
    if (rl.serialIds?.length) d.serials = d.serials.map(s => (rl.serialIds!.includes(s.id) ? { ...s, status: rl.restock ? "in_stock" : "defective", saleId: rl.restock ? null : s.saleId, warrantyUntil: rl.restock ? null : s.warrantyUntil } : s));
    sl.returnedQty = round3((sl.returnedQty ?? 0) + rl.qty);
    out.push({ productId: p.id, qty: rl.qty, amount, restock: rl.restock, serialIds: rl.serialIds, batchAllocations: alloc });
  }
  const total = out.reduce((s, l) => s + l.amount, 0);
  const refunded = input.refunds.reduce((s, r) => s + r.amount, 0);
  if (refunded !== total) fail("payment", "Refunds must add up to the return value");
  const at = ctx.now.toISOString();
  for (const r of input.refunds.filter(x => x.amount > 0)) {
    if (r.method === "khata" || r.method === "store_credit" || r.method === "loyalty") {
      if (!sale.customerId) fail("customer", "Credit refunds need the sale's customer");
    }
    if (r.method === "khata") postKhata(d, { customerId: sale.customerId!, kind: "got", amount: r.amount, refType: "return", refId: retId, branchId: sale.branchId, note: `Return on ${sale.invoiceNo}`, at, by: ctx.by });
    else if (r.method === "store_credit") addStoreCredit(d, sale.customerId!, r.amount, { saleId: sale.id, returnId: retId, branchId: sale.branchId }, ctx);
    else if (r.method === "gift_card") {
      const used = sale.payments.find(p => p.method === "gift_card" && p.giftCardId);
      if (!used) fail("payment", "This sale wasn't paid by gift card");
      postCard(d, { cardId: used!.giftCardId!, kind: "refund", amount: r.amount, saleId: sale.id, returnId: retId, branchId: sale.branchId, at, by: ctx.by });
    } else if (r.method === "loyalty") postPoints(d, { customerId: sale.customerId!, kind: "refund", points: pointsFor(r.amount, d.settings.loyalty.redeemValuePerPoint), saleId: sale.id, returnId: retId, at, by: ctx.by });
  }
  // points earned on goods that came back are taken back, pro rata
  let pointsReversed = 0;
  if (sale.customerId && sale.loyalty?.earned) {
    const before = d.returns.filter(r => r.saleId === sale.id).reduce((s, r) => s + (r.pointsReversed ?? 0), 0);
    const share = sale.total > 0 ? Math.floor((sale.loyalty.earned * total) / sale.total) : 0;
    const have = Math.max(0, d.customers.find(c => c.id === sale.customerId)?.loyaltyPoints ?? 0);
    pointsReversed = Math.min(share, sale.loyalty.earned - before, have);
    if (pointsReversed > 0) postPoints(d, { customerId: sale.customerId, kind: "reverse", points: -pointsReversed, saleId: sale.id, returnId: retId, at, by: ctx.by });
  }
  const all = updated.every(l => (l.returnedQty ?? 0) >= l.qty);
  d.sales = d.sales.map(s => (s.id === sale.id ? { ...s, lines: updated, status: all ? "returned" : "partially_returned" } : s));
  const ret: SaleReturn = {
    id: retId, number: nextNo(d, sale.branchId, "return", ctx.now, `CN${branchCode(d, sale.branchId, branchOrder(d)).slice(2)}`), saleId: sale.id,
    branchId: sale.branchId, lines: out, total, refunds: input.refunds.filter(r => r.amount > 0), reason: input.reason, at: ctx.now.toISOString(), by: ctx.by, approvedBy: input.approvedBy ?? null,
    sessionId: input.sessionId ?? null, pointsReversed: pointsReversed || undefined,
  };
  d.returns = [ret, ...d.returns];
  return { db: d, ret };
}

/** Exchange = a return plus a new sale in one step; only the difference is paid or refunded (§5.3). */
export function exchangeTx(db: ShopDb, ret: Omit<ReturnInput, "refunds">, sale: Omit<SaleInput, "payments"> & { payments: SalePayment[] }, refundMethod: RefundMethod, ctx: Ctx) {
  const orig = db.sales.find(s => s.id === ret.saleId) ?? fail("not_found", "Sale not found");
  const credit = ret.lines.reduce((s, l) => s + refundFor(orig.lines[l.index], l.qty), 0);
  const newTotal = priceCart(db, sale.lines, sale.cartDiscount).total;
  const applied = Math.min(credit, newTotal);
  const r1 = returnSaleTx(db, { ...ret, refunds: [...(applied ? [{ method: "exchange" as Tender, amount: applied }] : []), ...(credit > applied ? [{ method: refundMethod, amount: credit - applied }] : [])] }, ctx);
  const payments = [...(applied ? [{ method: "exchange" as Tender, amount: applied }] : []), ...sale.payments];
  const r2 = completeSaleTx(r1.db, { ...sale, payments, exchangeOf: orig.id, customerId: sale.customerId ?? orig.customerId }, ctx);
  const d = { ...r2.db, returns: r2.db.returns.map(r => (r.id === r1.ret.id ? { ...r, exchangeSaleId: r2.sale.id } : r)) };
  return { db: d, ret: r1.ret, sale: r2.sale, credit, newTotal, due: newTotal - applied, refund: credit - applied };
}

// ── held sales ──────────────────────────────────────────────────────────────────
export function holdTx(db: ShopDb, h: Omit<HeldSale, "id" | "at">, ctx: Ctx): ShopDb {
  return { ...db, held: [{ ...h, id: `H-${String(1000 + db.held.length + 1 + Math.floor(Math.random() * 90))}`, at: ctx.now.toISOString() }, ...db.held] };
}
/** Held sales don't reserve stock: re-check each line on resume (§5.2). */
export function resumeCheck(db: ShopDb, h: HeldSale, branchId: string, now: Date) {
  return h.lines.map(l => {
    const p = db.products.find(x => x.id === l.productId);
    if (!p || p.archivedAt) return { line: l, problem: "Product no longer sold" };
    if (p.tracking === "serial" && (l.serialIds ?? []).some(id => db.serials.find(s => s.id === id)?.status !== "in_stock")) return { line: l, problem: "A serial was sold meanwhile" };
    const have = sellable(db, p, branchId, now);
    return { line: l, problem: have < l.qty && !db.settings.allowNegativeStock ? `Only ${have} left` : null };
  });
}

// ── adjustments ─────────────────────────────────────────────────────────────────
export const ADJUST_REASONS: MovementReason[] = ["damaged", "lost", "found", "expired", "internal_use", "correction"];
export function adjustTx(db: ShopDb, a: { branchId: string; reason: MovementReason; note?: string; lines: { productId: string; qty: number; batchId?: string; serialIds?: string[] }[] }, ctx: Ctx): { db: ShopDb; adj: Adjustment } {
  if (!ADJUST_REASONS.includes(a.reason)) fail("invalid", "Pick a reason");
  const lines = a.lines.filter(l => l.qty !== 0);
  if (!lines.length) fail("empty", "Add at least one product");
  const d = draft(db);
  const id = uid("adj");
  for (const l of lines) {
    const p = product(d, l.productId);
    const base = { productId: p.id, branchId: a.branchId, reason: a.reason, refType: "adjustment" as RefType, refId: id, at: ctx.now.toISOString(), by: ctx.by, note: a.note, unitCost: avgCost(d, p.id, a.branchId, p.cost) };
    if (p.tracking === "serial") {
      if (l.qty > 0) fail("serial", `Add ${p.nameEn} serials through a purchase receipt`);
      const ids = l.serialIds ?? [];
      if (ids.length !== -l.qty) fail("serial", `Pick ${-l.qty} serial number(s) of ${p.nameEn}`);
      d.serials = d.serials.map(s => (ids.includes(s.id) ? { ...s, status: "defective" } : s));
      move(d, { ...base, qty: l.qty, serialIds: ids });
    } else if (p.tracking === "batch") {
      const batchId = l.batchId ?? fail("batch", `Pick the batch of ${p.nameEn}`);
      if (l.qty < 0) {
        const have = batchesFor(d, p.id, a.branchId).find(x => x.batch.id === batchId)?.qty ?? 0;
        if (have < -l.qty) fail("stock", `Batch has only ${have}`);
      }
      move(d, { ...base, qty: l.qty, batchId });
    } else {
      if (l.qty < 0 && !d.settings.allowNegativeStock && onHand(d, p.id, a.branchId) < -l.qty) fail("stock", `Only ${onHand(d, p.id, a.branchId)} ${p.nameEn} in stock`);
      move(d, { ...base, qty: l.qty });
    }
  }
  const adj: Adjustment = { id, number: nextNo(d, a.branchId, "adj", ctx.now, "ADJ", 4), branchId: a.branchId, reason: a.reason, note: a.note, lines, at: ctx.now.toISOString(), by: ctx.by };
  d.adjustments = [adj, ...d.adjustments];
  return { db: d, adj };
}

// ── transfers ───────────────────────────────────────────────────────────────────
export function saveTransferTx(db: ShopDb, t: { id?: string; fromBranchId: string; toBranchId: string; lines: { productId: string; qty: number; serialIds?: string[] }[]; note?: string }, ctx: Ctx): { db: ShopDb; transfer: Transfer } {
  if (t.fromBranchId === t.toBranchId) fail("invalid", "Pick two different branches");
  const existing = t.id ? db.transfers.find(x => x.id === t.id) : undefined;
  if (existing && existing.status !== "draft") fail("state", "Only a draft can be edited");
  const d = { ...db, seq: { ...db.seq } };
  const transfer: Transfer = existing
    ? { ...existing, fromBranchId: t.fromBranchId, toBranchId: t.toBranchId, lines: t.lines, note: t.note }
    : { id: uid("tr"), number: nextNo(d, t.fromBranchId, "tr", ctx.now, "TR", 4), fromBranchId: t.fromBranchId, toBranchId: t.toBranchId, status: "draft", lines: t.lines, note: t.note, createdAt: ctx.now.toISOString(), by: ctx.by };
  d.transfers = existing ? d.transfers.map(x => (x.id === transfer.id ? transfer : x)) : [transfer, ...d.transfers];
  return { db: d, transfer };
}

export function sendTransferTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const t = db.transfers.find(x => x.id === id) ?? fail("not_found", "Transfer not found");
  if (t.status !== "draft") fail("state", "Already sent");
  const lines = t.lines.filter(l => l.qty > 0);
  if (!lines.length) fail("empty", "Add at least one product");
  const d = draft(db);
  const sent: Transfer["lines"] = [];
  for (const l of lines) {
    const p = product(d, l.productId);
    const base = { productId: p.id, branchId: t.fromBranchId, reason: "transfer_out" as MovementReason, refType: "transfer_out" as RefType, refId: t.id, at: ctx.now.toISOString(), by: ctx.by, unitCost: avgCost(d, p.id, t.fromBranchId, p.cost) };
    if (p.tracking === "serial") {
      const ids = l.serialIds ?? [];
      if (ids.length !== l.qty) fail("serial", `Pick ${l.qty} serial number(s) of ${p.nameEn}`);
      if (ids.some(sid => { const s = d.serials.find(x => x.id === sid); return !s || s.status !== "in_stock" || s.branchId !== t.fromBranchId; })) fail("serial", `A serial of ${p.nameEn} is not in stock at the source`);
      d.serials = d.serials.map(s => (ids.includes(s.id) ? { ...s, status: "in_transfer" } : s));
      move(d, { ...base, qty: -l.qty, serialIds: ids });
      sent.push({ ...l });
    } else if (p.tracking === "batch") {
      const { allocations, shortfall } = allocateFefo(d, p.id, t.fromBranchId, l.qty, ctx.now);
      if (shortfall > 0) fail("batch", `Only ${round3(l.qty - shortfall)} ${p.nameEn} in unexpired batches`);
      allocations.forEach(a => { move(d, { ...base, qty: -a.qty, batchId: a.batchId }); sent.push({ productId: p.id, qty: a.qty, batchId: a.batchId }); });
    } else {
      if (!d.settings.allowNegativeStock && onHand(d, p.id, t.fromBranchId) < l.qty) fail("stock", `Only ${onHand(d, p.id, t.fromBranchId)} ${p.nameEn} at the source`);
      move(d, { ...base, qty: -l.qty });
      sent.push({ ...l });
    }
  }
  d.transfers = d.transfers.map(x => (x.id === id ? { ...x, lines: sent, status: "sent", sentAt: ctx.now.toISOString() } : x));
  return d;
}

/** Receive all or part. Anything not received is recorded on the transfer as lost, with a reason. */
export function receiveTransferTx(db: ShopDb, id: string, received: { index: number; qty: number; serialIds?: string[] }[], lossReason: string | undefined, ctx: Ctx): ShopDb {
  const t = db.transfers.find(x => x.id === id) ?? fail("not_found", "Transfer not found");
  if (t.status !== "sent") fail("state", "Only a sent transfer can be received");
  const d = draft(db);
  let short = false;
  const lines = t.lines.map((l, index) => {
    const r = received.find(x => x.index === index);
    const qty = Math.min(l.qty, Math.max(0, r?.qty ?? l.qty));
    if (qty < l.qty) short = true;
    const p = product(d, l.productId);
    const out = d.movements.find(m => m.refId === t.id && m.refType === "transfer_out" && m.productId === l.productId);
    const base = { productId: p.id, branchId: t.toBranchId, reason: "transfer_in" as MovementReason, refType: "transfer_in" as RefType, refId: t.id, at: ctx.now.toISOString(), by: ctx.by, unitCost: out?.unitCost ?? p.cost };
    if (p.tracking === "serial") {
      const got = r?.serialIds ?? (qty === l.qty ? l.serialIds ?? [] : (l.serialIds ?? []).slice(0, qty));
      d.serials = d.serials.map(s => ((l.serialIds ?? []).includes(s.id) ? (got.includes(s.id) ? { ...s, status: "in_stock", branchId: t.toBranchId } : { ...s, status: "defective" }) : s));
      if (got.length) move(d, { ...base, qty: got.length, serialIds: got });
      return { ...l, receivedQty: got.length };
    }
    let batchId: string | undefined;
    if (l.batchId) {
      // batches belong to a branch: find or create the same batch number at the destination
      const src = d.batches.find(b => b.id === l.batchId)!;
      const dst = d.batches.find(b => b.productId === p.id && b.branchId === t.toBranchId && b.batchNo === src.batchNo);
      batchId = dst?.id ?? uid("bt");
      if (!dst) d.batches.push({ ...src, id: batchId, branchId: t.toBranchId });
    }
    if (qty > 0) move(d, { ...base, qty, batchId });
    return { ...l, receivedQty: qty };
  });
  if (short && !(lossReason ?? "").trim()) fail("invalid", "Say why some stock didn't arrive");
  d.transfers = d.transfers.map(x => (x.id === id ? { ...x, lines, status: short ? "partially_received" : "received", receivedAt: ctx.now.toISOString(), lossReason: short ? lossReason : undefined } : x));
  return d;
}

export function cancelTransferTx(db: ShopDb, id: string): ShopDb {
  const t = db.transfers.find(x => x.id === id) ?? fail("not_found", "Transfer not found");
  if (t.status !== "draft") fail("state", "Only a draft can be cancelled");
  return { ...db, transfers: db.transfers.map(x => (x.id === id ? { ...x, status: "cancelled" } : x)) };
}

// ── stock counts ────────────────────────────────────────────────────────────────
export function startCountTx(db: ShopDb, c: { branchId: string; scope: StockCount["scope"] }, ctx: Ctx): { db: ShopDb; count: StockCount } {
  const inScope = db.products.filter(p => !p.archivedAt && p.trackStock && p.tracking !== "serial" && !["variant_parent", "bundle", "service"].includes(p.kind) &&
    (c.scope.kind === "all" || (c.scope.kind === "category" ? p.categoryId === c.scope.value || db.products.find(x => x.id === p.parentId)?.categoryId === c.scope.value : (p.shelf ?? "") === c.scope.value)));
  if (!inScope.length) fail("empty", "No products in that scope");
  const d = { ...db, seq: { ...db.seq } };
  const count: StockCount = {
    id: uid("sc"), number: nextNo(d, c.branchId, "count", ctx.now, "SC", 4), branchId: c.branchId, scope: c.scope, status: "counting",
    lines: inScope.map(p => ({ productId: p.id, expected: onHand(db, p.id, c.branchId), counted: null })), createdAt: ctx.now.toISOString(), by: ctx.by,
  };
  d.counts = [count, ...d.counts];
  return { db: d, count };
}
export function enterCountTx(db: ShopDb, id: string, productId: string, counted: number | null): ShopDb {
  return { ...db, counts: db.counts.map(c => (c.id !== id || c.status !== "counting" ? c : { ...c, lines: c.lines.map(l => (l.productId === productId ? { ...l, counted: counted === null ? null : Math.max(0, round3(counted)) } : l)) })) };
}
export function submitCountTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const c = db.counts.find(x => x.id === id) ?? fail("not_found", "Count not found");
  if (c.status !== "counting") fail("state", "Already submitted");
  if (!c.lines.some(l => l.counted !== null)) fail("empty", "Count at least one product");
  return { ...db, counts: db.counts.map(x => (x.id === id ? { ...x, status: "submitted", submittedAt: ctx.now.toISOString() } : x)) };
}
export const countVariance = (c: StockCount) => c.lines.filter(l => l.counted !== null && l.counted !== l.expected).map(l => ({ ...l, diff: round3((l.counted ?? 0) - l.expected) }));

/** Approve: post a `count` movement for each difference against the frozen snapshot (§5.4). */
export function approveCountTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const c = db.counts.find(x => x.id === id) ?? fail("not_found", "Count not found");
  if (c.status !== "submitted") fail("state", "Submit the count first");
  const d = draft(db);
  for (const v of countVariance(c)) {
    const p = product(d, v.productId);
    const base = { productId: p.id, branchId: c.branchId, reason: "count" as MovementReason, refType: "count" as RefType, refId: c.id, at: ctx.now.toISOString(), by: ctx.by, unitCost: avgCost(d, p.id, c.branchId, p.cost) };
    if (p.tracking === "batch") {
      const bs = batchesFor(d, p.id, c.branchId);
      if (v.diff > 0) {
        const target = bs[bs.length - 1]?.batch ?? d.batches.filter(b => b.productId === p.id && b.branchId === c.branchId).sort((a, b) => b.expiryDate.localeCompare(a.expiryDate))[0];
        if (!target) fail("batch", `${p.nameEn} has no batch to count into`);
        move(d, { ...base, qty: v.diff, batchId: target!.id });
      } else {
        let left = -v.diff;
        for (const x of bs) { if (left <= 0) break; const take = Math.min(x.qty, left); move(d, { ...base, qty: -take, batchId: x.batch.id }); left = round3(left - take); }
      }
    } else move(d, { ...base, qty: v.diff });
  }
  d.counts = d.counts.map(x => (x.id === id ? { ...x, status: "approved", approvedAt: ctx.now.toISOString() } : x));
  return d;
}

// ── purchases ───────────────────────────────────────────────────────────────────
export function savePoTx(db: ShopDb, po: { id?: string; supplierId: string; branchId: string; lines: { productId: string; qty: number; cost: number }[]; note?: string; expectedAt?: string | null }, ctx: Ctx): { db: ShopDb; po: PurchaseOrder } {
  if (!po.supplierId) fail("invalid", "Pick a supplier");
  const lines = po.lines.filter(l => l.qty > 0);
  if (!lines.length) fail("empty", "Add at least one product");
  const existing = po.id ? db.purchaseOrders.find(x => x.id === po.id) : undefined;
  if (existing && existing.status !== "draft") fail("state", "Only a draft can be edited");
  const d = { ...db, seq: { ...db.seq } };
  const next: PurchaseOrder = existing
    ? { ...existing, ...po, lines: lines.map(l => ({ ...l, receivedQty: 0 })) }
    : { id: uid("po"), number: nextNo(d, po.branchId, "po", ctx.now, "PO", 4), supplierId: po.supplierId, branchId: po.branchId, status: "draft", lines: lines.map(l => ({ ...l, receivedQty: 0 })), note: po.note, expectedAt: po.expectedAt ?? null, createdAt: ctx.now.toISOString() };
  d.purchaseOrders = existing ? d.purchaseOrders.map(x => (x.id === next.id ? next : x)) : [next, ...d.purchaseOrders];
  return { db: d, po: next };
}
export function setPoStatusTx(db: ShopDb, id: string, to: "ordered" | "cancelled" | "closed", ctx: Ctx): ShopDb {
  const po = db.purchaseOrders.find(x => x.id === id) ?? fail("not_found", "Order not found");
  const ok = (to === "ordered" && po.status === "draft") || (to === "cancelled" && (po.status === "draft" || po.status === "ordered")) || (to === "closed" && (po.status === "partially_received" || po.status === "received"));
  if (!ok) fail("state", `Can't move a ${po.status.replace("_", " ")} order to ${to}`);
  return { ...db, purchaseOrders: db.purchaseOrders.map(x => (x.id === id ? { ...x, status: to, orderedAt: to === "ordered" ? ctx.now.toISOString() : x.orderedAt, closedAt: to === "closed" ? ctx.now.toISOString() : x.closedAt } : x)) };
}

export type GrnInput = { poId?: string | null; supplierId: string; branchId: string; lines: Omit<GrnLine, "landedCost">[]; charges: { label: string; amount: number }[]; note?: string; allowPartial?: boolean };
/** Receive goods: grn movements at landed cost, weighted average cost, serials and batches, PO progress, supplier payable. */
export function receiveGrnTx(db: ShopDb, g: GrnInput, ctx: Ctx): { db: ShopDb; grn: Grn } {
  const lines = g.lines.filter(l => l.qty > 0);
  if (!lines.length) fail("empty", "Receive at least one product");
  if (!g.supplierId) fail("invalid", "Pick a supplier");
  const po = g.poId ? db.purchaseOrders.find(x => x.id === g.poId) ?? fail("not_found", "Order not found") : null;
  if (po && !["ordered", "partially_received"].includes(po.status)) fail("state", "Mark the order as ordered before receiving");
  const d = draft(db);
  const grnId = uid("grn");
  const charges = g.charges.filter(c => c.amount > 0);
  const extra = landedPerUnit(lines, charges.reduce((s, c) => s + c.amount, 0));
  const full: GrnLine[] = lines.map((l, i) => ({ ...l, landedCost: l.cost + extra[i] }));
  for (const l of full) {
    const p = product(d, l.productId);
    const base = { productId: p.id, branchId: g.branchId, reason: "grn" as MovementReason, refType: "grn" as RefType, refId: grnId, at: ctx.now.toISOString(), by: ctx.by, unitCost: l.landedCost };
    if (p.tracking === "serial") {
      const sns = (l.serials ?? []).map(s => s.trim()).filter(Boolean);
      if (sns.length !== l.qty) fail("serial", `Enter ${l.qty} serial number(s) for ${p.nameEn} (have ${sns.length})`);
      if (new Set(sns).size !== sns.length) fail("duplicate", `A serial of ${p.nameEn} is repeated`);
      const clash = sns.find(sn => d.serials.some(s => s.productId === p.id && s.serial === sn));
      if (clash) fail("duplicate", `Serial ${clash} already exists for ${p.nameEn}`);
      const created: Serial[] = sns.map(sn => ({ id: uid("sn"), productId: p.id, serial: sn, status: "in_stock", branchId: g.branchId, grnId }));
      d.serials.push(...created);
      move(d, { ...base, qty: l.qty, serialIds: created.map(s => s.id) });
    } else if (p.tracking === "batch") {
      if (!l.batchNo?.trim() || !l.expiryDate) fail("batch", `Enter batch number and expiry for ${p.nameEn}`);
      let b: Batch | undefined = d.batches.find(x => x.productId === p.id && x.branchId === g.branchId && x.batchNo === l.batchNo!.trim());
      if (!b) { b = { id: uid("bt"), productId: p.id, branchId: g.branchId, batchNo: l.batchNo!.trim(), expiryDate: l.expiryDate!, mfgDate: l.mfgDate ?? null }; d.batches.push(b); }
      move(d, { ...base, qty: l.qty, batchId: b.id });
    } else move(d, { ...base, qty: l.qty });
    d.products = d.products.map(x => (x.id === p.id ? { ...x, cost: l.cost, updatedAt: ctx.now.toISOString() } : x));
  }
  const total = full.reduce((s, l) => s + l.qty * l.cost, 0) + charges.reduce((s, c) => s + c.amount, 0);
  if (po) {
    const recv = po.lines.map(pl => {
      const got = full.filter(l => l.productId === pl.productId).reduce((s, l) => s + l.qty, 0);
      return { ...pl, receivedQty: round3(pl.receivedQty + got) };
    });
    const extraLines = full.filter(l => !po.lines.some(pl => pl.productId === l.productId));
    if (extraLines.length) fail("invalid", "A product isn't on this order");
    if (recv.some(l => l.receivedQty > l.qty)) fail("invalid", "More received than ordered");
    const done = recv.every(l => l.receivedQty >= l.qty);
    if (!done && !g.allowPartial) fail("approval", "Partial receiving isn't on your plan: receive the full order");
    d.purchaseOrders = d.purchaseOrders.map(x => (x.id === po.id ? { ...x, lines: recv, status: done ? "received" : "partially_received" } : x));
  }
  const grnNo = nextNo(d, g.branchId, "grn", ctx.now, "GRN", 4);
  if (!d.suppliers.some(s => s.id === g.supplierId)) fail("not_found", "Supplier not found");
  if (total > 0) postSupplier(d, { supplierId: g.supplierId, kind: "bill", amount: total, refId: grnId, number: grnNo, branchId: g.branchId, at: ctx.now.toISOString(), by: ctx.by });
  const grn: Grn = { id: grnId, number: grnNo, poId: po?.id ?? null, supplierId: g.supplierId, branchId: g.branchId, lines: full, charges, total, at: ctx.now.toISOString(), by: ctx.by, note: g.note };
  d.grns = [grn, ...d.grns];
  return { db: d, grn };
}

// ── products ────────────────────────────────────────────────────────────────────
/** Variant children count as one product toward limit.products (§5.6). */
export const countedProducts = (db: Pick<ShopDb, "products">) => db.products.filter(p => !p.archivedAt && !p.parentId).length;

export type ProductInput = Omit<Product, "id" | "version" | "createdAt" | "updatedAt"> & { id?: string };
export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
}
function checkUnique(db: ShopDb, p: { id?: string; sku: string; barcode?: string }) {
  if (!p.sku.trim()) fail("invalid", "SKU is required");
  if (db.products.some(x => x.id !== p.id && !x.archivedAt && x.sku.toLowerCase() === p.sku.trim().toLowerCase())) fail("duplicate", `SKU ${p.sku} is already used`);
  if (p.barcode && db.products.some(x => x.id !== p.id && !x.archivedAt && x.barcode === p.barcode)) fail("duplicate", `Barcode ${p.barcode} is already used`);
}

export function saveProductTx(db: ShopDb, input: ProductInput, ctx: Ctx, opts: { maxProducts?: number; opening?: { branchId: string; qty: number; batchNo?: string; expiryDate?: string; serials?: string[] }[] } = {}): { db: ShopDb; product: Product } {
  if (!input.nameEn.trim()) fail("invalid", "Name is required");
  if (input.price < 0 || input.cost < 0) fail("invalid", "Prices can't be negative");
  if (input.minPrice && input.minPrice > input.price) fail("invalid", "Minimum price is above the selling price");
  checkUnique(db, input);
  const existing = input.id ? db.products.find(p => p.id === input.id) : undefined;
  if (!existing && !input.parentId && opts.maxProducts !== undefined && countedProducts(db) + 1 > opts.maxProducts) fail("limit_reached", `Your plan allows ${opts.maxProducts} products`);
  if (input.kind === "bundle" && !(input.bundleItems ?? []).length) fail("invalid", "Add the products in this bundle");
  const now = ctx.now.toISOString();
  const p: Product = existing
    ? { ...existing, ...input, id: existing.id, version: existing.version + 1, updatedAt: now }
    : { ...input, id: input.id ?? uid("p"), version: 1, createdAt: now, updatedAt: now, online: { ...input.online, slug: input.online.slug || slugify(input.nameEn) } } as Product;
  let d: ShopDb = { ...db, products: existing ? db.products.map(x => (x.id === p.id ? p : x)) : [...db.products, p] };
  if (!existing && opts.opening?.length) d = openingStockTx(d, p.id, opts.opening, ctx);
  return { db: d, product: p };
}

export function openingStockTx(db: ShopDb, productId: string, rows: { branchId: string; qty: number; batchNo?: string; expiryDate?: string; serials?: string[]; unitCost?: number }[], ctx: Ctx): ShopDb {
  const d = draft(db);
  const p = product(d, productId);
  for (const r of rows.filter(r => r.qty > 0 || (r.serials ?? []).length)) {
    const base = { productId: p.id, branchId: r.branchId, reason: "opening" as MovementReason, refType: "opening" as RefType, refId: p.id, at: ctx.now.toISOString(), by: ctx.by, unitCost: r.unitCost ?? p.cost };
    if (p.tracking === "serial") {
      const created: Serial[] = (r.serials ?? []).filter(Boolean).map(sn => ({ id: uid("sn"), productId: p.id, serial: sn, status: "in_stock", branchId: r.branchId }));
      if (created.some(c => d.serials.some(s => s.productId === p.id && s.serial === c.serial))) fail("duplicate", "A serial already exists");
      d.serials.push(...created);
      if (created.length) move(d, { ...base, qty: created.length, serialIds: created.map(s => s.id) });
    } else if (p.tracking === "batch") {
      if (!r.batchNo || !r.expiryDate) fail("batch", "Opening stock of a batch item needs batch number and expiry");
      const b: Batch = { id: uid("bt"), productId: p.id, branchId: r.branchId, batchNo: r.batchNo!, expiryDate: r.expiryDate! };
      d.batches.push(b);
      move(d, { ...base, qty: r.qty, batchId: b.id });
    } else move(d, { ...base, qty: r.qty });
  }
  return d;
}

/** Generate variant children from the parent's options (Size × Colour). Existing combinations are kept. */
export function generateVariantsTx(db: ShopDb, parentId: string, rows: { attributes: Record<string, string>; sku: string; barcode?: string; price: number; cost: number }[], ctx: Ctx): ShopDb {
  const parent = product(db, parentId);
  if (parent.kind !== "variant_parent") fail("invalid", "Not a variant product");
  let d = db;
  for (const r of rows) {
    const key = JSON.stringify(r.attributes);
    const exists = d.products.find(p => p.parentId === parentId && JSON.stringify(p.attributes) === key);
    const base: ProductInput = {
      ...parent, kind: "standard", parentId, attributes: r.attributes, sku: r.sku, barcode: r.barcode, price: r.price, cost: r.cost,
      nameEn: parent.nameEn, nameBn: parent.nameBn, options: undefined, online: { ...parent.online, slug: slugify(`${parent.online.slug}-${Object.values(r.attributes).join("-")}`) },
    };
    d = saveProductTx(d, { ...base, id: exists?.id }, ctx).db;
  }
  return d;
}

export function archiveProductTx(db: ShopDb, id: string, archived: boolean, ctx: Ctx, maxProducts?: number): ShopDb {
  const p = product(db, id);
  if (!archived && !p.parentId && maxProducts !== undefined && countedProducts(db) + 1 > maxProducts) fail("limit_reached", `Your plan allows ${maxProducts} products`);
  const at = archived ? ctx.now.toISOString() : null;
  return { ...db, products: db.products.map(x => (x.id === id || x.parentId === id ? { ...x, archivedAt: at } : x)) };
}

// ── people ──────────────────────────────────────────────────────────────────────
export type CustomerInput = Partial<Omit<Customer, "due" | "loyaltyPoints">> & { nameEn: string; phone: string };
/** Balances (due, points) only change through their ledgers; an opening balance is a ledger entry too. */
export function saveCustomerTx(db: ShopDb, c: CustomerInput, ctx: Ctx, opts: { openingDue?: number } = {}): { db: ShopDb; customer: Customer } {
  if (!c.nameEn.trim()) fail("invalid", "Name is required");
  if (!/^(\+?880|0)1[3-9]\d{8}$/.test(c.phone.replace(/[\s-]/g, ""))) fail("invalid", "Enter a Bangladesh mobile number");
  const phone = c.phone.replace(/[\s-]/g, "");
  if (db.customers.some(x => x.id !== c.id && x.phone.replace(/^\+?88/, "") === phone.replace(/^\+?88/, ""))) fail("duplicate", "A customer with this phone exists");
  if (c.creditLimit != null && c.creditLimit < 0) fail("invalid", "The credit limit can't be negative");
  if (c.groupId && !db.customerGroups.some(g => g.id === c.groupId)) fail("invalid", "Unknown customer group");
  if (c.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email)) fail("invalid", "Enter a valid email");
  const { due: _d, loyaltyPoints: _p, ...clean } = c as CustomerInput & { due?: unknown; loyaltyPoints?: unknown };
  void _d; void _p;
  const existing = c.id ? db.customers.find(x => x.id === c.id) : undefined;
  const customer: Customer = existing
    ? { ...existing, ...clean, phone }
    : { id: uid("c"), due: 0, loyaltyPoints: 0, optInSms: true, createdAt: ctx.now.toISOString(), ...clean, phone } as Customer;
  const d: ShopDb = { ...db, customers: existing ? db.customers.map(x => (x.id === customer.id ? customer : x)) : [customer, ...db.customers] };
  if (!existing && opts.openingDue) postKhata(d, { customerId: customer.id, kind: opts.openingDue > 0 ? "gave" : "got", amount: Math.abs(Math.round(opts.openingDue)), refType: "opening", note: "Opening balance", at: ctx.now.toISOString(), by: ctx.by });
  if (existing && existing.creditLimit !== customer.creditLimit) audit(d, ctx, "customer.credit_limit", customer.nameEn, { detail: `${existing.creditLimit == null ? "none" : `৳${existing.creditLimit / 100}`} → ${customer.creditLimit == null ? "none" : `৳${customer.creditLimit / 100}`}`, customerId: customer.id });
  if (!existing) audit(d, ctx, "customer.add", customer.nameEn, { customerId: customer.id });
  return { db: d, customer: d.customers.find(x => x.id === customer.id)! };
}
export function saveSupplierTx(db: ShopDb, s: Partial<Omit<Supplier, "payable">> & { name: string; phone: string }, ctx: Ctx, opts: { opening?: number } = {}): { db: ShopDb; supplier: Supplier } {
  if (!s.name.trim()) fail("invalid", "Name is required");
  const { payable: _p, ...clean } = s as typeof s & { payable?: unknown };
  void _p;
  const existing = s.id ? db.suppliers.find(x => x.id === s.id) : undefined;
  const supplier: Supplier = existing ? { ...existing, ...clean } : { id: uid("sup"), payable: 0, createdAt: ctx.now.toISOString(), ...clean } as Supplier;
  const d: ShopDb = { ...db, suppliers: existing ? db.suppliers.map(x => (x.id === supplier.id ? supplier : x)) : [supplier, ...db.suppliers] };
  if (!existing && opts.opening && opts.opening > 0) postSupplier(d, { supplierId: supplier.id, kind: "opening", amount: Math.round(opts.opening), note: "Opening balance", at: ctx.now.toISOString(), by: ctx.by });
  if (!existing) audit(d, ctx, "supplier.add", supplier.name, { supplierId: supplier.id });
  return { db: d, supplier: d.suppliers.find(x => x.id === supplier.id)! };
}

/** Send goods back to a supplier: stock leaves at average cost and the supplier owes us `qty × cost` (a ledger credit). */
export function supplierReturnTx(db: ShopDb, r: { supplierId: string; branchId: string; lines: { productId: string; qty: number; cost: number; batchId?: string | null }[]; reason: string }, ctx: Ctx): { db: ShopDb; ret: SupplierReturn } {
  const sup = db.suppliers.find(x => x.id === r.supplierId) ?? fail("not_found", "Supplier not found");
  const lines = r.lines.filter(l => l.qty > 0);
  if (!lines.length) fail("empty", "Add at least one product");
  if (r.reason.trim().length < 3) fail("invalid", "Give a reason");
  const d = draft(db);
  const id = uid("srt");
  for (const l of lines) {
    const p = product(d, l.productId);
    if (p.tracking === "serial") fail("serial", `Return ${p.nameEn} serials through a stock adjustment`);
    if (l.cost < 0) fail("invalid", "Cost can't be negative");
    const base = { productId: p.id, branchId: r.branchId, reason: "supplier_return" as MovementReason, refType: "supplier_return" as RefType, refId: id, at: ctx.now.toISOString(), by: ctx.by, unitCost: avgCost(d, p.id, r.branchId, p.cost), note: r.reason.trim() };
    if (p.tracking === "batch") {
      const batchId = l.batchId ?? fail("batch", `Pick the batch of ${p.nameEn}`);
      const have = batchesFor(d, p.id, r.branchId).find(x => x.batch.id === batchId)?.qty ?? 0;
      if (have < l.qty) fail("stock", `That batch of ${p.nameEn} has only ${have}`);
      move(d, { ...base, qty: -l.qty, batchId: batchId! });
    } else {
      if (!d.settings.allowNegativeStock && onHand(d, p.id, r.branchId) < l.qty) fail("stock", `Only ${onHand(d, p.id, r.branchId)} ${p.nameEn} in stock`);
      move(d, { ...base, qty: -l.qty });
    }
  }
  const total = lines.reduce((s, l) => s + roundHalfUp(l.qty * l.cost), 0);
  const ret: SupplierReturn = { id, number: nextNo(d, r.branchId, "sret", ctx.now, "SR", 4), supplierId: sup.id, branchId: r.branchId, lines: lines.map(l => ({ productId: l.productId, qty: l.qty, cost: l.cost, batchId: l.batchId ?? null })), total, reason: r.reason.trim(), at: ctx.now.toISOString(), by: ctx.by };
  if (total > 0) postSupplier(d, { supplierId: sup.id, kind: "return", amount: total, refId: id, number: ret.number, branchId: r.branchId, note: r.reason.trim(), at: ret.at, by: ctx.by });
  d.supplierReturns = [ret, ...d.supplierReturns];
  audit(d, ctx, "supplier.return", sup.name, { detail: `${ret.number} · ৳${(total / 100).toFixed(2)} · ${ret.reason}`, supplierId: sup.id });
  return { db: d, ret };
}

/** Recent non-cash TrxIDs, for the duplicate warning (same TrxID within 30 days). */
export function trxSeen(db: ShopDb, trxId: string, now: Date): Sale | undefined {
  const t = trxId.trim().toUpperCase();
  if (!t) return undefined;
  return db.sales.find(s => now.getTime() - new Date(s.createdAt).getTime() < 30 * 86400000 && s.payments.some(p => (p.trxId ?? "").trim().toUpperCase() === t));
}
