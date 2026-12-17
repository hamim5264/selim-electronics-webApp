import { Body, Controller, Get, HttpCode, Inject, Module, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { ChallanCancel, ChallanInput, ChallanQuery, QuotationInput, QuotationQuery, QuoteProductInput, QuoteStatusInput } from "@devengine/contracts/quotations";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { ChallansService } from "./challans.service.js";
import { QuotationsService } from "./quotations.service.js";

const VIEW = { permission: "quotations.view" } as const;
const MAKE = { feature: "sales.quotations", permission: "quotations.create", write: true } as const;

@Controller("t/:slug")
export class QuotationsController {
  constructor(@Inject(QuotationsService) private readonly quotes: QuotationsService, @Inject(ChallansService) private readonly challans: ChallansService) {}

  @TenantRoute(VIEW)
  @Get("quotations")
  list(@Req() req: TenantRequest, @Query(new ZodPipe(QuotationQuery)) q: QuotationQuery) {
    return this.quotes.list(whoIs(req), q);
  }
  @TenantRoute(VIEW)
  @Get("quotations/:id")
  one(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.quotes.one(whoIs(req), id);
  }
  @TenantRoute(MAKE)
  @Idempotent()
  @Post("quotations")
  create(@Req() req: TenantRequest, @Body(new ZodPipe(QuotationInput)) body: QuotationInput) {
    return this.quotes.save(whoIs(req), body);
  }
  /** Whoever made it, or may edit everybody's. */
  @TenantRoute(MAKE)
  @Put("quotations/:id")
  update(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(QuotationInput)) body: QuotationInput) {
    return this.quotes.save(whoIs(req), body, id);
  }
  @TenantRoute(MAKE)
  @Post("quotations/:id/status")
  @HttpCode(200)
  status(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(QuoteStatusInput)) body: QuoteStatusInput) {
    return this.quotes.setStatus(whoIs(req), id, body.to);
  }
  @TenantRoute(MAKE)
  @Put("quotations/:id/lines/:pos/product")
  product(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Param("pos", ParseIntPipe) pos: number, @Body(new ZodPipe(QuoteProductInput)) body: QuoteProductInput) {
    return this.quotes.pickProduct(whoIs(req), id, pos, body.productId);
  }

  @TenantRoute(VIEW)
  @Get("challans")
  listChallans(@Req() req: TenantRequest, @Query(new ZodPipe(ChallanQuery)) q: ChallanQuery) {
    return this.challans.list(whoIs(req), q);
  }
  @TenantRoute(VIEW)
  @Get("challans/source")
  source(@Req() req: TenantRequest, @Query(new ZodPipe(ChallanQuery)) q: ChallanQuery) {
    return this.challans.source(whoIs(req), q);
  }
  @TenantRoute(VIEW)
  @Get("challans/:id")
  challan(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.challans.one(whoIs(req), id);
  }
  @TenantRoute(MAKE)
  @Idempotent()
  @Post("challans")
  send(@Req() req: TenantRequest, @Body(new ZodPipe(ChallanInput)) body: ChallanInput) {
    return this.challans.create(whoIs(req), body);
  }
  @TenantRoute({ permission: "quotations.edit", write: true })
  @Post("challans/:id/cancel")
  @HttpCode(200)
  cancel(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ChallanCancel)) body: ChallanCancel) {
    return this.challans.cancel(whoIs(req), id, body.reason);
  }
}

@Module({ controllers: [QuotationsController], providers: [QuotationsService, ChallansService, IdempotencyInterceptor] })
export class QuotationsModule {}
