# Backend memory (handoff log)

The working memory of the backend: where things stand, what was decided and why, what bit us, and what happened in each session. **Read "Now" first. Update this file at the end of every session** (AGENTS.md §1).

---

## Now

- **Current step:** H0 to H9, H9b (market features, new plans) and H9c (websites by kind of business) are built and tested locally. Next is **H10** (deploy), which needs the owner's accounts and servers. ◐ stays on H5 (real courier accounts), H6 (staging, SSLCommerz sandbox), H7 (a real SMS), H8 (DevEngine's SSLCommerz store, staging) and H9 (a VAT professional's review, `docs/vat-review`).
- **State:** 1,594 backend + 472 web and core tests pass; RLS check green; dev database migrated (27 migrations). Super Admin is complete except what needs outside accounts (payment gateway, couriers, SMS, email, domain, server). Web API mode: `npm run dev:connected` (8444); shops' websites: `npm run dev:store` (3001).
- **Uncommitted:** nothing. H2 to H9c, Super Admin and the documents were pushed on 17 Dec 2026 to `backend-frontend`, and the backend part to `backend-only`.
- **Next task:** H10 part A, when the owner has a domain and a server.  The owner's plain-language list is `remaining-development.md` in the root: keep it in step with H10.
- **In API mode today:** the whole shop admin; online store and shops' websites; all of Super Admin; DevEngine's landing page; invitation links.
- **Owner's rules:** build and test everything locally first (servers only in H10). **No dummy data on a feature once it is on the API**: connected screens show only server data, unconnected ones say "not connected yet".
- **Git:** three branches: `main` = everything since 17 Dec 2026, when the owner asked for it (a copy of `backend-frontend`; every push deploys the demo to Pages). Push to `main` only when the owner asks; **`backend-frontend`** = web + backend together (work here); `backend-only` = backend, packages, infra, docs. Both new branches pushed 11 Dec 2026; CI green on both (first CI run). Backend changes made on `backend-frontend` must be copied to `backend-only` too when the owner asks for a push. Commit/push only when the owner asks.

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
| 17 Dec 2026 | **Every plan with a website can use its designs**, change words and pictures and hide sections; adding, moving and removing sections needs `storefront.builder` (`keepsDesign`) | Before, the basic templates couldn't be used on the cheapest plan with a website |
| 17 Dec 2026 | **Template facts start empty** and the website leaves empty sections out; examples show only in the editor's preview, labelled | A design must never say something untrue for a shop |
| 17 Dec 2026 | **Heading fonts** (pinned, OFL): `@fontsource-variable/fraunces` 5.3.2, `bricolage-grotesque` 5.3.2, `sora` 5.3.1, `@fontsource/tiro-bangla` 5.3.1 | Served by us, loaded only by designs that use them |
| 17 Dec 2026 | **Plans are Tong, Haat, Gonj, Bondor, Sodagor** (৳0, 499, 999, 1,999, 5,000 a month; ten months for a year). The ids stay `plan_lite` … `plan_enterprise`. Text that names a plan uses `planName(feature, bn)` | The owner wanted names nobody else uses; they are places of trade, small to big. Never write a plan's name in code: Super Admin can change it |
| 17 Dec 2026 | **The open API** (ADR-013): keys of a shop under `/api/v1/open`, webhooks written in the transaction of what happened | Fields may be added, never renamed or removed |
| 17 Dec 2026 | **Account balances are never stored** (ADR-014): opening balance + `moneyFacts()` + `account_entries` | One source for cash flow and balances. New money in or out must be added to `reports/money-facts.ts` |
| 17 Dec 2026 | **New web dependency `fflate` 0.8.4** (MIT), for reading and writing .xlsx; loaded only when needed | Small, and already in the lockfile through jspdf |
| 16 Dec 2026 | **The platform's name is data.** Code keeps writing "DevEngine"; `brandText()` (`packages/core/src/platform/brand.ts`) swaps in the name from Settings → Branding. Backend: `brandName()`/`brandShort()`/`brandText()` (`common/brand.ts`, read again each minute by `db/brand-name.ts`). Web: `say()` and `useBrand()` (`src/brand.ts`); `tr()`/`t()` do it by themselves | One place to rename, and no key for every sentence. A text that skips these shows the old name |
| 16 Dec 2026 | **Pictures are public files** under `/api/v1/media/<shop id, people or platform>/img/…`, made again by us (`modules/files/pictures.ts`: size, no EXIF) | The owner wants them visible to everybody. The address can't be guessed but needs no sign-in: nothing private may go there |
| 16 Dec 2026 | **POS hardware is set up per device**, in the browser's own storage (`src/hardware/device.ts`), not in the shop's settings. Settings → Printers only says what a counter starts with | A USB printer belongs to one computer, and the browser's permission for it does too |
| 16 Dec 2026 | **New web dependency `@zxing/library` 0.23.0** (Apache-2.0), loaded only when the camera opens in a browser without `BarcodeDetector` (iPhone, Windows) | Pure JavaScript and no download from another site. It is in maintenance mode: if it breaks, replace `greyReader()` in `src/hardware/camera.ts` |
| 16 Dec 2026 | **Problems are kept in our own table** (`platform_problems`), one row per problem with a count, next to Sentry | The owner sees them in Super Admin without another account. Call `noteProblem()` (`common/errors/problems.ts`) wherever a failure is caught and only logged; it cleans the text and never throws |
| 16 Dec 2026 | **Database manager in Super Admin** (ADR-012): `DataDb` scope + `delete_row()`; rules for each table in `modules/database/table-rules.ts` | The owner asked for something like Django's admin. A new table shows up by itself; give it a rule there if its rows are money, counted or written by the system only, and check that a new secret column's name matches `isSecret` |
| 16 Dec 2026 | **`shop_activity` holds counts only** (days worked, sales in 7 days, set-up steps), filled hourly by a job; the health score comes from it, after a shop's first 7 days | Super Admin sees how a shop is doing without reading its sales; a day-old shop isn't "critical" |
| 16 Dec 2026 | Deleting a shop's data: closed + a copy made + owner of DevEngine + 30 days' wait (ADR-011) | It can't be undone |
| 16 Dec 2026 | DevEngine can't set a shop person's password. A reset makes the old one useless; the person chooses a new one with a code to their own phone or email | Staff must never know a shop's password |
| 16 Dec 2026 | Applicants' papers are opened only through the API, and each opening is an audit line | Trade licences and NIDs are personal |
| 16 Dec 2026 | `platform_sessions` is open to the platform scope (`PlatformDb`), never to shop requests; the API returns only a person's own sessions | "My account" needs the list, and disabling or resetting a teammate ends their sessions |
| 16 Dec 2026 | Reports: facts + presenter, live SQL, no rollups (ADR-010). VAT rules are data in `packages/core/src/vat.ts` with their section of the law | One set of figures for demo and server; measured fast enough; a new Finance Act is one file |
| 16 Dec 2026 | **Billing runs in one transaction with the shop's scope and platform mode** (`runBilling`, ADR-009) | A payment, the plan, SMS credits and notices are saved together or not at all |
| 16 Dec 2026 | No separate bKash integration for DevEngine's billing: SSLCommerz carries it | One gateway to keep working |
| 16 Dec 2026 | Auto-renew only spends credit, never a card or bKash | Charging by itself needs a bKash agreement and the customer's approval each time |
| 16 Dec 2026 | "I have paid" holds a lock for 3 days, and one lifecycle move per run counted from the last move | Nobody loses the shop while we look for the money, or because the worker was away |
| 16 Dec 2026 | No price for use above a plan's limits | The design names none; such plans only warn |
| 16 Dec 2026 | **Absences and locks are worked out, not written by a nightly job**; a final payroll locks its month (ADR-008) | No job that can be missed or run twice, and a correction is right at once |
| 16 Dec 2026 | Work rules and printers are sections of `tenant_settings` | Same versioning and audit as the other settings |
| 16 Dec 2026 | An invitation is a link with a one-time secret (hash stored); the person proves the number with an SMS code, or with the password of their account | A forwarded link alone must not open a shop |
| 16 Dec 2026 | Nobody but the owner can give rights they don't have, and nobody changes their own role, salary, attendance or leave | Otherwise "manage staff" would be the same as "owner" |
| 16 Dec 2026 | Whether an SMS arrived is asked for every 15 min instead of through webhooks | Same for both providers, no public address needed |
| 16 Dec 2026 | SMS: credits are taken before sending and given back when it fails; the month's allowance goes first | The shop never pays for what wasn't sent |
| 16 Dec 2026 | SMS (SSL Wireless, Alpha SMS), email (Resend) and push (FCM) are called with `fetch`, no SDKs | A few requests each; no new dependency |
| 16 Dec 2026 | **Shops' websites are one Next.js app without database access**; their screens are in `packages/storefront-ui` (ADR-007) | One copy of every theme for the website, the editor's preview and the demo |
| 16 Dec 2026 | **next 16.5.1** and **@tailwindcss/postcss 4.3.5** (storefront only) | Server-rendered pages, as designed; Tailwind's plugin for Next |
| 16 Dec 2026 | `/api/v1/*` is forwarded in `storefront/src/proxy.ts`, not with `rewrites` | Rewrites are fixed at build time, so one build couldn't serve staging and production |
| 16 Dec 2026 | A checkout has no Idempotency-Key: the order's id is made in the browser and is the key | Works for guests, and a second press finds the same order |
| 16 Dec 2026 | The browser's return from the gateway also asks the Validation API | The IPN may be late or never reach us; the customer sees the truth at once |
| 16 Dec 2026 | Money that comes too late is tagged `refund_due`, never sent back by us | It is in the shop's gateway account, not ours |
| 16 Dec 2026 | A shop keeps a live design its plan no longer has, until it publishes another | A downgrade must not break a live website |
| 15 Dec 2026 | **Couriers are data** (`couriers`, `courier_versions`) run by one engine, edited in Super Admin (ADR-006) | The owner must be able to add any courier while live, without a release |
| 15 Dec 2026 | A booking without a clear answer is *unsure*, returned as 200 with `order.booking`, and blocks booking again until the shop says what it found | A second parcel costs money; an error page would hide that the first may exist |
| 15 Dec 2026 | Courier webhooks are processed on arrival (sweep every 5 min for failures), not through a queue | Updates show at once, one moving part less; the raw event is stored first, so nothing is lost |
| 15 Dec 2026 | Areas are picked by name or as the shop chose last time (`courier_area_choices`, per shop); no platform-wide area map, no `geo_areas` table | Works for a courier nobody mapped by hand; one shop's mistake stays in that shop |
| 15 Dec 2026 | Live updates are SSE read with `fetch` (Authorization header), ended by the server after 10 min | `EventSource` can't send the token, and a token in the URL ends up in logs |
| 15 Dec 2026 | The shared COD risk keeps counts under a keyed hash of the phone (`PHONE_HASH_PEPPER`), which must never change | Phone numbers can be guessed from a plain hash |
| 15 Dec 2026 | Supplier payments are rows of `supplier_entries`, coupons are promotions with a code, loyalty and khata settings are sections of `tenant_settings` (no extra tables) | One place for each amount and one set of rules |
| 15 Dec 2026 | Ledger rows are never updated; a reversal points back with a unique `reverses` | Append-only for real, and nothing can be reversed twice |
| 15 Dec 2026 | Lock order of a sale: sale → session → stock → limited offers → customer balances → gift cards → document number | One order everywhere, so tills can't deadlock |
| 15 Dec 2026 | Khata may be sold offline (flagged `credit_limit` when over); gift cards and points may not | Another till may have spent the card; a due can still be collected |
| 15 Dec 2026 | WhatsApp reminders are never sent by the server (click-to-chat) | No WhatsApp Business account; the shop's own number is free |
| 15 Dec 2026 | **dexie 4.4** (web) and **fake-indexeddb 6.2** (tests only) | IndexedDB for the till's cache and outbox, as in the design; the fake lets the outbox be tested in Vitest |
| 15 Dec 2026 | A sale made offline is always accepted, and flagged when stock, price, approval, serial or session no longer fit | The goods have left the shop: refusing would only hide it |
| 15 Dec 2026 | Receipt numbers sold offline (`R1-0007`) are counted on the device, raised to the server's last number at every bootstrap | No server to ask offline; a new or cleared browser goes on instead of starting at 1 |
| 15 Dec 2026 | An approval is a row (`approvals`): one PIN, one permission, one use, short life | The server can check it; the browser never decides who may approve |
| 15 Dec 2026 | Settings live in `tenant_settings`, one versioned row per section; saving needs the version (`If-Match`) | Two people editing can't overwrite each other. Replaces `vat_settings` |
| 15 Dec 2026 | A registered till may renew with an expired access token (`till/renew`), its device token still counts | A till that was offline for hours must be able to send its sales |
| 15 Dec 2026 | A small own service worker (`public/sw.js`), production build only; it never keeps anything under `/api` | Only job: reopen the app after a reload without a connection. No plugin needed |
| 15 Dec 2026 | Product search is plain `LIKE` on a normalised column, no `tsvector`/`pg_trgm` index | Under RLS Postgres won't use those indexes for `LIKE` (not leakproof). Measured about 4 ms per search with 5 shops × 20,000 products |
| 15 Dec 2026 | Stock goes below zero only when the shop allows it (Settings → Selling rules) or through an offline sale | Same rule as the prototype; serial and batch items always need stock |
| 15 Dec 2026 | Photos go through a storage interface that writes to `FILES_DIR`; the original is deleted after the three WebP sizes are made | No R2 account yet; H10 adds the R2 adapter. Less storage, and no camera data kept |
| 15 Dec 2026 | **sharp 0.35** (image sizes) and **express 5** as direct dependencies | sharp is the standard, fast image library; express was already there through Nest, the upload route needs its raw body parser |
| 15 Dec 2026 | Batches sell until the end of their expiry day in Dhaka | That is how the date on the pack is read |
| 15 Dec 2026 | How a product is tracked (quantity, serial, batch) is fixed once it has stock history | Old movements would no longer add up |
| 15 Dec 2026 | CSV import takes money in paisa like every other endpoint; the web converts | It took taka at first, a 100× trap |
| 15 Dec 2026 | Costs are left out by the API for roles that may not see them; the web hides the columns too | A cashier must not find buying prices in the network tab |
| 15 Dec 2026 | Reading purchases needs no plan feature, and a sent transfer can be received after a downgrade | A shop never loses sight of its own records or goods on the road |
| 15 Dec 2026 | One web switch, `catalogue`, for products, stock and purchases | They share data; half of it in the browser would disagree with the server |
| 15 Dec 2026 | Units and price lists can be deleted (units only when unused); other records are archived | No history points at them |
| 15 Dec 2026 | Lists are capped (500 adjustments and transfers, 200 counts, 1000 orders and receipts) | Simple for now; page them when a shop gets there |
| 15 Dec 2026 | `support_tickets` and `support_messages` are platform-managed shop tables | Support staff answer them; internal notes are hidden from the shop by an RLS policy |
| 15 Dec 2026 | Someone who works in some branches never gets "All branches" | The other branches would show as zero stock |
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

- **Prisma runs the statements of a migration one by one.** `select set_config('app.platform', 'on', true)` on its own line is gone at the next statement, and an `update` then changes no rows without an error. Put both in one `do $do$ begin … end $do$;` block, and try every data migration on a copy of a database that has rows.
- Code that saves a product's barcode calls `lockBarcodes` first, before it locks the product.
- A new audit action needs a sentence in `packages/core/src/activityWords.ts`, or the shop's activity log shows the raw word.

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
- **The owner's permission list is `["*"]`,** not a list of names. Use `permissionsOf(ctx)` in the web (`data/shop/connected.ts`); a plain `includes("products.view")` says no to the owner.
- **The Super Admin IP allowlist needs the right trust-proxy setting** behind Caddy and Cloudflare, or it checks the proxy's address. Test it in H10 before switching it on.
- **Fast browser tests hit the throttle** (600 requests a minute per IP; a full page load is about 15). Start the test API with `THROTTLE_PER_MIN=0`.
- **`useConfirm` renders `role="alertdialog"`,** side sheets `role="dialog"`.
- **After an `await`, don't use `setTimeout(…, 0)` to wait for a render.** React may render later than the timer. Set a state flag and act in an effect (see `payNext` in `PosScreen.tsx`).
- **Check demo mode (no `VITE_API_MODULES`) in a browser after shell changes.** Typecheck and tests don't notice a session hook without its provider; use `useShopSessionIfAny` in parts both modes show.
- **`caches.match` respects `Vary`.** With `Vary: Origin` a script tag misses a file cached by a plain fetch: pass `ignoreVary`.
- **The language a person picks is saved on the server,** so a browser test that switches to Bangla changes the next run too.
- **`reloadShop` fails as a whole when one part fails.** Refresh the stock in its own call when it must come back whatever happens (see `outbox.ts`).
- **`POST /customers` and `POST /suppliers` need an `Idempotency-Key`** like every other create that can carry an opening balance.
- **Sale ids come from the till and aren't in time order.** Sort sales by `sold_at` or `created_at`, not by id.
- **The phone layout's language button shows "বাং" or "EN",** not the full name: browser tests must click that.
- **Orders are made in the browser too:** their ids are in no time order. Page with `common/cursor.ts` (time, then id).
- **The worker has its own module list** (`worker.module.ts`). A service a job needs must be reachable without the API's modules; `test/worker.spec.ts` starts it. Only one Nest app per test file: nestjs-cls keeps a singleton, and a second app closing breaks the first.
- **A test that damages a shop on purpose must repair it,** and `verifyLedgers()` should be checked for the own shop only: all files share one database.
- **`<Icon>` shows an info sign for a name it doesn't know.** Check `ui/Icon.tsx` before using a new one.
- **To try couriers without an account,** start the API with `COURIER_ALLOW_LOCAL=true` and point a definition at a small local server (`test/setup/courier.ts` is one).
- **Web app conventions still apply** when shared code changes: the web tests (`npm test` at the root, 274 tests now) must stay green.
- Tests share one database and the order of the files changes. A check over a whole table must leave out rows it found at the start (see `before` in `test/billing.spec.ts`). To look for such trouble: `npx vitest run --sequence.shuffle.files --sequence.seed=7`.

---
- **Next: a route named `sitemap.xml` in a dynamic segment is drawn at build time.** Ours is `site-map`, `force-dynamic`, and the proxy maps `/sitemap.xml` to it.
- **Next: dynamic pages are cached only with `generateStaticParams`** (an empty list is enough). A page that reads `searchParams` can't be cached: the product list is its own catch-all route.
- **Next edits `storefront/tsconfig.json` by itself** when it starts. That change belongs in Git.
- **A new field in `PlatformState` needs `toDb()`** (`src/workspace/connected/platformState.ts`), or Super Admin screens silently see nothing.

- **`tenant_usage` holds the plan's counters.** Changing `tenant_members` or `branches` by SQL leaves them wrong; go through the API.
- **A 429 or 5xx says nothing about who is signed in.** The web keeps the person and tries again (`isBusy` in `src/api/client.ts`); only a 401 signs out.
- **Live events go to every `useLive` listener.** Check `e.type` before using `e.id`: an HR event's id is a member, not an order.

## Session log

### 17 Dec 2026 · Claude (Opus) · Test data for one local shop, one coupon fix
- The owner's local test shop was filled with six weeks of trade through the app's own API. The data is only in the local database, nothing in code.
- Fixed: a website coupon with a per-customer limit refused every new buyer with "Choose the customer first". Now only the till needs a customer; the order checks the limit by phone number. A refused coupon at checkout now gives its own reason, not "total changed" (`packages/core/src/promotions.ts`, `orders/pricing.ts`).
- Verified: storefront, growth, orders and money-sales specs (90), core money test (10), backend typecheck and build. Full suites not re-run.
- Open idea: cash from parcels of a "by hand" courier is not in the COD waiting list; it reaches the accounts only through a payout import.

### 16 Dec 2026 · Claude (Opus) · Pictures, branding, POS devices
- Migration `20261225090000_pictures` (`avatar_key` on users, platform_users, store_customers; `logo_key`, `favicon_key` on tenants). Routes: `PUT/DELETE me/avatar`, `platform/auth/account/avatar`, `store/:slug/account/avatar`, `platform/branding/:picture`; `GET /site` has `brand`. The shop's logo and favicon are saved with Settings → Business and published by `shop-settings/shop-brand.ts`.
- Web: My profile, photo on the team account, Super Admin → Settings → Branding, the shop's logo and tab icon, POS devices (`src/merchant/devices`), one print host for everything (`src/merchant/print.tsx`). The storefront shows the logo, icon, sharing picture and customers' photos.
- Verified: backend 1,191 and web 356 tests, typechecks, RLS check, builds; Chrome at 390, 820 and 1280 px on a throwaway database (dropped). Printing was checked with a **simulated** USB printer: the bytes were turned back into a picture (80 mm, 58 mm, text only, label, drawer, busy printer).
- Later that day: logos saved before they had a public copy stayed invisible in Super Admin until the nightly job. Now `brand.publish` (ShopJobs) runs at every start as well. `ShopPicture` (workspace/sections/shopParts.tsx) draws the shop's icon or whole logo in shops, Shop 360, search, invoices, payments, claims and support. On macOS another program can take port 3000 on IPv6 beside a running API; after the API's next restart it can't get the port back.
- Not verified: any real printer, drawer, scanner or Android POS; the RawBT link (format taken from its developer's demo app, its website was unreachable); Bluetooth and serial printing; the camera on a real phone.
- Not covered: network (LAN) printers and live weighing scales; the browser can't reach them without a helper program.

Newest first. One entry per working session: date, who, what changed, what was verified, what's next.

### 17 Dec 2026 · Claude (Opus) · Design previews, customer apps, adverts
- Super Admin → Store designs: **Preview** on every theme and template (`DesignPreview.tsx`, example shop in `designExamples.ts`). The iframe is shared with the theme editor: `src/storefront/StoreFrame.tsx`. The open preview is a step in the browser's history, so Back closes it.
- Website content: `customerApps` and `ads` in `SiteContentSchema` (no migration: it is one settings row). `GET /site` sends only what is on and, for adverts, runs today in Dhaka. Pictures: `PUT /platform/site-pictures/:kind` (`content.edit`); files nothing uses any more go when the content is saved. `src/marketing/Showcase.tsx` draws them on the page and in the editor. The old single `app.playUrl/appleUrl` is gone; `app.message` stays.
- **A new field in a settings section needs `.default(...)`**, or `readSettings` falls back to the defaults and what the owner saved is lost.
- Verified: all tests, typechecks, RLS check, builds; Chrome at 390, 820 and 1280 px, with a real upload and all 26 template previews.
- Not covered: a picture uploaded but never saved stays in storage.

### 17 Dec 2026 · Claude (Opus) · H9c websites by kind of business
- 18 themes, 18 templates, 18 palettes, 11 sections, 16 drawings, messages from the website (27th migration `store_enquiries`). Rules, how to add a design and what was verified: [H9c](docs/phases/H9c-business-designs.md).
- Next: H10, when the owner has a domain and a server.

### 17 Dec 2026 · Claude (Opus) · H9b market features and new plans
- Seven parts built side by side and merged; list, open points and what was verified are in [H9b](docs/phases/H9b-market-features.md).
- Not verified: anything that needs an outside account, and real hardware.
- Next: H10.

### 16 Dec 2026 · Claude (Opus) · Super Admin → Database
- Migration `20261224090000_database_manager` (`platform_database_days`, `delete_row`), `db/data-db.ts`, `db/database-days.ts` (hourly job `database.size`), `modules/database`, contract `database.ts`, web `workspace/database/`, `test/database.spec.ts` (19). Also: View website button, live mark and filter in Shops.
- Verified: backend 1,183, web and core 331, typechecks, web build, RLS check, Chrome walk at 390, 768, 1280 and 1600 px on a throwaway database (dropped).
- Then **Map of all connections** (`/workspace/database/map`, `SchemaMap.tsx` + `mapLayout.ts`): every table and foreign key as a moving map or a tree. Web only; it reads `GET /platform/database`. New tables and links show up by themselves. Web and core 336, typecheck, build, Chrome walk at 390, 768 and 1440 px.
- Not verified: speed on a big database. Reads stop after 12 s and ask for a filter; the whole-database ZIP is put together in memory.
- Found: the shop's banner during support says every screen is in "your activity log", but a shop has no page with that log (only each person's own, under Staff).

### 16 Dec 2026 · Claude (Opus) · Settings → Problems
- Built (migration `20261223090000_problems`): server errors (5xx), failed jobs, SMS and email that couldn't be sent, payments that don't match, and crashed screens in one list; mark as fixed, opens again when it returns; badge, bell and Overview; a warning when the background jobs stop; a crash page (`src/ui/CrashGuard.tsx`) instead of a blank one.
- Not covered: errors inside the shops' websites (`storefront/`), and a server that is completely down (nothing is there to write it; an outside uptime check belongs to H10).
- Verified: `test/problems.spec.ts` (9) and a Chrome run with a table renamed on purpose.
- Next: H10.

### 16 Dec 2026 · Claude (Opus) · Super Admin completed
- Built (migration `20261222090000_super_admin`): applicants' papers, messages both ways, sign-up rules; My account (password, new authenticator, sessions), reset links for teammates; Shop 360 Staff, Notes, Activity, Data; health and last active; notice to the shop when a ticket is answered; the whole audit log with filters and export; copy and deletion of a closed shop; Settings: Sign-ups, Getting paid, SMS & email, Templates for people, Support replies, System.
- Bitten by: a document-wide click listener in `src/App.tsx` took over every "Forgot password?" button (now prototype only); `index.css` turned `text-red-900` pale grey in the whole app, so warnings were unreadable.
- Verified: both test suites, RLS check, web build, and a Chrome walk on a throwaway database (desktop and 390 px): apply → papers → ask → answer → approve → ticket → reset → close → copy → plan and cancel deletion; a `support` role; demo mode.
- Not verified: real SMS and email (no accounts); the deletion itself only in `test/super-admin.spec.ts`, not through the browser.
- Next: H10.

### 16 Dec 2026 · Claude (Opus) · H9 reports and VAT
- Built: 37 reports, finance, VAT centre, debit notes, supplier VAT invoices, turnover monitor, Mushak prints, CSV/PDF exports; nothing in the shop admin says "not connected yet" any more.
- Bitten by: addresses of a customer load only on their own page, so the tax invoice fetches them; `sr-only` inside a scrolling table made the whole page wide on a phone (the scroller needs `relative`); returns joined by `sale_id` alone were slow (use `return_id` too).
- Verified and not verified: see H9 → Notes.
- Next: H10.

### 16 Dec 2026 · Claude (Opus) · H8 DevEngine billing
- Built: invoices, payments, credit, coupons, dunning, SMS packs, sender names; the shop's billing page and Super Admin's billing screens in API mode; `npm run billing:skip` to let days go by for a local shop.
- Bitten by: `not: "replaced"` in Prisma leaves out rows where the column is null (open invoices vanished); the context adapter didn't pass `pendingPlanVersionId`; a locked shop has no live connection, so its billing page asks every 30 s.
- Verified and not verified: see H8 → Notes.
- Next: H9.

### 16 Dec 2026 · Claude (Opus) · H7 settings, staff, HR, notifications
- Backend: migration `settings_staff_hr`; modules `staff`, `hr`, `notices`, `messaging`, `branches`, invitations in `auth`; SMS, email and push adapters; jobs `notify.scan`, `messages.dispatch`, `sms.reports`, `usage.month`, `notice.send`.
- Web: staff, roles, attendance, leave, payroll, advances, My work, notifications, all settings sections and branches on the server; `/invite/:token`; password code by email. Also fixed: the sign-in page was too wide on a phone; too many requests no longer sign anybody out.
- Verified and not verified: see H7 → Notes.
- Next: H8.

### 16 Dec 2026 · Claude (Opus) · H6 storefront
- Backend: migration `storefront`; modules `storefront`, `payments`; designs, landing page content and `GET /site`; domain and payment jobs; `orders/:id/refunded`.
- Web: `packages/storefront-ui`, `storefront/` (Next.js), online store admin, Super Admin Overview, Store designs and Website content on the server; landing page from the server.
- Verified and not verified: see H6 → Notes.
- Next: H7.

### 15 Dec 2026 · Claude (Opus) · H5 orders and delivery
- Backend: migration `orders_delivery`; modules `orders`, `couriers`, `delivery`, `hooks`, `live`, Super Admin couriers; jobs for polling, webhook sweep and auto-cancel; envelope encryption for shop keys with key rotation.
- Web: orders, delivery, couriers, COD, disputes, zones and tracking page on the server; live updates; Super Admin → Couriers (form, try-out, versions, import/export).
- Verified, not verified and what the browser run found: see H5 → Notes. CI has not run on this work (nothing pushed).
- Next: H6.

### 15 Dec 2026 · Claude (Opus) · H4 money and customers
- Backend: migration `money_customers` (also seeds expense categories and writes supplier bills for past goods receipts); modules `khata`, `rewards`, `promotions`, `expenses`, `money`; customers and suppliers extended; jobs for reminders, messages, expiry and the ledger check.
- Web: khata, customers, suppliers, gift cards, loyalty, promotions, expenses, statement page and home on the server; the till, returns and exchanges take khata, cards, points and coupons.
- Verified and not verified: see H4 → Notes. CI has not run on this work (nothing pushed).
- Next: H5.

### 15 Dec 2026 · Claude (Opus) · H3 sales and POS
- Backend: migration `sales_pos`; modules `sales` (sell, return, exchange, void, approvals, review), `cash` (registers, sessions, Z-report), `pos` (bootstrap with changes since), `customers`, `shop-settings`; till renew.
- Web: till, sales, returns, cash, customers, settings and home on the server; offline outbox and service worker; PIN lock and switch; `dev:connected` now includes `sales`.
- Found in the browser run and fixed: see H3 → Notes.
- Verified and not verified: see H3 → Notes. CI has not run on this work (nothing pushed).
- Next: H4.

### 15 Dec 2026 · Claude (Opus) · H1 leftovers + H2 catalogue and stock
- H1 leftovers: flags, announcements, tickets, prefs sync, IP allowlist, session length, support view (H1 → Notes).
- H2 backend: migration `catalogue_stock`, modules `catalogue`, `stock`, `purchases`, `files`, storage, jobs; contracts and `packages/core/src/stock.ts`.
- H2 web: `data/shop/{connected,shopActions,useMovements}.ts`; products, inventory, purchases and suppliers on the server; own Home and "not connected yet" pages in API mode.
- Found in the browser run and fixed: the owner's `"*"` permission loaded no data; CSV prices 100× off; a branch cashier saw other branches as zero; wrong "renew" text for a role without edit rights.
- Verified and not verified: see H2 → Notes. CI has not run on this work (nothing pushed).
- Next: H3.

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
