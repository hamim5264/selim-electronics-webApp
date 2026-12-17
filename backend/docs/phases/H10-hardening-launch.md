# H10 · Deploy, hardening and launch

**Status:** ☐ not started · **Depends on:** H1–H9 (all built and tested locally) · **Unblocks:** real shops

**Goal:** put the system on servers for the first time (staging, then production), prove it's safe, fast and recoverable, and onboard the private-beta shops.

**Owner's decision (11 Dec 2026):** everything is built and tested locally first (H0–H9). Servers, domain and backups are set up here, at the end.

**Read first:** design §13–§15 (servers, operations, the full security/testing/operations checklist), §14.5 (runbooks), §14.6 (scaling order).

---

## Part A · Deploy staging

(Moved here from H0.) Prerequisites (owner): domain name on Cloudflare, Hostinger VPS (KVM 2 class) in the chosen data centre, Sentry project, an R2 bucket + API tokens, GitHub Container Registry enabled.

### A1. Server
- [ ] Ubuntu LTS; non-root sudo user; SSH keys only, root login off, non-default SSH port; `fail2ban`; unattended security upgrades; UFW allows 80, 443 and the SSH port only.
- [ ] Docker Engine + Compose plugin. Postgres and Redis are **not published**; only Caddy publishes ports.
- [ ] `/srv/devengine/.env` (mode 600, root-owned): staging secrets; a copy in the owner's password manager. Role passwords set through `DEVENGINE_OWNER_PASSWORD` / `DEVENGINE_APP_PASSWORD` for `infra/postgres/init/`.
- [ ] Message services in that file (from H7): `SMS_PROVIDER` with its keys (production refuses `console`; SSL Wireless must allow the server's IP), `RESEND_API_KEY` + `MAIL_FROM` (domain verified), `FCM_SERVICE_ACCOUNT`. Send one real SMS, email and push, and tick H7's last exit criterion.

### A2. Stack
- [ ] `infra/compose.yaml` (+ `compose.staging.yaml`): caddy, api, worker, storefront, postgres, redis, with memory limits (design §13; the worker held 1.5 GB after year-long exports of a very busy shop, H9) and health checks; internal network for Postgres and Redis.
- [ ] Slim the backend image (867 MB in H0, mostly Prisma's peer dependencies): e.g. a separate migrate image and a pruned runtime.
- [ ] `infra/caddy/Caddyfile`: `api.staging.<domain>` → api; `app.staging.<domain>` → the static web build in API mode; storefront hosts; Cloudflare Origin certificate; SSL mode Full (strict); on-demand TLS for verified custom domains.
- [ ] `infra/scripts/deploy.sh` + `migrate.sh`: pull images, run the `migrate` image target as the owner, restart api then worker then storefront.
- [ ] `.github/workflows/deploy-staging.yml`: on `main` after CI → build images → push to GHCR → SSH deploy.

### A3. Backups and monitoring
- [ ] WAL-G: nightly base backup + WAL archiving every 60 s to R2 (`backups` bucket, write-only token).
- [ ] Nightly `pg_dump -Fc`, encrypted with `age`, to R2 (and B2).
- [ ] **Restore test:** restore the latest backup to a scratch container and run `npm run db:check-rls` and the ledger verification against it. Steps in `docs/runbooks/database-restore.md`, time taken recorded here.
- [ ] Sentry receives a test error from staging (tagged `env=staging`).
- [ ] Uptime check on `https://api.staging.<domain>/api/v1/health` every minute, alerting the owner's phone.

**Part A exit criteria:** staging answers `/api/v1/health` 200 over HTTPS through Cloudflare; a merge to `main` deploys automatically; a backup was restored and verified; a test error reached Sentry; the uptime alert fired once.

---

## Part B · Hardening and launch

### Security
- [ ] Every item in design §15 "Security" ticked (RLS forced + CI check, isolation suite, no ledger update/delete grants, rate limits, webhook safety, upload safety, Super Admin 2FA and short sessions, envelope-encrypted tenant secrets, CSP + Helmet, `npm audit`/Dependabot, personal data export and deletion).
- [ ] An independent security review of auth, tenancy, payments and uploads; findings fixed or accepted in writing.

### Testing
- [ ] Every item in design §15 "Testing": unit, integration, concurrency, offline, the six Playwright journeys at phone and desktop sizes.
- [ ] k6 load test on prod-sized staging: POS sale endpoint 50 req/s sustained with p95 < 300 ms; cached product page p95 < 200 ms.

### Operations
- [ ] Production VPS (4 vCPU / 16 GB, NVMe) set up like staging (part A), with production secrets and memory limits.
- [ ] `deploy-prod.yml` with manual approval; rollback by image tag rehearsed once.
- [ ] Backups running in production; a **full restore drill** to a fresh VPS, ledger verification afterwards, time recorded (target ≤ 2 h).
- [ ] Alerts (disk, memory, queues, dead-letter jobs, payment validation failures, webhook failure rate, backup age, ledger drift) each tested once and reaching the owner's phone.
- [ ] Public status page.
- [ ] Runbooks in `backend/docs/runbooks/`: gateway outage, courier outage, SMS outage, stuck queue, disk full, database restore, server lost, tenant export and deletion, security incident, pausing a feature for every shop.

### Product and legal
- [ ] Terms (including the risk-network data clause), privacy and refund policy reviewed by a lawyer and published.
- [ ] Production gateway and courier credentials (shops' own and DevEngine's).
- [ ] CSV import helpers for Hishabee and TallyKhata exports.

### Launch
- [ ] Private beta: 5–10 friendly shops (incl. Selim Electronics) on Growth, free for 3 months, weekly feedback call.
- [ ] Public launch: Lite free, paid plans open, referral coupon created in Super Admin.

## Exit criteria

- [ ] The design §15 checklist is fully ticked.
- [ ] Restore drill passed within the target time.
- [ ] Beta shops are selling on production.

## Notes
