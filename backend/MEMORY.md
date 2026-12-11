# Backend memory (handoff log)

The working memory of the backend: where things stand, what was decided and why, what bit us, and what happened in each session. **Read "Now" first. Update this file at the end of every session** (AGENTS.md §1).

---

## Now

- **Current step:** H1, Identity and platform → [docs/phases/H1-identity-platform.md](docs/phases/H1-identity-platform.md). **Parts 1–3 done**: sign-up → approve → sign-in → `/context`; Super Admin (TOTP) with Applications, Shops, Plans, Add-ons, Catalogue, Audit, Settings and Team on real data; idempotency keys, global throttle, tills + PIN switching, support sessions with owner consent, usage counters + limit check, OpenAPI at `/api/v1/docs`.
- **State:** 164 backend tests + 242 web/core tests pass; RLS check green; dev database migrated (6 migrations). Web API mode: `npm run dev:connected` (port 8444).
- **Next task:** H1 is functionally complete for what later steps need. Leftovers (none block H2): feature flags, announcements, support tickets; web screens for "view shop as support" and the till PIN pad (they come with H2/H3 screens). **Start H2 (catalogue & stock)** → [docs/phases/H2-catalogue-stock.md](docs/phases/H2-catalogue-stock.md), using `@Idempotent()` and `@TenantRoute({ limit: "limit.products" })` from day one.
- **Owner's rules:** build and test everything locally first (servers only in H10). **No dummy data on a feature once it is on the API**: connected screens show only server data, unconnected ones say "not connected yet".
- **Git:** branch `phase-a-foundation`; last pushed commit `e4d76ce` on `main`. The handbook, H0 and H1 work are **not committed** (the owner commits when they ask). CI has never run on GitHub.

### Daily start (local)
```bash
export PATH="$HOME/.docker/bin:$PATH"      # only if `docker` isn't found
npm run db:up                               # Postgres + Redis (Docker)
npm run dev:api                             # http://localhost:3000/api/v1/health
npm run test:api                            # ~10 s, starts its own containers
npm run db:migrate && npm run db:seed       # after pulling new migrations
npm run admin:create -- --email you@x.com --name "You"   # Super Admin (add --reset-2fa to redo TOTP)
npm run dev:connected                       # web app in API mode on http://localhost:8444
```

---

## Decisions

Newest first. Each one says what, why, and the date. Architectural ones also get an ADR line in `../docs/00-architecture.md` §14.

| Date | Decision | Why |
|---|---|---|
| 11 Dec 2026 | Idempotency keys are claimed inside the request's first `TenantDb` transaction (via the request context), not in a separate transaction | The key and the change commit together: a crash can't leave one without the other, and a parallel duplicate blocks on the unique index and rolls back |
| 11 Dec 2026 | Support sessions use their own token audience (`support`, ≤ 15 min, never past the session end) checked against the `support_sessions` row on every request | Ending a session takes effect at once; a support token can never open another shop or Super Admin routes |
| 11 Dec 2026 | Tills are registered devices with an opaque token (stored as sha256); PIN switching is a public route authenticated by that token | A till keeps working when the previous cashier's session is gone; a stolen PIN is useless without a registered till |
| 11 Dec 2026 | OpenAPI is generated from Nest's route metadata + the `ZodPipe` schema on each route (`modules/docs/openapi.ts`), no decorators | Nothing to keep in sync by hand; no nestjs-zod/swagger dependency |
| 11 Dec 2026 | Invite links carry the token in the URL fragment (`/workspace/invite#token`) and are shown once to the inviter | The token never reaches a server or proxy log; no email provider needed yet |
| 11 Dec 2026 | Super Admin screens read one snapshot, `GET /platform/state`, shaped like the prototype's store (`useWsDb`), and write through `W.*` actions that reload it | Screens keep their code; one call per section open. Fine at today's size; split into paged endpoints when shops or audit lines grow (audit is capped at the newest 500) |
| 11 Dec 2026 | Plan versions are immutable in the database too (`plan_versions` is `platform_ledger`): any change to price, features or limits inserts v n+1; meta-only edits don't | Shops on a version always keep exactly what they bought |
| 11 Dec 2026 | Super Admin rules (roles, lifecycle machine, downgrade blockers) live in `@devengine/core/platform/rules`; the web's `workspace/logic.ts` re-exports them | One source for the UI and the API |
| 11 Dec 2026 | Audit lines carry `details.summary` (readable text); `action` stays a code (`plan.save`, `tenant.status` …) | Readable log without losing a machine-filterable code |
| 11 Dec 2026 | **jose 6.3** for JWT (HS256, 15 min, audiences shop / platform / platform_mfa); refresh tokens are opaque, stored as sha256, rotated on every use; reuse after a 10 s grace revokes the family | Small, maintained, no native code. Opaque refresh tokens can be revoked in the database |
| 11 Dec 2026 | Built-in `crypto.argon2` (argon2id) and in-house TOTP (RFC 6238, tested with the RFC vectors); TOTP secret encrypted with AES-256-GCM (`APP_ENCRYPTION_KEY`) | Node 26 has argon2 built in; TOTP is 40 lines, no dependency |
| 11 Dec 2026 | Third RLS scope **`app.scope='auth'`** (`AuthDb`) for sign-up/login/onboarding, next to tenant and platform | Auth must read users and memberships before any tenant is known, without platform powers |
| 11 Dec 2026 | Shop tables Super Admin may touch are an explicit allowlist in the RLS check (`PLATFORM_MANAGED_SHOP_TABLES`) | A `platform_all` policy on a business table (sales, khata…) fails the check |
| 11 Dec 2026 | Refresh cookies: `de_rt` (path `/api/v1/auth`, 30 d) and `de_prt` (path `/api/v1/platform/auth`, 12 h); access token only in memory in the web app | Cookie never sent to other routes; XSS can't read it |
| 11 Dec 2026 | `OTP_DEV_ECHO=true` returns the code as `devCode` locally (shown on screen); refused at startup in staging/production | Local testing without an SMS provider |
| 11 Dec 2026 | Web API mode is opt-in per module (`VITE_API_MODULES=auth,platform`); `npm run dev:connected` runs it on 8444 with `--bypass-lock` and a separate Vite cache, so it can run next to the owner's 8443 server | Mock mode stays the default until all modules are connected |
| 11 Dec 2026 | **Local first:** H0–H9 are built and tested on the laptop; staging, production, domain and backups move to H10 (H0's "part B" moved there) | Owner's decision: no VPS or accounts yet |
| 11 Dec 2026 | **No Nest CLI.** Build = SWC CLI (`swc src -d dist`); dev = `scripts/dev.ts` (SWC watch + `node --watch`) | The CLI's binary installed without execute permission under npm 11, and it pinned TypeScript 6 anyway; SWC directly is simpler |
| 11 Dec 2026 | **Backend TypeScript 6.0.3** (web stays 5.9) | NestJS 12 tooling requires TS 6; TS 6 keeps `emitDecoratorMetadata`; TS 7 (native) not adopted yet |
| 11 Dec 2026 | **Backend is ESM** (`"type": "module"`, NodeNext, `.js` relative imports); shared packages are `.ts` source run directly by Node 26 type stripping | No build step for `packages/*`; one module system everywhere |
| 11 Dec 2026 | Explicit `@Inject(Token)` on constructor parameters | DI doesn't depend on emitted metadata (safer across compilers) |
| 11 Dec 2026 | Own `ZodPipe` instead of nestjs-zod (for now) | 15 lines; one less dependency. Revisit in H1 if OpenAPI generation needs it |
| 11 Dec 2026 | Tables are registered with a **kind** via `app.grant_app(table, kind)`: `ledger` (select, insert), `record` (+ update), `ephemeral` (+ delete), `platform` (own policies). The RLS check verifies grants against the kind | Makes "ledgers are append-only" and "records are never deleted" checkable by a machine |
| 11 Dec 2026 | Guard rails as tests: `test/architecture.spec.ts` (Prisma only in `src/db/`, no `*Unsafe` raw SQL, ≤ 800 lines) instead of an ESLint setup | Same protection, no extra tooling |
| 11 Dec 2026 | `packages/core` gets rule files only once they're pure; H0 moved `entitlements/{catalogue,resolver}` and `posMath`; the others move (split) in the step that needs them | The rest mix rules with the prototype's in-memory store |
| 11 Dec 2026 | The API refuses to start unless `DATABASE_URL` uses `devengine_app` | Owner and superusers bypass RLS; this makes the mistake impossible |
| 11 Dec 2026 | **Backend lives in `backend/`**; the web app stays at the repo root; shared code in `packages/core` and `packages/contracts`; deploy files in `infra/`. Root `package.json` is the npm workspaces root | The owner wants a separate, clean backend folder. Figma Make and the Pages deploy expect the web app at the root. Replaces "`apps/web` + `apps/api`" in the design doc §4 |
| 11 Dec 2026 | **Versions:** Node 26 LTS, NestJS 12.6, Prisma 7.10, PostgreSQL 18, Redis 8, BullMQ 6.7, Zod 4.6, Vitest 5.1, Testcontainers 12.2, Caddy 2.11 | Current stable as of today. Node 26 became LTS (the design doc said 24). Prisma 8 is only an RC; Postgres 19.0 is brand new |
| 11 Dec 2026 | Pure rules move to `packages/core` with their tests; the old `src/` file becomes a re-export | No web import changes; web tests keep passing; one source of truth |
| 11 Dec 2026 | Stack: NestJS + PostgreSQL (RLS) + Prisma + Redis/BullMQ on Docker Compose (Hostinger VPS), Caddy + Cloudflare, R2, Sentry. Admin stays React + Vite; storefront moves to Next.js in H6; Flutter shop/POS app after launch | ADR-005; full reasoning in `../docs/phase-H-backend-go-live.md` |
| 11 Dec 2026 | Shared tables with `tenant_id` + forced RLS, not a schema per shop | Migrations stay fast; RLS fails closed if the tenant isn't set |
| 11 Dec 2026 | The app connects as `devengine_app` (NOBYPASSRLS); migrations as `devengine_owner` | Owners and superusers skip RLS |

---

## Environment facts (owner's Mac)

- Apple Silicon, 16 GB RAM, macOS (Darwin 27).
- **Docker Desktop** installed (Docker 29.1, Compose v5.8), about 8 GB memory and 10 CPUs given to it. The `docker` binary is in `~/.docker/bin`. Login shells get it from `~/.zprofile`; a non-login shell (e.g. an agent's) needs `export PATH="$HOME/.docker/bin:$PATH"`.
- **mise** installed; `.mise.toml` pins Node 26 (26.15.0 installed). The owner's shell may not have mise activated: an agent can use `export PATH="$(mise where node)/bin:$PATH"`.
- Homebrew, git, GitHub CLI, VS Code, Chrome, Xcode and Android Studio are installed. No native Postgres or Redis (by design: they run in Docker).
- Web dev server: `npm run dev` on port 8443 (the owner's). Agents use 8460 for their own and stop it by PID. The API uses 3000 (agents: 3010+).
- Local database: container `devengine-dev-postgres-1` (`docker exec devengine-dev-postgres-1 psql -U postgres -d devengine` for a superuser shell), Redis `devengine-dev-redis-1`. Roles/passwords: `devengine_owner/owner_local`, `devengine_app/app_local`, `postgres/postgres`.

---

## Gotchas

- **RLS and the table owner:** Postgres skips RLS for the table owner and superusers. If tests pass "too easily", check which role the connection uses. Every shop table needs `FORCE ROW LEVEL SECURITY` too.
- **`set_config(…, true)` is transaction-local.** It only works inside the same transaction as the queries, which is why everything goes through `TenantDb.run` (one interactive Prisma transaction).
- **Prisma `latest` dist-tag points at an 8.0 RC** (Dec 2026). Install with explicit versions (`prisma@7.10.1`), not `@latest`.
- **Docker Hub's "last updated" tag list hides older majors.** Check a specific tag (`postgres:18-alpine`) rather than trusting the first page.
- **npm 11 holds back third-party install scripts** (`npm install-scripts ls` lists them: Prisma engines, @swc/core, msgpackr-extract, …). Nothing needs them so far: Prisma downloads its schema engine on first use, SWC's binary comes from an optional dependency. Don't approve them blindly.
- **FORCE RLS applies to the table owner too.** Migrations that backfill shop data must set `app.tenant_id` per tenant (or run as a superuser in a controlled step). Prisma Studio therefore uses the superuser URL (`npm run db:studio`).
- **Node type stripping can't load Prisma's generated client** (its files import `./x.js` while the files are `.ts`). Scripts run directly with Node (`scripts/*.ts`) must use `pg`, not the generated client. Compiled code (`dist/`) and tests (Vitest) are fine.
- **Vitest collects tests before `beforeAll`.** Anything a `describe.each` loops over must be known at load time (top-level `await` is fine; see `test/isolation.spec.ts`).
- **The Docker image is 867 MB**: `@prisma/client` declares `prisma` and `typescript` as peers, and npm installs peers even with `--omit=dev`. Slimming is listed in H10.
- **`npm view <pkg> version` can return a pre-release** (Prisma's `latest` tag is an RC). Pin exact versions.
- **Prisma refuses `migrate reset` when an AI agent runs it.** Don't force it: fix forward with a new migration (that's how `shop_applications.tenant_id` became `approved_tenant_id`).
- **Prisma `create` uses `RETURNING`,** which needs SELECT rights under RLS. Insert-only scopes (auth writing `audit_log`) must use `createMany`.
- **A column named `tenant_id` makes the RLS check treat a table as a shop table.** Platform tables pointing at a tenant use another name (`approved_tenant_id`).
- **Vite allows one dev server per project by default;** a second needs `--bypass-lock` and its own `cacheDir`.
- **Zod 4: `z.record(enumKey, …)` requires every key.** Use `z.partialRecord` for maps like plan limits.
- **Modules must not import Prisma types** (architecture test). Give a view function its own row type (see `tenancy/tenant-view.ts`).
- **Browser test gotcha:** the side sheet and the confirm box are both dialogs; select confirm buttons by their text, not by `[role=dialog]`.
- **`scripts/create-admin.ts` and `prisma migrate` read `DATABASE_OWNER_URL`,** not `DATABASE_URL`. For a throwaway database set all three URLs, or you write into the dev database (it happened once; the stray row was removed).
- **The test HTTP client saves any `accessToken` in a response** as its own token (`test/setup/helpers.ts`). After calling an endpoint that returns someone else's token (support token, PIN switch), reset `client.token` or use a fresh client.
- **The global throttle keys on IP + minute;** every test talks from 127.0.0.1, so tests run with `THROTTLE_PER_MIN=0` except the throttle test (its own app).
- **Tests share one database across files.** Don't assert exact counts of things other files also create (e.g. "shops moved by a plan change"); assert `>=` or scope to your own rows.
- **innerText follows CSS `uppercase`.** Browser tests should match text that isn't styled uppercase.
- **Web app conventions still apply** when shared code changes: the web tests (`npm test` at the root, 242 tests at hand-over) must stay green.

---

## Session log

Newest first. One entry per working session: date, who, what changed, what was verified, what's next.

### 11 Dec 2026 · Claude (Opus) · H1 part 3: idempotency, tills/PINs, support, settings, team
- Migration `pipeline`: `idempotency_keys` (tenant, ephemeral), `devices` (tenant, record), `support_sessions` (tenant + platform + auth read), `platform_settings`, `platform_invites`; `tenant_usage` backfilled for staff and branches. `support_sessions` added to `PLATFORM_MANAGED_SHOP_TABLES`.
- Backend: `common/idempotency` (interceptor + `TenantDb` claim), `common/throttle.guard.ts`, support audience in `TokenService`/`AuthGuard`, `TenantGuard` support path + `money`/`limit` requirements, `modules/access` (tills, PINs, owner's support decisions), `platform-admin/platform-access.*` (support, settings, team), invite check/accept in `platform-auth`, `modules/docs` (OpenAPI), `db/{idempotency,usage,settings}.ts`, nightly purge job. New env: `THROTTLE_PER_MIN`, `WEB_ORIGIN`, `API_DOCS`. Contracts `access.ts`, `settings.ts`; `/context` has `support` + `viaSupport`; `/platform/state` has `settings`, `team`, `supportSessions`.
- Web: connected Settings and Team, `/workspace/invite`, Shop 360 Support tab, owner's consent bar (`merchant/shell/ConnectedShop.tsx`).
- Verified: backend 164/164 (`test/access.spec.ts` 22 tests), web 242/242, both typechecks, RLS check, no schema drift, browser run on a throwaway database (dropped afterwards), no console errors. Found and fixed: invite page re-read the token after clearing it.
- Not verified: CI on GitHub; Bangla text on the new screens (English only); browser at 768 and 1600 px; worker purge running on its schedule (the job function is tested directly).
- Next: H2.

### 11 Dec 2026 · Claude (Opus) · H1 part 2: Super Admin on real data
- Backend `platform-admin` module (state, plans, add-ons, catalogue edit/pause/resume, shop status/plan/add-ons/overrides), contracts `platform.ts`, migration `platform_admin`, shared rules `packages/core/src/platform/rules.ts`, `tenancy/tenant-view.ts`.
- Web: `workspace/connected/platformState.ts`, `workspace/wsData.ts`; Plans, Catalogue, Add-ons, Shops, Shop 360, Audit switched to them; health score and other made-up figures hidden in API mode.
- Verified: backend 122/122, web 242/242, both typechecks, RLS check, browser run (see H1 → Notes).
- Not verified: CI; Bangla text on the new states; the browser run at 768/1600 px.
- Next: H1 part 3.

### 11 Dec 2026 · Claude (Opus) · H1 part 1: identity, onboarding, Super Admin sign-in
- Migrations `identity_platform`, `application_tenant_column`, `platform_totp_step`: 16 tables with RLS (new helpers `enable_platform_access`, `enable_auth_access`, `enable_public_read`; kinds `platform_ledger`, `platform_ephemeral`).
- Modules: `auth` (OTP, signup, login by phone or email, refresh rotation, logout, password reset, `/me`), `platform-auth` (password + TOTP), `applications` (submit, slug check, Super Admin list/checklist/approve/request docs/reject; approve creates tenant + MAIN branch + owner member + subscription event + audit), `tenancy` (`/catalog`, `/t/:slug/context`, `TenantGuard` with entitlement/pause/lifecycle/permission checks).
- Contracts: `auth.ts`, `applications.ts`, `context.ts`, error `already_exists`. Core: permissions and plans moved to `packages/core`.
- Seed now creates plans/versions/add-ons only and removed the H0 demo shops. `npm run admin:create`.
- Web: `src/api/*` (client, sessions, adapters, routes), connected sign-up/reset, connected shop shell, connected Super Admin (Applications only; other sections "not connected yet"), `npm run dev:connected`.
- Verified: 108 backend tests, 242 web tests, both typechecks, RLS check, browser run (see H1 → Notes). Fixed: slug field stripped dashes while typing; ", Dhaka" when the address is empty.
- Not verified: CI on GitHub; Bangla text for the new screens (English only so far); the browser run at 768/1600 px.
- Next: H1 part 2.

### 11 Dec 2026 · Claude (Opus) · H0 foundation (local)
- Toolchain: Node 26 via mise; npm workspaces (`packages/*`, `backend`); root scripts `dev:api`, `dev:worker`, `test:api`, `typecheck:api`, `db:*`. Pages workflow on Node 26. Root `npm test` now covers `src/` and `packages/*` only.
- `packages/core` (entitlements catalogue + resolver, posMath, with their tests; the old web files re-export them) and `packages/contracts` (error codes + body, common schemas, feature keys, health).
- `backend/`: NestJS 12 (ESM, SWC), Zod-validated env (refuses non-app DB roles), nestjs-cls request context with `x-request-id`, pino logging with redaction, `AppError` + global error filter (contract shape), Sentry hook (off without DSN), `/health` + `/health/live`, worker with a BullMQ heartbeat job, Dockerfile (runtime + migrate targets).
- Database: `infra/compose.dev.yaml` (Postgres 18, Redis 8, localhost-only), `infra/postgres/init/001-roles.sh` (owner + app roles), first migration with the `app.*` RLS helpers, `tenants` and `branches`; `scripts/seed.ts` (3 demo shops), `scripts/check-rls.ts`.
- Tests (43): isolation suite (auto-discovers shop tables, needs a row factory per table), roles, RLS check incl. 6 "guard rail bites" cases, TenantDb (100 alternating tenants on a pool of 1; rollback; platform mode), HTTP (health, request id, error shape, security headers, Redis down → 503), config, architecture rules.
- CI workflow `ci.yml` (web job + backend job with Testcontainers + Docker build).
- Fixed along the way: `TenantDb.run/runAs` and `PlatformDb.run` threw synchronously → now `async`.
- Verified: everything listed in H0 → Notes. Not verified: CI on GitHub (not pushed), a browser click-through of the web app (build, typecheck and 242 tests pass).
- Next: H1.

### 11 Dec 2026 · Claude (Opus) · handbook
- Created `backend/` with README, AGENTS (+ CLAUDE.md pointer), PLAN, MEMORY and step files H0–H10.
- Checked current versions (npm, Docker Hub) and recorded them in PLAN.md §2. Node 26 is LTS now; NestJS 12; Prisma 7.10 stable (8 is RC); Postgres 18 chosen over the brand-new 19.0.
- Decided the folder layout (`backend/` + `packages/` + `infra/`, web stays at the root) and updated the design doc §4 to match.
- Verified: Docker Desktop runs (`docker info`), mise installed.
- Next: H0 part A, local foundation.
