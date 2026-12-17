# What our POS really does today (code inventory)

Read from the working tree of branch `backend-frontend` on 16 Dec 2026. Code and the project's own notes only; nothing was run, so "BUILT" means working code was found end to end (screen + API), not that it was tried.

**Read this first**
- **Nothing is live.** All of it runs on the owner's computer. Deploy, backups, monitoring, load test and legal texts are step H10, not started (`backend/docs/phases/H10-hardening-launch.md`). No real shop uses it yet.
- The same web app has two modes: a browser-only **demo** (mock data) and the **connected** mode (real API). Statuses below are for the connected mode; demo-only things are called out.
- Most of the work since commit `5e166a5` is not committed (`backend/MEMORY.md`, "Now").

**Count of the capabilities in sections 1 to 10 (114 rows; my own split, so the count depends on it):** 47 BUILT, 24 PARTLY, 39 NOT BUILT, 4 NEEDS OUTSIDE ACCOUNT.

**Status words**
- **BUILT**: screen and server code exist.
- **PARTLY**: something real works, but an expected part is missing.
- **NOT BUILT**: no working code.
- **NEEDS OUTSIDE ACCOUNT**: built, but not proven with, and useless without, a real gateway, courier, SMS company or domain.

---

## 1. Selling at the counter

| Capability | Status | Proof, or what is missing |
|---|---|---|
| Checkout, search, USB barcode scanner, camera scan | **BUILT** | `src/merchant/pos/PosScreen.tsx`, `src/hardware/scanner.ts`, `src/hardware/camera.ts`, `backend/src/modules/sales/` |
| Offline selling | **BUILT** | IndexedDB outbox, own receipt numbers, synced once: `src/data/shop/outbox.ts`, `localDb.ts`, `public/sw.js`. Stops after 72 hours without a connection; gift cards and points refused offline; till must have connected once. **The plan key `pos.offline` is never checked: every plan gets it** |
| Keyboard selling | **BUILT** | F1 to F9, +, -, Delete, Esc: `PosScreen.tsx`; Enter completes the payment: `PaymentSheet.tsx` |
| Touch selling | **BUILT** | Product grid, number pad (`src/merchant/pos/Pickers.tsx`), phone and tablet layouts. There is no separate "touch mode" switch |
| Split payment | **BUILT** | Up to 4 rows: cash, bKash, Nagad, Rocket, Upay, card, Bangla QR, khata, gift card, points: `src/merchant/pos/PaymentSheet.tsx`, `packages/contracts/src/sales.ts`. Wallet and card payments are **typed in with a TrxID**, not confirmed by the provider |
| Hold and resume | **PARTLY** | Works, but held sales are kept only in that browser (`src/data/shop/store.ts`, "Connected shops keep only this device's own things"). Another counter can't resume them |
| Returns and exchange | **BUILT** | `src/merchant/sales/ReturnFlow.tsx`, `backend/src/modules/sales/returning.ts` |
| Manager PIN approval | **BUILT** | One-use approvals checked by the server: `backend/src/modules/sales/approvals.service.ts` |
| Register sessions and Z-report | **BUILT** | Counted notes, variance with reason, blind close: `src/merchant/cash/`, `backend/src/modules/cash/`, `packages/core/src/cash.ts` |
| Scale barcodes (label printed by the scale) | **BUILT** | `parseScaleBarcode` in `packages/core/src/posMath.ts`, setup in `src/merchant/settings/sections/Selling.tsx`. Live weight from a connected scale: not built |
| Customer display (second screen) | **NOT BUILT** | Only the name in the catalogue |
| Tips / service charge | **NOT BUILT** | No code |
| Till lock and PIN switch between cashiers | **BUILT** | `src/merchant/shell/TillPad.tsx`, `backend/src/modules/access/` |
| Installable app / PWA | **PARTLY** | A service worker reopens the till offline (`public/sw.js`), but there is **no web manifest**, so no proper "Install app" |
| Android / iPhone app | **NOT BUILT** | Planned after launch in Flutter (`backend/PLAN.md` §5). Push code on the server has no app to send to |
| Bangla screens | **PARTLY** | Shop admin, shops' websites, receipts and PDFs are in both languages (`src/i18n/`, `packages/storefront-ui/src/locale.tsx`). English only: sign-up and application (`src/marketing/connected.tsx`) and Super Admin. Bangla wording still "needs native review" (`packages/core/src/entitlements/catalogue.ts`) |

## 2. Products and stock

| Capability | Status | Proof, or what is missing |
|---|---|---|
| Variants (size, colour) | **BUILT** | Matrix with own SKU, price and stock: `src/merchant/products/ProductEditor.tsx` |
| Fractional quantity (kg, feet, sft) | **BUILT** | A unit can have 3 decimals; any name can be added, e.g. feet or sft: `src/merchant/products/Setup.tsx`, `Pickers.tsx`. No width × height calculation |
| Unit conversions (box to piece) | **PARTLY** | Conversions can be typed in and are saved (`backend/src/modules/catalogue/setup.service.ts`), **but nothing uses them**: no selling, buying, stock or price code reads them. A product is bought and sold in its one unit only |
| Price lists (wholesale, dealer, online) | **BUILT** | Per customer or group, and automatic from a minimum quantity: `packages/core/src/sales.ts`, `backend/src/modules/sales/goods.ts` |
| Bundles | **BUILT** | Takes stock of the parts: `products.service.ts`, `backend/src/modules/sales/goods.ts` |
| Product import | **PARTLY** | CSV with column matching and error list: `src/merchant/products/Import.tsx`. No .xlsx, though the catalogue says "CSV or Excel". New products only |
| Product and list export | **BUILT** | CSV and PDF: `src/merchant/products/ProductList.tsx`, `src/workspace/export.ts` |
| Barcode labels | **BUILT** | Code 128 and EAN-13, label rolls and A4 sheets, TSPL/ZPL: `src/merchant/products/Labels.tsx`, `src/hardware/tspl.ts` |
| Product photos | **PARTLY** | **One photo per product** (`imageId` in `backend/prisma/schema.prisma`); no gallery or video |
| Several branches | **BUILT** | `backend/src/modules/branches/`, stock per branch in `backend/src/modules/stock/` |
| Stock transfers | **BUILT** | Draft, sent, received: `backend/src/modules/stock/transfers.service.ts` |
| Stock counts | **BUILT** | With approval of differences: `backend/src/modules/stock/counts.service.ts` |
| Low stock alerts | **BUILT** | Daily notice: `backend/src/modules/notices/notices.service.ts`. Plan key not checked |
| Reorder suggestions | **PARTLY** | "Suggested order" column in the low stock report (`packages/core/src/reports/stock.ts`), from the reorder level only. Not from sales speed, and it doesn't create a purchase order |
| IMEI / serial numbers | **BUILT** | Received, sold, returned, moved by serial: `src/merchant/inventory/Registers.tsx` |
| Batch and expiry, first-expiry-first-out | **BUILT** | `backend/src/modules/stock/stock-book.ts`, report "Expiring batches" |

## 3. Trade-specific needs

| Capability | Status | Proof, or what is missing |
|---|---|---|
| Warranty | **PARTLY** | Months per product, end date per serial, printed on the receipt, searchable. No warranty card or customer check page |
| Warranty claims | **NOT BUILT** | No table, no screen, **although the Electronics pack says "warranty and claims"** |
| Repair / servicing jobs | **NOT BUILT** | No code ("Repairs" is only an expense category) |
| Instalment / EMI (kisti) | **NOT BUILT** | Only for repaying a salary advance |
| Buying used goods | **NOT BUILT** | No code |
| Medicine database / generic names | **NOT BUILT** | Pharmacy pack = batch and expiry only |
| Size charts | **NOT BUILT** | Only a free text page on the website could hold one |
| Tailoring measurements | **NOT BUILT** | No code |
| Restaurant: tables, kitchen tickets, recipes, QR menu | **NOT BUILT** | No code |
| Production / manufacturing | **NOT BUILT** | No code |
| Jewellery weights and making charge | **NOT BUILT** | No code |
| Services / appointments | **NOT BUILT** | Products without stock can be sold; no booking calendar |
| Field sales / SR app / routes | **NOT BUILT** | No code |
| Dealer portal | **NOT BUILT** | Dealer price lists only |

## 4. Buying and paperwork

| Capability | Status | Proof, or what is missing |
|---|---|---|
| Quotations / estimates | **NOT BUILT** | No code |
| Sales orders (B2B) | **NOT BUILT** | Only online/phone orders in the order inbox |
| Delivery challan | **PARTLY** | Packing slip and courier label for online orders (`src/merchant/orders/OrderDetail.tsx`); Mushak-6.5 for transfers. No challan for a counter sale |
| Purchase orders, partial receiving, landed cost | **BUILT** | `src/merchant/purchases/`, `backend/src/modules/purchases/` |
| Supplier payables | **BUILT** | Ledger and ageing: `src/merchant/suppliers/SupplierLedger.tsx`, `suppliers.service.ts` |
| Supplier returns | **BUILT** | `returnToSupplier` in `SupplierLedger.tsx`, `SupplierReturn` table |

## 5. Customers and marketing

| Capability | Status | Proof, or what is missing |
|---|---|---|
| Khata (customer credit) with opening balance and ageing | **BUILT** | `src/merchant/khata/`, `backend/src/modules/khata/` |
| Credit limit | **BUILT** | `backend/src/modules/sales/settling.ts` |
| Due reminders by SMS, automatic | **NEEDS OUTSIDE ACCOUNT** | SSL Wireless and Alpha SMS built in: `backend/src/modules/auth/sms-providers.ts`, `khata/messages.service.ts`. No real SMS sent yet |
| Statement link | **PARTLY** | Public page with balance and the shop's wallet numbers: `src/storefront/ServerStatement.tsx`. The catalogue sells "a pay link", but **the customer can't pay on it**; "Pay now" exists only in the demo |
| Customer groups | **BUILT** | `src/merchant/customers/Groups.tsx` |
| CRM / follow-ups | **NOT BUILT** | Tags and one note field only |
| Bulk SMS campaigns | **NOT BUILT** | SMS kinds are reminder, statement, receipt, code (`packages/contracts/src/khata.ts`) |
| WhatsApp | **PARTLY** | Opens WhatsApp with the text ready; a person presses send. No WhatsApp Business API |
| Loyalty points | **PARTLY** | Earn, spend, expiry at the counter: `packages/core/src/rewards.ts`. One flat rate, no levels; online buyers see points but can't spend them |
| Membership cards | **NOT BUILT** | No code |
| Gift cards and store credit | **BUILT** | `src/merchant/giftcards/`, `backend/src/modules/rewards/` (counter only) |
| Coupons | **BUILT** | Counter and website: `backend/src/modules/promotions/` |
| Promotions | **BUILT** | % off, amount off, buy X get Y, bundle price, spend levels; days, hours, channel, group: `packages/core/src/promotions.ts` |
| Commission for salespeople | **NOT BUILT** | Report "Sales per staff" only |
| Sales targets | **NOT BUILT** | No code |

## 6. Online shop

| Capability | Status | Proof, or what is missing |
|---|---|---|
| Shop website, Bangla and English | **BUILT** | Server-rendered Next.js: `storefront/`, `packages/storefront-ui/` |
| Store builder with live preview, draft and restore | **BUILT** | 11 kinds of section: `src/merchant/online-store/ThemeEditor.tsx`, `packages/core/src/storefront.ts` |
| Number of designs | **BUILT** | **8 themes, 8 page templates, 16 colour sets** (`packages/core/src/themes.ts`) |
| Custom domain | **NEEDS OUTSIDE ACCOUNT** | DNS check and certificate gate are coded (`backend/src/modules/storefront/domains.service.ts`, `dns.ts`); the web server for it is not set up (H10) |
| Landing pages | **PARTLY** | A "Single product" home template and plain text pages. Not separate sales pages with an order form |
| Blog | **NOT BUILT** | Text pages only |
| SEO | **BUILT** | Titles, descriptions, sitemap, robots, JSON-LD, canonical, language links: `storefront/src/lib/page.ts`, `site-map/route.ts` |
| Facebook Pixel and Google Analytics 4 | **BUILT** | Browser events up to purchase: `storefront/src/lib/trackers.ts` |
| Facebook Conversions API (server side) | **NOT BUILT** | No code |
| TikTok pixel | **NOT BUILT** | No code |
| Abandoned cart / incomplete orders | **NOT BUILT** | No code |
| Product reviews | **NOT BUILT** | Left out on purpose (`backend/docs/phases/H6-storefront.md`) |
| Wishlist and customer accounts | **BUILT** | `backend/src/modules/storefront/accounts.service.ts` (sign-in code needs SMS) |
| Order inbox with statuses and bulk actions | **BUILT** | `src/merchant/orders/OrderInbox.tsx`, `backend/src/modules/orders/` |
| Paste a Messenger/WhatsApp order | **BUILT** | Reads name, phone, address, items in Bangla or English by rules: `packages/core/src/smartPaste.ts` |
| Messenger / WhatsApp chat inside the app | **NOT BUILT** | Only chat buttons on the website |
| SMS to the buyer about order status | **NOT BUILT** | A tracking page exists instead |
| AI features | **NOT BUILT** | Only a feature flag name in demo data |
| Online payment | **NEEDS OUTSIDE ACCOUNT** | **SSLCommerz only** (it carries bKash, Nagad, Rocket, cards): `backend/src/modules/payments/`. No direct bKash, Nagad, aamarPay or ShurjoPay. Tested only against a stand-in |

## 7. Delivery and COD

| Capability | Status | Proof, or what is missing |
|---|---|---|
| Courier booking by API | **NEEDS OUTSIDE ACCOUNT** | **Steadfast, Pathao, RedX** + manual: `packages/core/src/couriers/builtin.ts`. Super Admin can add more without a release. Never tried with a real account. (Paperfly, eCourier etc. appear only in the demo) |
| Manual delivery, zones, tracking page | **BUILT** | `src/merchant/delivery/` |
| COD risk / fraud check | **PARTLY** | Delivered/returned counts per phone, own shop + other DevEngine shops, hashed; block list; can ask for an advance or a code: `backend/src/modules/orders/risk.ts`. **No couriers' own success rate**, so it starts empty on day one |
| COD reconciliation and disputes | **BUILT** | `src/merchant/delivery/CodRecon.tsx`, `Disputes.tsx` |

## 8. Money, reports and VAT

| Capability | Status | Proof, or what is missing |
|---|---|---|
| Expenses with photo and categories | **BUILT** | `src/merchant/expenses/Expenses.tsx` |
| Other income | **NOT BUILT** | Only "cash in" on the drawer |
| Bank and mobile wallet accounts with balances | **NOT BUILT** | Payments have a method, but there are no accounts, balances or transfers |
| Double-entry accounting (chart of accounts, trial balance, balance sheet) | **NOT BUILT** | No code. "Accounting export (Tally)" says "Coming soon" |
| Owner's capital, loans, assets | **NOT BUILT** | "Owner withdrawal" is only a reason for cash out |
| Profit and loss | **PARTLY** | Sales less cost less expenses, marked "a management view": `src/merchant/finance/Finance.tsx`. Profit of a VAT-registered shop reads too low (H9, Known limits) |
| Reports | **BUILT** | **37 reports**, listed below |
| Report export | **PARTLY** | CSV and PDF with proper Bangla. No .xlsx, though the catalogue says "CSV, Excel and PDF" |
| VAT / Mushak forms | **PARTLY** | Built, but no VAT professional has checked them (`docs/vat-review/README.md`); delivery charge VAT missing from 9.1; nothing is sent to NBR; not NBR-approved software |

**The 37 reports** (`packages/core/src/reports/catalogue.ts`)
- *Sales:* summary, by product, by category, by brand, payment methods (with fees), busy hours, returns
- *Profit:* gross profit, profit by product, discounts
- *Stock:* list and value, low stock, dead stock, expiring, serials, movements
- *Customers:* dues ageing, top customers, collections, loyalty and gift card liability
- *Suppliers:* payables ageing, purchase summary
- *Cash:* register sessions, expenses by category, cash flow
- *Staff:* sales per staff, discounts and voids per staff
- *Delivery:* courier performance
- *VAT:* 9.1/9.2 workings, 6.2.1, 6.1, 6.2, 6.10, 6.7, 6.8, 6.5, turnover monitor

**Mushak papers:** 6.3 (tax invoice), 6.5, 6.7, 6.8 printed one by one; 6.1, 6.2, 6.2.1, 6.10 as registers; 9.1/9.2 as figures to copy into the return.

## 9. Staff

| Capability | Status | Proof, or what is missing |
|---|---|---|
| Roles | **BUILT** | 6 ready roles + custom: `packages/core/src/team/permissions.ts`, `backend/src/modules/staff/` |
| Activity log | **PARTLY** | Each person's own activity under Staff. **No log page for the whole shop** (`backend/MEMORY.md`) |
| Attendance | **BUILT** | Clock in by PIN, late, absent, monthly sheet: `backend/src/modules/hr/`. No fingerprint machine |
| Leave | **BUILT** | `src/merchant/staff/hr.tsx` |
| Payroll | **BUILT** | Allowances, overtime, advances, payslips: `payroll.service.ts`, `packages/core/src/hr.ts` |

## 10. Platform and owner

| Capability | Status | Proof, or what is missing |
|---|---|---|
| API access / webhooks for customers | **NOT BUILT** | No API keys, no outgoing webhooks |
| Moving in from another POS | **PARTLY** | Product CSV only. No import of customers, dues, suppliers or old sales; Hishabee/TallyKhata helpers are an open H10 task |
| Backups | **NOT BUILT** | Open task in H10 |
| Shop owner downloads all data | **PARTLY** | Lists and reports export one by one. The "Data and backup" page is **hidden in connected mode** (`LATER` in `src/merchant/settings/index.tsx`); a full ZIP can be made only by Super Admin (`shop-export.service.ts`) |
| Referral / reseller / partner programme | **NOT BUILT** | A coupon code is the only tool |
| One view over several shops | **NOT BUILT** | One login can belong to several shops but opens them one at a time, with no shop switcher. Branches of one shop can be seen together |
| Owner's dashboard on the phone | **PARTLY** | Home page fits a phone browser (`src/merchant/home/ConnectedHome.tsx`). No app and no push |
| In-app help and training | **PARTLY** | Support tickets and contacts (`src/merchant/help/Help.tsx`), set-up checklist. No guides or videos |
| Notifications | **PARTLY** | In-app and live, 8 kinds (`packages/core/src/notices.ts`). SMS and email need accounts; push needs an app |

### Hardware
| Capability | Status | Proof, or what is missing |
|---|---|---|
| Receipt printers 58/80 mm, label printers, cash drawer | **PARTLY** | USB, serial, Bluetooth (Chrome/Edge only), RawBT on Android POS, or the print window: `src/hardware/printing.ts`, `escpos.ts`. **No LAN printers. Checked only with a simulated printer, never a real one** |

---

## 11. Promises being sold without working code

Catalogue keys (`packages/core/src/entitlements/catalogue.ts`) compared with every use in `src`, `packages`, `backend/src`, `storefront/src`.

**A. No working code at all: 4 of 62 keys**

| Key | On plans | What is true |
|---|---|---|
| `pos.customer_display` | Business, Enterprise | No code |
| `api.access` | Enterprise | No code |
| `pack.fashion` | Business, Enterprise, **and the ৳299/month add-on** | The key is never checked. No size charts. The variant matrix belongs to `catalog.variants`, which the add-on also gives; Growth has that already, so **a Growth shop pays ৳299 for nothing new** |
| `pack.wholesale` | Business, Enterprise | The key is never checked. No dealer levels, no minimum order. Wholesale price lists belong to `catalog.price_lists` (Growth) |

**B. Part of the promise is missing**

| Key | Promise | Truth |
|---|---|---|
| `catalog.units` (Starter+) | "Sell by piece, box, dozen or kg" | Conversions are saved but never used |
| `pack.electronics` (Business+, ৳299) | "Serial/IMEI, warranty and claims" | No claims |
| `khata.reminders_sms` (Starter+) | "with a pay link" | The link shows wallet numbers; no payment |
| `catalog.bulk_import` (Growth+) | "CSV or Excel" | CSV only |
| `reports.export` (Growth+) | "CSV, Excel and PDF" | CSV and PDF |
| `staff.activity_log` (Growth+) | "See who changed what" | Per person only |

**C. Works, but the plan key is not checked, so it can't be a reason to upgrade:** `pos.offline` (sold from Business), `inventory.low_stock_alerts`, `inventory.multi_branch` (limited by `branches.multi` instead).

**D. Shown in the product as "Coming soon":** Google Merchant feed, accounting export to Tally (`src/merchant/settings/sections/General.tsx`).

---

## 12. Plans

Source: `packages/core/src/entitlements/plans.ts`, put into each database by `backend/src/db/platform-defaults.ts`. Super Admin can change them later, so a live database may differ. **15% VAT is added on top by default** (`packages/contracts/src/settings.ts`, `packages/core/src/platform/billing.ts`): Growth's bill is ৳1,378.85 a month.

| | Lite | Starter | Growth ("Most popular") | Business | Enterprise (private) |
|---|---|---|---|---|---|
| Month | ৳0 | ৳499 | ৳1,199 | ৳2,499 | Not set (0) |
| Year (pay 10 months, get 12) | ৳0 | ৳4,990 | ৳11,990 | ৳24,990 | Not set (0) |
| Set-up fee | 0 | 0 | 0 | 0 | 0 |
| Trial | None, free forever | 14 days | 14 days | 14 days | 30 days |
| Products | 100 | 1,000 | 10,000 | Unlimited | Unlimited |
| Staff | 1 | 3 | 8 | 25 | Unlimited |
| Branches | 1 | 1 | 2 | 5 | Unlimited |
| Registers | 1 | 2 | 4 | 10 | Unlimited |
| Online orders / month | 0 | 100 | 1,000 | 5,000 | Unlimited |
| SMS / month | 0 | 50 | 300 | 1,000 | 5,000 |
| Storage | 100 MB | 1 GB | 5 GB | 20 GB | Unlimited |
| Own domains | 0 | 0 | 0 | 1 | 5 |
| Over the online order limit | Website stops taking orders | Website stops taking orders | Goes on, no extra price | Goes on, no extra price | Goes on |

Going over is only allowed for online orders (`storefront/store.service.ts`). Products, staff, branches, registers and storage always stop at the limit.

**Features**
- **Lite:** checkout, khata, basic reports, expenses.
- **Starter adds:** hold, returns, split payment, units, labels, online store, order inbox, pasted orders, manual delivery, SMS and WhatsApp reminders, purchase orders, supplier payables, low stock alerts, attendance.
- **Growth adds:** manager PIN, register sessions, variants, price lists, import, stock per branch, transfers, counts, adjustment reasons, partial receiving, several branches, store builder, online payment, customer accounts, courier booking, COD risk, COD reconciliation, promotions, coupons, advanced reports, VAT/Mushak, export, cash reports, activity log, credit limits, customer groups, leave, payroll.
- **Business adds:** offline selling*, scale barcodes, customer display**, bundles, four packs (electronics, fashion**, pharmacy, wholesale**), gift cards, loyalty, own domain, custom roles, priority support, no DevEngine branding.
- **Enterprise adds:** API access**.

\* every plan really gets it. \*\* no working code.

**Worth noticing:** IMEI tracking and expiry dates are not in Growth. A mobile shop or pharmacy pays ৳1,199 + ৳299 = ৳1,498 a month, or Business.

## 13. Add-ons

| Add-on | Price | Gives |
|---|---|---|
| Extra branch | ৳399 / month | 1 branch + 1 register, transfers (up to 20) |
| Staff management | ৳249 / month | Attendance, leave, payroll |
| 3 extra staff | ৳199 / month | 3 staff (up to 20 times) |
| 1,000 SMS | ৳400 once | ৳0.40 per SMS part |
| Custom domain | ৳300 / month | 1 domain (up to 3) |
| Electronics pack | ৳299 / month | Serial/IMEI |
| Fashion pack | ৳299 / month | Only variants (see section 11) |
| Pharmacy & grocery pack | ৳299 / month | Batch and expiry |
| Remove DevEngine branding | ৳500 / month | Hides the name |

## 14. How DevEngine bills shops

| Part | Status | Note |
|---|---|---|
| Monthly and yearly invoices, PDF, proration, credit | **BUILT** | `backend/src/modules/billing/`, `packages/core/src/platform/billing.ts` |
| Platform coupons | **BUILT** | % or fixed, per plan, with limits and dates |
| "I have paid" claims (bKash, Nagad, bank + TrxID) | **BUILT** | Checked by hand in Super Admin; holds the lock for 3 days |
| Online payment of the bill | **NEEDS OUTSIDE ACCOUNT** | DevEngine's own SSLCommerz store |
| Auto-renew | **PARTLY** | Only uses credit the shop already has; never charges bKash or a card |
| Late payment steps | **BUILT** | Past due, 7 days later read-only, 14 days later suspended, 90 days later closed (defaults) |
| SMS packs and own SMS sender name | **BUILT** | The name still needs the SMS company's approval |
| Price for use above limits | **NOT BUILT** | Online orders above the limit are free on Growth and up |

## 15. Super Admin (`src/workspace/`, `backend/src/modules/platform-admin/`)

- **Shops:** applications with papers and messages, approve/reject, Shop 360 (plan, add-ons, special rights, staff, notes, activity), suspend/activate, copy of all data, planned deletion.
- **Selling:** plan builder with versions, add-ons, feature names, pause a feature for every shop, feature flags, which plan gets which website design.
- **Money:** invoices, payments, refunds noted, credit, coupons, late payers, revenue reports, payment claims, SMS names.
- **Support:** tickets with deadlines, view a shop with the owner's consent (or emergency, logged), announcements.
- **System:** couriers as editable definitions, problems list, full audit log, database manager with a map of tables, team with 5 roles and 2FA, IP allow list, own branding and landing page.

## 16. Not verified, according to the project's own notes

From `backend/MEMORY.md` and the Notes of each `backend/docs/phases/H*.md`.

| Area | Not verified |
|---|---|
| Hardware | Any real printer, drawer, scanner or Android POS; RawBT link; Bluetooth and serial printing; phone camera. LAN printers and live scales: not covered |
| Messages | Any real SMS, email or push; sender name approval; SMS receipt at the till |
| Payments | Real SSLCommerz, sandbox or live, for shops and for DevEngine |
| Couriers | Real Steadfast, Pathao, RedX accounts; a real courier webhook. Tracking addresses, RedX cancel and Pathao sign-in are named as the first to check |
| Website | Real DNS and certificates, captcha (Turnstile), Lighthouse on staging; errors inside shops' websites are not collected |
| VAT | Review by a VAT professional |
| Scale | Web app with thousands of products or customers; database manager on a big database |
| Offline | Two browsers selling offline on one counter at the same time (same receipt number possible) |
| Operations | Cloud file storage (R2), CI on H2 to H9 work, staging, production, backups and restore, jobs on real nights |
| Screens | Bangla on some H1 screens; printed statements on paper |
| Deletion | Deleting a shop was tested by code only, not through the browser |

## 17. Things that are unusual or strong

Judged only from the code. Whether competitors have them was not checked here.

1. **Careful offline selling.** A sale is never refused after the goods have left; it is sent once and flagged if stock or price changed.
2. **COD risk shared between shops** without sharing names or numbers (hashed phone).
3. **Couriers are data.** A new courier can be added from Super Admin without a release; an unclear booking answer is marked "unsure" instead of booking twice.
4. **COD payout matching with disputes**, with courier fees booked as one expense.
5. **Deep VAT for small shops:** 6.2.1, 6.3, 6.5, 6.7, 6.8, 6.10, 9.1 workings, input credit rules, and a warning before the turnover limits.
6. **Counter, website, courier, khata and payroll in one system** with one stock and one price engine.
7. **Pasted Messenger orders** turned into an order, in Bangla or English.
8. **Strong separation of shops** in the database itself, with tests; ledgers can't be changed, only reversed.
9. **Cash control:** one-use manager approvals, blind close, notice to the owner about voids, big discounts and cash differences.
10. **Website and counter in real Bangla**, including Bangla PDFs and receipts printed as pictures.
11. **Plans are flexible:** versions, special rights per shop, pausing a feature, all without code.
12. **Well tested for its age:** the notes report 1,191 backend and 356 web/core tests passing (not run again here).

## 18. The ten biggest gaps

Ranked by my reading of what Bangladeshi shops would need first; the market research should confirm the order.

1. Not live: no server, backups or real shop; no proven payment, courier, SMS or printer.
2. No Android app and no installable web app.
3. No instalment sales (kisti/EMI).
4. No warranty claims and no repair jobs, although electronics is the home trade.
5. Unit conversions don't work (carton to piece), which hurts grocery, pharmacy, hardware and wholesale.
6. No bank/wallet accounts, other income, capital or loans, and no double-entry books.
7. No quotation, sales order or counter challan for wholesale and B2B.
8. No bulk SMS, follow-ups, order status SMS or abandoned orders.
9. Online selling gaps: one photo per product, no Conversions API or TikTok, no courier success rate, no real landing pages, only SSLCommerz.
10. No import of customers, dues and suppliers from another POS, and no full data download by the owner.

Also missing whole trades: restaurant, tailoring, jewellery, manufacturing, services, field sales.
