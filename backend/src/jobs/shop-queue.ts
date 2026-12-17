import { Global, Inject, Injectable, Module, type OnModuleDestroy } from "@nestjs/common";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { AppError } from "../common/errors/app-error.js";
import { ENV, type Env } from "../config/env.js";

export const SHOP_QUEUE = "shop";
/** What a job carries: ids only, never shop data. */
export type ShopJob = { tenantId: string; id: string };
export type ShopJobName = "image.process" | "products.import" | "notice.send" | "export.build" | "shop.export" | "shop.growth" | "data.import" | "data.undo" | "webhook.send";

/** Closes queues and workers, but a shutdown never waits more than 5 seconds for a Redis that is gone. */
export async function closeSoon(all: { close: () => Promise<unknown> }[]): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([Promise.all(all.map((x) => x.close())).catch(() => undefined), new Promise((r) => (timer = setTimeout(r, 5_000)))]);
  clearTimeout(timer);
}

/** Hands work for one shop to the worker (src/jobs/shop.jobs.ts). Call it after the transaction commits. */
@Injectable()
export class ShopQueue implements OnModuleDestroy {
  private readonly connection: Redis;
  private readonly queue: Queue<ShopJob>;

  constructor(@Inject(ENV) env: Env) {
    // One retry, so a request gets an answer while Redis is down instead of waiting for it.
    this.connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
    this.connection.on("error", () => undefined); // health and the rate limiter report it
    this.queue = new Queue<ShopJob>(SHOP_QUEUE, { connection: this.connection });
    this.queue.on("error", () => undefined);
  }

  /** The same job for the same id is queued once until it finishes. */
  async add(name: ShopJobName, job: ShopJob): Promise<void> {
    try {
      await this.queue.add(name, job, { jobId: `${name}-${job.id}`, attempts: 3, backoff: { type: "exponential", delay: 2_000 }, removeOnComplete: true, removeOnFail: true });
    } catch {
      throw new AppError("unavailable", "This can't be processed right now. Try again in a minute.");
    }
  }

  async onModuleDestroy(): Promise<void> {
    await closeSoon([this.queue]);
    this.connection.disconnect();
  }
}

@Global()
@Module({ providers: [ShopQueue], exports: [ShopQueue] })
export class ShopQueueModule {}
