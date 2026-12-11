# H9 · Reports and VAT

**Status:** ☐ not started · **Depends on:** H3, H4, H5 (the data being reported) · **Unblocks:** H10

**Goal:** every report in the Reports catalogue and the VAT (Mushak) registers computed on the server from the ledgers, fast enough on a year of data, exportable to CSV and PDF, and checked by an accountant.

**Read first:** phase D §6 and its reports/VAT sections; design §10 (`reports.rollup`, `exports`). Prototype: `src/data/shop/{reports,reportKit,vat}.ts`, `src/merchant/reports/*`, `phaseD.test.ts` (report and VAT tests).

---

## Tables

Rollups (rebuilt nightly, never the source of truth): `rollup_daily_sales` (tenant, branch, Dhaka date, gross, discounts, tax, net, cost, count), `rollup_daily_products`, `rollup_daily_payments`, `rollup_daily_vat`. Plus `export_jobs` and the VAT registers as views over sales, returns and purchases.

## Endpoints (main ones)

- `GET /t/:slug/reports/:key?from=&to=&branch=` → `{ kpis, chart, table, totals }` (same shape as the prototype's report builders)
- `GET /t/:slug/vat/registers/:kind?month=` (Mushak purchase and sales registers) · `GET /vat/turnover` (threshold monitor) · Mushak 6.3 receipt data comes from the sale itself (H3)
- `POST /t/:slug/exports` (CSV/PDF of a report or list) → job → signed R2 link (and email)

## Tasks

- [ ] Report builders on the server: today's range from live tables, older ranges from rollups plus live data for today; Dhaka day boundaries everywhere.
- [ ] Plan gating per report (`reports.*` features) through `@Requires`.
- [ ] `reports.rollup` nightly job (idempotent; recomputes the last 3 days to catch late offline syncs).
- [ ] Indexes for the heavy queries; check plans with `EXPLAIN ANALYZE` on a year of generated data.
- [ ] `exports` job: CSV and PDF to `private-docs`, short-lived signed link.
- [ ] Web: reports and VAT screens in API mode.

## Tests

- Every report builder: server output equals the prototype builder's output for the same seeded data (fixture comparison).
- Rollups: rollup totals equal the live sums for each day.
- Performance: each report under 1 s on a year of data for a busy shop (≈100k sales).

## Exit criteria

- [ ] All reports match hand-calculated fixtures.
- [ ] An accountant signs off the Mushak 6.3 receipt and the VAT registers on real sample data (owner arranges; PLAN §8).
- [ ] Exports arrive as CSV and PDF.

## Notes
