import { Body, Controller, Delete, Get, HttpCode, Inject, Ip, Param, ParseUUIDPipe, Post, Put, Req } from "@nestjs/common";
import { SupportRequestInput } from "@devengine/contracts/access";
import { InviteInput, MemberResetInput, MemberUpdateInput, SETTINGS_KEYS, SitePicture, type SettingsKey } from "@devengine/contracts/settings";
import { PlatformOnly } from "../../common/auth/public.decorator.js";
import { AppError } from "../../common/errors/app-error.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { PlatformAccessService } from "./platform-access.service.js";
import { BrandPicture } from "@devengine/contracts/pictures";
import type { Request } from "express";
import { pictureOf } from "../files/pictures.js";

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
  saveSetting(@Param("key") key: string, @Body() body: unknown, @Ip() ip: string) {
    return this.svc.saveSetting(settingsKey(key), body, ip);
  }

  /** Body: the picture itself. Answers what /site says from now on. */
  @Put("branding/:picture")
  setBrandPicture(@Param("picture", new ZodPipe(BrandPicture)) picture: BrandPicture, @Req() req: Request) {
    return this.svc.setBrandPicture(picture, pictureOf(req));
  }

  @Delete("branding/:picture")
  removeBrandPicture(@Param("picture", new ZodPipe(BrandPicture)) picture: BrandPicture) {
    return this.svc.setBrandPicture(picture, null);
  }

  /** Addresses of the pictures the saved website content uses: {key: url}. */
  @Get("site-pictures")
  sitePictures() {
    return this.svc.sitePictures();
  }

  /** Body: the picture itself. Answers {key, url}; it is used once the website content with its key is saved. */
  @Put("site-pictures/:kind")
  addSitePicture(@Param("kind", new ZodPipe(SitePicture)) kind: SitePicture, @Req() req: Request) {
    return this.svc.addSitePicture(kind, pictureOf(req));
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

  @Post("team/:id/reset")
  @HttpCode(200)
  resetMember(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(MemberResetInput)) body: MemberResetInput) {
    return this.svc.resetMember(id, body.what);
  }

  @Put("team/:id")
  updateMember(@Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(MemberUpdateInput)) body: MemberUpdateInput) {
    return this.svc.updateMember(id, body);
  }
}
