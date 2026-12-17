# H5 · Orders and delivery

**Status:** ◐ built and tested locally; real courier sandbox bookings wait for the owner's accounts · **Depends on:** H4 · **Unblocks:** H6 (storefront orders)

**Goal:** online orders (manual, Facebook/WhatsApp paste, storefront) flow through confirm → pack → ship → deliver on the server, with stock reservation, real courier bookings in sandbox, courier webhooks, COD payout matching and disputes.

**Read first:** phase E §6 and its rules; design §10 (jobs), §11.4 (couriers), §11.1 (secrets encryption). Prototype: `src/data/shop/{orders,delivery,risk,smartPaste}.ts`, `src/merchant/{orders,delivery}/*`, `phaseE.test.ts`.

---

**From H4:** customers, addresses, khata and offers are on the server. A COD or online order can be priced the way `POST /promotions/preview` does it (channel `online` exists on an offer but nothing uses it yet). The public statement page (`GET /store/:slug/statements/:token`) is ready for a pay button: a paid amount becomes a `got` khata entry with `ref_type = 'payment_link'`, which the ledger already allows. Notifications to customers go through `Messages.queue` (opt-out, quiet hours and monthly limit are handled there).

## Tables

`orders`, `order_lines`, `order_events`, `courier_accounts`, `shipments`, `shipment_events`, `courier_payouts`, `courier_payout_lines`, `delivery_zones`, `couriers`, `courier_versions`, `courier_words` (platform-wide: definitions and unknown status words), `courier_area_choices` (per shop), `risk_phone_stats` (platform-wide, phone **hashed**), `shop_blocklist`, `disputes`, `webhook_events` (raw, de-duplicated), `tenant_secrets` (envelope-encrypted credentials).

## Endpoints (main ones)

- `/t/:slug/orders` (list by status tab, cursor) · `POST /orders` (idempotent) · `POST /orders/parse` (smart paste) · `POST /orders/:id/{confirm,pack,ship,deliver,cancel,return}` · `GET /orders/:id/risk`
- `/t/:slug/couriers` (connect with credentials → stored in `tenant_secrets`; never returned) · `POST /orders/:id/shipments` (book with a courier, idempotent) · `/delivery/zones` · `/delivery/payouts` (import statement CSV → match) · `/delivery/disputes`
- `POST /hooks/:courier/:token` (per-shop random token, never the tenant id)
- Public: `GET /store/:slug/track/:token` (rate-limited) · live updates: `GET /t/:slug/live` (SSE)
- Super Admin: `/platform/couriers` (list, save, switch, versions, `try`, `try-webhook`)

## Tasks

- [x] Schema + migration; RLS (platform-wide tables have their own read policies); `order_events`, `shipment_events` append-only.
- [x] `tenant_secrets` + crypto service: AES-256-GCM with a per-row data key wrapped by the master key from the server environment; key version on each row for rotation; redacted in logs.
- [x] Confirming an order reserves stock (`stock_levels.reserved`); shipping converts the reservation into a sale movement; cancel/return releases or restocks.
- [x] Order pricing, delivery charges and risk score from `@devengine/core`.
- [x] Couriers as data (design §11.4, ADR-006) + Steadfast, Pathao and RedX definitions; areas from their area APIs; Super Admin page to add, try, switch and restore couriers.
- [x] Webhook pipeline: store raw → de-duplicate → status update on arrival, 5-minute sweep for failures; replay-safe. `courier.poll` every 15 min for couriers without webhooks.
- [x] Invoices: a delivered COD order (or a prepaid one when it ships) creates the sale and invoice with the delivery-charge line; cash flow counts COD when the courier pays out.
- [x] `orders.autocancel` (hourly) and the `limit.orders_month` usage counter.
- [x] SSE: `order.created`, `order.updated` published through Redis; the web inbox updates live (the realtime module lands here and is reused in H7).
- [x] Web: orders and delivery screens in API mode.

## Tests

- Fixtures from `phaseE.test.ts` (status machine, reservation, smart paste, risk levels, delivery charges, payout matching incl. the ৳50 short payment, disputes).
- Webhooks: the same event delivered twice changes state once; out-of-order events don't move a shipment backwards.
- Secrets: ciphertext only in the database; decrypt round-trip; wrong key version fails loudly.

## Exit criteria

- [ ] Sandbox bookings with 2 couriers succeed from the UI.
- [x] A courier webhook moves the order to delivered and creates the invoice.
- [x] An imported payout statement matches parcels and flags a short payment.
- [x] Orders inbox updates live in two browsers.

## Notes

**How it was checked (15 Dec 2026):** 748 backend tests (`orders.spec` 18, `couriers.spec` 25, `worker.spec`), 274 web tests, 41 core tests, RLS check, no drift. In Chrome against a fake courier nobody wrote code for: added through `/workspace/couriers`, tried, switched on; connected by a shop (wrong and right keys); booking refused, unsure and successful; signed webhook moved the open page to in transit and delivered, a wrong signature got 401; invoice with delivery charge; payout statement; dispute; return by hand; courier cancel; order edit and cancel; zones; tracking page; unknown status word given a meaning; a new order appearing in a second browser without a reload. Widths 390, 768, 1280 and 1600, Bangla, owner and cashier, and demo mode.

**Not verified:**
- **Real Steadfast, Pathao and RedX accounts**: no sandbox keys yet. Their definitions follow public documentation; the tracking page addresses, RedX cancel and the Pathao sign-in path are the parts to check first. If something differs, fix it in Super Admin → Couriers, not in code.
- A webhook from a real courier: it can't reach a local computer (H10).
- CI has not run on this work.

**Found in the browser run and fixed:** orders were sorted by their browser-made id instead of time, also across pages; the worker didn't start (a service it shares with the API was missing; `worker.spec` now starts it); wide buttons stuck out of side sheets; the risk card said "no history" next to a delivery rate.

**Rules worth knowing:**
- The invoice is made at delivery for COD and at shipping for a prepaid order. Cancelling an order with an invoice voids it. A returned prepaid parcel gets a credit note for the goods, not for the delivery charge; the shop gives the money back itself.
- A cancelled booking puts the goods back and the order returns to packed. The next booking sends the order number with a suffix (`…-2`), because couriers refuse a number twice.
- The server decides prices: `409 price_changed` when the form was out of date, `version_conflict` when somebody else edited the order.
- Payout fees become one expense. Parcels sent by hand are not in the COD list.
- COD risk between shops uses a keyed hash of the phone number (`PHONE_HASH_PEPPER`); no shop sees another shop's name. A shop can opt out.

**Left out on purpose:** coupons and promotions on manual orders, `pending_payment` with online payment (both H6), an SMS code for buyers (comes with SMS), and an agreed price per line (the order discount covers it).
