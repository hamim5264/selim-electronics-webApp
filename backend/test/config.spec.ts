import { describe, expect, it } from "vitest";
import { parseEnv, storeUrl } from "../src/config/env.js";

const base = {
  DATABASE_URL: "postgresql://devengine_app:x@localhost:5432/devengine",
  REDIS_URL: "redis://localhost:6379",
  JWT_SECRET: "x".repeat(32),
  APP_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
};

/** what staging and production need on top */
const live = { ...base, PHONE_HASH_PEPPER: "p".repeat(32), STORE_DOMAIN: "shops.test", STORE_URL: "https://{slug}.shops.test", STOREFRONT_KEY: "k".repeat(32), TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET: "secret", SMS_PROVIDER: "smsnetbd", SMSNETBD_KEY: "key" };

describe("environment", () => {
  it("accepts a valid environment and fills defaults", () => {
    const env = parseEnv({ ...base, CORS_ORIGINS: "http://a.test, http://b.test" });
    expect(env.PORT).toBe(3000);
    expect(env.CORS_ORIGINS).toEqual(["http://a.test", "http://b.test"]);
    expect(env.SENTRY_DSN).toBeUndefined();
  });

  it("refuses to start without a database URL", () => {
    expect(() => parseEnv({ REDIS_URL: base.REDIS_URL })).toThrow(/Invalid environment/);
  });

  it("refuses to connect as the schema owner or a superuser (they skip RLS)", () => {
    expect(() => parseEnv({ ...base, DATABASE_URL: "postgresql://devengine_owner:x@localhost/devengine" })).toThrow(/devengine_app/);
    expect(() => parseEnv({ ...base, DATABASE_URL: "postgresql://postgres:x@localhost/devengine" })).toThrow(/devengine_app/);
  });

  it("needs a strong token secret and a 32-byte encryption key", () => {
    expect(() => parseEnv({ ...base, JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
    expect(() => parseEnv({ ...base, APP_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64") })).toThrow(/APP_ENCRYPTION_KEY/);
  });

  it("never echoes OTP codes outside development", () => {
    expect(() => parseEnv({ ...base, NODE_ENV: "production", OTP_DEV_ECHO: "true" })).toThrow(/OTP_DEV_ECHO/);
    expect(parseEnv({ ...live, NODE_ENV: "production" }).OTP_DEV_ECHO).toBe(false);
  });

  it("needs the phone pepper and refuses local couriers outside development", () => {
    expect(() => parseEnv({ ...live, NODE_ENV: "staging", PHONE_HASH_PEPPER: undefined })).toThrow(/PHONE_HASH_PEPPER/);
    expect(() => parseEnv({ ...live, NODE_ENV: "production", COURIER_ALLOW_LOCAL: "true" })).toThrow(/COURIER_ALLOW_LOCAL/);
  });

  it("SMS and email: the chosen provider needs its keys, and production needs a provider", () => {
    expect(() => parseEnv({ ...live, SMS_PROVIDER: "console", NODE_ENV: "production" })).toThrow(/SMS_PROVIDER/);
    expect(parseEnv({ ...live, SMS_PROVIDER: "console", NODE_ENV: "staging" }).SMS_PROVIDER).toBe("console");
    expect(() => parseEnv({ ...base, SMS_PROVIDER: "sslwireless", SSLWIRELESS_TOKEN: "t" })).toThrow(/SSLWIRELESS_SID/);
    expect(() => parseEnv({ ...base, SMS_PROVIDER: "smsnetbd" })).toThrow(/SMSNETBD_KEY/);
    expect(() => parseEnv({ ...base, RESEND_API_KEY: "re_x" })).toThrow(/MAIL_FROM/);
    expect(() => parseEnv({ ...live, SMS_API_URL: "http://127.0.0.1:1", NODE_ENV: "production" })).toThrow(/SMS_API_URL/);
  });

  it("DevEngine's own gateway: both keys or none, and never test money in production", () => {
    expect(() => parseEnv({ ...base, BILLING_SSLCOMMERZ_STORE_ID: "x" })).toThrow(/BILLING_SSLCOMMERZ_PASSWORD/);
    expect(() => parseEnv({ ...live, NODE_ENV: "production", BILLING_SSLCOMMERZ_STORE_ID: "x", BILLING_SSLCOMMERZ_PASSWORD: "y", BILLING_SSLCOMMERZ_SANDBOX: "true" })).toThrow(/SANDBOX/);
  });

  it("the websites of shops: addresses, captcha, and no pretend payment service outside development", () => {
    for (const [change, says] of [[{ STORE_DOMAIN: undefined }, /STORE_DOMAIN/], [{ TURNSTILE_SITE_KEY: "", TURNSTILE_SECRET: "" }, /TURNSTILE/], [{ SSLCOMMERZ_URL: "http://127.0.0.1:1" }, /SSLCOMMERZ_URL/], [{ STOREFRONT_KEY: "" }, /STOREFRONT_KEY/]] as const) {
      expect(() => parseEnv({ ...live, ...change, NODE_ENV: "production" })).toThrow(says);
    }
    expect(() => parseEnv({ ...base, TURNSTILE_SITE_KEY: "only-one" })).toThrow(/both/);
    expect(() => parseEnv({ ...base, STORE_URL: "https://shops.test" })).toThrow(/slug/);
    expect(storeUrl(parseEnv({ ...live, NODE_ENV: "production" }), "rupa")).toBe("https://rupa.shops.test");
  });
});
