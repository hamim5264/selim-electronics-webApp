# Phase D: Money and customers (khata, suppliers, promotions, cash, reports, VAT)

> Depends on: phase C (sales, purchases and stock movements produce the money events used here).
> Read first: [00-architecture.md](00-architecture.md) §6 (append-only ledgers, paisa), §11 (VAT).

## 1. Goal and outcome

The shop knows **who owes it, whom it owes, where the cash is, and what it earned**. It can:
- run promotions and loyalty;
- produce the NBR VAT documents (Mushak).

This is where we compete with Hishabee and TallyKhata on khata, and beat them on trust: everything is a ledger with an audit trail.

## 2. Scope

**In:**
- Customers and the khata ledger, with due reminders (SMS and WhatsApp mock).
- Customer groups.
- Suppliers ledger and payments.
- Promotions: discount rules and coupons.
- Gift cards and store credit.
- Loyalty points.
- Expenses.
- Register sessions (open/close, cash in/out, Z-report).
- Reports, including VAT/Mushak.
- Invoice and statement share links.

**Out:**
- Real SMS sending.
- Real NBR (iVAS) filing; there is no public API, so we only export.

## 3. Routes and screens

| Route `/:shop/admin/...` | Screen |
|---|---|
| `customers` | Customer list: name, phone, due, last purchase, group, risk badge (phase E). Filters: has due, overdue, group |
| `customers/:id` | Customer profile with tabs: **Khata** (ledger), Purchases, Loyalty, Gift cards, Notes, Addresses |
| `khata` | Khata home (also a phone bottom tab). Totals "You will get" and "You will give", today's collections, overdue list, reminder queue, plus **Got** / **Gave** buttons |
| `suppliers/:id` | Supplier ledger: GRNs, payments, returns, balance |
| `promotions`, `promotions/:id` | Discount rules and coupons |
| `gift-cards` | Issue, list, balance, history |
| `loyalty` | Programme settings and members |
| `expenses` | Expense list and entry (category, amount, method, receipt photo, branch) |
| `cash` | Register sessions list; current session panel |
| `cash/sessions/:id` | Z-report |
| `reports` | Report catalogue (cards), each opening `reports/:key` |
| `reports/vat` | VAT centre: Mushak registers and the monthly summary |

### 3.1 Khata UX (designed for speed on a phone)

- **Header:** "You will get ৳1,24,500" in green and "You will give ৳18,200" in red.
- **List:** customers sorted by due amount, with the last activity ("3 days ago") and a WhatsApp/SMS reminder icon.
- **Adding an entry** opens a sheet:
  - **Got** (money received) or **Gave** (credit given / goods on credit);
  - amount pad, note, date, optional photo;
  - Save. One-handed flow, under 5 seconds.
- **Customer khata screen:** a running-balance ledger (date, note, gave, got, balance). The sticky bottom bar has Got, Gave and Remind.
- **Share statement:** creates a public link `/:shop/s/:token`, a read-only statement page in bn/en with the shop's branding, a pay button (bKash pay link mock) and an expiry date.
- **Credit limit:** on POS, a khata tender above the limit needs a manager PIN.

### 3.2 Register session (cash drawer)

1. **Open:** count the float using denomination counting (৳1000, 500, 200, 100, 50, 20, 10, 5, 2, 1).
2. **During the shift:** cash in / cash out with reasons (bank deposit, petty expense, owner withdrawal).
3. **Close:** count the cash, and the system shows expected vs counted cash and the variance. A reason is needed if the variance is over ৳100 (a setting).
4. **Z-report:** printable. Shows sales by tender, returns, discounts, VAT collected, cash movements, expected and counted cash, variance and cashier.
5. **POS requires an open session** if `pos.register_sessions` is on.

### 3.3 Reports catalogue

| Group | Reports |
|---|---|
| Sales | Summary by day/branch/cashier/register · by product/category/brand · by payment method (incl. MDR fee and net) · hourly heatmap · returns |
| Profit | Gross profit (sales − cost snapshot) · profit by product/category · discounts given |
| Inventory | Stock value (avg cost) · low stock · dead stock (no sale in N days) · expiring batches · serial status · movement history |
| Customers | Dues ageing (0–30/31–60/61–90/90+) · top customers · collection report · loyalty liability |
| Suppliers | Payables ageing · purchase summary |
| Cash | Register sessions and variances · expenses by category · cash flow |
| Staff | Sales per staff · discounts/voids per staff (fraud signal) |
| **VAT** | **Mushak 6.1** purchase register · **6.2** sales register · **6.2.1** combined purchase-sales register for traders · **6.10** invoices > ৳2 lakh · **monthly 9.1 working summary** (output VAT, input VAT, net payable) · credit/debit notes (6.7/6.8) · transfer notes (6.5) · turnover monitor |

**Every report has:**
- a date range (presets: today, yesterday, this week, this month, last month, custom);
- a branch filter;
- a chart plus a table;
- export to CSV, Excel and PDF (`reports.export`);
- Print.

On phones, the chart appears first and the table switches to the card view.

## 4. Frontend implementation

```
src/merchant/
  customers/  CustomerList.tsx CustomerProfile/* KhataLedger.tsx EntrySheet.tsx ReminderSheet.tsx StatementShare.tsx
  khata/      KhataHome.tsx
  suppliers/  SupplierLedger.tsx SupplierPayment.tsx
  promotions/ PromotionList.tsx PromotionEditor.tsx engine.ts (pure, unit-tested)
  giftcards/  loyalty/  expenses/
  cash/       SessionPanel.tsx OpenSession.tsx CloseSession.tsx DenominationCounter.tsx ZReport.tsx
  reports/    ReportCatalogue.tsx ReportFrame.tsx (range, branch, export) reports/*.tsx vat/*.tsx
src/storefront/StatementPage.tsx   public statement /:shop/s/:token
```

**Types:**

```ts
type KhataEntry = { id; customerId; kind: "gave" | "got"; amount: Paisa; refType?: "sale"|"return"|"manual"|"payment_link";
  refId?; note?; photo?; at; by; reversedBy?: string }         // append-only, corrections = reversal entry
type Customer = { id; name; phone; nameBn?; groupId?; priceListId?; creditLimit?: Paisa; balance: Paisa /* derived */;
  addresses: Address[]; tags: string[]; loyaltyPoints: number; optInSms: boolean; createdAt }
type SupplierEntry = { id; supplierId; kind: "bill"|"payment"|"return"|"opening"; amount; refId?; at }
type Promotion = { id; name; type: "percent_off"|"amount_off"|"bxgy"|"bundle_price"|"tiered";
  scope: { productIds?; categoryIds?; brandIds?; all?: boolean }; value; minQty?; minAmount?;
  buy?: {qty; productIds}; get?: {qty; productIds; percentOff};
  channels: ("pos"|"online")[]; customerGroupIds?; startsAt; endsAt; daysOfWeek?; hours?; priority: number; stackable: boolean;
  couponCode?; usageLimit?; perCustomerLimit? }
type GiftCard = { id; code; initial: Paisa; balance: Paisa; customerId?; expiresAt?; status }
type LoyaltyConfig = { earnPer100: number; redeemValuePerPoint: Paisa; minRedeem: number; expiryMonths?: number; excludePromoItems: boolean }
type RegisterSession = { id; registerId; openedBy; openedAt; floatCounted: Paisa; closedBy?; closedAt?; counted?: Paisa; expected?: Paisa; variance?: Paisa; note? }
type CashMovement = { id; sessionId; kind: "sale_cash"|"refund_cash"|"cash_in"|"cash_out"|"expense"; amount; reason?; at; by }
type Expense = { id; branchId; categoryId; amount; method; note; receipt?; at; by }
```

## 5. Business rules

### 5.1 Khata

- **Balance:** `balance = Σ gave − Σ got`. A positive balance means the customer owes the shop.
- **A credit sale** (POS khata tender) writes a `gave` entry linked to the sale. A sale payment toward the due writes `got`.
- **Corrections:** entries are never edited. "Delete" writes a reversal entry and shows it with a strike-through. It needs `khata.write` plus a reason. Every action is audited.
- **Reminders:**
  - Template variables: `{customer} {shop} {amount} {pay_link}`.
  - Channels: SMS (uses SMS credits, limit `limit.sms_month`) or WhatsApp (click-to-chat link, free).
  - Can be scheduled ("every 7 days until paid") per customer.
  - Respect DND hours (21:00–09:00) and customer opt-out.
- **Pay link:** a statement page with a bKash/SSLCommerz pay button (mock). A successful payment writes a `got` entry with `refType: "payment_link"`.

### 5.2 Promotions engine (`engine.ts`, pure)

```
input: cart lines, customer, channel, now, active promotions, applied coupon
1. filter promos: active window, channel, customer group, coupon match
2. sort by priority desc
3. for each promo: compute eligible lines & discount; if !stackable and any discount already applied to a line → skip that line
4. bxgy: cheapest eligible items become the "get" items
5. never discount below 0 or below min_price unless promo.allowBelowMin
output: per-line discount allocations + list of applied promos (shown on receipt)
```

### 5.3 Gift cards, store credit and loyalty

- **Gift cards** are a tender. Partial use is allowed and the balance decreases. Issuing one is a sale of a "gift card" service item (not revenue until redeemed; reports show it as a liability).
- **Store credit** from returns is a gift card linked to the customer.
- **Loyalty earn:** `floor(net_amount / 100) * earnPer100` points, after redemptions. Points are reversed on return.
- **Loyalty redeem:** a tender capped at `balance * redeemValuePerPoint`.

### 5.4 Cash

- **Expected cash** at close:
  `float + Σ sale_cash − Σ refund_cash + Σ cash_in − Σ cash_out − Σ expense(cash)`.
- **One session per register.** A session cannot be closed while held sales exist unless they are discarded or transferred.

### 5.5 VAT and Mushak

- **Status gates the features.** VAT status (from Settings phase G):
  - `not_registered`: no VAT on receipts; the turnover monitor still runs.
  - `turnover_tax`: 4% turnover tax report; receipts without a VAT line.
  - `vat_registered`: full Mushak 6.3 receipts and registers.
- **Rules checked in the law on 16 Dec 2026** live in `packages/core/src/vat.ts`, with their sections; sources are in `backend/docs/phases/H9-reports-vat.md`.
- **Mushak 6.3 receipt** fields (a VAT professional still has to approve the layout):
  - seller name, address and BIN;
  - invoice number and date **and time**;
  - buyer name, address and BIN (prompted when the total exceeds the threshold setting, default ৳25,000, unverified);
  - per line: description, quantity, unit price, value excluding VAT, SD, VAT rate, VAT amount;
  - totals.
- **Registers** are built from the data:
  - 6.1 from GRNs (supplier BIN, invoice number, value, input VAT);
  - 6.2 from sales;
  - 6.2.1 combines both, day by day, with the stock balance.
- **6.10:** every sale or purchase invoice above ৳2,00,000 in the month.
- **9.1 summary:** output VAT − input VAT (only with the supplier's BIN and Mushak-6.3, only for goods sold at 15%, and above ৳1 lakh only when paid through a bank or mobile banking), adjustments, net payable, and a due date reminder (15th of the next month, or the next working day).
- **Credit note (6.7)** is generated on a return; **debit note (6.8)** on a price increase after the sale. Both link to the original invoice.
- **Turnover monitor:** the rolling 12-month turnover is shown with markers at ৳30 lakh and ৳50 lakh. At 90% of a threshold, Home shows a warning.

## 6. Backend design (phase H)

```sql
create table customers (id uuid pk, tenant_id uuid not null, name text, name_bn text, phone text, email text,
  group_id uuid, price_list_id uuid, credit_limit bigint, tags text[], opt_in_sms bool default true, notes text,
  loyalty_points int default 0, created_at timestamptz, archived_at timestamptz, unique (tenant_id, phone));
create table customer_addresses (...);
create table customer_groups (id uuid pk, tenant_id uuid, name text, price_list_id uuid, discount_pct numeric);
create table khata_entries (id uuid pk, tenant_id uuid not null, customer_id uuid not null, kind text check (kind in ('gave','got')),
  amount bigint check (amount > 0), ref_type text, ref_id uuid, note text, photo text, reverses uuid references khata_entries,
  at timestamptz, by uuid);
create view customer_balances as select tenant_id, customer_id,
  sum(case kind when 'gave' then amount else -amount end) as balance from khata_entries group by 1,2;
create table reminders (id uuid pk, tenant_id uuid, customer_id uuid, channel text, schedule jsonb, next_at timestamptz, status text);
create table share_links (token text pk, tenant_id uuid, kind text, ref_id uuid, expires_at timestamptz, views int default 0);

create table supplier_entries (...);  create table supplier_payments (...);
create table promotions (...); create table promotion_redemptions (promotion_id uuid, sale_id uuid, customer_id uuid, amount bigint);
create table gift_cards (...); create table gift_card_txns (...);
create table loyalty_config (tenant_id uuid pk, ...); create table loyalty_txns (...);
create table register_sessions (...); create table cash_movements (...);
create table expense_categories (...); create table expenses (...);
create table vat_settings (tenant_id uuid pk, status text, bin text, circle text, prices_include_vat bool,
  buyer_info_threshold bigint, default_vat numeric, efd_mode text);
```

**Reports:**
- SQL views or RPCs over sales, sale_lines, movements and ledgers (`rpc_report(key, params)`), with a 60-second cache in the Worker per tenant+params.
- Heavy exports run as queue jobs: the result is written to R2 and a signed download link is sent.
- **Materialised daily aggregates** (`daily_sales_agg` by branch, product and day) are refreshed nightly, plus incrementally after each sale.

**Endpoints** (`/api/v1/t/:slug`):
- **Customers:** `customers`, `customers/:id/khata` (GET ledger, POST entry), `khata/entries/:id/reverse`, `customers/:id/remind`, `share-links`.
- **Suppliers:** `suppliers/:id/ledger`, `supplier-payments`.
- **Promotions:** `promotions`, `promotions/evaluate` (cart → allocations; the server re-checks at sale time).
- **Loyalty and gift cards:** `gift-cards`, `loyalty`.
- **Cash and expenses:** `register-sessions/open|close`, `cash-movements`, `expenses`.
- **Reports:** `reports/:key?from=&to=&branch=`, `reports/:key/export`.
- **VAT:** `vat/mushak/:form?month=`.

**Public:** `GET /api/v1/store/:slug/s/:token` (statement, rate-limited) and `POST …/pay` (creates a gateway session).

**Jobs:**

| Job | When | Does |
|---|---|---|
| `reminders.dispatch` | every 15 min | Send reminders that are due, respecting DND hours |
| `loyalty.expire` | nightly | Expire points past `expiryMonths` |
| `vat.month_close` | 1st of the month | Pre-build last month's registers; notify the owner |
| `turnover.check` | nightly | Update the rolling 12-month turnover; warn near thresholds |

## 7. Entitlements used

- **Khata and customers:** `khata.core`, `khata.reminders_sms`, `khata.reminders_whatsapp`, `khata.credit_limits`, `customers.groups`.
- **Suppliers:** `suppliers.payables`.
- **Promotions and loyalty:** `promo.discount_rules`, `promo.coupons`, `promo.gift_cards`, `promo.loyalty`.
- **Cash and expenses:** `expenses.core`, `cash.register_reports`, `pos.register_sessions`.
- **Reports:** `reports.basic` (sales summary, stock list, dues), `reports.advanced` (all others), `reports.vat_mushak`, `reports.export`.
- **Limits:** `limit.sms_month`.

## 8. Acceptance checklist

- [x] A Got/Gave entry takes ≤ 3 taps on a phone, and the balance updates immediately.
- [x] A credit sale in POS appears in the customer's khata. Paying the due from POS reduces it.
- [x] Reversing an entry keeps the history and is audited.
- [x] The statement share link opens a public page with the correct balance and the shop's branding.
- [x] Promotions: 10% on a category, buy 2 get 1, a coupon code, and a non-stackable conflict all resolve as specified (unit tests).
- [x] Session: open → sales → cash out → close shows the correct expected cash and variance; the Z-report prints.
- [x] All reports filter by date and branch and export to CSV. VAT registers match the sample data by hand calculation.
- [x] The turnover monitor warns at 90% of ৳50 lakh in the demo data.

## 9. Open questions and risks

- **Mushak forms:** exact form layouts and numbering (6.3, 6.5, 6.7, 6.8) need a VAT professional's approval before go-live: samples and questions are in [vat-review](vat-review/README.md).
- **SMS rules:** BTRC rules on promotional SMS hours and masking registration. Treat reminders as transactional.
- **Points tax:** the tax treatment of loyalty points and gift cards needs accountant advice.

## 10. Implementation status (10 Dec 2026)

**Phase D UI is done.** Every item in the §8 checklist passes, through unit tests on the data layer and a real browser (puppeteer) on the demo shops. There is still no backend: each shop's data lives in `localStorage` under `devengine_shop_v1_<tenantId>`, now at schema version 2 (`migrate.ts` upgrades a version 1 shop in place).

### 10.1 Data layer: `src/data/shop/`

| File | What it holds |
|---|---|
| `types.ts`, `base.ts` | Phase D types (khata entries, supplier entries, share links, messages, reminders, promotions and redemptions, gift cards and their transactions, loyalty transactions, register sessions, cash movements, expenses, debit notes, audit) and the shared helpers every transaction uses (ids, gap-free numbers, audit) |
| `ledger.ts` | **Khata and supplier ledgers are append-only.** Got/Gave entries, reversals (a reversing entry, never an edit), FIFO ageing, overdue list, supplier payments, returns and opening balances, SMS (segments, DND hours, monthly limit, opt-out), reminders and the scheduled dispatch, statement share links and pay-by-link, and `verifyLedgers` (every cached balance = Σ its entries) |
| `promotions.ts` | The pure promotions engine: percent and amount off, buy X get Y, bundle price, tiered spend; scope by product, category or brand; days, hours, dates, usage limits, customer groups, coupons, stacking and priority, never below the minimum price |
| `money.ts` | Gift cards and store credit, loyalty (earn, redeem, reverse on return, expiry), register sessions (open with denominations, cash in and out, expected cash, close with variance, Z-report summary), expenses and categories |
| `core.ts` | The sale now runs promotions and coupons, gift card and points tenders, credit limits (manager PIN), and records the register session; void and return post the khata, card, points and drawer effects |
| `reportKit.ts`, `reports.ts` | 27 report builders over the same ledgers (sales, profit, inventory, customers, suppliers, cash, staff), each returning KPIs, a chart, a table and totals, filtered by Dhaka date range and branch |
| `vat.ts` | Mushak 9.1 summary (output − credit notes + debit notes − creditable input VAT, due on the 15th), registers 6.1, 6.2, 6.2.1, 6.5, 6.7, 6.8 and 6.10, input VAT eligibility (supplier BIN; bank or cheque above ৳1 lakh), debit notes and the rolling 12-month turnover monitor |
| `setup.ts` | Settings transactions: promotions, customer groups, loyalty, khata and cash settings |
| `seedMoney.ts` | 30 days of phase D history generated through the real transactions: credit sales, collections, reminders, supplier payments, closed register sessions with variances, expenses, promotions, gift cards and points, plus turnover brought forward so Rang Fashion sits at 93% of ৳50 lakh |
| `phaseD.test.ts` | 66 unit tests: seeds reconcile, khata got/gave/reversal/credit sale/return/void, credit-limit PIN, ageing, share and pay links, SMS rules, supplier ledger, every promotion type and conflict, register session expected and variance, gift cards, loyalty, VAT by hand calculation, turnover alert, every report's shape, and the v1 → v2 migration |

### 10.2 Screens

| Area | Files | Notes |
|---|---|---|
| Khata | `merchant/khata/KhataHome.tsx`, `KhataSettings.tsx` | "You will get / give", today's collections and credit, overdue, tabs (owing, overdue, advances, reminder queue), latest entries, sticky **Got / Gave**. Settings: reminder template, quiet hours, overdue days, statement link lifetime, drawer variance that needs a reason. Phone bottom tab |
| Customers | `merchant/customers/*` | List with filters, groups dialog, export; profile with khata ledger (running balance, reverse with reason, photo, print statement), purchases, loyalty, gift cards, notes, addresses; entry sheet (Got in ≤ 3 taps, method and TrxID, cash goes into the open drawer); reminders by SMS or WhatsApp; statement share links |
| Public statement | `storefront/StatementPage.tsx` | `/:shop/s/:token`, no sign-in, shop branding, Bangla/English, balance and recent entries (no notes or photos), mock bKash/Nagad/card **Pay now** that writes a Got entry. Expired and revoked links explain themselves |
| Suppliers | `merchant/suppliers/*` | List and payables, ledger (GRNs, payments, returns), pay from the drawer, return to supplier, reverse a payment, print |
| Cash drawer | `merchant/cash/*` | Panel per register (open with a denomination count, cash in and out, close with count and variance reason), session history, Z-report (print 80 mm) |
| Expenses | `merchant/expenses/Expenses.tsx` | List, filters, by-category chart, add (paid from the drawer, receipt photo), void with reason, categories |
| Promotions | `merchant/promotions/*` | List with state, editor for every type with a live preview on a sample cart |
| Gift cards, loyalty | `merchant/giftcards/GiftCards.tsx`, `merchant/loyalty/Loyalty.tsx` | Issue and print a card, balance and history, void; loyalty settings, members, run expiry |
| Reports | `merchant/reports/*` | Catalogue by group (locked reports name their plan), one frame for all: date presets or a custom range, branch picker, KPIs, chart (line, bars or the hour × day heatmap), table with totals, CSV/PDF export (`reports.export`), A4 print |
| VAT centre | `merchant/reports/VatCentre.tsx` | Turnover monitor (every plan), monthly 9.1 summary with due date, links to each register, debit note entry |
| Finance | `merchant/finance/Finance.tsx` | Profit and loss (from the gross-profit builder less expenses), expenses by category, cash flow, receivables, payables and gift card liability |
| POS | `merchant/pos/*` | Closed-register banner and open dialog when sessions are on; promotions priced live with offer lines; coupon entry; gift card and points tenders; credit-limit warning and PIN; **Collect due** from the cart; receipt shows offers, points and the khata balance; receipt SMS is queued for real (DND and limit aware). Returns, exchanges and voids move cash through the open drawer |
| Home | `merchant/home/Home.tsx` | Turnover alert (near or over a threshold) and dues with the overdue count, linking to Khata |

### 10.3 Entitlements wired in this phase

`khata.core`, `khata.reminders_sms`, `khata.reminders_whatsapp`, `khata.credit_limits`, `customers.groups`, `suppliers.payables`, `promo.discount_rules`, `promo.coupons`, `promo.gift_cards`, `promo.loyalty`, `expenses.core`, `pos.register_sessions`, `cash.register_reports`, `reports.basic`, `reports.advanced`, `reports.export`, `reports.vat_mushak` and `limit.sms_month`. Navigation adds Khata, Gift cards, Loyalty and Cash drawer; the old `customer-dues` and `registers` URLs still open the new pages.

### 10.4 Demo tips

- Demo controls add **Verify ledgers** and **Run scheduled jobs** (releases SMS held for quiet hours, sends due reminders, expires old points).
- Rang Fashion (Starter) shows the turnover warning on Home and in the VAT centre. Shifa Pharmacy (Business) has gift cards and loyalty. Selim Electronics (Growth) has register sessions, promotions, coupons and the VAT registers.
- Open a customer → **Share** to get a statement link, then open it in a private window to see the public page.

### 10.5 Other changes

- Removed legacy pages: `customers/CustomersPage.tsx`, `customers/CustomerDuesPage.tsx`, `expenses/ExpensesPage.tsx`, `finance/FinancePage.tsx`, `reports/ReportsPage.tsx`, `suppliers/SupplierPayablesPage.tsx`, `purchases/Suppliers.tsx`, `RegistersPage` and the `legacy*.ts` mock lists.
- Got is cyan and Gave is black, following the black and white theme (the theme maps red to black inside the shop admin).

### 10.6 Verified

- `tsc` clean, 139 vitest tests pass (66 new), `vite build` passes.
- Puppeteer: every phase D route and all 36 reports on Selim Electronics at 390, 768, 1280 and 1600 px wide, and on Shifa Pharmacy and Rang Fashion at 390 and 1280 px, with no horizontal overflow, no page errors and no React warnings. A POS flow script completes a sale that is recorded against the open register session.

### 10.7 Left for later phases

- Real SMS, WhatsApp and payment gateways (the statement's Pay now is mocked): phase H.
- Mushak layouts, the VAT thresholds and points tax still need an accountant's review (§9).
- Offline POS and the customer display: later.

