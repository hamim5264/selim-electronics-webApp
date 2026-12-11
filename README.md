# DevEngine POS

**Live web app:** https://hamim5264.github.io/selim-electronics-webApp/

DevEngine POS is a multi-tenant SaaS retail platform for Bangladesh, owned by DevEngine. Selim Electronics is one example shop (tenant), not the platform's identity. The platform has three parts:

- A **React + Vite + Tailwind CSS web app** in this repository: marketing site, shop admin with POS, Super Admin console and per-shop storefronts.
- A future **Flutter customer app** for Android and iOS.
- One secure shared backend (Cloudflare Workers + Supabase), planned for phase H.

> **This is a UI prototype.** Every screen runs in the browser with demo data saved in `localStorage`. There is no backend, real login or payment yet, so any email and password work on the sign-in pages.

The engineering handbook (architecture plus one document per phase) is in [docs/README.md](docs/README.md).

## Important URLs

Add a path to either base URL:

- Live: `https://hamim5264.github.io/selim-electronics-webApp`
- Local: `http://localhost:8443` (after `npm run dev`)

For example, the Selim Electronics POS is https://hamim5264.github.io/selim-electronics-webApp/selim-electronics/admin/pos

### Landing page and public site

| Page | Path |
|---|---|
| Landing page (product tour) | `/` |
| Product, pricing | `/product`, `/pricing` |
| About, blog, contact, support | `/about`, `/blog`, `/contact`, `/support` |
| Legal | `/privacy`, `/terms`, `/cookies`, `/accessibility` |
| Register a new business | `/signup` |
| Business sign-in (any shop) | `/signin` |

### Shop admin (merchant)

`:shop` is the shop's slug, for example `selim-electronics`.

| Page | Path |
|---|---|
| Shop sign-in | `/:shop/login` |
| Home (dashboard and setup checklist) | `/:shop/admin/dashboard` |
| POS | `/:shop/admin/pos` |
| Sales and invoice detail | `/:shop/admin/sales`, `/:shop/admin/sales/:saleId` |
| Products | `/:shop/admin/products`, `/products/new`, `/products/:id` |
| Categories, brands, units, price lists | `/:shop/admin/products/categories`, `/products/brands`, `/products/units`, `/products/price-lists` |
| Product import | `/:shop/admin/products/import` |
| Barcode labels | `/:shop/admin/labels` |
| Inventory | `/:shop/admin/inventory`, `/inventory/adjustments`, `/inventory/counts`, `/inventory/serials`, `/inventory/batches` |
| Stock transfers | `/:shop/admin/transfers` |
| Purchases (PO and goods receiving) | `/:shop/admin/purchases`, `/purchases/new` |
| Suppliers and payables | `/:shop/admin/suppliers`, `/suppliers/:id`, `/supplier-payables` |
| Customers and khata (dues) | `/:shop/admin/customers`, `/customers/:id`, `/khata` |
| Public khata statement (no sign-in) | `/:shop/s/:token` |
| Promotions, gift cards, loyalty | `/:shop/admin/promotions`, `/promotions/:id`, `/gift-cards`, `/loyalty` |
| Cash drawer (register sessions, Z-report) | `/:shop/admin/cash`, `/cash/sessions/:id` |
| Online orders | `/:shop/admin/orders`, `/orders/new`, `/orders/:id`, `/orders/:id/edit` |
| Delivery (couriers, COD, zones, disputes) | `/:shop/admin/delivery`, `/delivery/cod`, `/delivery/couriers`, `/delivery/zones`, `/delivery/disputes` |
| Online store | `/:shop/admin/online-store`, `/editor`, `/pages`, `/navigation`, `/settings`, `/domain` |
| Reports, VAT centre, expenses, finance | `/:shop/admin/reports`, `/reports/:key`, `/reports/vat`, `/expenses`, `/finance` |
| Staff, roles and staff management | `/:shop/admin/staff`, `/staff/roles`, `/staff/attendance`, `/staff/leave`, `/staff/payroll`, `/staff/rules`, `/me` (own attendance and pay) |
| Plan and billing | `/:shop/admin/billing` |
| Settings (business, branches, tax, payments, receipts, printers, labels, SMS and more) | `/:shop/admin/settings`, `/settings/:section` |
| Notifications | `/:shop/admin/notifications` |
| Setup wizard | `/:shop/admin/onboarding` |

### Demo shops

| Shop | Business type | Plan | Admin URL |
|---|---|---|---|
| Selim Electronics | Electronics (IMEI, warranty, 2 branches) | Growth | `/selim-electronics/admin/dashboard` |
| Rang Fashion | Fashion (sizes and colours) | Starter (trial) | `/rang-fashion/admin/dashboard` |
| Shifa Pharmacy | Pharmacy (batches and expiry) | Business | `/shifa-pharmacy/admin/dashboard` |
| Sylhet Bazaar | Grocery (weighed items) | Lite (100 products) | `/sylhet-bazaar/admin/dashboard` |
| Any new slug, for example `nobin-store` | New shop | – | `/nobin-store/admin` opens the setup wizard |

Demo tips:
- Manager PIN: `1234`.
- POS shortcuts: F1 search, F2 customer, F3 discount, F4 hold, F6 held sales, F8 pay, F9 return.
- The **Demo** panel in the shop admin switches plan and status, verifies stock, restarts the setup wizard and resets the shop data.

### Super Admin (DevEngine platform)

| Page | Path |
|---|---|
| Super Admin sign-in (any email, any 6+ character password, TOTP code `123456`) | `/workspace` |
| Overview | `/workspace/dashboard` |
| Applications (new-shop verification) | `/workspace/applications` |
| Shops and Shop 360 | `/workspace/shops`, `/workspace/shops/:shopId` |
| Plans and plan builder | `/workspace/plans` |
| Feature catalogue, flags, add-ons | `/workspace/catalogue`, `/workspace/flags`, `/workspace/addons` |
| Billing (invoices, payments, coupons, dunning, revenue, reports) | `/workspace/billing` |
| Announcements | `/workspace/announcements` |
| Website content | `/workspace/content` |
| Support desk | `/workspace/support` |
| Store designs (themes, templates, palettes per plan) | `/workspace/store-designs` |
| Audit log | `/workspace/audit` |
| Platform team | `/workspace/team` |
| Platform settings | `/workspace/settings` |

### Storefront (customer website per shop)

| Page | Path |
|---|---|
| Shop home | `/:shop` (for example `/selim-electronics`) |
| Products, category, product | `/:shop/products`, `/:shop/c/:category`, `/:shop/p/:product` |
| Cart, checkout, order confirmation | `/:shop/cart`, `/:shop/checkout`, `/:shop/order/:orderNo` |
| Tracking, account | `/:shop/track`, `/:shop/account` |
| Pages, policies | `/:shop/pages/:page`, `/:shop/policies/shipping` (also `returns`, `privacy`, `terms`) |

## Work progress

**7 of 8 phases are done (all 7 UI phases).** Phases A to G build the UI with demo data; phase H adds the real backend.

| Phase | What it covers | Status |
|---|---|---|
| A. Foundation | Code split, responsive shell (phone, tablet, laptop, desktop), UI kit, Bangla/English, plan entitlement engine, mock data layer | ✅ Done |
| B. Super Admin | Plans and plan builder, feature catalogue, add-ons, Shop 360, overrides, lifecycle, billing with PDF/CSV reports, coupons, announcements, support, audit | ✅ Done |
| C. POS and catalogue | Setup wizard, Home checklist, POS (scanner, IMEI, split payment with TrxID, hold, returns, receipts), sales, products (variants, units, price lists, batches, bundles, import, labels), inventory (transfers, counts), purchases and suppliers | ✅ Done |
| D. Money and customers | Khata, supplier ledger, promotions, loyalty, gift cards, expenses, register sessions, reports, VAT (Mushak) | ✅ Done |
| E. Orders and delivery | Order inbox, smart paste, courier booking, COD risk, COD reconciliation, delivery zones, disputes | ✅ Done |
| F. Storefront | Public shop website, theme builder (8 themes, 8 templates, 16 palettes, plan-managed by Super Admin), checkout, tracking, customer accounts, SEO, domains | ✅ Done |
| G. Settings and polish | Tax, payments, SMS, printers and labels, staff and roles with manager PIN, staff management (attendance, leave, salary, payroll), merchant billing, notifications | ✅ Done |
| H. Backend and go-live | Infrastructure, database, APIs, jobs, integrations, testing, launch | ⏳ Next |

Each phase's status section (§10 of its document in [docs/](docs/README.md)) lists what was built and how it was checked. Quality checks so far: TypeScript has no errors, 242 unit tests pass, the production build passes, and browser sweeps at 390, 768, 1280 and 1600 px wide (every phase C, D, E, F and G route, all 37 reports; see each phase's §10 for which shops and widths) showed no layout or page errors.

## Run locally

Requires Node.js 22 or newer.

```bash
npm install
npm run dev      # http://localhost:8443 (or $PORT)
npm test         # unit tests (vitest)
npm run build    # production bundle
```

Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Approved product scope

### Staff POS and operations web app

The existing Figma Make application defines these connected areas:

1. Authentication and access
2. Business dashboard
3. POS / new sale
4. Sales and returns
5. Product catalog, categories, brands, variants, and units
6. Inventory, movements, adjustments, and low-stock awareness
7. Suppliers, purchases, supplier payables, and supplier payments
8. Customers, customer dues, collections, and returns
9. Online orders and delivery management
10. Expenses, finance, reports, and analytics
11. Employees, roles, permissions, notifications, audit activity, and settings

The product must retain the existing UI language: the black/white and neutral palette, typography, navigation shell, tables, forms, badges, icon style, spacing, and component patterns. Build integrations behind this UI; do not replace it with a new visual direction.

### Customer mobile app

Flutter will deliver the customer shopping experience on Android and iOS. Its first release includes authentication, catalog browsing and search, product detail, cart, addresses, checkout, online payment handoff, order history, delivery status, and notifications. It uses the same API and database as the staff application but can access customer-owned data only.

## Final implementation prompt

Use the following prompt as the starting instruction for every implementation phase.

> **Project:** Selim Electronics
>
> **Goal:** Turn the existing Figma Make POS UI into a secure, production-ready retail-management web application and build a connected Flutter customer app. Both clients must use one trusted backend, one relational source of truth, and the same business rules.
>
> **Do not alter the existing Figma UI design system.** Inspect the repository before editing. Preserve existing React routes, components, Tailwind styling, and screen intent. Integrate one approved module at a time.
>
> **Approved architecture:**
>
> - React + Vite + Tailwind CSS for the existing POS web frontend, hosted on Cloudflare Pages.
> - Flutter for the Android and iOS customer frontend.
> - Cloudflare Workers as the single versioned backend API (`/api/v1`).
> - Supabase PostgreSQL as the shared relational source of truth.
> - Supabase Auth for email/password, Google OAuth, verification, and password reset.
> - Supabase HTTPS Data API and PostgreSQL RPC functions for the initial Worker-to-database integration. Evaluate Cloudflare Hyperdrive only later; do not assume it is available on a free plan.
> - Cloudflare R2 for product photos, logos, invoices, and documents.
> - Firebase Cloud Messaging (FCM) for mobile and web push notifications.
> - SSLCommerz for online payments, beginning with sandbox checkout and server-side validation.
>
> **Non-negotiable rules:**
>
> - Never put service-role keys, database passwords, R2 credentials, FCM credentials, SSLCommerz secrets, or other privileged credentials in React or Flutter code.
> - Never give the browser or mobile client privileged database access. Workers must authenticate, authorize, validate, and execute protected business operations.
> - Do not trust a client-supplied role. Enforce authorization in Workers and PostgreSQL Row Level Security (RLS).
> - Manage schema changes with versioned migrations. Do not rely on manual database-only changes.
> - Use PostgreSQL transactions/RPC for atomic sales, purchase receiving, stock changes, returns, and payments.
> - Maintain append-only inventory movements. Do not mutate stock history.
> - Keep customer receivables separate from supplier payables. Keep operational expenses separate from stock purchases.
> - Preserve the historical unit cost captured on each purchase item.
> - Use idempotency keys for retryable financial operations, order creation, and payment callbacks.
> - Store money in BDT using a documented decimal precision and rounding policy; use `timestamptz` for timestamps and UUID identifiers where appropriate.
> - Keep R2 private by default. Validate MIME type, size, and image dimensions, use controlled upload/download access, and store object metadata in PostgreSQL.
> - Add authorization, failure-path, concurrency, and data-integrity tests before marking any module complete.
> - Use separate development, staging, and production configuration. Never commit real secrets or `.env` files.
>
> **Working method:**
>
> 1. Report relevant repository structure and the current feature state before code changes.
> 2. Propose the schema, API contract, migration, security model, and test plan for approval.
> 3. Implement in small, reviewable phases with migrations and tests.
> 4. Connect one business module at a time to the existing UI and verify its success, failure, retry, and authorization paths.
> 5. Document setup, required environment variables, deployment, rollback, and migration steps with placeholders only.
> 6. Do not claim a feature is complete until its acceptance criteria pass.

## Target architecture

```text
React POS web app ────────┐
                           ├── HTTPS ──> Cloudflare Workers API (/api/v1)
Flutter customer app ─────┘                    │
                                                ├── validate Supabase JWT / authorize role
                                                ├── Supabase REST + PostgreSQL RPC
                                                ├── private Cloudflare R2 files
                                                ├── FCM HTTP v1 notification requests
                                                └── SSLCommerz payment callbacks/verification

Supabase Auth ──> short-lived client access token ──> Worker validation
Supabase PostgreSQL ──> shared source of truth for staff and customers
```

The UI may use Supabase only for its public authentication configuration where necessary. All business data and privileged actions flow through Workers. Workers must independently validate the access token and permissions on every protected request.

## SaaS and multi-tenant expansion

Selim Electronics is now designed as a product that can serve many independent businesses, not only the original Selim Electronics store. The current UI includes a public SaaS landing page, pricing, trial onboarding, multi-branch operations, subscription management, and a separate platform Super Admin route (`/platform`). These are UI demonstrations only; no subscription, tenant, payment, or account data is yet persisted.

### Required tenant boundaries

- Every business is an `organisation` (tenant). Every protected business record carries an `organisation_id` and is filtered by it in both Workers authorization and PostgreSQL RLS.
- A tenant can own many `branches` / inventory locations, POS registers, employees, stock balances, cash accounts, subscriptions, and settings.
- A staff member is granted a tenant role plus a location scope. A location manager must not automatically see other branches, organisation-wide finance, subscription administration, or Super Admin data.
- Platform Super Admin is a separate platform-level role and UI. It must never be inferred from a tenant owner account or selected through public sign-up.
- Public trial signup creates an untrusted onboarding request first; backend validation, verified ownership, subscription state, and tenant provisioning happen server-side.

### Multi-location rules

1. Inventory balances are location-specific. A sale affects only the selling location.
2. Transfers require source, destination, requested/dispatched/received quantities, cost snapshot, status history, responsible staff and an audit event.
3. Source staff dispatch; destination staff receive full or partial quantities. In-transit stock must not be sellable twice.
4. Each register belongs to one branch, has a shift lifecycle, a cashier, opening/expected/actual tender totals, variances and close approval.
5. Reports can be scoped to a branch or consolidated at tenant level without mixing tenants.

### SaaS billing rules

- Plans define feature entitlements and measurable limits such as locations, registers, staff accounts, usage and support tier.
- Subscription status (`trialing`, `active`, `past_due`, `paused`, `canceled`) is server-controlled and audit logged.
- Customer-facing billing must support invoices, payment methods, upgrades, downgrades, cancellations and payment-retry communication.
- The billing provider sends verified webhooks to Workers; the browser must never be the authority for payment or plan status.
- Entitlements are checked on every protected capability, not only when the user visits the billing screen.

The UI direction follows established POS patterns: location-scoped roles and device controls, origin-to-destination stock transfer workflows, and self-service subscription billing. See Shopify's [POS permissions](https://help.shopify.com/en/manual/your-account/users/roles/permissions/pos-permissions) and [transfer workflow](https://help.shopify.com/en/manual/sell-in-person/shopify-pos/inventory-management/fulfilling-and-receiving-transfers), Lightspeed's [multi-location role guidance](https://retail-support.lightspeedhq.com/hc/en-us/articles/229129608-Setting-up-employee-roles-and-access), and Stripe's [billing portal overview](https://support.stripe.com/questions/billing-customer-portal?locale=en-GB).

## Data foundation

Start with normalized PostgreSQL tables, foreign keys, unique constraints, indexes, RLS policies, and migrations. The initial domain proposal is:

| Domain | Initial tables |
| --- | --- |
| Platform / tenancy | `organisations`, `organisation_members`, `branches`, `registers`, `register_shifts`, `plans`, `plan_features`, `subscriptions`, `subscription_items`, `billing_customers`, `billing_invoices`, `billing_events`, `feature_flags` |
| Identity and access | `profiles`, `roles`, `permissions`, `role_permissions`, `user_roles`, `employee_profiles`, `device_tokens` |
| Catalog | `categories`, `brands`, `products`, `product_images`, `product_variants`, `units` |
| Inventory | `inventory_locations`, `inventory_balances`, `inventory_movements`, `stock_adjustments`, `stock_adjustment_items`, `stock_transfers`, `stock_transfer_items`, `stock_transfer_receipts` |
| Procurement | `suppliers`, `purchases`, `purchase_items`, `supplier_payments`, `supplier_returns` |
| Sales and customers | `customers`, `sales`, `sale_items`, `sale_payments`, `customer_collections`, `customer_returns` |
| Online commerce | `carts`, `cart_items`, `addresses`, `orders`, `order_items`, `order_status_history`, `deliveries` |
| Finance | `expenses`, `expense_categories`, `cash_accounts`, `financial_transactions`, `payment_methods` |
| Operations | `notifications`, `audit_logs`, `app_settings`, `business_profile` |

Before generating the first migration, review and approve the ERD, naming convention, money model, inventory-location model, status enums, audit model, retention needs, and RLS policy matrix.

### Integrity rules

- A completed sale/order and its stock deduction must commit or fail together.
- Payment, collection, purchase, return, adjustment, and transfer flows must create traceable source records plus financial or inventory entries exactly once.
- Reports aggregate source transactions; reports must never create duplicate accounting entries.
- Every financial and stock-changing action needs an actor, timestamp, source document/reference, and audit record.
- Payment verification is server-side. A redirect or client success screen is never proof of payment.

## API contract direction

Workers expose JSON endpoints under `/api/v1`. Route handlers remain thin: validate input, verify token, authorize, call a service/RPC, then return a consistent error or success shape. Generate or share typed contracts between the web and Flutter clients where practical.

| Module | Initial endpoints / operations |
| --- | --- |
| Profile and permission | `GET /me`, `PATCH /me`, `GET /permissions` |
| Products | `GET /products`, `POST /products`, `PATCH /products/:id`, controlled image upload authorization |
| Inventory | `GET /inventory`, `POST /stock-adjustments`, `GET /inventory/movements` |
| Purchases | `POST /purchases`, `POST /purchases/:id/receive`, `POST /supplier-payments` |
| POS sales | `POST /sales`, `GET /sales/:id`, `POST /sales/:id/payments`, `POST /sales/:id/returns` |
| Customers | `GET /customers`, `POST /customers`, `GET /customers/:id/ledger` |
| Online orders | `POST /orders`, `GET /orders`, `PATCH /orders/:id/status` |
| Delivery | `POST /deliveries`, `PATCH /deliveries/:id/status` |
| Finance and reports | `GET /reports/sales`, `GET /reports/finance`, `GET /reports/inventory` |
| Notifications | `POST /notifications/register-device`, `POST /notifications/test` (admin only) |
| Payments | `POST /payments/sslcommerz/initiate`, `POST /payments/sslcommerz/callback` |

The full request/response schemas, validation errors, pagination, filtering, sorting, idempotency header, and authorization requirement must be approved before implementation of each endpoint group.

## Roles and access model

| Role | Intended access |
| --- | --- |
| Owner | Full business access, settings, finance, employees, roles, and reports. |
| Manager | Operational access constrained by owner-configured permissions. |
| Cashier | POS sales, customer lookup, and allowed payment collection only. |
| Inventory staff | Authorized catalog, receiving, stock, transfer, and adjustment work. |
| Delivery staff | Assigned deliveries and only the related order/customer details. |
| Customer | Only their own profile, addresses, cart, orders, payments, and support requests. |

Employee roles are assigned by an authorized owner/administrator; public sign-up must never select an employee role. The recommended onboarding model is invitation-only staff accounts and self-registration for customers.

## Environment and secret policy

Do not create or commit real environment files during review. When implementation starts, create a documented `.env.example` that contains placeholders only, and configure privileged values in Cloudflare Worker secrets.

| Variable / setting | Location | Rule |
| --- | --- | --- |
| `SUPABASE_URL` | Worker config; public client config only if required for Auth | Project URL, not a password. |
| `SUPABASE_ANON_KEY` or publishable key | Client config when required for Auth | Public key only; RLS remains mandatory. |
| `SUPABASE_SERVICE_ROLE_KEY` | Worker secret only, if needed | Never expose to a client. |
| Google OAuth client ID / secret | Supabase and Google Cloud configuration | Protect client secret and configure exact redirects. |
| R2 account ID / bucket name | Worker config | Identifiers only; bucket stays private by default. |
| R2 access key / secret | Worker secret | Never expose to a client. |
| FCM credentials | Worker secret or secure service identity | Use FCM HTTP v1; never ship a private key. |
| SSLCommerz store ID / password | Worker secret | Sandbox first, production credentials only after onboarding. |
| `APP_ORIGIN` / allowed CORS origins | Worker config | Allow known origins only. |

## Phased delivery plan

| Phase | Deliverables | Approval / acceptance gate |
| --- | --- | --- |
| 0. Accounts and environments | Cloudflare, Supabase, Firebase, Google OAuth; local and staging configuration plan | Secrets are safely located; intended environments can connect. |
| 1. Database foundation | ERD, migrations, constraints, indexes, seed data, RLS matrix, and test roles | Migrations are repeatable; unauthorized roles cannot read/write protected data. |
| 2. Authentication | Email/password, Google OAuth, verification, reset, profile creation, staff provisioning | Customer and employee sign-in work; role assignment is server-controlled. |
| 3. Worker API foundation | Routing, JWT validation, CORS, error format, logs, Supabase access | Valid protected requests succeed; invalid or unauthorized requests fail safely. |
| 4. POS integration | Products, customers, purchasing, stock, POS sales, payments | A test sale updates inventory and payment/due records atomically. |
| 5. Customer app integration | Catalog, search, cart, checkout, addresses, order history | Customers see live data and cannot reach staff-only records. |
| 6. Storage | R2 authorization, image validation, metadata, controlled delivery URLs | Authorized upload works; private assets cannot be overwritten/read without access. |
| 7. Notifications | FCM token registration and event-triggered messages | Test events reach only correct test devices. |
| 8. Payments | SSLCommerz sandbox initiation, callback validation, reconciliation, idempotency | Success, failure, cancel, timeout, duplicate callback, and mismatch cases reconcile correctly. |
| 9. QA and launch readiness | Security, concurrency, backup/restore, monitoring, production configuration | Critical flows pass, restoration is tested, domain and runbook are ready. |

## Test strategy

Every phase includes automated tests and a human acceptance checklist for:

- Authentication: registration, verification, login, Google sign-in, reset, expired token, and logout.
- Authorization: customer vs. POS, cashier vs. owner settings, delivery staff vs. unassigned orders, and RLS policy checks.
- Inventory: purchase receiving, POS sale, online order, return, adjustment, and concurrent-sale scenarios.
- Finance: partial payment, customer dues, supplier payables, collections, expenses, and report reconciliation.
- Payments: SSLCommerz success, failure, cancellation, timeout, invalid callback, duplicate callback, and amount mismatch.
- Notifications: intended recipient, denied permission, stale token, duplicate event, and preferences.
- Storage: unsupported type, oversized asset, private access, replacement, deletion, and unauthorized request.
- Reliability: API retries, network loss, database error, duplicate submission, recovery, backup, and restore.

## Decisions required before implementation

The following must be explicitly confirmed in review before Phase 0/1 begins:

1. Supabase region after measuring availability and latency from Bangladesh.
2. Production domain and subdomains, for example `pos.example.com` and `api.example.com`.
3. Staff onboarding model and secure first-owner provisioning process.
4. Inventory model: a single location first or multiple locations from day one.
5. Bangladesh tax/VAT, invoice, receipt, and reporting requirements.
6. SSLCommerz merchant onboarding, production callback URLs, and refund/settlement expectations.
7. Data retention, audit log access, backup frequency, restore objective, and production support expectations.
8. Which reports and finance rules need accountant review before launch.

## Immediate next task after approval

Do not build business features yet. The first reviewed implementation package should contain only:

1. Repository and UI integration assessment.
2. Infrastructure setup checklist for Cloudflare, Supabase, Firebase, and Google OAuth.
3. Placeholder-only `.env.example` and environment ownership documentation.
4. Initial ERD/schema proposal, RLS/permissions matrix, enum/status proposal, and migration convention.
5. Versioned API contract including response format, validation, authentication, authorization, pagination, errors, and idempotency behavior.
6. Phase 1 migration/test plan and rollback procedure.

Implementation begins only after that package is reviewed and approved.

## Deployment and cost posture

The project starts free-tier-first for development and controlled testing. Provider limits, pricing, regional availability, and feature eligibility must be checked immediately before each deployment decision. Free plans are not a substitute for production uptime, reliable backups, support, or financial-system safeguards.

Upgrade before production when database availability/backups, Worker capacity, Pages deployment needs, R2 usage, or business risk exceeds the selected free-tier guarantees. Review Cloudflare, Supabase, Firebase, and SSLCommerz documentation before production configuration.
