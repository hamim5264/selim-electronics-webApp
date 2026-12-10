# Phase E: Online orders and delivery

> Depends on: phases C (stock, reservations) and D (customers, payments).
> Read first: [00-architecture.md](00-architecture.md) §9 (webhooks, idempotency), §11 (couriers, addresses), §12 (PII).

## 1. Goal and outcome

One place handles **every non-counter order**: orders from the shop's storefront, plus orders that came in through Facebook, Messenger, WhatsApp or by phone and are typed in manually. Each order flows:

1. confirm, with a COD fraud risk check;
2. reserve stock;
3. pack;
4. book a courier in one tap;
5. track;
6. reconcile the COD money.

This closes the biggest F-commerce gap found in the research. No competitor links the inbox, stock, courier and COD reconciliation.

## 2. Scope

**In:**
- Order inbox.
- Manual and social order entry.
- Order detail and status workflow.
- COD risk badge.
- Courier connections (mock).
- Booking, single and bulk.
- Tracking timeline.
- Packing slips and courier labels.
- Returns-to-origin (RTO).
- COD reconciliation.
- Delivery zones and charges.
- Charge disputes.
- Courier performance report.

**Out:**
- Real courier APIs and real webhooks (phase H).
- Storefront checkout UI (phase F; it creates orders through the same model).

## 3. Routes and screens

| Route `/:shop/admin/...` | Screen |
|---|---|
| `orders` | **Order inbox**: status tabs (New · Confirmed · Packed · Shipped · Delivered · Returned · Cancelled) with counts; filters for source, courier, payment, risk and date; bulk actions (confirm, book courier, print labels, mark packed) |
| `orders/new` | Manual order entry (optimised for copying from Messenger) |
| `orders/:id` | Order detail |
| `delivery` | Delivery dashboard: pickups due today, in transit, failed attempts, RTO incoming, COD to receive |
| `delivery/couriers` | Courier connections (credentials form mock, default pickup store, test connection) |
| `delivery/zones` | Delivery zones and charges table |
| `delivery/cod` | **COD reconciliation** |
| `delivery/disputes` | Weight and charge disputes |
| `reports/couriers` | Courier performance by area: success %, average days, return %, charge per order |

### 3.1 Order detail layout

- **Desktop** uses two columns:
  - **Left:** items (editable until packed), customer and address, notes, internal comments.
  - **Right:** status card with the next action button, payment (COD / advance paid / fully paid with TrxID), **risk badge** panel, courier panel (booking form or tracking timeline), and the activity log.
- **Phone:** stacked cards with a **sticky bottom action bar** (the next step, for example "Confirm order" or "Book Steadfast").

### 3.2 Manual and social order entry

- **Smart paste:** paste a whole Messenger message (name, phone, address, items). A parser pre-fills the fields from phone regex `01[3-9]\d{8}`, district name matching and quantity patterns, and the merchant checks them.
- **Fields:**
  - source (Facebook, Instagram, WhatsApp, phone, walk-in-delivery, other);
  - customer (search by phone; the risk badge appears as soon as the phone is entered);
  - address (Division → District → Upazila → Area, plus details);
  - items (product search, variant, quantity, price);
  - delivery charge (auto from zone, editable);
  - discount;
  - advance paid (method and TrxID);
  - COD amount (auto = total − advance);
  - notes.
- **Save** as New or Confirmed.

### 3.3 COD risk badge

- **Shown on:** the inbox row, order detail, manual entry and the customer profile.
- **Content:** delivered / returned / cancelled counts and success % **for this phone number**, from:
  - (a) this shop's own history;
  - (b) the platform network across all DevEngine shops: **aggregate counts only**, never other shops' names, items or addresses.
- **Badge levels:**

| Level | Rule | Suggested action |
|---|---|---|
| New | No history | Call to confirm |
| Trusted | ≥ 3 deliveries and ≥ 85% success | Ship |
| Watch | 60–84% success, or 1 recent return | Ask for advance delivery charge |
| High risk | < 60% success, or on the shop's blocklist | Require full advance or OTP confirmation, or cancel |

- **Actions:** "Send OTP confirmation" (mock SMS), "Ask for advance" (sends a bKash pay link for the delivery charge), "Add to blocklist".
- **Rules engine** (settings): for example "Auto-hold orders from High risk numbers", "Require advance when COD > ৳5,000".

### 3.4 COD reconciliation

**Table**, one row per shipped COD order:
- order, courier, consignment ID;
- COD expected;
- courier-reported collected amount;
- delivery fee;
- COD fee (0.5%/1%);
- return fee;
- **net payable**;
- payout batch ID;
- status: Pending, Collected, Paid out, Mismatch.

**Payout import:** upload the courier's payout CSV (mock parser per courier) or enter the payout total. The system matches orders and flags differences.

**Mismatch handling:** opens a dispute with the evidence attached.

## 4. Frontend implementation

```
src/merchant/
  orders/   OrderInbox.tsx OrderRow.tsx OrderCard.tsx OrderDetail/* ManualOrder.tsx smartPaste.ts (pure, unit-tested)
            RiskBadge.tsx RiskPanel.tsx BulkBookSheet.tsx PackingSlip.tsx
  delivery/ DeliveryHome.tsx Couriers.tsx CourierConnectForm.tsx Zones.tsx CodRecon.tsx PayoutImport.tsx Disputes.tsx
            providers/ (mock adapters: steadfast.ts pathao.ts redx.ts ecourier.ts paperfly.ts manual.ts)
src/data/geo/bd-geo.ts      divisions/districts/upazilas (en+bn), from nuhil/bangladesh-geocode (MIT – keep licence note)
```

**Courier adapter interface** (the same shape is used by the Worker in phase H):

```ts
interface CourierAdapter {
  key: "steadfast" | "pathao" | "redx" | "ecourier" | "paperfly" | "manual";
  quote(input: { fromArea; toArea; weightKg; codAmount }): Promise<{ charge: Paisa; codFee: Paisa; eta: string }>;
  book(order: BookingInput): Promise<{ consignmentId: string; trackingCode: string; label?: string /* pdf url */ }>;
  bulkBook?(orders: BookingInput[]): Promise<BookingResult[]>;
  track(consignmentId: string): Promise<TrackingEvent[]>;
  cancel?(consignmentId: string): Promise<void>;
  mapArea(geo: { district; upazila; area? }): Promise<CourierAreaRef | null>;   // our geo → courier city/zone/area ids
}
```

**Types:**

```ts
type OrderStatus = "new"|"confirmed"|"packed"|"shipped"|"delivered"|"partially_delivered"|"returned"|"cancelled"|"on_hold";
type Order = { id; orderNo; source: "storefront"|"facebook"|"instagram"|"whatsapp"|"phone"|"other";
  customerId; shipTo: Address; items: OrderLine[]; subtotal; discount; deliveryCharge; total;
  payment: { mode: "cod"|"advance_cod"|"prepaid"; advance: Paisa; codAmount: Paisa; method?; trxId?; gatewayRef?; status };
  status: OrderStatus; risk?: RiskSnapshot; reservedBranchId; shipment?: Shipment; notes?; tags: string[]; createdAt }
type Shipment = { courier; consignmentId; trackingCode; weightKg; weightPhoto?; charge; codFee; status; events: TrackingEvent[]; payoutId? }
type RiskSnapshot = { level: "new"|"trusted"|"watch"|"high"; delivered; returned; cancelled; successPct; source: "shop"|"network"|"both"; at }
type DeliveryZone = { id; name: "Inside Dhaka"|"Sub-Dhaka"|"Outside Dhaka"|string; districts: string[]; upazilas?: string[];
  baseCharge: Paisa; baseKg: number; perExtraKg: Paisa; codFeePct: number; freeAbove?: Paisa; etaText }
```

## 5. Business rules

### 5.1 Order status machine

```
new ─confirm→ confirmed ─pack→ packed ─book→ shipped ─courier: delivered→ delivered
 │             │                 │              └─courier: returned→ returned (RTO) ─receive→ stock back
 └─cancel──────┴──cancel─────────┘ (releases reservation)   on_hold ⇄ any pre-shipped state
```

### 5.2 Stock

- **Confirm** reserves stock at the chosen branch (`order_reserve`, so `reserved += qty`). Default branch: the shop's online fulfilment branch.
- **Ship** turns the reservation into a sale movement (`order_reserve` released, then a `sale` movement).
- **Cancel** before shipping releases the reservation.
- **RTO received** writes a `return` movement after an inspection step (good → stock; damaged → defective).
- **Serials:** serial items are picked at the pack step.

### 5.3 Money

- **Delivery:** a delivered COD order creates a "COD receivable" from the courier, not cash in the drawer.
- **Payout:** marking a payout received settles the receivables and writes the courier fees as expenses.
- **Prepaid orders** are revenue at payment. COD orders are revenue at delivery.
- **Invoice:** an order invoice uses the same numbering and Mushak 6.3 rules as POS (phase D).

### 5.4 Delivery charge

```
zone   = first zone containing ship_to.upazila, else ship_to.district, else "Outside Dhaka"
charge = zone.baseCharge + max(0, ceil(weight - zone.baseKg)) * zone.perExtraKg
if zone.freeAbove and subtotal >= zone.freeAbove: charge = 0
```

**Default seed zones** (from the research; editable):

| Zone | Base charge (to 1 kg) | Per extra kg | COD fee |
|---|---|---|---|
| Inside Dhaka | ৳70 | ৳15 | 0.5% |
| Sub-Dhaka | ৳100 | ৳20 | 1% |
| Outside Dhaka | ৳130 | ৳20 | 1% |

### 5.5 Booking

- **Pre-checks:** the order is packed, the address is mapped to the courier's area (unmapped areas prompt a manual pick), weight is entered, and the COD amount equals the order's due.
- **Proof:** a weight photo is optional and stored as evidence for disputes.
- **Bulk booking** groups orders by courier and shows each one's success or failure.
- **Idempotency:** each booking carries an idempotency key = order id + attempt.

### 5.6 Risk score (network)

- **Score:** `success_pct = delivered / (delivered + returned)` over the last 12 months. Cancelled-before-ship orders are not counted.
- **Network data:** only counts per hashed phone (`sha256(pepper + E.164)`). Nothing else leaves the shop.
- **Opt-out:** shops can opt out of contributing. If they opt out, they cannot see network data either (fair-use rule).
- **Never scrape courier panels.** The research found scraping-based fraud checkers that break and violate couriers' terms.

### 5.7 Disputes

- Opened from a reconciliation mismatch or from the order (wrong weight or wrong charge).
- Fields: claimed vs charged, evidence (weight photo, invoice).
- Statuses: Open, Sent to courier, Resolved (credit amount), Rejected.

## 6. Backend design (phase H)

```sql
create table orders (id uuid pk, tenant_id uuid not null, order_no text, source text, customer_id uuid, ship_to jsonb,
  subtotal bigint, discount bigint, delivery_charge bigint, total bigint, payment jsonb, status text,
  reserved_branch_id uuid, risk jsonb, notes text, tags text[], idempotency_key uuid, created_at timestamptz,
  unique (tenant_id, order_no), unique (tenant_id, idempotency_key));
create table order_lines (...);
create table order_events (id uuid pk, tenant_id uuid, order_id uuid, from_status text, to_status text, by uuid, note text, at timestamptz);
create table courier_accounts (id uuid pk, tenant_id uuid, courier text, credentials_secret_ref text, -- secret stored encrypted / in KV, never returned
  pickup_store jsonb, is_default bool, status text);
create table shipments (id uuid pk, tenant_id uuid, order_id uuid, courier text, consignment_id text, tracking_code text,
  weight_kg numeric, weight_photo text, charge bigint, cod_fee bigint, cod_amount bigint, status text, payout_id uuid, created_at timestamptz,
  unique (courier, consignment_id));
create table shipment_events (id uuid pk, shipment_id uuid, status text, raw_status text, note text, at timestamptz);
create table courier_payouts (id uuid pk, tenant_id uuid, courier text, ref text, amount bigint, received_at date, file text);
create table delivery_zones (...);
create table geo_areas (id text pk, level text, parent_id text, name_en text, name_bn text);       -- platform-wide
create table courier_area_map (courier text, geo_area_id text, courier_ref jsonb, primary key (courier, geo_area_id));
create table risk_phone_stats (phone_hash bytea pk, delivered int, returned int, cancelled int, updated_at timestamptz); -- platform-wide
create table shop_blocklist (tenant_id uuid, phone text, reason text, primary key (tenant_id, phone));
create table disputes (...);
create table webhook_events (id uuid pk, provider text, event_id text, payload jsonb, received_at timestamptz,
  processed_at timestamptz, error text, unique (provider, event_id));
```

**Endpoints:**
- **Orders** (`/api/v1/t/:slug`): `orders` (list, create with Idempotency-Key), `orders/:id/confirm|pack|cancel|hold`, `orders/:id/ship` (books the courier), `orders/bulk-ship`.
- **Risk:** `risk?phone=`, which returns the shop and network stats.
- **Couriers and delivery:** `courier-accounts` (create stores credentials server-side only), `courier-accounts/:id/test`, `delivery-zones`, `cod/payouts` (POST: upload CSV, then a match job), `disputes`.
- **Webhooks:** `POST /api/v1/hooks/courier/:courier/:tenantToken`. Verify the signature or secret; dedupe on `(provider, event_id)`; enqueue; the handler maps `raw_status` to our status and updates the shipment and order.

**Jobs:**

| Job | When | Does |
|---|---|---|
| `courier.poll` | every 30 min | Track active shipments without a recent webhook (fallback) |
| `risk.rollup` | on order final state | Update `risk_phone_stats` |
| `cod.match` | after payout import | Match payout lines to shipments |
| `orders.autocancel` | daily | Cancel unconfirmed orders older than N days (a setting) |

**Courier specifics to verify before integration** (from research; mostly community SDKs, unverified):

| Courier | API | Notes |
|---|---|---|
| Steadfast | `portal.packzy.com/api/v1`, Api-Key + Secret-Key | Bulk up to 500 |
| Pathao | `api-hermes.pathao.com`, OAuth password grant | City/zone/area ids |
| RedX | `openapi.redx.com.bd/v1.0.0-beta`, API-ACCESS-TOKEN | |
| eCourier | Merchant API v5.1 PDF | |
| Paperfly | API on request | |
| Sundarban / SA Paribahan | No public API | Manual tracking number only |

## 7. Entitlements used

- **Orders:** `orders.inbox`, `orders.manual_social`.
- **Delivery:** `delivery.manual`, `delivery.courier_api`, `delivery.cod_risk`, `delivery.cod_reconcile`.
- **Limits:** `limit.orders_month` (counted at order creation; at 100% the storefront still takes orders when overage is allowed, otherwise checkout shows "temporarily unavailable" and the merchant gets an alert), `limit.sms_month` (OTP).

## 8. Acceptance checklist

- [x] Smart paste extracts the phone, district and items from 5 sample Bangla/English Messenger messages (unit tests).
- [x] The risk badge appears within 300 ms (mock) after the phone is entered, with the correct level for each seeded test number.
- [x] Confirm reserves stock (visible as "reserved" in inventory); cancel releases it.
- [x] Book with the mock Steadfast adapter gives a consignment ID, and the mock webhook simulator advances it to delivered or returned.
- [x] RTO receive brings stock back after inspection.
- [x] Payout CSV import matches orders and flags a planted mismatch; a dispute can be opened from it.
- [x] Delivery charge matches the zone table for Dhaka, Gazipur and Rajshahi addresses.
- [x] Inbox works on a phone (cards, sticky action bar, bulk select by long-press).

## 9. Open questions and risks

- **Courier APIs:** payloads and webhook formats must be confirmed with each courier.
- **Network risk sharing** needs a clear privacy notice in the merchant terms and an opt-out. Review with a lawyer.
- **Area mapping** between our geo data and each courier's taxonomy is ongoing data work. Unmapped areas need a manual fallback.

## 10. Implementation status (11 Dec 2026)

**Phase E UI is done.** Every item in the §8 checklist passes, through unit tests on the data layer and a real browser (puppeteer) on the demo shops. There is still no backend: shop data is now at schema version 3 (`migrate.ts` upgrades version 1 and 2 shops in place, adding the order tables, default zones and order settings).

### 10.1 Data layer: `src/data/shop/`

| File | What it holds |
|---|---|
| `types.ts` | Orders (ship-to, lines, payment mode with advance and COD, risk snapshot, events, comments, tags), shipments and tracking events, courier accounts, delivery zones, payouts and payout lines, disputes, the blocklist and order settings. `cod` is a sale tender |
| `orders.ts` | The order lifecycle as pure transactions: create (idempotency key, monthly limit, find-or-add the customer by phone, POS pricing and VAT, delivery charge from the zone, advance/COD, risk snapshot, auto-hold), edit until packed, confirm (reserves stock), pack (picks serials), hold/release, cancel, comments, book (idempotent; stock leaves with FEFO batches and serials sold), courier events, RTO receive (good back to stock, damaged written off) and the daily auto-cancel. Delivery (COD) or shipping (prepaid) posts one online invoice with a delivery-charge line |
| `stock.ts`, `core.ts` | `reservedQty` counts what confirmed and packed orders hold (bundles through their parts); `sellable` and the POS stock check subtract it |
| `smartPaste.ts` | Reads a Messenger/WhatsApp message in Bangla, English or both: phone (+880, Bangla digits), name, district (with aliases such as Chittagong and Comilla), upazila, address and items with quantities |
| `risk.ts` | Delivered/returned counts from this shop (12 months) and the mock network (phone hash only), blocklist, recent return; level = trusted, new, watch or high. Test numbers 01711000001 (trusted), 01811000002 (watch), 01911000003 (high), 01611000004 (new), 01511000005 (network only) |
| `couriers.ts` | Courier list, default zones (Inside Dhaka ৳70, Sub-Dhaka ৳100, Outside Dhaka ৳130 for the first kg), charge and COD fee, mock adapters (quote, book, area mapping with some unmapped districts) and the shipment status flow |
| `delivery.ts` | COD rows and totals, payout CSV parsing (taka, common column names), matching and import (fees booked as one Transport expense), disputes, courier connect/disconnect/default (masked key only), zones, blocklist, order settings and the courier performance report |
| `seedOrders.ts` | 21 orders per demo shop at every stage, through the real transactions: Steadfast and Pathao connected, deliveries, returns (one received with a damaged unit), one Steadfast payout with a planted ৳50 short line and its dispute, and a weight dispute |
| `phaseE.test.ts` | 32 unit tests: smart paste on 5 messages, risk levels for every test number, auto-hold, zone charges, reserve and release, POS blocked by reserved stock, idempotent create and book, order limit, edit until packed, delivered invoice with advance and COD, RTO receive, booking cancelled before pickup, unmapped area and manual tracking, auto-cancel, payout CSV, mismatch and dispute, seeds and the v2 → v3 migration |

### 10.2 Screens

| Area | Files | Notes |
|---|---|---|
| Order inbox | `merchant/orders/OrderInbox.tsx` | Tabs by status with counts, new today / to ship / on the road, the monthly order meter, search, source and risk filters, bulk confirm, pack, book and print (packing slips, labels), long-press to select on a phone, settings |
| New / edit order | `merchant/orders/ManualOrder.tsx` | Smart paste fills the form (the merchant checks it), live risk panel, district and upazila pickers, items, discount, weight, zone charge or a custom one, advance with method and TrxID, "needs advance" warning, confirm-now toggle |
| Order page | `merchant/orders/OrderDetail.tsx`, `OrderDialogs.tsx`, `BookSheet.tsx` | Items and money, invoice link, courier panel (tracking, fees, payout, timeline) with the update simulator, comments, activity; customer card with call and WhatsApp; risk panel (OTP, ask for advance, block); hold, cancel, serial picking, RTO receive, disputes. Phone: sticky call / WhatsApp / next-step bar |
| Settings | `merchant/orders/OrderSettings.tsx` | Fulfilment branch, auto-cancel days, advance threshold, auto-hold high risk, network sharing, blocklist |
| Delivery | `merchant/delivery/*` | Overview (on the road, owed by couriers, returns waiting, courier scores), COD reconciliation (filters, payout import with a preview and sample fill, payout detail), couriers (connect with a tested key, default), zones and charges, disputes (sent, resolved with credit, rejected) |
| Elsewhere | inventory, customer profile, reports, demo controls | Inventory shows reserved units; the customer profile shows the risk badge; a Courier performance report in a new Delivery group; cash flow counts COD when the courier pays out; demo controls add **Advance courier parcels**, and **Run scheduled jobs** also auto-cancels stale orders |

### 10.3 Entitlements wired in this phase

`orders.inbox`, `orders.manual_social`, `delivery.manual`, `delivery.courier_api`, `delivery.cod_risk`, `delivery.cod_reconcile` and `limit.orders_month` (usage synced from the orders created this month; Starter blocks at the limit, Growth and Business allow overage).

### 10.4 Demo tips

- Selim Electronics (Growth): open **Orders → New order** and paste a message such as `Name: Rakib, 01911000003, House 5, Mirpur, Dhaka` to see a high-risk buyer.
- Open a shipped order and use the simulator, or **Demo controls → Advance courier parcels**.
- **Delivery → COD → Import payout → Fill a sample** builds a statement for the parcels awaiting payout.

### 10.5 Other changes

- Removed the legacy `orders/OnlineOrdersPage.tsx` and `delivery/DeliveryPage.tsx`.

### 10.6 Verified

- `tsc` clean, 172 vitest tests pass (32 new), `vite build` passes.
- Puppeteer: every phase E route (inbox, new, each status, edit, all delivery tabs, the courier report, cash flow, a customer profile, inventory) on Selim Electronics at 390, 768, 1280 and 1600 px, on Shifa Pharmacy and Rang Fashion at 390 and 1280 px (Rang also at 768), with no horizontal overflow and no page errors. A flow script pastes a message, saves, packs, books Steadfast and simulates delivery; the order gets an invoice with a COD payment.

### 10.7 Left for later phases

- Real courier APIs, webhooks and OTP SMS: phase H (the adapters here are mocks).
- The network risk service and its privacy notice (§9).
- Storefront orders arrive in this inbox in phase F.
