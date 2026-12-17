# H4 · Money and customers

**Status:** ☑ done (local) · **Depends on:** H3 · **Unblocks:** H5 (COD and customer data), H9

**Goal:** khata (customer credit), supplier payables, promotions, coupons, gift cards, store credit, loyalty and expenses on the server, with every balance provably equal to its ledger.

**Read first:** phase D §6 and its rules sections; design §6.3 (append-only ledgers). Prototype: `src/data/shop/{ledger,money,promotions,expenses}.ts`, `src/merchant/{khata,customers,suppliers,promotions,expenses,cash}/*`, `phaseD.test.ts`.

---

## Tables

`customers` (+ group), `customer_addresses`, `customer_groups`, `khata_entries` (**ledger**, kinds `gave`/`got`, reversals), `customer_balances` (due and points), `reminders`, `messages` (SMS and WhatsApp log), `share_links` (public statement tokens), `supplier_entries` (**ledger**: opening, bill, payment, return), `supplier_balances`, `supplier_returns` + lines, `promotions`, `promotion_redemptions`, `gift_cards`, `gift_card_txns` (**ledger**), `loyalty_txns` (**ledger**), `expense_categories`, `expenses`.

**Decided while building (differs from the first draft of this page):**

- **No `supplier_payments` table.** A payment is a row of the supplier ledger with its method, reference and number; a second table would hold the same money twice.
- **No `shop_coupons` table.** A coupon is a promotion with a code, as in the prototype, so both follow one set of rules.
- **No `loyalty_config` table.** The loyalty programme and the khata settings are sections of `tenant_settings` (versioned, If-Match), so they reach the till with the others.
- **Reversals point back.** Ledger rows are never updated: a reversal carries `reverses` (unique), and "already reversed" is read from that.
- **Balances are locked by updating them.** `customer_balances`, `supplier_balances` and `gift_cards.balance` change in the same transaction as the ledger row, so two tills can't spend the same points or card.
- **Lock order** of a sale: sale → session → stock by product id → limited offers by id → customer balances by id → gift cards by id → document number.
- **Offline:** khata is allowed and flagged `credit_limit` when it goes over; gift cards and points need a connection, because another till may have spent them.
- **Photos** of khata entries and receipts are private: sent with the entry, stored under `private/`, and only served to people who may see the ledger.
- **Reminders by WhatsApp can't be sent by the server** (click-to-chat). They stay in the "due now" list until somebody sends them.
- **The statement page takes no payments yet.** It shows the shop's own wallet numbers; paying online comes with the gateway in H5.

## Endpoints (main ones)

- `/t/:slug/customers` (full profile, groups, addresses) · `/customers/:id/khata` (entries, cursor) · `POST /khata` (got/gave, idempotent) · `POST /khata/:id/reverse` · `POST /customers/:id/reminders` · `POST /customers/:id/statement-link`
- Public: `GET /store/:slug/statements/:token` (read-only statement, rate-limited, view counter)
- `/t/:slug/suppliers/:id/ledger` · `POST /suppliers/:id/payments` (idempotent)
- `/t/:slug/promotions` (CRUD, schedule, pause; a coupon is a promotion with a code) · `POST /promotions/preview` (cart → applied promotions; same engine as the POS)
- `/t/:slug/gift-cards` (issue, top up, void, balance) · `/loyalty` (members, points history, adjust; the programme itself is the `loyalty` settings section)
- `/t/:slug/expenses`, `/expense-categories`
- POS integration: credit ("due") payment with the credit-limit check and manager PIN override; gift card and loyalty payment methods; "Collect due".

**From H3:** `customers` exists (core profile, group as text, credit limit); extend it, don't recreate it. The till, return and exchange refuse khata, gift card, loyalty and store credit until this step adds them (`SALE_TENDERS` in `packages/contracts/src/sales.ts`). Coupons and promotions at the till are hidden in connected mode (`useSaleFeatures`). Offline sales need a credit-limit flag (`SALE_FLAGS`).

## Tasks

- [x] Schema + migration; RLS; ledgers append-only; balances updated in the same transaction.
- [x] Credit sales: the sale writes a `gave` khata entry in the same transaction; credit limit enforced server-side (`409 credit_limit` unless a manager's approval is sent).
- [x] Promotions engine from `@devengine/core` used for preview and for the sale total (H3 service picks it up).
- [x] Jobs: `khata.remind` (daily 10:00 Dhaka, per shop rules; SMS through the H7 queue, console sender until then), `loyalty.expire`, `giftcards.expire` (nightly), `ledgers.verify` extended to khata, supplier, gift card and loyalty balances.
- [x] Web: khata, customers, suppliers, promotions, gift cards, loyalty and expenses screens in API mode.

## Tests

- Fixtures from `phaseD.test.ts` (khata balances and ageing, reversals, supplier ledger, promotions rules engine, gift card and loyalty maths, expenses).
- Property test: random khata and supplier entries → balance tables equal the ledgers.
- Concurrency: parallel gift card redemptions never take the balance below zero.
- The public statement link reveals nothing beyond that customer's statement, and expires.

## Exit criteria

- [x] Khata and supplier balances equal their ledgers (property test and nightly `ledgers.verify`; staging comes in H10).
- [x] Promotions results match the `core` engine tests exactly.
- [x] All money screens work in API mode at the four widths.

## Notes

**15 Dec 2026, built as:** migration `20261216090000_money_customers`; modules `khata`, `customers`, `rewards` (gift cards, loyalty), `promotions`, `expenses`, `purchases` (supplier ledger) and `money`; contracts `khata`, `customers`, `rewards`, `promotions`, `expenses`; rules in `packages/core/src/{khata,rewards,promotions}.ts`. Same web switch as H3 (`sales`). Web data layer: `src/data/shop/{moneyActions,useMoney}.ts`; screens wait for their data with `WhenLoaded`.

How it was checked:
- Backend 619/619. `khata.spec.ts`: entries, reversals, ageing, reminders, quiet hours, statement link, supplier payments and returns, expenses, 8 parallel supplier payments, random entries. `money-sales.spec.ts`: credit limit with ten tills at once, 20 parallel sales on one card, points, every kind of offer against the `core` engine, last coupon uses, offline, exchange on credit, mixed parallel run without deadlocks. After each file `ledgers.verify` finds nothing wrong. RLS check; no schema drift.
- Web 264/264, `core` 31/31, both typechecks, build.
- Browser on a throwaway database (dropped afterwards): group, customer with opening balance and limit, Gave with photo, Got by bKash, reversal, SMS reminder held for quiet hours, repeat, WhatsApp, statement link on a phone, notes, address, remove and bring back; supplier payment, reversal, goods back; expense with receipt, cancelled; gift card sold, topped up and spent; points and a coupon spent; khata sale over the limit with the manager's PIN; collect due into the drawer; returns to khata and store credit; exchange with the difference on khata; offline khata sale that arrived after reconnecting; the pages a cashier may not see. Afterwards every balance equalled its ledger (SQL).
- 11 pages at 390, 768, 1280 and 1600 px, Bangla at 390 and 1280: no sideways scrolling, no page errors. Demo mode: a sale and 19 pages.

Found in the browser and fixed: an exchange couldn't put the difference on khata; opening balances counted as "given today" and goods given back as "collected today"; reminder amounts read "৳550.5"; the sales list had no filter for khata, gift card and points; the share sheet promised a pay button that isn't there yet.

Not in this step: paying a due online from the statement page (H5); sending SMS for real (H7: the console sender writes it to the log).
Not verified: CSV export files, printed statements on paper, the SMS receipt button at the till (no real SMS yet), the expiry jobs over real nights (tested with shifted dates), shops with thousands of customers, CI (nothing pushed).
