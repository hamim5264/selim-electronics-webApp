import { Controller, Get, Global, Inject, Injectable, Module, Req, Res, type OnModuleDestroy } from "@nestjs/common";
import type { LiveEvent } from "@devengine/contracts/orders";
import { audienceOf } from "@devengine/core/notices";
import type { Response } from "express";
import { Redis } from "ioredis";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { RedisService } from "../../redis/redis.module.js";
import { TenantRoute, type TenantRequest } from "../tenancy/tenant.guard.js";
import { whoIs } from "../tenancy/who.js";

const BEAT_MS = 25_000;
/** Then the page connects again, with a fresh token: somebody who lost access stops hearing the shop. */
const LIFE_MS = 10 * 60_000;
const PER_SHOP = 200;
const channel = (tenantId: string) => `shop:${tenantId}`;

/** "Something changed" for open pages (design §9). Carries ids only: the page asks the API, which checks what it may see. */
@Injectable()
export class Live implements OnModuleDestroy {
  private readonly sub: Redis;
  private readonly listeners = new Map<string, Set<(e: LiveEvent) => void>>();

  constructor(@Inject(ENV) env: Env, @Inject(RedisService) private readonly redis: RedisService) {
    this.sub = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: null });
    this.sub.on("error", () => undefined);
    this.sub.on("message", (ch: string, text: string) => {
      const e = JSON.parse(text) as LiveEvent;
      this.listeners.get(ch)?.forEach((f) => f(e));
    });
  }

  /** Call it after the transaction committed. A missed event only means a page refreshes later. */
  tell(tenantId: string, ...events: LiveEvent[]): void {
    for (const e of events) void this.redis.client.publish(channel(tenantId), JSON.stringify(e)).catch(() => undefined);
  }

  async listen(tenantId: string, f: (e: LiveEvent) => void): Promise<() => void> {
    const ch = channel(tenantId);
    let set = this.listeners.get(ch);
    if (set && set.size >= PER_SHOP) throw new AppError("rate_limited", "Too many open pages.", { retryAfter: 60 });
    if (!set) this.listeners.set(ch, (set = new Set()));
    set.add(f);
    if (set.size === 1) await this.sub.subscribe(ch);
    return () => {
      if (!set.delete(f) || set.size || this.listeners.get(ch) !== set) return;
      this.listeners.delete(ch);
      void this.sub.unsubscribe(ch).catch(() => undefined);
    };
  }

  onModuleDestroy(): void {
    this.sub.disconnect();
  }
}

@Controller("t/:slug/live")
export class LiveController {
  constructor(@Inject(Live) private readonly live: Live) {}

  /** Server-sent events, read with fetch (so the access token stays in its header and out of the address). */
  @TenantRoute()
  @Get()
  async stream(@Req() req: TenantRequest, @Res() res: Response): Promise<void> {
    const who = whoIs(req), orders = who.can("orders.view"), team = who.can("hr.view"), notices = audienceOf({ owner: who.isOwner, roleId: who.roleId, can: who.can }) !== "none";
    const stop = await this.live.listen(who.tenantId, (e) => {
      if (e.type === "plan.changed" ? false : e.type === "notice.created" ? !notices : e.type === "hr.changed" ? e.id !== who.memberId && !team : !orders) return;
      if (!who.branchIds || e.branchId === null || who.branchIds.includes(e.branchId)) res.write(`data: ${JSON.stringify(e)}\n\n`);
    });
    if (res.closed) return stop(); // left while we were getting ready
    res.set({ "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" });
    res.flushHeaders();
    res.write(": hello\n\n");
    const beat = setInterval(() => res.write(": beat\n\n"), BEAT_MS);
    const over = setTimeout(() => res.end(), LIFE_MS);
    res.on("close", () => {
      clearInterval(beat);
      clearTimeout(over);
      stop();
    });
  }
}

@Global()
@Module({ controllers: [LiveController], providers: [Live], exports: [Live] })
export class LiveModule {}
