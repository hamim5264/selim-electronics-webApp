import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import type { SystemView, TestMessageInput } from "@devengine/contracts/shop-care";
import { platformRoleCan } from "@devengine/core/platform/rules";
import { Queue } from "bullmq";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ENV, type Env } from "../../config/env.js";
import { audit } from "../../db/audit.js";
import { DbHealth } from "../../db/db-health.js";
import { PlatformDb } from "../../db/platform-db.js";
import { HEARTBEAT_KEYS, QUEUE_NAMES } from "../../jobs/names.js";
import { closeSoon } from "../../jobs/shop-queue.js";
import { RedisService } from "../../redis/redis.module.js";
import { phoneOrFail } from "../auth/auth.service.js";
import { SMS_SENDER, type SmsSender } from "../auth/sms.js";
import { MAILER, type Mailer } from "../messaging/mail.js";
import { PUSH, type PushSender } from "../messaging/push.js";
import { brandName, brandShort } from "../../common/brand.js";

const STARTED = new Date();
/** A worker that says nothing for this long is down: it writes every minute. */
const ALIVE_MS = 3 * 60_000;

/** Settings → System: is everything this server needs there, and does it answer. */
@Injectable()
export class SystemService implements OnModuleDestroy {
  private queues: Queue[] = [];
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(DbHealth) private readonly dbHealth: DbHealth,
    @Inject(PlatformDb) private readonly db: PlatformDb,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(PUSH) private readonly push: PushSender,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  async view(): Promise<SystemView> {
    const timed = async (f: () => Promise<unknown>) => { const t = performance.now(); const ok = await f().then(() => true, () => false); return { ok, ms: Math.round(performance.now() - t) }; };
    const database = await timed(() => this.dbHealth.ping()), redis = await timed(() => this.redis.ping());
    const size = database.ok ? await this.dbHealth.sizeMb().catch(() => null) : null;
    const beats = redis.ok ? (await this.redis.client.mget(HEARTBEAT_KEYS)).flatMap((v) => (v ? [v] : [])).sort() : [], last = beats[beats.length - 1] ?? null;
    return {
      version: this.env.APP_VERSION, startedAt: STARTED.toISOString(), database: { ...database, sizeMb: size }, redis,
      worker: { ok: !!last && Date.now() - Date.parse(last) < ALIVE_MS, lastSeenAt: last }, queues: redis.ok ? await this.counts() : [],
      sms: { live: this.sms.live, provider: this.env.SMS_PROVIDER }, email: { live: this.mailer.live }, push: { live: this.push.live },
      gateway: this.env.BILLING_SSLCOMMERZ_STORE_ID ? (this.env.BILLING_SSLCOMMERZ_SANDBOX ? "test" : "live") : null,
      files: "This server's own disk",
    };
  }

  /** Nothing is billed, reminded or sent. Not said in the first minutes after a start: the jobs may be starting too. */
  async jobsStopped(now = Date.now()): Promise<boolean> {
    if (now - STARTED.getTime() < ALIVE_MS) return false;
    const beats = await this.redis.client.mget(HEARTBEAT_KEYS).catch(() => null);
    return !beats?.some((v) => v && now - Date.parse(v) < ALIVE_MS);
  }

  /** Sends one real message to the person who asks, so they see that SMS or email works. */
  async test(input: TestMessageInput): Promise<{ sent: boolean }> {
    if (!platformRoleCan(this.cls.get("platformRole") ?? "", "settings.edit")) throw new AppError("forbidden", "Your role can't do this.");
    await this.limiter.hit(`system-test:${this.cls.get("userId")}`, 10, 3600);
    if (!(input.channel === "sms" ? this.sms.live : this.mailer.live)) return { sent: false };
    const text = `This is a test message from ${brandName()}. If you can read it, it works.`;
    try {
      if (input.channel === "sms") await this.sms.send(phoneOrFail(input.to), text, "notice", newId());
      else await this.mailer.send({ to: input.to, subject: `${brandShort()}: test`, text }, newId());
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError("unavailable", `The ${input.channel === "sms" ? "SMS" : "email"} service didn't take the message. Check its keys on the server.`);
    }
    await this.db.run("system.test", (tx) => audit(tx, { actorKind: "platform", actorId: this.cls.get("userId") ?? null, action: "settings.test_message", target: `system:${input.channel}`, details: { summary: `Sent a test ${input.channel === "sms" ? "SMS" : "email"}` }, requestId: this.cls.getId() }));
    return { sent: true };
  }

  private async counts(): Promise<SystemView["queues"]> {
    if (!this.queues.length) this.queues = QUEUE_NAMES.map((name) => { const q = new Queue(name, { connection: this.redis.client }); q.on("error", () => undefined); return q; });
    return Promise.all(this.queues.map(async (q) => { const c = await q.getJobCounts("waiting", "active", "failed"); return { name: q.name, waiting: c.waiting ?? 0, active: c.active ?? 0, failed: c.failed ?? 0 }; }));
  }

  async onModuleDestroy(): Promise<void> {
    await closeSoon(this.queues);
  }
}
