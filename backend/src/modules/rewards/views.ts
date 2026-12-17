import type { GiftCardTxnView, GiftCardView, LoyaltyTxnView } from "@devengine/contracts/rewards";
import type { Tx } from "../../db/tenant-db.js";

type Card = NonNullable<Awaited<ReturnType<Tx["giftCard"]["findFirst"]>>>;
type Txn = NonNullable<Awaited<ReturnType<Tx["giftCardTxn"]["findFirst"]>>>;
type Points = NonNullable<Awaited<ReturnType<Tx["loyaltyTxn"]["findFirst"]>>>;

export const cardView = (g: Card): GiftCardView => ({
  id: g.id, code: g.code, kind: g.kind as GiftCardView["kind"], initial: Number(g.initial), balance: Number(g.balance), customerId: g.customerId, expiresAt: g.expiresAt?.toISOString() ?? null, status: g.status as GiftCardView["status"],
  createdAt: g.createdAt.toISOString(), by: g.byName,
});
export const cardTxnView = (t: Txn): GiftCardTxnView => ({
  id: t.id, cardId: t.cardId, kind: t.kind as GiftCardTxnView["kind"], amount: Number(t.amount), saleId: t.saleId, returnId: t.returnId, method: t.method, trxId: t.trxId ?? undefined, branchId: t.branchId, sessionId: t.sessionId,
  at: t.at.toISOString(), by: t.byName, note: t.note ?? undefined,
});
export const pointsView = (t: Points): LoyaltyTxnView => ({ id: t.id, customerId: t.customerId, kind: t.kind as LoyaltyTxnView["kind"], points: t.points, saleId: t.saleId, returnId: t.returnId, note: t.note ?? undefined, at: t.at.toISOString(), by: t.byName });
