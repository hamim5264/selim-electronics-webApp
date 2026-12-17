# Phase G: Settings, hardware, staff and roles, merchant billing, responsive QA

> Depends on: phases A to F (settings configure behaviour built there).
> Read first: [00-architecture.md](00-architecture.md) §8 (roles), §11 (VAT, payments, printing), §12 (security).

## 1. Goal and outcome

Every configurable behaviour has a clear settings screen. The merchant can:
- manage staff and fine-grained roles;
- set up printers and labels;
- see and manage their own plan honestly.

The whole app then passes a full responsive and accessibility QA at 4 sizes in both languages. After phase G the UI prototype is **feature-complete** and ready for phase H.

## 2. Scope

**In:**
- **Business settings:** profile, branches and registers, tax/VAT, payment methods, receipts and invoice templates, printers and hardware, labels, SMS and notifications, language and formats, integrations (list, mock), data and backup, developer (mock data tools).
- **Staff and roles.**
- **Merchant plan and billing.**
- **Notifications centre.**
- **Global search** (command palette).
- **Final QA pass.**

**Out:**
- Real device drivers.
- Real payments.
- Real exports to Google Drive.

## 3. Routes and screens

`/:shop/admin/settings/:section`. The settings home is a grouped list on phone and a two-pane list + detail layout on tablet and up.

| Section | Contents |
|---|---|
| `business` | Name (en/bn), logo, legal name, trade licence number, owner, phone, email, address, opening hours, vertical |
| `branches` | Branches CRUD (kind store/warehouse, address, phone, default for online fulfilment), registers per branch (name, linked printer profile). Uses `limit.branches` / `limit.registers` |
| `tax` | VAT status (not registered / turnover tax / VAT registered), BIN (13-digit validation), VAT circle/division, default VAT and SD rates, prices include VAT, buyer info threshold, EFD/SDC mode (none / record fiscal number manually / device integration later), rate presets 15/10/7.5/5/2.4/2/1.5/0 |
| `payments` | Methods on/off and their order in POS: cash, card (EDC bank name), bKash, Nagad, Rocket, Upay (merchant number + type personal/merchant), Bangla QR (QR image upload), gateway (SSLCommerz store ID, sandbox/live; **secret fields are write-only and masked**; mock), MDR % per method (for net revenue reports), "require TrxID" per method |
| `receipts` | Template editor: 58/80 mm/A4, logo, header/footer text (en/bn), show VAT breakdown, show BIN, Mushak 6.3 layout toggle, QR to invoice link, receipt language and digits, return policy text, live preview |
| `printers` | Printer profiles per register/device: connection (browser print dialog / WebUSB / Web Serial / Web Bluetooth / local print agent), paper width, Bangla mode (raster image / text), auto-cut, cash drawer kick, copies, test print. A browser capability check shows a banner such as "Direct printing needs Chrome or Edge" |
| `labels` | Default label size, barcode type (Code128/EAN-13), printer language (TSPL/ZPL/browser), fields |
| `barcode` | Internal barcode prefix and generator, scale barcode format (prefix 20–29, item code digits, value = weight or price, decimals) |
| `notifications` | Which events notify whom (owner/manager), and how (in-app / SMS / email / push): low stock, new online order, large discount, void, khata due, session variance, plan usage 80%/100% |
| `sms` | Sender (DevEngine shared non-masking, or own masking ID: request form, mock), credit balance and history, buy credits (add-on), template library en/bn with variables and a character/segment counter (Bangla uses UCS-2 with 70 characters per segment) |
| `language` | Default UI language, digits for UI and receipts, date format, Bangla calendar display, currency rounding (none/৳1/৳5) |
| `integrations` | Cards: couriers (link to phase E), payment gateways, Facebook Pixel, GA4, Google Merchant feed (coming soon), Accounting export (coming soon) |
| `data` | Export everything (products, customers, sales, khata) to CSV/Excel; scheduled backup email (mock); import; "Danger zone" (close shop, which requests closure with a data export) |
| `developer` (only in the mock build) | Reset demo data, switch demo tenant, simulate latency/errors, mock clock offset, simulate webhook (courier/gateway), toggle offline |

**Other routes:**

| Route | Screen |
|---|---|
| `/:shop/admin/staff` | Members list (name, phone, role, branches, status, last active), invite by phone/email, deactivate, reset PIN, activity log per member |
| `/:shop/admin/staff/roles/:id` | Role editor: a permission matrix grouped by module (view / create / edit / delete / special) with special permissions (see §5.1). System roles are read-only but can be duplicated |
| `/:shop/admin/billing` | **Plan and billing** (see §3.1) |
| `/:shop/admin/notifications` | Notification centre (also a bell drawer in the header) |
| Global | **Command palette** (Ctrl/⌘+K; a search icon on phone): search products, customers, orders and invoices, and jump to any screen or action ("New sale", "Add product") |

### 3.1 Plan and billing page (honest billing, a key differentiator)

- **Current plan:** price, cycle, renewal date, status, with a clear lifecycle banner if not active.
- **Usage meters** for every limit.
- **Compare plans:** cards. Upgrade applies now (with a proration preview); downgrade applies at renewal, with a usage check.
- **Add-ons:** list, buy, remove.
- **Payment:** method (bKash agreement / card / pay link). **Auto-renew is a toggle that is off by default.** Turning it on needs explicit consent text and a checkbox.
- **Invoices:** list with PDF download (mock).
- **Cancel subscription:** a visible button. The flow is: reason survey (optional) → effective at period end → explains read-only/export, with no dark patterns.
- **Coupon code** field.
- **Support promise:** "We never make sales calls. Need help? WhatsApp us."

## 4. Frontend implementation

```
src/merchant/settings/   SettingsHome.tsx  sections/*.tsx  ReceiptTemplateEditor/*  PrinterProfile/*  LabelSettings.tsx
src/merchant/staff/      StaffList.tsx InviteSheet.tsx RoleEditor.tsx permissions.ts (catalogue of permission keys)
src/merchant/billing/    BillingPage.tsx PlanCompare.tsx ProrationPreview.tsx CancelFlow.tsx
src/merchant/notifications/
src/ui/CommandPalette.tsx
src/hardware/            printing.ts  escpos.ts (encoder)  raster.ts (canvas → 1-bit bitmap, GS v 0)  tspl.ts  capabilities.ts
```

### POS devices (added 16 Dec 2026)

`/:shop/admin/devices`, for everybody with `pos.view`; linked from the till, the user menu and Settings → Printers. Kept in this browser only (`src/hardware/device.ts`): counter, receipt printer (print window, USB, serial/COM, Bluetooth LE, RawBT on Android POS), paper, copies, automatic printing, cutter, cash drawer, scanner (one test scan sets its speed and end key), camera scanning, label printer (TSPL/ZPL). Receipts, credit notes, Z reports, gift cards and labels go through `src/merchant/print.tsx`; when a printer fails, the print window opens and a message says why.

### Printing pipeline (`src/hardware`, mostly real code; it works in the browser without a backend)

```
Receipt data → React <Receipt> (HTML, uses fonts) →
  mode "dialog": window.print() with @page size 58/80mm CSS
  mode "direct": render receipt to <canvas> (html-to-canvas of the receipt node or a hand-drawn canvas layout)
                 → threshold to 1-bit (Floyd–Steinberg optional) at 384 dots (58mm) / 576 dots (80mm)
                 → ESC/POS: ESC @, GS v 0 raster blocks, feed, GS V cut, ESC p drawer kick
                 → transport: WebUSB (claimInterface, transferOut) | Web Serial (writer.write) | Web Bluetooth (GATT char write in 512 B chunks)
```

**Text mode** (English only, faster): ESC/POS text commands with code page 437. Bangla always uses raster.

## 5. Business rules

### 5.1 Permissions

- **Key format:** `module.action` (for example `products.edit`, `sales.void`).
- **Special keys:**

| Key | Meaning |
|---|---|
| `sales.discount.above_limit` | Discount above the role's limit |
| `sales.price.below_min` | Sell below the minimum price |
| `sales.void` | Void a sale |
| `sales.return.after_window` | Return after the return window |
| `khata.write` | Write khata entries |
| `khata.reverse` | Reverse khata entries |
| `cash.open_close` | Open and close register sessions |
| `cash.view_expected` | See expected cash (blind close for cashiers) |
| `reports.profit.view` | See profit reports |
| `stock.adjust` | Adjust stock |
| `stock.count.approve` | Approve stock counts |
| `purchases.approve` | Approve purchases |
| `settings.manage` | Change settings |
| `billing.manage` | Manage the plan and billing |
| `staff.manage` | Manage staff |
| `orders.ship` | Book couriers |
| `export.data` | Export data |

- **Default roles:**

| Role | Access |
|---|---|
| owner | All |
| manager | All except billing and staff.manage for owner |
| cashier | POS, own sales, customers view, khata got/gave, no profit, blind close |
| inventory | Products, stock, purchases, transfers, counts |
| accountant | Reports, expenses, suppliers, khata view, VAT |
| delivery | Orders, shipments |

- **Branch scope:** each member is restricted to listed branches. The branch picker shows only those.
- **The effective check is the same everywhere:** `roleAllows(key) && entitlementAllows(featureFor(key)) && lifecycleMode allows write`. Use one helper, `useCan(permissionKey)`.
- **Manager PIN override:** a cashier action needing a higher permission opens a PIN prompt. A manager PIN grants that **one** action, and both users are logged.

### 5.2 Settings behaviour

- Forms use `StickySaveBar`, validate before saving, and are versioned (409 on conflict).
- **Changing VAT status mid-month** asks for an effective date. Reports split at that date.
- **Changing the receipt template** never changes already issued invoices. Reprints use the stored invoice snapshot plus the template version.

### 5.3 SMS

- **Segments:**
  - English: 160 characters, or 153 per segment when multi-part.
  - Bangla (UCS-2): 70 characters, or 67 per segment.
- **Cost:** credits used = segments × recipients.
- **Sending window:** blocked outside 09:00–21:00 for promotional messages.

### 5.4 QA rules (the definition of "feature-complete")

Run the checklist in §8 on every screen. Fix issues before phase H.

## 6. Backend design (phase H)

```sql
create table tenant_settings (tenant_id uuid, section text, data jsonb, version int, updated_at timestamptz, updated_by uuid,
  primary key (tenant_id, section));                    -- business, tax, payments, receipts, language, notifications, sms ...
create table secrets (tenant_id uuid, key text, ciphertext bytea, updated_at timestamptz, primary key (tenant_id, key));
   -- envelope-encrypted with a Worker-held key; API never returns plaintext; only "set" + "is_set"
create table printer_profiles (id uuid pk, tenant_id uuid, register_id uuid, config jsonb);
create table roles (id uuid pk, tenant_id uuid, name text, is_system bool, permissions text[], discount_limit_pct numeric);
create table invitations (id uuid pk, tenant_id uuid, phone text, email text, role_id uuid, branch_ids uuid[], token text, expires_at timestamptz, accepted_at timestamptz);
create table notifications (id uuid pk, tenant_id uuid, user_id uuid, kind text, title jsonb, body jsonb, link text, read_at timestamptz, created_at timestamptz);
create table sms_messages (id uuid pk, tenant_id uuid, to_phone text, body text, segments int, purpose text, status text, provider_ref text, created_at timestamptz);
create table sms_credit_ledger (id uuid pk, tenant_id uuid, delta int, reason text, ref text, at timestamptz);
create table export_jobs (id uuid pk, tenant_id uuid, kind text, status text, file text, created_by uuid, created_at timestamptz);
```

**Endpoints** (`/api/v1/t/:slug`):
- **Settings and secrets:** `settings/:section` (GET/PUT with If-Match), `secrets/:key` (PUT only; GET returns `{ is_set }`).
- **Staff and roles:** `roles`, `members`, `invitations` (POST sends SMS/email), `members/:id/pin` (set or reset; hashed with Argon2id or scrypt on the server).
- **Notifications:** `notifications` (list, mark read). Push uses FCM web push (later).
- **SMS:** `sms/send` (internal use by jobs), `sms/credits`.
- **Billing:** `billing` (current plan, usage, invoices), `billing/change-plan`, `billing/addons`, `billing/auto-renew` (consent stored with time, IP and text version), `billing/cancel`.
- **Exports:** `exports` (job; downloaded through a signed R2 URL that lives 24 hours).
- **Search:** `search?q=`, global search across products, customers, orders and invoices. Postgres `tsvector` plus a trigram index on name, phone and number fields; Bangla is supported with the `simple` config plus trigram.

**SMS provider adapter:** `send(to, text, senderId)`, `balance()`, delivery receipts through the webhook `/hooks/sms/:provider`. Choose the provider in phase H (see the research: about ৳0.25–0.40 non-masking and ৳0.50–0.64 masking per SMS).

## 7. Entitlements used

- **Staff:** `staff.roles_custom` (custom roles; without it only the system roles are available), `staff.activity_log`.
- **Hardware and labels:** `pos.scale_barcode`, `catalog.labels`.
- **Branches:** `branches.multi`.
- **SMS:** `khata.reminders_sms` (SMS settings), `limit.sms_month`.
- **Branding:** `branding.remove_devengine` (receipt footer "Powered by DevEngine").
- **Limits:** `limit.staff` (invite), `limit.branches`, `limit.registers`.

## 8. Final QA checklist (every screen)

**Layout:**
- [x] 390, 768, 1280 and 1600 px: no horizontal scroll, no clipped text, no overlapping fixed bars. Bottom tabs, the sticky save bar and the POS cart bar never cover content (safe-area padding on iOS).
- [x] Touch targets ≥ 44 px on phone and tablet; hover-only actions have a tap alternative. *(§10.6)*

**States:**
- [x] Every list has loading, empty and error states, with the mock error toggle tested.

**Language:**
- [x] Bangla: every visible string is translated on the main flows (POS, khata, orders, storefront). The rest at least falls back to English cleanly. Bangla text never breaks layout (longer strings).
- [x] Digits setting respected; phone, BIN and barcodes always ASCII.

**Access:**
- [x] Keyboard: full POS sale, forms and dialogs; visible focus; Esc closes sheets.
- [x] Contrast WCAG AA; status is never shown by colour alone.

**Entitlements:**
- [x] Each plan (Lite → Business) is checked: locked items show UpgradeCards, and limits block at 100%.
- [x] Lifecycle: trial, past_due, restricted and suspended banners and behaviour.

**Roles:**
- [x] A cashier cannot see profit or settings. A manager PIN override works and both users are logged.

**Printing:**
- [ ] Browser dialog print at 58 and 80 mm; direct mode test print on Chrome with a real Xprinter (if available). *Needs the shop's printer in hand; not a code task.*

**Build:**
- [x] `npx tsc --noEmit -p .`, `npx vitest run` and `npm run build` pass.
- [x] Bundle: initial JS for the storefront under 200 KB gzip (code-split from admin).

## 9. Open questions and risks

- **Windows USB printing:** WebUSB often fails on Windows because the OS driver claims the device. The fallbacks are the browser dialog with `--kiosk-printing`, or a small local print agent (a future decision).
- **Masking sender IDs** need BTRC registration documents, so the platform must support a manual approval flow.
- **EFD/SDC device integration:** there is no public NBR API, so it stays "manual fiscal number" until confirmed.

## 10. Implementation status (11 Dec 2026)

**Phase G UI is done.** Five checklist items in §8 are still open (see §10.5). Shop data is now at schema version 5: `migrate.ts` upgrades older shops in place by adding the team (owner, demo cashier and manager on six system roles), notifications, SMS credits and the phase G settings.

### 10.1 Data layer

| File | What it holds |
|---|---|
| `src/data/shop/team.ts` | Permission catalogue (`PERM_MODULES`, `ALL_PERMISSIONS`, permission → plan feature), six system roles, invites (phone check, duplicates, staff limit), accept invite with PIN, PIN rules (4–6 digits, not trivial, unique), deactivate/reactivate, custom roles, manager PIN override (`pinApprover`, `logOverrideTx`) |
| `src/data/shop/config.ts` | Versioned settings saves (a stale save is refused), tax with VAT status history and effective dates, versioned receipt templates (old sales keep theirs), write-only gateway secret, SMS credit packs and masking requests, notification scan (de-duplicated) and audience rules, CSV export, shop closure request |
| `src/hardware/` | ESC/POS encoder (text, align, bold, size, cut, drawer kick, raster in 255-row bands), 1-bit raster with dithering and canvas text for Bangla, TSPL and ZPL labels, EAN-13 check digits and internal barcodes, Web USB / Serial / Bluetooth sending, browser capability checks |

Other changes: rounding to ৳1 or ৳5, scale-barcode decimals, bought SMS credits cover sends past the monthly allowance, and sales record the receipt version they were printed with.

### 10.2 Screens

| Route | What it shows |
|---|---|
| `/:shop/admin/settings`, `/settings/:section` | 14 sections in four groups: business, branches and registers, tax, payments, receipts (live preview), printers (test print), labels, barcode and scale, notifications, SMS, language, integrations, data (CSV export, closure), developer. A list on phones; list and detail side by side from 768 px |
| `/:shop/admin/staff`, `/staff/roles` | Members (invite, role, branches, PIN reset, deactivate, activity log) and roles (permission matrix, discount limit, duplicate a system role) |
| `/:shop/admin/billing` | Current plan, usage, honest auto-renew (off by default, consent recorded), payment method, compare plans with prorated upgrades, downgrade blockers, add-ons, coupon, invoices (A4 PDF), two-step cancel |
| `/:shop/admin/notifications` and the top-bar bell | Real notices from the shop's data with unread count, filters and mark-all-read |

Old links still work: `employees` → staff, `subscription` → billing, `branches` → Settings → Branches. The old placeholder pages (`SettingsPage`, `EmployeesPage`, `NotificationsPage`, `misc.tsx`, `legacyChrome.tsx`) are deleted.

### 10.3 Permissions in the UI (`src/merchant/access.tsx`)

- `useCan(perm)` checks the role, the plan feature behind the permission, and the shop's lifecycle.
- The nav, bottom tabs, More sheet and ⌘K search show only pages the role can open; a direct URL shows "No access".
- `useWritable()` also checks the role's write permission for the page on screen, so every module's buttons follow the role.
- Cashiers get a blind cash close (no expected cash or variance before closing), sales lists show only their own sales unless "see every cashier's sales", and profit reports are hidden without "see profit and cost".
- Discount and below-minimum-price limits come from the role; a manager PIN approves above them and both people go in the audit log.
- Demo controls gain "Act as" to switch between the owner, cashier and manager.

### 10.4 Checks

- `npx tsc --noEmit -p .` clean; `npx vitest run`: 224 tests pass (23 new in `phaseG.test.ts`); `npm run build` passes.
- Browser sweep (headless Chrome, dev server): every settings section, staff, roles, billing, notifications, home, cash and reports.
  - Selim Electronics at 390, 768, 1280 and 1600 px in English and Bangla; Rang Fashion and Shifa Pharmacy at 390 and 1280 px.
  - No page errors, React warnings, native dialogs or horizontal overflow.
- Cashier walkthrough (acting as Arif Hasan): settings, staff, billing and finance are hidden from the nav; the settings URL shows No access; cash close is blind; products are read-only; POS works.
- Demo slow-network and error toggles: lists show the skeleton, then the error state with Retry, and load again when the toggles are off.

### 10.5 Still open

- Printing was not tested on a real printer (needs the hardware). On 16 Dec 2026 it was checked with a simulated USB printer.
- ~~Storefront bundle~~: done. The marketing pages (landing, sign-up, sign-in, password recovery) now load on demand, so the shared entry fell from 155 KB to 88 KB gzip. A storefront visit loads 197.6 KB gzip of JS before the page shows (entry, storefront, themes, shop data layer), measured from the production build's static import graph.

### 10.6 UI finish pass (11 Dec 2026)

Automated checks in headless Chrome, with touch emulated below 1024 px:
- **Touch targets:** 0 controls under 44×44 px on 22 main pages at 390 and 768 px. Done in `index.css` for touch screens only: every button, link, tab and switch gets an invisible 44 px hit area centred on it (layout unchanged), selects are 44 px tall, checkboxes and radios 22 px. Dense grids (attendance cells, now 32 px) opt out with `.tap-dense`.
- **Contrast (axe-core, WCAG AA):** 0 violations. Grey 400/500 and the cyan 700/800 shades were darkened in the theme; storefront text in the shop's accent colour uses `--sf-accent-ink`, a darkened accent that always reaches 4.5:1 (`accentInk()` in `storefront/context.tsx`); WhatsApp buttons use black text. Attendance states show a letter as well as a colour.
- **Labels:** every button and form field has an accessible name; screen-reader labels and filter labels are bilingual.
- **Keyboard:** a full POS sale with F1 → SKU → Enter → F8 → Enter records the sale; Esc closes the receipt; the first 25 Tab stops all show a focus ring.
- **Bangla:** main flows (Home, POS, khata, customers, orders, sales, products, attendance, storefront, cart) show no English UI text in Bangla mode; what remains is shop data (names, notes, reviews) and accepted acronyms (POS, IMEI, SKU). Relative times ("৩ দিন আগে"), district names and the Export button were translated. With Bangla digits on, amounts use Bangla digits and phone numbers stay ASCII.
- **Plans and lifecycle:** Lite, Starter, Growth and Business show upgrade cards on 7, 5, 2 and 0 of 9 gated pages; a product limit at 100 % blocks adding; trial, past-due, restricted (writes disabled) and suspended (POS closed) banners and behaviour are correct.
- **Layout:** 336 page loads (42 routes × 4 widths × 2 languages) with no horizontal scroll and no crash. The landing and pricing pages had a 160 px sideways scroll on desktop from a decorative glow; fixed.
- **Code rules:** no file in `src/` over 800 lines (except seed data). The unused `AuthProductShowcase.tsx`, `SuperAdminIcon.tsx` and all of the old `SuperAdminViews.tsx` except the website-content editor (now `workspace/sections/WebsiteContent.tsx`) were deleted; the landing tour was split into `LandingProductTour.tsx` and `LandingTourScenes.tsx`.

## 11. Staff management (added 11 Dec 2026)

Attendance, leave and payroll for the people who work in the shop. Super Admin sells it like any other feature.

### 11.1 Plans and add-on

| Feature key | What it unlocks | Seed plans |
|---|---|---|
| `hr.attendance` | Clock in/out with a PIN (kiosk or "My attendance & pay"), monthly sheet, manager corrections, work rules | Starter and up |
| `hr.leave` | Leave types with yearly quotas, requests, approval, balances | Growth and up |
| `hr.payroll` | Salary profiles with allowances, meal allowance, overtime, advances, monthly payroll, payslips | Growth and up |

- Add-on **Staff management (leave & payroll)**, ৳249/month, grants all three.
- Super Admin's plan builder, feature catalogue and Shop 360 overrides list the keys automatically.
- Saved platform data gets the new keys on the seed plans once (`addNewFeatures` in `src/data/mock/store.ts`). After that, a Super Admin removal stays removed.

### 11.2 Rules (`src/data/shop/hr.ts`, schema 6)

- **Work rules:** shift times, grace minutes, weekly off days (Friday by default), holidays and leave types.
- **Attendance:**
  - A clock-in after shift start + grace is **late**.
  - Clocking out before half the shift is a **half day**.
  - A past work day with nothing recorded is **absent**.
  - Managers can correct a day, but need a time or a note; every correction is audited.
- **Leave:**
  - Counts only work days, and refuses overlaps or requests beyond the yearly quota.
  - Approval fills the sheet; cancelling clears it.
  - Unpaid leave is cut from pay.
- **Payroll** for each person:
  - Pay starts from the basic salary.
  - Allowances are added, per month or per day worked.
  - The meal allowance is added per day worked.
  - Overtime is paid in half hours at 1.5× the hourly rate.
  - Absent and unpaid days are cut at one day's pay each. One day's pay = salary ÷ work days in the month.
  - Every N late days costs one day's pay (N = 3 by default).
  - A manual bonus or deduction can be added on the draft.
  - The advance instalment is cut last, and never takes pay below zero.
- **Payroll stages:**
  - **Draft:** can be recalculated, adjusted or deleted.
  - **Finalised:** the amounts are locked.
  - **Paid:** each person's net pay becomes a "Salaries" expense, and advance repayments are recorded.
  - A salary advance is posted as an expense when it's given.
- **Permissions:**
  - `hr.view`, `hr.attendance.manage`, `hr.leave.approve` and `hr.payroll.manage`.
  - The manager can approve leave and edit attendance; the accountant can run payroll; the owner can do everything.
  - Everyone can use their own "My attendance & pay" page.
- **Notifications:** new leave requests go to the owner and managers.

### 11.3 Screens

| Route | What it shows |
|---|---|
| `/:shop/admin/staff/attendance` | Today (who's in, late, on leave), PIN kiosk, monthly sheet with click-to-correct, CSV |
| `/:shop/admin/staff/leave` | Balances per person, requests with approve, reject (with a reason) and cancel, add approved leave |
| `/:shop/admin/staff/payroll`, `/payroll/:id`, `/payroll/salaries`, `/payroll/advances` | Monthly runs, run detail with adjust, finalise, pay and A4 payslips; salary profiles; advances |
| `/:shop/admin/staff/rules` | Shift, days off, pay rules, leave types, holidays |
| `/:shop/admin/me` | The member's own clock in/out, month calendar, leave balance and requests, payslips |

### 11.4 Checks

- 15 unit tests in `src/data/shop/hr.test.ts`: late and half days, PIN kiosk, absences, leave balance, overlap and approval, unpaid leave, payroll maths (allowances, meals, absence and late cuts, overtime), the draft-to-paid flow with expenses and advances, the no-negative-pay rule, roles, the schema 5 → 6 upgrade, and the one-time plan upgrade.
