import { Global, Inject, Injectable, Module } from "@nestjs/common";
import { RedisService } from "../redis/redis.module.js";
import { AppError } from "./errors/app-error.js";

/**
 * Fixed-window counters in Redis. `hit` counts and throws `429 rate_limited` once the limit
 * is passed; `fail`/`clear` support "N wrong passwords then wait" rules.
 * Keys never contain raw phone numbers or emails (callers pass a hash).
 */
@Injectable()
export class RateLimiter {
  constructor(@Inject(RedisService) private readonly redis: RedisService) {}

  async hit(key: string, limit: number, windowSec: number, message = "Too many attempts. Please wait and try again."): Promise<void> {
    const k = `rl:${key}`;
    const n = await this.redis.client.incr(k);
    if (n === 1) await this.redis.client.expire(k, windowSec);
    if (n > limit) {
      const ttl = await this.redis.client.ttl(k);
      throw new AppError("rate_limited", message, { retryAfter: Math.max(ttl, 1) });
    }
  }

  /** Throws when `key` already reached `limit` failures (without counting this attempt). */
  async check(key: string, limit: number, message: string): Promise<void> {
    const k = `rl:${key}`;
    const n = Number((await this.redis.client.get(k)) ?? 0);
    if (n >= limit) throw new AppError("rate_limited", message, { retryAfter: Math.max(await this.redis.client.ttl(k), 1) });
  }

  async fail(key: string, windowSec: number): Promise<void> {
    const k = `rl:${key}`;
    const n = await this.redis.client.incr(k);
    if (n === 1) await this.redis.client.expire(k, windowSec);
  }

  async clear(key: string): Promise<void> {
    await this.redis.client.del(`rl:${key}`);
  }
}

/** Used by the API and by the worker (its jobs share services with the API). */
@Global()
@Module({ providers: [RateLimiter], exports: [RateLimiter] })
export class RateLimitModule {}
