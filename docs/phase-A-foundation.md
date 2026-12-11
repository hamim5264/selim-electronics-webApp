# Phase A: Foundation

> Depends on: nothing. Every later phase depends on this one.
> Read first: [00-architecture.md](00-architecture.md) §3 (repo layout), §7 (entitlements), §10 (data layer), §11 (Bangladesh foundations).

## 1. Goal and outcome

Today the UI lives in one 7,855-line `src/App.tsx`. The shop admin uses a fixed sidebar with no breakpoints, and plan control is 9 booleans. When phase A is done:

1. The code is split into the folders in architecture §3, and `App.tsx` is under 200 lines.
2. One **responsive shell** serves the shop admin and the Super Admin: a sidebar on desktop, an icon rail on tablet, bottom tabs on phone.
3. A **UI kit** in `src/ui/` (tables that turn into cards, sheets, save bar, meters, badges, and so on) that every later phase uses.
4. **i18n**: a Bangla/English switch, a digit-style setting, lakh-format money, and a Bangla font.
5. The **entitlement engine** (`src/entitlements/`): catalogue, resolver, `useEntitlement()`, `<FeatureGate>`, `<UpgradeCard>`, `<UsageMeter>`.
6. The **data layer** (`src/data/`): a typed mock source with seed data for 3 demo shops, simulated latency and errors, and persistence in `localStorage`.

No new business screens are added. Existing screens are moved into the new shell and must look and work the same or better.

## 2. Scope

**In:**
- Refactor and move code.
- Build the shell, UI kit, i18n, entitlement engine and mock data layer.
- Migrate `platformState.ts` into the data layer.
- Remove `pnpm-lock.yaml`.

**Out:**
- New modules (phases B to G).
- Any real backend.

## 3. Routes and screens

Routes stay as they are today (see architecture §4). Two changes:
- A new route table in `src/router/routes.ts` replaces the long `if` chain in `readRoute()` (today in `App.tsx` around line 7630).
- `/:shop/admin/pos` renders in **POS layout** (no sidebar, full screen) rather than the normal shell.

### 3.1 Responsive shell behaviour

| Breakpoint | Width | Navigation | Header | Content |
|---|---|---|---|---|
| Phone | < 640 px | **Bottom tab bar** (5 items: Home, POS, Orders, Khata, More). "More" opens a full-height sheet listing all modules, grouped | Compact: shop name, branch picker (sheet), notifications, avatar | Single column, 16 px padding |
| Tablet | 640–1023 px | **Icon rail** 72 px wide with tooltips; a hamburger expands it to an overlay sidebar | Full header with search | 24 px padding; two-pane where useful |
| Laptop | 1024–1439 px | **Sidebar** 248 px, collapsible to the rail (state saved per user) | Full header | 24–32 px padding |
| Desktop | ≥ 1440 px | Sidebar 264 px | Full header | Max content width 1440 px, centred |

**Navigation groups (merchant):**

| Group | Modules |
|---|---|
| Main | Home, POS, Sales |
| Catalogue | Products, Inventory, Purchases |
| People | Customers & Khata, Suppliers, Staff |
| Online | Orders, Delivery, Online Store |
| Growth | Promotions |
| Money | Expenses & Cash, Reports |
| Setup | Branches, Settings |

**Locked items.** A nav item whose feature is not entitled shows a small lock icon. Clicking it opens the module page, which renders an `UpgradeCard`. Locked items are not hidden: merchants should be able to discover them.

The Super Admin uses the same shell component with its own nav config. `SuperAdminViews.tsx` already has a drawer for small screens; replace it with the shared shell.

## 4. Frontend implementation

### 4.1 Folder moves (do these in small commits, building after each)

| From (today) | To |
|---|---|
| `readRoute`, `navigate`, route types in `App.tsx` | `src/router/index.ts`, `src/router/routes.ts` |
| Landing, public pages, signup, sign-in in `App.tsx`, `LandingProductTour.tsx`, `SignInAdvert.tsx`, `LogoStorytellingSection.tsx`, `PaymentAcceptedStrip.tsx` | `src/marketing/*` |
| `SuperAdminControlCenter` (`App.tsx` ~6526), `SuperAdminViews.tsx`, `SuperAdminIcon.tsx` | `src/workspace/*` (one file per section: `overview/`, `shops/`, `plans/` ...) |
| Merchant modules in `App.tsx` (dashboard, POS, products, inventory, finance, employees, settings, stubs ~6267–6311) | `src/merchant/<module>/index.tsx` |
| `TenantStorefront` (~7579) | `src/storefront/*` |
| `platformState.ts` | `src/data/mock/platform.ts` + types in `src/data/types.ts` |
| `AuthProductShowcase.tsx` | Delete if unused after the sign-in redesign (check with `grep`) |

**Method:** move code first without changing its behaviour, build, and take screenshots. Then restyle in later commits. Never mix a move and a redesign in one commit.

### 4.2 UI kit (`src/ui/`)

| Component | Purpose and key props |
|---|---|
| `AppShell` | `nav: NavGroup[]`, `variant: "merchant" or "workspace"`, `header`, `children`. Handles all 4 breakpoints |
| `PosShell` | Full-screen layout for POS with a top bar only |
| `PageHeader` | Title, subtitle, breadcrumbs, primary action and secondary actions. On phones, actions collapse into an overflow sheet |
| `DataView<T>` | `columns`, `rows`, `renderCard(row)`, `onRowClick`, selection, sort, empty, loading and error states. **Table on ≥ 768 px, cards below** |
| `FilterBar` | Search, chips and filter sheet. Saves state to the URL query |
| `Sheet` | Bottom sheet on phone, right-side drawer on tablet and up. Focus is trapped and Esc closes it |
| `Modal` | Centred on ≥ 640 px, full-screen sheet on phone |
| `StickySaveBar` | Appears when a form has unsaved changes: Save / Discard, with a warning before leaving the page |
| `Field`, `Input`, `Select`, `Combobox`, `PhoneInput`, `MoneyInput`, `QtyInput`, `DateInput`, `Toggle`, `Checkbox`, `RadioCards` | Form controls. `MoneyInput` takes and returns **paisa** |
| `StatCard`, `Sparkline` | Dashboard tiles |
| `UsageMeter` | `used`, `limit`, `label`. Colour states ok/warn/full; ∞ when the limit is -1 |
| `StatusBadge` | Maps domain statuses to colour and label (i18n) |
| `EmptyState`, `ErrorState`, `Skeleton` | Standard states |
| `Toast` (+ `useToast`) | Success, error and info, bottom-centre on phone |
| `ConfirmDialog` | For destructive actions; can require typing to confirm |
| `Money`, `Num`, `DateText` | Formatters that respect the i18n settings |
| `Tabs`, `SegmentedControl`, `Stepper`, `Timeline`, `Avatar`, `Kbd` | Misc |

**Design tokens** go in `src/index.css` under `@theme`: colours (brand, surface, muted, success, warning, danger, info), radius (6/10/14), spacing scale, shadows (no text shadows), z-index layers (nav 40, sheet 50, toast 60).

### 4.3 i18n (`src/i18n/`)

```ts
type Lang = "en" | "bn";
type DigitStyle = "en" | "bn";
interface LocaleSettings { lang: Lang; uiDigits: DigitStyle; receiptDigits: DigitStyle; calendar: "gregorian" | "bangla" }

useT(): (key: string, vars?: Record<string, string | number>) => string
formatMoney(paisa: number, opts?): string      // ৳1,25,000.00  /  ৳১,২৫,০০০.০০
formatNumber(n: number, opts?): string          // lakh grouping
formatDate(iso: string, opts?): string          // DD/MM/YYYY, Asia/Dhaka
toBnDigits(s: string): string                   // 0-9 → ০-৯
```

- **Dictionaries:** `en.ts` and `bn.ts` are flat key maps such as `"nav.products": "Products" / "পণ্য"`. A missing `bn` key falls back to `en`, and in dev mode the key is logged once.
- **Language switch:** in the header avatar menu and in Settings. Stored per user (mock: `localStorage`).
- **Bangla font:** add `@fontsource/noto-sans-bengali` (weights 400, 500, 600, 700). CSS: `--font-bn: 'Noto Sans Bengali', var(--font-inter);` with `:lang(bn) { font-family: var(--font-bn) }`. Set `<html lang>` on switch.
- **Phase A translation scope:** nav, shell, UI kit strings, Home dashboard and POS labels. Other modules are translated in their own phase.

### 4.4 Entitlement engine (`src/entitlements/`)

```ts
// catalogue.ts: single source of truth for keys (mirrors `features` table later)
export const FEATURES = {
  "pos.core": { group: "selling", label: "POS checkout" },
  "pos.split_tender": { group: "selling", label: "Split payment" },
  // … full list in §7
} as const;
export type FeatureKey = keyof typeof FEATURES;
export const LIMITS = { "limit.products": {...}, "limit.staff": {...}, ... } as const;
export type LimitKey = keyof typeof LIMITS;

// resolver.ts: pure function, unit-tested, also reused by the Worker in phase H
export function resolveEntitlements(input: {
  planVersion: PlanVersion; addons: TenantAddon[]; overrides: TenantOverride[];
  status: LifecycleStatus; now: Date;
}): Effective  // { features: Set<FeatureKey>; limits: Record<LimitKey, number>; mode: "full"|"read_only"|"locked"; status }

// hooks.ts
useEntitlement(): { can(f: FeatureKey, opts?: {write?: boolean}): boolean;
                    limit(k: LimitKey): { used: number; max: number; state: "ok"|"warn"|"full" };
                    mode; status; plan }
<FeatureGate feature="storefront.builder" fallback={<UpgradeCard feature=... />}>…</FeatureGate>
<LimitGate limit="limit.products" adding={1}>…</LimitGate>   // disables create buttons at 100%
<LifecycleBanner />                                         // shell-level banner for trial/past_due/restricted
```

- **Resolver location:** put `resolver.ts` in a folder with **no React imports**, so phase H can copy it into the Worker unchanged (or share it as a package).
- **Unit tests:** add Vitest (`npm i -D vitest`), with tests for the resolver covering add-on stacking, override expiry, an unlimited (-1) limit, and read-only mode.

### 4.5 Data layer (`src/data/`)

- `types.ts` defines the domain types: Tenant, Branch, Register, Member, Role, PlanVersion, Addon, Override, plus placeholders for later phases.
- `mock/store.ts`:
  - Versioned `localStorage` key `devengine_mock_v2`, with a migration from `devengine_platform_state_v1`.
  - In-memory cache, `subscribe()` for re-renders, and `resetDemo()`.
- `mock/seed/` holds seed data for the demo tenants:
  - `selim-electronics`: Growth plan, Electronics pack, 2 branches, about 120 products with IMEI items.
  - `rang-fashion`: Starter plan + Fashion add-on, 1 branch, variant products.
  - `shifa-pharmacy`: Business plan, Pharmacy pack, 3 branches, batch and expiry products.
  - Plus 15 lightweight tenants in mixed statuses, used by the Super Admin lists.
- `mock/source.ts` implements the `DataSource` interface (architecture §10):
  - latency of 150–400 ms;
  - a dev toggle for a 10% error rate;
  - limit checks enforced through the resolver, so the UI sees the same 403 shapes the real API will return.
- `hooks.ts` provides `useList`, `useRecord` and `useMutation`.

## 5. Business rules

- The entitlement result is recomputed when a plan, add-on, override or lifecycle status changes. The shell re-renders immediately (same browser tab).
- **Read-only mode:** all create, edit and delete buttons are disabled with a tooltip that explains why. POS shows a full-screen notice. Reports and exports stay available.
- **Locked mode:** only the Billing page and the data export work.
- **Language and digits:** changing language never changes stored data. Digits in inputs are normalised to ASCII before saving (a user may type Bangla digits).

## 6. Backend design (implemented in phase H)

Tables created in phase H that support this phase:

```sql
create table tenants (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
  name text not null, legal_name text, vertical text,          -- electronics|fashion|pharmacy|grocery|wholesale|general
  status text not null default 'pending_review',              -- lifecycle (00-architecture §7.3)
  plan_version_id uuid references plan_versions(id),
  default_lang text not null default 'bn', timezone text not null default 'Asia/Dhaka',
  created_at timestamptz default now(), updated_at timestamptz default now(), archived_at timestamptz
);
create table branches (id uuid pk, tenant_id uuid not null references tenants, name_en text, name_bn text,
  kind text check (kind in ('store','warehouse')), address jsonb, phone text, is_default bool, archived_at timestamptz);
create table registers (id uuid pk, tenant_id uuid not null, branch_id uuid not null references branches, name text, archived_at timestamptz);
create table tenant_members (tenant_id uuid, user_id uuid, role_id uuid, branch_ids uuid[] null, -- null = all
  pin_hash text, status text default 'active', primary key (tenant_id, user_id));
create table user_prefs (user_id uuid primary key, lang text, ui_digits text, receipt_digits text, calendar text);
```

Entitlement tables are designed in [phase B](phase-B-super-admin.md) §6.

**Endpoints:**
- `GET /api/v1/me`: the user, memberships and prefs.
- `GET /api/v1/t/:slug/context`: tenant, branches, the user's role permissions, effective entitlements and usage counters. The shell loads this once and caches it.

## 7. Entitlements

Phase A defines the **whole catalogue** in `catalogue.ts`, so later phases only flip UI on. Groups and keys:

| Group | Feature keys |
|---|---|
| selling | `pos.core`, `pos.split_tender`, `pos.hold_resume`, `pos.returns`, `pos.manager_pin`, `pos.register_sessions`, `pos.offline` (UI mock), `pos.scale_barcode`, `pos.customer_display` |
| catalogue | `catalog.variants`, `catalog.units`, `catalog.price_lists`, `catalog.bundles`, `catalog.bulk_import`, `catalog.labels` |
| inventory | `inventory.multi_branch`, `inventory.transfers`, `inventory.counts`, `inventory.adjust_reasons`, `inventory.low_stock_alerts` |
| vertical | `pack.electronics` (serial/IMEI, warranty, claims), `pack.fashion` (variant matrix, size charts), `pack.pharmacy` (batch/expiry/FEFO, generic names), `pack.wholesale` (dealer tiers, MOQ) |
| purchases | `purchases.orders`, `purchases.partial_receive`, `suppliers.payables` |
| customers | `khata.core`, `khata.reminders_sms`, `khata.reminders_whatsapp`, `khata.credit_limits`, `customers.groups` |
| growth | `promo.discount_rules`, `promo.coupons`, `promo.gift_cards`, `promo.loyalty` |
| online | `orders.inbox`, `orders.manual_social`, `storefront.basic`, `storefront.builder`, `storefront.custom_domain`, `storefront.customer_accounts`, `storefront.online_payment` |
| delivery | `delivery.manual`, `delivery.courier_api`, `delivery.cod_risk`, `delivery.cod_reconcile` |
| money | `expenses.core`, `cash.register_reports`, `reports.basic`, `reports.advanced`, `reports.vat_mushak`, `reports.export` |
| team | `staff.roles_custom`, `staff.activity_log`, `branches.multi` |
| platform | `api.access`, `support.priority`, `branding.remove_devengine` |

| Limit key | Meaning |
|---|---|
| `limit.products` | Active products (variants count as 1 parent) |
| `limit.staff` | Active members |
| `limit.branches` | Active branches |
| `limit.registers` | Active registers |
| `limit.orders_month` | Online orders per calendar month |
| `limit.sms_month` | Included SMS credits per month |
| `limit.storage_mb` | R2 storage |
| `limit.custom_domains` | Connected domains |

## 8. Acceptance checklist

- [x] `App.tsx` < 200 lines; no file in `src/` over 800 lines (except seed data).
- [x] All existing routes still work. Before and after screenshots are compared for landing, sign-in, workspace overview, merchant dashboard, POS and storefront.
- [x] The shell works at 390, 768, 1280 and 1600 px: bottom tabs, rail and sidebar as specified, and no horizontal scroll at any width.
- [x] The language switch flips nav and dashboard to Bangla with the correct font; digits follow the setting; money shows `৳১,২৫,০০০` or `৳1,25,000`.
- [x] Resolver unit tests pass (`npx vitest run`).
- [x] Switching the demo tenant to a plan without `promo.coupons` shows a lock in the nav and an UpgradeCard on the page.
- [x] The mock error toggle shows the error states, and the latency shows skeletons.
- [x] `npx tsc --noEmit -p .` and `npm run build` pass; `pnpm-lock.yaml` is removed.

*Re-checked 11 Dec 2026 in the UI finish pass (phase G §10.6): `App.tsx` is 193 lines, no file over 800 lines, all routes load at 4 widths in both languages.*

## 9. Open questions and risks

- **Big refactor risk.** Mitigation: commit and build after every move, and take screenshots.
- **Bangla dictionary quality.** It needs a native reviewer before launch. Keep keys stable.
- **Bundle size** grows with fonts. Load the Bangla font only when `lang=bn` (dynamic import), and code-split the workspace, merchant and storefront with `React.lazy`.

---

## 10. Implementation status (10 Dec 2026)

**Status: done** on branch `phase-a-foundation`.

| Item | Where | Notes |
|---|---|---|
| App.tsx split | `src/marketing`, `src/merchant/*`, `src/workspace`, `src/storefront`, `src/router/legacyRoute.ts`, `src/ui/legacy/*` | `App.tsx` is about 200 lines (router + providers). Split was mechanical; behaviour unchanged |
| Theme | `src/index.css` `@theme` block | Black & white, logo cyan `#00D4F0` / `#00A9CC` as the only accent. The Tailwind palette is remapped: slate/gray/zinc → neutral; blue/sky/cyan/teal/emerald/green/indigo/violet/purple → brand cyan. Red and amber are kept for errors and warnings. Use `bg-brand`, `bg-brand-deep`, `text-brand-ink` in new code |
| Responsive shell | `src/merchant/shell/MerchantShell.tsx`, `ShellNav.tsx`, `TopBar.tsx`, `nav.ts` | Sidebar ≥1024 (collapsible, saved), icon rail + drawer 640–1023, bottom tabs + More sheet <640. POS uses a full-screen layout with a slim black top bar |
| UI kit | `src/ui/` | `Button`, `IconButton`, `Icon`, `Sheet`, `Dialog`, `DataView`, `Form` (Field, TextInput, Select, Toggle, MoneyInput, StickySaveBar), `Display` (Money, Num, DateText, StatusBadge, StatCard, Meter, PageHeader, SegmentedControl), `States`, `Toast` |
| i18n | `src/i18n/` | `LocaleProvider`, `useLocale()`, `useT()`, `en.ts`, `bn.ts`, `format.ts`. `?lang=bn` in any URL switches language. Noto Sans Bengali loads only when Bangla is on |
| Entitlements | `src/entitlements/` | `catalogue.ts` (60 features, 8 limits, Bangla labels), `resolver.ts` (pure; reuse in the Worker), `index.tsx` (provider + `useEntitlement`), `ui.tsx` (`UpgradeCard`, `FeatureGate`, `LimitGate`, `LifecycleBanner`, `UsagePanel`) |
| Mock data layer | `src/data/` | `types.ts`, `mock/seed.ts` (5 plans, 8 add-ons, 3 full demo shops + 15 light), `mock/store.ts` (`devengine_mock_v2`, cross-tab sync), `source.ts` (`DataSource`, latency + error simulation), `hooks.ts` |
| Demo controls | avatar menu → **Demo controls** | Switch plan, lifecycle status, slow network and errors; usage meters; reset |
| Tests | `npm test` | Vitest: resolver (10 cases) + BD formatting (6 cases) |
| Code splitting | `App.tsx` | Merchant, Super Admin and storefront load lazily |

**Demo shops for checking plan behaviour:**

| URL | What it shows |
|---|---|
| `/selim-electronics/admin` | Growth plan + Electronics pack, active |
| `/rang-fashion/admin` | Starter + Fashion pack, trial |
| `/shifa-pharmacy/admin` | Business plan, 3 branches |
| `/sylhet-bazaar/admin` | **Lite** plan: locks and upgrade cards |
| `/city-gadgets/admin` | Past due |
| `/tara-boutique/admin` | Read-only (restricted) |
| `/barishal-fresh/admin` | Suspended |

**Carried forward on purpose:**
- **Super Admin shell:** keeps its own layout until phase B rebuilds it on the shared kit. The legacy per-tenant module switches in `platformState.ts` still lock nav items (shown as "Turned off by Super Admin"). Phase B replaces them with overrides.
- **Legacy pages in read-only mode:** they still show their create buttons. Each module adopts `useEntitlement().can(f, { write: true })` and `LimitGate` when it is rebuilt (phases C–G).
- **Page content in Bangla:** nav, shell, plan cards and the dashboard greeting are translated. Module content is translated in each module's phase.
- **Legacy pages were made phone-safe mechanically:** grids collapse, tables scroll inside themselves, headers stack. The POS phone layout (cart sheet) is part of phase C.

### 10.1 Post-review polish (10 Dec 2026)

After the owner's first review:

- **Shell redesign:** black sidebar with the shop logo, a cyan "New sale" button, collapsible groups and a plan-usage card. Collapsed mode shows hover labels. The POS no longer hides the sidebar; it opens collapsed and can be expanded. Tablets use the collapsed sidebar plus a full drawer.
- **Header:** breadcrumb and title, a wide search bar, branch, language, notifications and a photo user menu.
- **Search:** `CommandPalette.tsx` (⌘K, Ctrl+K or `/`) replaces the legacy `GlobalSearch`. It jumps to any page, product or customer and matches Bangla names.
- **POS rebuilt** (`merchant/pos/POSPage.tsx`):
  - Product photos, category filters, search with Enter-to-add, and a simulated barcode scan.
  - Customer picker, six payment methods with khata validation, hold and resume, and a receipt dialog.
  - Fully Bangla, with shortcuts F2, F4 and F9.
  - On phone and tablet, a sticky cart bar opens a cart sheet.
- **Demo images:**
  - Photos live in `public/demo/` (credits in `public/demo/CREDITS.md`). `src/data/mock/catalog.ts` holds the demo catalogue: products with Bangla names, customers, staff and shop logos.
  - `productImageFor()` and `avatarFor()` add photos to the legacy Products, Inventory, Customers, Staff and Dashboard lists.
- **Fixes:**
  - The global focus outline moved into `@layer base`. It had drawn a second outline inside search fields.
  - Monospace now uses Geist Mono; it had fallen back to Courier.
  - Muted text is darker (#5c5c5c).
  - Legacy `Btn` buttons with no action show a "demo only" toast instead of doing nothing.
