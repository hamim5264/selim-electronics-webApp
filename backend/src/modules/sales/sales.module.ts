import { Body, Controller, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Query, Req } from "@nestjs/common";
import { ApprovalInput, ExchangeInput, ReturnInput, SaleInput, SaleQuery, VoidInput } from "@devengine/contracts/sales";
import { AppError } from "../../common/errors/app-error.js";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { ApprovalsService } from "./approvals.service.js";
import { SalesService } from "./sales.service.js";

const SELL = { feature: "pos.core", permission: "pos.create", write: true, money: true } as const;
const RETURN = { feature: "pos.returns", permission: "pos.create", write: true, money: true } as const;

@Controller("t/:slug")
export class SalesController {
  constructor(@Inject(SalesService) private readonly svc: SalesService, @Inject(ApprovalsService) private readonly approvals: ApprovalsService) {}

  @TenantRoute(SELL)
  @Idempotent()
  @Post("sales")
  complete(@Req() req: TenantRequest, @Body(new ZodPipe(SaleInput)) body: SaleInput) {
    return this.svc.complete(whoIs(req), body);
  }

  @TenantRoute({ permission: "sales.view" })
  @Get("sales")
  list(@Req() req: TenantRequest, @Query(new ZodPipe(SaleQuery)) q: SaleQuery) {
    return this.svc.list(whoIs(req), q);
  }

  @TenantRoute({ permission: "pos.create" })
  @Get("sales/lookup")
  lookup(@Req() req: TenantRequest, @Query("q") q?: string) {
    return this.svc.lookup(whoIs(req), String(q ?? "").slice(0, 100));
  }

  @TenantRoute({ permission: "sales.view" })
  @Get("sales/:id")
  detail(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.detail(whoIs(req), id);
  }

  @TenantRoute({ permission: "sales.view" })
  @Get("sales/:id/receipt")
  receipt(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.receipt(whoIs(req), id);
  }

  @TenantRoute(RETURN)
  @Idempotent()
  @Post("sales/:id/returns")
  giveBack(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ReturnInput)) body: ReturnInput) {
    return this.svc.giveBack(whoIs(req), id, body);
  }

  @TenantRoute(RETURN)
  @Idempotent()
  @Post("sales/:id/exchange")
  exchange(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ExchangeInput)) body: ExchangeInput) {
    return this.svc.exchange(whoIs(req), id, body);
  }

  /** Roles with `sales.void` do it themselves; anyone else who sells needs an approval. */
  @TenantRoute(SELL)
  @Idempotent()
  @Post("sales/:id/void")
  @HttpCode(200)
  void(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(VoidInput)) body: VoidInput) {
    return this.svc.void(whoIs(req), id, body);
  }

  @TenantRoute({ permission: "sales.view_all", write: true })
  @Post("sales/:id/review")
  @HttpCode(200)
  review(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.review(whoIs(req), id);
  }

  @TenantRoute({ feature: "pos.manager_pin", permission: "pos.create", write: true })
  @Post("approvals")
  approve(@Req() req: TenantRequest, @Body(new ZodPipe(ApprovalInput)) body: ApprovalInput) {
    if (req.support) throw new AppError("forbidden", "Support can't ask for approvals.", { reason: "support_not_allowed" });
    return this.approvals.approve(whoIs(req), body);
  }
}

@Module({ controllers: [SalesController], providers: [SalesService, ApprovalsService, IdempotencyInterceptor], exports: [SalesService] })
export class SalesModule {}
