# H1 · Identity and platform

**Status:** ◐ in progress (part 1: sign-up → approval → sign-in → `/context` ✓ · part 2: Super Admin on real data ✓ · part 3: idempotency, throttler, PIN/devices, support sessions, usage counters, OpenAPI) · **Depends on:** H0 · **Unblocks:** everything that needs a signed-in user or a tenant

**Goal:** real accounts and real tenants. A shop applies, Super Admin approves it, the owner signs in, and `GET /t/:slug/context` returns the same entitlements the prototype computes. Super Admin runs on real data. The whole request pipeline (design §7.2) is in place, so later steps only add routes.

**Read first:** design §7 (identity, sessions, permissions), §7.2 (pipeline), §8 (conventions); phase A §6 (tenants, branches, registers, members, prefs); phase B §6 and §5 (plans, versions, add-ons, overrides, subscriptions, flags, announcements, support, audit, usage, pause); phase G §6 (`roles`, `tenant_settings`). Prototype: `src/entitlements/*`, `src/data/mock/*`, `src/workspace/actions.ts`, `src/data/shop/team.ts`.

---

## Tables

| Group | Tables |
|---|---|
| People and sessions | `users`, `user_prefs`, `auth_sessions` (refresh tokens, hashed, rotated), `otp_codes` (hashed; purposes: signup, reset, new_device), `devices` (registered tills) |
| Platform people | `platform_users` (email, password hash, TOTP secret encrypted, role, status, IP allowlist), `platform_sessions` |
| Tenants | `tenants` (full columns), `branches`, `registers`, `tenant_members` (role, branch scope, `pin_hash`, PIN lockout), `roles` (system roles seeded per tenant; custom roles editable in H7), `tenant_settings` (jsonb per section with defaults; screens move in H7) |
| Applications | `shop_applications` (sign-up form, documents later, status, reviewer, notes) |
| Plans and entitlements | `features` (+ Super Admin edits: labels, beta, visibility, **pause** with reason), `plans`, `plan_versions`, `addons`, `tenant_addons`, `tenant_overrides`, `subscriptions`, `subscription_events`, `tenant_usage` |
| Platform content | `feature_flags`, `announcements`, `support_tickets`, `ticket_messages`, `support_sessions`, `platform_settings` (incl. default language for new shops) |
| Cross-cutting | `audit_log` (append-only), `idempotency_keys`, `doc_sequences` (used from H2) |

Platform tables have no `tenant_id` RLS policy; they are reached only through `PlatformDb` or named views. Tenant tables follow AGENTS.md §3.

## Endpoints (main ones)

- `POST /auth/signup` (phone + OTP + password) · `POST /auth/login` · `POST /auth/otp/send` · `POST /auth/otp/verify` · `POST /auth/refresh` · `POST /auth/logout` · `POST /auth/password/reset`
- `GET /me` · `PATCH /me/prefs`
- `POST /t/:slug/devices` (register a till) · `POST /t/:slug/pin/switch` (acting member on a registered device) · `GET /t/:slug/context` (tenant, branch scope, member, role permissions, **effective entitlements**, lifecycle, usage)
- `POST /applications` (public, Turnstile) · `GET/POST /platform/applications/:id/{approve,reject}`
- `POST /platform/auth/login` (+ TOTP) · `/platform/tenants` (list, detail, 360 view, status changes) · `/platform/plans`, `/platform/plans/:id/versions` · `/platform/addons` · `/platform/tenants/:id/overrides` · `/platform/features/:key` (edit, `pause`, `resume`) · `/platform/flags` · `/platform/announcements` · `/platform/support/*` · `/platform/audit` · `/platform/settings`
- `POST /platform/tenants/:id/support-session` (owner consent or emergency reason, 60 min)

## Tasks

- [~] Schema + migrations: done for `users`, `auth_sessions`, `otp_codes`, `platform_users`, `platform_sessions`, `tenant_members`, `shop_applications`, `plans`, `plan_versions`, `addons`, `feature_settings` (labels/beta/visibility/pause), `tenant_addons`, `tenant_overrides`, `subscription_events`, `tenant_usage`, `audit_log`. Part 3 added `idempotency_keys`, `devices`, `support_sessions`, `platform_settings`, `platform_invites`. Still to do: `user_prefs`, `roles` (custom roles, H7), `tenant_settings`, `subscriptions` (H8), `feature_flags`, `announcements`, `support_tickets`, `doc_sequences`; `registers` moves to H3 (cash registers). Original task: RLS on every tenant table; `audit_log` and `idempotency_keys` append-only grants.
- [x] Seed: plans, plan versions and add-ons from `@devengine/core` (`npm run db:seed`, inserts only missing rows). Super Admin users via `npm run admin:create`. **No demo shops** (owner's rule: no dummy data once a feature is on the API; shops come from real sign-ups).
- [x] Auth module: argon2id hashing; JWT access tokens (15 min) and rotated refresh tokens (30 days, hashed, reuse detection revokes the family); httpOnly `Secure` `SameSite=Lax` refresh cookie; OTP rules (6 digits, 5 min, 1/60 s and 5/h per phone, per-IP cap); SMS sender behind an interface (console sender in dev until the aggregator is chosen).
- [x] Platform auth: email + password + TOTP required; 12 h refresh; optional IP allowlist.
- [x] Guards: Throttle (global, per IP, Redis) → Auth (shop, platform and support tokens) → Tenant (`@TenantRoute`: slug → membership or support session, entitlement incl. pause, lifecycle, permission, `money`, `limit`) → `@Idempotent()` interceptor. Audit stays explicit in services (same transaction) instead of an interceptor. Original task: Guards in pipeline order: Throttler (Redis) → Auth (`@Public()` opt-out) → Tenant (slug → tenant, membership, branch scope; platform routes → platform user) → Entitlement (`@Requires({ feature, limit })` via `@devengine/core` resolver, incl. global pause) → Lifecycle (writes blocked when read-only/locked) → Permission (role keys) → Idempotency interceptor → Zod pipe → Audit interceptor.
- [x] `@TenantRoute({...})` (the `@Requires` of the plan) and the error codes `feature_locked`, `feature_paused`, `limit_reached`, `tenant_read_only`, `tenant_locked`, `forbidden`.
- [x] Idempotency: key + request hash stored in the same transaction as the action; replay returns the stored response; different body → `422 idempotency_mismatch`; in-flight → `409 idempotency_in_progress`; kept 7 days (cleanup job).
- [x] PIN switching: registered device only; 5 wrong tries → 15 min lock; owner can reset.
- [x] Support sessions: banner flag in `/context`, every request tagged in `audit_log`, money actions blocked unless the emergency override allows them.
- [~] Usage counters (`tenant_usage`): helper `src/db/usage.ts`, `@TenantRoute({ limit })` refuses at the limit, staff and branches set at approval (and backfilled). The modules that add staff (H7), products (H2), orders (H5) and SMS (H7) bump them.
- [x] OpenAPI generated from the routes and their Zod schemas at `/api/v1/docs` (off in production unless `API_DOCS=true`).
- [x] Web: real sign-in, sign-up/OTP and application pages; access token in memory, refresh via cookie; `EntitlementProvider` and the Super Admin workspace read from the API when `VITE_API_MODULES` includes `auth,platform`.

## Tests

- Isolation suite covers all new tenant tables. RLS check green.
- Auth: refresh rotation and reuse detection; OTP limits; PIN lockout; platform TOTP required.
- Entitlements: `/context` equals the prototype resolver's output for every demo shop (fixture comparison), incl. add-ons, overrides, global pause and lifecycle states.
- Pipeline: a route with `@Requires` returns each error code in the right situation.
- Idempotency: same key twice → one action; changed body → 422.

## Exit criteria

- [x] Sign-up → OTP → application → Super Admin approves → owner signs in → `/t/:slug/context` returns entitlements identical to the prototype's for that plan. (`test/onboarding.spec.ts` + browser run, 11 Dec 2026)
- [x] Super Admin: plans, add-ons, overrides, feature pause/resume, shops, audit work on real data (web in API mode). (`test/platform-admin.spec.ts` + browser run, 11 Dec 2026)
- [x] Isolation suite and RLS check pass in CI. (GitHub Actions, branches `backend-frontend` and `backend-only`, 11 Dec 2026)
- [ ] Deployed to staging and demoed. *(Moved to H10: no server yet, owner's decision.)*

## Notes

**11 Dec 2026, part 1 done.** How it was checked:
- `npm test` (backend): 108 tests, incl. `test/onboarding.spec.ts` (14 end-to-end API tests: OTP limits and lockout, signup, duplicate phone, login by phone or email, refresh rotation + reuse detection revoking the family, password reset revoking sessions, application → approve → `/context`, entitlement match with the core resolver, global pause, lifecycle, Super Admin TOTP setup/required/reuse refused) and `test/guards.spec.ts`.
- `npm run db:check-rls` passes on the dev database.
- Browser (headless Chrome, 390 and 1280 px, throwaway database): sign-up with dev OTP → application → Super Admin first-time TOTP → checklist → approve → owner opens `/:slug/admin` (setup wizard, no demo data) → sign out → sign in by phone → wrong password shows the server's message. No console errors.

**API mode in the web app:** `npm run dev:connected` (port 8444, `VITE_API_MODULES=auth,platform`, proxy `/api` → 3000). Connected Super Admin shows only the Applications section; every other section says "not connected yet" instead of showing mock data. A connected shop gets its plan and features from `/context`; its business data (products, sales …) is empty until H2+ connects them.

**11 Dec 2026, part 2 done.** `GET /platform/state` + `POST /platform/plans`, `PUT /platform/plans/:id` (versions are immutable: a changed draft makes v n+1; modes grandfather / migrate_renewal / migrate_now, shops over the new limits are skipped), `POST /platform/plans/:id/archive`, `PUT /platform/addons/:id`, `PUT /platform/features/:key`, `POST /platform/features/:key/{pause,resume}`, `POST /platform/tenants/:id/{status,plan,overrides}`, `PUT /platform/tenants/:id/addons/:addonId`, `POST /platform/tenants/:id/overrides/:oid/revoke`. Role checks from `@devengine/core/platform/rules` (shared with the web). Migration `platform_admin` adds `plans.upgrade_to` and `tenants.pending_plan_version_id`.
How it was checked: `test/platform-admin.spec.ts` (14 tests: role refusals, pause reaching `/context`, plan versioning + migrate now, add-on limits up/down with the row ended not deleted, override add/revoke, lifecycle incl. a refused move, downgrade blocked over limits, audit lines with names); full backend suite 122/122; RLS check; browser run on a throwaway database (shops list, Shop 360 tabs, override, suspend/reactivate, add-on, pause/resume with the owner's `/context` showing the pause, plan v2, new add-on, audit), plus 390 px for five screens; no console errors.
Web: `src/workspace/connected/platformState.ts` (snapshot shaped like the prototype's store), `src/workspace/wsData.ts` (`useWsDb`, `W` actions). Connected sections: Applications, Shops, Plans, Add-ons, Catalogue, Audit. Shop 360 shows only Summary, Plan & add-ons, Overrides, Usage, Lifecycle, Activity; health score, billing, staff, support and notes stay hidden until their data exists.
Not built yet: billing for a plan change (proration invoice, H8); SMS to the owner on status changes; audit paging beyond the newest 500.

**11 Dec 2026, part 3 done.** Migration `pipeline` (5 tables + usage backfill).
- Idempotency: `@Idempotent()` (common/idempotency) needs `Idempotency-Key` (8–200 chars); the key is claimed inside the first `TenantDb` transaction of the request (same commit as the change); a parallel duplicate waits on the unique index, rolls back and gets the stored response or `409 idempotency_in_progress`; different body → `422`; kept 7 days, the worker purges nightly (03:30 Dhaka). Used on `POST /t/:slug/devices` now; every money and stock POST from H2 on must use it.
- Throttle: `THROTTLE_PER_MIN` (default 600) per IP; health never counted; tests set it to 0 except their own test.
- Tills: `POST/GET /t/:slug/devices`, `POST …/devices/:id/revoke` (settings.manage); `PUT /t/:slug/me/pin`; `POST /t/:slug/members/:id/pin/reset` (staff.manage); public `GET /t/:slug/till/members` and `POST /t/:slug/till/switch` with `X-Device-Token`: 5 wrong PINs → that member's PIN locked 15 min; 30 tries / 10 min per till.
- Support: `POST /platform/tenants/:id/support-sessions {reason, emergency}` (support.access; emergency needs support.emergency and starts at once), `GET` the same path, `POST /platform/support-sessions/:id/{end,token}`; owner: `GET /t/:slug/support-sessions`, `POST …/:id/{approve,decline,end}`. Support token (aud `support`, ≤ 15 min, never past the session end) opens shop routes as an all-permissions caller; `@TenantRoute({ money: true })` refuses it unless emergency; every request writes `support.request` to the shop's audit log. `/context` carries `support` (open session) and `viaSupport`.
- Settings: `GET /platform/settings`, `PUT /platform/settings/:key` (general, lifecycle, tax, security, reservedSlugs; settings.edit). Approval uses `general.defaultLang`; registration refuses reserved slugs.
- Team: `GET/POST /platform/team`, `POST /platform/team/:id/invite` (new link), `PUT /platform/team/:id` (role, disable: revokes their sessions; never yourself; always one active owner). Public `POST /platform/auth/invite/{check,accept}`; the link carries the token in the URL fragment.
- Web: Settings (5 server tabs), Team (invite shows the setup link once), `/workspace/invite` page, Shop 360 Support tab (request, emergency, withdraw, end; polls while waiting), owner's consent bar in the connected shop (allow / decline / end).
How it was checked: `test/access.spec.ts` (22 tests incl. a 6-way parallel idempotency race, PIN lockout + reset, revoked till, support consent/emergency/end/never-other-shop, settings validation + defaultLang + reserved slugs, invite → accept → TOTP setup, disable revokes refresh, OpenAPI, throttle 429) and new guard unit tests; backend 164/164; web 242/242; RLS check; browser run on a throwaway database (settings save + reload, reserved slug refused, invite link → accept on a phone → 2FA setup, support request → owner allows on a phone → active → owner ends → gone, audit lines, 390 px for Team and Settings), no console errors. The browser run found one bug (invite page showed "invalid" after a successful accept), fixed.
Deferred: the web "view the shop as support" screen (the API token works; opening the shop UI with it comes with H2's shop modules); till PIN-pad screen in the web (with the POS in H3); feature flags, announcements and support tickets; SMS to the owner about support requests (H7).

**15 Dec 2026, leftovers done.** Migration `20261215100000_engage`.
- Feature flags (off / listed shops / % of shops / all) reach the shop in `/context`; announcements (audience, schedule, English + Bangla, banner with a close button that follows the person across devices); support tickets (shop Help page ↔ Super Admin Support desk, internal notes hidden by the database itself, reply deadline by priority); `PATCH /me/prefs` syncs language and closed announcements; Super Admin IP allowlist (can't lock yourself out) and session length.
- "View the shop as support": Super Admin → Shop 360 → Support access → Open the shop (new tab, black bar on top, short support tokens). Ending the session closes the shop in that tab.
How it was checked: `test/engage.spec.ts`; browser run on a throwaway database: flag, announcement shown in the shop, ticket and reply both ways, support request → owner allows → shop opens → ended, language follows to another browser.
Still for later steps: till PIN pad (H3), SMS to the owner about support requests (H7).

**16 Dec 2026, Super Admin completed.** Migration `20261222090000_super_admin`.
- Applications: papers (photo or PDF, 10 MB) kept in `FILES_DIR`, opened through the API with an audit line; "Request documents" → the applicant answers on their page; licence no. and BIN shown; what was sent by SMS and email is listed, with "not sent" while no provider is set up.
- Accounts: `/workspace/account`, forgot password (by email once set up), an owner makes a password link or resets 2FA for a teammate.
- Shop 360: Staff (reset sign-in), Notes (pin), Activity, Data (copy, planned deletion). Health and last active from `shop_activity`.
- Audit: `GET /platform/audit` pages the whole log with filters; export up to 20,000 lines.
- Settings: Sign-ups, Getting paid, SMS & email, Support replies, System (server, queues, test messages).
How it was checked: `test/applications.spec.ts` (11), `test/super-admin.spec.ts` (15), and a browser walk at 1280 and 390 px.
Waiting for accounts: SMS and email delivery, online payment of bills.

**16 Dec 2026, Settings → Problems.** `GET /platform/problems`, `POST /platform/problems/fixed` (settings.edit), public `POST /problems/screen` (30 an hour per address). Rows are removed after 90 days without happening again. Tests: `test/problems.spec.ts`.

**16 Dec 2026, Database (ADR-012).** `GET /platform/database`, `GET …/tables/:name`, `POST …/unlock` (password and reason, 30 minutes), then with `x-database-key`: `POST …/tables/:name/rows|row|save|delete|export` and `POST …/export` (everything, ZIP). Owner only. What may be changed in each table: `modules/database/table-rules.ts`.
