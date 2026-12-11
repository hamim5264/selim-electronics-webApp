# H5 · Orders and delivery

**Status:** ☐ not started · **Depends on:** H4 · **Unblocks:** H6 (storefront orders)

**Goal:** online orders (manual, Facebook/WhatsApp paste, storefront) flow through confirm → pack → ship → deliver on the server, with stock reservation, real courier bookings in sandbox, courier webhooks, COD payout matching and disputes.

**Read first:** phase E §6 and its rules; design §10 (jobs), §11.4 (couriers), §11.1 (secrets encryption). Prototype: `src/data/shop/{orders,delivery,risk,smartPaste}.ts`, `src/merchant/{orders,delivery}/*`, `phaseE.test.ts`.

---

## Tables

`orders`, `order_lines`, `order_events`, `courier_accounts`, `shipments`, `shipment_events`, `courier_payouts`, `courier_payout_lines`, `delivery_zones`, `geo_areas` (platform-wide), `courier_area_map` (platform-wide), `risk_phone_stats` (platform-wide, phone **hashed**), `shop_blocklist`, `disputes`, `webhook_events` (raw, de-duplicated), `tenant_secrets` (envelope-encrypted credentials).

## Endpoints (main ones)

- `/t/:slug/orders` (list by status tab, cursor) · `POST /orders` (idempotent) · `POST /orders/parse` (smart paste) · `POST /orders/:id/{confirm,pack,ship,deliver,cancel,return}` · `GET /orders/:id/risk`
- `/t/:slug/couriers` (connect with credentials → stored in `tenant_secrets`; never returned) · `POST /orders/:id/shipments` (book with a courier, idempotent) · `/delivery/zones` · `/delivery/payouts` (import statement CSV → match) · `/delivery/disputes`
- `POST /hooks/:courier/:token` (per-shop random token, never the tenant id)
- Public: `GET /store/track/:code` (rate-limited)

## Tasks

- [ ] Schema + migration; RLS (platform-wide tables have their own read policies); `order_events`, `shipment_events` append-only.
- [ ] `tenant_secrets` + crypto service: AES-256-GCM with a per-row data key wrapped by the master key from the server environment; key version on each row for rotation; redacted in logs.
- [ ] Confirming an order reserves stock (`stock_levels.reserved`); shipping converts the reservation into a sale movement; cancel/return releases or restocks.
- [ ] Order pricing, delivery charges and risk score from `@devengine/core`.
- [ ] `CourierAdapter` interface + Steadfast and Pathao adapters in sandbox (others after launch); area mapping from their area APIs.
- [ ] Webhook pipeline: store raw → de-duplicate by provider event id → `webhooks` queue → status update; replay-safe. `courier.poll` every 15 min for couriers without webhooks.
- [ ] Invoices: a delivered COD order (or a prepaid one when it ships) creates the sale and invoice with the delivery-charge line; cash flow counts COD when the courier pays out.
- [ ] `orders.autocancel` (hourly) and the `limit.orders_month` usage counter.
- [ ] SSE: `order.created`, `order.updated` published through Redis; the web inbox updates live (the realtime module lands here and is reused in H7).
- [ ] Web: orders and delivery screens in API mode.

## Tests

- Fixtures from `phaseE.test.ts` (status machine, reservation, smart paste, risk levels, delivery charges, payout matching incl. the ৳50 short payment, disputes).
- Webhooks: the same event delivered twice changes state once; out-of-order events don't move a shipment backwards.
- Secrets: ciphertext only in the database; decrypt round-trip; wrong key version fails loudly.

## Exit criteria

- [ ] Sandbox bookings with 2 couriers succeed from the UI.
- [ ] A courier webhook moves the order to delivered and creates the invoice.
- [ ] An imported payout statement matches parcels and flags a short payment.
- [ ] Orders inbox updates live in two browsers.

## Notes
