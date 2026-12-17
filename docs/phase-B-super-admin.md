# Phase B: Super Admin control centre

> Depends on: phase A (shell, UI kit, entitlement engine, data layer).
> Read first: [00-architecture.md](00-architecture.md) §7 (entitlements and lifecycle), §8 (roles and support access).

## 1. Goal and outcome

The platform owner can control **every** plan, feature, limit, add-on and shop from `/workspace`. Every change is visible immediately in that shop's admin panel and storefront (same browser, through the shared mock store), and every change is written to the audit log.

The existing Super Admin views (Overview, Organisations, Verification, Subscriptions, Plans, Features, Content, Support, Audit, Settings, Profile in `SuperAdminViews.tsx`) are rebuilt on the new shell and data layer and extended as described below.

## 2. Scope

**In:**
- Overview
- Applications/verification
- Shops list and Shop 360
- Plan builder
- Feature catalogue and flags
- Add-ons and vertical packs
- Billing (invoices, payments, coupons, dunning)
- Announcements
- Website content
- Support desk
- Platform settings
- Audit log
- Platform team and roles

**Out:**
- Real payments.
- Real email and SMS sending.
- Real KYC checks. Everything is mocked, and actions show "simulated" toasts.

## 3. Routes and screens

Base: `/workspace/:section/:id?/:tab?`

| Route | Screen | Key content |
|---|---|---|
| `/workspace` | Sign-in | Email + password + 6-digit TOTP (mock code `123456`) |
| `/workspace/overview` | Overview | KPI tiles: MRR, ARR, active / trialing / past-due / suspended counts, new sign-ups (7 and 30 days), churn %, ARPU. Charts: MRR trend, sign-ups by vertical, plan mix. Lists: "needs attention" (past due, pending review > 48h, SLA-breached tickets, shops at 100% of a limit) and system status tiles (API, payments, SMS, couriers: mock) |
| `/workspace/applications` | Verification queue | Tabs: Pending, Docs requested, Approved, Rejected. Detail sheet: business info, owner, trade licence / NID / BIN images, a checklist, and actions (Approve → choose plan and trial days; Request documents with a message; Reject with a reason) |
| `/workspace/shops` | Shops list | DataView with these columns: shop, vertical, plan, status, MRR, health score, branches, last active, created. Filters: status, plan, vertical, district, health. Bulk actions: send announcement, export CSV |
| `/workspace/shops/:id/:tab` | **Shop 360** | Tabs listed in §3.1 |
| `/workspace/plans` | Plans list | Cards per plan with the active version, subscriber count and MRR. Actions: create, duplicate, archive |
| `/workspace/plans/:id` | **Plan builder** | See §3.2 |
| `/workspace/catalogue` | Feature catalogue | All feature and limit keys grouped. Edit label (en/bn), description, group, "beta" badge, and the "shown on pricing page" toggle. Keys come from code; you cannot create keys that the code does not implement (shown read-only with a "code key" chip) |
| `/workspace/flags` | Feature flags | Rollout flags: off, on for listed tenants, % rollout, or on for all. Kept separate from selling |
| `/workspace/addons` | Add-ons and packs | Add-on editor: name, price (monthly / yearly / one-time), grants features and/or limit increments, allowed plans, max quantity |
| `/workspace/billing/:tab` | Billing | Tabs: invoices, payments, coupons, dunning settings, revenue report |
| `/workspace/announcements` | Announcements | Create a banner, modal or inbox message. Target by plan, vertical, status, district, or specific shops. Schedule start and end. Preview shown on a phone frame and a desktop frame |
| `/workspace/content` | Website content | Landing sections, pricing page copy, FAQ, legal pages, in en and bn. Preview |
| `/workspace/support` | Support desk | Ticket list with SLA timers, a ticket thread, canned replies, assign to a staff member, link to Shop 360 |
| `/workspace/settings/:tab` | Platform settings | Tabs listed in §3.3 |
| `/workspace/audit` | Audit log | Filter by actor, shop, category and date; details drawer showing before and after JSON; CSV export |
| `/workspace/team` | Platform team | Invite staff, assign role, require 2FA, last login |

### 3.1 Shop 360 tabs

- **Summary:** health score, plan, status, MRR, owner contact, branches, key usage.
- **Plan & add-ons:** change plan, with a proration preview and a choice of "now" or "at renewal".
- **Overrides:** feature on/off and limit value, each with a reason and expiry.
- **Usage:** a meter for every limit, plus 30-day trends.
- **Billing:** the shop's invoices, payments and credits; add a manual payment.
- **Lifecycle:** timeline and manual transitions (pause, restrict, suspend, reactivate, close), each needing a reason.
- **Staff:** the shop's members (read-only); force a password reset.
- **Support access:** request consent or use emergency access.
- **Activity:** the shop's audit trail.
- **Notes:** internal CRM notes.

### 3.2 Plan builder

Header:
- name (en/bn), slug, visibility (public, private, legacy), badge text, sort order;
- monthly and yearly price (paisa), trial days, setup fee;
- `overage_allowed` (yes/no).

Body:
- the feature matrix grouped by catalogue group, with toggles and a group-level "select all";
- limit inputs (number, or ∞ for -1);
- included add-ons;
- an upgrade/downgrade rules list (allowed target plans; downgrade blocked if usage is above the target's limits).

**Saving:** clicking Save creates a **new version**. A dialog asks whether to "Apply to new subscribers only (grandfather existing)" or "Migrate existing subscribers on next renewal / now". It shows how many shops are affected and any that would exceed limits.

**Comparison:** a compare view across plans side by side, and a pricing card preview.

### 3.3 Platform settings tabs

- **Branding** (API mode, added 16 Dec 2026): platform name, logo, logo for dark backgrounds, tab icon. Used on the website, sign-in pages, shop admins, messages, PDFs and receipts.
- **General:** platform name, support WhatsApp, default language.
- **Lifecycle:** grace days, restriction days, retention days, trial default.
- **Tax:** VAT on SaaS invoices, platform BIN.
- **Payment gateways:** SSLCommerz, bKash, Nagad credentials placeholders and a sandbox/live toggle (masked; mock).
- **SMS providers:** provider list, default sender, price per SMS for resale.
- **Couriers:** enabled couriers, platform-wide area mapping uploads.
- **Email/SMS templates:** en and bn.
- **Security:** 2FA required, session length, IP allowlist.
- **Reserved slugs.**

### 3.4 Responsive notes

- **Phone:**
  - Shops list and Applications show cards.
  - Shop 360 tabs become a horizontal scroll tab bar.
  - The Plan builder matrix becomes an accordion per group, with toggles in rows.
  - The compare view becomes a swipeable plan carousel.
- **Tablet:** two-pane list and detail for Applications, Support and Shops.
- **Desktop:** the Plan builder has a sticky summary column on the right (price, counts, "affected shops").

## 4. Frontend implementation

```
src/workspace/
  WorkspaceApp.tsx            section router + shell nav config
  overview/  applications/  shops/ (ShopsList, Shop360/*tabs)  plans/ (PlansList, PlanBuilder, PlanCompare)
  catalogue/  flags/  addons/  billing/  announcements/  content/  support/  settings/  audit/  team/
  components/  HealthScore.tsx  LifecycleTimeline.tsx  OverrideEditor.tsx  ProrationPreview.tsx
src/data/mock/platform/       plans.ts addons.ts tenants.ts invoices.ts coupons.ts tickets.ts audit.ts
```

**Mock actions** are `DataSource.action()` calls such as `action("tenants", id, "transition", { to: "restricted", reason })`. The mock implements the rules in §5 and appends to the audit log.

## 5. Business rules

### 5.1 Plans and versions

- A plan version is **immutable** once any tenant uses it. Editing creates version n+1.
- Archiving a plan hides it from the pricing page and sign-up. Existing subscribers stay on it.
- **Downgrade check:** for each limit, if `usage > target.limit` then block the change and show which records to reduce. Features lost on downgrade switch to read-only for existing data (for example, existing gift cards can still be redeemed but not issued).

### 5.2 Proration (simple, day-based)

```
credit  = old_price * (days_left / days_in_period)
charge  = new_price * (days_left / days_in_period)
due_now = max(0, charge - credit)     // negative → wallet credit on tenant account
```

Upgrades apply now. Downgrades apply at renewal by default.

### 5.3 Overrides

Overrides need `reason` (at least 10 characters) and an optional `expires_at`. An expired override is ignored by the resolver and shown as "expired" in the list. Overrides never change the plan version.

### 5.3a Global pause (added 11 Dec 2026)

- Catalogue → a feature → **Pause** turns the feature off for every shop at once. It wins over plans, add-ons and per-shop overrides. A reason (5+ characters) is required; shops see "Temporarily unavailable" with that reason instead of an upgrade prompt. Data is kept.
- **Resume** gives it back to every shop that had it. Both are written to the audit log. The list shows a "paused" badge and a "Paused" filter.
- Code: `paused` on `CatalogueEdit` (`data/types.ts`), `pauseFeature` / `resumeFeature` (`workspace/actions.ts`), `paused` input and `Effective.paused` in `entitlements/resolver.ts`, paused card in `UpgradeCard` (`entitlements/ui.tsx`). Phase H: the Worker reads the same list so the API refuses paused features.
- The default language for new shops is English; Settings → General can switch it to বাংলা, and new shops start in whatever is set there.

### 5.4 Lifecycle transitions

Transitions are allowed only along the state machine (architecture §7.3), plus manual moves `any → suspended` and `suspended → active`, each with a reason. Each transition:
- writes `subscription_events`;
- writes to the audit log;
- queues a notification to the owner (SMS/email template);
- on `suspended`, the storefront shows a "temporarily closed" page.

### 5.5 Dunning

- **Before renewal:** reminders on day −7, −3 and −1. On renewal day, attempt auto-charge (only if the merchant opted in to auto-renew).
- **On failure:** `past_due`, with retries on days +1, +3 and +5. After `grace_days` → `restricted`; after `restriction_days` → `suspended`.
- **Every reminder has a pay link.** The schedule is editable in billing settings.

### 5.6 Coupons

- **Fields:** code, percent or fixed (paisa), applies to plans[], first payment only or N cycles, max redemptions, per-tenant limit of 1, start and end date.
- **Stacking:** coupons do not stack. Validate at checkout.

### 5.7 Health score (0–100, mock formula; tune later)

```
30 * active_days_last_14/14
+ 25 * min(1, sales_count_7d / 50)
+ 15 * (setup_checklist_done / total)
+ 15 * (payment_status == ok ? 1 : 0)
+ 15 * (1 - min(1, open_tickets / 3))
```

Bands: ≥ 70 healthy (green), 40–69 at risk (amber), < 40 critical (red).

### 5.8 Support access

1. Super Admin clicks "Request access". The shop owner gets an in-app prompt (mock: auto-approve after 3 seconds or via a button in the demo).
2. Once approved, a session lasting 60 minutes is opened.
3. The shop UI shows a red "DevEngine support is viewing your shop" banner.
4. Every action is tagged `via_support_session`.
5. **Emergency access** skips consent, requires a reason of at least 20 characters and the `owner` platform role, and is flagged red in the audit log.

### 5.9 Platform roles

| Permission | owner | finance | support | reviewer | viewer |
|---|---|---|---|---|---|
| Plans/add-ons/catalogue edit | ✓ | | | | |
| Approve/reject applications | ✓ | | | ✓ | |
| Billing, refunds, coupons | ✓ | ✓ | | | |
| Overrides, lifecycle changes | ✓ | | | | |
| Support desk, consent access | ✓ | | ✓ | | |
| Emergency access | ✓ | | | | |
| View everything | ✓ | ✓ | ✓ | ✓ | ✓ |

## 6. Backend design (phase H)

```sql
create table features (key text primary key, group_key text, label_en text, label_bn text, description text,
  kind text check (kind in ('feature','limit')), unit text, is_beta bool default false, show_on_pricing bool default true);

create table plans (id uuid pk, slug text unique, name_en text, name_bn text, visibility text, sort int, archived_at timestamptz);
create table plan_versions (id uuid pk, plan_id uuid references plans, version int,
  price_month bigint, price_year bigint, setup_fee bigint, trial_days int, overage_allowed bool,
  features text[] not null, limits jsonb not null,           -- {"limit.products":1000,...}
  upgrade_to uuid[], created_at timestamptz, created_by uuid, unique (plan_id, version));

create table addons (id uuid pk, key text unique, name_en text, name_bn text, billing text, -- month|year|once
  price bigint, grants_features text[], limit_increments jsonb, allowed_plan_ids uuid[], max_qty int);
create table tenant_addons (id uuid pk, tenant_id uuid, addon_id uuid, qty int, starts_at timestamptz, ends_at timestamptz, status text);
create table tenant_overrides (id uuid pk, tenant_id uuid, kind text, key text, value jsonb,
  reason text not null, expires_at timestamptz, created_by uuid, created_at timestamptz, revoked_at timestamptz);

create table subscriptions (id uuid pk, tenant_id uuid unique, plan_version_id uuid, billing_cycle text,
  status text, current_period_start timestamptz, current_period_end timestamptz, auto_renew bool default false,
  payment_method jsonb, cancel_at_period_end bool default false);
create table subscription_events (id uuid pk, tenant_id uuid, from_status text, to_status text, reason text, actor uuid, at timestamptz);

create table platform_invoices (id uuid pk, tenant_id uuid, number text unique, period_start date, period_end date,
  lines jsonb, subtotal bigint, discount bigint, vat bigint, total bigint, status text, -- draft|open|paid|void|uncollectible
  due_at timestamptz, paid_at timestamptz, coupon_id uuid);
create table platform_payments (id uuid pk, tenant_id uuid, invoice_id uuid, method text, provider_ref text,
  amount bigint, status text, raw jsonb, created_at timestamptz);
create table coupons (id uuid pk, code text unique, kind text, value bigint, plan_ids uuid[], cycles int,
  max_redemptions int, redeemed int default 0, starts_at timestamptz, ends_at timestamptz);

create table feature_flags (key text pk, mode text, percent int, tenant_ids uuid[]);
create table announcements (id uuid pk, kind text, title jsonb, body jsonb, target jsonb, starts_at timestamptz, ends_at timestamptz);
create table support_tickets (...); create table ticket_messages (...);
create table support_sessions (id uuid pk, tenant_id uuid, staff_id uuid, reason text, emergency bool,
  approved_by uuid, starts_at timestamptz, ends_at timestamptz);
create table platform_members (user_id uuid pk, role text, totp_enabled bool, status text);
create table audit_log (id bigserial pk, tenant_id uuid null, actor uuid, actor_kind text, -- platform|member|system|support
  category text, action text, target_type text, target_id text, before jsonb, after jsonb, ip inet, at timestamptz default now());
create table tenant_usage (tenant_id uuid, key text, used bigint, period text, primary key (tenant_id, key, period));
```

**RLS:**
- These tables are accessible **only** to the Worker's service role, through `/api/v1/platform/*` routes that check `platform_members.role`.
- Tenants can read their own `subscriptions`, `tenant_addons`, `platform_invoices` and `announcements` through `/api/v1/t/:slug/billing/*`.

**Endpoints** (all `/api/v1/platform`):
- **Shops:** `GET shops`, `GET shops/:id`, `POST shops/:id/transition`, `POST shops/:id/overrides`, `DELETE shops/:id/overrides/:oid`, `POST shops/:id/plan-change` (body: version, timing; returns the proration), `POST shops/:id/support-sessions`.
- **Applications:** `GET applications`, `POST applications/:id/approve|reject|request-docs`.
- **Catalogue:** `CRUD plans` (`POST plans/:id/versions`), `CRUD addons`, `CRUD coupons`, `CRUD announcements`, `CRUD flags`.
- **Billing:** `GET invoices`, `POST invoices/:id/mark-paid|void|refund`.
- **Reporting:** `GET metrics/overview?range=`, `GET audit?filters`.

**Jobs** (Cron Triggers):

| Job | When | Does |
|---|---|---|
| `billing.renewals` | hourly | Invoice the periods that are ending, attempt auto-charge, move status on failure |
| `billing.dunning` | daily 10:00 Dhaka | Send reminders |
| `lifecycle.advance` | hourly | past_due → restricted → suspended → closed, by the settings |
| `usage.recount` | nightly | Recompute `tenant_usage`; warn at 80% and 100% |
| `overrides.expire` | hourly | Mark expired overrides; notify the owner if a feature is lost |
| `metrics.snapshot` | nightly | MRR and other KPIs into `platform_metrics_daily` |

## 7. Entitlements

Phase B adds no new keys. It **edits** the catalogue from phase A and makes plans data-driven.

**Seed plans:**

| Plan | Price | Users / branches | Products | Orders / month | SMS / month | Features |
|---|---|---|---|---|---|---|
| **Lite** | ৳0 | 1 / 1 | 100 | 0 | 0 | `pos.core`, `khata.core`, `reports.basic`, `expenses.core` |
| **Starter** | ৳499/mo, ৳4,990/yr | 3 / 1 | 1,000 | 100 | 50 | Lite + `pos.hold_resume`, `pos.returns`, `pos.split_tender`, `catalog.units`, `catalog.labels`, `storefront.basic`, `orders.inbox`, `orders.manual_social`, `delivery.manual`, `khata.reminders_sms`, `purchases.orders`, `suppliers.payables` |
| **Growth** | ৳1,199/mo | 8 / 2 | 10,000 | 1,000 | 300 | Starter + `pos.manager_pin`, `pos.register_sessions`, `catalog.variants`, `catalog.price_lists`, `catalog.bulk_import`, `inventory.*`, `branches.multi`, `storefront.builder`, `storefront.online_payment`, `storefront.customer_accounts`, `delivery.courier_api`, `delivery.cod_risk`, `delivery.cod_reconcile`, `promo.discount_rules`, `promo.coupons`, `reports.advanced`, `reports.vat_mushak`, `reports.export`, `cash.register_reports`, `staff.activity_log`, 1 vertical pack |
| **Business** | ৳2,499/mo | 25 / 5 | -1 (unlimited) | 5,000 | 1,000 | Everything except `api.access`; all packs; `storefront.custom_domain`; `promo.gift_cards`, `promo.loyalty`; `staff.roles_custom`; `support.priority` |
| **Enterprise** | Custom (private) | Custom | Custom | Custom | Custom | All features |

**Seed add-ons:**
- Extra branch: ৳399/mo, +1 `limit.branches`, +1 `limit.registers`.
- Extra 3 staff: ৳199/mo.
- SMS 1,000: ৳400 one-time, +1,000 `limit.sms_month` this month.
- Custom domain: ৳300/mo.
- Each vertical pack: ৳299/mo (Starter only).
- Remove DevEngine branding: ৳500/mo.

## 8. Acceptance checklist

- [x] Creating a plan, saving version 2 and choosing "grandfather" leaves existing shops on v1, and new sign-ups get v2.
- [x] An override with an expiry 1 minute away (mock clock) turns the feature on, then off after expiry, without a reload.
- [x] Downgrading a shop over the product limit is blocked, with a clear message.
- [x] Lifecycle transitions follow the state machine. Illegal transitions are not offered.
- [x] Restricting a shop makes its admin read-only, and suspending it shows "closed" on the storefront.
- [x] Every action appears in the audit log with before and after values.
- [x] Support session banner appears in the shop admin and ends after the timer.
- [x] All screens work at 390, 768, 1280 and 1600 px. The plan matrix is usable on a phone.
- [x] Role matrix: the `support` role cannot see the plan builder edit actions.

## 9. Open questions and risks

- **Final prices** are the owner's decision. The seed prices are proposals (see platform-ui-plan §8).
- **SaaS invoices** may need VAT and a Mushak 6.3 for the platform itself. Confirm with an accountant.
- **Auto-charge through bKash agreement** needs a merchant agreement with bKash (unverified). Until then renewals are "pay link" only.

## 10. Implementation status (10 Dec 2026)

**Phase B UI is done.** Everything runs on the mock store (`devengine_mock_v3`, schema 3). There is no backend yet (phase H).

### 10.1 Where the code lives

The layout is flatter than the §4 sketch: one file per section.

| File | What it holds |
|---|---|
| `src/workspace/WorkspaceApp.tsx` | Sign-in (email, password, TOTP `123456`) and the section router for `/workspace/:section/:id?/:tab?`. The shell keeps the original Super Admin look: a floating black "Control Dock" (62 px icon pill with hover labels and count badges, expands to 228 px, remembered per browser; a floating slide-over below 1024 px) and a floating rounded header (⌘K search over pages and shops, Live pill, Review queue, notifications, profile menu with demo role switch, Exit), plus a quick-switch chip strip |
| `src/workspace/logic.ts` | Pure rules from §5: state machine, proration, downgrade blockers, health score, role matrix, coupons, MRR, announcement targeting. Phase H copies these into the Worker |
| `src/workspace/actions.ts` | Every mutation. Each one applies the rules and appends an audit entry (actor, before, after, reason). This is the mock of `/api/v1/platform` |
| `src/workspace/kit.tsx` | Card, Tabs, ReasonDialog (reason ≥ 10 characters), SVG charts, `ExportMenu` (Export ▾ → PDF / CSV), `useCan()` |
| `src/workspace/export.ts` | CSV writer and the branded PDF writer (black DevEngine band, headline figures, paged tables, page numbers), plus the single tax-invoice PDF. jsPDF and jspdf-autotable are imported only on the first PDF export, as a separate chunk |
| `src/workspace/reports.ts` | Pure billing report builders with period ranges: revenue summary, invoice register, payments, outstanding and aging, VAT (Mushak), MRR by plan, and `invoiceDoc()` |
| `src/workspace/sections/*.tsx` | Overview, Applications, Shops, Shop360 (10 tabs), Plans (list, builder, compare), Catalogue (catalogue, flags, add-ons), Billing (6 tabs, including Reports), Announcements, Support, Audit, Team, Settings (9 tabs plus Demo data) |
| `src/data/mock/platformSeed.ts` | Team, 3 months of invoices and payments, coupons, tickets, applications, flags, announcements, audit history, settings. Dates are relative to "now" |
| `src/merchant/shell/PlatformBanners.tsx` | In the shop admin: the red support-session banner with a timer, the owner's consent prompt, and targeted announcements (banner and one-time pop-up) |

### 10.2 What changed outside the workspace

- **Shop admin:**
  - `MerchantShell` no longer uses the legacy per-module switches or the access toggle. Access comes only from lifecycle, plan, add-ons and overrides.
  - `EntitlementProvider` re-resolves every 15 s, so expiring overrides and add-ons apply without a reload.
- **Storefront:** a suspended or closed shop shows "Temporarily closed" (en and bn).
- **Sign-up:** a sign-up also creates an Application in the verification queue. The requested plan falls back to Growth when the legacy plan id is unknown.
- **`useMockDb`:** it now reuses a shallow-equal result. Selectors may `.filter()` without causing a render loop.
- **Dialogs and sheets:** they no longer steal focus when their parent re-renders (for example, the support timer ticking every second).
- **Removed:** `SuperAdminControlCenter.tsx` and `PlatformAccess.tsx`. The legacy website editor (`ContentView` in `SuperAdminViews.tsx`) is reused as **Website content**, because it still drives the marketing site.

### 10.2a Exports and billing reports

Every list that had a CSV export now has an **Export ▾** menu with **PDF** and **CSV**:

| Where | PDF | CSV |
|---|---|---|
| Billing → Invoices | Invoice register for the current filter | Same rows, amounts in taka |
| Billing → Payments | Payments with a by-method summary | Same |
| Invoice sheet; Shop 360 → Billing (each row) | Single tax invoice: issuer BIN, bill-to, lines, discount, VAT, total, payments received | — |
| Shop 360 → Billing → Statement | Invoices and payments for that shop with outstanding, paid and credit | Same |
| Shops (page and bulk bar) | Filtered or selected shops with MRR and health totals | Same |
| Audit log | Readable trail (when, actor, action, target, reason) | Full rows including before and after JSON |

**Billing → Reports** has a period picker (this month, last month (the default), 3 months, 6 months, this year, all time) and six reports, each downloadable as PDF or CSV:
1. Revenue summary (monthly invoiced, discounts, VAT, collected, refunded);
2. Invoice register;
3. Payments and collections;
4. Outstanding and aging (as of today: not due, 1–30, 31–60, 61–90, 90+ days);
5. VAT report (Mushak): taxable value and output VAT on invoices paid in the period, with the platform BIN;
6. MRR by plan (as of today).

**Full billing pack** puts all six in one PDF (a new page when less than a third of the page remains) or one CSV (sections separated by blank lines).

Format notes:
- PDFs write money as "Tk 1,199.00", because the standard PDF fonts have no ৳ glyph or Bangla script. Any other characters those fonts cannot draw are dropped.
- Bangla shop names would need an embedded Unicode font. This is a phase H follow-up.
- CSV money columns are headed "(BDT)" and hold taka with 2 decimals. Files start with a UTF-8 BOM so Excel reads them correctly.

### 10.3 How the checklist was verified

- **Unit tests** (`npm test`, 37 tests): `logic.test.ts`, `actions.test.ts` and `reports.test.ts`. The reports tests check that totals reconcile with invoices and payments, that aging buckets sum to the open balance, that VAT counts only paid invoices, that MRR matches the tenants, and that CSV and PDF text are formatted correctly.
  - grandfathering keeps shops on v1;
  - downgrade blocked;
  - illegal transition refused, legal one audited;
  - paying the last invoice reactivates the shop;
  - support consent and end;
  - announcement targeting;
  - sign-up → approval → trialing shop.
- **Browser runs (puppeteer):**
  - every section at 390, 768, 1280 and 1600 px with no horizontal overflow and no page errors;
  - every export downloaded in a real browser (25 checks: 20 PDF and CSV downloads plus layout checks at 390 and 768 px), with pages rendered and checked by eye;
  - an end-to-end flow: wrong TOTP rejected, plan saved as v2 with grandfather, override added, downgrade blocked, restrict → shop admin read-only, support request → owner banner with timer, suspend → storefront closed, `support` role sees the plan builder read-only, audit drawer shows before and after.
- **Override expiry:** covered by the resolver tests plus the 15 s provider tick. To check it by hand: add a "1 minute" override, then wait or use Settings → Demo data → +1 day.

### 10.4 Demo notes and limits

- **Sign-in:** pick any staff email shown on the sign-in page, any password of 6 or more characters, and code `123456`. The avatar menu switches roles (Owner, Finance, Support, Reviewer, Viewer).
- **Support access:** "Request access" is approved by the owner automatically after 3 seconds. The owner can also approve or decline from the prompt in the shop admin.
- **Settings → Demo data:** moves the mock clock and resets all demo data. "Run billing jobs" on Overview runs the past due → restricted → suspended job against that clock.
- **Gateway keys:** these are masked placeholders. Real credentials will live only in Worker secrets.
- **Still simulated:** SMS, email, KYC image zoom, courier area-mapping upload and real payments. Each shows a "simulated" toast.

These notes are about the prototype only. In API mode (`npm run dev:connected`) Super Admin shows only the server's data: see `backend/docs/phases/H1-identity-platform.md`, "Super Admin completed".

**Database (16 Dec 2026, API mode, owner only).** `/workspace/database`: size, growth, use and slowest queries; every table with its rows, structure, connections and size; search, filter, add, edit, delete, CSV, JSON and a ZIP of everything. See ADR-012.

**Map of all connections.** `/workspace/database/map` (and `/map/<table>`): all tables and links in one picture. Map puts them in areas; Tree opens branch by branch from the middle. Light runs from a table to the one it belongs to; pressing a table lights its links. Only structure, so no password. Movement stops with the pause button or when the device asks for less motion.
