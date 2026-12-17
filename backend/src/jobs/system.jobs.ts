import { jobFailed } from "./failed.js";
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { ENV, type Env } from "../config/env.js";
import { purgeExpiredKeys } from "../db/idempotency.js";
import { PlatformDb } from "../db/platform-db.js";
import { TenantDb } from "../db/tenant-db.js";

export const SYSTEM_QUEUE = "system";
export const HEARTBEAT_KEY = "worker:heartbeat";

/**
 * Proves the worker, BullMQ and Redis work end to end: a repeatable job writes a heartbeat
 * every minute. Later steps add their queues next to this one (design §10).
 */
@Injectable()
export class SystemJobs implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("SystemJobs");
  private connection!: Redis;
  private queue!: Queue;
  private worker!: Worker;

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(PlatformDb) private readonly platformDb: PlatformDb,
    @Inject(TenantDb) private readonly tenantDb: TenantDb,
  ) {}

  /** Deletes Idempotency-Key rows older than 7 days, shop by shop (RLS allows no cross-shop delete). */
  async purgeIdempotencyKeys(): Promise<number> {
    const tenants = await this.platformDb.run("jobs.idempotency_purge", (tx) => tx.tenant.findMany({ select: { id: true } }));
    let n = 0;
    for (const t of tenants) n += await this.tenantDb.runAs(t.id, (tx) => purgeExpiredKeys(tx));
    return n;
  }

  async onModuleInit(): Promise<void> {
    // BullMQ needs maxRetriesPerRequest: null on worker connections.
    this.connection = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    this.queue = new Queue(SYSTEM_QUEUE, { connection: this.connection });
    this.worker = new Worker(
      SYSTEM_QUEUE,
      async (job) => {
        if (job.name === "heartbeat") {
          await this.connection.set(HEARTBEAT_KEY, new Date().toISOString(), "EX", 180);
        } else if (job.name === "idempotency-purge") {
          const n = await this.purgeIdempotencyKeys();
          if (n) this.log.log({ deleted: n }, "expired idempotency keys deleted");
        }
      },
      { connection: this.connection.duplicate(), concurrency: 1 },
    );
    this.worker.on("failed", (job, err) => jobFailed(this.log, job, err));
    await this.queue.upsertJobScheduler("heartbeat", { every: 60_000 }, { name: "heartbeat" });
    await this.queue.upsertJobScheduler("idempotency-purge", { pattern: "30 3 * * *", tz: "Asia/Dhaka" }, { name: "idempotency-purge" });
    this.log.log("system queue ready (heartbeat every 60 s, idempotency purge nightly)");
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    this.connection?.disconnect();
  }
}
