import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) process.loadEnvFile(".env");

// Migrations and `prisma migrate` run as the schema owner (devengine_owner).
// Prisma Studio runs as the local superuser, because FORCE ROW LEVEL SECURITY hides
// every shop row from any other role that has no tenant set.
const url = process.env.PRISMA_STUDIO ? process.env.DATABASE_ADMIN_URL : process.env.DATABASE_OWNER_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node scripts/seed.ts",
  },
  datasource: {
    // `prisma generate` needs no database; the placeholder only keeps it from failing in CI.
    url: url ?? "postgresql://placeholder@localhost:5432/devengine",
  },
});
