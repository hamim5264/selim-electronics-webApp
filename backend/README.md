# DevEngine POS: backend

The server for DevEngine POS: the REST API that the admin app, the POS, Super Admin, the online store and (later) the Flutter app call, plus the background worker that runs scheduled and queued jobs.

**Status (11 Dec 2026):** step **H0 (foundation) done locally**; next is **H1 (identity and platform)**. Everything is built and tested on a laptop first; servers come in H10. The web app still runs on mock data.

---

## Start here

Whether you are a person or an AI agent, read these in order before changing anything:

| # | File | What it gives you |
|---|---|---|
| 1 | [AGENTS.md](AGENTS.md) | The working rules. Non-negotiable. |
| 2 | [MEMORY.md](MEMORY.md) | Where the work stands right now, decisions taken, gotchas, and the session log. |
| 3 | [PLAN.md](PLAN.md) | The full plan: stack with pinned versions, folder layout, steps H0 to H10 and their status, the working process. |
| 4 | `docs/phases/<current step>.md` | The task checklist and exit criteria of the step in progress (named in MEMORY.md → "Now"). |
| 5 | [../docs/phase-H-backend-go-live.md](../docs/phase-H-backend-go-live.md) | The design reference: tenancy and RLS, auth, API conventions, jobs, integrations, operations. |
| 6 | `../docs/phase-<A–G>-*.md` §6 | The tables, endpoints and business rules of each business area. |

The prototype in `../src/` is the **reference behaviour**. Its pure logic and tests define what the server must produce for the same input.

---

## What lives where

```
SELIM ELECTRONICS/              repository root
├── src/, index.html, …         web app (React + Vite): admin, POS, Super Admin, prototype storefront
├── backend/                    ← you are here: NestJS API + worker
├── packages/core/              business rules shared by web, backend and storefront (pure TypeScript)
├── packages/contracts/         Zod request/response schemas, error codes, permission and feature keys
├── storefront/                 Next.js online store (added in step H6)
├── infra/                      Docker Compose files, Caddy, backup scripts, deploy scripts
└── docs/                       product and design handbook (phases A–H)
```

Inside `backend/` (created during H0; see [PLAN.md §4](PLAN.md#4-folder-layout) for the full tree):

```
src/main.ts            HTTP entry point (API)
src/worker.ts          worker entry point (BullMQ jobs, no HTTP routes)
src/common/            request context, guards, interceptors, error filter, logging
src/db/                PrismaService, TenantDb, PlatformDb: the only place allowed to touch Prisma
src/modules/<area>/    one folder per business area
src/adapters/          payment, courier, SMS, email, push, storage providers
src/jobs/              queue processors and schedules
prisma/                schema, migrations (incl. hand-written RLS SQL), seed
test/                  integration, isolation and concurrency tests (real Postgres + Redis)
docs/phases/           H0–H10 step files
```

---

## Running it locally

**Once per machine:** Docker Desktop (running) and [mise](https://mise.jdx.dev). In the repository root:

```bash
mise install                 # installs the Node version pinned in .mise.toml
npm install                  # installs web, backend and packages (npm workspaces)
cp backend/.env.example backend/.env
```

**Every day:**

```bash
npm run db:up                # starts Postgres + Redis in Docker (infra/compose.dev.yaml)
npm run db:migrate           # applies migrations to the local database
npm run db:seed              # demo shops (same as the prototype's mock seed)
npm run dev:api              # API on http://localhost:3000/api/v1 (rebuilds and restarts on save)
npm run dev:worker           # background jobs (only when you need them)
npm run dev                  # the web app, as before (http://localhost:8443)
```

| Command (from the root) | Does |
|---|---|
| `npm run test:api` | Backend tests. Starts throwaway Postgres and Redis containers (Testcontainers), so Docker must be running |
| `npm run typecheck:api` | Type-check the backend |
| `npm run db:studio` | Prisma Studio, a browser view of the local database |
| `npm run db:down` | Stop Postgres and Redis (data is kept in a Docker volume) |
| `npm run db:reset` | Drop and recreate the local database, re-run migrations and seed |

Useful URLs in development: `GET /api/v1/health` (database and Redis status), `GET /api/v1/health/live`, `GET /api/v1/docs` (OpenAPI, from H1).

`npm run db:check-rls` verifies that every table follows the tenant-isolation rules. The tests also run it.

**If `docker` isn't found** in a terminal that isn't a login shell (e.g. an agent's), run `export PATH="$HOME/.docker/bin:$PATH"`. If `node -v` isn't 26, run `mise install` in the repo root (and add `eval "$(mise activate zsh)"` to `~/.zshrc`).

---

## Golden rules (short version; full list in AGENTS.md)

1. Every shop table has `tenant_id`, row-level security **enabled and forced**, and is reached only through `TenantDb`.
2. Money is `bigint` paisa. The server recalculates every total with `packages/core`.
3. Ledgers are append-only. Corrections are reversing entries.
4. Money actions are idempotent and audited.
5. No secrets in git. Ever.
