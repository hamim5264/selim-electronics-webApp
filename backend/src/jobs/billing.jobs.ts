import { jobFailed } from "./failed.js";
import { Inject, Injectable, Logger, Module, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { ENV, jobsInApi, type Env } from "../config/env.js";
import { BillingServicesModule } from "../modules/billing/billing.module.js";
import { BillingPayService } from "../modules/billing/pay.service.js";
import { PlatformBillingService } from "../modules/billing/platform-billing.service.js";
import { closeSoon } from "./shop-queue.js";

export const BILLING_QUEUE = "billing";

/** DevEngine's own bills have a queue of their own: no import or courier can hold them up. */
@Injectable()
export class BillingJobs implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger("BillingJobs");
  private connections: Redis[] = [];
  private queue?: Queue;
  private worker?: Worker;
  constructor(@Inject(ENV) private readonly env: Env, @Inject(PlatformBillingService) private readonly billing: PlatformBillingService, @Inject(BillingPayService) private readonly pay: BillingPayService) {}

  async onModuleInit(): Promise<void> {
    if ((!this.env.IS_WORKER && !jobsInApi(this.env)) || this.env.NODE_ENV === "test") return;
    this.queue = new Queue(BILLING_QUEUE, { connection: this.connect() });
    this.worker = new Worker(BILLING_QUEUE, async (job) => {
      if (job.name === "billing.payments") await this.pay.sweep();
      else if (job.name === "billing.run") {
        const r = await this.billing.runAll();
        this.log.log({ shops: r.shops, issued: r.issued, moved: r.moved.length, reminded: r.reminded, failed: r.failed }, "billing run finished");
      }
    }, { connection: this.connect(), concurrency: 1 });
    this.worker.on("failed", (job, err) => jobFailed(this.log, job, err));
    this.worker.on("error", () => undefined);
    await this.queue.upsertJobScheduler("billing.run", { pattern: "5 * * * *", tz: "Asia/Dhaka" }, { name: "billing.run" });
    await this.queue.upsertJobScheduler("billing.payments", { pattern: "*/5 * * * *", tz: "Asia/Dhaka" }, { name: "billing.payments" });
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

@Module({ imports: [BillingServicesModule], providers: [BillingJobs] })
export class BillingJobsModule {}
