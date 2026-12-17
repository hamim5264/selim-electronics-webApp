import { Body, Controller, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from "@nestjs/common";
import { KistiChange, KistiCloseInput, KistiInput, KistiPayInput, KistiQuery, KistiRemindInput } from "@devengine/contracts/kisti";
import type { Response } from "express";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { MessagesModule, sendPhoto } from "../khata/khata.module.js";
import { TenantRoute, check, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { KistiService } from "./kisti.service.js";

const VIEW = { permission: "installments.view" } as const;
const MAKE = { feature: "sales.installments", permission: "installments.create", write: true } as const;
const EDIT = { feature: "sales.installments", permission: "installments.edit", write: true } as const;

// Reading and taking money need no plan feature: after a downgrade the shop still collects what it is owed.
@Controller("t/:slug/kisti")
export class KistiController {
  constructor(@Inject(KistiService) private readonly svc: KistiService) {}

  @TenantRoute(VIEW)
  @Get()
  list(@Req() req: TenantRequest, @Query(new ZodPipe(KistiQuery)) q: KistiQuery) {
    return this.svc.list(whoIs(req), q);
  }

  @TenantRoute(VIEW)
  @Get("for-sale/:saleId")
  offer(@Req() req: TenantRequest, @Param("saleId", ParseUUIDPipe) saleId: string) {
    return this.svc.offer(whoIs(req), saleId);
  }

  @TenantRoute(VIEW)
  @Get(":id")
  detail(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.detail(whoIs(req), id);
  }

  @TenantRoute({ permission: "installments.create" })
  @Get(":id/photo")
  async photo(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    sendPhoto(res, await this.svc.photo(whoIs(req), id));
  }

  @TenantRoute({ ...MAKE, money: true })
  @Idempotent()
  @Post()
  create(@Req() req: TenantRequest, @Body(new ZodPipe(KistiInput)) body: KistiInput) {
    return this.svc.create(whoIs(req), body);
  }

  @TenantRoute(EDIT)
  @Put(":id")
  change(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(KistiChange)) body: KistiChange) {
    return this.svc.change(whoIs(req), id, body);
  }

  @TenantRoute({ permission: "installments.create", write: true, money: true })
  @Idempotent()
  @Post(":id/pay")
  pay(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(KistiPayInput)) body: KistiPayInput) {
    return this.svc.pay(whoIs(req), id, body);
  }

  @TenantRoute({ permission: "installments.edit", write: true, money: true })
  @Idempotent()
  @Post(":id/close")
  @HttpCode(200)
  close(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(KistiCloseInput)) body: KistiCloseInput) {
    return this.svc.close(whoIs(req), id, body);
  }

  @TenantRoute(MAKE)
  @Idempotent()
  @Post(":id/remind")
  @HttpCode(200)
  remind(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(KistiRemindInput)) body: KistiRemindInput) {
    check({ feature: body.channel === "sms" ? "khata.reminders_sms" : "khata.reminders_whatsapp", write: true }, req.tenantState!, req.permissions?.includes("*") ? "all" : (req.permissions ?? []));
    return this.svc.remindNow(whoIs(req), id, body.channel);
  }
}

/** The service alone, for the morning reminders (the worker has no web routes). */
@Module({ imports: [MessagesModule], providers: [KistiService], exports: [KistiService] })
export class KistiServicesModule {}
@Module({ imports: [KistiServicesModule], controllers: [KistiController], providers: [IdempotencyInterceptor] })
export class KistiModule {}
