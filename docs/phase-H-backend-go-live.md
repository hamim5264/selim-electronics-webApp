# Phase H: Backend, integrations and go-live

> Depends on: phases A to G (a feature-complete UI on the mock data layer).
> Read first: [00-architecture.md](00-architecture.md), plus the "Backend design" section (§6) of every phase file. Those sections list the tables, endpoints and jobs each module needs. This file says **which stack builds them, how the pieces fit, in what order to connect them, and how to launch**.
> **Progress and the working handbook live in [`backend/`](../backend/README.md)** (rules, memory/handoff log, plan with pinned versions, one file per step H0–H10). This file stays the design reference.
> Decision: [ADR-005](00-architecture.md#14-decision-records) (11 Dec 2026) replaces the earlier Cloudflare Workers + Supabase plan with NestJS + PostgreSQL + Prisma on a VPS. Where an older phase document mentions Supabase Auth, RPCs, pgTAP or the "Worker", read it through the mapping in §16.

---

## 1. Goal and outcome

Replace the mock data layer with a real API, one module at a time, without changing how the UI looks or behaves. At the end:

- real shops can sign up, be approved, pay DevEngine, sell in the shop and online, ship, and get paid;
- one shop can never see or change another shop's data: the API checks it **and** Postgres row-level security (RLS) enforces it;
- every money action can be retried safely (idempotent) and is audited;
- the POS keeps selling when the internet drops and syncs later;
- backups, monitoring and runbooks exist and a restore has been tested.

The GitHub Pages demo keeps running on mock data (`VITE_DATA_SOURCE=mock`) for sales demos and the landing page tour.

---

## 2. Final stack

| Layer | Choice | Why |
|---|---|---|
| Runtime | **Node.js 26 LTS**, TypeScript (strict) everywhere | One language across admin, API and storefront; shared types and business rules |
| API | **NestJS 12** (Express adapter), REST under `/api/v1` | Modules map one-to-one onto our ~20 business areas; guards and interceptors fit our auth → tenant → entitlement → permission pipeline; easy to hire for |
| Validation and contracts | **Zod** schemas in `packages/contracts`, used by NestJS (`nestjs-zod`) and the web app; OpenAPI generated from them | One schema checks input on both sides; OpenAPI gives the Flutter app a generated Dart client |
| Database | **PostgreSQL 18** | Transactions for money, exact `bigint` sums, RLS for tenant isolation, built-in full-text search |
| ORM and migrations | **Prisma 7** | Fast to learn for a mixed team, typed client, migration history, Prisma Studio. RLS is handled once in a shared wrapper (§5). Raw SQL (`$queryRaw` with typed results) is allowed for reports and locking |
| Cache, queues, rate limits | **Redis 8** + **BullMQ** | Background jobs with retries and schedules; throttling counters; pub/sub for live updates |
| Live updates | **Server-Sent Events** (SSE) from NestJS, fanned out through Redis pub/sub | Order inbox, notifications and POS sync status are one-way pushes; SSE is simpler than WebSockets and works in Flutter |
| Admin and Super Admin app | **Existing React 19 + Vite SPA** (this repo), plus **TanStack Query** for server data and **Dexie** (IndexedDB) for the offline POS | Already built and tested; no SEO needed behind a login; a SPA suits offline POS |
| Public storefront | **Next.js** (App Router), reusing the existing storefront React components | Server-rendered pages give Google ranking and Facebook/WhatsApp link previews, which matter most for F-commerce sellers |
| Mobile | **Flutter**: a **shop/POS app first** (owner, cashier), customer app later | Offline POS, Bluetooth printers, camera barcode scanning, push alerts for new orders |
| Files | **Cloudflare R2** (S3 API) | No egress fees; product images served through Cloudflare's cache |
| Image processing | **sharp** in a background job | Re-encode uploads to WebP in 3 sizes; strip metadata |
| Web server and TLS | **Caddy 2** | Automatic HTTPS, including **on-demand certificates for shops' own domains** |
| Edge | **Cloudflare** (DNS, proxy, WAF, cache, Turnstile) | Free DDoS protection and CDN; Turnstile stops OTP and checkout abuse |
| Hosting | **Docker Compose** on a **Hostinger KVM VPS** (one for staging, one for production) | Low cost for the first hundreds of shops; clear path to scale (§14.6) |
| Errors | **Sentry** (web, storefront, API, jobs) | Stack traces with request and tenant tags (no personal data) |
| Uptime and metrics | External uptime checks (Better Stack or UptimeRobot) + host metrics (Netdata or Grafana Cloud free tier) + `pg_stat_statements` | Alerts when the site, the disk, memory or a queue goes wrong |
| Email | Resend or Amazon SES | Transactional only (receipts, invoices, password reset) |
| SMS | One Bangladeshi SMS aggregator (to be chosen, §17) | OTP, receipts, reminders; masking sender IDs later |
| Push | Firebase Cloud Messaging (HTTP v1) | Flutter app and web push |
| Tests | **Vitest** (core, web and API), **Testcontainers** (real Postgres + Redis in tests), **Playwright** (end to end), **k6** (load) | Same runner everywhere; tests run against real databases, not mocks |
| CI/CD | GitHub Actions → Docker images in GHCR → deploy over SSH | Every merge to `main` deploys to staging; production is a manual approval |

**Not using:** Supabase, Cloudflare Workers, Hono, microservices, Kubernetes, GraphQL. One API process (scaled to several copies) and one worker process are enough for years.

---

## 3. System picture

```
                         Cloudflare  (DNS · proxy · WAF · cache · Turnstile)
   app.<domain>   api.<domain>   <shop>.<domain>   cdn.<domain>        shop's own domain
        │              │               │                 │             (DNS only, not proxied)
        └──────────────┴───────┬───────┘                 │                    │
                               ▼                         ▼                    │
 Hostinger VPS (prod)   ┌──────────────────────────┐   Cloudflare R2          │
                        │ Caddy :80/:443           │◄──────────────────────────┘
                        │  ├─ app.*   → static SPA (built admin + Super Admin)
                        │  ├─ api.*   → api ×2 (NestJS, health-checked)
                        │  ├─ store   → storefront (Next.js)
                        │  └─ on-demand TLS for verified custom domains ("ask" → api)
                        ├──────────────────────────┤
                        │ api ×2      NestJS HTTP + SSE
                        │ worker      NestJS + BullMQ processors and schedules
                        │ storefront  Next.js server
                        │ postgres    18, private network only, WAL archived to R2
                        │ redis       8, private network only, AOF on
                        └──────────────────────────┘
   Outside: SSLCommerz · bKash · Nagad · couriers (Steadfast, Pathao, RedX, eCourier, Paperfly)
            · SMS aggregator · FCM · email · Sentry · uptime monitor
```

- **Admin app** (`app.<domain>`): today's React SPA, built to static files and served by Caddy (Cloudflare caches the assets). It calls `api.<domain>`.
- **Storefronts**: `<shop>.<domain>` on our wildcard subdomain, or the shop's own domain (§11.3). The path-based `/:shop` routes of the prototype keep working as a redirect.
- **Flutter apps** call the same `/api/v1`.
- Postgres and Redis are **never** reachable from the internet. Docker publishes only Caddy's ports.

---

## 4. Repository layout (npm workspaces monorepo)

**Updated 11 Dec 2026:** the web app **stays at the repository root** (Figma Make expects `src/` there, and the Pages deploy keeps working); the backend lives in a separate top-level **`backend/`** folder. Where this document says `apps/api`, read `backend/`; `apps/storefront` is `storefront/`. Exact versions and the full tree: [backend/PLAN.md](../backend/PLAN.md).

```
(root)                 the existing React + Vite app (admin, Super Admin, marketing, prototype storefront)
backend/               NestJS (handbook: README, AGENTS, MEMORY, PLAN, docs/phases/)
  src/main.ts
  src/app.module.ts
  src/common/        guards, interceptors, filters, decorators, CLS (request context), pagination, errors
  src/db/            PrismaService, TenantDb (§5.3), PlatformDb, raw-SQL helpers, locking helpers
  src/modules/       one folder per area: auth, platform, tenants, billing, catalogue, stock, purchases,
                     sales, cash, khata, suppliers, promotions, giftcards, loyalty, expenses, orders,
                     delivery, storefront, settings, team, hr, notifications, sms, files, reports, vat,
                     search, exports, webhooks, realtime
                     (each: *.module.ts, *.controller.ts, *.service.ts, *.repo.ts, dto via contracts, *.spec.ts)
  src/adapters/      payments/{sslcommerz,bkash,nagad}  (couriers need none: they are data, §11.4)
                     sms/{provider}  email/  push/fcm  storage/r2
  src/jobs/          BullMQ processors and schedules (run by the worker entry point)
  src/worker.ts      worker entry point (same code base, no HTTP routes)
  prisma/
    schema.prisma
    migrations/      Prisma migrations + hand-written SQL for RLS, grants, triggers, functions
    seed.ts          demo tenants (same as the mock seed) for dev and staging
  test/              integration, isolation and concurrency suites (Testcontainers)
storefront/            Next.js (added in step H6)
packages/
  core/                pure business rules shared by web, storefront and api (no React, no I/O)
  storefront-ui/       React screens and themes of shops' websites (web preview, demo and storefront/)
  contracts/           Zod request/response schemas, error codes, permission and feature keys
  config/              shared tsconfig, eslint, prettier
infra/
  compose.yaml         production stack;  compose.staging.yaml  compose.dev.yaml (postgres + redis for local)
  caddy/Caddyfile
  backup/              WAL-G config, nightly dump script, restore script
  scripts/             deploy.sh, migrate.sh, healthcheck.sh
backend/docs/runbooks/ one file per incident type (§14.5)
.github/workflows/     ci.yml, deploy-staging.yml, deploy-prod.yml
```

### 4.1 `packages/core`: write the rules once

These files are already pure TypeScript in `src/` and move into `packages/core` unchanged (their tests move with them):

| Rule | From |
|---|---|
| Entitlement resolver (plans, add-ons, overrides, global pause, lifecycle) | `src/entitlements/resolver.ts`, `catalogue.ts` |
| POS maths (VAT, SD, rounding, discounts) | `src/data/shop/posMath.ts` |
| Promotions engine | `src/data/shop/promotions.ts` |
| Order pricing, delivery charges, COD risk score | `orders.ts` (`priceOrder`), `delivery.ts`, `risk.ts` |
| Smart paste (Facebook/WhatsApp order text) | `smartPaste.ts` |
| Khata balance and ageing, loyalty points, gift card checks | `ledger.ts`, `money.ts` (pure parts) |
| Payroll maths, attendance day state, leave balance | `hr.ts` (`computeLine`, `dayState`, `leaveBalance`) |
| VAT and Mushak calculations, turnover thresholds | `vat.ts` |
| Proration, scale barcodes, receipt encoders (ESC/POS, TSPL) | `workspace/logic.ts`, `config.ts`, `src/hardware/*` |

**Rule:** the server calculates the final price, tax, discount and total, using the same function the UI used for the preview. If the client's total differs from the server's, the server answers `409 price_changed` with the new total, and the UI shows it. The UI preview and the stored result can never disagree.

The `*Tx(db, input, ctx)` functions in `src/data/shop/` work on a whole in-memory shop and **do not** move to the server as they are. They are the reference behaviour: each server service is written against Prisma, and the existing tests (`core.test.ts`, `phaseD–G.test.ts`, `hr.test.ts`) become **fixtures** that the server service must pass too (same input → same result).

---

## 5. Multi-tenancy and row-level security

### 5.1 Data shape

- One database, one schema (`public`), shared tables. **No schema per shop** (thousands of schemas make every migration slow and risky).
- Every shop-owned table has `tenant_id uuid not null` as the **first column of its primary key or of a unique index**: `primary key (tenant_id, id)` or `unique (tenant_id, id)`.
- Foreign keys between shop tables include the tenant: `foreign key (tenant_id, product_id) references products (tenant_id, id)`. A row can't point at another shop's row even through a bug.
- Branch-scoped rows (stock, sales, sessions, registers) also carry `branch_id`; the member's branch scope is checked in the API (§7.5).

### 5.2 Database roles

| Role | Used by | Rights |
|---|---|---|
| `devengine_owner` | migrations only (CI/CD step) | owns all tables; never used by the running app |
| `devengine_app` | API and worker | `NOSUPERUSER NOBYPASSRLS`; `select/insert/update` on business tables; **no `update`/`delete` on ledger tables** (§6.3); no DDL |
| `devengine_readonly` | reports replica later, support queries | `select` only, RLS applies |
| `devengine_backup` | WAL-G / dumps | replication + read |

Postgres skips RLS for table owners and superusers. That is why the app **never** connects as the owner, and every shop table also gets `ALTER TABLE … FORCE ROW LEVEL SECURITY`.

### 5.3 How the tenant reaches Postgres

1. A request comes in. Guards resolve the user, the tenant (from `/t/:slug`, the store host, or the token) and the membership. They put `{ requestId, userId, tenantId, memberId, branchIds, isPlatform }` into the request context (**nestjs-cls**, built on AsyncLocalStorage).
2. Services never import `PrismaClient`. They call `TenantDb`:

   ```ts
   // backend/src/db/tenant-db.ts
   async run<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>, opts?: { isolation?: Prisma.TransactionIsolationLevel }) {
     const { tenantId, userId } = this.cls.get();          // throws if missing
     return this.prisma.$transaction(async tx => {
       await tx.$executeRaw`select set_config('app.tenant_id', ${tenantId}, true),
                                   set_config('app.user_id',   ${userId ?? ''}, true)`;
       return fn(tx);
     }, opts);
   }
   ```

   `set_config(…, true)` lasts only for that transaction, so a pooled connection can't carry one shop's ID into the next request.
3. Every shop table gets the same policy (generated by a migration helper):

   ```sql
   alter table products enable row level security;
   alter table products force row level security;
   create policy tenant_isolation on products
     using      (tenant_id = current_setting('app.tenant_id', true)::uuid)
     with check (tenant_id = current_setting('app.tenant_id', true)::uuid);
   ```

   If `app.tenant_id` isn't set, `current_setting(…, true)` returns null and the policy matches **no rows**. Forgetting the wrapper fails closed.
4. **Super Admin** work that must cross shops (lists of tenants, platform reports) uses `PlatformDb`, which sets `app.platform = 'on'`. Only platform tables and a few named views (`v_tenant_summary`, `v_usage`) have a policy that accepts it, and every `PlatformDb` call is audited. Viewing one shop's data from Super Admin goes through support access (§7.4), which uses `TenantDb` with that shop's ID.
5. **Jobs** carry `tenantId` in their payload and call `TenantDb.runAs(tenantId, fn)`.
6. **Public storefront** requests resolve the shop from the host name, then use `TenantDb` with that tenant. They read only published data, using store-specific queries.

### 5.4 Guard rails

- ESLint rule: `PrismaClient` and `prisma.` may be imported only inside `backend/src/db/`.
- A CI check fails the build if any table with a `tenant_id` column lacks `relrowsecurity` **and** `relforcerowsecurity`, or lacks the policy.
- **Isolation test suite:** it seeds two shops, then for **every** table tries to read, insert, update and delete shop B's rows while acting as shop A, and expects zero rows or an error. It runs in CI on every pull request.
- `$queryRawUnsafe` is banned. Use `$queryRaw` with tagged templates.

---

## 6. Data model and integrity

### 6.1 Where the tables come from

Each phase document's §6 lists its tables. Build them in the order of §12. Conventions from [00-architecture §6](00-architecture.md#6-data-conventions) apply:

- IDs: UUID v7, generated in the API (time-sortable; offline POS can create them too).
- Money: `bigint` paisa. Prisma maps it to `BigInt`; the contracts package converts to `number` at the edge, because amounts stay far below 2^53.
- Quantity: `numeric(14,3)`. Percent: `numeric(6,3)`. Time: `timestamptz`. Business dates are calculated in `Asia/Dhaka`.
- Every table has `created_at`, `created_by`, `updated_at`, `updated_by`. Editable records have `version int` for optimistic locking (`If-Match`).
- Soft delete with `archived_at`. Business records are never hard-deleted.

### 6.2 Document numbers

`doc_sequences (tenant_id, branch_id, kind, prefix, next_value)`. The API takes the next number with `update … set next_value = next_value + 1 returning next_value` inside the same transaction as the document. That makes VAT invoice numbers gapless per branch. Offline POS uses its own register-prefixed series (§9.3).

### 6.3 Ledgers are append-only

`stock_movements`, `khata_entries`, `supplier_ledger`, `cash_movements`, `payments`, `gift_card_txns`, `loyalty_txns`, `sms_credit_ledger`, `audit_log`:

- `devengine_app` has **no** `update` or `delete` grant on them. Corrections are reversing entries, as the UI already does.
- Balances (`stock_levels`, `customer_balances`, `supplier_balances`) are kept in summary tables **updated in the same transaction** as the ledger row. A nightly job recomputes them from the ledgers and alerts on any difference (this replaces the "Verify ledgers" button in Demo controls).

### 6.4 Selling the last unit (concurrency)

`completeSale` runs at `READ COMMITTED` inside `TenantDb.run`. It:

1. locks the needed `stock_levels` rows with `select … for update`, **sorted by product id** so two sales can't deadlock;
2. checks quantities (unless the shop allows negative stock), serials and batches;
3. writes the sale, lines, payments, movements, khata entry and cash movement;
4. updates the summary rows, and commits.

Exit test for H3: 50 parallel requests for the last 10 units → exactly 10 succeed, the other 40 get `409 out_of_stock`, and stock ends at 0.

### 6.5 Search

Postgres full-text search (`tsvector` with `simple` config, so Bangla and English both work) plus `pg_trgm` for typo-tolerant product, customer and phone search. No separate search server.

---

## 7. Identity, sessions and permissions

### 7.1 Who signs in

| Who | Table | Sign-in | Session |
|---|---|---|---|
| Shop owners and staff | `users` (global, one per person) + `tenant_members` (one per shop) | Phone + password; phone OTP for sign-up, reset and new devices. Email + password optional | Access token (JWT, 15 min) + refresh token (30 days, rotated on use, stored hashed) |
| Cashier switching on a shared till | `tenant_members.pin_hash` | 4–6 digit PIN on a **registered device** (§7.3) | Short "acting member" token bound to that device, 12 h |
| Super Admin team | `platform_users` (separate from `users`) | Email + password + **TOTP 2FA required** | Access 15 min, refresh 12 h (`settings.security.sessionHours`), optional IP allowlist (`ipAllowlist`) |
| Storefront customers | `store_customers` (per shop) | Phone OTP (Turnstile-protected) | Refresh cookie scoped to that store's host |

- Passwords and PINs are hashed with **argon2id**. PIN: 5 wrong tries locks it for 15 minutes; the owner can reset it.
- The web app keeps the refresh token in an `httpOnly; Secure; SameSite=Lax` cookie on `api.<domain>` (same site as `app.<domain>`, so no third-party cookie problems), and the access token only in memory. Flutter stores the refresh token in secure storage.
- OTP: 6 digits, 5-minute expiry, 1 send per 60 s and 5 per hour per phone, a per-IP cap, and Turnstile on the web. Codes are stored hashed.

### 7.2 Request pipeline (NestJS order)

```
Caddy (TLS, request size limit) → Helmet + CORS (app, store hosts only) → request id + logger
→ ThrottlerGuard (Redis; per IP, per user, per tenant)
→ AuthGuard        verify JWT; public routes are marked @Public()
→ TenantGuard      slug or host → tenant; membership + branch scope; platform routes → platform_users
→ EntitlementGuard route's @Requires({ feature, limit }) through packages/core resolver → 403 feature_locked / feature_paused / limit_reached
→ LifecycleGuard   writes blocked when the shop is read_only or locked
→ PermissionGuard  route's permission key, checked against the member's role
→ IdempotencyInterceptor (POSTs marked idempotent)
→ ValidationPipe   Zod schema from packages/contracts
→ controller → service → TenantDb.run(...)
→ AuditInterceptor (routes marked auditable) → response / ExceptionFilter (standard error shape)
```

Route declaration:

```ts
@Post('t/:slug/sales')
@Requires({ feature: 'pos.core', permission: 'sales.create', write: true, idempotent: true, audit: 'sale.create' })
complete(@Body(new ZodPipe(CompleteSaleInput)) body: CompleteSaleInput) {
  return this.sales.complete(body);
}
```

### 7.3 Registered POS devices

The owner registers a till once (`devices` table: tenant, branch, register, name, last seen). The device gets a long-lived device credential. Cashiers then switch with a PIN on that device only. This matches the "Act as" PIN switching already in the UI and keeps PINs useless anywhere else.

### 7.4 Support access ("log in as shop")

As in phase B §5.8: Super Admin asks, the owner consents (or an emergency override with a reason), and a token valid for 60 minutes is issued. While it is active the shop sees a banner, every request is tagged `support_session_id` in `audit_log`, and money actions are blocked unless the override allows them.

### 7.5 Permissions

The permission keys, system roles and `PERMISSION_FEATURE` map in `src/data/shop/team.ts` move to `packages/contracts`. The rule doesn't change: **allowed = role allows it AND the plan includes the feature AND the shop's status allows it**. Branch scope (`memberBranches`) is applied in queries for branch-scoped data.

---

## 8. API conventions

These follow [00-architecture §9](00-architecture.md#9-api-conventions-phase-h-but-the-ui-is-shaped-to-match-now), with these specifics:

- **Paths:** `/api/v1/t/:slug/…` (shop), `/api/v1/platform/…` (Super Admin), `/api/v1/store/…` (public storefront; shop from host), `/api/v1/hooks/:provider/:token` (webhooks), `/api/v1/auth/…`.
- **Errors:** `{ error: { code, message, details?, requestId } }`. Codes are an enum in `packages/contracts`, and the UI maps each to Bangla and English text.
- **Lists:** cursor pagination (`?cursor=&limit=`) for ledgers, sales and orders; page pagination for small settings lists.
- **Idempotency:** required on sales, returns, payments, khata entries, cash movements, order creation, courier booking and checkout. Stored in `idempotency_keys (tenant_id, key, request_hash, response, status, created_at)` **in the same transaction** as the action. The same key with a different body → `422 idempotency_mismatch`. Kept for 7 days (longer than the longest offline period we support).
- **Optimistic locking:** `If-Match: <version>` on updates → `409 version_conflict` with the current record.
- **OpenAPI:** generated at build time and published at `/api/v1/docs` (staging only). The Flutter client is generated from it.
- **Live updates:** `GET /api/v1/t/:slug/events` (SSE) streams `order.created`, `order.updated`, `notice.created`, `sync.done`, `stock.low`. The worker publishes to Redis; each API instance forwards to its connected clients.

---

## 9. Connecting the web app

### 9.1 Data source switch

- `VITE_DATA_SOURCE=mock|api`, and per module during the migration: `VITE_API_MODULES=catalogue,stock,sales`. A module not yet listed keeps using mock data, so the app stays usable at every step.
- In API mode, screens read through **TanStack Query** hooks (`useProducts`, `useSale`, …) and write through mutations that call the API, then invalidate the affected queries. The existing `useShop(selector)` and `useShopRun(tx)` calls are replaced module by module; screen components and their markup don't change.
- Every API error code maps to the existing UI states: `feature_locked` → `UpgradeCard`, `feature_paused` → the "temporarily unavailable" card, `limit_reached` → `LimitGate`, `version_conflict` → reload prompt, network → retry.

### 9.2 Auth in the web app

The sign-in pages become real (phone + password, OTP). Until the auth module is live, the API module flag is off and the demo sign-in stays.

### 9.3 Offline POS

| Part | Design |
|---|---|
| Local data | Dexie (IndexedDB) caches the catalogue, prices, promotions, customers (name, phone, credit limit), the open register session and settings for the device's branch. Refreshed on open and every 5 minutes; delta sync by `updated_at` |
| Selling offline | The sale is priced with `packages/core` on the device, saved to an **outbox** with a client UUID and an `Idempotency-Key`, and the receipt prints with an offline number `R<register>-<local seq>` |
| Sync | When online, the outbox sends sales in order. Each returns the server sale (same ID). Retries are safe because of the idempotency key |
| Conflicts | Stock that went negative because of offline sales is accepted and flagged on the Inventory page. A changed price keeps the price the customer actually paid, flagged in the sale. Credit-limit overruns are flagged for the owner. Nothing is silently dropped |
| Limits | Card, bKash and Nagad payments that need a live call are disabled offline (cash, manual MFS with TrxID, and khata still work). Offline mode is allowed for 72 h; then the till asks to reconnect |
| UI | The existing offline banner shows the outbox count and the last sync time |

---

## 10. Background jobs (BullMQ)

The worker container runs these queues. Every job is idempotent, retried with backoff, and moved to a dead-letter queue after the last try. **Bull Board** (behind Super Admin login) shows the queues.

| Queue / schedule | Does | Replaces in the prototype |
|---|---|---|
| `webhooks` | Process stored payment and SMS delivery events (courier events are processed on arrival, with a 5-minute sweep, §11.4) | — |
| `payments.expire` (every minute) | Cancel unpaid online orders after 30 min | `expirePendingTx` |
| `orders.autocancel` (hourly) | Auto-cancel stale orders per shop settings | `autoCancelTx` |
| `courier.poll` (every 15 min) | Status for couriers without webhooks | Demo courier events |
| `sms.send` | Send through the aggregator; debit credits first, refund on failure; quiet hours | `queueSms` |
| `notify.scan` (every 15 min) | Low stock, overdue khata, cash variance, leave requests, plan usage | `scanNoticesTx` / `useNoticeScanner` |
| `loyalty.expire`, `giftcards.expire` (nightly) | Expire points and cards | `expirePointsTx` |
| `khata.remind` (daily, 10:00 Dhaka) | Reminders per shop rules | Reminder buttons |
| `billing.renew`, `billing.dunning` (hourly) | Renewals, grace, restriction, suspension | Lifecycle simulator |
| ~~`reports.rollup`~~ | Not built: reports read the live tables (ADR-010) | Reports computed in the browser |
| `ledgers.verify` (nightly) | Recompute balances from ledgers, alert on drift | "Verify ledgers" button |
| `images.process` | Re-encode uploads, generate sizes | — |
| `exports` | CSV and PDF exports to R2, emailed link | Client-side CSV |
| `sms.reports` (every 15 min) | Asks the SMS provider what arrived; gives credits back for what didn't | — |
| `messages.dispatch` (every 15 min) | Sends what waited for the quiet hours to end | — |

---

## 11. Integrations

Verify every detail with the provider's current documentation and sandbox before go-live. The earlier research marked several as unverified.

### 11.1 Payments for shop orders (each shop's own gateway account)

- **Credentials:** stored per shop in `tenant_secrets`, encrypted with AES-256-GCM using a data key. The data key is encrypted with a master key held only in the server's environment (envelope encryption). Rotation is supported by keeping the key version on each row. The shop types them in Online store → Settings; they are tried with SSLCommerz before they are saved, and never shown again.
- **SSLCommerz (v4)** is the gateway of shops' websites (built in H6). The order waits as `pending_payment` with its stock reserved for 30 minutes. A session starts with a random `tran_id` → the customer pays (bKash, Nagad, cards: the gateway's page asks) → on the IPN **and** when the browser comes back the server **always** calls the Validation API → amount, currency and `tran_id` are checked → `risk_level=1` puts the order `on_hold`. The raw answer is stored. The browser redirect alone is never trusted.
- **Return addresses** (success, fail, cancel, IPN) are on `API_ORIGIN`, one random token per session; the browser is then sent to `/order/<token>` on the shop's website.
- **Too late or twice:** money for an order that was cancelled or already paid tags the order `refund_due`. The shop sends it back from its own gateway account and marks it (`POST /orders/:id/refunded`). DevEngine never moves a shop's money.
- **bKash Tokenized Checkout and Nagad directly** (without SSLCommerz) are not built; add them when shops ask.
- **Manual MFS** (no API): TrxID field with duplicate detection. The default for small shops.

### 11.2 Payments for DevEngine's own billing

Built in H8. DevEngine's own SSLCommerz store takes bKash, Nagad, Rocket and cards, so there is no separate bKash integration. Invoice → payment page → webhook checked with the Validation API → `platform_payments` → subscription updated. **At launch, payment by hand is enough:** the shop sends the money and types in its transaction number, Super Admin confirms it (or records it) and the plan extends. The entitlement and lifecycle rules are enforced by the server from day one either way.

### 11.3 Shops' own domains

1. The shop adds its domain in Online store → Domain, and we show a CNAME target (`stores.<domain>`) and a TXT record.
2. A job checks DNS every 10 minutes (or the shop presses Check); when both match, the domain is marked `verified`. A domain belongs to one shop at a time.
3. The shop's DNS points directly at the VPS (not through our Cloudflare). Caddy's **on-demand TLS** asks `GET /api/v1/internal/domains/allow?domain=…`, which answers 200 only for verified domains, then issues the certificate.
4. Later, if many shops use their own domains, move to Cloudflare for SaaS (custom hostnames) to put them behind Cloudflare too.

Our own wildcard `*.<domain>` stays proxied by Cloudflare, with a Cloudflare Origin certificate in Caddy and SSL mode **Full (strict)**.

### 11.3a How shops' websites are drawn (built in H6, ADR-007)

- `storefront/` is a Next.js app without a database: it reads `/api/v1/store/:slug/…` and forwards the browser's `/api/v1/store/*` calls (cookies stay on the shop's host name).
- The screens, themes, templates and palettes are in **`packages/storefront-ui`**, used by three places through one `StoreClient` interface: the Next.js app, the preview in the theme editor, and the demo in the browser.
- The shop comes from the host name (`<shop>.<domain>` or its own domain, resolved and cached by the storefront); `localhost:3001/<shop>` locally.
- Public pages are kept for 60 seconds and thrown away at once when the shop saves something (`POST /api/revalidate` with `STOREFRONT_KEY`). Cart, checkout, orders and the account are never cached.
- Every price, delivery charge, coupon and stock number is worked out again by the API at checkout (`409 price_changed`).
- Customers sign in with an SMS code; their cookie (`de_store_<slug>`, httpOnly) is only good for that shop.

### 11.4 Couriers

**A courier is data, not code (ADR-006).** One generic engine runs every courier from a *definition* that Super Admin edits at `/workspace/couriers` while DevEngine is live. There is no adapter class per courier.

- **Definition** (`packages/core/src/couriers/definition.ts`; tables `couriers`, `courier_versions`): base addresses (live, test), the keys a shop types in, headers, optional sign-in for a token, key check, pickup stores, area lists, booking, status, cancel, status words → our statuses, webhook, tracking page, payout columns. Placeholders such as `{{order.cod | taka}}` are filled in from a fixed list; nothing in a definition is executed. Every save is a new version and can be restored.
- **Steadfast, Pathao, RedX and "manual"** ship as definitions (`builtin.ts`). Editing them in Super Admin wins over the shipped copy.
- **Supported:** JSON or form APIs over HTTPS; fixed keys, Basic auth or a sign-in token; webhooks proven by bearer token, own header, HMAC-SHA256 or the secret address alone. **Not supported without code:** XML/SOAP, and APIs that want every request signed over a canonical string. Such a courier can still be used by hand (tracking number typed in).
- **Outgoing calls:** https to public addresses only (checked after DNS), no redirects, 20 s, 1 MB. `COURIER_ALLOW_LOCAL` opens localhost for development and is refused in staging and production.
- **Credentials** go in `tenant_secrets` (envelope encryption) and are never returned.
- **Booking never happens twice by accident.** Transaction → call outside a transaction → transaction. A refusal is *failed*; a timeout or 5xx after connecting is *unsure*, and the shop must look in the courier's panel before booking again or typing in the number.
- **Webhook addresses** are per shop with a random token (`/hooks/:courier/:token`), never the tenant ID. Events are stored raw, de-duplicated and processed in the request; a sweep every 5 minutes retries what failed. Rows are deleted after 90 days.
- **Polling fallback** through `courier.poll`.
- **Areas** are read live from the courier (cached 24 h) and picked by name, or as the shop chose last time for that district and upazila. There is no hand-kept `courier_area_map`.
- A status word nobody mapped changes nothing, and shows in Super Admin to be given a meaning.

### 11.5 SMS, email, push

- **SMS:** one aggregator to start (non-masking for OTP and transactional; masking when a shop registers a sender ID). Credits are debited in `sms_credit_ledger` before sending and given back when it fails. Built in H7: SSL Wireless and Alpha SMS, chosen with `SMS_PROVIDER`; delivery is asked for every 15 minutes.
- **Email:** Resend; invitations, password codes and notifications (later receipts, invoices and exports).
- **Push:** FCM HTTP v1 for the Flutter app; device tokens per member, removed when stale.

### 11.6 Address data

Districts and upazilas are static data in `packages/core/src/address.ts`, shared by the web and the API (from `nuhil/bangladesh-geocode`, MIT, keep the attribution). No `geo_areas` table: the list changes about once in years.

---

## 12. Build order

Each step follows the same pattern:

1. Prisma schema + SQL migration (RLS, grants, constraints).
2. Isolation and integrity tests.
3. Service + controller + contracts, passing the prototype's fixtures (§4.1).
4. Web module switched to API mode (flag) and checked at 390 / 768 / 1280 / 1600 px.
5. Playwright flow for the module.
6. Deploy to staging and demo it.

| Step | Area | Main work | Exit criteria |
|---|---|---|---|
| **H0** | Foundation | npm workspaces (web at the root, `backend/`, `packages/core`, `packages/contracts`); move pure logic into `core` with its tests; NestJS skeleton (CLS, guards, error filter, health, Sentry, logging); Prisma + `TenantDb`; DB roles; Docker Compose for dev; CI; **staging VPS** with Caddy, Cloudflare, backups and monitoring | `npm run dev` still starts the web app; CI green; staging answers `/health` over HTTPS; a backup of the empty DB restores |
| **H1** | Identity and platform | users, auth (password, OTP, refresh, PIN, devices), platform users + 2FA, tenants, branches, registers, members, roles, plans, plan versions, add-ons, overrides, feature pause, applications → approval → trial, audit log, Super Admin screens on API | Sign-up → approve → owner signs in → `/t/:slug/context` returns entitlements; isolation suite passes; Super Admin works on real data |
| **H2** | Catalogue and stock | categories, brands, units, products, variants, price lists, stock levels and movements, serials, batches, purchases (POs, GRN), transfers, counts, adjustments, labels, CSV import, R2 uploads | Stock always equals the sum of movements; product images upload and show through `cdn.` |
| **H3** | Sales and POS | sales, returns, exchanges, voids, receipts, doc sequences, register sessions and cash, **offline outbox** | The last-unit concurrency test passes; an offline sale syncs once even after 3 retries; the Z-report matches fixtures |
| **H4** | Money and customers | customers, khata, suppliers and payables, promotions, coupons, gift cards, store credit, loyalty, expenses | Khata and supplier balances match the ledgers; promotions results match the `core` engine tests |
| **H5** | Orders and delivery | orders, smart paste, risk, shipments, zones, couriers as data (§11.4; ≥ 2 in sandbox), webhooks, COD payouts and matching, disputes | Sandbox booking with 2 couriers; webhook → status; payout statement matches |
| **H6** | Storefront | Public store API, **Next.js storefront** reusing the current storefront components, themes and templates, checkout (COD + OTP, SSLCommerz sandbox), custom domains | Product pages render on the server with correct Open Graph tags; Lighthouse mobile ≥ 90; COD and online checkout work in staging |
| **H7** | Settings, staff and HR, notifications | All 14 settings sections, staff and roles, attendance, leave, payroll, advances, payslips, notification centre + SSE, SMS through the real aggregator (test numbers) | Payroll results match `hr.test.ts` fixtures; notifications arrive live in two browsers |
| **H8** | DevEngine billing | Platform invoices, payments (manual first, then gateway), coupons, renewals, dunning, lifecycle | Full lifecycle in staging with a shifted clock: trial → past_due → restricted → paid → active |
| **H9** | Reports and VAT | The 37 reports on the server, Mushak registers, exports | Reports match hand-calculated fixtures; an accountant signs off the Mushak forms |
| **H10** | Hardening and launch | Load test, security review, runbooks, restore drill, production VPS, legal pages, beta onboarding | §15 checklist all ticked |

After launch: **Flutter shop/POS app** (phase I), then the Flutter customer app if shops ask for it.

---

## 13. Servers and environments

| Env | Where | Data | Notes |
|---|---|---|---|
| `dev` | Developer laptop: Vite + `nest start --watch`, Postgres and Redis from `compose.dev.yaml` | `prisma/seed.ts` (the same demo shops as the mock seed) | Gateways and couriers in sandbox or stubbed |
| `staging` | Hostinger VPS, 2 vCPU / 8 GB (KVM 2 class) | Seed + test shops | Every merge to `main` deploys here. All providers in sandbox. Same Compose file as prod |
| `prod` | Hostinger VPS, 4 vCPU / 16 GB (KVM 4 class), NVMe | Real shops | Manual approval in GitHub Actions. Resize up before CPU or memory sits above 60 % |

- **Region:** the Hostinger data centre closest to Bangladesh. Measure latency from Dhaka (target under 80 ms to the API) before buying.
- **Memory limits per container** (prod start point): Postgres 6 GB (`shared_buffers` 2 GB), Redis 1 GB (`maxmemory` with `noeviction` for queues), api 1 GB × 2, worker 1.5 GB, storefront 1 GB, Caddy 256 MB. The rest is the OS page cache.

---

## 14. Operations

### 14.1 Deploys

GitHub Actions: tests → build images (`api`, `worker`, `storefront`, `web` static bundle) → push to GHCR → SSH to the server → `docker compose pull` → run `prisma migrate deploy` as `devengine_owner` (one-off container) → restart `api` one copy at a time behind Caddy health checks → `worker` → `storefront`. **Migrations must be backward compatible** (add first, remove one release later) so a running old copy never breaks. Rollback = redeploy the previous image tag; migrations are never rolled back automatically.

### 14.2 Backups (the most important part)

| What | How | Where | Kept |
|---|---|---|---|
| Postgres continuous | **WAL-G**: base backup nightly + WAL archived every 60 s (point-in-time recovery, data loss under 5 min) | R2 bucket `backups` (separate API token, write-only from the server) | 14 days of PITR |
| Postgres daily dump | `pg_dump -Fc`, encrypted with `age` | R2 **and** a second provider (Backblaze B2) | 30 daily, 12 monthly |
| Redis | AOF + daily RDB copy | R2 | 7 days (queues can be rebuilt; nothing financial lives only in Redis) |
| Files | R2 versioning on `private-docs` | R2 | 30 days of versions |
| Config | `infra/` in git; server `.env` in a password manager | — | — |

**Restore drill:** before launch, then monthly: restore the latest backup to a fresh VPS, run the ledger verification, and record the time taken. Target: back online within 2 hours.

### 14.3 Server security

- SSH keys only, no root login, a non-default SSH port, `fail2ban`, automatic security updates.
- Firewall allows 80, 443 and SSH only. **Docker publishes only Caddy's ports.** Docker bypasses `ufw` rules for published ports, so Postgres and Redis are never published at all; they live on an internal Docker network.
- Secrets: a root-only `.env` (mode 600) on the server, never in git. Separate values for staging and prod.
- Cloudflare WAF managed rules on; rate-limit rules on `/auth/*`, `/store/*/otp` and checkout.

### 14.4 Monitoring and alerts

Sentry (errors and slow transactions, tagged with tenant ID and request ID, no personal data); uptime checks on `app.`, `api.`, a storefront and `/health` every minute; alerts for disk over 75 %, memory over 85 %, a queue with more than 100 waiting jobs or any dead-letter job, payment validation failures, webhook failure rate over 5 %, backup age over 26 hours, and ledger drift. A public status page (a promise in the plans).

### 14.5 Runbooks (`backend/docs/runbooks/`)

Gateway outage · courier outage · SMS outage · stuck queue · disk full · database restore · server lost (rebuild from scratch) · tenant data export and deletion · security incident · pausing a feature for every shop (Super Admin → Catalogue → Pause).

### 14.6 When to scale, in order

1. Move Postgres to its own VPS (or a managed Postgres in the region) when the database needs more than half the server's memory.
2. Add PgBouncer (transaction mode) when connections exceed about 200.
3. Add a second app VPS behind Cloudflare load balancing (the API is stateless; sessions live in Postgres and Redis).
4. A read replica for reports and exports.

---

## 15. Security, testing and launch checklist

**Security:**
- [ ] RLS enabled **and forced** on every shop table; CI check in place; the app role can't bypass RLS.
- [ ] Isolation suite: shop A can't read, insert, update or delete any row of shop B, for every table.
- [ ] No `update`/`delete` grants on ledger tables for the app role.
- [ ] Rate limits: OTP send (1 per 60 s, 5 per hour per phone, per-IP cap), login, PIN, checkout, tracking, statement links.
- [ ] Webhooks: signature or validation call, stored raw, de-duplicated, safe to replay.
- [ ] Uploads: MIME sniffing and size checks, re-encoding of public images, KYC files in the private bucket, short-lived signed URLs.
- [ ] Super Admin: 2FA required, short sessions, support sessions time-boxed and audited.
- [ ] Tenant secrets encrypted (envelope); master key only on the server.
- [ ] `npm audit` and Dependabot in CI; Content Security Policy for app and store; Helmet headers.
- [ ] Personal data: phone hashing for the shared risk network; export and deletion flow for a closed shop.

**Testing:**
- [ ] Unit (Vitest): everything in `packages/core`, with the prototype tests moved over.
- [ ] Integration (Testcontainers): each service's success and failure paths, with real Postgres and Redis.
- [ ] Concurrency: last-unit sale, double-submit of payments, parallel GRN and sale.
- [ ] Offline: outbox survives a reload; three retries create one sale; conflicts are flagged.
- [ ] End to end (Playwright) at phone and desktop sizes:
  - sign-up → approve → onboarding → POS sale → return;
  - offline sale → reconnect → synced;
  - storefront COD order → courier booking (sandbox) → delivered webhook → COD payout;
  - khata credit sale → reminder → payment;
  - payroll run → pay → salary expenses;
  - plan downgrade blocked by usage; restricted mode; paused feature.
- [ ] Load (k6) on the prod-sized staging server: POS sale endpoint at 50 requests per second sustained with p95 under 300 ms; storefront product page p95 under 200 ms (cached).
- [ ] An accountant reviews the Mushak 6.3 receipt and the VAT registers with real sample data.

**Operations:**
- [ ] Backups running; one full restore drill done and timed.
- [ ] Alerts firing to the team's phones (test each one once).
- [ ] Runbooks written and read by everyone on call.
- [ ] Legal pages: terms (including the risk-network data clause), privacy, refund policy, reviewed by a lawyer.

**Launch plan:**
1. **Private beta:** 5–10 friendly shops (including Selim Electronics) on the Growth plan, free for 3 months, with a weekly feedback call.
2. **Public launch:** Lite is free; paid plans open; a referral coupon created in Super Admin.
3. **Switching helper:** CSV import from Hishabee and TallyKhata exports (products and customer dues).

---

## 16. Mapping from the older phase documents

The phase documents' §6 sections were written for the earlier stack. Read them like this:

| Older text says | Build it as |
|---|---|
| `auth.users`, Supabase Auth, JWT claims | `users` table + the auth module (§7) |
| `rpc_complete_sale`, `rpc_return_sale`, other `rpc_*` | A NestJS service method inside `TenantDb.run` (§6.4). Use a SQL function only where it clearly helps (e.g. a stock-locking helper) |
| `auth_tenant_ids()` in RLS policies | `current_setting('app.tenant_id', true)` set by `TenantDb` (§5.3) |
| Service role for public storefront reads | `TenantDb` with the store's tenant, read-only store queries |
| pgTAP tests | Vitest + Testcontainers isolation suite (§5.4) |
| Cloudflare Queues, Cron Triggers | BullMQ queues and repeatable jobs (§10) |
| Workers KV (domain map, rate limits, catalogue cache) | Redis |
| Worker middleware | NestJS guards and interceptors (§7.2) |
| `wrangler secret` | Server `.env` (root-only) + `tenant_secrets` table |
| Supabase PITR | WAL-G to R2 (§14.2) |

Table names, columns, endpoints and business rules in those sections stay valid.

---

## 17. Data from the prototype

The `localStorage` demo data is not migrated. Real shops start fresh through sign-up and the CSV import. The demo shops are recreated by `prisma/seed.ts` for dev and staging only.

---

## 18. Open decisions (needed before the step that uses them)

| Decision | Needed by | Notes |
|---|---|---|
| Product domain name (for `app.`, `api.`, `cdn.`, shop subdomains) | H0 | Register it on Cloudflare |
| Hostinger data centre | H0 | Pick by measured latency from Dhaka |
| SMS aggregator | H1 (OTP) | Compare OTP delivery speed, non-masking price and API quality with test numbers |
| SSLCommerz merchant account (DevEngine's own) | H6 / H8 | Sandbox first; production approval takes time, so apply early |
| Courier sandbox accounts (Steadfast, Pathao first) | H5 | |
| Accountant for Mushak review | H9 | |
| Lawyer for terms and privacy | H10 | |

---

## 19. Team and working rules

- **Suggested team:** 1 backend lead (NestJS + Postgres), 1 full-stack developer (web on API, Next.js storefront), part-time QA, an accountant consultant for VAT; a Flutter developer from phase I.
- Merge only through pull requests with CI green. Every architectural change gets an ADR in `docs/adr/` and a line in [00-architecture §14](00-architecture.md#14-decision-records).
- When something isn't covered here: follow the closest phase document's patterns, write an ADR, and keep the golden rules in `README.md`.

## 20. Status

Tracked in [backend/PLAN.md §5](../backend/PLAN.md#5-steps-and-status) and [backend/MEMORY.md](../backend/MEMORY.md). 11 Dec 2026: **H0 done locally** (workspaces, shared packages, NestJS API + worker, Prisma with forced RLS, isolation suite, CI workflow). Next: H1. Owner's decision: build and test everything locally first; staging, production, domain and backups move to H10.
