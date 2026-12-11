# H4 · Money and customers

**Status:** ☐ not started · **Depends on:** H3 · **Unblocks:** H5 (COD and customer data), H9

**Goal:** khata (customer credit), supplier payables, promotions, coupons, gift cards, store credit, loyalty and expenses on the server, with every balance provably equal to its ledger.

**Read first:** phase D §6 and its rules sections; design §6.3 (append-only ledgers). Prototype: `src/data/shop/{ledger,money,promotions,expenses}.ts`, `src/merchant/{khata,customers,suppliers,promotions,expenses,cash}/*`, `phaseD.test.ts`.

---

## Tables

`customers` (full columns), `customer_addresses`, `customer_groups`, `khata_entries` (**ledger**, kinds `gave`/`got`, reversals), `customer_balances` (summary), `reminders`, `share_links` (public statement tokens), `supplier_entries` (**ledger**), `supplier_payments`, `supplier_balances` (summary), `promotions`, `promotion_redemptions`, `shop_coupons`, `gift_cards`, `gift_card_txns` (**ledger**), `loyalty_config`, `loyalty_txns` (**ledger**), `expense_categories`, `expenses`.

## Endpoints (main ones)

- `/t/:slug/customers` (full profile, groups, addresses) · `/customers/:id/khata` (entries, cursor) · `POST /khata` (got/gave, idempotent) · `POST /khata/:id/reverse` · `POST /customers/:id/reminders` · `POST /customers/:id/statement-link`
- Public: `GET /store/statement/:token` (read-only statement, rate-limited, view counter)
- `/t/:slug/suppliers/:id/ledger` · `POST /suppliers/:id/payments` (idempotent)
- `/t/:slug/promotions` (CRUD, schedule, pause) · `/coupons` · `POST /promotions/preview` (cart → applied promotions; same engine as the POS)
- `/t/:slug/gift-cards` (issue, top up, void, balance) · `/loyalty` (config, member points, adjust)
- `/t/:slug/expenses`, `/expense-categories`
- POS integration: credit ("due") payment with the credit-limit check and manager PIN override; gift card and loyalty payment methods; "Collect due".

## Tasks

- [ ] Schema + migration; RLS; ledgers append-only; balances updated in the same transaction.
- [ ] Credit sales: the sale writes a `gave` khata entry in the same transaction; credit limit enforced server-side (`409 credit_limit` unless a manager override token is sent).
- [ ] Promotions engine from `@devengine/core` used for preview and for the sale total (H3 service picks it up).
- [ ] Jobs: `khata.remind` (daily 10:00 Dhaka, per shop rules; SMS through the H7 queue, console sender until then), `loyalty.expire`, `giftcards.expire` (nightly), `ledgers.verify` extended to khata, supplier, gift card and loyalty balances.
- [ ] Web: khata, customers, suppliers, promotions, gift cards, loyalty and expenses screens in API mode.

## Tests

- Fixtures from `phaseD.test.ts` (khata balances and ageing, reversals, supplier ledger, promotions rules engine, gift card and loyalty maths, expenses).
- Property test: random khata and supplier entries → balance tables equal the ledgers.
- Concurrency: parallel gift card redemptions never take the balance below zero.
- The public statement link reveals nothing beyond that customer's statement, and expires.

## Exit criteria

- [ ] Khata and supplier balances equal their ledgers (property test and nightly verify on staging).
- [ ] Promotions results match the `core` engine tests exactly.
- [ ] All money screens work in API mode at the four widths.

## Notes
