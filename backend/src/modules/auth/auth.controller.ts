import { Body, Controller, Delete, Get, HttpCode, Inject, Patch, Post, Put, Req, Res } from "@nestjs/common";
import { LoginInput, OtpSendInput, PasswordResetInput, SignupInput, UserPrefs } from "@devengine/contracts/auth";
import type { Request, Response } from "express";
import { SHOP_REFRESH_COOKIE, clearRefreshCookie, readCookie, setRefreshCookie } from "../../common/auth/cookies.js";
import { Public } from "../../common/auth/public.decorator.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { ENV, cookieSecure, type Env } from "../../config/env.js";
import { AuthService, type SignedIn } from "./auth.service.js";
import { SHOP_REFRESH_TTL_MS } from "./sessions.js";
import { pictureOf } from "../files/pictures.js";

export const COOKIE_PATH = "/api/v1/auth";
export const meta = (req: Request) => ({ userAgent: req.headers["user-agent"], ip: req.ip });

@Controller()
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Post("auth/otp/send")
  @HttpCode(200)
  sendOtp(@Body(new ZodPipe(OtpSendInput)) body: OtpSendInput, @Req() req: Request) {
    return this.auth.sendOtp(body.phone, body.purpose, req.ip, body.via);
  }

  @Public()
  @Post("auth/signup")
  async signup(@Body(new ZodPipe(SignupInput)) body: SignupInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.issue(res, await this.auth.signup(body, meta(req)));
  }

  @Public()
  @Post("auth/login")
  @HttpCode(200)
  async login(@Body(new ZodPipe(LoginInput)) body: LoginInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.issue(res, await this.auth.login(body, meta(req)));
  }

  @Public()
  @Post("auth/refresh")
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      return this.issue(res, await this.auth.refresh(readCookie(req, SHOP_REFRESH_COOKIE), meta(req)));
    } catch (e) {
      // Keep the cookie when another tab just rotated it ("raced"); otherwise it's dead.
      const reason = (e as { details?: { reason?: string } }).details?.reason;
      if (reason !== "raced") clearRefreshCookie(res, SHOP_REFRESH_COOKIE, COOKIE_PATH, cookieSecure(this.env));
      throw e;
    }
  }

  @Public()
  @Post("auth/logout")
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(readCookie(req, SHOP_REFRESH_COOKIE));
    clearRefreshCookie(res, SHOP_REFRESH_COOKIE, COOKIE_PATH, cookieSecure(this.env));
  }

  @Public()
  @Post("auth/password/reset")
  @HttpCode(204)
  async reset(@Body(new ZodPipe(PasswordResetInput)) body: PasswordResetInput) {
    await this.auth.resetPassword(body);
  }

  @Get("me")
  me() {
    return this.auth.me();
  }

  @Patch("me/prefs")
  prefs(@Body(new ZodPipe(UserPrefs)) body: UserPrefs) {
    return this.auth.savePrefs(body);
  }

  /** Body: the picture itself. */
  @Put("me/avatar")
  setAvatar(@Req() req: Request) {
    return this.auth.setAvatar(pictureOf(req));
  }

  @Delete("me/avatar")
  removeAvatar() {
    return this.auth.setAvatar(null);
  }

  private issue(res: Response, signed: SignedIn) {
    setRefreshCookie(res, SHOP_REFRESH_COOKIE, COOKIE_PATH, signed.session.token, SHOP_REFRESH_TTL_MS, cookieSecure(this.env));
    return signed.body;
  }
}
