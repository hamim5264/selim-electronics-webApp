# DevEngine POS: engineering handbook

This folder holds everything a new developer needs to continue DevEngine POS. Read the files in order.

| # | File | What it covers |
|---|---|---|
| 0 | [00-architecture.md](00-architecture.md) | Product, system architecture, repo layout, routing, multi-tenancy, data and money rules, the **entitlement engine**, auth and roles, API conventions, security, coding rules |
| 1 | [platform-ui-plan.md](platform-ui-plan.md) | The approved product plan: market gaps, plans and pricing, module list |
| A | [phase-A-foundation.md](phase-A-foundation.md) | Code split, responsive shell, shared UI kit, i18n (Bangla/English), entitlement engine in the UI, mock data layer |
| B | [phase-B-super-admin.md](phase-B-super-admin.md) | Super Admin: plan builder, feature catalogue, add-ons, Shop 360, overrides, lifecycle, billing, coupons, announcements, support, audit |
| C | [phase-C-pos-catalog-inventory.md](phase-C-pos-catalog-inventory.md) | Onboarding wizard, POS, products (variants, units, price lists, IMEI, batches), inventory, purchases |
| D | [phase-D-money-customers.md](phase-D-money-customers.md) | Khata (customer credit), suppliers, promotions, loyalty, gift cards, expenses, register sessions, reports, VAT (Mushak) |
| E | [phase-E-orders-delivery.md](phase-E-orders-delivery.md) | Order inbox, courier booking, COD risk score, COD reconciliation, delivery zones |
| F | [phase-F-storefront.md](phase-F-storefront.md) | Per-shop public website, theme builder, checkout, tracking, customer accounts, SEO, domains |
| G | [phase-G-settings-polish.md](phase-G-settings-polish.md) | Tax, payments, SMS, printers and labels, staff and roles, merchant plan and billing, responsive QA |
| H | [phase-H-backend-go-live.md](phase-H-backend-go-live.md) | Turning the UI prototype into a real product on NestJS + PostgreSQL + Prisma + Redis (VPS, Docker Compose): RLS, auth, APIs, offline POS, jobs, integrations, Next.js storefront, testing, launch |
| – | [phase-1-foundation.md](phase-1-foundation.md) | Earlier audit (historical). The route map and safety rules in it still apply |

## Current status (10 Dec 2026)

- **UI prototype.** Everything runs in the browser with mock data saved in `localStorage`. There is **no backend** yet.
- **Shipped:** landing page with the product tour, business registration, shop sign-in, Super Admin workspace (phase B: plans, shops, billing, support, audit), shop admin (first version), and a basic storefront.
- **Phase A (foundation) is done**; see the status table at the end of phase-A-foundation.md.
- **Phase B (Super Admin control centre) is done**; see §10 of phase-B-super-admin.md. Sign in at `/workspace` with TOTP `123456`.
- **Phase C (onboarding, POS, products, inventory, purchases) is done**; see §10 of phase-C-pos-catalog-inventory.md. Shop data lives in `devengine_shop_v1_<tenantId>`; every write is a pure transaction in `src/data/shop/core.ts`.
- **Phase D (khata, supplier ledger, promotions, gift cards, loyalty, expenses, register sessions, reports, VAT) is done**; see §10 of phase-D-money-customers.md. The public khata statement is at `/:shop/s/:token`.
- **Phase E (online orders, courier booking, COD risk, COD reconciliation, delivery zones) is done**; see §10 of phase-E-orders-delivery.md.
- **Phase F (storefront and theme builder) is done**; see §10 of phase-F-storefront.md.
- **Phase G (settings, staff and roles, merchant billing, notifications, printing) is done**; see §10 of phase-G-settings-polish.md. Shop data is at schema 5.
- **Next:** phase H (backend and go-live), worked from the handbook in [`backend/`](../backend/README.md).

## How each phase file is laid out

Every phase document uses the same sections:

1. **Goal and outcome**: what exists when the phase is done.
2. **Scope**: what is in and what is out.
3. **Routes and screens**, including the layout at each breakpoint.
4. **Frontend implementation**: files, components, types, mock state.
5. **Business rules**: the logic that must hold in the UI now and on the server later.
6. **Backend design**: tables, RLS, API endpoints, background jobs, events. These are built in phase H; the UI is shaped to match them now.
7. **Entitlements**: the feature and limit keys the phase uses.
8. **Acceptance checklist**: how to know the phase is done.
9. **Open questions and risks.**

## Golden rules

- **No secrets in client code.** No real payment, SMS or courier keys in the frontend, ever.
- **Mock buttons are not real operations.** Every write goes through one data-access layer (`src/data/`). That way, swapping mock data for the real API is a change in one place.
- **Gate features by entitlement keys.** Never write `if plan === "growth"`.
- **Money is an integer in paisa.** Never use floats.
- **Check every screen at 390, 768, 1280 and 1600 px** before calling it done.
- **Commit only working builds.** `npx tsc --noEmit -p .` and `npm run build` must pass.
- **Follow `AGENTS.md`.** Use double quotes for strings with apostrophes, default exports, and global CSS only in `src/index.css`.
