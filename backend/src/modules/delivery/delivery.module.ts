import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from "@nestjs/common";
import { BlockInput, CodQuery, DisputeInput, DisputeUpdate, PayoutInput, PerformanceQuery, StatementInput, ZoneInput } from "@devengine/contracts/delivery";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { CouriersModule } from "../couriers/couriers.module.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { DeliveryService } from "./delivery.service.js";

const VIEW = { permission: "orders.view" } as const;
const SETTINGS = { feature: "delivery.manual", permission: "settings.manage", write: true } as const;
const MONEY = { feature: "delivery.cod_reconcile", permission: "expenses.create", write: true } as const;
const DISPUTE = { feature: "delivery.cod_reconcile", permission: "orders.ship", write: true } as const;
const EDIT = { feature: "orders.inbox", permission: "orders.edit", write: true } as const;

@Controller("t/:slug/delivery")
export class DeliveryController {
  constructor(@Inject(DeliveryService) private readonly svc: DeliveryService) {}

  /** Zones, couriers and blocked numbers: what the order screens need before they open. */
  @TenantRoute(VIEW)
  @Get()
  setup(@Req() req: TenantRequest) {
    return this.svc.setup(whoIs(req));
  }

  @TenantRoute(SETTINGS)
  @Post("zones")
  addZone(@Req() req: TenantRequest, @Body(new ZodPipe(ZoneInput)) body: ZoneInput) {
    return this.svc.saveZone(whoIs(req), body);
  }
  @TenantRoute(SETTINGS)
  @Put("zones/:id")
  saveZone(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ZoneInput)) body: ZoneInput) {
    return this.svc.saveZone(whoIs(req), body, id);
  }
  @TenantRoute(SETTINGS)
  @Delete("zones/:id")
  removeZone(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.removeZone(whoIs(req), id);
  }

  @TenantRoute(VIEW)
  @Get("cod")
  cod(@Req() req: TenantRequest, @Query(new ZodPipe(CodQuery)) q: CodQuery) {
    return this.svc.cod(whoIs(req), q);
  }
  @TenantRoute(VIEW)
  @Get("payouts")
  payouts(@Req() req: TenantRequest) {
    return this.svc.payouts(whoIs(req));
  }
  @TenantRoute(MONEY)
  @Post("payouts/preview")
  @HttpCode(200)
  preview(@Body(new ZodPipe(StatementInput)) body: StatementInput) {
    return this.svc.preview(body);
  }
  @TenantRoute({ ...MONEY, money: true })
  @Idempotent()
  @Post("payouts")
  importPayout(@Req() req: TenantRequest, @Body(new ZodPipe(PayoutInput)) body: PayoutInput) {
    return this.svc.importPayout(whoIs(req), body);
  }
  @TenantRoute(VIEW)
  @Get("performance")
  performance(@Req() req: TenantRequest, @Query(new ZodPipe(PerformanceQuery)) q: { days: number }) {
    return this.svc.performance(whoIs(req), q.days);
  }

  @TenantRoute(VIEW)
  @Get("disputes")
  disputes(@Req() req: TenantRequest) {
    return this.svc.disputes(whoIs(req));
  }
  @TenantRoute(DISPUTE)
  @Idempotent()
  @Post("disputes")
  openDispute(@Req() req: TenantRequest, @Body(new ZodPipe(DisputeInput)) body: DisputeInput) {
    return this.svc.openDispute(whoIs(req), body);
  }
  @TenantRoute(DISPUTE)
  @Patch("disputes/:id")
  updateDispute(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(DisputeUpdate)) body: DisputeUpdate) {
    return this.svc.updateDispute(whoIs(req), id, body);
  }

  @TenantRoute(EDIT)
  @Post("blocklist")
  block(@Req() req: TenantRequest, @Body(new ZodPipe(BlockInput)) body: BlockInput) {
    return this.svc.block(whoIs(req), body);
  }
  @TenantRoute(EDIT)
  @Delete("blocklist/:phone")
  unblock(@Req() req: TenantRequest, @Param("phone") phone: string) {
    return this.svc.unblock(whoIs(req), phone);
  }
}

@Module({ imports: [CouriersModule], controllers: [DeliveryController], providers: [DeliveryService, IdempotencyInterceptor] })
export class DeliveryModule {}
