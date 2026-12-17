import { starsOf } from "@devengine/core/growth";
import type { PublicReviews } from "@devengine/contracts/sales-pages";
import type { Tx } from "../../db/tenant-db.js";
import { readGrowth } from "../growth/settings.js";
import type { OrderRow } from "../orders/order-view.js";

const SHOWN = 20;
/** Approved reviews of one product. Nothing at all while there are none: no stars without a buyer behind them. */
export async function reviewsOf(tx: Tx, productId: string): Promise<PublicReviews | undefined> {
  if (!(await readGrowth(tx)).reviews.on) return undefined;
  const where = { productId, status: "approved" }, sum = await tx.productReview.aggregate({ where, _count: true, _sum: { stars: true } });
  const rows = sum._count ? await tx.productReview.findMany({ where, orderBy: [{ at: "desc" }, { id: "desc" }], take: SHOWN, select: { name: true, stars: true, text: true, at: true } }) : [];
  return { count: sum._count, stars: starsOf(sum._count, sum._sum.stars ?? 0), items: rows.map((r) => ({ ...r, at: r.at.toISOString() })) };
}
/** What the buyer of an order that arrived can write about: products as the website shows them. */
export async function reviewable(tx: Tx, o: OrderRow): Promise<{ productId: string; name: string; done: boolean }[]> {
  if (o.status !== "delivered" || !(await readGrowth(tx)).reviews.on) return [];
  const items = await tx.product.findMany({ where: { id: { in: o.lines.map((l) => l.productId) } }, select: { id: true, nameEn: true, parent: { select: { id: true, nameEn: true } } } });
  const done = new Set((await tx.productReview.findMany({ where: { orderId: o.id }, select: { productId: true } })).map((r) => r.productId));
  return [...new Map(items.map((p) => p.parent ?? p).map((p) => [p.id, p])).values()].map((p) => ({ productId: p.id, name: p.nameEn, done: done.has(p.id) }));
}
