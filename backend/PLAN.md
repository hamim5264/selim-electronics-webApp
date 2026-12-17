# Backend plan

The execution plan for the DevEngine POS backend: what we build, with which versions, in which order, and how each step is worked and checked. The design reasoning (why RLS, how auth works, which jobs exist, how backups run) is in [../docs/phase-H-backend-go-live.md](../docs/phase-H-backend-go-live.md); this file points to its sections instead of repeating them.

Last updated: 11 Dec 2026 (H0 done locally).

**Owner's decision (11 Dec 2026): build and test everything locally first (H0–H9). Servers, domain, deploys and backups come at the end, in H10.**

---

## 1. Goal

Replace the web app's mock data layer with a real API, one business area at a time, without changing how the UI looks or behaves. At the end, real shops can sign up, pay DevEngine, sell in the shop and online, ship and get paid. One shop can never see another shop's data, every money action is safe to retry and is audited, the POS keeps selling offline, and backups have been restored at least once.

The GitHub Pages demo keeps running on mock data the whole time.

---

## 2. Stack and pinned versions

Versions checked on 11 Dec 2026 with `npm view` and Docker Hub. Re-check before adding a dependency; pin exact minor versions in `package.json`.

| Part | Choice | Version | Notes |
|---|---|---|---|
| Runtime | Node.js | **26 LTS** (26.15) | Pinned in `.mise.toml`; CI and Docker use the same major |
| Language | TypeScript, strict | backend **6.0.3**, web 5.9 | Backend is ESM (`"type": "module"`, relative imports end in `.js`), compiled by the **SWC CLI** 0.8 / `@swc/core` 1.16 (keeps decorator metadata); `tsc` only type-checks. TS 7 (native) not used yet |
| API framework | NestJS (Express adapter) | **12.6** | `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `@nestjs/testing`. No Nest CLI (SWC CLI + `scripts/dev.ts` instead) |
| Request context | nestjs-cls | 7.1 | AsyncLocalStorage; carries tenant, user, request id |
| Validation | Zod | 4.6 | Schemas live in `packages/contracts`; a small `ZodPipe` validates in controllers. (nestjs-zod only if H1's OpenAPI generation needs it) |
| ORM | Prisma + `@prisma/adapter-pg` | **7.10** | 8.0 is still a release candidate: don't use until stable |
| Database | PostgreSQL | **18** (`postgres:18-alpine`) | 19.0 was just released; revisit after launch |
| Cache and queues | Redis + BullMQ | **8** / 6.7 | `redis:8-alpine`, AOF on, `noeviction` |
| Auth | argon2 (argon2id), JWT | 0.45 | Access 15 min, refresh 30 days rotated (design §7) |
| Security headers, limits | helmet, @nestjs/throttler | 9.0 / 6.8 | Throttler storage in Redis |
| Logging | pino + nestjs-pino | 10.4 / 5.3 | JSON logs with `requestId`, `tenantId`; no personal data |
| Errors | @sentry/nestjs | 11.26 | No-op when `SENTRY_DSN` is empty |
| Tests | Vitest + unplugin-swc + Testcontainers | 5.1 / 2.0 / 12.2 | Real Postgres 18 and Redis 8 containers per run |
| DB driver | pg | 8.23 | Through `@prisma/adapter-pg`; scripts use it directly |
| End-to-end, load | Playwright, k6 | current | From H1 and H10 |
| Web server | Caddy | 2.11 | On-demand TLS for shops' own domains |
| Files | Cloudflare R2 (S3 API) | — | From H2 |
| Hosting | Docker Compose on Hostinger KVM VPS | — | Staging and production in H10 |
| Storefront | Next.js | 16.5 | `storefront/`, no database access |

**Not using:** Supabase, Cloudflare Workers, GraphQL, microservices, Kubernetes, schema-per-tenant.

---

## 3. How the system fits together

```
 browser (admin/POS SPA) ─┐                            ┌─ Postgres 18  (RLS on every shop table)
 storefront (Next.js) ────┼─► Caddy ─► api ×2 (NestJS) ┼─ Redis 8      (queues, rate limits, pub/sub)
 Flutter app (later) ─────┘              ▲    │        └─ R2           (images, documents, backups)
                                         │    └─ SSE live updates
                         worker (NestJS + BullMQ) ─► SMS · couriers · gateways · email · push
```

Request pipeline, tenancy and roles: design §5 and §7. API conventions (paths, errors, pagination, idempotency, optimistic locking, SSE): design §8.

---

## 4. Folder layout

**Decision (11 Dec 2026):** the web app stays at the repository root instead of moving to `apps/web` (as the design document first proposed). Reasons: Figma Make expects `src/` at the root, the GitHub Pages deploy and every existing path keep working, and the backend is still fully separate in its own folder with its own `package.json`. The root `package.json` becomes the npm workspaces root.

```
SELIM ELECTRONICS/
├── package.json                  web app + workspaces: ["backend", "packages/*", "storefront"]
├── src/  index.html  vite.config.ts  tsconfig.json      web app (unchanged location)
├── packages/
│   ├── core/                     @devengine/core: pure business rules + their tests (no React, no I/O)
│   │   └── src/                  entitlements, posMath, promotions, orders pricing, delivery, risk,
│   │                             smartPaste, ledger maths, hr maths, vat, proration, barcodes, encoders
│   └── contracts/                @devengine/contracts: Zod schemas, error codes, feature + permission keys
├── backend/
│   ├── README.md AGENTS.md CLAUDE.md MEMORY.md PLAN.md
│   ├── docs/phases/H0…H10.md     step files (tasks + exit criteria)
│   ├── docs/runbooks/            incident runbooks (H10)
│   ├── package.json  tsconfig.json  .swcrc  vitest.config.ts  prisma.config.ts  Dockerfile  .env.example
│   ├── scripts/                  dev.ts (watch runner), seed.ts, check-rls.ts
│   ├── src/
│   │   ├── main.ts               HTTP entry
│   │   ├── worker.ts             worker entry (same code, no routes)
│   │   ├── app.module.ts  worker.module.ts
│   │   ├── config/               Zod-validated environment
│   │   ├── common/               cls context, guards, interceptors, filters, decorators, errors, pagination
│   │   ├── db/                   PrismaService, TenantDb, PlatformDb, locking + raw SQL helpers
│   │   ├── modules/<area>/       auth, platform, tenants, billing, catalogue, stock, purchases, sales, cash,
│   │   │                         khata, suppliers, promotions, giftcards, loyalty, expenses, orders, delivery,
│   │   │                         storefront, settings, team, hr, notifications, sms, files, reports, vat,
│   │   │                         search, exports, webhooks, realtime, health
│   │   ├── adapters/             payments/ couriers/ sms/ email/ push/ storage/
│   │   └── jobs/                 BullMQ processors and schedules
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/           Prisma migrations (each ends with its RLS + grants helper calls)
│   └── test/                     setup/ (Testcontainers), fixtures/ (one row factory per shop table), *.spec.ts
├── storefront/                   Next.js (H6)
├── infra/
│   ├── compose.dev.yaml          Postgres + Redis for local work
│   ├── compose.yaml              production stack;  compose.staging.yaml  overrides
│   ├── postgres/init/            creates roles on a fresh database
│   ├── caddy/Caddyfile
│   ├── backup/                   WAL-G config, dump + restore scripts
│   └── scripts/                  deploy.sh, migrate.sh, healthcheck.sh
└── .github/workflows/            deploy.yml (Pages, unchanged), ci.yml, deploy-staging.yml, deploy-prod.yml
```

**Moving rules into `packages/core` without breaking the web app:** the pure file moves to `packages/core/src/…` with its tests; the old file in `src/` becomes a one-line re-export (`export * from "@devengine/core/…"`), so no web import has to change. Web imports can be switched to the package gradually.

---

## 5. Steps and status

Status: ☐ not started · ◐ in progress · ☑ done (all exit criteria verified).

| Step | Area | Status | File | Exit criteria (short) |
|---|---|---|---|---|
| H0 | Foundation (local) | ☑ | [H0-foundation.md](docs/phases/H0-foundation.md) | Web still runs; API + worker start; RLS + isolation harness works and bites; 43 backend tests green. (CI runs once pushed) |
| H1 | Identity and platform | ☑ (local) | [H1-identity-platform.md](docs/phases/H1-identity-platform.md) | Sign-up → approve → owner signs in → `/context` returns entitlements; Super Admin on real data, completed 16 Dec 2026 |
| H2 | Catalogue and stock | ☑ (local; R2 in H10) | [H2-catalogue-stock.md](docs/phases/H2-catalogue-stock.md) | Stock equals the sum of movements; images upload to R2 |
| H3 | Sales and POS | ☑ (local) | [H3-sales-pos.md](docs/phases/H3-sales-pos.md) | Last-unit concurrency test; offline sale syncs once after retries; Z-report matches |
| H4 | Money and customers | ☑ (local) | [H4-money-customers.md](docs/phases/H4-money-customers.md) | Khata and supplier balances match ledgers; promotions match `core` |
| H5 | Orders and delivery | ◐ (local; courier accounts open) | [H5-orders-delivery.md](docs/phases/H5-orders-delivery.md) | Two couriers in sandbox; webhooks update status; payout matching |
| H6 | Storefront | ◐ (local; staging and SSLCommerz account open) | [H6-storefront.md](docs/phases/H6-storefront.md) | Server-rendered product pages; Lighthouse ≥ 90; COD + online checkout in staging |
| H7 | Settings, staff, HR, notifications | ◐ (local; SMS account open) | [H7-settings-staff-hr.md](docs/phases/H7-settings-staff-hr.md) | Payroll matches fixtures; live notifications; real SMS to test numbers |
| H8 | DevEngine billing | ◐ (local; SSLCommerz account and staging open) | [H8-billing.md](docs/phases/H8-billing.md) | Full lifecycle with a shifted clock |
| H9 | Reports and VAT | ◐ (local; VAT professional's review open) | [H9-reports-vat.md](docs/phases/H9-reports-vat.md) | Reports match fixtures; accountant signs off Mushak |
| H9b | Market features and new plans | ◐ (local; WhatsApp, Facebook, TikTok and SMS accounts open) | [H9b-market-features.md](docs/phases/H9b-market-features.md) | Everything the market research found missing |
| H9c | Websites by kind of business | ✅ (local) | [H9c-business-designs.md](docs/phases/H9c-business-designs.md) | Every kind of business has a design on the cheapest plan with a website |
| H10 | Deploy, hardening and launch | ☐ | [H10-hardening-launch.md](docs/phases/H10-hardening-launch.md) | Staging + production up with backups restored once; design §15 checklist all ticked |

After launch: Flutter shop/POS app (phase I), then a customer app if shops ask for it.

Steps H1–H9 are sequential where data depends on earlier tables (H3 needs H2's stock; H4 needs H3's sales), but within a step the work can be split.

---

## 6. Working process

### 6.1 The loop for every business area (H1–H9)

1. **Read.** The step file, the matching phase document §6 (tables, endpoints, rules), and the prototype code under `src/data/shop/` for that area.
2. **Schema.** Prisma models + one migration that also enables and forces RLS, adds the policy, the composite foreign keys `(tenant_id, …)`, and the grants (no `update`/`delete` on ledgers).
3. **Isolation and integrity tests.** The isolation suite picks up the new tables automatically; add integrity tests (constraints, ledger + balance in one transaction).
4. **Contracts.** Zod input/output schemas and error codes in `packages/contracts`.
5. **Service + controller.** Business rules come from `packages/core`; the service must pass the prototype's fixtures (below).
6. **Web switch.** Add TanStack Query hooks for the module and turn it on with `VITE_API_MODULES=<module>`. Screens and markup don't change. Check at 390 / 768 / 1280 / 1600 px, English and Bangla.
7. **End to end.** A Playwright flow for the module's main path.
8. **Demo locally.** Show it running on the laptop; record anything not verified. (Staging exists only from H10.)
9. **Close.** Tick the step file and this table; update MEMORY.md.

### 6.2 Fixtures from the prototype

The prototype's tests (`src/data/shop/core.test.ts`, `phaseD.test.ts`, `phaseE.test.ts`, `phaseF.test.ts`, `phaseG.test.ts`, `hr.test.ts`, `src/entitlements/resolver.test.ts`) describe the expected behaviour. For each server service:

- pure rules → moved to `packages/core` and imported (the test moves with them);
- transactional behaviour (`*Tx` functions) → re-written as a service against Prisma, and its tests are ported to `backend/test/<area>.spec.ts` with the **same inputs and expected results**.

If the server must behave differently from the prototype, write down why in the step file and update the phase document.

### 6.3 Switching the web app over

- `VITE_DATA_SOURCE=mock|api`, plus `VITE_API_MODULES=a,b,c` during the migration. A module not listed keeps using mock data, so the app stays usable after every step.
- API error codes map onto existing UI states: `feature_locked` → `UpgradeCard`, `feature_paused` → "temporarily unavailable", `limit_reached` → `LimitGate`, `version_conflict` → reload prompt.
- The Pages build always uses `mock`.

### 6.4 Branches and reviews

- Work happens on a branch; the owner decides when it goes to `main` (see AGENTS.md §2).
- From H0 on, CI (`ci.yml`) must be green before anything reaches `main`.
- Architectural changes get a Decisions entry in MEMORY.md and an ADR line in `../docs/00-architecture.md` §14.

---

## 7. Environments

| Env | Where | Database | Providers |
|---|---|---|---|
| dev | Your Mac: API and worker with `nest start --watch`, Postgres + Redis from `infra/compose.dev.yaml` | Local, seeded with demo shops | Stubbed or sandbox |
| test | Testcontainers (throwaway containers per test run) | Fresh per run, migrated | Stubbed |
| staging (H10) | Hostinger VPS (2 vCPU / 8 GB) | Seed + test shops | Sandbox |
| prod (H10) | Hostinger VPS (4 vCPU / 16 GB, NVMe) | Real shops | Live |

Sizing, memory limits per container, backups, server security and alerts: design §13–§14.

---

## 8. Decisions only the owner can make

| Decision | Needed by | Status |
|---|---|---|
| Product domain name (`app.`, `api.`, `cdn.`, shop subdomains) | H10 (deploy) | Open |
| Hostinger data centre (by latency from Dhaka) | H10 (deploy) | Open |
| Accounts: Cloudflare, Hostinger, Sentry, GitHub Container Registry access | H10 (deploy) | Open |
| SMS aggregator: SSL Wireless or Alpha SMS (both built in); an account with API access | H10 (deploy) | Open |
| Courier sandbox accounts (Steadfast, Pathao first) | H5 | Open |
| SSLCommerz merchant account (sandbox first; apply early) | H6 / H8 | Open |
| VAT professional for the Mushak review (samples: `docs/vat-review`) | Before launch | Open |
| Lawyer for terms and privacy | H10 | Open |

Local work never waits on these: H0–H9 are built and tested on a laptop. Where a provider is needed earlier (SMS, couriers, SSLCommerz), its sandbox is used, or a stub until the sandbox account exists. R2 uploads (H2) use a local S3-compatible container until the Cloudflare account exists.
