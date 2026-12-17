# 00: System architecture and conventions

This is the reference that every phase document builds on. If a phase file and this file disagree, this file wins. Update it in the same commit as the change.

---

## 1. Product in one paragraph

DevEngine POS is a multi-tenant SaaS for Bangladeshi retailers. Each shop is a **tenant** and gets a back office (`/:shop/admin`) and a public storefront (`/:shop`). The platform owner runs everything from the **Super Admin workspace** (`/workspace`). What each shop can use is decided by data, not code: plan + add-ons + overrides, checked against the subscription lifecycle. Target users are small and medium shops (electronics, fashion, pharmacy, grocery, wholesale) and F-commerce sellers. Bangla and English are first-class, and so are BDT, bKash and Nagad, local couriers and NBR VAT (Mushak).

## 2. High-level architecture

```
                ┌──────────────────────────────────────────────────────────┐
 Browser        │  React 19 SPA (Vite)                                     │
 (phone/tablet/ │  ├─ Marketing + signup        /, /signup, /pricing ...   │
 laptop/desktop)│  ├─ Super Admin               /workspace/*               │
                │  ├─ Merchant admin + POS      /:shop/admin/*             │
                │  └─ Storefront                /:shop/*  (or custom domain)│
                └───────────────┬──────────────────────────────────────────┘
                                │ HTTPS JSON  (/api/v1/*)   Bearer JWT · SSE for live updates
                ┌───────────────▼──────────────────────────────────────────┐
 Edge           │  Cloudflare: DNS, proxy, WAF, cache, Turnstile; R2 files │
                └───────────────┬──────────────────────────────────────────┘
                ┌───────────────▼──────────────────────────────────────────┐
 VPS (Docker    │  Caddy (TLS, on-demand certs for shops' own domains)     │
 Compose)       │  ├─ api ×2   NestJS: auth → tenant → entitlement →       │
                │  │           lifecycle → permission guards → services    │
                │  │           webhooks: SSLCommerz, bKash, couriers, SMS  │
                │  ├─ worker   NestJS + BullMQ (queues and schedules)      │
                │  ├─ storefront  Next.js (server-rendered shop pages)     │
                │  ├─ postgres 17 (RLS forced on every tenant table)       │
                │  └─ redis 7  (queues, rate limits, pub/sub)              │
                └──────────────────────────────────────────────────────────┘
 External: SSLCommerz, bKash Tokenized, Nagad, SMS aggregator (BD), Steadfast,
           Pathao, RedX, eCourier, Paperfly, FCM (push), email (Resend/SES), Sentry
```

**Why this stack** (ADR-005, details in [phase-H](phase-H-backend-go-live.md)):
- One TypeScript code base: the admin, the storefront and the API share types and business rules (`packages/core`).
- Postgres row-level security gives a second layer of tenant isolation under the API's checks.
- A VPS with Docker Compose is cheap for the first hundreds of shops and has a clear scaling path; R2 has no egress fees.

Do not change it without writing a decision record (§14).

## 3. Repository layout (target after phase A)

```
src/
  main.tsx                 React entry, imports fonts + index.css
  App.tsx                  ONLY: router + top-level providers (< 200 lines)
  router/                  route table, readRoute(), navigate(), <Link>
  i18n/                    dictionaries (en.ts, bn.ts), useT(), formatters
  ui/                      design-system components (no business logic)
  data/                    data-access layer: mock store now, API client later
    mock/                  seed data + localStorage persistence
    api/                   typed fetch client for /api/v1 (phase H)
    types.ts               shared domain types (mirror DB schema)
  entitlements/            catalogue, resolver, useEntitlement(), <FeatureGate>
  marketing/               landing, pricing, signup, sign-in
  workspace/               Super Admin (one folder per section)
  merchant/                shop admin: one folder per module (pos/, products/ ...)
  storefront/              public shop website + theme sections
  components/              legacy shared pieces (move into ui/ over time)
  platform/platformState.ts  legacy; merged into data/mock in phase A
docs/                      this handbook
backend/                   (phase H) NestJS API + worker, prisma/ schema and migrations; handbook in backend/README.md
storefront/                (phase H) Next.js storefront
packages/core, contracts/  (phase H) shared business rules and API schemas
infra/                     (phase H) Docker Compose, Caddy, backups
```

**Rule:** a module folder owns its screens, local components and hooks. Cross-module imports go only through `ui/`, `data/`, `entitlements/`, `i18n/` and `router/`.

## 4. Routing

Routing uses the History API with a hand-written route table (no react-router, to keep the bundle small). `readRoute()` in `src/router/` returns a typed `RouteState`.

| Path | View | Notes |
|---|---|---|
| `/` | Landing | Marketing |
| `/pricing`, `/features`, `/about`, `/contact`, `/terms`, `/privacy` | Public pages | |
| `/signup` | Business registration | Multi-step |
| `/signin` | Generic shop sign-in | Asks for shop slug |
| `/workspace` | Super Admin sign-in | |
| `/workspace/:section/:id?` | Super Admin | e.g. `/workspace/shops/selim-electronics` |
| `/:shop/login` | Shop staff sign-in | Branded |
| `/:shop/admin/:module/:id?` | Merchant admin | e.g. `/selim-electronics/admin/products/123` |
| `/:shop/admin/pos` | POS (full-screen layout) | |
| `/:shop` and `/:shop/:page/:id?` | Storefront | home, products, p/:slug, cart, checkout, track, account ... |

**Rules:**
- **Reserved slugs.** A shop slug can never be a reserved word: `workspace, signin, signup, login, admin, api, pricing, features, about, contact, terms, privacy, help, status, static, assets, www, app, mail`. Validation: `^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$`.
- **Custom domains (phase F/H).** A request on `shop.com` resolves to its tenant through a `domains` table, and the storefront routes then drop the `/:shop` prefix.
- **Deep links.** Every screen with state worth sharing has its own URL: filters in the query string, ids in the path.

## 5. Multi-tenancy model

- **`tenant`** = one business (shop owner account). It has 1..n **branches** (outlets / warehouses), and each branch has 0..n **registers** (POS terminals).
- **Users** are global (`users`). A user joins a tenant through `tenant_members` (role and branch scope). One person can belong to several shops.
- **Platform staff** live in `platform_members` with roles `owner | finance | support | reviewer | viewer`.
- **Every tenant-owned table** has `tenant_id uuid not null`. RLS policy:
  `tenant_id = current_setting('app.tenant_id', true)::uuid`, set per transaction by the API's `TenantDb` wrapper after it has checked the membership (phase H §5).
- **Branch-scoped data** (stock, sales, registers) also has `branch_id`. Role scope decides which branches a user sees.
- **Storefront visitors** never get direct table access. The API serves public data through store endpoints that run as the resolved shop, and it always filters by the resolved tenant.

## 6. Data conventions

| Topic | Rule |
|---|---|
| IDs | `uuid` (v7 preferred for sort order). Human numbers are separate: `invoice_no`, `order_no` (per tenant, per branch sequence) |
| Money | `bigint` **paisa** (৳1 = 100). Frontend type `Paisa = number` (integer). Format only at display time |
| Quantity | `numeric(14,3)` (supports kg/litre). Frontend: number, rounded to 3 decimals |
| Percent | `numeric(6,3)`, e.g. VAT 15.000 |
| Time | `timestamptz`, stored UTC; displayed in `Asia/Dhaka` |
| Dates on documents | `DD/MM/YYYY`, optional Bangla calendar display |
| Soft delete | `archived_at timestamptz null`. No hard deletes of business records |
| Audit | `created_at, created_by, updated_at, updated_by` on every table; important actions also go to `audit_log` |
| Ledger tables | **Append-only**: `stock_movements`, `khata_entries`, `cash_movements`, `payments`. Corrections are reversing entries, never updates |
| Names | snake_case tables and columns, plural table names; TypeScript types in PascalCase that mirror rows |
| Phone | Stored E.164 (`+8801XXXXXXXXX`); input accepts `01XXXXXXXXX` |
| Bilingual text | `name_en`, `name_bn` columns (either one can be empty; fall back to the other) |

## 7. Entitlement engine (the heart of "Super Admin controls everything")

### 7.1 Concepts

| Concept | Meaning | Example |
|---|---|---|
| **Feature** | Boolean capability, key `area.feature` | `pos.split_tender`, `storefront.custom_domain` |
| **Limit** | Numeric cap, key `limit.name` | `limit.products = 1000` |
| **Plan** | Named bundle of features and limits with prices | Lite, Starter, Growth, Business, Enterprise |
| **Plan version** | Immutable snapshot of a plan. Shops are pinned to a version (grandfathering) | `growth@3` |
| **Add-on** | Purchasable extra that grants features or adds to limits | `addon.extra_branch` (+1 branch), `addon.pack_electronics` |
| **Override** | Per-shop exception set by Super Admin, with reason, expiry and actor | Give Selim `storefront.custom_domain` until 31/03/2027 |
| **Lifecycle status** | Subscription state that can restrict everything | `past_due` → read-only after grace |
| **Feature flag** | Rollout switch for *unfinished code*, not for selling. Separate table | `flag.new_pos_ui` at 20% |

### 7.2 Resolution algorithm (identical in the UI mock and on the server)

```ts
effective(tenant):
  base   = planVersion(tenant.plan_version_id)          // features[], limits{}
  for addon in tenant.active_addons:                     // quantity aware
      base.features ∪= addon.features
      for (k, v) in addon.limit_increments: base.limits[k] += v * addon.qty
  for ov in tenant.overrides where not expired:
      if ov.kind == 'feature':  ov.value ? add(ov.key) : remove(ov.key)
      if ov.kind == 'limit':    base.limits[ov.key] = ov.value   // absolute
  status = tenant.lifecycle_status
  if status in ('restricted','suspended','closed'): mode = 'read_only' (or 'locked')
  return { features, limits, mode, status }

can(feature)          = mode != 'locked' && feature ∈ features && (write ? mode == 'full' : true)
within(limitKey, n)   = limits[limitKey] == -1 (unlimited) || usage + n <= limits[limitKey]
usageState(limitKey)  = ok (<80%) | warn (80–99%) | full (100%)  → UI meters + banners
```

**Rules:**
- The server is the **authority**. The UI uses the same resolver only to show and hide things.
- A feature switched off **hides write actions and shows an `UpgradeCard`**. Existing data stays readable, so a downgrade never deletes data.
- When a hard limit is reached, creation is blocked with a clear message plus an "upgrade" or "buy add-on" action. Overage is allowed only if the plan says `overage_allowed`.
- Catalogue keys live in one file (`src/entitlements/catalogue.ts`, and later the `features` table). Phase docs list the keys they add.

### 7.3 Lifecycle state machine

```
 pending_review ─approve→ trialing ─pay→ active ─renewal fails→ past_due
       │reject                │trial ends unpaid        │ grace_days pass
       ▼                      ▼                         ▼
   rejected               restricted (read-only) ◀────┘
                              │ N days more            pay → active
                              ▼
                          suspended (locked; storefront shows "closed")
                              │ data_retention_days
                              ▼
                          closed (data export link valid 30 days, then purge)
```

Grace days, restriction days and retention days are platform settings that Super Admin can edit (defaults: 7, 14 and 90).

## 8. Auth and roles

- **Auth:** the API's own auth module (phase H §7): phone + password with OTP, rotating refresh tokens, argon2id hashes.
  - Shop staff sign in with phone OTP or email + password. Super Admin requires email + password + TOTP 2FA.
  - POS cashiers can switch with a **4–6 digit PIN** on a terminal that is already signed in. The PIN is a per-member hash, valid only on registers of that tenant.
- **Tenant roles:**
  - System roles: `owner`, `manager`, `cashier`, `inventory`, `accountant`, `delivery`.
  - Custom roles are a permission set over keys such as `sales.create`, `sales.discount.above_limit`, `khata.write`, `reports.profit.view`.
  - A permission is effective only if **the role allows it AND the entitlement includes the feature**.
- **Support access:** Super Admin "login as shop" needs the shop owner's consent (or an emergency override with a reason). It is time-boxed (default 60 minutes), shown as a banner, and fully audited.

## 9. API conventions (phase H, but the UI is shaped to match now)

- **Base path and errors:** `/api/v1`, JSON. Errors use `{ error: { code, message, details? } }` with HTTP 400/401/403/404/409/422/429/500.
  - Entitlement failures return `403` with `code: "feature_locked"` or `"limit_reached"` and `{ key, limit, usage }`. The UI turns these into an `UpgradeCard`.
- **Tenant context:** taken from the path. `/api/v1/t/:tenantSlug/...` for merchant routes, `/api/v1/platform/...` for Super Admin, `/api/v1/store/:tenantSlug/...` for public storefront routes.
- **Lists:** `?q=&page=&limit=&sort=&filter[field]=` and return `{ data, page, limit, total }`. Cursor pagination is used for big ledgers.
- **Idempotency:** POS sales, payments and courier bookings require an `Idempotency-Key` header (a UUID generated by the client). This is critical for retries and offline sync.
- **Concurrency:** editable records carry `version int`. Updates send `If-Match: <version>`, and a mismatch returns `409`.
- **Webhooks:** each provider has its own route under `/api/v1/hooks/:provider`. The signature or validation API is verified, the raw event is stored in `webhook_events`, and the event is processed through a queue.

## 10. Frontend data layer contract

All screens talk to `src/data/` through hooks. They **never** read `localStorage` directly.

```ts
// src/data/index.ts
export interface DataSource {
  list<T>(resource: string, query?: ListQuery): Promise<Page<T>>;
  get<T>(resource: string, id: string): Promise<T>;
  create<T>(resource: string, body: Partial<T>, opts?: { idempotencyKey?: string }): Promise<T>;
  update<T>(resource: string, id: string, patch: Partial<T>, version?: number): Promise<T>;
  action<R>(resource: string, id: string | null, action: string, body?: unknown): Promise<R>;
}
// mockSource (localStorage, simulated 150–400 ms latency + error injection)  ← phases A–G
// apiSource  (fetch /api/v1 with JWT)                                          ← phase H
```

**Hooks:** `useList`, `useRecord`, `useMutation`. Each returns `{ data, loading, error, refresh }`. Every screen must show **loading, empty and error states**, because the mock source can simulate all three (Settings → Developer → "Simulate slow / errors").

## 11. Bangladesh-specific foundations

| Area | Rule |
|---|---|
| Currency | `formatMoney(paisa, { digits: 'bn' or 'en' })` → `৳1,25,000.00`. Lakh/crore grouping always |
| Digits | Separate settings for UI digits and receipt digits. Phone, BIN, barcodes and tracking IDs **always ASCII** |
| Language | UI language `bn` or `en` per user. Product and customer names can be bilingual |
| Fonts | Latin: Geist Variable. Bangla: Noto Sans Bengali (to be added in phase A). CSS stack in `--font-inter` + `--font-bn` |
| Address | Division → District → Upazila/Thana → Area. Seed data from `bangladesh-geocode` (bn + en), plus a mapping table per courier |
| VAT | BIN (13 digits), VAT status, per-product VAT and SD rates, Mushak 6.3 receipts and registers (phase D/G) |
| Payments | Cash, card (manual EDC), bKash, Nagad, Rocket, Upay, Bangla QR, gateway (SSLCommerz). Every MFS payment stores a `trx_id` |
| Couriers | Steadfast, Pathao, RedX, eCourier, Paperfly (API), plus manual (Sundarban, SA Paribahan) |
| Printing | ESC/POS 58/80 mm. Bangla is printed as a raster image. WebUSB and Web Serial work only in Chromium |

Facts marked "unverified" in the research (retail VAT rate, gateway fees, courier API payloads) **must be confirmed with the provider or NBR** before phase H integration.

## 12. Security checklist (applies to every phase)

- **Tenant isolation:**
  - No secrets in the frontend bundle.
  - RLS is on every tenant table. A CI test asserts that no table is missing a policy.
  - Server-side checks never trust `tenant_id` from the client; it is always derived from the path plus membership.
- **Rate limits:** on OTP, login, the storefront checkout and the public order-tracking endpoint.
- **Uploads:** go to R2 through presigned URLs. Allowed MIME types are checked, and KYC documents sit in a private bucket.
- **PII:** customer phones are masked in the Super Admin cross-tenant views. The COD risk score shares **counts only**, never other shops' customer details.
- **Audit log** for logins, role changes, overrides, refunds, price changes, stock adjustments, voids and support access.

## 13. Coding rules

- **TypeScript strict.** No `any` in new code. Domain types live in `src/data/types.ts`.
- **Tailwind v4 utilities.** No unlayered global element rules (they override utilities). Global CSS goes only in `src/index.css`, with `@import` statements first.
- **Components:** default exports, one main component per file. Files are kept under about 600 lines (split otherwise).
- **Strings:** use double quotes when the text contains an apostrophe. All user-visible text goes through `t("key")` from phase A on.
- **Accessibility:** every interactive element is reachable by keyboard, has a visible focus ring and a label, and touch targets are ≥ 44 px on touch layouts.
- **Before every commit:** `npx tsc --noEmit -p .` and `npm run build`. Screenshots at 390, 768, 1280 and 1600 px for changed screens.
- **Package manager:** npm (`package-lock.json` is the source of truth). Remove the stale `pnpm-lock.yaml` in phase A.

## 14. Decision records

Record any architectural change as `docs/adr/NNN-title.md` with these sections: context, decision, consequences. Existing decisions:

- **ADR-001:** Cloudflare Workers + Supabase + R2 (from the original implementation plan). **Superseded by ADR-005.**
- **ADR-002:** money in paisa (bigint).
- **ADR-003:** entitlements are data-driven, using plan versions + add-ons + overrides.
- **ADR-004:** hand-written router (no react-router).
- **ADR-005 (11 Dec 2026):** backend is NestJS + PostgreSQL 18 + Prisma + Redis/BullMQ, run with Docker Compose on a Hostinger VPS behind Caddy and Cloudflare, files in R2, errors in Sentry. The admin stays a React + Vite SPA; the public storefront moves to Next.js; the first Flutter app is for shops. Tenant isolation: RLS forced on every tenant table, set per transaction. Reason: one TypeScript code base, predictable cost, full control of the database. See [phase-H](phase-H-backend-go-live.md).
- **ADR-006 (15 Dec 2026):** couriers are data, run by one generic engine, and are added in Super Admin without a release. Replaces the `CourierAdapter` class per courier. Reason: the owner must be able to add any courier while live. Limit: no XML/SOAP and no canonical-request signing. See [phase-H §11.4](phase-H-backend-go-live.md#114-couriers).
- **ADR-007 (16 Dec 2026):** shops' websites are one Next.js app (`storefront/`) without database access, and their screens live in `packages/storefront-ui` behind a small `StoreClient` interface, shared with the theme editor's preview and the browser demo. Reason: what a shop sees while editing is what its customers get, and there is one copy of every theme. See [phase-H §11.3a](phase-H-backend-go-live.md).
- **ADR-008 (16 Dec 2026):** attendance stores only what happened (clock-ins, corrections, approved leave); absences are worked out from the work rules by `@devengine/core/hr`, and a month is locked by its final payroll. Replaces the nightly `hr.attendance.close` job. Reason: nothing can be missed or written twice, and web, server and payslip always agree.
- **ADR-009 (16 Dec 2026):** billing (`modules/billing` only) runs in `TenantDb.runBilling`, one transaction with the shop's scope *and* platform mode. Reason: a payment changes the invoice, the plan, the SMS credits and the notices together, and half of that must never be saved. Limit: RLS doesn't narrow platform tables there, so every query names its `tenantId`; a test checks that nothing else uses it.
- **ADR-010 (16 Dec 2026):** a report is *facts* plus a *presenter*. The server gathers facts in SQL from the live tables, the demo gathers them in the browser, and one presenter in `packages/core/src/reports` makes the figures, so the two can't disagree (a test compares all 37). No rollup tables: on 110,000 sales every report but the three VAT registers takes under half a second for a year. Those registers show at most 62 days on the screen and any range as an export. Revisit when a shop passes about a million sales a year.
- **ADR-011 (16 Dec 2026):** a closed shop's data is deleted by one database function, `erase_shop`, which reads the list of shop tables from the catalogue, so a new table is never forgotten. The function checks that the shop is closed and that a planned deletion is due; the API lets only an owner of DevEngine plan one, 30 days ahead, and only after a copy was made. The tenant row and DevEngine's own bills stay. Messages to people (application answers, sign-in resets, deletion notices) go through an outbox table: they are written in the same transaction as the change and sent by the worker, and Super Admin shows what was really sent
- **ADR-012 (16 Dec 2026):** Super Admin has a database manager, for owners only (`database.manage`). It works through `DataDb`, a scope of its own, as the app role: row-level security stays on, so a shop's private table opens one shop at a time and no query can read every shop's at once. Rows open for 30 minutes after the owner types the password again with a reason; every table opened and every change is audited (values only when they can't be about a person). Secrets never leave the server, and `tenant_secrets` is closed. Ledgers, the books and everything the system counts are view only. The app role still may not delete business records: the one function `delete_row` does it, one row by its whole key, only in this scope, never from a ledger, and foreign keys stop a delete that would leave something pointing at nothing. There is no box for free SQL on purpose. It is not a backup: those belong to H10.
- **ADR-013 (17 Dec 2026):** other software reaches a shop through `/api/v1/open` with a key of that shop. Only the key's hash is kept; a key has scopes and never sees what goods cost. It runs the same services as the screens. Webhooks are written in the transaction of the event, signed, sent by the worker, refuse private addresses and are switched off after five messages in a row were given up.
- **ADR-014 (17 Dec 2026):** the balance of a cash, bank or wallet account is worked out, never stored: its opening balance, what the shop's own ledgers say (`moneyFacts`), and `account_entries` for what no other ledger knows.
