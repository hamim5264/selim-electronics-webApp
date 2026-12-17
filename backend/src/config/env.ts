import { z } from "zod";

const csv = z
  .string()
  .default("")
  .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));

const secret = z.string().optional().transform((v) => v || undefined);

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
  /** 32 random bytes, base64: encrypts TOTP secrets and the data keys of shops' courier keys. */
  APP_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64-encoded"),
  /** Which key that is. To rotate: raise it, set the new key, and list the old one in APP_ENCRYPTION_OLD_KEYS. */
  APP_ENCRYPTION_KEY_VERSION: z.coerce.number().int().min(1).default(1),
  /** "1:<base64>,2:<base64>": keys that still open what was stored with them. */
  APP_ENCRYPTION_OLD_KEYS: csv,
  /** Keyed hash of customers' phone numbers in the shared COD-risk counts. Never change it: old counts would be lost. */
  PHONE_HASH_PEPPER: z.string().min(16).optional(),
  /** Where couriers reach this API (webhook addresses shown to shops). */
  API_ORIGIN: z.url().default("http://localhost:3000"),
  /** Development and tests only: lets a courier definition point to http://127.0.0.1 (a fake courier). */
  COURIER_ALLOW_LOCAL: z.stringbool().default(false),
  /** Refresh cookies get the Secure flag. Off only for plain-http local development. */
  COOKIE_SECURE: z.stringbool().optional(),
  /** Development only: return OTP codes in the response, because no SMS is sent locally. */
  OTP_DEV_ECHO: z.stringbool().default(false),
  /** Requests per minute per client IP before 429 (0 = off, for load tests only). */
  THROTTLE_PER_MIN: z.coerce.number().int().min(0).default(600),
  /** Where the web app runs; invite links point here. */
  WEB_ORIGIN: z.url().default("http://localhost:8444"),
  /** The address of a shop's website; `{slug}` is the shop. Production: https://{slug}.<STORE_DOMAIN>. */
  STORE_URL: z.string().refine((u) => u.includes("{slug}") && URL.canParse(u.replace("{slug}", "shop")), "a web address with {slug} in it").default("http://localhost:3001/{slug}"),
  /** Shops' websites live under this name, and shops point their own domains to stores.<STORE_DOMAIN>. */
  STORE_DOMAIN: z.string().toLowerCase().default("localhost"),
  /** Shared with the storefront server, which asks for every visitor from one address: its requests aren't throttled per IP. */
  STOREFRONT_KEY: z.string().min(16).optional().or(z.literal("").transform(() => undefined)),
  /** Where this server reaches the storefront server, to say that a shop changed its website. Empty = its pages refresh by themselves. */
  STOREFRONT_INTERNAL_URL: z.url().or(z.literal("")).default(""),
  /** Cloudflare Turnstile on sign-in codes and checkout of shops' websites. Both or neither; needed in production. */
  TURNSTILE_SITE_KEY: z.string().optional().transform((v) => v || undefined),
  TURNSTILE_SECRET: z.string().optional().transform((v) => v || undefined),
  /** Who carries SMS. "console" sends nothing (development); production needs a real one. */
  SMS_PROVIDER: z.enum(["console", "sslwireless", "smsnetbd"]).default("console"),
  SSLWIRELESS_TOKEN: secret, SSLWIRELESS_SID: secret,
  SMSNETBD_KEY: secret,
  /** Optional: an approved sender name at Alpha SMS. */
  SMSNETBD_SENDER: secret,
  /** Email through Resend. Both or neither; without them invitations and codes go by SMS only. */
  RESEND_API_KEY: secret, MAIL_FROM: secret,
  /** Push messages through Firebase: the service account's JSON file, base64. Empty = off. */
  FCM_SERVICE_ACCOUNT: secret,
  /** Development and tests only: addresses that play the part of the SMS, email and push services. */
  SMS_API_URL: secret, MAIL_API_URL: secret, FCM_API_URL: secret,
  /** DevEngine's own SSLCommerz store: shops pay their plan with it. Both or neither; without them they pay by hand. */
  BILLING_SSLCOMMERZ_STORE_ID: secret, BILLING_SSLCOMMERZ_PASSWORD: secret,
  /** true = SSLCommerz's test system: no real money. */
  BILLING_SSLCOMMERZ_SANDBOX: z.stringbool().default(false),
  /** Development and tests only: another address that plays the part of SSLCommerz. */
  SSLCOMMERZ_URL: z.string().optional().transform((v) => v || undefined),
  /** Development and tests only: addresses that play the part of Meta's Graph API (WhatsApp, Conversions API) and TikTok's Events API. */
  META_GRAPH_URL: secret, TIKTOK_API_URL: secret,
  /** Where uploaded files are kept until Cloudflare R2 takes over at deployment (H10). */
  FILES_DIR: z.string().min(1).default(".data/files"),
  /** Run image and import jobs inside the API too (default: only in development and tests, so one process is enough). */
  JOBS_IN_API: z.stringbool().optional(),
  /** Set by worker.ts itself: jobs always run there. */
  IS_WORKER: z.stringbool().default(false),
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
  if (!env.TURNSTILE_SECRET !== !env.TURNSTILE_SITE_KEY) throw new Error("Set both TURNSTILE_SITE_KEY and TURNSTILE_SECRET, or neither.");
  if (env.SMS_PROVIDER === "sslwireless" && !(env.SSLWIRELESS_TOKEN && env.SSLWIRELESS_SID)) throw new Error("SMS_PROVIDER=sslwireless needs SSLWIRELESS_TOKEN and SSLWIRELESS_SID.");
  if (env.SMS_PROVIDER === "smsnetbd" && !env.SMSNETBD_KEY) throw new Error("SMS_PROVIDER=smsnetbd needs SMSNETBD_KEY.");
  if (!env.RESEND_API_KEY !== !env.MAIL_FROM) throw new Error("Set both RESEND_API_KEY and MAIL_FROM, or neither.");
  if (!env.BILLING_SSLCOMMERZ_STORE_ID !== !env.BILLING_SSLCOMMERZ_PASSWORD) throw new Error("Set both BILLING_SSLCOMMERZ_STORE_ID and BILLING_SSLCOMMERZ_PASSWORD, or neither.");
  if (env.NODE_ENV === "production" && env.BILLING_SSLCOMMERZ_SANDBOX) throw new Error("BILLING_SSLCOMMERZ_SANDBOX must be off in production: plans would be paid with test money.");
  if (env.NODE_ENV === "production" || env.NODE_ENV === "staging") {
    if (env.COURIER_ALLOW_LOCAL) throw new Error("COURIER_ALLOW_LOCAL must be off in staging and production.");
    if (env.SMS_API_URL || env.MAIL_API_URL || env.FCM_API_URL) throw new Error("SMS_API_URL, MAIL_API_URL and FCM_API_URL must be unset in staging and production.");
    if (env.SMS_PROVIDER === "console" && env.NODE_ENV === "production") throw new Error("SMS_PROVIDER is required in production: nobody could sign up without codes.");
    if (env.SSLCOMMERZ_URL) throw new Error("SSLCOMMERZ_URL must be unset in staging and production.");
    if (env.META_GRAPH_URL || env.TIKTOK_API_URL) throw new Error("META_GRAPH_URL and TIKTOK_API_URL must be unset in staging and production.");
    if (env.STORE_DOMAIN === "localhost") throw new Error("STORE_DOMAIN and STORE_URL are required in staging and production.");
    if (!env.TURNSTILE_SECRET && env.NODE_ENV === "production") throw new Error("TURNSTILE_SITE_KEY and TURNSTILE_SECRET are required in production.");
    if (!env.STOREFRONT_KEY) throw new Error("STOREFRONT_KEY is required in staging and production.");
    if (!env.PHONE_HASH_PEPPER) throw new Error("PHONE_HASH_PEPPER is required in staging and production.");
  }
  return env;
}

/** The address of a shop's website, without a slash at the end. */
export const storeUrl = (env: Env, slug: string) => env.STORE_URL.replace("{slug}", slug).replace(/\/+$/, "");

export const jobsInApi = (env: Env) => env.JOBS_IN_API ?? (env.NODE_ENV === "development" || env.NODE_ENV === "test");

/** Secure cookies everywhere except plain-http local development. */
export const cookieSecure = (env: Env) => env.COOKIE_SECURE ?? (env.NODE_ENV !== "development" && env.NODE_ENV !== "test");
