# Phase C: Onboarding, POS, products, inventory, purchases

> Depends on: phases A and B.
> Read first: [00-architecture.md](00-architecture.md) §6 (money, quantities, append-only ledgers), §9 (idempotency).

## 1. Goal and outcome

A newly approved shop can:
- finish a guided setup;
- add products of any vertical (electronics IMEI, fashion variants, pharmacy batches, wholesale units and prices);
- buy stock from suppliers and receive it;
- move stock between branches;
- sell at a responsive POS on phone, tablet or desktop.

Every stock change is a movement in an append-only ledger, so stock can always be explained.

## 2. Scope

**In:**
- Onboarding wizard and Home setup checklist
- POS
- Sales list, invoice detail, returns and exchanges
- Products, categories, brands, units, price lists, variants, bundles, serials/IMEI, batches
- Barcode and label designer
- Inventory: stock levels, adjustments, transfers, counts
- Purchase orders and receiving (GRN)

**Out:**
- Khata ledger details, supplier payments, promotions engine, register Z-report (phase D)
- Online orders (phase E)
- Printer hardware settings (phase G; here POS uses the browser print dialog)

## 3. Routes and screens

| Route `/:shop/admin/...` | Screen |
|---|---|
| `onboarding` | Wizard (full screen, with a stepper) |
| `home` | Dashboard + setup checklist |
| `pos` | POS (PosShell) |
| `sales`, `sales/:id` | Sales list and invoice detail (reprint, return, void with manager PIN) |
| `products`, `products/new`, `products/:id` | Product list and editor |
| `products/categories`, `products/brands`, `products/units`, `products/price-lists` | Setup lists |
| `products/import` | CSV/Excel import with a column mapping step and error preview |
| `products/labels` | Label designer and print queue |
| `inventory` | Stock by branch (filters: low stock, out of stock, expiring) |
| `inventory/adjustments`, `inventory/transfers/:id?`, `inventory/counts/:id?` | Adjustments, transfers, stock counts |
| `inventory/serials` | Serial/IMEI register (pack.electronics) |
| `inventory/batches` | Batch and expiry register (pack.pharmacy) |
| `purchases`, `purchases/new`, `purchases/:id` | Purchase orders, receive (GRN) |
| `suppliers` (list only here; ledger in phase D) | Suppliers |

### 3.1 Onboarding wizard (first sign-in after approval)

1. **Business type:** choose a vertical (Electronics, Fashion, Pharmacy, Grocery/Super shop, Wholesale, General). This sets the default product fields and suggests a pack.
2. **Store:** shop name (en/bn), logo upload (mock), address (Division → District → Upazila → Area), phone, opening hours.
3. **Tax:** VAT status (Not registered / Turnover tax / VAT registered with BIN). Prices include VAT, yes or no. Can be skipped and set later.
4. **First products:** three options:
   - add 3 quickly (name, price, stock);
   - import a CSV (with a downloadable template);
   - start from a vertical sample catalogue.
5. **Team:** invite staff by phone, with a role. Can be skipped.
6. **Payments:** turn on cash, bKash, Nagad, card and Bangla QR (with a QR image upload and the merchant wallet number).
7. **Receipt preview:** 58 mm and 80 mm previews, choose language, then Finish. The shop lands on Home with the checklist.

**Setup checklist on Home:** add products · invite staff · make first sale · set up payments · publish storefront · connect courier. It shows a progress ring and can be dismissed once everything is done.

### 3.2 POS layout

| Breakpoint | Layout |
|---|---|
| Desktop/laptop ≥ 1024 | Left: search/scan bar, category chips, product grid (tiles with image, price and stock). Right (400 px): customer bar, cart lines, totals, Pay button. Top bar: register name, cashier, branch, offline/printer chips, held sales count |
| Tablet 640–1023 | Same two panes, 55/45 split. Bigger touch tiles (min 96 px). Numeric keypad sheet for quantity and price |
| Phone < 640 | Single pane product list with sticky search/scan. **Bottom cart bar** ("3 items · ৳2,450 · Pay"). Tapping it opens the cart as a full-height sheet. Pay opens a payment sheet |

**Keyboard shortcuts (desktop):**

| Key | Action |
|---|---|
| F1 | Focus search |
| F2 | Customer |
| F3 | Discount |
| F4 | Hold |
| F6 | Held sales |
| F8 | Pay |
| F9 | Return mode |
| Esc | Close sheet / clear search |
| + / − | Quantity on the selected line |
| Del | Remove the selected line |

**Scanner input:** the search field is always focused when no sheet is open. A burst of characters within 50 ms ending with Enter counts as a scan. An exact barcode or SKU match adds the item to the cart; no match shows a toast with a "create product" action.

**Payment sheet:**
- Amount due, plus quick-cash buttons (exact, ৳500, ৳1,000, ৳2,000 and so on).
- Tenders: Cash, bKash, Nagad, Rocket, Upay, Card, Bangla QR, Credit (khata), Gift card (phase D).
- Each non-cash tender asks for a **TrxID / last 4 digits**. A duplicate TrxID within 30 days gets a warning.
- **Split tender:** add rows until the remaining amount is 0.
- Change due is shown large.
- Then Complete, which opens the receipt preview: Print, SMS (phase D), Share link, New sale.

## 4. Frontend implementation

```
src/merchant/
  onboarding/  OnboardingWizard.tsx steps/*.tsx
  home/        Home.tsx SetupChecklist.tsx widgets/*
  pos/         PosScreen.tsx ProductGrid.tsx CartPanel.tsx CartSheet.tsx PaymentSheet.tsx
               CustomerPicker.tsx HeldSales.tsx ReturnFlow.tsx SerialPicker.tsx BatchPicker.tsx
               VariantPicker.tsx Keypad.tsx useScanner.ts usePosCart.ts posMath.ts Receipt.tsx
  sales/       SalesList.tsx InvoiceDetail.tsx
  products/    ProductList.tsx ProductEditor/* (General, Pricing, Variants, Inventory, Serial, Batch, Media, Online)
               Categories.tsx Brands.tsx Units.tsx PriceLists.tsx Import.tsx Labels/*
  inventory/   StockList.tsx Adjustments.tsx Transfers/* Counts/* Serials.tsx Batches.tsx
  purchases/   PurchaseList.tsx PurchaseEditor.tsx ReceiveGrn.tsx
src/data/mock/tenant/  products.ts stock.ts sales.ts purchases.ts …(seeded per demo tenant)
```

**Key types** (in `src/data/types.ts`):

```ts
type Product = { id; tenantId; kind: "standard" | "variant_parent" | "service" | "bundle";
  nameEn; nameBn?; sku; barcode?; categoryId?; brandId?; unitId; images: string[];
  trackStock: boolean; tracking: "none" | "serial" | "batch";
  vatRate: number; sdRate: number; priceIncludesVat: boolean;
  cost: Paisa; price: Paisa; mrp?: Paisa; minPrice?: Paisa;
  warrantyMonths?: number; reorderLevel?: number; online: { published: boolean; slug: string; description?: string };
  attributes?: Record<string, string>; parentId?: string; version: number; archivedAt?: string }
type Unit = { id; name; base: boolean; conversions: { unitId: string; factor: number }[] }  // 1 box = 12 pcs
type PriceList = { id; name: "Retail" | "Wholesale" | "Dealer" | string; prices: Record<productId, Paisa>; minQty?: number }
type StockLevel = { productId; branchId; onHand: number; reserved: number; available: number /* derived */ }
type StockMovement = { id; productId; branchId; qty: number /* + or - */; reason: MovementReason;
  refType: "sale"|"return"|"grn"|"transfer_out"|"transfer_in"|"adjustment"|"count"|"order_reserve"|"order_release";
  refId; unitCost: Paisa; serialIds?: string[]; batchId?: string; at; by }
type Serial = { id; productId; serial: string /* IMEI */; status: "in_stock"|"sold"|"returned"|"defective"|"in_transfer";
  branchId; grnId; saleId?; warrantyUntil? }
type Batch = { id; productId; branchId; batchNo; mfgDate?; expiryDate; qty }
type Sale = { id; invoiceNo; branchId; registerId; cashierId; customerId?; lines: SaleLine[];
  subtotal; discountTotal; vatTotal; sdTotal; rounding; total; payments: Payment[]; status: "completed"|"void"|"returned"|"partially_returned";
  heldAt?; createdAt; idempotencyKey }
type SaleLine = { productId; nameSnapshot; qty; unitId; unitPrice; discount; vatRate; vatAmount; serialIds?; batchAllocations?: {batchId; qty}[]; costSnapshot }
type Payment = { method: "cash"|"bkash"|"nagad"|"rocket"|"upay"|"card"|"bangla_qr"|"khata"|"gift_card"; amount: Paisa; trxId?; tendered?: Paisa; change?: Paisa }
```

## 5. Business rules

### 5.1 Price and tax maths (`posMath.ts`; unit-test it)

```
line_gross   = unit_price * qty                       (paisa; qty may be fractional → round half-up)
line_disc    = min(line_gross, discount)               (fixed or % of line_gross)
line_net     = line_gross - line_disc
if price includes VAT:
    vat      = round(line_net * vat_rate / (100 + vat_rate))
    ex_vat   = line_net - vat
else:
    vat      = round(line_net * vat_rate / 100) ; line_net += vat
cart_disc is spread across lines pro rata (largest remainder) BEFORE VAT
total        = Σ line_net (+ vat if exclusive) ; rounding to nearest ৳1 optional (setting), stored in `rounding`
```

SD (supplementary duty) is applied before VAT when present: `vat_base = net + sd`.

### 5.2 Selling rules

- **Price list:** retail is the default. Picking a customer with a price group, or reaching `minQty`, switches the line to the wholesale or dealer price.
- **Below-floor price:** selling under `minPrice` or below cost needs `pos.manager_pin` and the permission `sales.price.below_min`.
- **Discount cap:** a discount above the role's limit (for example 10%) needs a manager PIN.
- **Serial items:** each unit must have a serial chosen from `in_stock` serials at that branch, or scanned (the IMEI scan adds the item directly).
- **Batch items:** quantity is auto-allocated **FEFO** (first expiry, first out). Expired batches are never sold; batches within 30 days of expiry show a warning.
- **Stock check:** selling more than `available` is blocked unless the setting `allow_negative_stock` is on (default off).
- **Held sales:** saved per register. They don't reserve stock, but are re-checked on resume.
- **Completing a sale writes, atomically:**
  - the sale with its lines and payments;
  - one `stock_movement` per line (or per batch allocation);
  - serial status → `sold`;
  - a khata entry if a credit tender was used (phase D);
  - a cash movement for the cash tender (phase D).
- **Invoice number:** per-branch, gap-free sequence `BR1-2026-000123`, used for Mushak 6.3 compliance.
- **Idempotency:** each sale has a client-generated `idempotencyKey`. A retry with the same key returns the existing sale.

### 5.3 Returns and exchanges

- **Lookup:** find the original by invoice number, scan, or customer phone.
- **Quantity:** pick lines and quantities, up to sold minus already returned.
- **Restock:** reason plus a "restock?" choice (yes: stock movement `+`; no: mark defective, and serials → `defective`).
- **Refund:** to the original tender, or as cash, khata credit or a store-credit gift card. Writes a credit note (Mushak 6.7, phase D).
- **Exchange:** a return plus a new sale in one flow; only the difference is paid or refunded.
- **Return window:** a setting (default 7 days). Overriding it needs a manager PIN.

### 5.4 Inventory rules

- **Never edit stock directly.** `on_hand = Σ movements`, and adjustments must carry a reason: damaged, lost, found, expired, internal use, or correction.
- **Transfer:**
  1. **Draft.**
  2. **Sent:** a `transfer_out` movement at the source; serials → `in_transfer`.
  3. **Received:** a `transfer_in` movement at the destination. A partial receive is possible, and the difference is logged as `transfer_loss` with a reason.
  4. **Paperwork:** a Mushak 6.5 document is generated (phase D template).
- **Stock count:**
  1. Choose a scope: all products, a category, or a shelf.
  2. Freeze the snapshot quantities.
  3. Counters enter quantities (scanner friendly, works on phone).
  4. Variance report.
  5. Approve, which posts `count` movements for the differences.
- **Low stock:** `available <= reorder_level` shows on Home and in the alerts list.

### 5.5 Purchases

- **PO statuses:** Draft → Ordered → Partially received → Received → Closed (or Cancelled).
- **GRN** (goods received note): records quantity per line and cost. Serials are entered (scan, or paste many at once). Batches need a batch number and expiry. It writes `grn` movements.
- **Weighted average cost** is updated on each GRN:
  `new_avg = (on_hand*avg + recv_qty*recv_cost) / (on_hand + recv_qty)`.
- **Landed cost:** optional extra charges (transport, labour) are spread across lines by value.
- **Supplier balance:** a GRN increases the payable to the supplier (ledger in phase D).

### 5.6 Variants (fashion)

- The parent defines attributes, for example Size [S, M, L, XL] × Colour [Red, Black].
- A matrix editor generates the children, each with its own SKU, barcode, price override and stock.
- Children count as **1 product** toward `limit.products`.

### 5.7 Labels

- **Templates:** 38×25 mm and 50×25 mm, plus A4 sheets (3×8, 4×10).
- **Fields:** name (en/bn), price, MRP, barcode (Code128 / EAN-13), SKU, shop name.
- **Print queue:** fill it from a product list or "print labels for this GRN".
- **Output:** a print-ready HTML page; direct TSPL output comes in phase G.

## 6. Backend design (phase H)

```sql
create table categories (id uuid pk, tenant_id uuid not null, parent_id uuid, name_en text, name_bn text, sort int, archived_at timestamptz);
create table brands (id uuid pk, tenant_id uuid not null, name text, archived_at timestamptz);
create table units (id uuid pk, tenant_id uuid not null, name text, is_base bool);
create table unit_conversions (tenant_id uuid, from_unit uuid, to_unit uuid, factor numeric(14,6), primary key (tenant_id, from_unit, to_unit));
create table products (id uuid pk, tenant_id uuid not null, parent_id uuid, kind text, name_en text not null, name_bn text,
  sku text, barcode text, category_id uuid, brand_id uuid, unit_id uuid, tracking text, track_stock bool,
  vat_rate numeric(6,3), sd_rate numeric(6,3), price_includes_vat bool, cost bigint, price bigint, mrp bigint, min_price bigint,
  warranty_months int, reorder_level numeric(14,3), attributes jsonb, online jsonb, images text[],
  version int default 1, created_at timestamptz, updated_at timestamptz, archived_at timestamptz,
  unique (tenant_id, sku), unique (tenant_id, barcode));
create table price_lists (id uuid pk, tenant_id uuid, name text, min_qty numeric);
create table price_list_items (price_list_id uuid, product_id uuid, price bigint, primary key (price_list_id, product_id));
create table bundle_items (bundle_id uuid, product_id uuid, qty numeric(14,3));

create table stock_levels (tenant_id uuid, branch_id uuid, product_id uuid, on_hand numeric(14,3), reserved numeric(14,3),
  avg_cost bigint, primary key (branch_id, product_id));            -- maintained by trigger from movements
create table stock_movements (id uuid pk, tenant_id uuid, branch_id uuid, product_id uuid, qty numeric(14,3),
  reason text, ref_type text, ref_id uuid, unit_cost bigint, batch_id uuid, serial_ids uuid[], at timestamptz, by uuid);
create table serials (id uuid pk, tenant_id uuid, product_id uuid, serial text, status text, branch_id uuid,
  grn_id uuid, sale_id uuid, warranty_until date, unique (tenant_id, product_id, serial));
create table batches (id uuid pk, tenant_id uuid, product_id uuid, branch_id uuid, batch_no text, mfg_date date, expiry_date date, qty numeric(14,3));

create table sales (id uuid pk, tenant_id uuid, branch_id uuid, register_id uuid, session_id uuid, invoice_no text,
  customer_id uuid, cashier_id uuid, subtotal bigint, discount_total bigint, vat_total bigint, sd_total bigint, rounding bigint,
  total bigint, status text, idempotency_key uuid, buyer jsonb /* name, BIN, address for 6.3 */, created_at timestamptz,
  unique (tenant_id, idempotency_key), unique (branch_id, invoice_no));
create table sale_lines (...); create table sale_payments (id uuid pk, tenant_id uuid, sale_id uuid, method text, amount bigint, trx_id text, meta jsonb);
create table returns (...); create table return_lines (...);
create table doc_sequences (tenant_id uuid, branch_id uuid, doc text, year int, next bigint, primary key (branch_id, doc, year));

create table suppliers (id uuid pk, tenant_id uuid, name text, phone text, bin text, address jsonb, opening_balance bigint);
create table purchase_orders (...); create table po_lines (...); create table grns (...); create table grn_lines (...);
create table transfers (...); create table transfer_lines (...);
create table stock_counts (...); create table stock_count_lines (...);
```

**Critical server logic:**
- **Completing a sale is one Postgres function:** `rpc_complete_sale(payload jsonb)` (`security definer`, checks membership). In one transaction it:
  1. locks `stock_levels` rows (`select … for update`, ordered by product_id to avoid deadlocks);
  2. validates stock, serials and batches;
  3. takes the next invoice number from `doc_sequences` (`update … returning`, gap-free);
  4. inserts the sale, lines and payments;
  5. inserts the movements;
  6. updates serials;
  7. writes khata and cash entries.

  If the idempotency key already exists, it returns the existing sale.
- **Stock trigger:** a trigger on `stock_movements` keeps `stock_levels.on_hand` and `avg_cost` up to date.
- **Same pattern elsewhere:** `rpc_receive_grn`, `rpc_send_transfer`, `rpc_receive_transfer`, `rpc_post_count`, `rpc_return_sale`.

**Endpoints** (`/api/v1/t/:slug`):
- **Products:** `products` (CRUD, `?q=&category=&low_stock=`), `products/import` (async job, returns `job_id`), `products/:id/labels`.
- **POS and sales:** `pos/lookup?code=` (barcode, SKU or IMEI), `sales` (POST with `Idempotency-Key`), `sales/:id/void`, `sales/:id/returns`.
- **Inventory and purchases:** `stock?branch=`, `adjustments`, `transfers/:id/send|receive`, `counts/:id/submit|approve`, `purchase-orders`, `grns`.

**Offline POS (later, `pos.offline`):**
- The PWA caches products, prices and customers in IndexedDB.
- Sales made offline are queued with their idempotency keys and synced on reconnect.
- Invoice numbers come from a pre-allocated block per register (`BR1-R2-…`) to stay gap-free.
- Conflicts (stock went negative) are flagged for a manager, not rejected.

## 7. Entitlements used

- **POS:** `pos.core`, `pos.split_tender`, `pos.hold_resume`, `pos.returns`, `pos.manager_pin`, `pos.scale_barcode`.
- **Catalogue:** `catalog.variants`, `catalog.units`, `catalog.price_lists`, `catalog.bundles`, `catalog.bulk_import`, `catalog.labels`.
- **Inventory:** `inventory.multi_branch`, `inventory.transfers`, `inventory.counts`, `inventory.adjust_reasons`, `inventory.low_stock_alerts`.
- **Purchases:** `purchases.orders`, `purchases.partial_receive`.
- **Vertical packs:** `pack.electronics`, `pack.fashion`, `pack.pharmacy`, `pack.wholesale`.
- **Limits:** `limit.products` (on create and import), `limit.registers`, `limit.branches`.

## 8. Acceptance checklist

- [x] A new shop completes the wizard on a phone in under 5 minutes, and the checklist reflects progress.
- [x] POS: scan, search, add a variant, add an IMEI item (serial required), add a batch item (FEFO), split payment cash + bKash with TrxID, then print the receipt. Works at all 4 sizes.
- [x] Keyboard-only sale is possible on desktop.
- [x] Hold → resume works; return a partial line and get a refund to cash; exchange works.
- [x] Every stock number on the stock list equals the sum of its movements (a dev check button verifies this).
- [x] GRN with serials makes those serials sellable; transfer makes them unavailable until received.
- [x] Stock count variance posts the correct movements.
- [x] Product limit enforced: on the Lite plan the 101st product is blocked, with an upgrade option.
- [x] `posMath` unit tests cover VAT-inclusive and VAT-exclusive prices, cart discount spread, rounding and SD.

## 9. Open questions and risks

- **Retail VAT rate per category:** unverified, so keep rates configurable per product.
- **Scale barcode format** varies by brand. Make prefix, item length and weight/price digits configurable.
- **Big catalogues on cheap phones:** virtualise the product grid (windowing) above 500 items.

## 10. Implementation status (10 Dec 2026)

**Phase C UI is done.** Every item in the §8 checklist passes in a real browser (puppeteer) on the demo shops. There is still no backend: each shop's data lives in `localStorage` under `devengine_shop_v1_<tenantId>` (phase H swaps the store for the API with the same transaction payloads).

### 10.1 Data layer: `src/data/shop/`

| File | What it holds |
|---|---|
| `types.ts` | Product (standard, variant parent/child, service, bundle; tracking none/serial/batch), units, categories, brands, price lists, stock movements and levels, serials, batches, sales, returns, held sales, customers, suppliers, POs, GRNs, transfers, counts, adjustments, shop settings, onboarding state |
| `posMath.ts` | Pure money maths in paisa: half-up rounding, discounts, largest-remainder cart discount spread, SD before VAT, VAT-inclusive back-out, whole-taka rounding, quick-cash notes, settle (paid / remaining / change), weighted average cost, landed cost per unit, scale barcode parser |
| `stock.ts` | On-hand from levels, batch quantities from movements, FEFO allocation (expired batches never sell), sellable quantity (bundle, serial and batch aware), `verifyStock` (levels = Σ movements), low stock, expiring batches |
| `core.ts` | **Every write is a pure transaction** `(db, input, ctx) → db`: complete sale (idempotency key, discount cap, price floor, stock, serials, FEFO, TrxID, khata), void, return, exchange, hold/resume check, adjustments, transfers (save, send, receive with loss reason, cancel), counts (start, enter, submit, approve), POs and GRN (landed cost, weighted average cost, serials, batches, partial receive), products (limit check, opening stock, variant matrix, archive), customers and suppliers. Errors are `ShopError(code, message)` and nothing is saved |
| `seed.ts` | Demo catalogue per vertical, then 30 days of history generated through the real transactions (GRN, sales, a partial return, POs, a held sale, a transfer), so the demo data obeys the same rules. Includes a near-expiry and an expired pharmacy batch. `sampleCatalog()` feeds the wizard |
| `store.ts`, `actions.ts` | `ShopProvider`, `useShop(selector)`, `useShopRun()` (runs a transaction and saves), cross-tab sync, and plan usage sync (`limit.products`) |
| `posMath.test.ts`, `core.test.ts` | Unit tests: VAT-inclusive and exclusive, SD, discount spread, rounding, quick cash, idempotent sale, FEFO, serial rules, transfers, counts, GRN costing, product limit |

Invoice numbers are gap-free per branch and year (`BR1-2026-000123`); PO, GRN, transfer and count numbers follow the same pattern.

### 10.2 Screens

| Area | Files | Notes |
|---|---|---|
| Onboarding | `merchant/onboarding/OnboardingWizard.tsx`, `data/bdAddress.ts` | 7 steps, full screen, step rail on laptop and a progress bar on phones. Address: all 8 divisions and 64 districts, upazilas for the main retail districts (typed elsewhere). First products: quick add, CSV (template download), or the vertical's sample catalogue. Draft survives a refresh; Finish writes everything in one transaction and updates the tenant's vertical and name |
| Home | `merchant/home/Home.tsx`, `SetupChecklist.tsx` | Replaces the old hard-coded dashboard. Checklist with a progress ring (hide once all 6 are done), today's sales, transactions, gross profit, dues, 14-day chart, top products, low stock, expiring batches, recent sales. Follows the branch picker |
| POS | `merchant/pos/PosScreen.tsx`, `CartPanel.tsx`, `PaymentSheet.tsx`, `Pickers.tsx`, `usePosCart.ts` | Layout as §3.2: phone cart bar + full-height cart sheet, tablet 56/44 split, laptop 390 px and desktop 430 px cart. Scanner (burst under 50 ms + Enter, works without focus), barcode/SKU/IMEI/scale lookup, "create product" for an unknown code (prefills the barcode). Variant, IMEI, customer (quick add), keypad (qty/price) and discount dialogs. Price lists per customer and wholesale minimum quantity. Manager PIN when the discount is over the cashier cap or a price is under the floor. Payment sheet: tenders from settings, khata needs a customer, quick cash, TrxID with 30-day duplicate warning, split tender, large change, Enter completes. Receipt preview with print, SMS (queued, phase D), share link. Hold/resume (re-checks stock). Shortcuts F1 F2 F3 F4 F6 F8 F9 Esc + − Del. Register picker per branch |
| Sales | `merchant/sales/index.tsx`, `ReturnFlow.tsx`, `Receipt.tsx`, `TaxInvoice.tsx` | List with filters and CSV/PDF; invoice detail with reprint (copy), A4 Mushak-6.3, share, void with reason + PIN; return/exchange flow (lookup by invoice, phone or IMEI scan; restock or defective; refund to original, cash, khata or store credit; exchange collects or refunds the difference). 58/80 mm thermal receipts in en, bn or both |
| Products | `merchant/products/*` | List, editor (all kinds, variants matrix, serial/batch opening stock, bundles, price-list prices, online), categories, brands, units, price lists, CSV import with column mapping and row errors, labels (queue, 4 templates, Code 128 / EAN-13, A4 or roll). `barcode.ts` + tests, `csv.ts` + tests |
| Inventory | `merchant/inventory/*` | Stock by branch (low, out, expiring filters, value at average cost, verify stock), movement ledger, adjustments with reasons, transfers (send, receive, shortfall reason, Mushak-6.5 challan), blind counts with variance and approval, serial and batch registers |
| Purchases | `merchant/purchases/*` | PO list and editor, receive (GRN) with serials, batches, landed charges and partial receive, GRN print and labels, suppliers list |

### 10.3 Entitlements wired in this phase

`pos.hold_resume`, `pos.returns`, `pos.split_tender`, `pos.manager_pin`, `pos.scale_barcode`, `catalog.variants`, `catalog.units`, `catalog.price_lists`, `catalog.bulk_import`, `catalog.bundles`, `catalog.labels`, `inventory.transfers`, `inventory.counts`, `inventory.adjust_reasons`, `purchases.orders`, the electronics (serials) and pharmacy (batches) packs, and `limit.products` (Lite: product 101 is blocked with an upgrade card). Locked features name the cheapest plan that has them. Read-only shops can browse but every write is disabled.

### 10.4 Demo tips

- Demo controls (shop admin → Demo) now has **Verify stock**, **Restart setup wizard** and **Reset shop data**. Any slug without a demo tenant (for example `/nobin-store/admin`) starts in the wizard.
- Manager PIN is `1234`. The **Scan** button in the POS simulates a scanner burst.
- ⌘K searches the shop's real products, customers and invoice numbers.

### 10.5 Other changes

- `formatMoney` puts the minus sign before ৳ (`-৳0.15`, was `৳-0.15`).
- Dialogs focus `[data-autofocus]` first (the PIN field instead of the close button).
- Removed legacy pages: `pos/POSPage.tsx`, `dashboard/DashboardPage.tsx`, `sales/SalesPage.tsx`, `inventory/InventoryPage.tsx`, `purchases/PurchasesPage.tsx`, `suppliers/SuppliersPage.tsx`, `products/ProductsPage.tsx`, `CategoriesBrandsPage.tsx`. Pages from later phases that still read the old mock lists import them from the `legacy*.ts` files.

### 10.6 Verified

- `tsc` clean, 73 vitest tests pass, `vite build` passes.
- Puppeteer: 408 page loads (every phase C route and the older merchant pages, 4 demo shops, at 390, 768, 1280 and 1600 px) with no horizontal overflow and no page errors. Flow scripts cover the full POS sale (scan, IMEI, PIN, split cash + bKash, receipt, hold/resume, F9, cash change), variants, FEFO batches, Lite gating, scale barcodes, the wizard on desktop and phone, sales returns/exchange/void, GRN, transfers and counts.

### 10.7 Left for later phases

- Register sessions (open/close float, Z report) and gift cards: phase D. Receipt SMS is queued but not sent until phase D.
- Offline POS (`pos.offline`) and the customer display: later.
- Product photos come from a demo set; real upload arrives with storage in phase H.
- The product grid is not virtualised yet; needed above about 500 items (§9).
