# H9 · Reports and VAT

**Status:** ◐ done locally; a VAT professional's review is open · **Depends on:** H3, H4, H5 (the data being reported) · **Unblocks:** H10

**Goal:** every report in the Reports catalogue and the VAT (Mushak) registers computed on the server from the ledgers, fast enough on a year of data, exportable to CSV and PDF, and checked by an accountant.

**Read first:** phase D §5.5 and §6; ADR-010. Rules and figures: `packages/core/src/vat.ts` and `packages/core/src/reports/`. Server: `src/modules/reports/`. Web: `src/data/shop/useReports.ts`, `src/merchant/reports/*`, `src/merchant/finance/`.

---

## How it works (ADR-010)

A report has two halves. **Facts** are totals gathered from the ledgers: in SQL on the server, in the browser for the demo. A **presenter** in `packages/core/src/reports` turns facts into figures, chart and table, and both sides use the same one. Reports read the live tables: the planned nightly rollups were measured and are not needed.

## Tables

`export_jobs`, `debit_notes`, and the supplier's VAT invoice on `grns` (number, date, VAT, paid through a bank). Migration `20261221090000_reports_vat`. The registers are read from sales, returns, purchases and stock movements.

## Endpoints

- `GET /t/:slug/reports/:key?from=&to=&branch=` (first 2,000 rows; `more` says how many are left) · `GET /finance`
- `GET /vat/month?month=` · `GET|PUT /vat/turnover` · `GET /vat/forms/:kind/:id` (transfer, credit, debit) · `POST /vat/debit-notes` · `PUT /grns/:id/vat-invoice`
- `POST /exports` → job → `GET /exports/:id` → `GET /exports/:id/file` (only the person who asked; removed after a day)

## Tasks

- [x] Report builders on the server, with Dhaka day boundaries.
- [x] Plan, role and branch checks per report; profit and cost columns left out for people who may not see them.
- [x] Speed measured on a year of generated data, instead of a `reports.rollup` job.
- [x] `exports` job: CSV and PDF, Bangla shaped properly, kept in private files.
- [x] Debit notes, supplier VAT invoices, customer BIN/NID, turnover before DevEngine.
- [x] Web: reports, VAT centre, finance and Mushak prints in API mode.
- [x] VAT rules checked in the law text (Notes).

## Exit criteria

- [x] All reports match the demo's own report code on the same data, and the VAT figures match hand calculations.
- [ ] A VAT professional signs off the forms and registers (owner arranges; samples and questions in [docs/vat-review](../../../docs/vat-review/README.md)).
- [x] Exports arrive as CSV and PDF.

## Notes

**How it was checked (16 Dec 2026):** the tests of `test/reports.spec.ts` compare all 37 reports with the demo over five date ranges and every branch, and check roles, plans, debit note against void at the same moment, and exports. In Chrome: every report, VAT centre, finance, debit note, earlier sales, goods receipt with a VAT invoice, customer BIN, all printed forms, CSV and PDF; owner, accountant and cashier; widths 390, 1280 and 1920; English and Bangla; the demo, and a plan without Mushak.

**Speed,** on 110,000 sales and 360,000 stock movements: every report under 0.5 s for a month, and under 0.5 s for a year except the registers 6.1, 6.2 and 6.2.1 (about 4 s). Those open at most 62 days on the screen; an export takes any range up to 400 days (a year of 6.2.1: 360,000 lines in 5 s). The process held 1.5 GB after four such exports in a row: give the worker its own memory limit in H10.

**VAT rules in the law** (VAT and SD Act 2012 on bdlaws.minlaw.gov.bd, act 1106, read 16 Dec 2026)
- Return within 15 days after the month, or the next working day (s.64, from 1 Oct 2026).
- Credit needs the supplier's BIN and Mushak-6.3; above Tk 1 lakh, full payment through a bank or mobile banking; none for goods sold below 15% (s.46).
- 15% standard; local trade 7.5%, medicine 3%, fuel 2% (s.15, Third Schedule). Turnover tax 4% until fixed amounts are gazetted (s.63). Enlistment above Tk 30 lakh in 12 months (s.2(48)).
- A shop that resells keeps 6.2.1; 6.1 and 6.2 are for makers. Records are kept 5 years (s.107).
- Only in secondary sources: registration above Tk 50 lakh; NBR-approved software above Tk 5 crore.

**Forms:** columns follow NBR's PDFs (`https://nbr.gov.bd/uploads/form/`, e.g. `Mushak_6.3_.pdf`); 6.7 and 6.8 follow a published copy, as NBR's file wasn't found.

**Known limits**
- Goods are valued at what the supplier billed, VAT included. So profit of a VAT-registered shop reads too low by the VAT it can deduct; Finance says so. The same cost is in the stock columns of 6.2.1 and the value of 6.5.
- The delivery charge's VAT is not in the 9.1 figures.
- The turnover monitor counts every sale, VAT and exempt goods included, so it warns early.
- A debit note corrects the VAT only. The money is taken through the customer's khata.
- The shop files its return itself: DevEngine doesn't send anything to NBR.
