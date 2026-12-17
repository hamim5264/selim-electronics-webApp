# H2 · Catalogue and stock

**Status:** ☑ done locally on 15 Dec 2026 (R2 and the CDN come with H10) · **Depends on:** H1 · **Unblocks:** H3 (sales need products and stock)

**Goal:** products, prices and stock on the server. Stock always equals the sum of its movements, purchases and transfers move stock correctly, and product images live in R2.

**Read first:** phase C §6 (tables and rules), design §6 (data model, ledgers, locking, search), §11 (R2 is in §2/§3). Prototype: `src/data/shop/{core,stock,catalog*}.ts`, `src/merchant/{products,inventory,purchases}/*`, `src/data/shop/core.test.ts`.

---

## Tables

`categories`, `brands`, `units`, `unit_conversions`, `products` (variants via `parent_id`; kinds: standard, variant parent, bundle, service, weighed), `price_lists`, `price_list_items`, `bundle_items`, `stock_levels` (summary: on hand, reserved, avg cost), `stock_movements` (**ledger**), `serials`, `batches`, `suppliers` (profile only; ledger in H4), `purchase_orders`, `po_lines`, `grns`, `grn_lines`, `transfers`, `transfer_lines`, `stock_counts`, `stock_count_lines`, `files` (upload records: key, kind, size, mime, owner). Uses `doc_sequences` (PO, GRN, transfer numbers).

## Endpoints (main ones)

- `/t/:slug/categories`, `/brands`, `/units` (CRUD, archive)
- `/t/:slug/products` (list with search + filters + cursor, create, update with `If-Match`, archive, variants, bundles, price lists) · `POST /products/import` (CSV, runs as a job)
- `/t/:slug/stock` (levels by branch) · `/stock/movements` (ledger, cursor) · `POST /stock/adjustments` (idempotent) · `/stock/counts` (start, count, finish → adjustments) · `/transfers` (create, send, receive)
- `/t/:slug/purchases` (PO create/send/cancel) · `POST /purchases/:id/receive` (GRN, idempotent) · serials and batches on receive
- `POST /t/:slug/files` (signed upload URL) → client uploads to R2 → `POST /files/:id/complete` → `images.process` job

## Tasks

- [x] Schema + migration; RLS; `stock_movements` append-only; composite FKs `(tenant_id, product_id)` etc.
- [x] Every stock change writes a movement **and** updates `stock_levels` in the same transaction (moving average cost on receive).
- [x] Search by any word or part of a word in the name (en, bn), SKU and barcode. *(Plain `LIKE` per shop instead of `tsvector`/`pg_trgm`: see MEMORY → Decisions.)*
- [x] Product limit (`limit.products`) enforced through `tenant_usage`.
- [~] R2: buckets `public-media` (served via `cdn.<domain>`) and `private-docs`; signed upload URLs (short-lived, size and MIME limits); `images.process` job with sharp (WebP, 3 sizes, metadata stripped). *(Built: signed short-lived upload links, size and type limits, 3 WebP sizes, metadata stripped, behind a storage interface that writes to `FILES_DIR`. The R2 adapter and buckets come with H10.)*
- [x] CSV import as a job with a per-row error report.
- [x] `ledgers.verify` (nightly) for stock: recompute levels from movements, alert on drift.
- [x] Web: products, inventory, purchases and supplier profiles in API mode (one switch: `VITE_API_MODULES=…,catalogue`).

## Tests

- Port the stock/purchase fixtures from `core.test.ts` (receive → avg cost; transfer out/in; count → adjustment; serial and batch rules).
- Property test: after a random sequence of receives, adjustments, transfers and counts, `stock_levels` = sum of movements for every product and branch.
- Concurrency: parallel GRN receive and adjustment on the same product keep levels consistent.

## Exit criteria

- [x] Stock equals the sum of movements after the property test and on a shop filled through the screens. (There are no demo shops any more.)
- [~] Product images upload, are processed and show in the web app (local). Through `cdn.<domain>`: H10.
- [x] Products, inventory and purchases screens work in API mode at 390/768/1280/1600 px.

## Notes

**15 Dec 2026, built as:** migration `20261215140000_catalogue_stock`; modules `catalogue`, `stock`, `purchases`, `files`; `src/storage`; jobs `image.process`, `products.import`, `ledgers.verify` (03:00), `files.sweep` (03:45). Goods receipts are `POST /t/:slug/grns` (with or without an order); lists of categories, brands, units and price lists load together from `GET /t/:slug/catalogue/setup`.

How it was checked:
- Backend 368/368 incl. `catalogue.spec.ts` and `stock.spec.ts` (average cost with landed charges, serials, batches, counts, transfers, random-sequence property test, parallel receipts / write-offs / product limit, drift found by the nightly check). RLS check; no schema drift.
- Web 245/245, both typechecks, build.
- Browser on a throwaway database (dropped afterwards): every product kind, photo, edit, "someone else changed this", archive, CSV import with bad rows, labels, adjustments, count → approve, transfer part received, order → part receipt with a van charge, receipt without an order, "Verify stock"; a branch cashier sees only their branch and no costs; Bangla at 1280 px. 28 pages at 390, 768 and 1600 px: no sideways scrolling, no console errors.

Not in this step: supplier bills, payments and returns (H4); selling (H3), so the till page says "not connected yet".
Not verified: R2; a real barcode scanner and label printer; Bangla at 390/768/1600 px; the web app with thousands of products; the jobs firing on their nightly schedule (the functions are tested directly).
