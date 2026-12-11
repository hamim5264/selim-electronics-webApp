import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import { PlatformLoginInput, PlatformTotpInput } from "@devengine/contracts/auth";
import { InviteAcceptInput } from "@devengine/contracts/settings";
import type { Request, Response } from "express";
import { PLATFORM_REFRESH_COOKIE, clearRefreshCookie, readCookie, setRefreshCookie } from "../../common/auth/cookies.js";
import { PlatformOnly, Public } from "../../common/auth/public.decorator.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { ENV, cookieSecure, type Env } from "../../config/env.js";
import { PLATFORM_REFRESH_TTL_MS } from "../auth/sessions.js";
import { PlatformAuthService, type PlatformSignedIn } from "./platform-auth.service.js";

const COOKIE_PATH = "/api/v1/platform/auth";
const meta = (req: Request) => ({ userAgent: req.headers["user-agent"], ip: req.ip });

@PlatformOnly()
@Controller("platform")
export class PlatformAuthController {
  constructor(
    @Inject(PlatformAuthService) private readonly auth: PlatformAuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Post("auth/login")
  @HttpCode(200)
  login(@Body(new ZodPipe(PlatformLoginInput)) body: PlatformLoginInput, @Req() req: Request) {
    return this.auth.login(body, meta(req));
  }

  @Public()
  @Post("auth/invite/check")
  @HttpCode(200)
  checkInvite(@Body(new ZodPipe(InviteAcceptInput.pick({ token: true }))) body: { token: string }, @Req() req: Request) {
    return this.auth.checkInvite(body.token, meta(req));
  }

  @Public()
  @Post("auth/invite/accept")
  @HttpCode(204)
  acceptInvite(@Body(new ZodPipe(InviteAcceptInput)) body: InviteAcceptInput, @Req() req: Request) {
    return this.auth.acceptInvite(body.token, body.password, meta(req));
  }

  @Public()
  @Post("auth/totp")
  @HttpCode(200)
  async totp(@Body(new ZodPipe(PlatformTotpInput)) body: PlatformTotpInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.issue(res, await this.auth.verifyTotp(body.ticket, body.code, meta(req)));
  }

  @Public()
  @Post("auth/refresh")
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      return this.issue(res, await this.auth.refresh(readCookie(req, PLATFORM_REFRESH_COOKIE), meta(req)));
    } catch (e) {
      const reason = (e as { details?: { reason?: string } }).details?.reason;
      if (reason !== "raced") clearRefreshCookie(res, PLATFORM_REFRESH_COOKIE, COOKIE_PATH, cookieSecure(this.env));
      throw e;
    }
  }

  @Public()
  @Post("auth/logout")
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(readCookie(req, PLATFORM_REFRESH_COOKIE));
    clearRefreshCookie(res, PLATFORM_REFRESH_COOKIE, COOKIE_PATH, cookieSecure(this.env));
  }

  @Get("me")
  me() {
    return this.auth.me();
  }

  private issue(res: Response, signed: PlatformSignedIn) {
    setRefreshCookie(res, PLATFORM_REFRESH_COOKIE, COOKIE_PATH, signed.session.token, PLATFORM_REFRESH_TTL_MS, cookieSecure(this.env));
    return signed.body;
  }
}
