# DevEngine POS

**Live web app:** https://hamim5264.github.io/selim-electronics-webApp/

DevEngine POS is a multi-tenant SaaS retail platform for Bangladesh, owned by DevEngine. Selim Electronics is one example shop (tenant), not the platform's identity. The platform has three parts:

- A **React + Vite + Tailwind CSS web app** in this repository: marketing site, shop admin with POS, Super Admin console and per-shop storefronts.
- A future **Flutter app**: for shops and cashiers first, for customers later.
- One secure shared backend (NestJS + PostgreSQL + Prisma + Redis on a VPS), planned for phase H. See [docs/phase-H-backend-go-live.md](docs/phase-H-backend-go-live.md) for the design and [backend/](backend/README.md) for the working handbook and progress.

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

**7 of 8 phases are done: the UI is complete (phases A to G, including the accessibility, Bangla and plan checks of the finish pass).** Phase H adds the real backend: step H0 (foundation) is done locally, H1 is next. Progress lives in [backend/PLAN.md](backend/PLAN.md).

| Phase | What it covers | Status |
|---|---|---|
| A. Foundation | Code split, responsive shell (phone, tablet, laptop, desktop), UI kit, Bangla/English, plan entitlement engine, mock data layer | ✅ Done |
| B. Super Admin | Plans and plan builder, feature catalogue, add-ons, Shop 360, overrides, lifecycle, billing with PDF/CSV reports, coupons, announcements, support, audit | ✅ Done |
| C. POS and catalogue | Setup wizard, Home checklist, POS (scanner, IMEI, split payment with TrxID, hold, returns, receipts), sales, products (variants, units, price lists, batches, bundles, import, labels), inventory (transfers, counts), purchases and suppliers | ✅ Done |
| D. Money and customers | Khata, supplier ledger, promotions, loyalty, gift cards, expenses, register sessions, reports, VAT (Mushak) | ✅ Done |
| E. Orders and delivery | Order inbox, smart paste, courier booking, COD risk, COD reconciliation, delivery zones, disputes | ✅ Done |
| F. Storefront | Public shop website, theme builder (8 themes, 8 templates, 16 palettes, plan-managed by Super Admin), checkout, tracking, customer accounts, SEO, domains | ✅ Done |
| G. Settings and polish | Tax, payments, SMS, printers and labels, staff and roles with manager PIN, staff management (attendance, leave, salary, payroll), merchant billing, notifications | ✅ Done |
| H. Backend and go-live | NestJS + PostgreSQL + Prisma + Redis on a VPS: database with row-level security, auth, APIs, offline POS sync, jobs, integrations, Next.js storefront, testing, launch | ⏳ Next (plan ready) |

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
> - React + Vite + Tailwind CSS for the existing admin, POS and Super Admin web app (single-page app).
> - Next.js for the public storefront (server-rendered shop pages), reusing the existing storefront components.
> - Flutter for mobile: a shop/POS app first, a customer app later.
> - NestJS + TypeScript as the single versioned backend API (`/api/v1`), with a BullMQ worker for background jobs.
> - PostgreSQL as the shared relational source of truth, accessed through Prisma; row-level security forced on every tenant table.
> - Redis for queues, rate limits and live-update fan-out.
> - The API's own auth module: phone + password with OTP, rotating refresh tokens, staff PINs on registered devices, 2FA for Super Admin.
> - Cloudflare R2 for product photos, logos, invoices, and documents.
> - Firebase Cloud Messaging (FCM) for mobile and web push notifications.
> - SSLCommerz and bKash for online payments, beginning with sandbox checkout and server-side validation.
> - Docker Compose on a Hostinger VPS behind Caddy and Cloudflare; Sentry for errors; offsite backups with point-in-time recovery.
>
> **Non-negotiable rules:**
>
> - Never put service-role keys, database passwords, R2 credentials, FCM credentials, SSLCommerz secrets, or other privileged credentials in React or Flutter code.
> - Never give the browser or mobile client database access. The API must authenticate, authorize, validate, and execute protected business operations.
> - Do not trust a client-supplied role. Enforce authorization in the API and PostgreSQL Row Level Security (RLS).
> - Manage schema changes with versioned migrations. Do not rely on manual database-only changes.
> - Use PostgreSQL transactions for atomic sales, purchase receiving, stock changes, returns, and payments.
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
Admin web app (React + Vite) ──┐
Storefront (Next.js) ──────────┼── HTTPS ──> Cloudflare ──> Caddy ──> NestJS API (/api/v1) ×2
Flutter apps ──────────────────┘                                        │
                                                                         ├── auth, tenant, entitlement, permission guards
                                                                         ├── PostgreSQL (Prisma, RLS per tenant)
                                                                         ├── Redis + BullMQ worker (jobs, schedules, SSE fan-out)
                                                                         ├── Cloudflare R2 (files)
                                                                         └── SSLCommerz / bKash / couriers / SMS / FCM
```

All business data and privileged actions flow through the API, which validates the access token and permissions on every protected request. The full plan, build order and launch checklist are in [docs/phase-H-backend-go-live.md](docs/phase-H-backend-go-live.md).

## SaaS and multi-tenant expansion

Selim Electronics is now designed as a product that can serve many independent businesses, not only the original Selim Electronics store. The current UI includes a public SaaS landing page, pricing, trial onboarding, multi-branch operations, subscription management, and a separate platform Super Admin route (`/platform`). These are UI demonstrations only; no subscription, tenant, payment, or account data is yet persisted.

### Required tenant boundaries

- Every business is an `organisation` (tenant). Every protected business record carries an `organisation_id` and is filtered by it in both API authorization and PostgreSQL RLS.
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
- The billing provider sends verified webhooks to the API; the browser must never be the authority for payment or plan status.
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

The API exposes JSON endpoints under `/api/v1`. Route handlers remain thin: validate input, verify token, authorize, call a service, then return a consistent error or success shape. Generate or share typed contracts between the web and Flutter clients where practical.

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

Never commit real secrets or `.env` files. When implementation starts, add a placeholder-only `.env.example`. Real values live in a root-only `.env` on each server (staging and production have separate values). Shop gateway and courier credentials are stored encrypted in the database (phase H §11.1). Browser and Flutter code only ever hold public configuration (API URL, Sentry DSN, Turnstile site key).

## Delivery plan, decisions and deployment

The backend is built in steps H0–H10 (foundation, identity and platform, catalogue and stock, sales and offline POS, money, orders and delivery, storefront, settings and HR, billing, reports and VAT, hardening). The steps, their exit criteria, the test strategy, backups, monitoring, the launch checklist and the open decisions (domain, Hostinger region, SMS provider, merchant accounts) are all in [docs/phase-H-backend-go-live.md](docs/phase-H-backend-go-live.md).
