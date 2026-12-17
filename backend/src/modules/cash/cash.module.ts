import { Body, Controller, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { CashMoveInput, RegisterInput, SessionCloseInput, SessionOpenInput, SessionQuery } from "@devengine/contracts/cash";
import { ArchiveInput } from "@devengine/contracts/catalogue";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { CashService } from "./cash.service.js";

const CHANGE = { feature: "pos.register_sessions", permission: "cash.open_close", write: true, money: true } as const;
const MANAGE = { permission: "settings.manage", write: true } as const;

@Controller("t/:slug")
export class CashController {
  constructor(@Inject(CashService) private readonly svc: CashService) {}

  @TenantRoute()
  @Get("registers")
  registers() {
    return this.svc.registers();
  }

  @TenantRoute(MANAGE)
  @Idempotent()
  @Post("registers")
  createRegister(@Req() req: TenantRequest, @Body(new ZodPipe(RegisterInput)) body: RegisterInput) {
    return this.svc.saveRegister(whoIs(req), body);
  }

  @TenantRoute(MANAGE)
  @Put("registers/:id")
  updateRegister(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(RegisterInput)) body: RegisterInput) {
    return this.svc.saveRegister(whoIs(req), body, id);
  }

  @TenantRoute(MANAGE)
  @Post("registers/:id/archive")
  @HttpCode(200)
  archiveRegister(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ArchiveInput)) body: ArchiveInput) {
    return this.svc.archiveRegister(whoIs(req), id, body.archived);
  }

  // Reading needs no plan feature: after a downgrade the shop still sees its old Z-reports.
  @TenantRoute({ permission: "cash.view" })
  @Get("register-sessions")
  sessions(@Req() req: TenantRequest, @Query(new ZodPipe(SessionQuery)) q: SessionQuery) {
    return this.svc.sessions(whoIs(req), q);
  }

  /** One session with its figures: the X-report while it's open, the Z-report once it's closed. */
  @TenantRoute({ permission: "cash.view" })
  @Get("register-sessions/:id")
  session(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.session(whoIs(req), id);
  }

  @TenantRoute(CHANGE)
  @Idempotent()
  @Post("register-sessions")
  open(@Req() req: TenantRequest, @Body(new ZodPipe(SessionOpenInput)) body: SessionOpenInput) {
    return this.svc.open(whoIs(req), body);
  }

  @TenantRoute(CHANGE)
  @Idempotent()
  @Post("register-sessions/:id/cash")
  move(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(CashMoveInput)) body: CashMoveInput) {
    return this.svc.move(whoIs(req), id, body);
  }

  @TenantRoute(CHANGE)
  @Idempotent()
  @Post("register-sessions/:id/close")
  @HttpCode(200)
  close(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(SessionCloseInput)) body: SessionCloseInput) {
    return this.svc.close(whoIs(req), id, body);
  }
}

@Module({ controllers: [CashController], providers: [CashService, IdempotencyInterceptor] })
export class CashModule {}
