# H6 · Storefront

**Status:** ☐ not started · **Depends on:** H5 · **Unblocks:** online sales in production

**Goal:** each shop's public online store runs as a server-rendered **Next.js** app on its subdomain or own domain, with themes, templates and palettes as managed by Super Admin, COD checkout with OTP and online payment through SSLCommerz (sandbox).

**Read first:** phase F §6 and §10 (incl. §10.8 themes, templates, palettes per plan); design §11.1 (payments), §11.3 (custom domains), §7.1 (store customers). Prototype: `src/storefront/*`, `src/merchant/online-store/*`, `src/data/shop/storefront*.ts`, `phaseF.test.ts`.

---

## Tables

`storefronts` (status, settings, published theme, draft), `theme_versions`, `store_pages`, `store_menus`, `domains`, `store_customers`, `wishlists`, `payment_sessions`, `product_reviews` (if enabled), and on the platform side `design_items` (themes, templates, palettes: plan inclusion, per-shop grants, hidden, badges). Uses `otp_codes` (purpose `store_login` / `checkout`).

## Endpoints (main ones)

- Public, shop from the host: `GET /store/home`, `/store/products` (list, filters), `/store/products/:slug`, `/store/pages/:slug`, `/store/menus`, `POST /store/otp/send`, `POST /store/otp/verify`, `POST /store/checkout` (idempotent; COD or online), `GET /store/orders/:id` (customer's own), `/store/wishlist`
- Payments: `POST /store/payments/:sessionId/start` (SSLCommerz session) · `POST /hooks/sslcommerz/:token` (IPN → **always** call the Validation API) · success/fail/cancel redirects that only show status
- Admin: `/t/:slug/storefront` (settings, theme draft, publish, versions, restore) · `/t/:slug/store-pages` · `/t/:slug/domains` (add, verify, remove)
- Platform: `/platform/designs` (themes, templates, palettes; plan matrix)
- Internal: `GET /internal/domains/allow?domain=` (Caddy on-demand TLS check; only verified domains)

## Tasks

- [ ] `storefront/` Next.js app (App Router) in the workspaces; reuses the current storefront components and theme code from `src/storefront/` (moved into a shared place, not copied); ISR/cache for product pages; Open Graph tags for Facebook/WhatsApp previews.
- [ ] Host routing: `<shop>.<domain>` and verified custom domains → tenant; `/:shop` prototype paths redirect.
- [ ] Theme, template and palette entitlement checks on publish (locked items can be previewed, not published).
- [ ] Checkout: server re-prices the cart (`409 price_changed`), stock check, risk check (high-risk phones must verify OTP), Turnstile on OTP and checkout, creates an order through the H5 service.
- [ ] SSLCommerz per shop (credentials in `tenant_secrets`): session → IPN → Validation API → amount/currency/`tran_id` check → `risk_level=1` puts the order on hold; raw payload stored; `payments.expire` cancels unpaid orders after 30 min.
- [ ] Custom domains: CNAME + TXT verification job; Caddy on-demand TLS with the `ask` endpoint.
- [ ] Web: online store admin screens in API mode.

## Tests

- Fixtures from `phaseF.test.ts` (checkout rules, OTP gating, payment expiry, theme entitlements).
- Payments: a forged success redirect without a validated IPN never marks an order paid; a duplicated IPN is processed once.
- The `ask` endpoint refuses unverified and unknown domains.

## Exit criteria

- [ ] Product pages render on the server with correct Open Graph tags.
- [ ] Lighthouse mobile ≥ 90 on a product page in staging (moved here from phase F).
- [ ] COD (with OTP) and SSLCommerz sandbox checkouts work end to end in staging, and the orders appear in the admin inbox.
- [ ] A custom domain verifies and gets a certificate in staging.

## Notes
