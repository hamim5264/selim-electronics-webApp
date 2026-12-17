import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Req } from "@nestjs/common";
import { TicketCreateInput, TicketMessageInput } from "@devengine/contracts/engage";
import { AppError } from "../../common/errors/app-error.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { SupportService, type Asker } from "./support.service.js";

/** Owners and people who manage settings see every ticket; others only the ones they opened. */
function asker(req: TenantRequest): Asker {
  if (req.support) throw new AppError("forbidden", "Support answers tickets in Super Admin.", { reason: "support_not_allowed" });
  const m = req.member!;
  const perms = req.permissions ?? [];
  return {
    userId: m.userId, name: m.name, seesAll: m.isOwner || perms.includes("*") || perms.includes("settings.manage"),
    prioritySupport: req.tenantState!.effective.features.has("support.priority"),
  };
}

// No requirement on these routes: a restricted or suspended shop must still be able to reach support.
@Controller("t/:slug/tickets")
export class SupportController {
  constructor(@Inject(SupportService) private readonly svc: SupportService) {}

  @TenantRoute()
  @Get()
  list(@Req() req: TenantRequest) {
    return this.svc.list(asker(req));
  }

  @TenantRoute()
  @Post()
  create(@Req() req: TenantRequest, @Body(new ZodPipe(TicketCreateInput)) body: TicketCreateInput) {
    return this.svc.create(asker(req), body);
  }

  @TenantRoute()
  @Post(":id/messages")
  reply(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(TicketMessageInput)) body: TicketMessageInput) {
    return this.svc.reply(asker(req), id, body.body);
  }

  @TenantRoute()
  @Post(":id/close")
  @HttpCode(200)
  close(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.close(asker(req), id);
  }
}
