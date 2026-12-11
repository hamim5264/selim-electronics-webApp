import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

const base = {
  DATABASE_URL: "postgresql://devengine_app:x@localhost:5432/devengine",
  REDIS_URL: "redis://localhost:6379",
  JWT_SECRET: "x".repeat(32),
  APP_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
};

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
    expect(parseEnv({ ...base, NODE_ENV: "production" }).OTP_DEV_ECHO).toBe(false);
  });
});
