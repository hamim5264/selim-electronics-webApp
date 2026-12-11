# Phase F: Shop storefront (public website per shop)

> Depends on: phases C (products, stock), D (promotions, loyalty, gift cards) and E (orders, zones, risk).
> Read first: [00-architecture.md](00-architecture.md) §4 (routing, custom domains), §5 (storefront access model), §12 (rate limits).

## 1. Goal and outcome

Every shop gets a fast, mobile-first website at `devengine.app/:shop` (later at its own domain). The owner builds it in a **theme editor with live preview**. Customers can browse, order with COD, advance or online payment, track the order and manage an account.

Orders land in the phase E inbox, and stock is always the POS stock.

The current `TenantStorefront` (one generic page with hard-coded products) is replaced.

## 2. Scope

**In:**
- **Theme system:** 3 starter themes, sections and blocks, brand settings.
- **Theme editor:** live preview, phone and desktop toggle, draft and publish.
- **Storefront pages:** home, catalogue/category, search, product, cart, checkout, order confirmation, order tracking, customer account (OTP login), wishlist, policy pages, custom pages, and the "shop closed" page.
- **Contact buttons:** WhatsApp, Messenger and call.
- **SEO settings**, and the custom domain screen (mock DNS check).
- **Announcement bar** and popups.

**Out:**
- The cross-shop marketplace (future).
- The customer mobile app.
- Real payment gateway calls.

## 3. Routes and screens

**Public** (`/:shop` prefix, dropped on a custom domain):

| Route | Page |
|---|---|
| `/:shop` | Home: sections from the theme |
| `/:shop/products?cat=&brand=&min=&max=&sort=&q=` | Catalogue with filters (sheet on phone, sidebar on desktop) |
| `/:shop/c/:categorySlug` | Category |
| `/:shop/p/:productSlug` | Product: gallery, variant picker, price (+ MRP strike), stock badge, warranty, delivery estimate by district, add to cart, **Order on WhatsApp** |
| `/:shop/cart` | Cart (also a slide-over drawer) |
| `/:shop/checkout` | One-page checkout |
| `/:shop/order/:orderNo?t=token` | Confirmation and status |
| `/:shop/track` | Track by phone + order number |
| `/:shop/account`, `/account/orders`, `/account/addresses`, `/account/wishlist` | Customer account |
| `/:shop/pages/:slug` | Custom pages (about, size guide ...) |
| `/:shop/policies/:kind` | Privacy, returns, shipping, terms |
| `/:shop/s/:token` | Khata statement (phase D) |

**Admin** (`/:shop/admin/online-store/...`):

| Route | Screen |
|---|---|
| `online-store` | Overview: status (draft/live), visits and orders (mock), "View store", checklist |
| `online-store/editor` | **Theme editor** (full screen) |
| `online-store/pages` | Custom pages (rich text editor) |
| `online-store/navigation` | Header and footer menus |
| `online-store/settings` | Store settings, listed below |
| `online-store/domain` | Custom domain setup |

Store settings cover:
- store name, logo, favicon and colours;
- checkout options;
- COD rules;
- minimum order;
- OTP requirement;
- customer accounts on/off;
- SEO defaults;
- social links;
- WhatsApp number;
- Facebook Pixel / GA4 IDs (stored only);
- "Store closed" mode.

### 3.1 Theme editor layout

- **Desktop:**
  - **Left panel (320 px):** a section list (drag to reorder, show/hide, add section) above the settings of the selected section.
  - **Centre:** live preview in an iframe-like frame, with a phone, tablet or desktop toggle.
  - **Top bar:** Undo/Redo, Save draft, Publish, and a version history menu.
- **Tablet:** the left panel becomes a collapsible drawer.
- **Phone:** the preview is full screen with a bottom sheet holding sections and settings. Editing is supported, but optimised for small changes.

### 3.2 Section library

| Section | Settings |
|---|---|
| Announcement bar | text (en/bn), link, colours, dismissible |
| Header | logo size, menu, search on/off, sticky |
| Hero banner / slider | images (desktop + mobile), heading, sub, button, overlay |
| Category grid | categories, columns, style (circle/card) |
| Product carousel/grid | source: featured / new / best sellers / category / manual pick; count; show "add to cart" |
| Flash sale | promotion link, countdown end time |
| Brand strip | brands |
| Image + text | image, text, layout left/right |
| Testimonials | quotes (manual) |
| Trust badges | COD available, warranty, delivery time, return policy |
| WhatsApp CTA | number, prefilled message |
| Newsletter / SMS opt-in | text |
| Footer | columns, address, social, payment logos (bKash, Nagad, cards), copyright |

**Starter themes:**
1. **"Bazaar":** dense grid, grocery and general.
2. **"Gadget":** dark hero, specs on product cards, electronics.
3. **"Bou":** large imagery, fashion, with a size chart.

Each theme defines default sections plus CSS tokens (colours, radius, font: Geist + Noto Sans Bengali).

## 4. Frontend implementation

```
src/storefront/
  StorefrontApp.tsx          resolves tenant + theme, routes public pages, applies tokens as CSS variables
  themes/ bazaar.ts gadget.ts bou.ts     (default section configs + tokens)
  sections/ *.tsx            one component per section type, pure props → render (shared by editor preview)
  pages/ Home.tsx Catalog.tsx Product.tsx Cart.tsx Checkout.tsx Confirmation.tsx Track.tsx Account/* CustomPage.tsx Closed.tsx
  components/ ProductCard.tsx VariantPicker.tsx QtyStepper.tsx AddressForm.tsx (geo cascade) OtpDialog.tsx CartDrawer.tsx
  state/ cart.ts (localStorage per shop) customerSession.ts
src/merchant/online-store/
  Overview.tsx Editor/ (EditorShell, SectionList, SectionSettings, PreviewFrame, history.ts) Pages.tsx Navigation.tsx Settings.tsx Domain.tsx
```

**Theme document** (stored per tenant; drafts and published versions):

```ts
type ThemeDoc = { themeKey: "bazaar"|"gadget"|"bou"; tokens: { primary; accent; bg; text; radius; fontScale };
  pages: { home: SectionInstance[]; product?: SectionInstance[] };
  header: HeaderConfig; footer: FooterConfig; announcement?: AnnouncementConfig };
type SectionInstance = { id: string; type: SectionType; hidden?: boolean; settings: Record<string, unknown>; blocks?: Block[] };
type StoreSettings = { checkout: { cod: boolean; advanceDeliveryCharge: "off"|"always"|"risk_based"; online: boolean;
  otpRequired: "never"|"cod_only"|"always"; minOrder?: Paisa; guestCheckout: boolean };
  whatsapp?: string; messengerUrl?: string; seo: { title; description; ogImage }; closed?: { on: boolean; message } }
```

- **Preview** renders the same `sections/*` components with the draft `ThemeDoc` and uses `postMessage`-free in-app rendering (it is the same React tree, so there is no real iframe needed in the mock; use a scaled container with a fixed width for the device toggle).
- **Undo/redo:** a history stack of ThemeDoc snapshots, capped at 50.
- **Publish** copies the draft to published. A version list allows rolling back.

## 5. Business rules

### 5.1 Catalogue visibility

- **Visible products:** a product appears only if `online.published` is set and it isn't archived.
- **Stock display:** "In stock", "Only N left" (≤ reorder level), or "Out of stock" (still visible; Add to cart disabled; "Notify me" mock).
- **Prices:** online prices use the Retail price list, or an "Online" price list if one exists. Promotions with the `online` channel apply.
- **Stock location:** the fulfilment branch is set in settings. Available stock = that branch's `available`.

### 5.2 Cart and checkout

- **Cart:** stored per shop in localStorage. On load and at checkout, prices and stock are re-validated, and changes are shown ("Price changed", "Only 2 left").
- **Checkout steps (one page, with sections that collapse on phone):**
  1. Phone (required, BD format) and name.
  2. Address with the geo cascade. The zone and delivery charge update live.
  3. Delivery note.
  4. Payment method:
     - **COD.**
     - **COD + advance delivery charge** (bKash/Nagad pay link mock or gateway).
     - **Pay full online** (SSLCommerz mock: success, fail and cancel simulator).
  5. Coupon code and gift card.
  6. Order summary, with VAT shown when the shop is VAT-registered.
  7. Place order.
- **OTP:** required according to settings. "risk_based" means OTP or an advance is required when the phase E risk level is Watch or High.
- **Placing the order:**
  - creates the order through the same `orders` API with `source: "storefront"`;
  - the idempotency key is generated when the checkout page opens;
  - redirects to the confirmation page with a tracking token.
- **Gateway flow (phase H):**
  1. Create the order as `pending_payment`.
  2. Redirect to the gateway.
  3. Validate the IPN on the server (`risk_level == 1` → hold for review).
  4. Mark the order paid → `new`.
  5. Unpaid orders expire after 30 minutes and release any reservation.
- **Limits:** if `limit.orders_month` is full and overage is not allowed, checkout shows "Ordering paused, please contact us on WhatsApp", and the merchant is alerted.

### 5.3 Customer accounts

- **Login:** phone + OTP (mock code shown in a dev toast). No passwords.
- **Account:** order history (only this shop's), saved addresses, wishlist and loyalty points.
- **Scope:** a customer account is **per shop**. The same phone at two shops means two separate accounts, for privacy and simplicity.

### 5.4 Tracking

`/track` takes a phone plus an order number. It shows the status timeline from the order and shipment events, without other personal data. It is rate-limited (phase H: 10 requests per minute per IP).

### 5.5 Lifecycle effects

- **Suspended or closed shop:** shows the "temporarily closed" page with a WhatsApp contact if one is set.
- **Shop's own "closed" mode:** same page with the owner's message.
- **Without `storefront.builder`:** the shop gets the default theme with a logo and colours only. The editor shows an UpgradeCard.
- **Without `storefront.online_payment`:** only COD.
- **Without `storefront.customer_accounts`:** guest checkout only.

### 5.6 SEO and performance

- **Meta tags:** per-page title and description templates, `og:` tags, canonical URL, `sitemap.xml` and `robots.txt` (phase H, served by the Worker).
- **Structured data:** JSON-LD `Product` (price in BDT, availability) and `Organization`.
- **Performance budget (phase H):** LCP < 2.5 s on 4G mid-range Android. Images are served from R2 through Cloudflare Image Resizing (`/cdn-cgi/image/width=…`), with lazy-loading below the fold.
- **Phase H options:** the storefront may be server-rendered on the Worker (HTML streaming) for SEO, or stay a SPA with pre-rendered meta tags. Decide with an ADR.

### 5.7 Custom domain (UI now, real in phase H)

1. The merchant enters a domain.
2. The UI shows the DNS records: CNAME `shops.devengine.app`, or A records, plus a TXT verification record.
3. "Check" runs a mock verification.
4. Status: Pending DNS → Verifying → SSL issuing → Live.
5. Phase H uses Cloudflare for SaaS (custom hostnames) to issue SSL automatically.

## 6. Backend design (phase H)

```sql
create table storefronts (tenant_id uuid pk, status text, settings jsonb, published_theme_id uuid, draft_theme jsonb, updated_at timestamptz);
create table theme_versions (id uuid pk, tenant_id uuid, doc jsonb, published_at timestamptz, published_by uuid);
create table store_pages (id uuid pk, tenant_id uuid, slug text, title jsonb, body jsonb, published bool, unique (tenant_id, slug));
create table store_menus (tenant_id uuid, key text, items jsonb, primary key (tenant_id, key));
create table domains (hostname text pk, tenant_id uuid, status text, verification_token text, cf_hostname_id text, created_at timestamptz);
create table store_customers (id uuid pk, tenant_id uuid, customer_id uuid references customers, phone text, last_login timestamptz,
  unique (tenant_id, phone));
create table wishlists (tenant_id uuid, store_customer_id uuid, product_id uuid, primary key (store_customer_id, product_id));
create table otp_codes (phone text, tenant_id uuid, code_hash text, purpose text, expires_at timestamptz, attempts int);
create table payment_sessions (id uuid pk, tenant_id uuid, order_id uuid, gateway text, amount bigint, status text,
  gateway_ref text, validated bool, risk_level int, raw jsonb, created_at timestamptz);
```

**Public endpoints** (`/api/v1/store/:slug`, no auth, rate-limited, cached at the edge):
- **Catalogue (cached):** `GET theme`, `GET products` (published only, `stale-while-revalidate`), `GET products/:slug`, `GET categories`.
- **Checkout and tracking (never cached):**
  - `POST cart/validate`;
  - `POST checkout/quote` (delivery charge, promotions, risk requirement);
  - `POST orders` (Idempotency-Key; OTP token if required);
  - `POST otp/send`, `POST otp/verify` (5 attempts, 10-minute expiry, 1 send per 60 s per phone);
  - `GET track?phone=&order=`.
- **Customer account:** `POST account/login` (OTP), `GET account/orders`, `GET account/addresses`.
- **Payments:** `POST payments/sslcommerz/init`. The IPN goes to `/api/v1/hooks/sslcommerz` and is validated with the Order Validation API before the order is marked paid.

**Tenant resolution at the edge:**
- **Custom domains:** a request on a custom host looks up `domains` (cached in Workers KV for 5 minutes) to get the tenant.
- **Default host:** on `devengine.app` the tenant comes from the first path segment.

**Cache purge:** on publish, product change or stock change, purge the cache tags `store:<tenant>` and `product:<id>`.

## 7. Entitlements used

- **Storefront:** `storefront.basic`, `storefront.builder`, `storefront.custom_domain`, `storefront.customer_accounts`, `storefront.online_payment`.
- **Promotions:** `promo.coupons` and `promo.gift_cards` (at checkout).
- **Branding:** `branding.remove_devengine` (hides "Powered by DevEngine" in the footer).
- **Limits:** `limit.orders_month`, `limit.custom_domains`, `limit.storage_mb` (image uploads).

## 8. Acceptance checklist

- [x] All 3 themes render the Selim Electronics, Rang Fashion and Shifa Pharmacy demo data at 390, 768, 1280 and 1600 px.
- [x] Editor: reorder, hide and add sections, change colours, undo/redo, save the draft. Publish updates the live storefront, and a version rollback works.
- [x] Product page with variants switches price, stock and images per variant.
- [x] Checkout:
  - COD order appears in the admin inbox with source "storefront";
  - an advance order shows the advance as paid;
  - a High risk phone is forced to OTP or an advance;
  - a failed mock gateway payment leaves the order in `pending_payment` and it expires.
- [x] Tracking by phone + order number shows the timeline; a wrong combination shows a generic "not found".
- [x] Customer OTP login shows only this shop's orders.
- [x] Bangla toggle on the storefront works, product names fall back correctly, and money uses lakh grouping.
- [x] A suspended shop shows the closed page.
- [ ] Lighthouse mobile performance ≥ 85 on the mock build (the home page with 20 products). *Moved to phase H step H6: the storefront is rebuilt in Next.js there, with a Lighthouse target of ≥ 90.*

## 9. Open questions and risks

- **SEO for an SPA** is weak. Decide SSR on the Worker vs pre-rendering in phase H (ADR).
- **OTP SMS costs:** who pays for storefront OTP SMS? Proposal: counted against the shop's `limit.sms_month`.
- **Marketplace (all shops in one place):** postponed. The data model already supports it (published products plus tenant), but it needs its own search, moderation and payout design.

## 10. Implementation status (11 Dec 2026)

**Phase F UI is done**, apart from the Lighthouse score (§10.6). Shop data is now at schema version 4: `migrate.ts` upgrades older shops in place by adding a `store` with the theme that fits the shop's vertical.

### 10.1 Data layer: `src/data/shop/`

| File | What it holds |
|---|---|
| `types.ts` | `StoreState`: live/draft status, settings (checkout rules, accounts, contact, SEO and tracking IDs, closed mode, policies), the draft and published theme documents, up to 20 versions, pages, header and footer menus, the custom domain, customer accounts, and daily visits. Orders gain `pending_payment`, `pendingPayment` and `trackToken`; price lists gain the `online` kind |
| `themes.ts` | Three starter themes (Bazaar, Gadget, Bou) with colour tokens and default home sections, the 11 section types with default settings, and the theme for each vertical |
| `storefront.ts` | Catalogue (published products, variants, Online price list, stock state, search, filters and sort), cart re-validation, the checkout quote (online promotions and coupons, VAT, zone charge, pay-now and COD split), the OTP/advance rule by risk level, `placeStoreOrderTx`, tracking, customer accounts and wishlist, and the admin transactions (draft, publish, rollback, unpublish, settings, pages, menus, domain) |
| `orders.ts` | `createOrderTx` takes an online promotion and an awaiting payment: the order holds stock in `pending_payment` for 30 minutes. `paymentResultTx` records a failure or a success; `expirePendingTx` cancels unpaid orders and releases stock |
| `seed.ts`, `seedOrders.ts` | Each demo store is published twice (two versions to roll back to) and has 14 days of visits; 5 of the 21 seeded orders come from the online store |
| `phaseF.test.ts` | 19 unit tests: visibility, variants, Online prices, search, cart re-validation, quotes per zone, the high-risk rule, COD order into the inbox, idempotency, advance and online payment (fail, pay, expire), closed mode and minimum order, tracking, accounts, publish and rollback, domain steps, demo stores, and the v3 → v4 migration |

### 10.2 Public store: `src/storefront/`

| File | What it holds |
|---|---|
| `StorefrontApp.tsx` | Routes `/:shop/…`. A locked shop, or one without `storefront.basic`, shows the closed page, as does a store that isn't published. Closed mode shows a banner and blocks checkout. Counts one visit per browser per day; sets the page title and description from the SEO settings |
| `context.tsx` | Shop data, the theme shown (published, or the editor's draft), the cart (saved per shop), the signed-in customer and navigation |
| `sections.tsx` | One component per section type; the flash sale has a live countdown |
| `components.tsx` | Header (menus, search, language, account, cart), footer (DevEngine credit unless `branding.remove_devengine`), product card and image, price with MRP, stock badge, cart drawer and floating WhatsApp/Messenger/call buttons |
| `pages.tsx` | Home, catalogue and category (filters in a sheet on phones, sidebar on desktop, all in the URL), product (variant picker that switches price, stock and image; warranty; delivery charge by district; WhatsApp order; notify-me), cart, checkout, the order page with the mock payment gateway, tracking, account (OTP sign-in, orders, addresses, wishlist, points), custom pages and policies |

### 10.3 Admin: `src/merchant/online-store/`

| Screen | Notes |
|---|---|
| Overview | Live/draft badges, unpublished changes, visits, online orders, sales and conversion, visits per day, launch checklist, view, publish and unpublish |
| Theme editor | Full screen. Sections: add, reorder, hide, delete, and a settings form per type. Style: theme switch, colours, roundness, text size, header and footer. Versions with restore. Undo/redo (50 steps, also Ctrl/⌘+Z), save draft, publish with a note, unsaved-changes warning. The preview renders the real store in an iframe at phone, tablet or desktop width. Without `storefront.builder` only colours and text size can change |
| Pages, Navigation | Store pages with Bangla titles; header and footer menus pointing at pages, categories and policies |
| Settings | Store name, contact and social links, checkout (COD, online payment, advance delivery charge, OTP, minimum order, accounts), SEO, Pixel and GA4 IDs, closed mode, the four policies |
| Domain | Add a hostname, DNS records to copy, a mock check through DNS → verifying → SSL → live, remove |

The order inbox has an **Awaiting payment** tab, and **Demo controls → Run scheduled jobs** also cancels expired online payments.

### 10.4 Entitlements wired in this phase

`storefront.basic`, `storefront.builder`, `storefront.custom_domain`, `storefront.customer_accounts`, `storefront.online_payment`, `branding.remove_devengine` and `limit.orders_month` (when the limit is reached, checkout shows "Ordering is paused" with a WhatsApp link).

### 10.5 Demo tips

- Open `/selim-electronics`. At checkout, Selim asks cash-on-delivery buyers for an OTP; the code appears as a "Demo SMS" message.
- Use 01911000003 to see the high-risk rule: verify the phone or pay the delivery charge first.
- Choose **Pay online now** to try the mock gateway: fail once, then pay.

### 10.6 Verified

- `tsc` clean, 191 vitest tests pass (19 new), `vite build` passes.
- Puppeteer: home, catalogue, sorted catalogue, category, product, cart, checkout, tracking, account, a custom page, a policy, a missing page, and every admin online-store screen including the editor, on Selim Electronics, Rang Fashion and Shifa Pharmacy at 390, 768, 1280 and 1600 px, with no horizontal overflow and no page errors.
- A flow script places a COD order after OTP, shows a high-risk buyer blocked until they verify, and pays online after one failed attempt. All three orders appear in the admin inbox. It also opens a product with variants (sizes and colours) and switches the store to Bangla.
- Not checked in a browser: the suspended-shop page (covered by the entitlement mode check) and the Lighthouse score. Lighthouse needs a run against the deployed GitHub Pages build.

### 10.7 Left for later phases

- Real OTP SMS, the payment gateway, DNS checks and SSL: phase H (all mocked here).
- Server rendering or pre-rendering for SEO (§9).
- Product images are links in the demo data; image upload and resizing come with storage in phase H.

### 10.8 Store designs (added after the first phase F pass)

Shops now pick from **8 themes**, **8 templates** and **16 colour palettes**, and Super Admin decides which plans include each one.

- **Themes** set the look: font (modern, serif, rounded), cards (outlined, shadow, flat), buttons (solid, pill, outline), header (classic, centred logo, coloured) and starting colours. Basic: Bazaar, Gadget, Bou, Minimal. Premium: Mart, Care, Noir, Utsob. Changing the theme keeps the shop's sections.
- **Templates** set up the home page sections. Basic: General store, Electronics, Fashion, Grocery. Premium: Pharmacy, Eid & campaign sale, Single product, Big catalogue. Applying one keeps the look and colours.
- **Palettes**: 8 basic and 8 premium. A unit test checks that every palette keeps text readable (white on the main colour ≥ 4.5:1, body text ≥ 7:1, accent ≥ 3:1). Shops can still pick their own colours on any plan.
- **Plan rules** (`src/data/storeDesigns.ts`): an item without a rule follows its tier (basic = every plan, premium = Growth and up). Super Admin → **Store designs** (`/workspace/store-designs`) edits each item (included plans, extra shops, hidden, a New/Popular badge) or all of them at once in the **Plan matrix**. Every change is audited.
- **In the editor**: a **Templates** tab; the Style tab shows theme and palette pickers with locks, and a "Fine-tune the look" panel. A locked item can be previewed, but publishing is blocked with a note naming the plans that include it. A hidden item disappears from the pickers; a shop already using it keeps its live store. Without `storefront.builder` a shop can change palettes, its own colours and text size only.
- Stores saved before this change get their theme's look automatically (`lookOf`); no data migration is needed.
- Checked: 9 new unit tests (200 in total); in a browser, Selim published Utsob with the Eid template, Rang (Starter) was blocked from publishing a premium palette, the Super Admin page and matrix loaded, and the page sweep at 390 and 1280 px showed no errors.

