import { computeCart } from "@devengine/core/posMath";
import { priceItems, type AppliedPromo } from "@devengine/core/promotions";
import { effectiveDiscountPct, giveChange, isBelowFloor, overDiscountCap, paymentProblem, warrantyUntil, type SaleFlag, type Tender } from "@devengine/core/sales";
import { dealerProblems, type DealerProblem } from "@devengine/core/dealers";
import { piecePrice } from "@devengine/core/packs";
import { round3 } from "@devengine/core/stock";
import type { SaleInput } from "@devengine/contracts/sales";
import { roundingStep, type ShopSettingsView } from "@devengine/contracts/shop-settings";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { happened } from "../open-api/emit.js";
import { nextBranchNumber } from "../../db/doc-number.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { findGroups } from "../customers/customers.service.js";
import { promoContext } from "../promotions/offers.js";
import type { StockBook } from "../stock/stock-book.js";
import type { Quoted } from "../quotations/quote-sale.js";
import { auditAs, type Who } from "../tenancy/who.js";
import type { Approvals } from "./approvals.service.js";
import { brandOf, categoryOf, keepsStock, listedPrice, nameOf, need, priceLists, promoItem, stockOf, type Goods, type SoldProduct } from "./goods.js";
import type { BatchUse, PartUse } from "./sale-view.js";
import { BALANCE_TENDERS, claimBalances, earnedBy, postClaim, type moneyOf } from "./settling.js";

const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export type SellOptions = {
  book: StockBook; goods: Goods; settings: ShopSettingsView; approvals: Approvals; sessionId: string | null;
  /** value of the goods brought back in an exchange: pays first */ credit?: number; exchangeOf?: string; /** the bill of a repair: no dealer level */ forJob?: boolean; /** balances the returned sale touches: locked together with this one's */ also?: ReturnType<typeof moneyOf>;
  cashier: { id: string; name: string }; flags: Set<SaleFlag>;
  /** sold as quoted: these lines were priced and approved on the quotation */ quoted?: Quoted | null;
};

const packUnit = (p: SoldProduct, unitId: string) => p.packs.find((x) => x.unitId === unitId)?.unit;
async function dealerText(tx: Tx, level: string, d: DealerProblem): Promise<string> {
  if (d.code === "min_order") return `${level} buys for at least ৳${d.min / 100} at a time`;
  const p = await tx.product.findFirst({ where: { id: d.productId }, select: { nameEn: true } });
  return `${level} buys ${p?.nameEn ?? "this product"} from ${d.min}${d.step ? `, then in steps of ${d.step}` : ""}`;
}

export type Sold = { total: number; due: number; invoiceNo: string; subtotal: number; discount: number };
/**
 * Writes one sale in the caller's transaction: checks stock, works out every price and total again, posts the stock
 * movements to the open book (the caller closes it) and takes the invoice number last. An online sale that doesn't add
 * up is refused; an offline one has already happened, so it's kept as it was sold and flagged for the owner.
 */
export async function sell(tx: Tx, who: Who, input: Omit<SaleInput, "sessionId" | "approvalIds">, o: SellOptions): Promise<Sold> {
  const { book, goods, flags, branchId, quoted } = { ...o, branchId: input.branchId };
  const offline = input.offline;
  const soldAt = offline ? new Date(Math.min(Date.parse(offline.soldAt), book.now.getTime())) : book.now;
  const bad = (message: string, i: number) => new AppError("validation_failed", message, [{ path: `lines.${i}`, message }]);

  // ── what is sold ──
  const wanted = new Map<string, number>();
  const want = (id: string, q: number) => wanted.set(id, round3((wanted.get(id) ?? 0) + q));
  const serials = new Set<string>();
  input.lines.forEach((l, i) => {
    const p = need(goods, l.productId);
    if (p.kind === "variant_parent") throw bad(`Pick a size or colour for ${p.nameEn}.`, i);
    if (p.archivedAt && !offline) throw bad(`${p.nameEn} is no longer sold.`, i);
    if (l.pack && !offline) {
      if (!who.has("catalog.units")) throw new AppError("feature_locked", "Your plan doesn't include other units.", { feature: "catalog.units" });
      const unit = p.packs.find((x) => x.unitId === l.pack!.unitId)?.unit;
      if (unit && !unit.decimals && !Number.isInteger(l.pack.qty)) throw bad(`${unit.name} of ${p.nameEn} is sold whole.`, i);
    }
    if (p.kind === "bundle") p.bundleItems.forEach((b) => keepsStock(need(goods, b.productId)) && want(b.productId, Number(b.qty) * l.qty));
    else if (keepsStock(p)) want(p.id, l.qty);
    if (p.tracking === "serial" && p.kind === "standard") {
      if ((l.serialIds?.length ?? 0) !== l.qty && !offline) throw bad(`Pick ${l.qty} serial number${l.qty === 1 ? "" : "s"} for ${p.nameEn}.`, i);
      for (const id of l.serialIds ?? []) {
        if (serials.has(id)) throw bad("The same serial is on this sale twice.", i);
        serials.add(id);
      }
    } else if (l.serialIds?.length) throw bad(`${p.nameEn} has no serial numbers.`, i);
  });
  for (const [id, q] of wanted) {
    const p = need(goods, id);
    if (p.tracking === "serial" && !input.lines.some((l) => l.productId === id)) throw new AppError("validation_failed", `${p.nameEn} has serial numbers, so it can't be sold inside a bundle.`, { productId: id });
    const short = round3(q - book.sellable(id, branchId));
    if (short <= 0) continue;
    if (offline) flags.add("stock");
    else if (p.tracking === "batch" || !o.settings.selling.value.allowNegativeStock) {
      const onHand = Math.max(0, round3(q - short));
      throw new AppError("out_of_stock", onHand <= 0 ? `${p.nameEn} is out of stock.` : p.tracking === "batch" ? `Only ${onHand} ${p.nameEn} in unexpired batches.` : `Only ${onHand} ${p.nameEn} in stock.`, { productId: id, onHand });
    }
  }

  // ── prices ──
  const customer = input.customerId ? await tx.customer.findFirst({ where: { id: input.customerId } }) : null;
  if (input.customerId && !customer) throw new AppError("not_found", "Customer not found.", { customerId: input.customerId });
  const group = customer?.groupId && who.has("customers.groups") ? ((await findGroups(tx)).find((g) => g.id === customer.groupId) ?? null) : null;
  const ownList = customer?.priceListId ?? group?.priceListId;
  const lists = await priceLists(tx, who, input.lines.map((l) => l.productId));
  // A quotation keeps the prices it promised.
  const listed: ReturnType<typeof listedPrice>[] = input.lines.map((l) => quoted ? { price: l.unitPrice, priceListId: null } : listedPrice(need(goods, l.productId), l, ownList, lists));
  // A carton's line: the price is of one carton, and it has to hold as many pieces as the till thought.
  const changed = input.lines.flatMap((l, index) => {
    const now = listed[index], other = l.pack && now.pack?.factor !== l.pack.factor;
    return other || (!l.priceOverride && (l.pack?.price ?? l.unitPrice) !== now.price) ? [{ index, productId: l.productId, price: now.price, ...(l.pack ? { pack: now.pack ?? null } : {}) }] : [];
  });
  if (changed.length) {
    if (!offline) throw new AppError("price_changed", `The price of ${need(goods, changed[0].productId).nameEn} changed. Check the cart and try again.`, { lines: changed });
    flags.add("price");
  }
  const items = input.lines.map((l) => {
    const p = need(goods, l.productId);
    const own = quoted?.lines[input.lines.indexOf(l)];
    const tax = own ? own : offline && l.tax ? l.tax : { vatRate: Number(p.vatRate), sdRate: Number(p.sdRate), inclusive: p.priceIncludesVat };
    if (offline && l.tax && (tax.vatRate !== Number(p.vatRate) || tax.sdRate !== Number(p.sdRate) || tax.inclusive !== p.priceIncludesVat)) flags.add("price");
    return { ...promoItem(p, l), vatRate: tax.vatRate, sdRate: tax.sdRate, priceIncludesVat: tax.inclusive };
  });
  const step = offline ? offline.rounding : roundingStep(o.settings.language.value);
  const opts = { rounding: step > 0, step: step === 5 ? 5 : 1 } as const;
  // A quoted price is the price: offers and group discounts don't come on top.
  const promo = quoted ? null : await promoContext(tx, who, { customerId: customer?.id ?? null, group, coupon: input.couponCode ?? null, channel: "pos", now: soldAt, lock: true });
  const priced = promo ? priceItems(items, input.cartDiscount, opts, promo) : { ...computeCart(items, input.cartDiscount, opts), promos: [], coupon: null };
  if (priced.coupon && !priced.coupon.valid && !offline) throw new AppError("validation_failed", `Coupon ${priced.coupon.code}: ${priced.coupon.reason ?? "not valid"}.`, [{ path: "couponCode", message: priced.coupon.reason ?? "invalid" }]);
  // An offline receipt says what the offers took off; if they would give something else by now, the owner hears of it.
  if (offline && input.lines.some((l, i) => (l.promoDiscount ?? 0) !== priced.lines[i].promoDiscount)) flags.add("price");
  const cart = offline ? computeCart(items.map((x, i) => ({ ...x, promoDiscount: input.lines[i].promoDiscount ?? 0 })), input.cartDiscount, opts) : priced;
  const applied: AppliedPromo[] = offline ? offline.promotions : priced.promos;
  const couponCode = offline ? (input.couponCode ? promo?.coupon ?? null : null) : (priced.coupon?.code ?? null);
  if (cart.total !== input.total) throw new AppError("price_changed", "The total changed. Check the cart and try again.", { total: cart.total });

  // ── what the role may not decide alone ──
  const costOf = (p: SoldProduct) => {
    if (p.kind === "service") return 0;
    if (p.kind === "bundle") {
      return Math.round(p.bundleItems.reduce((s, b) => s + Number(b.qty) * (stockOf(goods, b.productId).length ? book.avgCost(b.productId, branchId) : Number(need(goods, b.productId).cost)), 0));
    }
    return keepsStock(p) ? book.avgCost(p.id, branchId) : Number(p.cost);
  };
  const ref = `sale:${input.id}`;
  const pct = effectiveDiscountPct(input.lines.map((l, i) => ({ ...l, listPrice: listed[i].price, pack: l.pack && { ...l.pack, listPrice: listed[i].pack ? listed[i].price : undefined } })), input.cartDiscount);
  const tooCheap = input.lines.find((l) => {
    const p = need(goods, l.productId);
    return isBelowFloor(l, { kind: p.kind, minPrice: p.minPrice === null ? null : Number(p.minPrice), avgCost: costOf(p) });
  });
  // A dealer's level is for new sales: goods that replace others in an exchange may be few.
  const level = group?.level && who.has("pack.wholesale") && !o.exchangeOf && !o.forJob ? { id: group.id, dealer: true, minOrder: group.level.minOrder, rules: group.level.rules } : null;
  const dealer = dealerProblems(level, input.lines.map((l) => ({ productId: l.productId, parentId: need(goods, l.productId).parentId, qty: l.qty })), cart.subtotal - cart.discountTotal);
  if (offline) {
    if ((overDiscountCap(pct, who.discountLimitPct) && !who.can("sales.discount.above_limit")) || ((tooCheap || dealer.length) && !who.can("sales.price.below_min"))) flags.add("approval");
  } else if (!quoted) {
    if (overDiscountCap(pct, who.discountLimitPct)) await o.approvals.need("sales.discount.above_limit", ref, `A discount over ${who.discountLimitPct}% needs a manager's PIN.`);
    const why = [...(tooCheap ? [`${need(goods, tooCheap.productId).nameEn} is below its lowest price`] : []), ...(dealer.length ? [await dealerText(tx, group!.name, dealer[0])] : [])];
    if (why.length) await o.approvals.need("sales.price.below_min", ref, `${why.join(". ")}: needs a manager's PIN.`);
  }

  // ── money ──
  const credit = Math.min(o.credit ?? 0, cart.total);
  const due = cart.total - credit;
  const methods = o.settings.payments.value.payments as Record<string, unknown>;
  const payments = input.payments.filter((p) => p.amount > 0);
  const off = payments.find((p) => !BALANCE_TENDERS.includes(p.method) && methods[p.method] !== true);
  if (off && !offline) throw new AppError("validation_failed", `This shop doesn't take ${off.method.replace("_", " ")}.`, [{ path: "payments", message: "off" }]);
  if (!offline && new Set(payments.map((p) => p.method)).size > 1 && !who.has("pos.split_tender")) throw new AppError("feature_locked", "Your plan doesn't include split payments.", { feature: "pos.split_tender" });
  const wrong = paymentProblem(due, payments as { method: Tender; amount: number; trxId?: string }[]);
  if (wrong) throw new AppError("validation_failed", `${wrong.message}.`, [{ path: "payments", message: wrong.code }]);
  const claim = await claimBalances(tx, who, { payments, buyer: customer, settings: o.settings, approvals: o.approvals, ref, offline: !!offline, flags, also: o.also });

  // ── stock leaves ──
  const take = (productId: string, qty: number): BatchUse[] | undefined => {
    const base = { productId, branchId, reason: "sale" as const, refType: "sale" as const, refId: input.id };
    if (book.product(productId).tracking !== "batch") {
      book.post({ ...base, qty: -qty });
      return undefined;
    }
    const { allocations, shortfall } = book.fefo(productId, branchId, qty);
    for (const a of allocations) book.post({ ...base, qty: -a.qty, batchId: a.batchId });
    if (shortfall > 0) book.post({ ...base, qty: -shortfall }); // offline only: sold from a batch we don't know
    return allocations.map((a) => ({ batchId: a.batchId, batchNo: book.batch(a.batchId)!.batchNo, qty: a.qty }));
  };
  type LineExtra = { serialIds: string[]; serialNos: string[]; warrantyUntil: Date | null; batches?: BatchUse[]; parts?: PartUse[]; cost: number };
  const extra: LineExtra[] = [];
  const serialMoves: { productId: string; ids: string[]; until: Date | null }[] = [];
  for (const [i, l] of input.lines.entries()) {
    const p = need(goods, l.productId);
    const until = p.warrantyMonths ? warrantyUntil(soldAt, p.warrantyMonths) : null;
    const x: LineExtra = { serialIds: [], serialNos: [], warrantyUntil: until, cost: costOf(p) };
    if (p.kind === "bundle") {
      x.parts = stockOf(goods, p.id).map((id) => {
        const qty = round3(Number(p.bundleItems.find((b) => b.productId === id)!.qty) * l.qty);
        return { productId: id, qty, batches: take(id, qty) };
      });
    } else if (p.tracking === "serial" && keepsStock(p)) {
      const found = await tx.serial.findMany({ where: { id: { in: l.serialIds ?? [] }, productId: p.id } });
      const here = found.filter((s) => s.status === "in_stock" && s.branchId === branchId);
      if (here.length !== l.qty) {
        if (!offline) throw bad(`A serial of ${p.nameEn} is not in stock here.`, i);
        flags.add("serial");
      }
      x.serialIds = here.map((s) => s.id);
      x.serialNos = found.map((s) => s.serial); // what the receipt said, also when it was sold elsewhere meanwhile
      serialMoves.push({ productId: p.id, ids: x.serialIds, until });
      book.post({ productId: p.id, branchId, qty: -l.qty, reason: "sale", refType: "sale", refId: input.id, serialIds: x.serialIds });
    } else if (keepsStock(p)) x.batches = take(p.id, l.qty);
    extra.push(x);
  }

  // ── write it down ──
  const kept = giveChange(due, payments);
  const earned = earnedBy(who, o.settings, customer, { total: cart.total, lines: cart.lines, payments: kept });
  const invoiceNo = await nextBranchNumber(tx, who.tenantId, "sale", branchId, book.now);
  await tx.sale.create({
    data: {
      id: input.id, tenantId: who.tenantId, invoiceNo, receiptNo: offline?.receiptNo ?? null, branchId, registerId: input.registerId, sessionId: o.sessionId, cashierId: o.cashier.id, cashierName: o.cashier.name,
      customerId: input.customerId, subtotal: BigInt(cart.subtotal), discountTotal: BigInt(cart.discountTotal), sdTotal: BigInt(cart.sdTotal), vatTotal: BigInt(cart.vatTotal), rounding: BigInt(cart.rounding), total: BigInt(cart.total),
      note: input.note || null, exchangeOf: o.exchangeOf ?? null, approvedBy: o.approvals.approvedBy ?? quoted?.approvedBy ?? null, receiptVersion: offline?.receiptVersion ?? o.settings.receipts.value.receiptX.version, flags: [...flags], soldAt,
      promotions: applied.length ? (applied as unknown as JsonInput) : undefined, couponCode, pointsEarned: earned, pointsRedeemed: claim.points,
    },
  });
  await tx.saleLine.createMany({
    data: input.lines.map((l, pos) => {
      const p = need(goods, l.productId), r = cart.lines[pos], x = extra[pos];
      return {
        tenantId: who.tenantId, saleId: input.id, pos, productId: p.id, name: nameOf(p), unitId: p.unitId, categoryId: categoryOf(p), brandId: brandOf(p),
        priceListId: l.priceOverride ? null : listed[pos].priceListId, qty: l.qty, unitPrice: BigInt(l.pack ? piecePrice(l.pack.price, l.pack.factor) : l.unitPrice), discount: BigInt(r.lineDiscount), promoDiscount: BigInt(r.promoDiscount), cartDiscount: BigInt(r.cartDiscount), vatRate: items[pos].vatRate,
        vatAmount: BigInt(r.vat), sdAmount: BigInt(r.sd), total: BigInt(r.total), cost: BigInt(x.cost), serialIds: x.serialIds, serialNos: x.serialNos, warrantyUntil: x.warrantyUntil,
        batches: x.batches as JsonInput | undefined, parts: x.parts as JsonInput | undefined,
        ...(l.pack ? { packUnitId: l.pack.unitId, packName: packUnit(p, l.pack.unitId)?.name ?? l.pack.name, packNameBn: packUnit(p, l.pack.unitId)?.nameBn ?? l.pack.nameBn ?? null, packFactor: l.pack.factor, packQty: l.pack.qty, packPrice: BigInt(l.pack.price) } : {}),
      };
    }),
  });
  for (const m of serialMoves) await book.setSerials(m.productId, m.ids, { status: "in_stock", branchId }, { status: "sold", saleId: input.id, warrantyUntil: m.until });
  await tx.salePayment.createMany({
    data: [...(credit ? [{ method: "exchange", amount: credit }] : []), ...kept].map((p) => {
      const q = p as { method: string; amount: number; trxId?: string; tendered?: number; change?: number; giftCardId?: string };
      return {
        id: newId(), tenantId: who.tenantId, saleId: input.id, sessionId: o.sessionId, kind: "payment", method: q.method, amount: BigInt(q.amount), trxId: q.trxId || null,
        tendered: q.tendered === undefined ? null : BigInt(q.tendered), change: q.change === undefined ? null : BigInt(q.change), giftCardId: q.method === "gift_card" ? q.giftCardId : null, points: q.method === "loyalty" ? claim.points : null, at: soldAt,
      };
    }),
  });
  await postClaim(tx, who, claim, earned, { saleId: input.id, branchId, customerId: input.customerId, at: soldAt });
  // A customer group's own discount is not an offer somebody can use up. Offline, an offer may be gone since.
  const real = new Set((await tx.promotion.findMany({ where: { id: { in: applied.map((a) => a.id).filter((id) => !id.startsWith("group:") && (!offline || UUID.test(id))) } }, select: { id: true } })).map((p) => p.id));
  const uses = applied.filter((a) => real.has(a.id));
  if (uses.length) await tx.promotionRedemption.createMany({ data: uses.map((a) => ({ tenantId: who.tenantId, promotionId: a.id, saleId: input.id, customerId: input.customerId, amount: BigInt(a.amount), at: soldAt })), skipDuplicates: true });
  await auditAs(tx, who, offline ? "sale.offline_sync" : "sale.complete", ref, { invoiceNo, total: cart.total, ...(flags.size ? { flags: [...flags] } : {}), ...(o.approvals.approvedBy ? { approved: true } : {}) });
  await happened(tx, who.tenantId, "sale.created", [{ id: input.id }]);
  return { total: cart.total, due, invoiceNo, subtotal: cart.subtotal, discount: cart.discountTotal };
}
