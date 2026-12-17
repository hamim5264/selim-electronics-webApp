import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Put, Req } from "@nestjs/common";
import { AccountNameInput, AccountPasswordInput, ForgotInput, TotpConfirmInput, TotpStartInput } from "@devengine/contracts/shop-care";
import type { Request } from "express";
import type { z } from "zod";
import { PLATFORM_REFRESH_COOKIE, readCookie } from "../../common/auth/cookies.js";
import { PlatformOnly, Public } from "../../common/auth/public.decorator.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { AccountService } from "./account.service.js";
import { pictureOf } from "../files/pictures.js";

const cookie = (req: Request) => readCookie(req, PLATFORM_REFRESH_COOKIE);

/** Under /platform/auth, because the browser sends the sign-in cookie only there: it tells which sign-in is this one. */
@PlatformOnly()
@Controller("platform/auth")
export class AccountController {
  constructor(@Inject(AccountService) private readonly account: AccountService) {}

  @Public()
  @Post("forgot")
  @HttpCode(200)
  forgot(@Body(new ZodPipe(ForgotInput)) body: z.infer<typeof ForgotInput>, @Req() req: Request) {
    return this.account.forgot(body.email, req.ip);
  }

  @Get("account")
  view(@Req() req: Request) {
    return this.account.view(cookie(req));
  }

  @Patch("account")
  @HttpCode(204)
  rename(@Body(new ZodPipe(AccountNameInput)) body: z.infer<typeof AccountNameInput>) {
    return this.account.rename(body.name);
  }

  /** Body: the picture itself. */
  @Put("account/avatar")
  setAvatar(@Req() req: Request) {
    return this.account.setAvatar(pictureOf(req));
  }

  @Delete("account/avatar")
  removeAvatar() {
    return this.account.setAvatar(null);
  }

  @Post("account/password")
  @HttpCode(204)
  password(@Body(new ZodPipe(AccountPasswordInput)) body: AccountPasswordInput, @Req() req: Request) {
    return this.account.password(body, cookie(req));
  }

  @Post("account/totp")
  @HttpCode(200)
  startTotp(@Body(new ZodPipe(TotpStartInput)) body: z.infer<typeof TotpStartInput>) {
    return this.account.startTotp(body.password);
  }

  @Post("account/totp/confirm")
  @HttpCode(204)
  confirmTotp(@Body(new ZodPipe(TotpConfirmInput)) body: z.infer<typeof TotpConfirmInput>, @Req() req: Request) {
    return this.account.confirmTotp(body.ticket, body.code, cookie(req));
  }

  @Delete("account/sessions")
  @HttpCode(204)
  signOutOthers(@Req() req: Request) {
    return this.account.signOutOthers(cookie(req));
  }

  @Delete("account/sessions/:id")
  @HttpCode(204)
  signOut(@Param("id", ParseUUIDPipe) id: string) {
    return this.account.signOut(id);
  }
}
