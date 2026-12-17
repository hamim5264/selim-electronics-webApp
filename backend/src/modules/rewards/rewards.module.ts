import { Body, Controller, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Query, Req } from "@nestjs/common";
import { ReasonInput } from "@devengine/contracts/khata";
import { CardLookup, GiftCardInput, GiftCardQuery, PointsInput, TopUpInput } from "@devengine/contracts/rewards";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { RewardsService } from "./rewards.service.js";

const CARDS = { feature: "promo.gift_cards", permission: "promotions.create", write: true, money: true } as const;

// Reading needs no plan feature: cards and points people already have are still owed after a downgrade.
@Controller("t/:slug")
export class RewardsController {
  constructor(@Inject(RewardsService) private readonly svc: RewardsService) {}

  @TenantRoute({ permission: "promotions.view" })
  @Get("gift-cards")
  cards(@Query(new ZodPipe(GiftCardQuery)) q: GiftCardQuery) {
    return this.svc.cards(q);
  }

  /** The till: is this card good, and for how much. */
  @TenantRoute({ permission: "pos.create" })
  @Post("gift-cards/lookup")
  @HttpCode(200)
  lookup(@Req() req: TenantRequest, @Body(new ZodPipe(CardLookup)) body: CardLookup) {
    return this.svc.lookup(whoIs(req), body.code);
  }

  @TenantRoute({ permission: "promotions.view" })
  @Get("gift-cards/:code")
  card(@Param("code") code: string) {
    return this.svc.card(code);
  }

  @TenantRoute(CARDS)
  @Idempotent()
  @Post("gift-cards")
  issue(@Req() req: TenantRequest, @Body(new ZodPipe(GiftCardInput)) body: GiftCardInput) {
    return this.svc.issue(whoIs(req), body);
  }

  @TenantRoute(CARDS)
  @Idempotent()
  @Post("gift-cards/:id/topup")
  topUp(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TopUpInput)) body: TopUpInput) {
    return this.svc.topUp(whoIs(req), id, body);
  }

  @TenantRoute({ permission: "promotions.edit", write: true, money: true })
  @Idempotent()
  @Post("gift-cards/:id/void")
  voidCard(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ReasonInput)) body: ReasonInput) {
    return this.svc.voidCard(whoIs(req), id, body);
  }

  @TenantRoute({ permission: "promotions.view" })
  @Get("loyalty")
  loyalty() {
    return this.svc.loyalty();
  }

  @TenantRoute({ feature: "promo.loyalty", permission: "promotions.edit", write: true, money: true })
  @Idempotent()
  @Post("loyalty/adjust")
  @HttpCode(200)
  adjust(@Req() req: TenantRequest, @Body(new ZodPipe(PointsInput)) body: PointsInput) {
    return this.svc.adjust(whoIs(req), body);
  }
}

@Module({ controllers: [RewardsController], providers: [RewardsService, IdempotencyInterceptor], exports: [RewardsService] })
export class RewardsModule {}
