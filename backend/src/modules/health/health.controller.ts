import { Controller, Get, Inject, Res } from "@nestjs/common";
import type { HealthResponse } from "@devengine/contracts/health";
import type { Response } from "express";
import { Public } from "../../common/auth/public.decorator.js";
import { ENV, type Env } from "../../config/env.js";
import { DbHealth } from "../../db/db-health.js";
import { RedisService } from "../../redis/redis.module.js";

const started = Date.now();

async function timed(fn: () => Promise<void>) {
  const t0 = performance.now();
  try {
    await fn();
    return { ok: true, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    return { ok: false, ms: Math.round(performance.now() - t0), error: e instanceof Error ? e.message : String(e) };
  }
}

@Controller("health")
export class HealthController {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(DbHealth) private readonly db: DbHealth,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  /** The process is up (for container restarts). */
  @Public()
  @Get("live")
  live() {
    return { status: "ok" };
  }

  /** Postgres and Redis reachable (for the load balancer and uptime checks). 503 if not. */
  @Public()
  @Get()
  async check(@Res({ passthrough: true }) res: Response): Promise<HealthResponse> {
    const [postgres, redis] = await Promise.all([timed(() => this.db.ping()), timed(() => this.redis.ping())]);
    const ok = postgres.ok && redis.ok;
    res.status(ok ? 200 : 503);
    return {
      status: ok ? "ok" : "degraded",
      version: this.env.APP_VERSION,
      uptimeSeconds: Math.round((Date.now() - started) / 1000),
      checks: { postgres, redis },
    };
  }
}
