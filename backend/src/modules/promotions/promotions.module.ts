import { Body, Controller, Get, HttpCode, Inject, Injectable, Module, Param, ParseUUIDPipe, Post, Put, Req } from "@nestjs/common";
import { PreviewInput, PromotionInput, PromotionStateInput, type PreviewView, type PromotionView } from "@devengine/contracts/promotions";
import { roundingStep } from "@devengine/contracts/shop-settings";
import { priceItems, promotionProblem } from "@devengine/core/promotions";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { findGroups } from "../customers/customers.service.js";
import { loadGoods, need, promoItem } from "../sales/goods.js";
import { readSettings } from "../shop-settings/shop-settings.service.js";
import { TenantRoute, check, type TenantRequest } from "../tenancy/tenant.guard.js";
import { auditAs, whoIs, type Who } from "../tenancy/who.js";
import { findOffers, promoContext, toPromotion } from "./offers.js";

/** Offers and coupons. What they take off a sale is worked out by the engine in packages/core, the same one the till runs. */
@Injectable()
export class PromotionsService {
  constructor(@Inject(TenantDb) private readonly db: TenantDb) {}

  list(): Promise<PromotionView[]> {
    return this.db.run((tx) => findOffers(tx, {}));
  }

  save(who: Who, i: PromotionInput, id?: string): Promise<PromotionView> {
    return this.db.run(async (tx) => {
      // One change at a time per shop: two people can't give the same code to two offers.
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`promotions:${who.tenantId}`}, 0))::text`;
      const before = id ? await tx.promotion.findFirst({ where: { id } }) : null;
      if (id && !before) throw new AppError("not_found", "Offer not found.");
      const others = i.couponCode ? (await tx.promotion.findMany({ where: { couponCode: i.couponCode, archivedAt: null } })).map(toPromotion) : [];
      const why = promotionProblem({ ...i, id }, others, new Date());
      if (why) throw new AppError("validation_failed", `${why}.`, [{ path: why.includes("already used") ? "couponCode" : "name", message: why }]);
      await this.exists(tx, i);
      const { name, nameBn, type, couponCode, usageLimit, perCustomerLimit, startsAt, endsAt, active, ...rule } = i;
      const data = {
        name, nameBn: nameBn ?? null, type, couponCode, usageLimit: usageLimit ?? null, perCustomerLimit: perCustomerLimit ?? null, startsAt: new Date(startsAt), endsAt: endsAt ? new Date(endsAt) : null, active,
        rule: JSON.parse(JSON.stringify(rule)) as JsonInput,
      };
      const row = before ? await tx.promotion.update({ where: { id: before.id }, data }) : await tx.promotion.create({ data: { id: newId(), tenantId: who.tenantId, ...data } });
      await auditAs(tx, who, before ? "promo.update" : "promo.create", `promotion:${row.id}`, { type, coupon: !!couponCode, active });
      return (await findOffers(tx, { id: row.id }))[0];
    });
  }

  setState(who: Who, id: string, to: PromotionStateInput): Promise<PromotionView> {
    return this.db.run(async (tx) => {
      await tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`promotions:${who.tenantId}`}, 0))::text`;
      const p = await tx.promotion.findFirst({ where: { id } });
      if (!p) throw new AppError("not_found", "Offer not found.");
      if (to.archived === false && p.couponCode) {
        const why = promotionProblem(toPromotion(p), (await tx.promotion.findMany({ where: { couponCode: p.couponCode, archivedAt: null } })).map(toPromotion), new Date());
        if (why) throw new AppError("already_exists", `${why}.`);
      }
      await tx.promotion.update({ where: { id }, data: { ...(to.active === undefined ? {} : { active: to.active }), ...(to.archived === undefined ? {} : { archivedAt: to.archived ? new Date() : null }) } });
      await auditAs(tx, who, to.archived === undefined ? (to.active ? "promo.resume" : "promo.pause") : to.archived ? "promo.archive" : "promo.restore", `promotion:${id}`);
      return (await findOffers(tx, { id }))[0];
    });
  }

  /** What a cart would cost, with the offers that apply. Takes nothing and locks nothing. */
  preview(who: Who, i: PreviewInput): Promise<PreviewView> {
    return this.db.run(async (tx) => {
      const goods = await loadGoods(tx, i.lines.map((l) => l.productId));
      const customer = i.customerId ? await tx.customer.findFirst({ where: { id: i.customerId } }) : null;
      const group = customer?.groupId ? ((await findGroups(tx)).find((g) => g.id === customer.groupId) ?? null) : null;
      const ctx = await promoContext(tx, who, { customerId: customer?.id ?? null, group, coupon: i.couponCode ?? null, channel: i.channel, now: new Date(), lock: false });
      const step = roundingStep((await readSettings(tx, who.tenantId)).language.value);
      const r = priceItems(i.lines.map((l) => promoItem(need(goods, l.productId), l)), i.cartDiscount, { rounding: step > 0, step: step === 5 ? 5 : 1 }, ctx);
      return { perLine: r.lines.map((l) => l.promoDiscount), promotions: r.promos, coupon: r.coupon, subtotal: r.subtotal, discountTotal: r.discountTotal, vatTotal: r.vatTotal, sdTotal: r.sdTotal, rounding: r.rounding, total: r.total };
    });
  }

  private async exists(tx: Tx, i: PromotionInput): Promise<void> {
    const { productIds = [], categoryIds = [], brandIds = [] } = i.scope;
    const groups = i.customerGroupIds ?? [];
    const all: [string[], (ids: string[]) => Promise<number>, string][] = [
      [productIds, (ids) => tx.product.count({ where: { id: { in: ids } } }), "Product"], [categoryIds, (ids) => tx.category.count({ where: { id: { in: ids } } }), "Category"],
      [brandIds, (ids) => tx.brand.count({ where: { id: { in: ids } } }), "Brand"], [groups, (ids) => tx.customerGroup.count({ where: { id: { in: ids } } }), "Customer group"],
    ];
    for (const [ids, count, what] of all) if (ids.length && (await count([...new Set(ids)])) !== new Set(ids).size) throw new AppError("not_found", `${what} not found.`);
  }
}

/** Automatic offers and coupons are sold apart: which one this is decides the feature it needs. */
const needsPlan = (req: TenantRequest, i: PromotionInput) => check({ feature: i.couponCode ? "promo.coupons" : "promo.discount_rules", write: true }, req.tenantState!, "all");

@Controller("t/:slug/promotions")
export class PromotionsController {
  constructor(@Inject(PromotionsService) private readonly svc: PromotionsService) {}

  @TenantRoute({ permission: "promotions.view" })
  @Get()
  list() {
    return this.svc.list();
  }

  @TenantRoute({ permission: "promotions.create", write: true })
  @Post()
  create(@Req() req: TenantRequest, @Body(new ZodPipe(PromotionInput)) body: PromotionInput) {
    needsPlan(req, body);
    return this.svc.save(whoIs(req), body);
  }

  @TenantRoute({ permission: "pos.view" })
  @Post("preview")
  @HttpCode(200)
  preview(@Req() req: TenantRequest, @Body(new ZodPipe(PreviewInput)) body: PreviewInput) {
    return this.svc.preview(whoIs(req), body);
  }

  @TenantRoute({ permission: "promotions.edit", write: true })
  @Put(":id")
  update(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(PromotionInput)) body: PromotionInput) {
    needsPlan(req, body);
    return this.svc.save(whoIs(req), body, id);
  }

  @TenantRoute({ permission: "promotions.edit", write: true })
  @Post(":id/state")
  @HttpCode(200)
  state(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(PromotionStateInput)) body: PromotionStateInput) {
    return this.svc.setState(whoIs(req), id, body);
  }
}

@Module({ controllers: [PromotionsController], providers: [PromotionsService] })
export class PromotionsModule {}
