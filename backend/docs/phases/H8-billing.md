# H8 · DevEngine billing

**Status:** ◐ built and tested locally (staging and a real SSLCommerz store open) · **Depends on:** H1 · **Unblocks:** paid plans at launch

**Goal:** DevEngine charges shops for their plans and add-ons: invoices, payments (manual first, then gateway), coupons, renewals, dunning and the account lifecycle (trial → active → past due → restricted → suspended), enforced by the server.

**Read first:** phase B §5–§6 (billing, subscriptions, lifecycle, coupons, proration); phase G billing screens; design §11.2. Prototype: `src/workspace/logic.ts` (proration), lifecycle simulator, `src/merchant/billing/*`, `src/workspace/sections/*` billing parts.

---

## Design

**One transaction.** Billing changes `tenants`, the billing tables, the shop's SMS credits and its notices together, so it runs in `TenantDb.runBilling(tenantId, …)`: the shop's scope *and* platform mode in one transaction, with `afterCommit` and Idempotency-Key. Every query on a platform-managed table there filters by `tenantId` (ADR-009). Each such transaction first locks the shop's `subscriptions` row.

**Tables.** The shop reads its own rows; only platform mode writes them (restrictive policies).

| Table | Holds |
|---|---|
| `subscriptions` | one per shop: cycle, next cycle, anchor day, credit balance, auto-renew with consent (when, which text, who), cancellation |
| `platform_invoices` | number without gaps (`DE-2026-00001`), kind (`subscription`, `upgrade`, `addon`, `sms`, `change`), period, lines, money (fixed by a trigger), what paying it does (`effect`), issuer and buyer as they were |
| `platform_payments` | money received (ledger; a refund is a reversing row) |
| `billing_credit_ledger` | the shop's credit with DevEngine; the balance is on `subscriptions` |
| `payment_attempts` | gateway sessions, and "I have paid" claims with a TrxID |
| `platform_coupons`, `coupon_redemptions` | one coupon per shop at a time, each coupon once per shop |
| `platform_counters` | invoice numbers |
| `sms_senders` | the sender name a shop asked for |

`subscription_events` (H1) keeps every lifecycle move. SMS packs are the one-time add-ons that give SMS (`ad_sms`), so Super Admin edits their price with the other add-ons.

**Renewal.** The invoice comes `max(reminderDays)` days before the period (or trial) ends and is due at that moment. A plan that costs nothing rolls on without one. One open renewal per shop; when plan, add-ons, cycle or coupon change it is voided and made again with the same due date. No debt piles up: a restricted shop owes one period.

**Dunning** (hourly job, moves and reminders only 10:00–20:00 Dhaka): trial over → restricted; due date passed → past_due; `graceDays` later → restricted (read-only); `restrictionDays` later → suspended; `retentionDays` later → closed. One move per run, counted from the last move, so a worker that was away never skips the grace period. A claim younger than 3 days holds it. A shop Super Admin suspended by hand is never closed or reactivated by itself.

**Paying** extends from the end of the last period (from today when the shop was restricted or suspended), applies the plan/add-on/SMS it was for, and reactivates at once. More than the invoice → credit; less is refused. Money for a void or paid invoice becomes credit.

**Changes by the shop.** Upgrade and more add-ons: prorated invoice, works when paid, voided after 3 days. Downgrade, fewer add-ons, other cycle: at renewal, refused while usage is above the new limits. In a trial everything changes at once for free. Cancel: full use until the end, then read-only.

**Not billed:** use above the limits of plans with "allow overage" has no price anywhere; those plans keep warning only.

## Endpoints (main ones)

- Shop: `GET /t/:slug/billing` · `POST billing/plan-preview`, `POST|DELETE billing/plan` · `PUT billing/cycle` · `POST billing/auto-renew` · `POST billing/cancel`, `billing/resume` · `POST|DELETE billing/coupon` · `POST billing/addon-preview`, `PUT billing/addons/:id` · `PUT billing/sender-name` · `POST billing/invoices/:id/pay` (online or credit), `/claim`, `/cancel`. All work in a suspended shop.
- Platform: `POST /platform/invoices/:id/payments`, `/platform/invoices/:id/status` · `POST /platform/tenants/:id/credit` · `PUT /platform/coupons/:id` · `POST /platform/payment-claims/:id` · `POST /platform/sms-senders/:tenantId` · `POST /platform/billing/run`
- Gateway: `POST /hooks/sslcommerz-billing`, `/billing-payments/:tranId/return/:result` (DevEngine's own SSLCommerz account; it carries bKash, Nagad, Rocket and cards, so there is no separate bKash integration)

## Tasks

- [x] Schema + migration `20261220090000_billing` (the shop reads its own rows through RLS, only platform mode writes them; no views needed).
- [x] Invoices per cycle (monthly, yearly) with add-ons and coupons; numbers without gaps.
- [x] Payments: Super Admin records one, the shop writes "I have paid" and Super Admin confirms it, from credit, and online through DevEngine's SSLCommerz store.
- [x] Job `billing.run` (hourly): renewal invoices, grace period, read-only, suspended, closed; reminders by SMS, email and in the app; every move writes `subscription_events` and is audited.
- [x] Lifecycle enforcement (`LifecycleGuard`, H1) driven by real dates.
- [x] SMS packs fill `sms_credit_ledger`; a sender name of the shop's own, asked for by the shop and approved in Super Admin.
- [x] Web: the shop's billing page and Super Admin's billing screens in API mode.

## Tests

- [x] Proration fixtures from the prototype (`packages/core`).
- [x] Lifecycle with a shifted clock: trial → past_due → restricted → paid → active; read-only blocks writes but allows reads and payments (`test/billing.spec.ts`).
- [x] A downgrade that would exceed a limit is refused with the reason.

## Exit criteria

- [ ] Full lifecycle **in staging** with a shifted clock. Done locally, by test and in the browser; staging comes with H10.
- [x] A manual payment recorded in Super Admin reactivates the shop immediately.
- [x] Billing screens work in API mode.

## Notes

**How it was checked (16 Dec 2026):** 1,057 backend and 307 web + core tests; RLS check green; no drift; dev database migrated. In Chrome, with the stand-in gateway of `test/setup/gateway.ts`: trial, upgrade, first bill, payment cancelled and paid, SMS pack, add-on, downgrade and back, cancel and continue, PDF, auto-renew, overdue → read-only → suspended → paid → open again; coupon; "I have paid" confirmed by Super Admin and shown live in the shop; sender name asked and approved; credit given and used; refund. Widths 360, 768, 1280 and 1600, English and Bangla; a cashier sees "No access".

**Try it yourself:** `npm run billing:skip -- --shop my-shop --days 8` makes days go by for one shop of the local database, then press **Run billing jobs** in Super Admin. Between 20:00 and 10:00 nothing is locked and nobody is reminded.

**Good to know**
- Auto-renew only uses credit the shop already has. Nothing is ever charged from bKash or a card by itself; that would need an agreement with bKash.
- A refund of money is only written down: whoever does it sends the money. What was paid from credit goes back to credit.
- If the price a shop saw has changed, the server answers `price_changed` and the page shows the new one.

**Can't be checked on this computer (needs the owner's accounts):** a payment through the real SSLCommerz, sandbox or live (`BILLING_SSLCOMMERZ_*`); a real SMS or email reminder; an approved sender name at the SMS company.
