import { Body, Controller, Get, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Req } from "@nestjs/common";
import { DeviceCreateInput, PinInput, PinSwitchInput } from "@devengine/contracts/access";
import { Public } from "../../common/auth/public.decorator.js";
import { AppError } from "../../common/errors/app-error.js";
import { Idempotent } from "../../common/idempotency/idempotency.interceptor.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { AccessService } from "./access.service.js";

const DEVICE_HEADER = "x-device-token";

/** Only the shop's own people, never a support session (PINs, tills and support consent). */
const notSupport = (req: TenantRequest) => {
  if (req.support) throw new AppError("forbidden", "Support can't do this.", { reason: "support_not_allowed" });
  return req.member!;
};
const ownerOnly = (req: TenantRequest) => {
  const m = notSupport(req);
  if (!m.isOwner) throw new AppError("forbidden", "Only the shop owner can do this.");
  return m;
};

@Controller("t/:slug")
export class AccessController {
  constructor(@Inject(AccessService) private readonly svc: AccessService) {}

  // PINs
  @TenantRoute()
  @Put("me/pin")
  @HttpCode(204)
  setPin(@Req() req: TenantRequest, @Body(new ZodPipe(PinInput)) body: PinInput) {
    return this.svc.setMyPin(notSupport(req), body.pin);
  }

  @TenantRoute({ permission: "staff.manage", write: true })
  @Post("members/:id/pin/reset")
  @HttpCode(204)
  resetPin(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.svc.resetPin(notSupport(req), id);
  }

  // tills
  @TenantRoute({ permission: "settings.manage" })
  @Get("devices")
  devices() {
    return this.svc.listDevices();
  }

  @TenantRoute({ permission: "settings.manage", write: true })
  @Idempotent()
  @Post("devices")
  createDevice(@Req() req: TenantRequest, @Body(new ZodPipe(DeviceCreateInput)) body: DeviceCreateInput) {
    return this.svc.createDevice(body, notSupport(req));
  }

  @TenantRoute({ permission: "settings.manage", write: true })
  @Post("devices/:id/revoke")
  revokeDevice(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.revokeDevice(id);
  }

  /** The till's PIN pad: the registered device token is the credential. */
  @Public()
  @Get("till/members")
  tillMembers(@Param("slug") slug: string, @Headers(DEVICE_HEADER) token?: string) {
    return this.svc.tillMembers(slug, token ?? "");
  }

  @Public()
  @Post("till/switch")
  @HttpCode(200)
  pinSwitch(@Param("slug") slug: string, @Body(new ZodPipe(PinSwitchInput)) body: PinSwitchInput, @Headers(DEVICE_HEADER) token?: string) {
    return this.svc.pinSwitch(slug, token ?? "", body);
  }

  /** Keeps the person at the till signed in while they work; `Authorization` carries the token to replace. */
  @Public()
  @Post("till/renew")
  @HttpCode(200)
  renew(@Param("slug") slug: string, @Headers(DEVICE_HEADER) token?: string, @Headers("authorization") auth?: string) {
    return this.svc.renewTill(slug, token ?? "", (auth ?? "").replace(/^Bearer /i, ""));
  }

  // support sessions: the owner decides
  @TenantRoute()
  @Get("support-sessions")
  support(@Req() req: TenantRequest) {
    ownerOnly(req);
    return this.svc.listSupport();
  }

  @TenantRoute()
  @Post("support-sessions/:id/:decision")
  @HttpCode(200)
  decide(@Req() req: TenantRequest, @Param("id", ParseUUIDPipe) id: string, @Param("decision") decision: string) {
    if (decision !== "approve" && decision !== "decline" && decision !== "end") throw new AppError("not_found", "Unknown action.");
    return this.svc.decideSupport(id, decision, ownerOnly(req));
  }
}
