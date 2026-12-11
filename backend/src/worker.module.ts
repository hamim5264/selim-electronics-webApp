import { Module } from "@nestjs/common";
import { ClsModule } from "nestjs-cls";
import { LoggerModule } from "nestjs-pino";
import { ConfigModule } from "./config/config.module.js";
import { ENV, type Env } from "./config/env.js";
import { DbModule } from "./db/db.module.js";
import { SystemJobs } from "./jobs/system.jobs.js";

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
  ],
  providers: [SystemJobs],
})
export class WorkerModule {}
