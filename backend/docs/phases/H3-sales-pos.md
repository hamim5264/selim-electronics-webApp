# H3 · Sales and POS

**Status:** ☐ not started · **Depends on:** H2 · **Unblocks:** H4, H5, H9

**Goal:** the POS sells against the server, safely under concurrency, and keeps selling offline. Returns, exchanges and voids work; the cash drawer and the Z-report are real.

**Read first:** design §6.2 (document numbers), §6.4 (last-unit locking), §9.3 (offline POS); phase C §6 (sales, returns, doc sequences); phase D §6 (register sessions, cash movements, VAT settings). Prototype: `completeSaleTx`, return/exchange/void in `src/data/shop/core.ts`, `posMath.ts`, `money.ts` (sessions), `src/merchant/pos/*`, `core.test.ts`, `phaseD.test.ts`.

---

## Tables

`sales`, `sale_lines`, `sale_payments` (**ledger**), `returns`, `return_lines`, `register_sessions`, `cash_movements` (**ledger**), `customers` (core profile: name, phone, group, credit limit; khata and the rest in H4), `vat_settings`. Uses `doc_sequences`, `devices`, `stock_movements`, `stock_levels`, `idempotency_keys`.

## Endpoints (main ones)

- `POST /t/:slug/sales` (idempotent; body has client sale id, lines, payments, client total) → `201` sale, or `409 out_of_stock` / `409 price_changed`
- `GET /t/:slug/sales` (cursor), `GET /sales/:id`, `GET /sales/:id/receipt` (data for 58/80 mm and A4)
- `POST /sales/:id/returns`, `POST /sales/:id/exchange`, `POST /sales/:id/void` (all idempotent, permission-checked, audited)
- `/t/:slug/register-sessions` (open with counted float, cash in/out, close with counted cash → expected vs counted, Z-report)
- `GET /t/:slug/pos/bootstrap` (catalogue, prices, promotions, customers, open session, settings for the device's branch; `?since=` for deltas)
- `/t/:slug/customers` (core CRUD + search, used by the POS)

## Tasks

- [ ] Schema + migration; RLS; ledgers append-only.
- [ ] `SalesService.complete` inside `TenantDb.run` at READ COMMITTED: lock `stock_levels` rows `for update` sorted by product id → check stock (unless negative stock allowed), serials, batches → price with `@devengine/core` (`posMath`, promotions from H4 when present) and compare with the client total → write sale, lines, payments, movements, cash movement → next invoice number from `doc_sequences` (gapless per branch and year) → update summaries → commit.
- [ ] POS requires an open register session when `pos.register_sessions` is on.
- [ ] Offline numbers: sales from the outbox keep their `R<register>-<seq>` receipt number and get the official invoice number on sync.
- [ ] Conflicts on sync are accepted and flagged (stock below zero, changed price, credit-limit overrun), never dropped.
- [ ] Web: Dexie cache + **outbox** (client UUID + Idempotency-Key per sale), sync in order on reconnect, offline banner shows the outbox count and last sync; card/bKash/Nagad live payments disabled offline; 72 h offline limit.
- [ ] Web: POS, sales history, returns and cash screens in API mode.

## Tests

- **Last unit:** 50 parallel sales for the last 10 units → exactly 10 succeed, 40 get `409 out_of_stock`, stock ends at 0, no deadlocks.
- Idempotency: the same offline sale sent 3 times → one sale.
- Doc numbers: parallel sales on one branch get gapless, unique invoice numbers.
- Fixtures from `core.test.ts` (sale, return, exchange, void, bundles, serials, VAT/SD rounding) and `phaseD.test.ts` (sessions, Z-report).
- Offline (Playwright): sell offline → reload → still in outbox → reconnect → synced once.

## Exit criteria

- [ ] Last-unit concurrency test passes.
- [ ] An offline sale syncs exactly once after 3 retries.
- [ ] The Z-report matches the prototype fixtures.
- [ ] POS works in API mode at all four widths, including a keyboard-only sale (F1 → SKU → Enter → F8 → Enter).

## Notes
