# H8 · DevEngine billing

**Status:** ☐ not started · **Depends on:** H1 · **Unblocks:** paid plans at launch

**Goal:** DevEngine charges shops for their plans and add-ons: invoices, payments (manual first, then gateway), coupons, renewals, dunning and the account lifecycle (trial → active → past due → restricted → suspended), enforced by the server.

**Read first:** phase B §5–§6 (billing, subscriptions, lifecycle, coupons, proration); phase G billing screens; design §11.2. Prototype: `src/workspace/logic.ts` (proration), lifecycle simulator, `src/merchant/billing/*`, `src/workspace/sections/*` billing parts.

---

## Tables

`subscriptions` and `subscription_events` (from H1, now driven by jobs), `platform_invoices`, `platform_invoice_lines`, `platform_payments`, `platform_coupons`, `coupon_redemptions`, `sms_credit_packs` (credits bought through billing).

## Endpoints (main ones)

- Shop: `/t/:slug/billing` (plan, usage, next invoice, history) · `POST /billing/change-plan` (preview with proration from `@devengine/core`, then confirm; downgrades blocked by usage) · `POST /billing/auto-renew` (consent with date) · `GET /billing/invoices/:id` (PDF) · `POST /billing/invoices/:id/pay` (gateway link)
- Platform: `/platform/invoices` · `POST /platform/invoices/:id/payments` (record a manual bKash/bank payment) · `/platform/coupons` · `/platform/tenants/:id/lifecycle` (manual moves, audited)
- `POST /hooks/sslcommerz-billing/:token`, `/hooks/bkash-billing/:token` (DevEngine's own accounts)

## Tasks

- [ ] Schema + migration (platform tables; shop-visible data through views with a tenant policy).
- [ ] Invoice generation per cycle (monthly, yearly), with add-ons and coupons; numbering gapless.
- [ ] Manual payment flow first: Super Admin records the payment → invoice paid → subscription extended → lifecycle back to active. Gateway payment (DevEngine's SSLCommerz/bKash) when the merchant accounts exist.
- [ ] Jobs: `billing.renew` and `billing.dunning` (hourly): renewal invoices, grace period, restricted (read-only), suspended; reminders by SMS/email; each transition writes `subscription_events` and is audited.
- [ ] Lifecycle enforcement already lives in the H1 `LifecycleGuard`; here it's driven by real dates.
- [ ] Web: billing screens (shop) and billing sections (Super Admin) in API mode.

## Tests

- Proration fixtures from the prototype (`workspace/logic.ts` tests).
- Lifecycle with a shifted clock: trial → past_due → restricted → paid → active; read-only blocks writes but allows reads and payments.
- A downgrade that would exceed a limit is refused with the reason.

## Exit criteria

- [ ] Full lifecycle in staging with a shifted clock: trial → past_due → restricted → paid → active.
- [ ] A manual payment recorded in Super Admin reactivates the shop immediately.
- [ ] Billing screens work in API mode.

## Notes
