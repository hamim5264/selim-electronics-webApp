import { Inject, Injectable } from "@nestjs/common";
import type { Balance, ReasonInput } from "@devengine/contracts/khata";
import type { GiftCardDetail, GiftCardInput, GiftCardPage, GiftCardQuery, GiftCardView, LoyaltyOverview, PointsInput, TopUpInput } from "@devengine/contracts/rewards";
import { cardKey, cardProblem, expiryCutoff, pointsToExpire } from "@devengine/core/rewards";
import { monthStart } from "@devengine/core/time";
import { AppError } from "../../common/errors/app-error.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { drawerFor } from "../cash/sessions.js";
import { bySystem, byWho, createCard, lockBalance, lockCards, postCard, postPoints } from "../money/ledgers.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { cursorId } from "../stock/stock.service.js";
import { assertBranches, auditAs, type Who } from "../tenancy/who.js";
import { cardTxnView, cardView, pointsView } from "./views.js";

/** "gcabcd1234" → GC-ABCD-1234, as it is stored. */
const asStored = (typed: string) => {
  const k = cardKey(typed);
  return `${k.slice(0, 2)}-${k.slice(2, 6)}-${k.slice(6)}`;
};

/** Gift cards, store credit and loyalty points. A sold card is money owed in goods, not revenue. */
@Injectable()
export class RewardsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(RateLimiter) private readonly limiter: RateLimiter) {}

  // ── gift cards ────────────────────────────────────────────────────────────────────────
  cards(q: GiftCardQuery): Promise<GiftCardPage> {
    const key = cardKey(q.q ?? "");
    const typed = (q.q ?? "").trim();
    return this.db.run(async (tx) => {
      const rows = await tx.giftCard.findMany({
        where: {
          ...(q.kind ? { kind: q.kind } : {}), ...(q.customerId ? { customerId: q.customerId } : {}), ...(q.cursor ? { id: { lt: cursorId(q.cursor) } } : {}),
          ...(key ? { OR: [{ code: { contains: key.length > 6 ? asStored(key) : key.length > 2 && /^(GC|SC)/.test(key) ? `${key.slice(0, 2)}-${key.slice(2)}` : key } }, { customer: { searchText: { contains: typed.toLowerCase() } } }] } : {}),
        },
        orderBy: { id: "desc" }, take: q.limit + 1,
      });
      const live = q.cursor ? null : await tx.giftCard.aggregate({ where: { status: "active", OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, _sum: { balance: true } });
      return { items: rows.slice(0, q.limit).map(cardView), nextCursor: rows.length > q.limit ? rows[q.limit - 1].id : null, liability: live && Number(live._sum.balance ?? 0), totals: live && (await this.totals(tx)) };
    });
  }

  card(code: string): Promise<GiftCardDetail> {
    return this.db.run(async (tx) => {
      const card = await tx.giftCard.findFirst({ where: { code: asStored(code) } });
      if (!card) throw new AppError("not_found", "No card with this code.");
      return this.detail(tx, card.id);
    });
  }

  /** At the till. Wrong codes are counted: a card's code is all it takes to spend it. */
  async lookup(who: Who, code: string): Promise<GiftCardView> {
    const key = `card:${who.tenantId}:${who.userId}`;
    await this.limiter.check(key, 20, "Too many wrong card codes. Wait a few minutes.");
    const card = await this.db.run((tx) => tx.giftCard.findFirst({ where: { code: asStored(code) } }));
    if (!card) {
      await this.limiter.fail(key, 15 * 60);
      throw new AppError("not_found", "No card with this code.");
    }
    return cardView(card);
  }

  issue(who: Who, i: GiftCardInput): Promise<GiftCardDetail> {
    const expiresAt = i.expiresAt ? new Date(i.expiresAt) : null;
    if (expiresAt && expiresAt.getTime() <= Date.now()) throw new AppError("validation_failed", "The expiry date is in the past.", [{ path: "expiresAt", message: "past" }]);
    return this.db.run(async (tx) => {
      const session = await this.paidInto(tx, who, i);
      if (i.customerId && !(await tx.customer.count({ where: { id: i.customerId } }))) throw new AppError("not_found", "Customer not found.");
      const id = await createCard(tx, byWho(who), { kind: "gift", initial: i.amount, customerId: i.customerId, expiresAt });
      await postCard(tx, byWho(who), { cardId: id, kind: "issue", amount: i.amount, method: i.method, trxId: i.trxId, branchId: i.branchId, sessionId: session, note: i.note, at: new Date() });
      await auditAs(tx, who, "giftcard.issue", `giftcard:${id}`, { amount: i.amount, method: i.method });
      return this.detail(tx, id);
    });
  }

  topUp(who: Who, id: string, i: TopUpInput): Promise<GiftCardDetail> {
    return this.db.run(async (tx) => {
      const session = await this.paidInto(tx, who, i);
      const [card] = await lockCards(tx, [id]);
      if (!card) throw new AppError("not_found", "Card not found.");
      if (card.kind !== "gift") throw new AppError("validation_failed", "Store credit comes from returns; sell a gift card instead.");
      const why = cardProblem({ ...card, balance: 1 }, new Date());
      if (why) throw new AppError("validation_failed", `${why}.`);
      await postCard(tx, byWho(who), { cardId: id, kind: "topup", amount: i.amount, method: i.method, trxId: i.trxId, branchId: i.branchId, sessionId: session, note: i.note, at: new Date() });
      await auditAs(tx, who, "giftcard.topup", `giftcard:${id}`, { amount: i.amount, method: i.method });
      return this.detail(tx, id);
    });
  }

  voidCard(who: Who, id: string, i: ReasonInput): Promise<GiftCardDetail> {
    return this.db.run(async (tx) => {
      const [card] = await lockCards(tx, [id]);
      if (!card) throw new AppError("not_found", "Card not found.");
      if (card.status === "void") throw new AppError("version_conflict", "This card is already cancelled.");
      if (card.balance > 0n) await postCard(tx, byWho(who), { cardId: id, kind: "void", amount: -Number(card.balance), note: i.reason, at: new Date() });
      await tx.giftCard.update({ where: { id }, data: { status: "void" } });
      await auditAs(tx, who, "giftcard.void", `giftcard:${id}`, { amount: Number(card.balance) });
      return this.detail(tx, id);
    });
  }

  private async paidInto(tx: Tx, who: Who, i: { branchId: string; sessionId: string | null }): Promise<string | null> {
    if (!i.sessionId) {
      await assertBranches(tx, who, [i.branchId]);
      return null;
    }
    const s = await drawerFor(tx, who, i.sessionId);
    if (s.branch_id !== i.branchId) throw new AppError("validation_failed", "That register is at another branch.", [{ path: "sessionId", message: "branch" }]);
    return s.id;
  }

  private async detail(tx: Tx, id: string): Promise<GiftCardDetail> {
    return { card: cardView(await tx.giftCard.findFirstOrThrow({ where: { id } })), txns: (await tx.giftCardTxn.findMany({ where: { cardId: id }, orderBy: { id: "desc" }, take: 200 })).map(cardTxnView) };
  }

  private async totals(tx: Tx) {
    const sums = new Map((await tx.giftCardTxn.groupBy({ by: ["kind"], where: { kind: { in: ["issue", "topup", "redeem"] } }, _sum: { amount: true } })).map((s) => [s.kind, Number(s._sum.amount ?? 0)]));
    const active = await tx.giftCard.count({ where: { status: "active", balance: { gt: 0 }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } });
    return { active, sold: (sums.get("issue") ?? 0) + (sums.get("topup") ?? 0), spent: 0 - (sums.get("redeem") ?? 0) };
  }

  // ── points ────────────────────────────────────────────────────────────────────────────
  loyalty(): Promise<LoyaltyOverview> {
    return this.db.run(async (tx) => {
      const all = await tx.customerBalance.aggregate({ where: { points: { gt: 0 } }, _sum: { points: true }, _count: true });
      const month = new Map((await tx.loyaltyTxn.groupBy({ by: ["kind"], where: { kind: { in: ["earn", "redeem"] }, at: { gte: monthStart(new Date()) } }, _sum: { points: true } })).map((s) => [s.kind, s._sum.points ?? 0]));
      return { points: all._sum.points ?? 0, members: all._count, month: { earned: month.get("earn") ?? 0, redeemed: 0 - (month.get("redeem") ?? 0) }, txns: (await tx.loyaltyTxn.findMany({ orderBy: { id: "desc" }, take: 100 })).map(pointsView) };
    });
  }

  adjust(who: Who, i: PointsInput): Promise<Balance> {
    return this.db.run(async (tx) => {
      if (!(await tx.customer.count({ where: { id: i.customerId } }))) throw new AppError("not_found", "Customer not found.");
      const have = await lockBalance(tx, who.tenantId, i.customerId);
      if (have.points + i.points < 0) throw new AppError("validation_failed", `This customer has only ${have.points} points.`, [{ path: "points", message: "too many" }]);
      await postPoints(tx, byWho(who), { customerId: i.customerId, kind: "adjust", points: i.points, note: i.note, at: new Date() });
      await auditAs(tx, who, "loyalty.adjust", `customer:${i.customerId}`, { points: i.points });
      return { customerId: i.customerId, due: have.due, points: have.points + i.points };
    });
  }

  // ── nightly ───────────────────────────────────────────────────────────────────────────
  /** loyalty.expire: points are used oldest first, so what was earned before the cutoff and not used since goes. */
  async expirePoints(tenantId: string, now = new Date()): Promise<number> {
    return this.db.runAs(tenantId, async (tx) => {
      const months = (await readSettings(tx, tenantId)).loyalty.value.loyalty.expiryMonths;
      if (!months) return 0;
      const cutoff = expiryCutoff(now, months);
      const rows = await tx.$queryRaw<{ customer_id: string }[]>`select distinct t.customer_id from loyalty_txns t join customer_balances b on b.customer_id = t.customer_id and b.points > 0 where t.points > 0 and t.at < ${cutoff} order by 1`;
      let expired = 0;
      for (const { customer_id: customerId } of rows) {
        const { points: balance } = await lockBalance(tx, tenantId, customerId);
        const [s] = await tx.$queryRaw<{ earned: number; used: number }[]>`
          select coalesce(sum(points) filter (where points > 0 and at < ${cutoff}), 0)::int as earned, coalesce(-sum(points) filter (where points < 0), 0)::int as used from loyalty_txns where customer_id = ${customerId}::uuid`;
        const go = pointsToExpire({ balance, earnedBefore: s.earned, used: s.used });
        await postPoints(tx, bySystem(tenantId), { customerId, kind: "expire", points: -go, note: `Earned before ${cutoff.toISOString().slice(0, 10)}`, at: now });
        expired += go;
      }
      return expired;
    }, { timeout: 120_000 });
  }

  /** giftcards.expire: what was left on a card past its date is no longer owed. */
  async expireCards(tenantId: string, now = new Date()): Promise<number> {
    return this.db.runAs(tenantId, async (tx) => {
      const old = await tx.giftCard.findMany({ where: { status: "active", balance: { gt: 0 }, expiresAt: { lte: now } }, select: { id: true }, orderBy: { id: "asc" }, take: 5000 });
      for (const c of await lockCards(tx, old.map((x) => x.id))) if (c.balance > 0n) await postCard(tx, bySystem(tenantId), { cardId: c.id, kind: "expire", amount: -Number(c.balance), at: now });
      return old.length;
    }, { timeout: 120_000 });
  }
}
