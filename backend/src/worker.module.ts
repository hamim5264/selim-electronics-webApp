import { Module } from "@nestjs/common";
import { ClsModule } from "nestjs-cls";
import { LoggerModule } from "nestjs-pino";
import { RateLimitModule } from "./common/rate-limit.js";
import { ConfigModule } from "./config/config.module.js";
import { ENV, type Env } from "./config/env.js";
import { DbModule } from "./db/db.module.js";
import { PlatformJobsModule } from "./jobs/platform.jobs.js";
import { BillingJobsModule } from "./jobs/billing.jobs.js";
import { GrowthJobsModule } from "./jobs/growth.jobs.js";
import { ShopJobsModule } from "./jobs/shop.jobs.js";
import { ShopQueueModule } from "./jobs/shop-queue.js";
import { SystemJobs } from "./jobs/system.jobs.js";
import { LiveModule } from "./modules/live/live.module.js";
import { MessagingModule } from "./modules/messaging/messaging.module.js";
import { NoticeServicesModule } from "./modules/notices/notices.module.js";
import { TenancyModule } from "./modules/tenancy/tenancy.module.js";
import { RedisModule } from "./redis/redis.module.js";
import { ProblemLogModule } from "./modules/problems/problem-log.js";
import { StorageModule } from "./storage/storage.js";

@Module({
  imports: [
    ConfigModule,
    ClsModule.forRoot({ global: true }),
    LoggerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          transport: env.NODE_ENV === "development" ? { target: "pino-pretty", options: { singleLine: true } } : undefined,
        },
      }),
    }),
    DbModule,
    RedisModule,
    ProblemLogModule,
    RateLimitModule,
    TenancyModule,
    LiveModule,
    MessagingModule,
    NoticeServicesModule,
    StorageModule,
    ShopQueueModule,
    ShopJobsModule,
    BillingJobsModule,
    GrowthJobsModule,
    PlatformJobsModule,
  ],
  providers: [SystemJobs],
})
export class WorkerModule {}
