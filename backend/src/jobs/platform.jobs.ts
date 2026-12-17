import { noteProblem } from "../common/errors/problems.js";
import { jobFailed } from "./failed.js";
import { Inject, Injectable, Logger, Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import * as Sentry from "@sentry/nestjs";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { ENV, jobsInApi, type Env } from "../config/env.js";
import { PapersModule } from "../modules/applications/applications.module.js";
import { PapersService } from "../modules/applications/papers.service.js";
import { OutboxModule, PeopleMessages } from "../modules/outbox/people-messages.js";
import { ShopActivityService } from "../modules/shop-care/shop-activity.service.js";
import { ShopCareServicesModule } from "../modules/shop-care/shop-care.module.js";
import { ShopEraseService } from "../modules/shop-care/shop-erase.service.js";
import { ShopExportService } from "../modules/shop-care/shop-export.service.js";
import { DatabaseDays } from "../db/database-days.js";
import { ProblemLog } from "../modules/problems/problem-log.js";
import { HEARTBEAT_KEYS, PLATFORM_QUEUE } from "./names.js";
import { closeSoon } from "./shop-queue.js";

/** DevEngine's own chores: its messages to people, how much shops use it, and the end of deleted shops. */
@Injectable()
export class PlatformJobs implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("PlatformJobs");
  private connections: Redis[] = [];
  private queue?: Queue;
  private worker?: Worker;
  constructor(
    @Inject(ENV) private readonly env: Env, @Inject(PeopleMessages) private readonly messages: PeopleMessages, @Inject(ShopActivityService) private readonly activity: ShopActivityService,
    @Inject(ShopEraseService) private readonly erase: ShopEraseService, @Inject(ShopExportService) private readonly exports: ShopExportService, @Inject(PapersService) private readonly papers: PapersService,
    @Inject(ProblemLog) private readonly problems: ProblemLog, @Inject(DatabaseDays) private readonly days: DatabaseDays,
  ) {}

  async run(name: string, now = new Date()): Promise<void> {
    if (name === "database.size") await this.days.take();
    else if (name === "messages.sweep") await this.messages.sweep(now);
    else if (name === "shops.activity") {
      await this.activity.countAll(now, (tenantId, err) => {
        this.log.error({ err, tenantId }, "a shop's use could not be counted");
        noteProblem({ source: "job", place: name, err, tenantId });
        Sentry.captureException(err, { tags: { tenantId, job: name } });
      });
    } else if (name === "shops.care") this.log.log({ erased: await this.erase.runDue(now), exports: await this.exports.sweep(now), papers: await this.papers.sweep(now), problems: await this.problems.sweep(now) }, "old shop data cleared");
  }

  async onModuleInit(): Promise<void> {
    if ((!this.env.IS_WORKER && !jobsInApi(this.env)) || this.env.NODE_ENV === "test") return;
    const beat = this.connect();
    this.queue = new Queue(PLATFORM_QUEUE, { connection: this.connect() });
    this.worker = new Worker(PLATFORM_QUEUE, async (job) => {
      if (job.name === "heartbeat") await beat.set(HEARTBEAT_KEYS[1], new Date().toISOString(), "EX", 180);
      else await this.run(job.name);
    }, { connection: this.connect(), concurrency: 2 });
    this.worker.on("failed", (job, err) => jobFailed(this.log, job, err));
    this.worker.on("error", () => undefined);
    const keep = { removeOnComplete: 20, removeOnFail: 100 };
    await this.queue.upsertJobScheduler("heartbeat", { every: 60_000 }, { name: "heartbeat", opts: keep });
    await this.queue.upsertJobScheduler("messages.sweep", { pattern: "*/5 * * * *", tz: "Asia/Dhaka" }, { name: "messages.sweep", opts: keep });
    await this.queue.upsertJobScheduler("shops.activity", { pattern: "12 * * * *", tz: "Asia/Dhaka" }, { name: "shops.activity", opts: keep });
    await this.queue.upsertJobScheduler("database.size", { pattern: "48 * * * *", tz: "Asia/Dhaka" }, { name: "database.size", opts: keep });
    await this.queue.upsertJobScheduler("shops.care", { pattern: "20 4 * * *", tz: "Asia/Dhaka" }, { name: "shops.care", opts: keep });
    // Right after a start too, so a new server doesn't show empty numbers for an hour.
    await this.queue.add("shops.activity", {}, { ...keep, jobId: `start-${Math.floor(Date.now() / 600_000)}` });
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

@Module({ imports: [OutboxModule, ShopCareServicesModule, PapersModule], providers: [PlatformJobs], exports: [PlatformJobs] })
export class PlatformJobsModule {}
