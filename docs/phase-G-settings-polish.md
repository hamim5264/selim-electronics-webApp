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
- [ ] 390, 768, 1280 and 1600 px: no horizontal scroll, no clipped text, no overlapping fixed bars. Bottom tabs, the sticky save bar and the POS cart bar never cover content (safe-area padding on iOS).
- [ ] Touch targets ≥ 44 px on phone and tablet; hover-only actions have a tap alternative.

**States:**
- [ ] Every list has loading, empty and error states, with the mock error toggle tested.

**Language:**
- [ ] Bangla: every visible string is translated on the main flows (POS, khata, orders, storefront). The rest at least falls back to English cleanly. Bangla text never breaks layout (longer strings).
- [ ] Digits setting respected; phone, BIN and barcodes always ASCII.

**Access:**
- [ ] Keyboard: full POS sale, forms and dialogs; visible focus; Esc closes sheets.
- [ ] Contrast WCAG AA; status is never shown by colour alone.

**Entitlements:**
- [ ] Each plan (Lite → Business) is checked: locked items show UpgradeCards, and limits block at 100%.
- [ ] Lifecycle: trial, past_due, restricted and suspended banners and behaviour.

**Roles:**
- [ ] A cashier cannot see profit or settings. A manager PIN override works and both users are logged.

**Printing:**
- [ ] Browser dialog print at 58 and 80 mm; direct mode test print on Chrome with a real Xprinter (if available).

**Build:**
- [ ] `npx tsc --noEmit -p .`, `npx vitest run` and `npm run build` pass.
- [ ] Bundle: initial JS for the storefront under 200 KB gzip (code-split from admin).

## 9. Open questions and risks

- **Windows USB printing:** WebUSB often fails on Windows because the OS driver claims the device. The fallbacks are the browser dialog with `--kiosk-printing`, or a small local print agent (a future decision).
- **Masking sender IDs** need BTRC registration documents, so the platform must support a manual approval flow.
- **EFD/SDC device integration:** there is no public NBR API, so it stays "manual fiscal number" until confirmed.
