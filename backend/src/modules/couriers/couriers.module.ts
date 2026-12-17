import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Post, Put, Query, Req } from "@nestjs/common";
import { AreaQuery, CourierConnectInput } from "@devengine/contracts/delivery";
import { CourierHistoryQuery } from "@devengine/contracts/growth";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { CouriersService } from "./couriers.service.js";
import { HistoryService } from "./history.service.js";
import { CourierHttp } from "./http.js";
import { CourierRunner } from "./runner.js";
import { TenantVault } from "./vault.js";

const MANAGE = { feature: "delivery.courier_api", permission: "settings.manage", write: true } as const;

@Controller("t/:slug/couriers")
export class CouriersController {
  constructor(@Inject(CouriersService) private readonly svc: CouriersService, @Inject(HistoryService) private readonly past: HistoryService) {}

  @TenantRoute({ permission: "orders.view" })
  @Get()
  list(@Req() req: TenantRequest) {
    return this.svc.list(whoIs(req));
  }

  /** How parcels to a phone number ended at the shop's couriers, in their own words. */
  @TenantRoute({ feature: "delivery.courier_history", permission: "orders.view" })
  @Get("history")
  history(@Req() req: TenantRequest, @Query(new ZodPipe(CourierHistoryQuery)) q: CourierHistoryQuery) {
    return this.past.of(whoIs(req), q.phone);
  }

  @TenantRoute(MANAGE)
  @Post(":key/stores")
  @HttpCode(200)
  stores(@Req() req: TenantRequest, @Param("key") key: string, @Body(new ZodPipe(CourierConnectInput)) body: CourierConnectInput) {
    return this.svc.stores(whoIs(req), key, body);
  }

  @TenantRoute(MANAGE)
  @Put(":key")
  connect(@Req() req: TenantRequest, @Param("key") key: string, @Body(new ZodPipe(CourierConnectInput)) body: CourierConnectInput) {
    return this.svc.connect(whoIs(req), key, body);
  }

  /** Allowed after a downgrade too: a shop must be able to take its keys back. */
  @TenantRoute({ permission: "settings.manage" })
  @Delete(":key")
  disconnect(@Req() req: TenantRequest, @Param("key") key: string) {
    return this.svc.disconnect(whoIs(req), key);
  }

  @TenantRoute(MANAGE)
  @Post(":key/default")
  @HttpCode(200)
  makeDefault(@Req() req: TenantRequest, @Param("key") key: string) {
    return this.svc.makeDefault(whoIs(req), key);
  }

  @TenantRoute({ permission: "settings.manage" })
  @Get(":key/webhook")
  hook(@Req() req: TenantRequest, @Param("key") key: string) {
    return this.svc.hook(whoIs(req), key);
  }

  @TenantRoute({ feature: "delivery.courier_api", permission: "orders.ship" })
  @Get(":key/areas")
  areas(@Req() req: TenantRequest, @Param("key") key: string, @Query(new ZodPipe(AreaQuery)) q: AreaQuery) {
    return this.svc.areas(whoIs(req), key, q);
  }
}

@Module({ controllers: [CouriersController], providers: [CouriersService, HistoryService, CourierHttp, CourierRunner, TenantVault], exports: [CouriersService, HistoryService, CourierHttp, CourierRunner, TenantVault] })
export class CouriersModule {}
