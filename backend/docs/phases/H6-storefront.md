# H6 · Storefront

**Status:** ◐ built and tested locally; staging parts wait for H10 and the SSLCommerz account · **Depends on:** H5 · **Unblocks:** online sales in production

**Goal:** each shop's public online store runs as a server-rendered **Next.js** app on its subdomain or own domain, with themes, templates and palettes as managed by Super Admin, COD checkout with OTP and online payment through SSLCommerz (sandbox).

**Read first:** phase F §6 and §10 (incl. §10.8 themes, templates, palettes per plan); design §11.1 (payments), §11.3 (custom domains), §7.1 (store customers). Prototype: `src/storefront/*`, `src/merchant/online-store/*`, `src/data/shop/storefront*.ts`, `phaseF.test.ts`.

---

**From H5:** orders are on the server. Checkout should create them with the same service as `POST /orders` (source `storefront`), which resolves prices, the delivery charge, COD risk, the monthly limit and stock. The status `pending_payment` exists but nothing sets it yet: add the payment session, the 30-minute expiry and the step to `new` or `confirmed`. Coupons and promotions are not applied to orders yet (use `POST /promotions/preview` with channel `online`). The tracking page (`/{slug}/track/{token}`, `GET /store/:slug/track/:token`) is ready to move into Next.js.

## Tables

`storefronts` (settings, menus, draft, live theme), `theme_versions`, `store_pages`, `domains`, `store_customers`, `store_sessions`, `store_addresses`, `wishlists`, `payment_gateways`, `payment_sessions`, `store_visits`, and platform-wide `store_status` (is it live, which designs) and `design_items` (plans, extra shops, hidden, badge). Codes by SMS use `otp_codes`.

## Endpoints (main ones)

- **Public**, the shop in the path (`/store/:slug/…`; the Next.js app works the shop out from the host with `GET /store/resolve?host=`): `info`, `home`, `products`, `products/:handle`, `pages/:page`, `delivery`, `sitemap`, `visit`, `cart`, `quote`, `checkout`, `orders/:token`, `track`, `otp`, `otp/verify`, `logout`, `account`, `wishlist/:productId`, `addresses/:id`
- **Payments:** `POST /store/:slug/payments/:token/start` · SSLCommerz's IPN and return addresses with a token per session; both call the Validation API
- **Shop admin** (`/t/:slug/…`): `storefront` (GET, `settings`, `menus`, `draft`, `preview`, `publish`, `unpublish`, `versions/:id/restore`, `stats`, `gateway`) · `store-pages/:id` · `domains` (add, `check`, remove) · `POST /orders/:id/refunded`
- **Super Admin:** `PUT /platform/designs` · `PUT /platform/settings/content` · public `GET /site` (DevEngine's landing page)
- **Internal:** `GET /internal/domains/allow?domain=` (Caddy) · the storefront's own `POST /api/revalidate`

## Tasks

- [x] `storefront/` Next.js app (App Router) in the workspaces; screens and themes moved to `packages/storefront-ui`, shared with the demo and the theme editor; cached product pages; Open Graph tags and JSON-LD; sitemap and robots.
- [x] Host routing: `<shop>.<domain>` and verified custom domains → shop; the web app's `/:shop` addresses go to the shop's website.
- [x] Theme, template and palette checks on publish (locked ones can be previewed, not published). A shop keeps what is already live.
- [x] Checkout: prices from the server (`409 price_changed`), stock, COD risk, SMS code, Turnstile, coupons and online offers; creates the order through the H5 service.
- [x] SSLCommerz per shop: session → IPN → Validation API → amount, currency and `tran_id` → risky payments on hold; raw answer stored; unpaid orders end after 30 minutes, after asking the gateway once more.
- [x] Custom domains: CNAME + TXT check every 10 minutes, nightly re-check, the `allow` endpoint. (Certificates: Caddy, H10.)
- [x] Web: online store screens in API mode.
- [x] Super Admin: Overview, Store designs and Website content on the server; landing page and platform notice from `GET /site`.

## Tests

- Fixtures from `phaseF.test.ts` (checkout rules, OTP gating, payment expiry, theme entitlements).
- Payments: a forged success redirect without a validated IPN never marks an order paid; a duplicated IPN is processed once.
- The `ask` endpoint refuses unverified and unknown domains.

## Exit criteria

- [x] Product pages render on the server with correct Open Graph tags.
- [ ] Lighthouse mobile ≥ 90 on a product page in staging (moved here from phase F).
- [ ] COD (with OTP) and SSLCommerz sandbox checkouts work end to end in staging, and the orders appear in the admin inbox.
- [ ] A custom domain verifies and gets a certificate in staging.

## Notes

**How it was checked (16 Dec 2026):** 849 backend, 276 web and 41 core tests; worker started; no drift. In Chrome against a fake SSLCommerz: COD with SMS code, online payment failed then paid, order page, account, publish and restore (live at once), settings, pages, domain add/check/remove, "gave it back", cashier without access, Super Admin designs, matrix, website content and landing page; the demo unchanged. Widths 390, 768, 1280, 1600; English and Bangla. Lighthouse mobile, local production build: product 100, home 99 (accessibility 100).

**Different from the plan, on purpose:**
- The public API has the shop in the path, not in the host: one API host name, and the storefront forwards the calls.
- Menus are part of `storefronts`. There are no product reviews (nobody could check them) and no "tell me when it is back": the product page asks on WhatsApp instead.
- The checkout doesn't ask *which* wallet or card: SSLCommerz's page does.
- Gateway keys are in Online store → Settings; Settings → Payments links there.
- New shops ask for an SMS code on cash-on-delivery orders. These SMS count in the month's SMS limit.
- If Cloudflare's captcha service itself is down, customers can still buy (rate limits stay).
- The old tracking page moved: `/order/<token>` on the shop's website.
- Super Admin → Overview shows no revenue yet: there are no invoices before H8, so it says "plan value".

**Can't be checked on this computer (H10 or the owner's accounts):** SSLCommerz's real sandbox, Turnstile, real DNS and certificates, real SMS, Lighthouse in staging, CI.
