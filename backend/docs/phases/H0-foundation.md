# H0 · Foundation

**Status:** ☑ done (11 Dec 2026, locally) · **Depends on:** nothing · **Unblocks:** every other step

**Goal:** the skeleton every later step builds on: workspaces, shared packages, a NestJS API and worker that start, Prisma with the tenant-isolation machinery proven by tests, local Postgres and Redis in Docker, and CI.

**Read first:** design §2 (stack), §4 (layout), §5 (tenancy and RLS), §7.2 (request pipeline), §8 (API conventions), §13–§14 (servers, operations). PLAN.md §2 (versions) and §4 (layout).

**Owner's decision (11 Dec 2026): everything is built and tested locally first; servers come at the end.** The staging server work that was "part B" of this step moved to [H10](H10-hardening-launch.md) (part A there).

---

## Part A · Local foundation

### A1. Toolchain
- [x] `.mise.toml`: `node = "26"`; removed the unused `npm:pnpm` entry. `mise install` → Node 26.15.0.
- [x] `.github/workflows/deploy.yml` (Pages): Node 26. Nothing else changes in it.
- [x] Root `package.json`: add `"workspaces": ["backend", "packages/*"]` and the root scripts from backend/README.md (`dev:api`, `dev:worker`, `test:api`, `typecheck:api`, `db:up`, `db:down`, `db:migrate`, `db:seed`, `db:reset`, `db:studio`). Keep `dev`, `build`, `test`, `typecheck` exactly as they are.
- [x] `npm install` at the root still works; `npm run dev`, `npm run build`, `npm test`, `npm run typecheck` still pass for the web app.

### A2. `packages/contracts`
- [x] Package `@devengine/contracts` (TypeScript source, consumed directly by both sides; no build step needed in dev).
- [x] `errors.ts`: the error code enum (`unauthenticated`, `forbidden`, `feature_locked`, `feature_paused`, `limit_reached`, `tenant_read_only`, `tenant_locked`, `validation_failed`, `not_found`, `version_conflict`, `idempotency_mismatch`, `idempotency_in_progress`, `price_changed`, `out_of_stock`, `rate_limited`, `internal`) and the error response schema `{ error: { code, message, details?, requestId } }`.
- [x] `features.ts`: re-exports the feature and limit keys from `@devengine/core`. (Permission keys and roles from `src/data/shop/team.ts` move in H1, when the PermissionGuard needs them; that file mixes them with prototype store code.)
- [x] `health.ts`: the health response schema.
- [x] `common.ts`: shared Zod pieces (uuid, paisa amount, quantity, Dhaka date, cursor page).

### A3. `packages/core`
- [x] Package `@devengine/core` with its own `vitest` config.
- [x] Moved the modules that are already pure, **with their tests**: `entitlements/catalogue`, `entitlements/resolver` (needed by H1) and `posMath` (H3). The other rule files in design §4.1 mix pure rules with the prototype's store (`*Tx`, `base.ts`), so each moves, split, in the step that first needs it (list in `packages/core/README.md`).
- [x] The old file in `src/` becomes `export * from "@devengine/core/<module>"`. No web import changes.
- [x] Web: `npm run typecheck`, `npm test` (all 242+ tests, counting moved ones under `packages/core`), `npm run build` all pass; the Vite dev server serves the moved modules from `packages/core`. *(A click-through of the POS and plan-lock screens in a browser was not done; the build, the typecheck and the 242 tests cover them.)*

### A4. Backend skeleton (NestJS)
- [x] `backend/package.json` (`@devengine/backend`, ESM), `tsconfig.json` (strict, decorators, NodeNext), `.swcrc`. Builds with the SWC CLI; `scripts/dev.ts` runs SWC in watch mode + `node --watch` (the Nest CLI was dropped, see MEMORY.md).
- [x] `src/config/`: environment read once and validated with Zod at start (`NODE_ENV`, `PORT`, `DATABASE_URL` (app role), `DATABASE_OWNER_URL` (migrations), `REDIS_URL`, `CORS_ORIGINS`, `SENTRY_DSN`, `LOG_LEVEL`). Missing or invalid → process exits with a clear message. `.env.example` lists them with local values.
- [x] `src/main.ts`: global prefix `/api/v1`, Helmet, CORS from config, body size limit, graceful shutdown (`enableShutdownHooks`), trust proxy (Caddy).
- [x] `src/common/context/`: nestjs-cls with `{ requestId, userId?, tenantId?, memberId?, branchIds?, isPlatform }`; request id taken from `x-request-id` or generated (UUID v7), echoed in the response header.
- [x] Logging: nestjs-pino, JSON, includes `requestId` and `tenantId`, redacts `authorization`, `cookie`, `password`, `pin`, `otp`, `phone`.
- [x] Errors: `AppError(code, message, details?, status)` + a global exception filter producing the contract error shape (Zod errors → `validation_failed` with field details; unknown errors → `internal`, logged, sent to Sentry).
- [x] Sentry: initialised from config; disabled when the DSN is empty; tags `requestId` and `tenantId`; no request bodies.
- [x] `modules/health`: `GET /api/v1/health/live` (process up) and `GET /api/v1/health` (Postgres `select 1` + Redis `PING`, with timings; 503 if either fails). Both `@Public()`.
- [x] `src/worker.ts` + `worker.module.ts`: starts BullMQ with one `system.heartbeat` repeatable job (proves the worker and Redis work); no HTTP routes.
- [x] `Dockerfile`: multi-stage (deps → build → runtime on `node:26-alpine`, non-root user, `NODE_ENV=production`); one image, two commands (`node dist/main.js`, `node dist/worker.js`).

### A5. Database and tenant isolation
- [x] `infra/compose.dev.yaml`: `postgres:18-alpine` and `redis:8-alpine`, named volumes, health checks, ports bound to `127.0.0.1` only (5432, 6379), Redis with AOF.
- [x] `infra/postgres/init/001-roles.sql`: creates `devengine_owner` (owns the schema, runs migrations) and `devengine_app` (`LOGIN NOSUPERUSER NOBYPASSRLS`), with local-only passwords. The same SQL (passwords from env) is used in staging and prod.
- [x] Prisma 7 set up with `@prisma/adapter-pg`; `prisma.config.ts` points migrations at `DATABASE_OWNER_URL`.
- [x] RLS helpers, created by the first migration in schema `app` (not callable by the app role):
  - `app.enable_tenant_rls(tbl)`: enables + forces RLS and creates the `tenant_isolation` policy on `nullif(current_setting('app.tenant_id', true), '')::uuid` (unset → no rows).
  - `app.grant_app(tbl, kind)`: kind `ledger` (select, insert), `record` (+ update), `ephemeral` (+ delete) or `platform` (select, insert, update; own policies); records the kind in `app.table_kinds`.
  - Default privileges so future sequences are usable by the app role.
- [x] First migration `…_init`: `tenants` (platform table; a shop can read only its own row, `app.platform = 'on'` sees all) and `branches` (first shop table, `unique (tenant_id, id)`, RLS forced). H1 completes their columns.
- [x] `src/db/prisma.service.ts`: one PrismaClient (app role), connect/disconnect with the Nest lifecycle.
- [x] `src/db/tenant-db.ts`: `run(fn, opts?)` reads `tenantId` + `userId` from CLS (throws if missing), opens an interactive transaction, sets `app.tenant_id` / `app.user_id` with `set_config(…, true)`, runs `fn(tx)`. `runAs(tenantId, fn)` for jobs.
- [x] `src/db/platform-db.ts`: `run(action, fn)` with `app.platform = 'on'`, only for platform tables; logs each action (writes to `audit_log` from H1).
- [x] Guard rail: `test/architecture.spec.ts` fails if anything outside `src/db/` imports the Prisma client or `PrismaService`, if `$queryRawUnsafe`/`$executeRawUnsafe` appear, or if a file passes 800 lines. (A test instead of an ESLint setup: same protection, no extra tooling.)
- [x] Guard rail: `npm run db:check-rls` (script + CI step): fails if any table with a `tenant_id` column lacks `relrowsecurity`, `relforcerowsecurity` or the `tenant_isolation` policy, or if `devengine_app` has `update`/`delete` on a ledger table.

### A6. Tests
- [x] `backend/vitest.config.ts` with unplugin-swc; `test/setup/` starts Postgres 18 + Redis 8 with Testcontainers once per run, runs the init roles SQL and `prisma migrate deploy` as the owner, and gives tests a client connected as `devengine_app`.
- [x] `test/isolation.spec.ts` (generic, grows automatically): finds every table with `tenant_id`; seeds two tenants; acting as tenant A it tries to read, insert, update and delete tenant B's rows → zero rows or an error, for every table. Also: with no tenant set, every shop table returns zero rows (fails closed).
- [x] `test/roles.spec.ts`: the app role is not superuser, can't bypass RLS, can't run DDL.
- [x] `test/health.spec.ts`: `/health` returns 200 with both checks up; returns 503 when Redis is stopped.
- [x] `test/tenant-db.spec.ts`: `set_config` doesn't leak between transactions on the same pooled connection (run 100 alternating tenants on a pool of 1).

### A7. CI
- [x] `.github/workflows/ci.yml` on pull requests and pushes to `main`: web job (typecheck, tests incl. `packages/*`, build) and backend job (typecheck, tests with Testcontainers incl. the RLS check, Docker image build). Node 26, npm cache.
- [x] Pages deploy keeps working unchanged.

**Part A exit criteria:**
- [x] `npm run dev` still starts the web app on 8443, and the web tests and build pass.
- [x] `npm run db:up && npm run db:migrate && npm run dev:api` → `curl localhost:3000/api/v1/health` returns 200 with Postgres and Redis up.
- [x] `npm run test:api` passes, including the isolation suite, the roles test and the no-leak test.
- [x] Turning off RLS on `branches` (in a scratch database) makes both the RLS check and the isolation suite fail. (Proves the guard rails bite.)
- [x] CI is green on a pushed branch. (GitHub Actions on `backend-frontend` and `backend-only`, 11 Dec 2026)

---

## Part B · Staging server

Moved to [H10 part A](H10-hardening-launch.md#part-a--deploy-staging) (owner's decision: local first, deploy at the end).

---

## Notes

**Verified 11 Dec 2026 (Claude, Opus):**
- Web: `npm run typecheck` clean; `npm test` 242/242 (16 files, 21 of the tests now in `packages/core`); `npm run build` OK.
- Backend: `npm run typecheck:api` clean; `npm run test:api` 43/43 in 7 files (isolation, roles, RLS check incl. 6 "guard rail bites" cases, TenantDb incl. 100 alternating tenants on a pool of 1, HTTP, config, architecture). ~9 s with containers.
- Local: `npm run db:up` (Postgres 18.7, Redis 8) → `db:migrate` → `db:seed` (3 demo shops) → `db:check-rls` passes → API `GET /api/v1/health` 200 with both checks; unknown route → `404 {error:{code:"not_found", requestId}}` with the client's `x-request-id` echoed.
- Worker: started with `npm run dev:worker`; the heartbeat job wrote `worker:heartbeat` in Redis.
- Docker image: builds from the repo root; the container answered `/health` 200 against the local Postgres and Redis. Size 867 MB, mostly Prisma's peer dependencies (CLI, TypeScript) that npm installs even with `--omit=dev`: slimming is an H10 task.

**Deviations from the original task list (and why):** only the already-pure rule files moved to `packages/core` (the rest are mixed with prototype store code; each moves in the step that needs it); permission keys move in H1; an architecture test replaces the ESLint rule; the Nest CLI was dropped for the SWC CLI (its binary shipped without execute permission under npm 11, and it pinned TypeScript 6 anyway).

**Not verified:** CI on GitHub (not pushed yet).
