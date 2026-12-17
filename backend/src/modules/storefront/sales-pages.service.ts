import { Inject, Injectable } from "@nestjs/common";
import type { ReviewInput, ReviewView, SalesPageDoc, SalesPageFull, SalesPageInput, SalesPagePublic, SalesPageRow } from "@devengine/contracts/sales-pages";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { findOrders } from "../orders/order-view.js";
import { publicUrl } from "../tenancy/store-reader.js";
import { auditAs, type Who } from "../tenancy/who.js";
import { reviewable } from "./reviews.js";
import type { StoreVisit } from "./store-guard.js";
import { StoreService } from "./store.service.js";

const MOST = 200;
const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
type Row = Awaited<ReturnType<Tx["salesPage"]["findMany"]>>[number] & { product: { nameEn: string } };
const WITH = { product: { select: { nameEn: true } } } as const;

/** Pages that sell one product, and what buyers say about products. */
@Injectable()
export class SalesPagesService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb, @Inject(StoreService) private readonly store: StoreService, @Inject(ENV) private readonly env: Env) {}

  private full = (url: string, r: Row): SalesPageFull => ({ id: r.id, slug: r.slug, title: r.title, productId: r.productId, productName: r.product.nameEn, published: r.published, version: r.version, updatedAt: r.updatedAt.toISOString(), url: `${url}/l/${r.slug}`, doc: r.doc as unknown as SalesPageDoc });
  list(who: Who, slug: string): Promise<SalesPageRow[]> {
    return this.db.run(async (tx) => {
      const url = await publicUrl(tx, this.env, who.has, slug);
      return (await tx.salesPage.findMany({ include: WITH, orderBy: { updatedAt: "desc" } })).map((r) => { const { doc: _, ...row } = this.full(url, r); return row; });
    });
  }
  get(who: Who, slug: string, id: string): Promise<SalesPageFull> {
    return this.db.run((tx) => this.one(tx, who, slug, id));
  }
  private async one(tx: Tx, who: Who, slug: string, id: string): Promise<SalesPageFull> {
    const r = await tx.salesPage.findFirst({ where: { id }, include: WITH });
    if (!r) throw new AppError("not_found", "Page not found.");
    return this.full(await publicUrl(tx, this.env, who.has, slug), r);
  }

  async save(who: Who, shop: string, id: string, i: SalesPageInput): Promise<SalesPageFull> {
    try {
      return await this.db.run(async (tx) => {
        const p = await tx.product.findFirst({ where: { id: i.productId, archivedAt: null }, select: { parentId: true, onlinePublished: true, onlineSlug: true } });
        if (!p) throw new AppError("not_found", "Product not found.");
        if (p.parentId) throw new AppError("validation_failed", "Choose the product itself, not one of its sizes or colours.", [{ path: "productId", message: "wrong" }]);
        if (i.published && !p.onlinePublished) throw new AppError("validation_failed", "Show this product on the website first.", [{ path: "productId", message: "wrong" }]);
        const slug = i.slug || slugOf(i.title) || p.onlineSlug.slice(0, 60) || id.slice(0, 8), data = { slug, title: i.title, productId: i.productId, doc: i.doc as unknown as JsonInput, published: i.published };
        const old = await tx.salesPage.findFirst({ where: { id }, select: { version: true } });
        if ((old?.version ?? 0) !== i.seen) throw new AppError("version_conflict", "Somebody else changed this page. Open it again.");
        if (old) {
          if (!(await tx.salesPage.updateMany({ where: { id, version: i.seen }, data: { ...data, version: i.seen + 1 } })).count) throw new AppError("version_conflict", "Somebody else changed this page. Open it again.");
        } else {
          if ((await tx.salesPage.count()) >= MOST) throw new AppError("validation_failed", `A shop can have up to ${MOST} sales pages.`);
          await tx.salesPage.create({ data: { id, tenantId: who.tenantId, ...data, version: 1 } });
        }
        await auditAs(tx, who, "sales_page.save", `sales_page:${id}`, { slug, published: i.published });
        return this.one(tx, who, shop, id);
      });
    } catch (e) {
      throw isUniqueClash(e) ? new AppError("already_exists", "Another page has this address.", [{ path: "slug", message: "wrong" }]) : e;
    }
  }
  remove(who: Who, id: string): Promise<void> {
    return this.db.run(async (tx) => {
      if (!(await tx.salesPage.deleteMany({ where: { id } })).count) throw new AppError("not_found", "Page not found.");
      await auditAs(tx, who, "sales_page.remove", `sales_page:${id}`);
    });
  }

  /** For visitors. The product must still be sold on the website; its price and stock are today's. */
  shown(v: StoreVisit, slug: string): Promise<SalesPagePublic> {
    return this.db.run(async (tx) => {
      const r = v.who.has("storefront.builder") ? await tx.salesPage.findFirst({ where: { slug: slug.toLowerCase(), published: true } }) : null;
      if (!r) throw new AppError("not_found", "Page not found.");
      return { slug: r.slug, title: r.title, doc: r.doc as unknown as SalesPageDoc, product: await this.store.detail(tx, v.who, { ids: [r.productId] }), updatedAt: r.updatedAt.toISOString() };
    });
  }

  // ── reviews ───────────────────────────────────────────────────────────────────────────
  /** Only with the order's own link, only once it arrived, once per product. */
  async review(v: StoreVisit, token: string, i: ReviewInput): Promise<void> {
    await this.db.run(async (tx) => {
      const [o] = /^[A-Za-z0-9]{16,64}$/.test(token) ? await findOrders(tx, { trackToken: token }, 1) : [];
      if (!o) throw new AppError("not_found", "Order not found.");
      const p = (await reviewable(tx, o)).find((x) => x.productId === i.productId);
      if (!p) throw new AppError("validation_failed", "You can write about a product after it was delivered.");
      const { count } = await tx.productReview.createMany({ data: [{ id: newId(), tenantId: v.tenantId, productId: i.productId, orderId: o.id, name: o.name.split(/\s+/)[0].slice(0, 60), stars: i.stars, text: i.text }], skipDuplicates: true });
      if (!count) throw new AppError("already_exists", "You have already written about this product. Thank you!");
    });
  }
  reviews(status: ReviewView["status"]): Promise<ReviewView[]> {
    return this.db.run(async (tx) => (await tx.productReview.findMany({ where: { status }, include: { product: { select: { nameEn: true } }, order: { select: { orderNo: true } } }, orderBy: [{ at: "desc" }, { id: "desc" }], take: 200 }))
      .map((r) => ({ id: r.id, productId: r.productId, productName: r.product.nameEn, orderNo: r.order.orderNo, name: r.name, stars: r.stars, text: r.text, status: r.status as ReviewView["status"], at: r.at.toISOString(), by: r.byName })));
  }
  /** A shop can hide a review, never change one. */
  decide(who: Who, id: string, approve: boolean): Promise<void> {
    return this.db.run(async (tx) => {
      const status = approve ? "approved" : "refused";
      if (!(await tx.productReview.updateMany({ where: { id }, data: { status, decidedAt: new Date(), byName: who.name } })).count) throw new AppError("not_found", "Review not found.");
      await auditAs(tx, who, `review.${status}`, `review:${id}`);
    });
  }
}
