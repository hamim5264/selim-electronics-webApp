import { Body, Controller, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { AccountInput, EntryInput, EntryReverse, StatementQuery } from "@devengine/contracts/accounts";
import { Idempotent, IdempotencyInterceptor } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";
import { AccountsService } from "./accounts.service.js";
import { EntriesService } from "./entries.service.js";

const VIEW = { permission: "accounts.view" } as const;
const EDIT = { feature: "money.accounts", permission: "accounts.edit", write: true, money: true } as const;

@Controller("t/:slug")
export class AccountsController {
  constructor(@Inject(AccountsService) private readonly svc: AccountsService, @Inject(EntriesService) private readonly entries: EntriesService) {}

  @TenantRoute(VIEW)
  @Get("accounts")
  all(@Req() req: TenantRequest) {
    return this.svc.all(whoIs(req));
  }

  @TenantRoute(EDIT)
  @Idempotent()
  @Post("accounts")
  create(@Req() req: TenantRequest, @Body(new ZodPipe(AccountInput)) body: AccountInput) {
    return this.svc.save(whoIs(req), body);
  }

  @TenantRoute(EDIT)
  @Put("accounts/:id")
  update(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(AccountInput)) body: AccountInput) {
    return this.svc.save(whoIs(req), body, id);
  }

  @TenantRoute(EDIT)
  @Post("accounts/:id/close")
  @HttpCode(200)
  close(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.archive(whoIs(req), id, true);
  }
  @TenantRoute(EDIT)
  @Post("accounts/:id/reopen")
  @HttpCode(200)
  reopen(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.archive(whoIs(req), id, false);
  }

  @TenantRoute(VIEW)
  @Get("accounts/:id/statement")
  statement(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Query(new ZodPipe(StatementQuery)) q: StatementQuery) {
    return this.svc.statement(whoIs(req), id, q);
  }

  @TenantRoute({ feature: "money.accounts", permission: "accounts.create", write: true, money: true })
  @Idempotent()
  @Post("account-entries")
  add(@Req() req: TenantRequest, @Body(new ZodPipe(EntryInput)) body: EntryInput) {
    return this.entries.add(whoIs(req), body);
  }

  @TenantRoute({ permission: "accounts.edit", write: true, money: true })
  @Idempotent()
  @Post("account-entries/:groupId/reverse")
  @HttpCode(200)
  reverse(@Req() req: TenantRequest, @Param("groupId", ParseUUIDPipe) groupId: string, @Body(new ZodPipe(EntryReverse)) body: EntryReverse) {
    return this.entries.reverse(whoIs(req), groupId, body.reason);
  }

  /** Management view: what the shop has and owes right now. */
  @TenantRoute({ feature: "money.accounts", permission: "reports.profit.view" })
  @Get("finance/balance")
  balance(@Req() req: TenantRequest) {
    return this.svc.overview(whoIs(req));
  }
}

@Module({ controllers: [AccountsController], providers: [AccountsService, EntriesService, IdempotencyInterceptor] })
export class AccountsModule {}
