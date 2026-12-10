# DevEngine POS — Complete SaaS Platform Implementation Plan

**Product:** DevEngine POS  
**Company / Platform:** DevEngine  
**Initial Market:** Bangladesh  
**Product Type:** Multi-Tenant SaaS POS, Retail Management, Inventory, Business Operations & E-Commerce Platform  
**Currency:** BDT (৳)  
**Primary Architecture:** Cloudflare + Supabase PostgreSQL  
**Frontend:** Web Application + Flutter Customer Application  
**Payment Gateway:** SSLCommerz for online payments, with support for local payment methods  
**Primary Objective:** Build a scalable, secure, flexible, multi-business platform that can serve individual shops, retail chains, wholesalers, electronics stores, pharmacies, fashion retailers, supermarkets, restaurants and other businesses.

---

# 1. Product Vision

Build DevEngine POS as a complete business operating system for Bangladeshi businesses.

The platform must allow multiple independent businesses to register, subscribe, configure their shops, manage daily operations, sell products, manage inventory, control employees, manage finances and operate their own public online stores.

DevEngine must control the entire SaaS ecosystem through a separate Super Admin Panel.

Every registered business must receive:

- Its own isolated business account.
- Its own shop workspace.
- Its own shop owner/admin panel.
- Its own employees and permissions.
- Its own products, categories and brands.
- Its own inventory and branches.
- Its own customers, suppliers and transactions.
- Its own reports and financial records.
- Its own public storefront.
- Its own dedicated public URL.
- Its own business settings and branding.
- Its own subscription and billing information.

The system must be designed from the beginning for multiple tenants. Do not build a single-shop application and attempt to convert it into SaaS later.

## 1.1 Main platform components

The entire ecosystem will contain four primary applications:

1. **DevEngine Super Admin Panel**
   - Complete platform owner control.
   - Manage all tenants, subscriptions, plans, payments, platform settings and system operations.

2. **Shop Owner / Business Admin Panel**
   - Each business gets its own private management dashboard.
   - Manage products, sales, inventory, customers, suppliers, purchases, finance, employees and storefront.

3. **Public Shop Storefront**
   - Every shop gets a public-facing website.
   - Customers can browse products, search, add to cart, place orders and track purchases.

4. **Customer Shopping Experience**
   - Responsive mobile-first storefront.
   - Future Flutter customer application using the same tenant-aware API.
   - Customers can shop from individual businesses.

All four components must use one shared backend and a consistent multi-tenant data architecture.

---

# 2. Multi-Tenant Architecture

## 2.1 Tenant model

A tenant represents one independent business using DevEngine POS.

Example:

- Tenant A: Selim Electronics
- Tenant B: ABC Fashion
- Tenant C: Dhaka Pharmacy
- Tenant D: XYZ Supermarket

Each tenant must have completely separated business data.

A tenant must never be able to access another tenant's:

- Products.
- Inventory.
- Customers.
- Suppliers.
- Sales.
- Purchases.
- Financial records.
- Employees.
- Orders.
- Branches.
- Reports.
- Store settings.

Tenant isolation must be enforced at the backend and database level, not merely through frontend filtering.

## 2.2 Tenant hierarchy

Use the following logical structure:

```text
DevEngine Platform
│
├── Super Admin
│
├── Subscription Plans
│
├── Platform Settings
│
├── Tenant A: Selim Electronics
│   ├── Business Owner
│   ├── Business Admin Panel
│   ├── Branches
│   ├── Employees
│   ├── Products
│   ├── Inventory
│   ├── POS
│   ├── Customers
│   ├── Suppliers
│   ├── Finance
│   └── Public Storefront
│
├── Tenant B: ABC Fashion
│   ├── Business Owner
│   ├── Business Admin Panel
│   ├── Branches
│   ├── Employees
│   ├── Products
│   └── Public Storefront
│
└── Tenant C: Dhaka Pharmacy
    ├── Business Owner
    ├── Business Admin Panel
    ├── Branches
    ├── Employees
    ├── Products
    └── Public Storefront
```

## 2.3 Tenant registration

Build a complete business registration and onboarding workflow.

Registration fields:

- Business name.
- Owner name.
- Email address.
- Phone number.
- Password or supported authentication method.
- Business type.
- Business address.
- District.
- City.
- Business logo (optional).
- Preferred language.
- Selected subscription plan.

After registration:

1. Create the authenticated user.
2. Create the tenant/business record.
3. Create the initial owner membership.
4. Generate a unique tenant slug.
5. Initialize business settings.
6. Create the default branch.
7. Assign the owner role.
8. Create subscription/trial information according to the selected plan.
9. Initialize onboarding progress.
10. Redirect the owner to the setup wizard.

Do not create a fully active paid subscription merely because a user registered. Subscription state must be determined by the billing workflow.

## 2.4 Dedicated URLs

Each tenant must have a unique public URL.

Recommended URL architecture:

**Platform website:**

```text
https://devengine.com
```

**Super Admin:**

```text
https://devengine.com/super-admin
```

**Shop registration:**

```text
https://devengine.com/register
```

**Shop login:**

```text
https://devengine.com/login
```

**Shop admin panel:**

```text
https://devengine.com/app
```

**Public storefront:**

```text
https://shopslug.devengine.com
```

Examples:

```text
https://selim-electronics.devengine.com
https://abc-fashion.devengine.com
https://dhaka-pharmacy.devengine.com
```

**Optional path-based storefront:**

```text
https://devengine.com/store/selim-electronics
```

**Optional custom domain:**

```text
https://www.selim-electronics.com
```

The initial implementation should support subdomain-based storefronts and a fallback path-based storefront. Custom domains can be introduced in a later release.

### Slug rules

- Slugs must be unique.
- Convert business names into URL-friendly slugs.
- Validate reserved names.
- Allow owners to request a slug change.
- Avoid breaking existing links when a slug changes.
- Preserve the previous slug as a redirect where possible.
- Verify ownership before connecting custom domains.

### Important technical requirement

Do not assume that every subdomain belongs to a valid shop.

The backend must resolve the hostname to an active tenant, validate its storefront configuration and return the correct tenant's public data.

Unknown, suspended or deleted tenant domains must display appropriate states.

---

# 3. Super Admin Panel — Complete Platform Control

The Super Admin Panel is the central control system for DevEngine.

It must be independent of individual shop dashboards.

Only authorized platform-level administrators may access it.

## 3.1 Super Admin Dashboard

Create a comprehensive platform overview dashboard.

Display:

- Total registered businesses.
- Active businesses.
- Trial businesses.
- Suspended businesses.
- Cancelled subscriptions.
- Total platform users.
- Total shop employees.
- Total platform orders (if aggregated).
- Monthly recurring revenue (MRR).
- Annual recurring revenue (ARR).
- Subscription revenue.
- Failed subscription payments.
- Pending payments.
- New registrations.
- New subscriptions.
- Churn rate.
- Plan distribution.
- Trial conversion rate.
- Platform growth charts.

Dashboard filters:

- Today.
- Last 7 days.
- Last 30 days.
- This month.
- Last month.
- This year.
- Custom date range.

All financial metrics must be calculated from actual subscription and payment records. Do not use hardcoded statistics.

## 3.2 Tenant / Business Management

This is one of the most important Super Admin modules.

Create a complete business management section.

Features:

- View all registered businesses.
- Search businesses.
- Filter by status, plan, category and registration date.
- View business details.
- View owner information.
- View business branches.
- View subscription details.
- View business usage.
- View public storefront.
- View registration and activity history.
- Update platform-managed business metadata.
- Suspend a business.
- Reactivate a business.
- Disable storefront access.
- Change subscription plan when authorized.
- Extend trial periods.
- Manually grant a subscription entitlement.
- Add internal admin notes.
- Review reported businesses.
- View account deletion requests.

Tenant statuses:

- Pending verification.
- Trial.
- Active.
- Past due.
- Suspended.
- Cancelled.
- Archived.

### Business details page

Each business should have a detailed profile containing:

1. Business information.
2. Owner information.
3. Contact details.
4. Registration date.
5. Current subscription.
6. Subscription history.
7. Branch count.
8. Employee count.
9. Product count.
10. Storage usage.
11. Monthly activity.
12. Public storefront URL.
13. Payment history.
14. Support tickets.
15. Audit/activity history.

### Platform support access

If the platform needs to inspect a tenant's workspace for troubleshooting, implement a controlled support-access mechanism.

Requirements:

- Explicit authorization.
- Reason for access.
- Time-limited access.
- Full audit logging.
- Visible support-access indicator.
- No silent impersonation.
- No unrestricted access to tenant financial information.

## 3.3 Subscription Plan Management

Create a flexible subscription plan builder.

Super Admin can:

- Create plans.
- Edit plans.
- Duplicate plans.
- Activate/deactivate plans.
- Set monthly prices.
- Set annual prices.
- Set trial duration.
- Configure plan limits.
- Configure feature access.
- Set promotional pricing.
- Configure discounts.
- Configure plan upgrade/downgrade rules.

Example plan structure:

| Feature | Starter | Growth | Business | Enterprise |
|---|---:|---:|---:|---:|
| Products | Limited | Higher | Higher | Custom |
| Employees | Limited | Higher | Higher | Custom |
| Branches | 1 | Limited | Multiple | Custom |
| POS | Yes | Yes | Yes | Yes |
| Inventory | Basic | Advanced | Advanced | Advanced |
| Online Store | Basic | Yes | Yes | Yes |
| Reports | Basic | Advanced | Advanced | Custom |
| API Access | No/limited | Optional | Yes | Yes |
| Custom Domain | No | Optional | Yes | Yes |
| Priority Support | No | No | Yes | Yes |

These are proposed packaging categories, not final prices or confirmed market benchmarks.

The plan system must be data-driven. Do not hardcode plan limits throughout the application.

## 3.4 Subscription Management

Features:

- View all subscriptions.
- View current plan.
- View subscription status.
- View billing cycle.
- View next billing date.
- View payment history.
- View invoices.
- View failed payments.
- Extend subscription.
- Pause subscription.
- Cancel subscription.
- Reactivate subscription.
- Apply promotional discounts.
- Grant manual access.
- Review upgrade/downgrade requests.

Support subscription lifecycle:

```text
Trial
  ↓
Active
  ↓
Renewal Due
  ↓
Payment Pending
  ↓
Active / Past Due
  ↓
Grace Period
  ↓
Suspended / Cancelled
```

Grace periods and access restrictions must be configurable.

Never delete tenant business data simply because a subscription expires.

Use a configurable read-only or restricted-access state if subscription terms require it.

## 3.5 Platform Payment Management

Manage all payments made to DevEngine.

Features:

- Payment transactions.
- Successful payments.
- Pending payments.
- Failed payments.
- Refunded payments.
- Payment references.
- Payment gateway responses.
- Invoice generation.
- Manual payment verification.
- Reconciliation.
- Refund management.
- Revenue reports.

Support SSLCommerz for online subscription payments.

Keep platform subscription payments separate from individual shop customer payments.

## 3.6 Platform Customer / User Management

Manage platform accounts:

- Owners.
- Shop administrators.
- Employees.
- Platform administrators.

Features:

- Search users.
- View account status.
- View associated businesses.
- View login/activity information.
- Disable platform accounts.
- Handle account recovery requests.
- Review suspicious login activity.
- Manage platform admin access.

Do not confuse platform user management with individual tenant customer management.

## 3.7 Platform Support and Ticket Management

Create a support center.

Features:

- View all support tickets.
- Filter by priority and status.
- Assign support staff.
- Reply to tickets.
- Internal notes.
- Attachments.
- Ticket history.
- Business context.
- Escalation.
- Resolution tracking.

Ticket statuses:

- Open.
- In Progress.
- Waiting for Customer.
- Escalated.
- Resolved.
- Closed.

## 3.8 Platform Announcements

Super Admin can publish:

- Platform announcements.
- Maintenance notices.
- Feature updates.
- Important security notifications.
- Billing announcements.

Audience:

- All tenants.
- Selected tenants.
- Selected subscription plans.
- Specific tenant categories.

## 3.9 Platform Settings

Manage:

- Platform name.
- Logo.
- Brand colors.
- Contact information.
- Support email.
- Support phone.
- Default currency.
- Default language.
- Available languages.
- Subscription settings.
- Trial configuration.
- Payment gateway configuration.
- Email configuration.
- Notification configuration.
- Domain configuration.
- Maintenance mode.
- Terms and conditions.
- Privacy policy.
- Platform-wide feature flags.

## 3.10 Platform Audit Logs

Record all sensitive platform-level actions:

- Administrator login.
- Tenant suspension.
- Subscription changes.
- Payment verification.
- Plan changes.
- Platform setting updates.
- User account changes.
- Support access.
- Manual entitlements.

Every record should contain actor, timestamp, action, affected entity, reason and relevant metadata.

---

# 4. Shop Owner / Business Admin Panel

Every tenant must have its own private management workspace.

Example:

```text
https://devengine.com/app
```

After login, resolve the user's tenant memberships and permissions.

If a user belongs to multiple businesses, provide a secure business switcher.

The owner must never see another tenant's data unless explicitly authorized through a separate membership.

## 4.1 Business Onboarding Wizard

Create a five-step onboarding process.

### Step 1: Business Profile

- Business name.
- Business type.
- Owner name.
- Contact number.
- Email.
- Business address.
- District.
- City.
- Business logo.

### Step 2: Store Information

- Store name.
- Store slug.
- Store description.
- Store address.
- Opening hours.
- Store contact details.
- Public storefront visibility.
- Storefront theme.

### Step 3: Product Catalog

- Add first product.
- Create categories.
- Create brands.
- Upload product images.
- Add SKU/barcode.
- Set price.
- Set opening stock.

### Step 4: Employees

- Invite employees.
- Assign roles.
- Configure permissions.

### Step 5: Payment Settings

- Cash.
- Bank.
- bKash.
- Nagad.
- Other configured payment methods.
- SSLCommerz setup for online payments.

Each step must support:

- Skip for now.
- Save progress.
- Return later.
- Edit completed information.
- Clear progress indication.

After completion, display a setup-complete screen and navigate to the dashboard.

## 4.2 Business Dashboard

Display:

- Today's sales.
- Total sales.
- Total orders.
- Pending orders.
- Gross profit.
- Expenses.
- Net profit.
- Customer dues.
- Supplier payables.
- Inventory value.
- Low-stock products.
- Out-of-stock products.
- Recent sales.
- Recent purchases.
- Recent orders.
- Top-selling products.
- Branch performance.

Filters:

- Date range.
- Branch.
- Sales channel.
- Payment method.

Dashboard cards must respect employee permissions.

## 4.3 POS / New Sale

Build a fast, reliable point-of-sale interface.

Features:

- Search products.
- Scan barcode.
- Add products to cart.
- Increase/decrease quantity.
- Change permitted prices.
- Apply discounts.
- Add customer.
- Select existing customer.
- Walk-in customer.
- Select branch.
- Select salesperson.
- Apply tax where configured.
- Add notes.
- Hold sale.
- Resume held sale.
- Complete sale.
- Print receipt.
- Download receipt.
- Share receipt.

Payment methods:

- Cash.
- Bank transfer.
- Card.
- bKash.
- Nagad.
- Rocket.
- Split payment.
- Credit sale.
- Other configured methods.

Support:

- Partial payment.
- Full payment.
- Customer due.
- Change calculation.
- Refund.
- Sale return.
- Exchange.
- Discount approval permissions.

Receipt requirements:

- Business logo.
- Business information.
- Invoice number.
- Date and time.
- Branch.
- Employee.
- Product names.
- Quantity.
- Unit price.
- Discount.
- Tax.
- Subtotal.
- Total.
- Paid amount.
- Due amount.
- Payment method.

Hardware compatibility should include common thermal receipt printers, barcode scanners and cash drawers. Validate actual browser/device compatibility before promising universal support.

## 4.4 Sales Management

Features:

- All sales.
- Sale details.
- Invoice details.
- Search.
- Filter.
- Date range.
- Branch filter.
- Employee filter.
- Payment method filter.
- Print invoice.
- Download invoice.
- Share invoice.
- Return.
- Refund.
- Exchange.
- Payment collection.
- Sales status.

Preserve historical sale data.

Never overwrite original transaction prices or costs when product prices change.

## 4.5 Product Management

Features:

- Create products.
- Edit products.
- Delete/archive products.
- Product images.
- Product name.
- Description.
- SKU.
- Barcode.
- Category.
- Brand.
- Unit.
- Purchase price.
- Selling price.
- Wholesale price.
- Retail price.
- Minimum selling price.
- Tax configuration.
- Product status.
- Stock tracking.
- Low-stock threshold.

Product types:

- Standard product.
- Product with variants.
- Bundle/package.
- Service/non-stock item.
- Composite product where applicable.

Variant support:

- Size.
- Color.
- Model.
- Capacity.
- Other custom attributes.

Additional requirements:

- Multiple images.
- Image ordering.
- Product import via CSV.
- Product export.
- Bulk price updates.
- Bulk category assignment.
- Duplicate SKU detection.
- Barcode generation.
- Product history.

## 4.6 Categories and Brands

Features:

- Parent categories.
- Child categories.
- Category images.
- Category descriptions.
- Brand management.
- Brand logos.
- Product assignment.
- Public storefront visibility.
- Ordering and sorting.

## 4.7 Inventory Management

Features:

- Current stock.
- Stock by branch.
- Stock movement history.
- Stock adjustment.
- Stock transfer.
- Low-stock alerts.
- Out-of-stock alerts.
- Stock valuation.
- Opening stock.
- Stock count.
- Damage/loss tracking.
- Product returns.
- Supplier returns.

Every stock-changing operation must generate an inventory movement record.

Never update stock quantities without recording the reason and transaction reference.

Inventory movements:

- Purchase received.
- Sale completed.
- Customer return.
- Supplier return.
- Stock adjustment.
- Branch transfer out.
- Branch transfer in.
- Damaged stock.
- Reserved stock changes.

Use proper transaction boundaries to prevent inconsistent stock during simultaneous sales.

## 4.8 Suppliers and Dealers

Features:

- Supplier profiles.
- Contact details.
- Address.
- Supplier opening balance.
- Purchase history.
- Total purchases.
- Outstanding payable.
- Payment history.
- Supplier returns.
- Supplier statements.

## 4.9 Purchases and Procurement

Features:

- Create purchase.
- Select supplier.
- Select branch.
- Add products.
- Quantity.
- Unit cost.
- Additional costs.
- Discount.
- Tax.
- Purchase date.
- Expected delivery.
- Notes.
- Purchase status.

Purchase statuses:

- Draft.
- Ordered.
- Partially Received.
- Received.
- Cancelled.

Receiving stock must create inventory movements.

Each purchase line must preserve the actual historical unit cost.

Do not overwrite previous purchase costs when a product's current cost changes.

## 4.10 Supplier Payables

Features:

- Outstanding supplier balances.
- Purchase-wise payable.
- Supplier payment.
- Partial payment.
- Full payment.
- Payment history.
- Due dates.
- Supplier statements.
- Payment methods.
- Outstanding reports.

Supplier payments must be separate transaction records linked to the original purchase and supplier.

## 4.11 Customer Management

Features:

- Customer profile.
- Name.
- Phone.
- Email.
- Address.
- Customer type.
- Purchase history.
- Total purchases.
- Outstanding dues.
- Payment history.
- Customer notes.
- Customer status.

Customer types:

- Retail.
- Wholesale.
- Regular.
- VIP.
- Business customer.

## 4.12 Customer Dues and Collections

Features:

- Customer outstanding balance.
- Sale-wise due.
- Partial payment.
- Full payment.
- Collection history.
- Due reminders.
- Customer statements.
- Aging reports.

Keep customer receivables separate from supplier payables.

## 4.13 Online Order Management

Features:

- All online orders.
- Order details.
- Customer details.
- Ordered products.
- Payment status.
- Delivery address.
- Order timeline.
- Order confirmation.
- Order processing.
- Cancellation.
- Refund.
- Return.
- Notes.

Order statuses:

- Pending.
- Confirmed.
- Processing.
- Ready for Dispatch.
- Shipped.
- Delivered.
- Cancelled.
- Returned.
- Refunded.

The business must be able to configure which statuses are available and how they transition.

## 4.14 Delivery Management

Features:

- Delivery zones.
- Delivery fees.
- Delivery methods.
- Courier information.
- Delivery assignment.
- Tracking number.
- Delivery status.
- Delivery notes.
- Delivery reports.

Future integrations with Bangladeshi courier services should be modular and configurable.

Do not hardcode one courier provider into the order workflow.

## 4.15 Expenses

Features:

- Expense categories.
- Add expense.
- Amount.
- Date.
- Payment method.
- Branch.
- Employee.
- Notes.
- Attachment.
- Recurring expenses.
- Expense history.
- Expense reports.

## 4.16 Finance and Accounting

Build a reliable transaction-based finance foundation.

Features:

- Income.
- Expenses.
- Sales revenue.
- Cost of goods sold.
- Gross profit.
- Net profit.
- Customer receivables.
- Supplier payables.
- Cash flow.
- Payment collections.
- Refunds.
- Branch-wise financial summaries.
- Payment-method summaries.

Do not treat every payment as new revenue.

Revenue, cash collection, outstanding receivables, COGS and expenses must be calculated using consistent accounting definitions.

Use a proper accounting/ledger model as the system evolves.

Finance must aggregate source transactions rather than duplicate or modify them.

## 4.17 Reports and Analytics

Reports:

- Sales report.
- Daily sales.
- Monthly sales.
- Product sales.
- Category sales.
- Brand sales.
- Employee sales.
- Branch sales.
- Purchase report.
- Inventory report.
- Stock movement report.
- Low-stock report.
- Customer report.
- Customer dues report.
- Supplier report.
- Supplier payable report.
- Expense report.
- Profit and loss.
- Cash flow.
- Payment method report.
- Online order report.
- Delivery report.

Support date filters, branch filters, export and print.

## 4.18 Employee Management

Features:

- Invite employee.
- Employee profile.
- Phone/email.
- Branch assignment.
- Role assignment.
- Employment status.
- Activity history.
- Login history.
- Disable access.
- Revoke sessions.

Predefined roles:

- Owner.
- Manager.
- Cashier.
- Inventory Staff.
- Accountant.
- Sales Staff.
- Delivery Staff.

Allow custom roles and granular permissions.

## 4.19 Roles and Permissions

Use permission-based access control.

Example:

| Module | Owner | Manager | Cashier | Inventory Staff |
|---|---|---|---|---|
| Dashboard | Full | Yes | Limited | Limited |
| POS | Full | Yes | Yes | Optional |
| Products | Full | Yes | View | Yes |
| Inventory | Full | Yes | Limited | Yes |
| Purchases | Full | Yes | No | Yes |
| Customers | Full | Yes | Yes | Limited |
| Finance | Full | Limited | No | No |
| Reports | Full | Yes | Limited | Limited |
| Employees | Full | Limited | No | No |
| Settings | Full | Limited | No | No |

This table is only an initial template.

Implement permissions as granular records, not hardcoded role-name checks.

Every sensitive backend operation must validate the employee's permission.

## 4.20 Notifications and Activity Logs

Notifications:

- Low stock.
- New online order.
- New customer payment.
- Customer due reminder.
- Supplier payment reminder.
- Subscription warning.
- Delivery updates.
- Employee activity alerts.

Activity logs:

- Product created/updated.
- Stock adjusted.
- Sale created.
- Sale cancelled.
- Purchase received.
- Payment collected.
- Expense added.
- Employee invited.
- Settings changed.

Store actor, timestamp, action, entity, tenant and relevant before/after metadata.

## 4.21 Business Settings

Settings should include:

- Business profile.
- Logo.
- Branches.
- Currency.
- Language.
- Timezone.
- Date format.
- Invoice numbering.
- Receipt settings.
- Tax configuration.
- Payment methods.
- Delivery settings.
- Storefront settings.
- Employee roles.
- Notification preferences.
- Security settings.
- Data export.
- Account settings.

---

# 5. Public Storefront — Dedicated Website for Every Shop

Every tenant should automatically receive a public-facing store.

Example:

```text
https://selim-electronics.devengine.com
```

This must be a genuine storefront, not an admin dashboard exposed publicly.

## 5.1 Storefront architecture

Build one shared storefront engine that renders tenant-specific content based on the resolved domain/slug.

Do not create separate frontend deployments for every tenant.

Each shop must have configurable:

- Logo.
- Store name.
- Description.
- Contact information.
- Banner.
- Theme.
- Brand colors.
- Categories.
- Featured products.
- Delivery settings.
- Payment settings.
- Store status.

## 5.2 Storefront Home

Sections:

- Header and logo.
- Search.
- Navigation.
- Hero banner.
- Featured categories.
- Featured products.
- Best sellers.
- New arrivals.
- Promotional products.
- Special offers.
- Store information.
- Footer.
- Contact information.

The shop owner must be able to control visibility and ordering of configurable sections.

## 5.3 Product Catalog

Features:

- Product listing.
- Category browsing.
- Brand filtering.
- Search.
- Sorting.
- Price filtering.
- Availability filtering.
- Product images.
- Product variants.
- Stock availability.
- Product details.

Only publishable products should appear publicly.

Do not expose internal purchase prices, supplier details or confidential inventory information.

## 5.4 Product Details

Display:

- Product name.
- Product images.
- Description.
- Price.
- Discount.
- Available variants.
- Availability.
- SKU only if configured for public display.
- Product specifications.
- Related products.
- Add to Cart.
- Buy Now.

## 5.5 Cart

Features:

- Add product.
- Remove product.
- Update quantity.
- Select variant.
- Validate stock.
- Calculate subtotal.
- Calculate discounts.
- Calculate delivery fees.
- Calculate final total.

Revalidate prices and stock on the server before order creation.

## 5.6 Checkout

Fields:

- Customer name.
- Phone.
- Email (optional where appropriate).
- Delivery address.
- District.
- Area.
- Delivery instructions.
- Payment method.

Support:

- Guest checkout.
- Registered customer checkout.
- Saved addresses.
- Order notes.

## 5.7 Customer Accounts

Customers should be able to:

- Register.
- Login.
- Manage profile.
- Manage addresses.
- View orders.
- Track orders.
- View order details.
- Request cancellation where permitted.
- Contact the shop.

Customer identity should be scoped carefully. A platform-wide identity may be reused across shops, but customer records, order visibility, consent and marketing preferences must remain correctly scoped to each merchant.

## 5.8 Online Payment

Integrate SSLCommerz as the initial online payment gateway.

Payment workflow:

1. Customer submits checkout.
2. Backend validates cart, price, stock and tenant.
3. Backend creates a pending order.
4. Backend creates an SSLCommerz payment session.
5. Customer completes payment.
6. SSLCommerz redirects/calls back.
7. Backend verifies payment server-side.
8. Backend updates payment state.
9. Backend confirms the order.
10. Inventory is committed/reserved according to the chosen stock policy.
11. Notifications are triggered.

Never trust the frontend redirect as proof of payment.

Use verified gateway callbacks, transaction validation and idempotency.

Keep cash-on-delivery and other merchant-configured payment methods separate from online gateway processing.

## 5.9 Order Tracking

Provide an order tracking page.

Show:

- Order number.
- Order date.
- Payment status.
- Current order status.
- Delivery information.
- Order timeline.

Customers must only be able to access orders they are authorized to view.

## 5.10 Storefront SEO

Implement:

- Tenant-specific page titles.
- Meta descriptions.
- Canonical URLs.
- Product metadata.
- Open Graph tags.
- Sitemap generation.
- Robots configuration.
- Structured data where appropriate.
- Fast image delivery.
- Responsive layout.

Do not expose unpublished products or private shop data through search engines.

---

# 6. Customer Mobile Application

The Flutter customer app should consume the same backend APIs as the public storefront.

It must support the multi-tenant model.

Two possible modes:

**Mode A: Merchant-specific app**

A customer shops with one specific merchant.

**Mode B: DevEngine marketplace app**

Customers discover multiple merchants and switch between their stores.

The first release should prioritize merchant-specific storefront experiences and shared API infrastructure. Marketplace discovery can be added as a separate product capability later.

Customer app modules:

1. Splash.
2. Onboarding.
3. Authentication.
4. Home.
5. Store selection or merchant context.
6. Categories.
7. Search.
8. Product listing.
9. Product details.
10. Wishlist.
11. Cart.
12. Checkout.
13. Delivery addresses.
14. SSLCommerz payment.
15. Order confirmation.
16. Order history.
17. Order tracking.
18. Account.
19. Support.
20. Notifications.
21. Settings.

The Flutter application must never directly access privileged tenant data.

All business-critical operations must use authenticated backend APIs.

---

# 7. Authentication and Access Control

Use a consistent identity and authorization model.

Authentication options must be selected deliberately rather than mixing providers without a clear account-linking strategy.

Recommended initial direction:

- Supabase Auth for user authentication.
- PostgreSQL for business data.
- Tenant membership tables for business access.
- Role/permission checks in the backend.
- Optional additional identity providers when needed.

The system must distinguish:

1. Platform Super Admin.
2. Platform support staff.
3. Business owner.
4. Business administrator.
5. Shop employee.
6. Shop customer.

A person may belong to more than one tenant.

Use membership records to determine which tenant and role they can access.

## 7.1 Security requirements

- Secure password handling through the selected authentication provider.
- Email/phone verification as configured.
- Password reset.
- Session management.
- Session revocation.
- Rate limiting.
- Login attempt protection.
- Optional MFA for platform administrators.
- Permission validation.
- Tenant isolation.
- Audit logging.
- Secure file access.
- Server-side payment verification.

Never use a frontend-supplied tenant ID as the only authorization check.

---

# 8. Technical Architecture

## 8.1 Recommended stack

### Frontend

- Web Admin: React / Next.js or the existing selected web framework.
- Public Storefront: Next.js or a compatible shared web application.
- Mobile App: Flutter.
- UI: Shared design tokens and consistent component system.

### Backend and infrastructure

- Cloudflare Workers: API and backend application services.
- Cloudflare Pages or Workers Static Assets: frontend delivery as appropriate.
- Cloudflare R2: file and object storage.
- Cloudflare Images: product and storefront image optimization.
- Cloudflare DNS/CDN/WAF: domain, caching and security.
- Cloudflare Queues: background processing where needed.
- Cloudflare Hyperdrive: efficient PostgreSQL connectivity where appropriate.
- Supabase PostgreSQL: primary relational business database.
- Supabase Auth: initial authentication provider.
- Supabase Realtime: only where realtime functionality is genuinely needed.

Do not assume Cloudflare D1 is the primary database. For this POS platform, PostgreSQL is the preferred core database because of relational transactions, concurrent business operations and accounting requirements.

## 8.2 Backend architecture

Organize backend functionality into logical modules:

```text
API
│
├── Authentication
├── Tenant Resolution
├── Authorization
├── Platform Administration
├── Business Management
├── Subscription Management
├── Billing
├── Products
├── Categories
├── Inventory
├── POS
├── Sales
├── Purchases
├── Suppliers
├── Customers
├── Payments
├── Finance
├── Employees
├── Branches
├── Online Orders
├── Storefront
├── Delivery
├── Notifications
├── Reports
├── File Management
└── Audit Logs
```

Use clear service boundaries and shared validation.

Do not put all business logic into frontend components.

## 8.3 API versioning

Use versioned APIs.

Example:

```text
/api/v1/auth
/api/v1/platform
/api/v1/tenants
/api/v1/products
/api/v1/inventory
/api/v1/pos
/api/v1/sales
/api/v1/purchases
/api/v1/customers
/api/v1/suppliers
/api/v1/orders
/api/v1/payments
/api/v1/reports
/api/v1/storefront
```

Public storefront APIs must resolve tenant context safely.

Private business APIs must validate authenticated membership and permissions.

Platform APIs must require platform-level authorization.

## 8.4 Background processing

Use asynchronous jobs for:

- Email notifications.
- Order notifications.
- Invoice generation.
- Report exports.
- Image processing.
- Subscription reminders.
- Payment reconciliation.
- Scheduled reports.
- Data exports.
- Cleanup tasks.

Jobs must be retryable and idempotent.

Do not perform long-running tasks inside a normal user-facing request.

---

# 9. Database Architecture

Design the PostgreSQL schema before implementing the business modules.

All tenant-owned records must have a tenant identifier.

## 9.1 Core platform tables

```text
platform_admins
platform_roles
platform_permissions
platform_settings
platform_audit_logs
platform_announcements
support_tickets
support_messages
```

## 9.2 Tenant tables

```text
tenants
tenant_settings
tenant_domains
tenant_memberships
tenant_invitations
tenant_onboarding
tenant_audit_logs
```

## 9.3 Subscription tables

```text
subscription_plans
plan_features
plan_limits
tenant_subscriptions
subscription_items
subscription_invoices
subscription_payments
subscription_events
promotional_coupons
```

## 9.4 User and permission tables

```text
users
roles
permissions
role_permissions
user_roles
employee_profiles
```

Tenant-specific roles and assignments must be scoped appropriately.

## 9.5 Business tables

```text
branches
business_settings
business_sequences
business_tax_settings
payment_methods
delivery_zones
```

## 9.6 Product tables

```text
products
product_images
product_variants
product_attributes
product_attribute_values
categories
brands
units
product_prices
```

## 9.7 Inventory tables

```text
inventory
inventory_movements
stock_adjustments
stock_transfers
stock_transfer_items
stock_reservations
stock_counts
```

## 9.8 Supplier and purchasing tables

```text
suppliers
purchases
purchase_items
purchase_payments
supplier_returns
supplier_return_items
```

## 9.9 Customer and sales tables

```text
customers
customer_addresses
sales
sale_items
sale_payments
sale_returns
sale_return_items
customer_collections
```

## 9.10 Online commerce tables

```text
storefront_settings
storefront_sections
storefront_banners
carts
cart_items
orders
order_items
order_status_history
order_addresses
delivery_assignments
delivery_events
```

## 9.11 Finance tables

```text
expenses
expense_categories
financial_accounts
financial_transactions
journal_entries
journal_entry_lines
accounting_periods
```

A proper double-entry accounting model should be introduced with clearly defined posting rules. Do not build financial reports by simply adding unrelated transaction amounts.

## 9.12 Notifications and files

```text
notifications
notification_preferences
notification_logs
file_objects
file_access_logs
```

## 9.13 Database rules

- Use UUID primary keys.
- Use foreign keys.
- Use appropriate indexes.
- Use database constraints.
- Use transactions for financial and inventory operations.
- Use decimal/numeric types for monetary values.
- Never use floating-point values for money.
- Store timestamps consistently in UTC.
- Display local dates and times using tenant settings.
- Preserve historical transaction snapshots.
- Use soft deletion where business history must be retained.
- Use explicit archival and retention policies.

## 9.14 Tenant isolation

Implement PostgreSQL Row Level Security (RLS) for tenant-owned tables.

Important:

- Validate tenant membership.
- Validate tenant context.
- Do not trust client-supplied tenant IDs.
- Ensure policies cover SELECT, INSERT, UPDATE and DELETE.
- Ensure background jobs have explicitly scoped service access.
- Prevent service-role credentials from reaching browsers or mobile apps.
- Test cross-tenant access attempts.
- Keep platform administration in a separate privileged authorization path.

RLS is a defense-in-depth layer, not a substitute for secure backend authorization.

---

# 10. Financial and Inventory Integrity Rules

These rules are mandatory.

## 10.1 Sales

A sale must preserve:

- Original product name.
- Original SKU.
- Original quantity.
- Original unit price.
- Original discount.
- Original tax.
- Historical cost basis where available.
- Payment records.
- Employee.
- Branch.
- Timestamp.

Changing a product later must not change an old invoice.

## 10.2 Purchases

A purchase must preserve its actual unit cost.

Receiving a purchase must update stock through inventory movements.

Supplier payments must be separate records.

## 10.3 Customer dues

A partially paid sale must maintain:

- Total sale amount.
- Amount paid.
- Outstanding amount.
- Payment history.

## 10.4 Supplier payables

A purchase must maintain:

- Total purchase amount.
- Amount paid.
- Outstanding amount.
- Payment history.

## 10.5 Inventory

All inventory changes must be traceable.

Use atomic transactions to prevent negative or inconsistent stock when multiple cashiers sell the same product simultaneously.

Support configurable stock policies for:

- Negative stock.
- Stock reservation.
- Backorders.
- Branch-level availability.

## 10.6 Payment processing

Payment status must be independent of order status.

Example payment statuses:

- Pending.
- Authorized.
- Paid.
- Failed.
- Cancelled.
- Partially Refunded.
- Refunded.

Do not mark an order paid solely because the browser returned to a success URL.

---

# 11. Offline POS Strategy

Reliable POS operation is important for businesses with intermittent internet.

Plan an offline-capable POS experience.

Initial offline capabilities:

- Cache permitted product catalog data.
- Cache branch-specific inventory snapshots.
- Maintain an offline cart.
- Queue permitted offline sales.
- Print locally where device/browser support permits.
- Show clear offline status.
- Sync when connectivity returns.

Important design rules:

- Each offline sale must receive a globally unique identifier.
- Synchronization must be idempotent.
- Conflicting stock updates must be handled explicitly.
- The server must reconcile inventory after synchronization.
- Offline payments must not be treated as verified online gateway payments.
- Offline actions must retain employee and device information.
- Show sync status and failed-sync details.
- Do not silently discard offline transactions.

Full offline inventory and accounting synchronization is a separate advanced capability. Implement it incrementally rather than promising complete offline parity in the MVP.

---

# 12. Bangladesh-Specific Requirements

The product must be designed for Bangladesh from the beginning.

## 12.1 Localization

- BDT currency.
- ৳ currency symbol.
- Bangladesh phone number formats.
- Bangla language.
- English language.
- Asia/Dhaka timezone.
- Local address fields.
- District and area selection.
- Bangla/English invoice printing.
- Bangla-friendly product search where practical.

## 12.2 Payment methods

Support merchant-configurable:

- Cash.
- Bank transfer.
- Card.
- bKash.
- Nagad.
- Rocket.
- SSLCommerz online payments.
- Cash on delivery.

Do not assume every payment method has an available API integration.

Each gateway or wallet integration must be implemented using its official merchant documentation, credentials, callbacks and reconciliation rules.

## 12.3 VAT and tax

Create configurable tax settings.

Requirements:

- Tax-inclusive or tax-exclusive pricing.
- Product-level tax configuration.
- Invoice tax breakdown.
- Business-level tax settings.
- Tax reports.
- Configurable invoice fields.

Before launch, validate applicable NBR requirements, VAT registration obligations, invoicing rules and any required fiscal-device/electronic fiscal reporting integrations with qualified local expertise and official documentation.

Do not hardcode assumptions about tax rates or legal compliance.

## 12.4 Hardware

Plan compatibility with:

- Barcode scanners.
- Thermal receipt printers.
- Cash drawers.
- Standard keyboards.
- Desktop computers.
- Tablets.
- Mobile devices.

Hardware compatibility must be tested against actual device models and operating systems.

## 12.5 Retail-specific capabilities

Support:

- Retail price.
- Wholesale price.
- Dealer price.
- Multiple units.
- Unit conversions.
- Product variants.
- Serial numbers.
- IMEI tracking where appropriate.
- Warranty tracking.
- Batch and expiry tracking for relevant business types.
- Customer credit.
- Supplier credit.
- Branch transfers.

Do not force every tenant to enable every industry-specific module.

Use business-type configuration and optional features.

---

# 13. Flexible Industry Architecture

DevEngine POS should support multiple industries without creating completely separate applications.

Initial business categories:

- Electronics.
- Grocery.
- Supermarket.
- Pharmacy.
- Fashion and apparel.
- Cosmetics.
- Hardware.
- Furniture.
- Wholesale and distribution.
- General retail.
- Restaurant/cafe (future dedicated workflow).

Use configurable capabilities.

Examples:

**Electronics:**

- Serial number.
- IMEI.
- Warranty.
- Model.
- Brand.
- Variant.
- Supplier/dealer.
- Wholesale pricing.

**Pharmacy:**

- Batch.
- Expiry date.
- Manufacturer.
- Prescription-related workflow where legally appropriate.
- Stock alerts.

**Fashion:**

- Size.
- Color.
- Style.
- Variant-specific stock.

**Grocery:**

- Weight-based products.
- Multiple units.
- Expiry tracking.
- Bulk pricing.

**Wholesale:**

- Dealer pricing.
- Bulk discounts.
- Credit limits.
- Customer-specific pricing.

Build a configurable product attribute system rather than hardcoding every industry into the products table.

---

# 14. Subscription Enforcement and Feature Entitlements

Subscription rules must be centralized.

Examples of configurable limits:

- Maximum branches.
- Maximum employees.
- Maximum products.
- Monthly orders.
- Monthly sales transactions.
- Storage capacity.
- Custom domains.
- Advanced reports.
- API access.
- Offline capabilities.

Every feature should be controlled through a plan entitlement system.

Do not duplicate subscription checks across random frontend components.

The backend must enforce limits.

The owner should see:

- Current plan.
- Used limits.
- Remaining limits.
- Renewal date.
- Upgrade options.
- Billing history.

If a tenant exceeds a limit, show a helpful explanation and upgrade path rather than an unexplained error.

---

# 15. Security, Reliability and Compliance

Security must be a foundational requirement.

Implement:

- Tenant isolation.
- PostgreSQL RLS.
- Backend authorization.
- Input validation.
- Rate limiting.
- Secure file uploads.
- Signed file access where needed.
- WAF protection.
- HTTPS.
- Secure secrets management.
- Audit logs.
- Database backups.
- Restore testing.
- Payment callback verification.
- Webhook signature/validation checks where supported.
- Idempotent payment processing.
- Error monitoring.
- Suspicious activity detection.

## 15.1 Data ownership and export

Each business must be able to export its business data.

Provide exports for:

- Products.
- Customers.
- Suppliers.
- Sales.
- Purchases.
- Inventory.
- Payments.
- Expenses.
- Financial reports.

Data export must respect authorization and tenant scope.

Provide a documented account closure and data retention process.

Never use subscription suspension as a reason to silently delete business records.

## 15.2 Backups and recovery

Define:

- Automated database backups.
- Point-in-time recovery where available.
- File backup strategy.
- Retention periods.
- Restore procedures.
- Recovery objectives.
- Periodic restoration tests.

Do not claim backups are reliable until restoration has been tested.

## 15.3 Observability

Monitor:

- API latency.
- Error rates.
- Database performance.
- Failed background jobs.
- Payment failures.
- Queue delays.
- Authentication failures.
- Storage usage.
- Tenant-level resource consumption.

Create platform alerts for critical failures.

---

# 16. UI/UX Design System

Maintain a premium, clean, professional and highly usable interface.

The interface should be suitable for daily business operations.

Design principles:

- Minimal visual clutter.
- Clear hierarchy.
- Consistent spacing.
- Fast navigation.
- Responsive layouts.
- Accessible contrast.
- Clear status indicators.
- Consistent forms.
- Reusable tables.
- Reusable filters.
- Predictable modal behavior.
- Helpful empty states.
- Clear loading states.
- Error recovery.
- Keyboard-friendly POS workflows.

Use a consistent design system across:

1. Super Admin.
2. Shop Admin.
3. Public Storefront.
4. Customer Mobile App.

The public storefront can have merchant-specific branding, but the underlying design system and functionality should remain consistent.

---

# 17. Recommended Navigation

## 17.1 Super Admin navigation

```text
Overview
Businesses
Subscriptions
Plans & Pricing
Payments
Platform Users
Support Center
Announcements
Reports & Analytics
Audit Logs
Platform Settings
```

## 17.2 Shop Admin navigation

```text
Dashboard
POS
Sales
Products
Categories & Brands
Inventory
Purchases
Suppliers
Supplier Payables
Customers
Customer Dues
Online Orders
Delivery
Expenses
Finance
Reports
Employees & Permissions
Notifications
Storefront
Settings
Subscription & Billing
```

Navigation must be permission-aware and plan-aware.

## 17.3 Public storefront navigation

```text
Home
Categories
Products
Search
Wishlist
Cart
My Orders
My Account
Contact
```

The actual navigation may vary by merchant configuration and screen size.

---

# 18. Development Phases

Implement the platform in controlled phases.

Do not build all modules simultaneously without establishing the underlying architecture.

## Phase 0 — Product and Technical Foundation

Deliverables:

- Final requirements specification.
- System architecture.
- Multi-tenant model.
- Database ERD.
- Authentication strategy.
- Permission model.
- Subscription entitlement model.
- URL/domain resolution design.
- API conventions.
- Design system.
- Development environments.
- CI/CD foundation.

Acceptance criteria:

- A tenant can be created.
- A user can be associated with a tenant.
- Tenant context resolves correctly.
- Cross-tenant access is denied.
- Platform and tenant roles are separated.

## Phase 1 — Platform Foundation

Deliverables:

- Authentication.
- User profiles.
- Tenant registration.
- Business onboarding.
- Tenant slug generation.
- Business settings.
- Branch creation.
- Employee membership.
- Roles and permissions.
- Basic Super Admin dashboard.
- Tenant management.

Acceptance criteria:

- Multiple businesses can register.
- Each receives its own workspace.
- Owners can manage their business.
- Platform admins can manage tenant status.
- Users cannot access unauthorized tenants.

## Phase 2 — Core POS and Inventory

Deliverables:

- Product management.
- Categories.
- Brands.
- Units.
- Product variants.
- Inventory.
- Stock movements.
- POS.
- Sales.
- Receipts.
- Customers.
- Customer dues.

Acceptance criteria:

- A tenant can add products.
- A cashier can make a sale.
- Stock updates correctly.
- Historical sale values remain unchanged.
- Customer partial payments work.
- Branch-level stock is maintained.

## Phase 3 — Procurement and Finance

Deliverables:

- Suppliers.
- Purchases.
- Purchase receiving.
- Supplier payables.
- Supplier payments.
- Expenses.
- Financial transactions.
- Financial reports.
- Audit logs.

Acceptance criteria:

- Purchases update stock correctly.
- Supplier balances are accurate.
- Payments reconcile with source transactions.
- Financial summaries are consistent.
- Every sensitive operation is attributable to an employee.

## Phase 4 — E-Commerce and Public Storefront

Deliverables:

- Tenant storefront resolution.
- Public shop website.
- Product catalog.
- Search and filters.
- Cart.
- Checkout.
- Customer accounts.
- Online orders.
- Order management.
- SSLCommerz integration.
- Delivery configuration.
- Order tracking.

Acceptance criteria:

- Each tenant has a working dedicated URL.
- Each storefront displays only its tenant's public information.
- Orders are linked to the correct tenant.
- Payment is verified server-side.
- Inventory is handled consistently.
- Customers cannot access other customers' private orders.

## Phase 5 — Super Admin and SaaS Billing

Deliverables:

- Subscription plans.
- Feature entitlements.
- Subscription lifecycle.
- Trial management.
- Subscription payments.
- Invoices.
- Payment reconciliation.
- Tenant suspension/reactivation.
- Platform support.
- Platform analytics.
- Announcements.
- Platform audit logs.

Acceptance criteria:

- Super Admin can create plans.
- Tenants can subscribe.
- Plan entitlements are enforced on the backend.
- Billing history is retained.
- Expired subscriptions follow configured rules.
- Business data remains protected.

## Phase 6 — Advanced Business Features

Deliverables:

- Multi-branch transfers.
- Advanced reporting.
- Serial/IMEI tracking.
- Warranty management.
- Batch and expiry management.
- Wholesale pricing.
- Customer-specific pricing.
- Advanced permissions.
- Custom domains.
- Advanced delivery integrations.
- Import/export tools.

Implement industry-specific features as optional capabilities.

## Phase 7 — Flutter Customer App

Deliverables:

- Flutter architecture.
- Authentication.
- Merchant/store context.
- Product discovery.
- Search.
- Product details.
- Wishlist.
- Cart.
- Checkout.
- SSLCommerz.
- Orders.
- Tracking.
- Customer profile.
- Notifications.

Acceptance criteria:

- App uses the same backend business logic.
- Tenant context is preserved.
- Payment verification is server-side.
- Orders appear correctly in the merchant admin panel.

## Phase 8 — Offline POS and Advanced Scale

Deliverables:

- Offline product cache.
- Offline cart.
- Offline sales queue.
- Synchronization engine.
- Conflict resolution.
- Device management.
- Advanced observability.
- Performance optimization.
- Disaster recovery tests.
- Advanced API/integration capabilities.

Offline capabilities must be tested under realistic connectivity failures.

## Phase 9 — Launch Readiness

Deliverables:

- Security review.
- Tenant isolation testing.
- Payment testing.
- Backup restoration testing.
- Load testing.
- UX testing.
- Mobile testing.
- Browser compatibility testing.
- Documentation.
- Support workflow.
- Production deployment.
- Monitoring and alerting.

---

# 19. Testing Strategy

Testing must cover both individual modules and the entire SaaS platform.

## 19.1 Multi-tenant tests

Create at least three test tenants.

Verify:

- Tenant A cannot access Tenant B's products.
- Tenant A cannot access Tenant B's customers.
- Tenant A cannot access Tenant B's invoices.
- Tenant A cannot access Tenant B's financial records.
- Tenant A cannot access Tenant B's employees.
- Tenant A cannot access Tenant B's private files.
- Tenant A's storefront cannot expose Tenant B's products.

Test using direct API calls, not only frontend navigation.

## 19.2 Permission tests

Verify that:

- Cashiers cannot access finance unless authorized.
- Inventory staff cannot access platform administration.
- Shop managers cannot modify platform plans.
- Platform support staff cannot silently impersonate owners.
- Only authorized platform administrators can manage subscriptions.

## 19.3 Financial tests

Verify:

- Partial payment.
- Full payment.
- Split payment.
- Customer dues.
- Supplier payables.
- Refund.
- Return.
- Discounts.
- Taxes.
- Payment reconciliation.
- Duplicate callback prevention.
- Historical transaction preservation.

## 19.4 Inventory tests

Verify:

- Concurrent sales.
- Purchase receiving.
- Customer returns.
- Supplier returns.
- Stock transfers.
- Stock adjustments.
- Negative stock policy.
- Offline synchronization.
- Duplicate sync prevention.

## 19.5 E-commerce tests

Verify:

- Tenant URL resolution.
- Product visibility.
- Cart validation.
- Price validation.
- Checkout.
- SSLCommerz callbacks.
- Order status.
- Delivery status.
- Customer access control.

---

# 20. Important Implementation Rules for the Development Agent

Follow these instructions throughout development.

1. Build this as a true multi-tenant SaaS platform from the beginning.
2. Never assume the platform will serve only Selim Electronics.
3. Selim Electronics may be the first tenant and an internal pilot business.
4. Do not hardcode Selim Electronics as the default business.
5. Every tenant-owned record must have a reliable tenant relationship.
6. Enforce tenant isolation at the database and backend levels.
7. Keep platform administration separate from tenant administration.
8. Keep subscription payments separate from shop customer payments.
9. Keep customer dues separate from supplier payables.
10. Preserve historical sales and purchase values.
11. Use proper inventory movement records.
12. Use database transactions for important financial and stock operations.
13. Use a centralized permissions system.
14. Use a centralized plan-entitlement system.
15. Do not hardcode subscription limits into individual pages.
16. Make business modules configurable.
17. Use reusable components and services.
18. Avoid duplicate business logic between web and Flutter.
19. All important business logic must be enforced by the backend.
20. Use versioned APIs.
21. Use secure payment verification.
22. Make background tasks retryable and idempotent.
23. Build proper loading, empty, success and error states.
24. Do not use fake statistics in production dashboards.
25. Do not create non-functional buttons or placeholder actions that appear complete.
26. Preserve existing working functionality when modifying modules.
27. Use database migrations for schema changes.
28. Write automated tests for critical business rules.
29. Document environment variables and deployment configuration.
30. Never expose service-role keys, gateway secrets or private credentials in frontend/mobile code.

---

# 21. Required Development Documentation

Maintain these documents inside the project:

```text
/docs
  ├── PRODUCT_REQUIREMENTS.md
  ├── SYSTEM_ARCHITECTURE.md
  ├── MULTI_TENANT_ARCHITECTURE.md
  ├── DATABASE_SCHEMA.md
  ├── DATABASE_ERD.md
  ├── AUTHENTICATION_AND_AUTHORIZATION.md
  ├── PERMISSIONS_MATRIX.md
  ├── SUBSCRIPTION_AND_BILLING.md
  ├── API_DOCUMENTATION.md
  ├── POS_WORKFLOWS.md
  ├── INVENTORY_WORKFLOWS.md
  ├── FINANCIAL_RULES.md
  ├── STOREFRONT_ARCHITECTURE.md
  ├── PAYMENT_INTEGRATION.md
  ├── OFFLINE_SYNC.md
  ├── SECURITY.md
  ├── BACKUP_AND_RECOVERY.md
  ├── TESTING_STRATEGY.md
  ├── DEPLOYMENT_GUIDE.md
  └── DEVELOPMENT_ROADMAP.md
```

Update documentation whenever important architecture or business rules change.

---

# 22. Final Definition of Done

DevEngine POS will be considered ready for its first production release when:

- Multiple independent businesses can register.
- Each business gets its own isolated workspace.
- Each business can manage its own branches and employees.
- Each business can operate POS sales.
- Each business can manage products and inventory.
- Each business can manage suppliers and purchases.
- Each business can manage customers and dues.
- Each business can manage expenses and financial records.
- Each business can manage online orders.
- Each business receives a dedicated public storefront URL.
- Customers can browse and order from those storefronts.
- SSLCommerz payments are verified securely.
- The Super Admin can manage tenants and subscriptions.
- Subscription entitlements are enforced.
- Business permissions work correctly.
- Tenant isolation passes security tests.
- Data exports work.
- Backups and recovery have been tested.
- Critical workflows have automated tests.
- Production monitoring and error reporting are active.

---

# 23. First Instruction to the Development Agent

Before writing large amounts of code, inspect the existing repository and report:

1. Current project structure.
2. Existing frontend applications.
3. Existing backend services.
4. Existing database schema.
5. Existing authentication setup.
6. Existing integrations.
7. Existing reusable components.
8. Existing deployment configuration.
9. Existing completed modules.
10. Missing modules and technical risks.

Then compare the existing implementation with this specification.

Create a gap analysis and a phased execution plan.

**Do not rewrite the entire project unnecessarily.** Preserve working code, reuse existing components, and migrate incrementally.

Before implementing Phase 1, produce:

- Final system architecture.
- Multi-tenant database ERD.
- Database migration plan.
- Tenant isolation strategy.
- Authentication and authorization flow.
- Platform versus tenant permission matrix.
- Subscription and feature entitlement design.
- API endpoint structure.
- URL/domain resolution design.

Present these architecture decisions for review before proceeding to the main implementation.

---

# Final Product Direction

DevEngine POS is not intended to be merely a billing application.

It should become a complete, flexible business management ecosystem where independent businesses can operate their physical shops and online stores from one connected platform.

The Super Admin controls the SaaS platform.

Each business owner controls their own business.

Each business has its own private admin workspace and public storefront.

Customers shop through those storefronts or supported mobile experiences.

All business operations share one secure, scalable backend with strict tenant isolation.

**Build the platform as a reusable SaaS product first. Use Selim Electronics as the first real-world tenant and testing environment—not as the foundation's only business.**