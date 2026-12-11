import type { NestExpressApplication } from "@nestjs/platform-express";
import helmet from "helmet";
import { Logger } from "nestjs-pino";
import { ENV, type Env } from "./config/env.js";

/** Everything main.ts applies to the HTTP app. Tests call it too, so they test the real setup. */
export function configureApp(app: NestExpressApplication): void {
  const env = app.get<Env>(ENV);
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix("api/v1");
  app.set("trust proxy", 1); // behind Caddy (and Cloudflare)
  app.disable("x-powered-by");
  app.use(helmet());
  app.useBodyParser("json", { limit: "1mb" });
  app.enableCors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    exposedHeaders: ["x-request-id"],
  });
  app.enableShutdownHooks();
}
