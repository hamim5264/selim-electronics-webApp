import { z } from "zod";

const csv = z
  .string()
  .default("")
  .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  APP_VERSION: z.string().default("dev"),
  DATABASE_URL: z.url(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  REDIS_URL: z.url(),
  CORS_ORIGINS: csv,
  SENTRY_DSN: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  /** Signs access tokens (HS256). At least 32 random characters; different per environment. */
  JWT_SECRET: z.string().min(32),
  /** 32 random bytes, base64: encrypts TOTP secrets (and, from H5, shops' gateway keys). */
  APP_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64-encoded"),
  /** Refresh cookies get the Secure flag. Off only for plain-http local development. */
  COOKIE_SECURE: z.stringbool().optional(),
  /** Development only: return OTP codes in the response, because no SMS is sent locally. */
  OTP_DEV_ECHO: z.stringbool().default(false),
  /** Requests per minute per client IP before 429 (0 = off, for load tests only). */
  THROTTLE_PER_MIN: z.coerce.number().int().min(0).default(600),
  /** Where the web app runs; invite links point here. */
  WEB_ORIGIN: z.url().default("http://localhost:8444"),
  /** Serve the OpenAPI document at /api/v1/docs (on by default except in production). */
  API_DOCS: z.stringbool().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

/** Dependency-injection token for the validated environment. */
export const ENV = Symbol("ENV");

/**
 * Reads and validates the environment once. Exits early with a readable message when
 * something is missing, and refuses to connect as anything but the app role, because
 * the schema owner and superusers skip row-level security (backend/AGENTS.md §3.3).
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  const env = result.data;
  const dbUser = decodeURIComponent(new URL(env.DATABASE_URL).username);
  if (dbUser !== "devengine_app") {
    throw new Error(
      `DATABASE_URL must use the devengine_app role (got "${dbUser}"). The owner and superusers bypass row-level security.`,
    );
  }
  if (env.OTP_DEV_ECHO && (env.NODE_ENV === "production" || env.NODE_ENV === "staging")) {
    throw new Error("OTP_DEV_ECHO must be off in staging and production.");
  }
  return env;
}

/** Secure cookies everywhere except plain-http local development. */
export const cookieSecure = (env: Env) => env.COOKIE_SECURE ?? (env.NODE_ENV !== "development" && env.NODE_ENV !== "test");
