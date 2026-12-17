import { Inject, Injectable, Logger, Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { noteProblem } from "../common/errors/problems.js";
import { ENV, jobsInApi, type Env } from "../config/env.js";
import { PlatformDb } from "../db/platform-db.js";
import { GrowthRunner, GrowthServicesModule } from "../modules/growth/growth-services.module.js";
import { jobFailed } from "./failed.js";
import { closeSoon } from "./shop-queue.js";

export const GROWTH_QUEUE = "growth";

/** The regular rounds of the growth tools. A queue of their own: a slow ad network can't hold up money or parcels. */
@Injectable()
export class GrowthJobs implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("GrowthJobs");
  private connections: Redis[] = [];
  private queue?: Queue;
  private worker?: Worker;
  constructor(@Inject(ENV) private readonly env: Env, @Inject(PlatformDb) private readonly platformDb: PlatformDb, @Inject(GrowthRunner) private readonly runner: GrowthRunner) {}

  /** One shop's trouble doesn't stop the others. */
  private async each(name: string, fn: (tenantId: string) => Promise<unknown>): Promise<void> {
    const shops = await this.platformDb.run(`jobs.${name.replace(".", "_")}`, (tx) => tx.tenant.findMany({ where: { erasedAt: null }, select: { id: true } }));
    for (const { id } of shops) {
      await fn(id).catch((err: unknown) => {
        this.log.error({ err, job: name, tenantId: id }, "job failed for a shop");
        noteProblem({ source: "job", place: name, err, tenantId: id });
      });
    }
  }

  async onModuleInit(): Promise<void> {
    if ((!this.env.IS_WORKER && !jobsInApi(this.env)) || this.env.NODE_ENV === "test") return;
    this.queue = new Queue(GROWTH_QUEUE, { connection: this.connect() });
    this.worker = new Worker(GROWTH_QUEUE, async (job) => {
      if (job.name === "growth.round") await this.each("growth.round", (id) => this.runner.round(id));
      else if (job.name === "growth.sweep") await this.each("growth.sweep", (id) => this.runner.sweep(id));
    }, { connection: this.connect(), concurrency: 1 });
    this.worker.on("failed", (job, err) => jobFailed(this.log, job, err));
    this.worker.on("error", () => undefined);
    await this.queue.upsertJobScheduler("growth.round", { pattern: "*/2 * * * *", tz: "Asia/Dhaka" }, { name: "growth.round" });
    await this.queue.upsertJobScheduler("growth.sweep", { pattern: "40 3 * * *", tz: "Asia/Dhaka" }, { name: "growth.sweep" });
  }
  async onModuleDestroy(): Promise<void> {
    await closeSoon([...(this.worker ? [this.worker] : []), ...(this.queue ? [this.queue] : [])]);
    for (const c of this.connections) c.disconnect();
  }
  private connect(): Redis {
    const c = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
    c.on("error", () => undefined); // the other queues report it
    this.connections.push(c);
    return c;
  }
}

@Module({ imports: [GrowthServicesModule], providers: [GrowthJobs] })
export class GrowthJobsModule {}
