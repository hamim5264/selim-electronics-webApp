import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, Put, Query, Req } from "@nestjs/common";
import { ActivityQuery, InviteInput, MemberUpdate, RoleInput } from "@devengine/contracts/staff";
import { AppError } from "../../common/errors/app-error.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { RateLimitModule } from "../../common/rate-limit.js";
import { SmsModule } from "../auth/sms.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs, type Who } from "../tenancy/who.js";
import { StaffService } from "./staff.service.js";

const MANAGE = { permission: "staff.manage", write: true } as const;
/** DevEngine support never decides who works at a shop: somebody could let themselves in that way. */
const ours = (req: TenantRequest): Who => {
  if (req.support) throw new AppError("forbidden", "Support can't do this.", { reason: "support_not_allowed" });
  return whoIs(req);
};

@Controller("t/:slug")
export class StaffController {
  constructor(@Inject(StaffService) private readonly svc: StaffService) {}

  @TenantRoute({ permission: "staff.view" })
  @Get("staff")
  list() {
    return this.svc.list();
  }

  // Not kept for replays: the answer holds the link, and one open invitation per number makes a repeat harmless.
  @TenantRoute(MANAGE)
  @Post("staff/invitations")
  invite(@Req() req: TenantRequest, @Body(new ZodPipe(InviteInput)) body: InviteInput) {
    return this.svc.invite(ours(req), body);
  }

  @TenantRoute(MANAGE)
  @Post("staff/invitations/:id/resend")
  @HttpCode(200)
  resend(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.resend(ours(req), id);
  }

  /** Allowed while the shop is read-only too: letting people go costs nothing. */
  @TenantRoute({ permission: "staff.manage" })
  @Post("staff/invitations/:id/revoke")
  @HttpCode(204)
  revoke(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.revoke(ours(req), id);
  }

  @TenantRoute(MANAGE)
  @Put("staff/:id")
  update(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(MemberUpdate)) body: MemberUpdate) {
    return this.svc.update(ours(req), id, body);
  }

  @TenantRoute({ permission: "staff.manage" })
  @Post("staff/:id/deactivate")
  @HttpCode(200)
  deactivate(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.setStatus(ours(req), id, false);
  }

  @TenantRoute(MANAGE)
  @Post("staff/:id/reactivate")
  @HttpCode(200)
  reactivate(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.setStatus(ours(req), id, true);
  }

  @TenantRoute({ feature: "staff.activity_log", permission: "staff.manage" })
  @Get("staff/:id/activity")
  activity(@Param("id", ParseUUIDPipe) id: string, @Query(new ZodPipe(ActivityQuery)) q: ActivityQuery) {
    return this.svc.activity(id, q);
  }

  @TenantRoute({ ...MANAGE, feature: "staff.roles_custom" })
  @Post("roles")
  createRole(@Req() req: TenantRequest, @Body(new ZodPipe(RoleInput)) body: RoleInput) {
    return this.svc.saveRole(ours(req), body);
  }

  @TenantRoute({ ...MANAGE, feature: "staff.roles_custom" })
  @Put("roles/:id")
  updateRole(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(RoleInput)) body: RoleInput) {
    return this.svc.saveRole(ours(req), body, id);
  }

  @TenantRoute(MANAGE)
  @Delete("roles/:id")
  @HttpCode(204)
  deleteRole(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.deleteRole(ours(req), id);
  }
}

@Module({ imports: [RateLimitModule, SmsModule], controllers: [StaffController], providers: [StaffService] })
export class StaffModule {}
