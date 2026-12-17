import type { PromotionView, TillPromotion } from "@devengine/contracts/promotions";
import { normCode, type CustomerGroup, type PromoInput, type PromoUsage, type Promotion } from "@devengine/core/promotions";
import { monthStart } from "@devengine/core/time";
import type { Tx } from "../../db/tenant-db.js";
import type { Who } from "../tenancy/who.js";

type Row = NonNullable<Awaited<ReturnType<Tx["promotion"]["findFirst"]>>>;
type Rule = Omit<Promotion, "id" | "name" | "nameBn" | "type" | "couponCode" | "usageLimit" | "perCustomerLimit" | "startsAt" | "endsAt" | "active" | "createdAt" | "archivedAt">;

export const toPromotion = (p: Row): Promotion => ({
  ...(p.rule as unknown as Rule), id: p.id, name: p.name, nameBn: p.nameBn ?? undefined, type: p.type as Promotion["type"], couponCode: p.couponCode, usageLimit: p.usageLimit, perCustomerLimit: p.perCustomerLimit,
  startsAt: p.startsAt.toISOString(), endsAt: p.endsAt?.toISOString() ?? null, active: p.active, createdAt: p.createdAt.toISOString(), archivedAt: p.archivedAt?.toISOString() ?? null,
});

/** With how often each was used and what it gave away, by sales that still stand. */
export async function findOffers(tx: Tx, where: object): Promise<PromotionView[]> {
  const rows = await tx.promotion.findMany({ where, orderBy: { id: "desc" } });
  const usesSince = async (since?: Date) => new Map((await tx.promotionRedemption.groupBy({ by: ["promotionId"], where: { promotionId: { in: rows.map((r) => r.id) }, releasedAt: null, ...(since ? { at: { gte: since } } : {}) }, _count: true, _sum: { amount: true } })).map((u) => [u.promotionId, { used: u._count, given: Number(u._sum.amount ?? 0) }]));
  const ever = await usesSince(), month = await usesSince(monthStart(new Date()));
  const none = { used: 0, given: 0 };
  return rows.map((r) => ({ ...toPromotion(r), ...(ever.get(r.id) ?? none), month: month.get(r.id) ?? none }));
}

const live = (now: Date) => ({ archivedAt: null, active: true, OR: [{ endsAt: null }, { endsAt: { gt: now } }] });

/** What a till needs to price a cart on its own: the offers that run now or soon, and who used the limited ones. */
export async function tillOffers(tx: Tx, who: Who): Promise<TillPromotion[]> {
  if (!who.has("promo.discount_rules") && !who.has("promo.coupons")) return [];
  const offers = await findOffers(tx, live(new Date()));
  const limited = offers.filter((o) => o.perCustomerLimit).map((o) => o.id);
  if (!limited.length) return offers;
  const uses = await tx.promotionRedemption.groupBy({ by: ["promotionId", "customerId"], where: { promotionId: { in: limited }, releasedAt: null, customerId: { not: null } }, _count: true });
  return offers.map((o) => (o.perCustomerLimit ? { ...o, usedBy: Object.fromEntries(uses.filter((u) => u.promotionId === o.id).map((u) => [u.customerId!, u._count])) } : o));
}

/**
 * Everything the engine needs to price a cart for this customer. `lock`: offers with a usage limit that could apply are
 * locked (by id), so two tills can't both take the last use; leave it out for a preview.
 */
export async function promoContext(tx: Tx, who: Who, i: { customerId: string | null; group: CustomerGroup | null; coupon: string | null; channel: "pos" | "online"; now: Date; lock: boolean }): Promise<Omit<PromoInput, "lines">> {
  const enabled = { rules: who.has("promo.discount_rules"), coupons: who.has("promo.coupons"), groups: who.has("customers.groups") };
  const code = i.coupon ? normCode(i.coupon) : null;
  const base: Omit<PromoInput, "lines"> = { promotions: [], usage: () => ({ total: 0, mine: 0 }), now: i.now, channel: i.channel, customerId: i.customerId, group: i.group, coupon: code, enabled };
  if (!enabled.rules && !code) return base;
  // A coupon that has ended is loaded too, so the answer can say why it doesn't work.
  const rows = await tx.promotion.findMany({ where: { archivedAt: null, OR: [{ couponCode: null, active: true, OR: [{ endsAt: null }, { endsAt: { gt: i.now } }] }, ...(code ? [{ couponCode: code }] : [])] }, orderBy: { id: "asc" } });
  // Codes can be used again after an offer ends: the running one wins.
  const coupons = rows.filter((r) => r.couponCode);
  const coupon = coupons.find((r) => r.active && (!r.endsAt || r.endsAt > i.now)) ?? coupons.at(-1);
  const offers = rows.filter((r) => !r.couponCode || r === coupon);
  const limited = offers.filter((r) => r.usageLimit || r.perCustomerLimit).map((r) => r.id);
  if (limited.length && i.lock) await tx.$queryRaw`select id from promotions where id = any(${limited}::uuid[]) order by id for update`;
  const uses = new Map<string, PromoUsage>();
  if (limited.length) {
    const rows = await tx.$queryRaw<{ id: string; total: number; mine: number }[]>`
      select promotion_id as id, count(*)::int as total, count(*) filter (where customer_id = ${i.customerId}::uuid)::int as mine from promotion_redemptions
       where promotion_id = any(${limited}::uuid[]) and released_at is null group by 1`;
    for (const r of rows) uses.set(r.id, r);
  }
  return { ...base, promotions: offers.map(toPromotion), usage: (id) => uses.get(id) ?? { total: 0, mine: 0 } };
}
