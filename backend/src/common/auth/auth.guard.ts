import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../context/request-context.js";
import { AppError } from "../errors/app-error.js";
import { IS_PLATFORM, IS_PUBLIC } from "./public.decorator.js";
import { TokenService } from "./token.service.js";

/**
 * Global guard, first in the pipeline (design §7.2). Every route needs a bearer access token
 * unless it is @Public(). Shop routes accept shop tokens (and support-session tokens), @PlatformOnly() routes only
 * platform tokens, so a Super Admin token can never open shop data and vice versa.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const platform = this.reflector.getAllAndOverride<boolean>(IS_PLATFORM, targets) ?? false;

    const req = ctx.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : undefined;
    if (!token) throw new AppError("unauthenticated", "Please sign in.");

    const claims = await this.tokens.verify(token, platform ? "platform" : ["shop", "support"]);
    this.cls.set("userId", claims.sub);
    // DevEngine support inside a shop: TenantGuard checks the session behind `sid` on every request.
    if (claims.aud === "support") {
      if (!claims.sid) throw new AppError("unauthenticated", "Please sign in.");
      this.cls.set("supportSessionId", claims.sid);
    }
    if (platform) {
      this.cls.set("isPlatform", true);
      this.cls.set("platformRole", claims.role ?? "viewer");
    }
    return true;
  }
}
