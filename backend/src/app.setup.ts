import type { NestExpressApplication } from "@nestjs/platform-express";
import { DOC_TYPES, MAX_DOC_BYTES } from "@devengine/contracts/applications";
import { MAX_IMAGE_BYTES } from "@devengine/contracts/files";
import { json, raw, urlencoded } from "express";
import helmet from "helmet";
import { Logger } from "nestjs-pino";
import { ENV, type Env } from "./config/env.js";
import { MAX_PICTURE_BYTES, PICTURE_TYPES } from "@devengine/contracts/pictures";

/** Everything main.ts applies to the HTTP app. Tests call it too, so they test the real setup. */
export function configureApp(app: NestExpressApplication): void {
  const env = app.get<Env>(ENV);
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix("api/v1");
  app.set("trust proxy", 1); // behind Caddy (and Cloudflare)
  app.disable("x-powered-by");
  app.use(helmet());
  // Larger bodies only where they are needed: photos and papers (signed links) and product imports.
  app.use("/api/v1/uploads", raw({ type: [...DOC_TYPES], limit: Math.max(MAX_IMAGE_BYTES, MAX_DOC_BYTES) }));
  app.use(/^\/api\/v1\/(me\/avatar|platform\/auth\/account\/avatar|platform\/branding\/[^/]+|platform\/site-pictures\/[^/]+|store\/[^/]+\/account\/avatar)$/, raw({ type: [...PICTURE_TYPES], limit: MAX_PICTURE_BYTES }));
  app.use(/^\/api\/v1\/t\/[^/]+\/products\/import$/, json({ limit: "6mb" }));
  app.use(/^\/api\/v1\/t\/[^/]+\/moving(\/check)?$/, json({ limit: "8mb" }));
  // Couriers sign the body as it was sent, so webhooks stay raw.
  app.use("/api/v1/hooks", raw({ type: () => true, limit: "256kb" }));
  // The payment gateway sends its customers back with a form.
  app.use(/^\/api\/v1\/store\/[^/]+\/payments\/[^/]+\/return\//, urlencoded({ extended: false, limit: "64kb" }));
  app.use("/api/v1/billing-payments", urlencoded({ extended: false, limit: "64kb" }));
  app.useBodyParser("json", { limit: "1mb" });
  app.enableCors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    exposedHeaders: ["x-request-id"],
  });
  app.enableShutdownHooks();
}
