# DevEngine POS: full platform UI plan (Bangladesh)

Status: **proposal, waiting for approval.** UI only: no backend, no Flutter app. Every screen must work on phone, tablet, laptop and desktop.
Date: 10 Dec 2026.

**Sources:**
- The two research files: `Bangladesh POS market.md` and `DevEngine POS — Complete SaaS Platform Implementation Plan.md`.
- Three research tracks run on 10 Dec 2026:
  - global SaaS POS patterns;
  - Bangladesh competitors and merchant reviews;
  - Bangladesh VAT, payments, couriers, SMS, Bangla language and hardware.
- An audit of the current code.

---

## 1. What we are building

DevEngine is one platform with three surfaces:

1. **Super Admin workspace** (`/workspace`). You control every plan, feature, limit, add-on and tenant, plus billing, content, support and audit.
2. **Merchant admin** (`/:shop/admin/...`). Each shop gets its own back office, like Selim Electronics has today: POS, stock, khata, orders, delivery, reports and staff.
3. **Shop storefront** (`/:shop`). Each shop gets its own public website, built from a theme, with COD and online payment, order tracking and customer accounts.

Every feature the merchant or storefront can use is switched on or off by the shop's **plan**, its **add-ons** and any **override** you set. Nothing is hard-coded per shop.

## 2. Market gaps we will own

Below is what Bangladeshi merchants complain about, taken from Play reviews of Hishabee, TallyKhata, Zatiq, Nexchar and the courier apps, with what we do instead.

| Gap or complaint | What competitors do | DevEngine answer |
|---|---|---|
| Aggressive sales calls and pushy upsells (Hishabee's #1 complaint) | Call merchants right after install | **"No sales calls" promise.** Onboarding is fully self-serve, and help is in-app or on WhatsApp in Bangla |
| Surprise paywalls, auto-renewal without consent (TallyKhata, Zatiq) | Lock features after sign-up; turn on bKash auto-renew silently | **Honest pricing:** a free Lite plan forever, every limit shown up front, auto-renew only when the merchant opts in, a visible cancel button |
| "My stock doubled", "entries disappeared" | No audit trail | **Ledger you can trust:** an activity log on every change, stock-mismatch alerts, one-tap export and backup |
| No size/colour variants for clothing; no serial/IMEI for electronics | Generic product model | **Vertical packs:** Electronics (IMEI, warranty, claims), Fashion (variant matrix), Pharmacy and grocery (batch, expiry, FEFO), Wholesale (dealer price lists, units) |
| Facebook/Messenger orders handled by hand | No tool links inbox, stock and courier | **Order inbox → reserve stock → book courier in one tap → reconcile COD** |
| Fake COD orders and refused parcels | Scraper-based "fraud checker" plugins | **Built-in COD risk badge.** Delivered/returned history per phone number from the platform's own data, plus rules: ask for advance, OTP, or block |
| Courier overcharges and wrong weights | No proof | **Booking proof:** weight and photo at booking, a charge-dispute log, each courier's success rate by area |
| VAT (Mushak 6.3) only in enterprise tools | Mid and enterprise only | **Mushak 6.3 receipts and VAT register exports** from the ৳1,000 band upward |
| Khata apps lack staff accounts | Single user | Staff and roles with a manager PIN on every plan above Lite |
| Slow or unreliable storefronts | Downtime | Fast theme storefront, plus a status page shown in Super Admin (UI) |

**Positioning:** Hishabee-level simplicity, and a khata free forever. We add the parts the ৳500–1,500 tools lack: courier, COD-risk, Mushak and vertical packs. We undercut enterprise tools (Managerium charges ৳5,000 per outlet per month plus ৳1 lakh setup).

## 3. Super Admin: full control model

### 3.1 Entitlement engine (the core)

```
Effective access for a shop = Plan version
                             + Add-ons bought
                             ± Overrides (with expiry, reason, who set it)
                             → checked against Lifecycle status
```

- **Feature catalogue** (about 60 switches in groups):
  - Selling
  - Catalogue
  - Inventory
  - Khata and customers
  - Suppliers and purchases
  - Online store
  - Delivery
  - Payments
  - Promotions and loyalty
  - Reports and VAT
  - Staff
  - Branches
  - Integrations
  - Vertical packs
- **Limits** (numbers): products, staff, branches, registers, monthly orders, SMS credits, storage, custom domains. A warning appears at 80%; at 100% you choose either a hard stop or allowing overage.
- **Plans:**
  - Each plan is versioned. Existing shops keep their old version (grandfathering).
  - Plans can be marked public, private or legacy.
  - You set monthly and yearly prices, trial length, and upgrade/downgrade rules.
  - Plans can be duplicated.
- **Add-ons:** extra branch, extra staff seats, SMS packs, custom domain, each vertical pack, priority support.
- **Overrides per shop:** turn a feature on or off, or raise a limit, for one shop. Each override has an expiry date and a reason, and goes into the audit log.
- **Lifecycle:**
  - The shop moves Trialing → Active → Past due (grace period) → Restricted (read-only) → Suspended → Closed.
  - Closing gives the shop a window to export its data first.
  - The banner the merchant sees at each stage is configurable.

### 3.2 Super Admin screens

| Screen | What it does |
|---|---|
| Overview | MRR, active, trialing and past-due shops, sign-ups, churn, payment issues, system status tiles |
| Applications and verification | New shop queue: documents (trade licence, NID, BIN), approve, reject, request more |
| Shops (tenants) | Searchable list showing plan, status and health score. A **Shop 360** page has tabs: profile, plan and add-ons, overrides, usage vs limits, invoices, staff, activity, notes, and "support access" with time-boxed consent |
| Plans and pricing | Plan builder: feature matrix, limits, prices, versions, compare view, preview of the public pricing card |
| Feature catalogue | Define features and limits, group them, mark as beta; feature flags are kept separate for gradual rollout |
| Add-ons and vertical packs | Price and bundle add-ons; choose which packs each plan includes |
| Billing | Platform invoices, payments (bKash, Nagad, SSLCommerz, bank), retry, refund, grace periods, coupons and promo codes |
| Announcements | Targeted banners and messages by plan, vertical, district or status |
| Website content | Edit the landing page, pricing page, FAQ and legal pages |
| Support | Tickets with priority and SLA timers, canned replies, link to Shop 360 |
| Platform settings | Payment gateways, SMS providers, courier partners, tax defaults, default language, email/SMS templates |
| Audit log | Every admin and override action, filterable and exportable |
| Team and roles | Platform staff roles: owner, finance, support, reviewer |

## 4. Merchant admin (each shop)

**Navigation:**
- Desktop: collapsible sidebar.
- Tablet: icon rail.
- Phone: bottom tabs **Home · POS · Orders · Khata · More**.

Any module the plan doesn't include shows a lock with an **upgrade card**. It is never hidden in a confusing way.

| Module | Key UI |
|---|---|
| **Home** | Setup checklist (after approval), today's sales, dues, low stock, orders waiting for courier, plan usage meters |
| **POS** | See §5 |
| **Sales and returns** | Invoices, reprint, return or exchange with a credit note linked to the original invoice |
| **Products** | Variant matrix, units and conversion (piece/box/dozen/kg), retail/wholesale/dealer price lists, Bangla and English names, bundles, barcode generation |
| **Inventory** | Stock by branch, adjustments with reasons, transfers (Mushak 6.5), stock counts, serial/IMEI register, batch and expiry, barcode label designer |
| **Purchases and suppliers** | Purchase orders, partial receiving (GRN), supplier dues, payments |
| **Customers and khata** | "Got"/"Gave" (received/given) ledger, credit limit, due reminders by SMS or WhatsApp with a pay link, shareable statement |
| **Online orders** | One inbox for storefront orders plus orders entered manually from Messenger/WhatsApp. COD risk badge, confirm, reserve stock, book courier |
| **Delivery** | Courier booking (Steadfast, Pathao, RedX, eCourier, Paperfly, or manual for Sundarban/SA Paribahan), status timeline, COD reconciliation, charge disputes |
| **Promotions** | Discount rules, coupons, gift cards, loyalty points |
| **Online store** | Theme and section builder with live preview, pages, domain, SEO, delivery zones and charges |
| **Expenses and cash** | Expenses, register sessions and Z-reports, cash in/out |
| **Reports** | Sales, profit, stock value, dues, staff performance; **VAT:** Mushak 6.1, 6.2, 6.2.1, 6.10, and a monthly 9.1 summary; a turnover alert near ৳30 lakh and ৳50 lakh |
| **Branches** | Branches, registers, per-branch stock and staff |
| **Staff and roles** | Roles and permissions matrix, manager PIN, activity log |
| **Settings** | Business profile, tax/VAT (BIN, rates, prices including VAT), payment methods (cash, card, bKash/Nagad/Rocket/Upay with transaction ID, Bangla QR, gateway), SMS templates in Bangla and English, printer and receipt templates (58/80 mm), language and digits, **Plan and billing** (honest: usage, invoices, opt-in auto-renew, cancel) |
| **Onboarding wizard** | Business type → vertical pack, store info, first products (import), staff, payments, receipt preview |

## 5. POS (rebuilt, responsive)

- **Layouts:**
  - Desktop and laptop: product grid with a cart panel.
  - Tablet: two panes, sized for touch.
  - Phone: product list with a **bottom cart sheet**.
- **Scanning and search:** scanner-first, with the search field always focused. Keyboard shortcuts: F2 customer, F4 hold, F8 pay, Esc clear. Weighing-scale barcode support (mocked).
- **Customer:** look up by phone; the customer's **due balance** is shown on the spot. Sell on credit (khata).
- **Payment:** split tender (cash + bKash + card), MFS transaction ID captured for each non-cash payment with duplicate warning, change due.
- **Sale handling:** hold/park and resume, discounts (line or cart, manager PIN above a limit), returns and exchanges.
- **Register:** open with float, cash in/out, close with a Z-report.
- **Receipt:** preview in 58 or 80 mm, Bangla or English, with Mushak 6.3 fields (BIN, time, VAT per line).
- **Device chip:** offline and printer status (mock).
- **Vertical prompts:** IMEI/serial pick (electronics), variant pick (fashion), batch pick (pharmacy).

## 6. Shop storefront

- **Pages:** Home (sections from the builder), Category/catalogue with filters, Product (variants, stock, warranty info), Cart, Checkout, Order tracking (phone + order ID), Customer account (orders, addresses, wishlist), policy pages.
- **Checkout:**
  - Address with Division → District → Upazila → Area.
  - Delivery charge by zone.
  - COD with OTP, an advance of the delivery charge by bKash, or full payment through SSLCommerz.
  - A "pending verification" state.
- **Contact buttons:** WhatsApp and Messenger order buttons, plus a call button.
- **Look:** 3 starter themes, brand colours and logo from the builder, Bangla and English.
- **Marketplace:** a shared marketplace view across shops can come later. The plan keeps shop stores separate first.

## 7. Bangladesh essentials (across all surfaces)

- **Language:** Bangla and English UI. Digits (০-৯ or 0-9) are a separate setting for the screen and for receipts. ৳ amounts use lakh grouping (1,00,000). Dates are DD/MM/YYYY. Font: Geist for Latin text, Noto Sans Bengali for Bangla.
- **Addresses:** division/district/upazila data in both languages.
- **Payments:** bKash, Nagad, Rocket, Upay, Bangla QR (mandatory since Jul 2026), SSLCommerz.
- **Couriers:** delivery zones Inside Dhaka, Sub-Dhaka and Outside Dhaka, with weight slabs.
- **SMS:** masking or non-masking sender, credit balance, a template library.
- **Hardware notes:** printing needs Chrome or Edge; Bangla receipts print as an image (shown in printer settings).

> Several regulatory and pricing facts (the retail VAT rate, gateway fees, courier API details) come from secondary sources. They must be checked before the backend phase. They do not block the UI.

## 8. Plans (starting proposal, all editable in Super Admin)

| | **Lite** | **Starter** | **Growth** | **Business** | **Enterprise** |
|---|---|---|---|---|---|
| Price / month | Free | ৳499 | ৳1,199 | ৳2,499 | Custom |
| Users / branches | 1 / 1 | 3 / 1 | 8 / 2 | 25 / 5 | Custom |
| Products | 100 | 1,000 | 10,000 | Unlimited | Custom |
| Khata + reminders | ✓ (SMS paid) | ✓ | ✓ | ✓ | ✓ |
| POS + receipts | Basic | ✓ | ✓ | ✓ | ✓ |
| Online store | – | Basic (subdomain) | ✓ + builder | ✓ + custom domain | ✓ |
| Courier + COD risk | – | Manual | ✓ | ✓ | ✓ |
| Mushak / VAT reports | – | – | ✓ | ✓ | ✓ |
| Vertical pack | – | 1 add-on | 1 included | All | All |
| Promotions / loyalty | – | – | ✓ | ✓ | ✓ |
| Multi-branch transfers | – | – | ✓ | ✓ | ✓ |

## 9. Responsive design system

- **Breakpoints:**
  - Phone below 640 px: bottom tabs, tables become cards, forms in one column with a **sticky save bar**, modals open as bottom sheets.
  - Tablet 640–1024 px: icon rail, two-pane layouts.
  - Laptop 1024–1440 px and desktop above 1440 px: full sidebar, data tables, side panels.
- **Shared parts:**
  - `ResponsiveShell`, `DataView` (table ↔ cards), `Sheet/Drawer`, `StickySaveBar`, `StatCard`, `UsageMeter`, `FeatureGate` / `UpgradeCard`, `EmptyState`, `StatusBadge`, `Money` (৳ + lakh + digit setting), `T` (i18n).
  - All of these are checked at 390, 768, 1280 and 1600 px with screenshots.

## 10. What changes in the current code

- `src/App.tsx` is about 7,600 lines. It will be **split into folders**: `src/workspace/`, `src/merchant/<module>/`, `src/storefront/`, `src/ui/` and `src/i18n/`. Existing visuals are reused where they are good.
- **Mock data:**
  - `platformState.ts` grows from 9 module switches to the full feature catalogue, limits, plan versions, add-ons, overrides and lifecycle.
  - A new per-shop mock store holds merchant data, saved in the browser.
  - 3 demo shops show the vertical packs: Selim Electronics (electronics), a clothing shop and a pharmacy.
- **Stubs completed:** Branches, Transfers, Registers and Plan & Billing are still stubs today, and they all get finished.
- **Currently missing and to be added:**
  - Bangla UI
  - VAT/Mushak
  - Courier booking
  - Khata reminders
  - Register shifts and Z-report
  - Promotions, loyalty and gift cards
  - Store builder
  - Onboarding wizard
  - Customer accounts
  - Serial/IMEI
  - Batch/expiry
  - Price lists and units

## 11. Build order (each phase ends with a type check, build and 4-size screenshots)

| Phase | Scope |
|---|---|
| **A. Foundation** | Split App.tsx, responsive shell (sidebar, rail and bottom tabs), shared UI parts, i18n (Bangla/English and digits), entitlement engine and `FeatureGate` |
| **B. Super Admin control** | Plan builder, feature catalogue, add-ons, Shop 360 with overrides and lifecycle, billing and coupons, announcements, health, audit |
| **C. Merchant core** | Onboarding wizard and checklist, rebuilt POS, products (variants, units, price lists, vertical packs), inventory, purchases |
| **D. Money and customers** | Khata and reminders, suppliers, promotions, loyalty and gift cards, expenses and register sessions, reports including VAT |
| **E. Orders and delivery** | Order inbox, courier booking, COD risk, COD reconciliation, delivery zones |
| **F. Storefront** | Theme builder with preview, full storefront pages, checkout options, tracking, customer accounts |
| **G. Settings and polish** | Tax, payments, SMS, printers and labels, staff and roles, plan and billing; responsive QA pass across everything |

Phases are delivered one at a time so you can review each before the next starts.

## 12. Decisions for you

1. **Plan names and prices** in §8: keep them as the starting point, or change them? They stay editable in Super Admin either way.
2. **Free Lite plan** (khata and basic POS, free forever) as the main way to attract sign-ups: yes or no?
3. **Vertical packs to build first:** Electronics, Fashion, Pharmacy/Grocery (recommended: all three, Electronics first).
4. **Bangla UI:** translate fully now, or build the switch with key screens translated and fill the rest in later? (Recommended: switch plus key screens.)
