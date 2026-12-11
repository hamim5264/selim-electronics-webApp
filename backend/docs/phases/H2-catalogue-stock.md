# H2 · Catalogue and stock

**Status:** ☐ not started · **Depends on:** H1 · **Unblocks:** H3 (sales need products and stock)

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

- [ ] Schema + migration; RLS; `stock_movements` append-only; composite FKs `(tenant_id, product_id)` etc.
- [ ] Every stock change writes a movement **and** updates `stock_levels` in the same transaction (moving average cost on receive).
- [ ] Search: `tsvector` (`simple` config) + `pg_trgm` on product name (en, bn), SKU, barcode.
- [ ] Product limit (`limit.products`) enforced through `tenant_usage`.
- [ ] R2: buckets `public-media` (served via `cdn.<domain>`) and `private-docs`; signed upload URLs (short-lived, size and MIME limits); `images.process` job with sharp (WebP, 3 sizes, metadata stripped).
- [ ] CSV import as a job with a per-row error report.
- [ ] `ledgers.verify` (nightly) for stock: recompute levels from movements, alert on drift.
- [ ] Web: products, inventory and purchases screens in API mode (`VITE_API_MODULES+=catalogue,stock,purchases`).

## Tests

- Port the stock/purchase fixtures from `core.test.ts` (receive → avg cost; transfer out/in; count → adjustment; serial and batch rules).
- Property test: after a random sequence of receives, adjustments, transfers and counts, `stock_levels` = sum of movements for every product and branch.
- Concurrency: parallel GRN receive and adjustment on the same product keep levels consistent.

## Exit criteria

- [ ] Stock equals the sum of movements after the property test and on the seeded demo shops.
- [ ] Product images upload, are processed, and show through `cdn.<domain>` in staging.
- [ ] Products, inventory and purchases screens work in API mode at 390/768/1280/1600 px.

## Notes
