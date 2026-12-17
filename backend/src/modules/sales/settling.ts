import { cardProblem, pointsFor, pointsToEarn, pointsToReverse } from "@devengine/core/rewards";
import { takaText } from "@devengine/core/khata";
import type { SaleFlag } from "@devengine/core/sales";
import type { SaleInput } from "@devengine/contracts/sales";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import { AppError } from "../../common/errors/app-error.js";
import type { Tx } from "../../db/tenant-db.js";
import { addStoreCredit, byWho, lockBalance, lockCards, postCard, postKhata, postPoints, type CustomerMoney } from "../money/ledgers.js";
import { goodsBack } from "../kisti/closing.js";
import type { Who } from "../tenancy/who.js";
import type { Approvals } from "./approvals.service.js";
import type { Refund } from "./returning.js";
import type { SaleRow } from "./sale-view.js";

/** Paid from a balance, not into a drawer: credit, gift cards and points. */
export const BALANCE_TENDERS = ["khata", "gift_card", "loyalty"];
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const paidBy = (ps: { method: string; amount: number }[], method: string) => sum(ps.filter((p) => p.method === method).map((p) => p.amount));
const bad = (message: string, why: string) => new AppError("validation_failed", message, [{ path: "payments", message: why }]);

/** Customers first, then cards, each in id order: every change to balances takes them like this, so none can deadlock. */
export async function lockMoney(tx: Tx, who: Who, customerIds: (string | null | undefined)[], cardIds: (string | null | undefined)[], credit = false) {
  const balances = new Map<string, CustomerMoney>();
  for (const id of [...new Set(customerIds.filter((x) => !!x) as string[])].sort()) balances.set(id, await lockBalance(tx, who.tenantId, id));
  // Store credit may be topped up by this change: that card is locked with the others.
  const own = credit && balances.size ? (await tx.giftCard.findMany({ where: { kind: "store_credit", status: "active", customerId: { in: [...balances.keys()] } }, select: { id: true } })).map((c) => c.id) : [];
  const cards = new Map((await lockCards(tx, [...new Set([...own, ...cardIds].filter((x) => !!x) as string[])])).map((c) => [c.id, c]));
  return { balances, cards };
}
/** What paying this sale back could touch. */
export const moneyOf = (s: SaleRow) => ({ customerId: s.customerId, cardIds: s.payments.map((p) => p.giftCardId) });

type Buyer = { id: string; nameEn: string; creditLimit: bigint | null } | null;
export type Claim = { khata: number; cards: Map<string, number>; points: number };
/**
 * Checks what is paid from a balance, with the balances locked until the sale commits: credit within the limit (or a
 * manager's PIN), cards that still hold enough, points the customer really has. Nothing is posted yet.
 */
export async function claimBalances(tx: Tx, who: Who, o: { payments: SaleInput["payments"]; buyer: Buyer; settings: ShopSettingsView; approvals: Approvals; ref: string; offline: boolean; flags: Set<SaleFlag>; also?: ReturnType<typeof moneyOf> }): Promise<Claim> {
  const { payments, buyer, flags, offline } = o;
  const khata = paidBy(payments, "khata"), byPoints = paidBy(payments, "loyalty");
  const cardPays = payments.filter((p) => p.method === "gift_card");
  // Another till may have spent them since: only the server knows.
  if (offline && (cardPays.length || byPoints)) throw bad("Gift cards and points need a connection.", "offline");
  const { balances, cards: held } = await lockMoney(tx, who, [buyer?.id, o.also?.customerId], [...cardPays.map((p) => p.giftCardId), ...(o.also?.cardIds ?? [])], !!o.also);
  const have = buyer ? balances.get(buyer.id)! : { due: 0, points: 0 };

  if (khata) {
    if (!buyer) throw bad("Selling on credit needs a customer.", "customer");
    if (!offline && !who.has("khata.core")) throw new AppError("feature_locked", "Your plan doesn't include khata.", { feature: "khata.core" });
    const limit = buyer.creditLimit === null || !who.has("khata.credit_limits") ? null : Number(buyer.creditLimit);
    if (limit !== null && have.due + khata > limit) {
      if (offline) flags.add("credit_limit");
      else if (!(await o.approvals.allows("sales.credit.above_limit", o.ref))) throw new AppError("credit_limit", `Over ${buyer.nameEn}'s credit limit of ${takaText(limit)}: needs a manager's PIN.`, { permission: "sales.credit.above_limit", due: have.due, limit });
    }
  }

  const cards = new Map<string, number>();
  for (const p of cardPays) {
    if (!who.has("promo.gift_cards")) throw new AppError("feature_locked", "Your plan doesn't include gift cards.", { feature: "promo.gift_cards" });
    const card = p.giftCardId ? held.get(p.giftCardId) : undefined;
    const why = cardProblem(card && { ...card, balance: Number(card.balance) }, new Date());
    if (why) throw bad(`${why}.`, "card");
    const use = (cards.get(card!.id) ?? 0) + p.amount;
    if (use > Number(card!.balance)) throw bad(`Card ${card!.code} has only ${takaText(Number(card!.balance))}.`, "card");
    cards.set(card!.id, use);
  }

  let points = 0;
  if (byPoints) {
    const cfg = o.settings.loyalty.value.loyalty;
    if (!who.has("promo.loyalty")) throw new AppError("feature_locked", "Your plan doesn't include loyalty points.", { feature: "promo.loyalty" });
    if (!cfg.enabled) throw bad("Loyalty points aren't switched on.", "points");
    if (!buyer) throw bad("Points need a customer.", "customer");
    if (payments.filter((p) => p.method === "loyalty").length > 1) throw bad("Put the points on one line.", "points");
    points = pointsFor(byPoints, cfg.redeemValuePerPoint);
    if (points < cfg.minRedeem) throw bad(`Use at least ${cfg.minRedeem} points.`, "points");
    if (points > have.points) throw bad(`${buyer.nameEn} has only ${have.points} points.`, "points");
  }
  return { khata, cards, points };
}

export type Sold = { saleId: string; branchId: string; customerId: string | null; at: Date };
/** What the sale earns; asked before it is written, because the sale keeps the number. */
export const earnedBy = (who: Who, settings: ShopSettingsView, buyer: Buyer, sale: Parameters<typeof pointsToEarn>[1]) => (buyer && who.has("promo.loyalty") ? pointsToEarn(settings.loyalty.value.loyalty, sale) : 0);
/** Posts a claim to the ledgers once the sale is written. */
export async function postClaim(tx: Tx, who: Who, c: Claim, earned: number, s: Sold): Promise<void> {
  const by = byWho(who);
  if (c.khata) await postKhata(tx, by, { customerId: s.customerId!, kind: "gave", amount: c.khata, refType: "sale", refId: s.saleId, branchId: s.branchId, at: s.at });
  if (c.points) await postPoints(tx, by, { customerId: s.customerId!, kind: "redeem", points: -c.points, saleId: s.saleId, at: s.at });
  if (earned) await postPoints(tx, by, { customerId: s.customerId!, kind: "earn", points: earned, saleId: s.saleId, at: s.at });
  for (const [cardId, amount] of c.cards) await postCard(tx, by, { cardId, kind: "redeem", amount: -amount, saleId: s.saleId, branchId: s.branchId, at: s.at });
}

const upTo = (points: number, paid: number, amount: number) => (paid > 0 ? Math.round((points * amount) / paid) : 0);

/**
 * Gives a return's money back where it goes to a balance, and takes back the points the goods had earned. A gift card
 * gets back no more than it paid. Returns the refund rows to write (a card refund can be split over the cards that paid).
 */
export async function payBack(tx: Tx, who: Who, sale: SaleRow, r: { returnId: string; total: number; refunds: Refund[]; at: Date }): Promise<{ refunds: Refund[]; pointsReversed: number; storeCreditId: string | null }> {
  const by = byWho(who);
  const { balances, cards } = await lockMoney(tx, who, [sale.customerId], moneyOf(sale).cardIds, true);
  let points = sale.customerId ? balances.get(sale.customerId)!.points : 0;
  const ref = { saleId: sale.id, returnId: r.returnId, at: r.at };
  const out: Refund[] = [];
  let storeCreditId: string | null = null;
  const customer = () => {
    if (!sale.customerId) throw new AppError("validation_failed", "This refund needs the sale's customer: give the money back another way.", [{ path: "refunds", message: "customer" }]);
    return sale.customerId;
  };
  for (const x of merged(r.refunds)) {
    if (x.method === "khata") {
      await postKhata(tx, by, { customerId: customer(), kind: "got", amount: x.amount, refType: "return", refId: r.returnId, branchId: sale.branchId, saleId: sale.id, note: `Return on ${sale.invoiceNo}`, at: r.at });
      out.push(x);
    } else if (x.method === "store_credit") {
      storeCreditId = await addStoreCredit(tx, by, { customerId: customer(), amount: x.amount, saleId: sale.id, returnId: r.returnId, branchId: sale.branchId, at: r.at });
      out.push({ ...x, giftCardId: storeCreditId });
    } else if (x.method === "gift_card") {
      let left = x.amount;
      for (const id of new Set(sale.payments.filter((p) => p.kind === "payment" && p.method === "gift_card").map((p) => p.giftCardId!))) {
        const paid = Number(sale.payments.filter((p) => p.giftCardId === id && p.method === "gift_card").reduce((s, p) => s + p.amount, 0n)); // refunds are negative
        const take = Math.min(left, Math.max(0, paid));
        if (!take) continue;
        const why = cardProblem({ ...cards.get(id)!, balance: 1 }, r.at);
        if (why) throw new AppError("validation_failed", `${why}: give the money back another way.`, [{ path: "refunds", message: "card" }]);
        await postCard(tx, by, { cardId: id, kind: "refund", amount: take, branchId: sale.branchId, ...ref });
        out.push({ method: "gift_card", amount: take, giftCardId: id });
        left -= take;
      }
      if (left) throw new AppError("validation_failed", "That's more than the gift card paid on this sale.", [{ path: "refunds", message: "card" }]);
    } else if (x.method === "loyalty") {
      const used = sale.payments.filter((p) => p.method === "loyalty");
      const paid = sum(used.filter((p) => p.kind === "payment").map((p) => Number(p.amount))), before = -sum(used.filter((p) => p.kind === "refund").map((p) => Number(p.amount)));
      if (x.amount > paid - before) throw new AppError("validation_failed", "That's more than was paid with points on this sale.", [{ path: "refunds", message: "points" }]);
      const back = upTo(sale.pointsRedeemed, paid, before + x.amount) - upTo(sale.pointsRedeemed, paid, before);
      await postPoints(tx, by, { customerId: customer(), kind: "refund", points: back, ...ref });
      points += back;
      out.push({ ...x, points: back });
    } else out.push(x);
  }
  let pointsReversed = 0;
  if (sale.customerId && sale.pointsEarned) {
    const earlier = await tx.saleReturn.aggregate({ where: { saleId: sale.id }, _sum: { pointsReversed: true } });
    pointsReversed = pointsToReverse({ earned: sale.pointsEarned, total: Number(sale.total), returned: r.total, reversedBefore: earlier._sum.pointsReversed ?? 0, balance: points });
    await postPoints(tx, by, { customerId: sale.customerId, kind: "reverse", points: -pointsReversed, ...ref });
  }
  // takeBack has already written down whether anything is left of the sale.
  if (sale.customerId && (await tx.sale.count({ where: { id: sale.id, status: "returned" } }))) await goodsBack(tx, by, sale.id, "return", r.at);
  return { refunds: out, pointsReversed, storeCreditId };
}
/** One row per balance, whatever the till sent. Cash and wallets stay as they were typed (each has its TrxID). */
function merged(refunds: Refund[]): Refund[] {
  const own = [...BALANCE_TENDERS, "store_credit"];
  return [...refunds.filter((x) => x.amount > 0 && !own.includes(x.method)), ...own.map((method) => ({ method, amount: paidBy(refunds, method) })).filter((x) => x.amount > 0)];
}

/** A voided sale never happened: credit, cards, points and the uses of its offers all go back. */
export async function undoClaim(tx: Tx, who: Who, sale: SaleRow, at: Date): Promise<void> {
  const by = byWho(who);
  const { balances, cards } = await lockMoney(tx, who, [sale.customerId], moneyOf(sale).cardIds);
  const paid = sale.payments.filter((p) => p.kind === "payment").map((p) => ({ ...p, amount: Number(p.amount) }));
  const khata = paidBy(paid, "khata");
  if (khata) await postKhata(tx, by, { customerId: sale.customerId!, kind: "got", amount: khata, refType: "void", refId: sale.id, branchId: sale.branchId, saleId: sale.id, note: `Void of ${sale.invoiceNo}`, at });
  if (khata) await goodsBack(tx, by, sale.id, "void", at);
  if (sale.customerId) {
    await postPoints(tx, by, { customerId: sale.customerId, kind: "refund", points: sale.pointsRedeemed, saleId: sale.id, note: "Sale voided", at });
    const have = balances.get(sale.customerId)!.points + sale.pointsRedeemed;
    await postPoints(tx, by, { customerId: sale.customerId, kind: "reverse", points: -Math.min(sale.pointsEarned, Math.max(0, have)), saleId: sale.id, note: "Sale voided", at });
  }
  for (const p of paid) {
    if (p.method !== "gift_card") continue;
    if (cards.get(p.giftCardId!)?.status !== "active") throw new AppError("validation_failed", "The gift card that paid was cancelled since: take the goods back with a return instead.", { reason: "card" });
    await postCard(tx, by, { cardId: p.giftCardId!, kind: "refund", amount: p.amount, saleId: sale.id, branchId: sale.branchId, note: "Sale voided", at });
  }
  await tx.promotionRedemption.updateMany({ where: { saleId: sale.id, releasedAt: null }, data: { releasedAt: at } });
}
