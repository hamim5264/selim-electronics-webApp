# Phase H: Backend, integrations and go-live

> Depends on: phases A to G (a feature-complete UI on the mock data layer).
> Read first: all of [00-architecture.md](00-architecture.md), plus the "Backend design" section of every phase file. Those sections hold the tables, endpoints and jobs; this file covers **how to build, connect, test and launch** them.

## 1. Goal and outcome

Replace the mock data source with the real API, one module at a time, without breaking the UI. At the end:
- real shops can sign up, be approved, pay, sell, ship and get paid;
- tenant isolation is enforced by the API **and** by Postgres RLS;
- money paths are idempotent and audited;
- monitoring and backups are in place.

## 2. Infrastructure

| Piece | Service | Notes |
|---|---|---|
| Frontend | Cloudflare Pages (or Workers static assets) | `npm run build` → `dist/`. SPA fallback to `index.html`. GitHub Pages today; move to Cloudflare before launch (custom domains, edge) |
| API | Cloudflare Worker `api` (TypeScript, **Hono**) | Routes `/api/v1/*`. `wrangler.toml` per environment |
| Jobs | Cloudflare Queues + Cron Triggers | Queues: `webhooks`, `notifications`, `exports`, `courier`, `billing` |
| DB | Supabase Postgres (Singapore region `ap-southeast-1`, closest to Bangladesh) | Connect via Supabase pooler (transaction mode) or Hyperdrive |
| Auth | Supabase Auth | Phone OTP needs an SMS provider hook (use the BD SMS aggregator through a Supabase "send SMS" hook) |
| Files | Cloudflare R2 | Buckets: `public-media` (product images, logos), `private-docs` (KYC, exports). Presigned PUT/GET |
| Cache/KV | Workers KV | Domain → tenant map, public catalogue snapshots, rate-limit counters (or Durable Objects for strict limits) |
| Email | Resend / Amazon SES | Transactional only |
| Push | FCM web push | Later |
| Monitoring | Sentry (frontend + Worker), Cloudflare analytics, Supabase logs; uptime checks (Better Stack / UptimeRobot) | Public status page (a promise from the plan) |
| Secrets | `wrangler secret` per environment; tenant secrets envelope-encrypted in the `secrets` table | Never in git, never in the frontend |

**Environments:**

| Env | Frontend | API | DB | Notes |
|---|---|---|---|---|
| `dev` | Local Vite | `wrangler dev` | Supabase local (`supabase start`) | Seeded with the demo tenants |
| `staging` | Preview domain | Worker | Staging project | All gateways and couriers in **sandbox** |
| `prod` | Production domain | Worker | Prod project | Point-in-time recovery on; daily logical backup to R2 |

## 3. Repository additions

```
api/
  src/index.ts                Hono app, middleware chain
  src/middleware/             auth.ts tenant.ts entitlements.ts rateLimit.ts idempotency.ts errors.ts audit.ts
  src/routes/                 platform/* merchant/* store/* hooks/*   (mirrors phase docs)
  src/services/               one per domain: sales.ts orders.ts khata.ts billing.ts …  (business logic, no HTTP)
  src/adapters/               payments/{sslcommerz,bkash,nagad}.ts couriers/{steadfast,pathao,redx,ecourier,paperfly}.ts sms/*.ts
  src/jobs/                   cron + queue consumers
  src/shared/                 ← entitlement resolver + posMath + promotions engine copied/shared from src/ (single source)
  wrangler.toml
supabase/
  migrations/NNNN_*.sql       one migration per phase area (see §4)
  seed.sql                    demo tenants for dev/staging
  tests/                      pgTAP tests for RLS and RPCs
.github/workflows/            ci.yml (typecheck, vitest, build, pgTAP, deploy staging), deploy-prod.yml (manual)
```

**Share logic, don't duplicate it.** Turn `src/entitlements/resolver.ts`, `src/merchant/pos/posMath.ts` and `src/merchant/promotions/engine.ts` into a workspace package (`packages/core`) that both the SPA and the Worker import. The UI preview and the server result must never disagree.

## 4. Build order (connect modules one by one)

Each step follows this pattern:
1. Write the migration and RLS.
2. Add pgTAP tests.
3. Build the service and routes.
4. Add the `apiSource` implementation for the resource.
5. Switch that resource from mock to API behind the env flag `VITE_DATA_SOURCE=api`.
6. Run end-to-end tests.
7. Deploy to staging.

| Step | Area | Migrations / work | Exit criteria |
|---|---|---|---|
| H1 | Core platform | tenants, branches, registers, members, roles, user_prefs, platform_members, audit_log, features, plans, plan_versions, addons, tenant_addons, tenant_overrides, subscriptions, subscription_events | Sign-up → application → approve → tenant created with a trial; `/t/:slug/context` returns entitlements; RLS tests pass |
| H2 | Catalogue and stock | categories … stock_movements, serials, batches, triggers, `doc_sequences` | Products CRUD, GRN, transfers, counts; stock = Σ movements test |
| H3 | Sales | sales, lines, payments, returns, `rpc_complete_sale`, `rpc_return_sale` | Concurrency test: 50 parallel sales of the last 10 units → exactly 10 succeed; idempotent retry returns the same sale |
| H4 | Money | customers, khata, suppliers, promotions, gift cards, loyalty, sessions, cash, expenses, vat_settings | Khata balance view; Z-report numbers match fixtures |
| H5 | Reports and VAT | aggregates, report RPCs, export jobs | Reports match hand-calculated fixtures; Mushak exports reviewed by an accountant |
| H6 | Orders and delivery | orders, shipments, zones, geo, courier map, risk stats, webhook_events | Sandbox booking with ≥ 2 couriers; webhook → status; payout match |
| H7 | Storefront | storefronts, theme_versions, pages, domains, store_customers, otp, payment_sessions | Public catalogue cached; checkout COD + SSLCommerz sandbox; OTP rate limits |
| H8 | Billing (SaaS) | platform invoices, payments, coupons, renewal/dunning jobs | Full lifecycle in staging with the mock clock: trial → past_due → restricted → paid → active |
| H9 | Settings, SMS, notifications, search, exports | tenant_settings, secrets, sms tables, notifications, search indexes | SMS via a real provider in staging (test numbers) |
| H10 | Hardening | Rate limits, audit coverage, load test, backups, runbooks | §7 launch checklist green |

## 5. Request pipeline (Worker middleware order)

```
errors → requestId/logging → CORS (allow app + store origins) → rateLimit (per IP / per user / per tenant)
→ auth (verify Supabase JWT via JWKS; public store routes skip) → tenant (slug or host → tenant row; membership check;
  platform routes: platform_members check) → entitlements (route declares required feature/limit; 403 feature_locked / limit_reached)
→ lifecycle (writes blocked in read_only) → permission (role check: route declares permission key)
→ idempotency (for POST with Idempotency-Key: store key+hash+response in `idempotency_keys` for 24h; replay on duplicate)
→ handler → service (DB transaction / RPC) → audit (for routes flagged auditable) → response
```

**Route declaration example:**

```ts
route.post("/t/:slug/sales",
  requires({ feature: "pos.core", permission: "sales.create", write: true, idempotent: true, audit: "sale.create" }),
  async (c) => c.json(await sales.complete(c.var.ctx, await c.req.json())));
```

## 6. Integrations

All of these must be verified with the provider before go-live; the research marked many details **unverified**.

### 6.1 Payments for shop orders (each shop's own gateway account)

- **SSLCommerz (v4):**
  1. `init`: create a session with `tran_id = payment_session.id` and the success, fail, cancel and IPN URLs.
  2. On IPN, **always** call the Validation API with `val_id`.
  3. Check that the amount, currency and `tran_id` match.
  4. `risk_level=1` → order `on_hold` for review.
  5. Store the raw payload.
- **bKash Tokenized Checkout:** grant token → create → execute → query. Use agreement mode for SaaS auto-renew, but only with merchant consent. Tokens are cached in KV until they expire.
- **Nagad:** checkout API (signature with RSA keys stored as tenant secrets).
- **Manual MFS** (no API): a TrxID text field with duplicate detection only. This is the default for small shops.

### 6.2 Payments for SaaS billing (the platform's own account)

The platform's own SSLCommerz and bKash merchant accounts. Invoices → pay link → webhook → `platform_payments` → `subscriptions` update.

### 6.3 Couriers

- **Adapters:** implement the phase E `CourierAdapter` interface per courier.
- **Credentials:** stored as tenant secrets.
- **Webhook URLs:** per tenant, using a random `tenantToken` (no tenant id in the URL).
- **Polling fallback:** the `courier.poll` job.

### 6.4 SMS

- **Provider:** one BD aggregator to start (non-masking for OTP and transactional; masking when a shop registers a sender ID).
- **Billing:** credits are debited in `sms_credit_ledger` **before** sending and refunded on failure.

### 6.5 Address data

- Load `geo_areas` from `nuhil/bangladesh-geocode` (MIT, keep attribution).
- Build `courier_area_map` from each courier's area API and review the mismatches by hand.

## 7. Security, testing and launch checklist

**Security:**
- [ ] RLS enabled on every tenant table (a CI query fails the build if `relrowsecurity = false` on any table with a `tenant_id` column).
- [ ] pgTAP: user A of tenant X cannot select, insert or update any row of tenant Y (for every table).
- [ ] The service role key exists only in the Worker. The frontend uses only the anon key + JWT.
- [ ] Rate limits on:
  - OTP send: 1 per 60 s and 5 per hour per phone, plus a per-IP cap;
  - login;
  - checkout;
  - tracking;
  - statement links.
- [ ] Webhooks: signature or validation call, dedupe, replay-safe.
- [ ] Uploads: MIME and size checks; KYC in a private bucket; image re-encoding for public media.
- [ ] Super Admin 2FA enforced; support sessions time-boxed and audited.
- [ ] Dependency audit (`npm audit`) in CI; Content Security Policy for app and store.
- [ ] PII: phone hashing for network risk; data export and deletion flow for a closed shop.

**Testing:**
- [ ] Unit tests (Vitest): resolver, posMath, promotions engine, smart paste, delivery charge, proration.
- [ ] Integration (Worker + local Supabase): each service's happy path and its failure paths.
- [ ] End-to-end tests (Playwright) at phone and desktop sizes:
  - sign-up → approve → onboarding → POS sale → return;
  - storefront COD order → courier booking (sandbox) → delivered webhook → COD payout;
  - khata credit sale → reminder → pay link;
  - plan downgrade blocked by usage;
  - restricted mode.
- [ ] Load test (k6):
  - POS sale endpoint, 100 RPS sustained per region with p95 < 400 ms;
  - storefront catalogue served at the edge with p95 < 150 ms.
- [ ] Accountant review of the Mushak 6.3 receipt and the registers using real sample data.

**Operations:**
- [ ] Backups: Supabase PITR plus a nightly `pg_dump` to R2 (encrypted), with a restore drill done once.
- [ ] Monitoring: Sentry alerts, queue depth alerts, webhook failure rate, payment validation failures, and a public status page.
- [ ] Runbooks in `docs/runbooks/`: gateway outage, courier outage, SMS outage, stuck job, data restore, tenant data export, security incident.
- [ ] Legal pages: terms (including the network risk data clause), privacy, refund policy. Review by a lawyer.

**Launch plan:**
1. **Private beta:** 5–10 friendly shops (including Selim Electronics), on the Growth plan free for 3 months. Weekly feedback call, no sales calls.
2. **Public launch:** Lite is free. Paid plans open, and a referral coupon is created in Super Admin.
3. **Data migration helper:** a CSV import from Hishabee/TallyKhata exports (products and customer dues), so shops can switch easily.

## 8. Data migration from the prototype

The mock `localStorage` data is demo-only and is **not** migrated. Real shops start fresh through sign-up and import. Keep the mock source for demos and the landing page tour (`VITE_DATA_SOURCE=mock`).

## 9. Team and handover notes

- **Suggested team:**
  - 1 full-stack lead (Worker + Postgres);
  - 1 frontend developer (phases A–G polish, storefront performance);
  - part-time QA;
  - an accountant consultant for VAT.
- **Weekly:** merge only through PRs with CI green. Update the phase doc and `00-architecture.md` with any decision (ADR).
- **When something isn't covered here:**
  1. Follow the patterns in the closest phase document.
  2. Write an ADR.
  3. Keep the golden rules in `README.md`.
