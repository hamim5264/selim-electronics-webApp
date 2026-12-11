import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put } from "@nestjs/common";
import { SupportRequestInput } from "@devengine/contracts/access";
import { InviteInput, MemberUpdateInput, SETTINGS_KEYS, type SettingsKey } from "@devengine/contracts/settings";
import { PlatformOnly } from "../../common/auth/public.decorator.js";
import { AppError } from "../../common/errors/app-error.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { PlatformAccessService } from "./platform-access.service.js";

const settingsKey = (key: string): SettingsKey => {
  if (!(SETTINGS_KEYS as string[]).includes(key)) throw new AppError("not_found", "Unknown settings section.");
  return key as SettingsKey;
};

/** Super Admin: support sessions, platform settings and the DevEngine team. */
@PlatformOnly()
@Controller("platform")
export class PlatformAccessController {
  constructor(@Inject(PlatformAccessService) private readonly svc: PlatformAccessService) {}

  // support sessions
  @Get("tenants/:id/support-sessions")
  support(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.supportFor(id);
  }

  @Post("tenants/:id/support-sessions")
  requestSupport(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(SupportRequestInput)) body: SupportRequestInput) {
    return this.svc.requestSupport(id, body);
  }

  @Post("support-sessions/:id/end")
  @HttpCode(200)
  endSupport(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.endSupport(id);
  }

  @Post("support-sessions/:id/token")
  @HttpCode(200)
  supportToken(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.supportToken(id);
  }

  // settings
  @Get("settings")
  settings() {
    return this.svc.settings();
  }

  /** Body: the whole section, e.g. PUT /platform/settings/general {name, supportEmail, ...}. */
  @Put("settings/:key")
  @HttpCode(204)
  saveSetting(@Param("key") key: string, @Body() body: unknown) {
    return this.svc.saveSetting(settingsKey(key), body);
  }

  // team
  @Get("team")
  team() {
    return this.svc.team();
  }

  @Post("team")
  invite(@Body(new ZodPipe(InviteInput)) body: InviteInput) {
    return this.svc.invite(body);
  }

  @Post("team/:id/invite")
  @HttpCode(200)
  reinvite(@Param("id", ParseUUIDPipe) id: string) {
    return this.svc.reinvite(id);
  }

  @Put("team/:id")
  updateMember(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(MemberUpdateInput)) body: MemberUpdateInput) {
    return this.svc.updateMember(id, body);
  }
}
