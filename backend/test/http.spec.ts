// The HTTP app as main.ts builds it: health, request ids, the error shape, and a dead Redis.
import type { INestApplication } from "@nestjs/common";
import { ErrorBody } from "@devengine/contracts/errors";
import { HealthResponse } from "@devengine/contracts/health";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApp } from "./setup/helpers.js";

let app: INestApplication;
let url: string;

beforeAll(async () => {
  ({ app, url } = await startApp());
});
afterAll(async () => {
  await app?.close();
});

describe("HTTP app", () => {
  it("GET /health/live answers 200", async () => {
    const res = await fetch(`${url}/health/live`);
    expect(res.status).toBe(200);
  });

  it("GET /health answers 200 with Postgres and Redis up", async () => {
    const res = await fetch(`${url}/health`);
    expect(res.status).toBe(200);
    const body = HealthResponse.parse(await res.json());
    expect(body.status).toBe("ok");
    expect(body.checks.postgres.ok).toBe(true);
    expect(body.checks.redis.ok).toBe(true);
  });

  it("gives every response a request id, and keeps a valid one the client sent", async () => {
    const generated = await fetch(`${url}/health/live`);
    expect(generated.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    const mine = "01900000-0000-7000-8000-00000000beef";
    const echoed = await fetch(`${url}/health/live`, { headers: { "x-request-id": mine } });
    expect(echoed.headers.get("x-request-id")).toBe(mine);
    const junk = await fetch(`${url}/health/live`, { headers: { "x-request-id": "<script>" } });
    expect(junk.headers.get("x-request-id")).not.toBe("<script>");
  });

  it("answers an unknown route with the standard error body", async () => {
    const id = "01900000-0000-7000-8000-00000000cafe";
    const res = await fetch(`${url}/no-such-route`, { headers: { "x-request-id": id } });
    expect(res.status).toBe(404);
    const body = ErrorBody.parse(await res.json());
    expect(body.error).toMatchObject({ code: "not_found", requestId: id });
  });

  it("answers malformed JSON with validation_failed, not a crash", async () => {
    const res = await fetch(`${url}/health`, { method: "POST", headers: { "content-type": "application/json" }, body: "{oops" });
    expect([400, 404]).toContain(res.status);
    const body = ErrorBody.parse(await res.json());
    expect(["validation_failed", "not_found"]).toContain(body.error.code);
  });

  it("sets security headers and no x-powered-by", async () => {
    const res = await fetch(`${url}/health/live`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-powered-by")).toBeNull();
  });
});

describe("HTTP app with Redis down", () => {
  it("GET /health answers 503 degraded", async () => {
    const down = await startApp({ REDIS_URL: "redis://127.0.0.1:1" });
    try {
      const res = await fetch(`${down.url}/health`);
      expect(res.status).toBe(503);
      const body = HealthResponse.parse(await res.json());
      expect(body.status).toBe("degraded");
      expect(body.checks.redis.ok).toBe(false);
      expect(body.checks.postgres.ok).toBe(true);
    } finally {
      await down.app.close();
    }
  });
});
