import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { Redis } from "ioredis";
import pg from "pg";
import { inject } from "vitest";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/app.setup.js";
import { newId } from "../../src/common/ids.js";

export const urls = () => inject("urls");

/** Environment for code under test. Always the app role, like production. */
export function useTestEnv(overrides: Record<string, string> = {}) {
  const u = urls();
  Object.assign(process.env, {
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    DATABASE_URL: u.app,
    REDIS_URL: u.redis,
    CORS_ORIGINS: "http://localhost:8443",
    SENTRY_DSN: "",
    JWT_SECRET: "test-jwt-secret-0123456789abcdef0123456789",
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    OTP_DEV_ECHO: "true",
    // Every test talks from 127.0.0.1: the global per-IP budget is off except in its own test.
    THROTTLE_PER_MIN: "0",
    FILES_DIR: join(tmpdir(), "devengine-test-files"),
    ...overrides,
  });
}

/** A raw connection: `admin` bypasses RLS (seeding), `app` is subject to it, `owner` runs DDL. */
export async function connect(role: "admin" | "app" | "owner"): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: urls()[role] });
  await client.connect();
  return client;
}

/** Empty rate limits: all tests sign up from 127.0.0.1. */
export async function clearLimits(): Promise<void> {
  const redis = new Redis(urls().redis);
  await redis.flushdb();
  await redis.quit();
}

/** Starts the real HTTP app (same setup as main.ts) on a random port. */
export async function startApp(env: Record<string, string> = {}) {
  useTestEnv(env);
  await clearLimits();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false, bufferLogs: true });
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  const { port } = app.getHttpServer().address() as AddressInfo;
  return { app, url: `http://127.0.0.1:${port}/api/v1` };
}

/** Creates a tenant (as admin) and returns its id. */
export async function createTenant(admin: pg.Client, label: string): Promise<string> {
  const id = newId();
  await admin.query("insert into tenants (id, slug, name_en) values ($1, $2, $3)", [id, `${label}-${id.slice(-8)}`, label]);
  return id;
}

/** A tiny HTTP client that keeps cookies, like a browser tab. */
export function client(base: string) {
  const jar = new Map<string, string>();
  let token: string | undefined;
  async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body === undefined || Buffer.isBuffer(body) ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
        ...headers,
      },
      /* a picture goes as its bytes; its type is in the headers */ body: body === undefined ? undefined : Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i);
      const value = pair.slice(i + 1);
      if (!value || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) jar.delete(name);
      else jar.set(name, value);
    }
    const bytes = Buffer.from(await res.arrayBuffer()), text = bytes.toString("utf8");
    // files (CSV, ZIP) come as they are: see `text` and `bytes`
    const json = text && res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : undefined;
    if (json?.accessToken) token = json.accessToken;
    return { status: res.status, body: json, res, text, bytes };
  }
  return {
    get: (p: string) => call("GET", p),
    post: (p: string, b?: unknown) => call("POST", p, b ?? {}),
    patch: (p: string, b?: unknown) => call("PATCH", p, b ?? {}),
    put: (p: string, b?: unknown) => call("PUT", p, b ?? {}),
    /** any request with extra headers (Idempotency-Key, X-Device-Token) */
    send: (method: string, p: string, b?: unknown, headers: Record<string, string> = {}) => call(method, p, b, headers),
    jar,
    get token() {
      return token;
    },
    set token(t: string | undefined) {
      token = t;
    },
  };
}
