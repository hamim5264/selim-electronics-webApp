// Starts Postgres 18 and Redis 8 once per test run (Testcontainers), creates the roles with
// the same init script as local Docker and the servers, and applies the migrations as the owner.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { RedisContainer, type StartedRedisContainer } from "@testcontainers/redis";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { seedPlatformDefaults } from "../../src/db/platform-defaults.js";

export type TestUrls = { app: string; owner: string; admin: string; redis: string };

declare module "vitest" {
  export interface ProvidedContext {
    urls: TestUrls;
  }
}

const backendDir = fileURLToPath(new URL("../..", import.meta.url));
const initScript = fileURLToPath(new URL("../../../infra/postgres/init/001-roles.sh", import.meta.url));

let postgres: StartedPostgreSqlContainer | undefined;
let redis: StartedRedisContainer | undefined;

export async function setup(project: TestProject) {
  [postgres, redis] = await Promise.all([
    new PostgreSqlContainer("postgres:18-alpine")
      .withUsername("postgres")
      .withPassword("postgres")
      .withDatabase("postgres")
      .withEnvironment({ DEVENGINE_OWNER_PASSWORD: "owner_test", DEVENGINE_APP_PASSWORD: "app_test" })
      .withCopyFilesToContainer([{ source: initScript, target: "/docker-entrypoint-initdb.d/001-roles.sh", mode: 0o755 }])
      .start(),
    new RedisContainer("redis:8-alpine").start(),
  ]);

  const base = `${postgres.getHost()}:${postgres.getPort()}/devengine`;
  const urls: TestUrls = {
    app: `postgresql://devengine_app:app_test@${base}`,
    owner: `postgresql://devengine_owner:owner_test@${base}`,
    admin: `postgresql://postgres:postgres@${base}`,
    redis: `redis://${redis.getHost()}:${redis.getPort()}`,
  };

  const migrate = spawnSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: backendDir,
    env: { ...process.env, DATABASE_OWNER_URL: urls.owner },
    encoding: "utf8",
  });
  if (migrate.status !== 0) throw new Error(`prisma migrate deploy failed:\n${migrate.stdout}\n${migrate.stderr}`);

  // The product's plans and add-ons, as in every real database (scripts/seed.ts).
  const owner = new pg.Client({ connectionString: urls.owner });
  await owner.connect();
  try {
    await seedPlatformDefaults(owner);
  } finally {
    await owner.end();
  }

  project.provide("urls", urls);
}

export async function teardown() {
  await Promise.all([postgres?.stop(), redis?.stop()]);
}
