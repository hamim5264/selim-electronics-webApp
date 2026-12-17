import { randomInt } from "node:crypto";
import { khataDelta, supplierDelta, type KhataRef, type SupplierEntryKind } from "@devengine/core/khata";
import { cardCode } from "@devengine/core/rewards";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import type { Tx } from "../../db/tenant-db.js";
import { followKhata } from "../kisti/plan-money.js";
import type { Who } from "../tenancy/who.js";
import { brandShort } from "../../common/brand.js";

/**
 * The only way a balance changes. Each function writes the ledger row and the balance it belongs to in the caller's
 * transaction, so `customer_balances`, `supplier_balances` and `gift_cards.balance` always equal their ledgers
 * (ledgers.verify checks it every night). Updating the balance locks it: whoever comes second sees the new amount.
 */
export type By = { tenantId: string; byId: string | null; byName: string };
export const byWho = (who: Who): By => ({ tenantId: who.tenantId, byId: who.userId, byName: who.name });
export const bySystem = (tenantId: string): By => ({ tenantId, byId: null, byName: brandShort() });

export type CustomerMoney = { due: number; points: number };

/** The customer's balances, locked until the transaction ends. */
export async function lockBalance(tx: Tx, tenantId: string, customerId: string): Promise<CustomerMoney> {
  await tx.$executeRaw`insert into customer_balances (tenant_id, customer_id) values (${tenantId}::uuid, ${customerId}::uuid) on conflict do nothing`;
  const [b] = await tx.$queryRaw<{ due: bigint; points: number }[]>`select due, points from customer_balances where customer_id = ${customerId}::uuid for update`;
  return { due: Number(b.due), points: b.points };
}

export type KhataPosting = {
  customerId: string; kind: "gave" | "got"; amount: number; refType: KhataRef; refId?: string | null; method?: string | null; trxId?: string | null; branchId?: string | null; sessionId?: string | null;
  note?: string | null; photoKey?: string | null; reverses?: string; reason?: string; at: Date;
  /** money for this kisti plan */ planId?: string; /** goods that came back on this sale: its kisti plan gets shorter */ saleId?: string;
};
export async function postKhata(tx: Tx, by: By, e: KhataPosting): Promise<string> {
  const delta = khataDelta(e);
  const [{ due }] = await tx.$queryRaw<{ due: bigint }[]>`
    insert into customer_balances (tenant_id, customer_id, due) values (${by.tenantId}::uuid, ${e.customerId}::uuid, ${delta})
    on conflict (tenant_id, customer_id) do update set due = customer_balances.due + excluded.due, updated_at = now() returning due`;
  const id = newId();
  await tx.khataEntry.create({
    data: {
      id, ...by, customerId: e.customerId, kind: e.kind, amount: BigInt(e.amount), refType: e.refType, refId: e.refId ?? null, method: e.method ?? null, trxId: e.trxId ?? null, branchId: e.branchId ?? null, sessionId: e.sessionId ?? null,
      note: e.note ?? null, photoKey: e.photoKey ?? null, reverses: e.reverses ?? null, reason: e.reason ?? null, at: e.at,
    },
  });
  await followKhata(tx, by, e, id, Number(due));
  return id;
}

export type PointsKind = "earn" | "redeem" | "reverse" | "refund" | "expire" | "adjust";
/** Lock the balance first (lockBalance) when the points must not go below zero. */
export async function postPoints(tx: Tx, by: By, p: { customerId: string; kind: PointsKind; points: number; saleId?: string; returnId?: string; note?: string; at: Date }): Promise<void> {
  if (!p.points) return;
  // Updated first: a new row with fewer than 0 points can't exist, and the check constraint is what stops an overdraft.
  const done = await tx.$executeRaw`update customer_balances set points = points + ${p.points}, updated_at = now() where customer_id = ${p.customerId}::uuid`;
  if (!done) await tx.customerBalance.create({ data: { tenantId: by.tenantId, customerId: p.customerId, points: p.points } });
  await tx.loyaltyTxn.create({ data: { id: newId(), ...by, customerId: p.customerId, kind: p.kind, points: p.points, saleId: p.saleId ?? null, returnId: p.returnId ?? null, note: p.note ?? null, at: p.at } });
}

export type SupplierPosting = {
  supplierId: string; kind: SupplierEntryKind; amount: number; number?: string | null; refId?: string | null; method?: string | null; reference?: string | null; branchId?: string | null; sessionId?: string | null;
  note?: string | null; reverses?: string; reason?: string; at: Date;
};
export async function postSupplier(tx: Tx, by: By, e: SupplierPosting): Promise<string> {
  const delta = supplierDelta(e);
  await tx.$executeRaw`
    insert into supplier_balances (tenant_id, supplier_id, payable) values (${by.tenantId}::uuid, ${e.supplierId}::uuid, ${delta})
    on conflict (tenant_id, supplier_id) do update set payable = supplier_balances.payable + excluded.payable, updated_at = now()`;
  const id = newId();
  await tx.supplierEntry.create({
    data: {
      id, ...by, supplierId: e.supplierId, kind: e.kind, amount: BigInt(e.amount), number: e.number ?? null, refId: e.refId ?? null, method: e.method ?? null, reference: e.reference ?? null, branchId: e.branchId ?? null, sessionId: e.sessionId ?? null,
      note: e.note ?? null, reverses: e.reverses ?? null, reason: e.reason ?? null, at: e.at,
    },
  });
  return id;
}
export async function lockPayable(tx: Tx, tenantId: string, supplierId: string): Promise<number> {
  await tx.$executeRaw`insert into supplier_balances (tenant_id, supplier_id) values (${tenantId}::uuid, ${supplierId}::uuid) on conflict do nothing`;
  const [b] = await tx.$queryRaw<{ payable: bigint }[]>`select payable from supplier_balances where supplier_id = ${supplierId}::uuid for update`;
  return Number(b.payable);
}

export type CardKind = "issue" | "topup" | "redeem" | "refund" | "void" | "expire";
export type CardPosting = { cardId: string; kind: CardKind; amount: number; saleId?: string; returnId?: string; method?: string | null; trxId?: string | null; branchId?: string | null; sessionId?: string | null; note?: string | null; at: Date };
export async function postCard(tx: Tx, by: By, t: CardPosting): Promise<void> {
  const done = await tx.$executeRaw`update gift_cards set balance = balance + ${t.amount}, updated_at = now() where id = ${t.cardId}::uuid and balance + ${t.amount} >= 0`;
  if (!done) throw new AppError("validation_failed", "There isn't enough left on this card.", [{ path: "payments", message: "card" }]);
  await tx.giftCardTxn.create({
    data: { id: newId(), ...by, cardId: t.cardId, kind: t.kind, amount: BigInt(t.amount), saleId: t.saleId ?? null, returnId: t.returnId ?? null, method: t.method ?? null, trxId: t.trxId ?? null, branchId: t.branchId ?? null, sessionId: t.sessionId ?? null, note: t.note ?? null, at: t.at },
  });
}
/** These cards, locked in one order so two sales can't deadlock over them. */
export async function lockCards(tx: Tx, ids: string[]) {
  if (!ids.length) return [];
  await tx.$queryRaw`select id from gift_cards where id = any(${ids}::uuid[]) order by id for update`;
  return tx.giftCard.findMany({ where: { id: { in: ids } } });
}
export async function createCard(tx: Tx, by: By, c: { kind: "gift" | "store_credit"; initial: number; customerId: string | null; expiresAt: Date | null }): Promise<string> {
  const prefix = c.kind === "gift" ? "GC" : "SC";
  const id = newId();
  // 32^8 codes: a clash is a lottery win, and the next try settles it.
  for (let i = 0; i < 5; i++) {
    const { count } = await tx.giftCard.createMany({ data: [{ id, ...by, code: cardCode(prefix, (n) => randomInt(n)), kind: c.kind, initial: BigInt(c.initial), customerId: c.customerId, expiresAt: c.expiresAt }], skipDuplicates: true });
    if (count) return id;
    if (c.kind === "store_credit") break; // another till just made this customer's card
  }
  if (c.kind === "store_credit") return (await tx.giftCard.findFirstOrThrow({ where: { kind: "store_credit", customerId: c.customerId, status: "active" } })).id;
  throw new Error("no free gift card code");
}
/** Store credit lives on one card per customer: made on first use, topped up afterwards. */
export async function addStoreCredit(tx: Tx, by: By, c: { customerId: string; amount: number; saleId?: string; returnId?: string; branchId?: string; at: Date }): Promise<string> {
  const have = await tx.giftCard.findFirst({ where: { kind: "store_credit", customerId: c.customerId, status: "active" }, select: { id: true } });
  const cardId = have?.id ?? (await createCard(tx, by, { kind: "store_credit", initial: 0, customerId: c.customerId, expiresAt: null }));
  await postCard(tx, by, { cardId, kind: "refund", amount: c.amount, saleId: c.saleId, returnId: c.returnId, branchId: c.branchId, at: c.at });
  return cardId;
}

/** Balances that differ from their ledgers: always empty, or there is a bug. Ids only. */
export async function checkLedgers(tx: Tx): Promise<{ ledger: string; id: string }[]> {
  return tx.$queryRaw<{ ledger: string; id: string }[]>`
    with k as (select customer_id, sum(case when kind = 'gave' then amount else -amount end) as v from khata_entries group by 1),
         l as (select customer_id, sum(points) as v from loyalty_txns group by 1),
         s as (select supplier_id, sum(case when kind in ('opening', 'bill') then amount else -amount end) as v from supplier_entries group by 1),
         g as (select card_id, sum(amount) as v from gift_card_txns group by 1),
         i as (select plan_id, sum(amount) filter (where kind = 'paid') as paid, sum(amount) filter (where kind = 'returned') as returned from kisti_payments group by 1)
    select 'khata' as ledger, coalesce(b.customer_id, k.customer_id)::text as id from customer_balances b full join k on k.customer_id = b.customer_id where coalesce(b.due, 0) <> coalesce(k.v, 0)
    union all select 'loyalty', coalesce(b.customer_id, l.customer_id)::text from customer_balances b full join l on l.customer_id = b.customer_id where coalesce(b.points, 0) <> coalesce(l.v, 0)
    union all select 'supplier', coalesce(b.supplier_id, s.supplier_id)::text from supplier_balances b full join s on s.supplier_id = b.supplier_id where coalesce(b.payable, 0) <> coalesce(s.v, 0)
    union all select 'gift_card', c.id::text from gift_cards c left join g on g.card_id = c.id where c.balance <> coalesce(g.v, 0)
    union all select 'kisti', p.id::text from kisti_plans p left join i on i.plan_id = p.id where p.paid <> coalesce(i.paid, 0) or p.returned <> coalesce(i.returned, 0)
    union all select 'billing_credit', coalesce(b.tenant_id, c.tenant_id)::text from subscriptions b full join (select tenant_id, sum(delta) as v from billing_credit_ledger group by 1) c on c.tenant_id = b.tenant_id where coalesce(b.credit, 0) <> coalesce(c.v, 0)`;
}
