import { Module } from "@nestjs/common";
import { ClsService } from "nestjs-cls";
import { LoggerModule } from "nestjs-pino";
import { ENV, type Env } from "../../config/env.js";
import type { RequestContext } from "../context/request-context.js";

/** Fields that must never reach the logs (backend/AGENTS.md §3.13). */
export const REDACT = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  "*.password",
  "*.pin",
  "*.otp",
  "*.code",
  "*.phone",
  "*.token",
  "*.refreshToken",
];

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ENV, ClsService],
      useFactory: (env: Env, cls: ClsService<RequestContext>) => ({
        pinoHttp: {
          level: env.LOG_LEVEL,
          redact: { paths: REDACT, censor: "[redacted]" },
          genReqId: () => (cls.isActive() ? cls.getId() : undefined) ?? "none",
          customProps: () => (cls.isActive() ? { tenantId: cls.get("tenantId"), userId: cls.get("userId") } : {}),
          autoLogging: { ignore: (req) => (req.url ?? "").startsWith("/api/v1/health") },
          transport: env.NODE_ENV === "development" ? { target: "pino-pretty", options: { singleLine: true } } : undefined,
        },
      }),
    }),
  ],
})
export class LoggingModule {}
