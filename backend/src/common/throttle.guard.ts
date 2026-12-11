import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { ENV, type Env } from "../config/env.js";
import { RateLimiter } from "./rate-limit.js";

/**
 * Global request budget per client IP (design §7.2 step 1): THROTTLE_PER_MIN requests a
 * minute, then 429 rate_limited with retryAfter. Health checks are never counted.
 * Sign-in, OTP and PIN routes keep their own, much tighter limits.
 */
@Injectable()
export class ThrottleGuard implements CanActivate {
  constructor(
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== "http" || this.env.THROTTLE_PER_MIN === 0) return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    if (req.path.endsWith("/health") || req.path.includes("/health/")) return true;
    const minute = Math.floor(Date.now() / 60_000);
    await this.limiter.hit(`ip:${req.ip ?? "unknown"}:${minute}`, this.env.THROTTLE_PER_MIN, 60, "Too many requests. Please slow down.");
    return true;
  }
}
