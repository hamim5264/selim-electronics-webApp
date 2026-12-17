# H3 · Sales and POS

**Status:** ☑ done locally (15 Dec 2026) · **Depends on:** H2 · **Unblocks:** H4, H5, H9

**Goal:** the POS sells against the server, safely under concurrency, and keeps selling offline. Returns, exchanges and voids work; the cash drawer and the Z-report are real.

**Read first:** design §6.2 (document numbers), §6.4 (last-unit locking), §9.3 (offline POS); phase C §6 (sales, returns, doc sequences); phase D §6 (register sessions, cash movements, VAT settings). Prototype: `completeSaleTx`, return/exchange/void in `src/data/shop/core.ts`, `posMath.ts`, `money.ts` (sessions), `src/merchant/pos/*`, `core.test.ts`, `phaseD.test.ts`.

---

## Tables

`sales`, `sale_lines`, `sale_payments` (**ledger**), `returns`, `return_lines`, `register_sessions`, `cash_movements` (**ledger**), `customers` (core profile: name, phone, group, credit limit; khata and the rest in H4), `registers`, `approvals` (a PIN given for one action), `tenant_settings` (one versioned row per settings section; VAT is one of them, so there is no separate `vat_settings`). Uses `doc_sequences`, `devices`, `stock_movements`, `stock_levels`, `idempotency_keys`.

## Endpoints (main ones)

- `POST /t/:slug/sales` (idempotent; body has client sale id, lines, payments, client total) → `201` sale, or `409 out_of_stock` / `409 price_changed`
- `GET /t/:slug/sales` (cursor), `GET /sales/:id`, `GET /sales/:id/receipt` (data for 58/80 mm and A4)
- `POST /sales/:id/returns`, `POST /sales/:id/exchange`, `POST /sales/:id/void` (all idempotent, permission-checked, audited)
- `/t/:slug/register-sessions` (open with counted float, cash in/out, close with counted cash → expected vs counted, Z-report)
- `GET /t/:slug/pos/bootstrap` (catalogue, prices, promotions, customers, open session, settings for the device's branch; `?since=` for deltas)
- `/t/:slug/customers` (core CRUD + search, used by the POS)
- Also built: `GET /sales/lookup`, `POST /sales/:id/review` (a flagged offline sale was checked), `POST /approvals`, `/t/:slug/registers`, `/t/:slug/settings/:section` (`If-Match` version), `POST /t/:slug/till/renew`

## Tasks

- [x] Schema + migration; RLS; ledgers append-only.
- [x] `SalesService.complete` inside `TenantDb.run` at READ COMMITTED: lock `stock_levels` rows `for update` sorted by product id → check stock (unless negative stock allowed), serials, batches → price with `@devengine/core` (`posMath`, promotions from H4 when present) and compare with the client total → write sale, lines, payments, movements, cash movement → next invoice number from `doc_sequences` (gapless per branch and year) → update summaries → commit.
- [x] POS requires an open register session when `pos.register_sessions` is on.
- [x] Offline numbers: sales from the outbox keep their `R<register>-<seq>` receipt number and get the official invoice number on sync.
- [x] Conflicts on sync are accepted and flagged (stock, price or tax, approval, serial, session), never dropped. *(Credit-limit overrun comes with khata in H4.)*
- [x] Web: Dexie cache + **outbox** (client UUID + Idempotency-Key per sale), sync in order on reconnect, offline banner shows the outbox count and last sync; 72 h offline limit; a service worker reopens the app after a reload without a connection. *(There are no live payment calls yet: wallets and cards are typed with their TrxID, which works offline too.)*
- [x] Web: POS, sales history, returns and cash screens in API mode.

## Tests

- **Last unit:** 50 parallel sales for the last 10 units → exactly 10 succeed, 40 get `409 out_of_stock`, stock ends at 0, no deadlocks.
- Idempotency: the same offline sale sent 3 times → one sale.
- Doc numbers: parallel sales on one branch get gapless, unique invoice numbers.
- Fixtures from `core.test.ts` (sale, return, exchange, void, bundles, serials, VAT/SD rounding) and `phaseD.test.ts` (sessions, Z-report).
- Offline (Playwright): sell offline → reload → still in outbox → reconnect → synced once.

## Exit criteria

- [x] Last-unit concurrency test passes.
- [x] An offline sale syncs exactly once after 3 retries.
- [x] The Z-report matches the prototype fixtures.
- [x] POS works in API mode at all four widths, including a keyboard-only sale (F1 → SKU → Enter → F8 → Enter).

## Notes

**15 Dec 2026, built as:** migration `20261215200000_sales_pos`; modules `sales`, `cash`, `pos`, `customers`, `shop-settings`; contracts `sales`, `cash`, `customers`, `shop-settings`; rules in `packages/core/src/{sales,cash}.ts`. Web switch: `VITE_API_MODULES=…,sales`. Web data layer: `src/data/shop/{tillActions,outbox,localDb,serverViews,useSales}.ts`; service worker `public/sw.js` + `src/api/offlineApp.ts`.

How it was checked:
- Backend 477/477 (`sales.spec.ts`, `cash.spec.ts`): 50 tills for the last 10, opposite lock order, gapless numbers, parallel returns, the same offline sale three times at once, flags, Z-report against the prototype. RLS check; no schema drift.
- Web 254/254 incl. the outbox (`outbox.test.ts`, with fake-indexeddb), both typechecks, build.
- Browser on a throwaway database (dropped afterwards): keyboard-only sale (768, 1280, 1600) and a tap sale (390, 768, 1600); IMEI, batch and bKash sale; hold/resume; new customer at the till; return, exchange, void; a cashier's discount and void with the owner's PIN (wrong PIN first); cash out, close with a reason, blind close; price changed and stock gone between cart and payment; every settings section saved, and an edit conflict; till registered, locked, switched by PIN.
- Offline in a production build: sell → reload offline → sell again → reconnect → each sale arrived once, in order; flagged sale reviewed; refused sale kept and sent again.
- 12 screens at 390, 768, 1280 px (English and Bangla) and 1600 px: no sideways scrolling, no console errors. Demo mode: a sale and 19 pages.

Found in the browser and fixed: demo mode crashed on the new user menu; after an approval the till asked for the PIN again; an offline reload gave a blank page; a second browser on a counter reused receipt numbers; Z-report times were cut off.

Not in this step: khata, gift card, loyalty and store credit as payment, promotions and coupons at the till, SMS and online receipts (H4, H6, H7). Branches are read-only in settings.
Not verified: a real receipt printer, cash drawer or scanner; a shop with thousands of products; two browsers selling offline on the same counter at the same moment (both would use the same next receipt number; the invoice numbers stay unique); CI (nothing pushed).
