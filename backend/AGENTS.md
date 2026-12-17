# Working rules for the backend

These rules apply to every person and AI agent working in `backend/`, `packages/`, `infra/` and (from H6) `storefront/`. They come from the design in [../docs/phase-H-backend-go-live.md](../docs/phase-H-backend-go-live.md). If a rule here and that document ever disagree, stop and fix the document first; don't pick one silently.

---

## 1. Every session: start and finish the same way

**Start:**
1. Read [MEMORY.md](MEMORY.md), at least the "Now" section and the last three log entries.
2. Open the current step file in `docs/phases/` (MEMORY.md names it). Work on its first unticked task unless the owner asks for something else.
3. Check the environment: `docker info` works, `node -v` matches `.mise.toml`, `git status` is what MEMORY.md says it should be.

**Finish (even if you only got halfway):**
1. Tick what is done in the step file and in [PLAN.md](PLAN.md). Only tick a box whose check actually ran and passed.
2. Update MEMORY.md: rewrite "Now", add a dated log entry (what changed, what was verified, what's next), and add any new decision or gotcha.
3. Say clearly what was not verified.

A session that leaves MEMORY.md stale has not finished.

---

## 2. Git and the owner

- **Never commit or push unless the owner asks.** When asked, the branch is pushed to `main` as a fast-forward (`git push origin HEAD:main`), as in the rest of the project.
- Never commit `.env` files, keys, tokens, database dumps or real customer data. `.env.example` holds names and safe dummy values only.
- Don't stop processes you didn't start. The owner's web dev server runs on port 8443; use another port for your own and stop it by PID.

---

## 3. Data and security rules (non-negotiable)

1. **Tenant isolation.** Every shop-owned table has `tenant_id uuid not null`, row-level security **enabled and forced**, and the `tenant_isolation` policy. Add it in the same migration that creates the table, with the helper in `prisma/sql/`.
2. **Only `src/db/` touches Prisma.** Services call `TenantDb.run(fn)` (shop data), `TenantDb.runAs(tenantId, fn)` (jobs) or `PlatformDb.run(fn)` (Super Admin, audited). Never import `PrismaClient` elsewhere.
3. **The app connects as `devengine_app`** (no superuser, no BYPASSRLS, no DDL, no `update`/`delete` on ledgers). Migrations run as `devengine_owner`. Never connect the app as the owner, even locally. Otherwise RLS silently stops applying.
   `DataDb` (the database manager's scope, ADR-012) is for `modules/database` only.
4. **Raw SQL** only with tagged templates (`$queryRaw\`…\``). `$queryRawUnsafe` and `$executeRawUnsafe` are banned.
5. **Money** is `bigint` paisa in the database, `number` paisa at the API edge. Never floats for money. Quantities are `numeric(14,3)`.
6. **The server decides prices.** Totals, tax and discounts are recalculated with `packages/core`. If the client's total differs: `409 price_changed`.
7. **Ledgers are append-only:** `stock_movements`, `khata_entries`, `supplier_entries`, `cash_movements`, `sale_payments`, `gift_card_txns`, `loyalty_txns`, `sms_credit_ledger`, `audit_log`. Corrections are reversing entries. Balance tables are updated in the same transaction.
8. **Idempotency** on every money or stock-changing POST (`Idempotency-Key` header, stored in the same transaction).
9. **Audit** every money action, every permission or plan change, and every Super Admin action.
10. **Stock locks** are taken with `select … for update` sorted by product id.
11. **Dates:** store `timestamptz`; calculate business days in `Asia/Dhaka`.
12. **Secrets of shops** (gateway, courier, SMS keys) go in `tenant_secrets`, encrypted with envelope encryption. Never log them. Never return them to the client.
13. **No personal data in logs or Sentry.** Tag with `tenantId` and `requestId` only.

---

## 4. Code rules

- TypeScript strict. No `any` without a comment saying why.
- **One module per business area** (`src/modules/<area>/`): `*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.repo.ts` when queries grow, tests next to the code (`*.spec.ts`) or in `test/`.
- Controllers are thin: declare the route with `@Requires({ feature, permission, write, idempotent, audit })`, validate with the Zod schema from `packages/contracts`, call the service.
- Business rules that the UI also needs live in `packages/core` (pure, no I/O). Never copy a rule into the backend: import it.
- Errors: throw `AppError(code, …)`; codes come from `packages/contracts`. The response shape is always `{ error: { code, message, details?, requestId } }`.
- File size: no source file over 800 lines (same rule as the web app).
- **ESM:** the backend is an ES module. Relative imports end in `.js` (`import { TenantDb } from "../db/tenant-db.js"`), even though the files are `.ts`. In `packages/*`, relative imports end in `.ts` and only erasable syntax is allowed (no `enum`, `namespace`, constructor parameter properties).
- **Injection:** constructor parameters use explicit `@Inject(Token)` (as in `src/db/`), so dependency injection doesn't depend on emitted type metadata.
- **A new table, every time:** Prisma model → migration ending with `select app.enable_tenant_rls('<t>')` (shop tables) and `select app.grant_app('<t>', '<ledger|record|ephemeral|platform>')` → a row factory in `test/fixtures/tenant-rows.ts` → `npm run test:api` (isolation suite + RLS check).
- Migrations are backward compatible: add first, remove in a later release. Never edit a migration that has been applied anywhere except your own machine.
- New dependency? Check the current version with `npm view <pkg> version`, prefer well-maintained packages, and note why in MEMORY.md → Decisions.
- The web app's rules still apply when you touch it: no native `window.confirm/alert/prompt` (use `useConfirm`/`usePrompt` from `src/ui/Confirm.tsx`), double quotes for strings with apostrophes, default exports for components.

---

## 5. Testing rules

- Tests run against **real Postgres and Redis** (Testcontainers). No database mocks for anything that touches SQL.
- Every new shop table is automatically covered by the isolation suite (`test/isolation.spec.ts`). If it's not, the CI RLS check fails, so fix the table rather than the check.
- A service that re-implements prototype behaviour must pass the prototype's fixtures (same input → same result). See PLAN.md §6.
- Money and stock paths need a concurrency test (parallel requests) as well as the happy path.
- Don't tick an exit criterion until its check has run and passed. Write down how you checked it.

---

## 6. Definition of done (any task)

- [ ] Code + migration + tests written; `npm run typecheck:api` and `npm run test:api` pass; web `npm run typecheck && npm test` still pass if shared code changed.
- [ ] RLS check passes; isolation suite covers the new tables.
- [ ] Contracts updated; errors use contract codes.
- [ ] Step file and PLAN.md ticked; MEMORY.md updated.
- [ ] Anything not verified is written down as not verified.

---

## 7. When something isn't covered

Follow the closest pattern in the design document and the phase documents. If it's a real architectural choice (new service, new datastore, different auth flow), write it in MEMORY.md → Decisions with the reason, and add an ADR line in [../docs/00-architecture.md §14](../docs/00-architecture.md). Ask the owner only when the choice is theirs (money, accounts, legal, product behaviour).
