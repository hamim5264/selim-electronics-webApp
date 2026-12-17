// What an owner of DevEngine may do with each table in the database manager (ADR-012). The database itself refuses to
// change history (ledgers) and to leave a row pointing at nothing; this file adds what it can't know.

export type Act = "add" | "edit" | "delete";
export type Rule = {
  /** what is possible at all; left out: everything the database allows */
  only?: Act[];
  /** shown when something isn't possible */
  why?: string;
  /** shown before a change that is possible */
  warning?: string;
  /** the only columns that may be changed */
  edit?: string[];
  /** the page in Super Admin that does this properly */
  screen?: string;
};

export const HISTORY = "This is history: it is only ever added to, so the books can be trusted. Correct it with a new entry in the app, such as a return, a payment or an adjustment.";
const BOOKS = "This is part of the books (money, VAT). Use the app to void, return or correct it, so the totals, the stock and the papers stay right.";
const COUNTED = "The system works this out from its history. A value typed here would be wrong, and the nightly check would report it.";
const SIGN_IN = "These are sign-ins. Deleting a row signs that device out.";

const RULES: Record<string, Rule> = {
  // money and papers
  ...each(["sales", "sale_lines", "order_lines", "register_sessions", "expenses", "salary_advances", "payroll_runs", "payroll_lines", "payment_sessions", "promotion_redemptions", "shipments", "po_lines", "transfer_lines", "stock_count_lines", "disputes"], { only: [], why: BOOKS }),
  ...each(["platform_invoices", "payment_attempts", "coupon_redemptions", "subscriptions"], { only: [], why: BOOKS, screen: "/billing" }),
  ...each(["stock_levels", "batches", "serials", "customer_balances", "supplier_balances", "gift_cards", "doc_sequences", "platform_counters", "tenant_usage", "shop_activity", "store_status", "risk_phone_stats", "platform_database_days"], { only: [], why: COUNTED }),
  ...each(["quotation_lines", "challan_lines", "account_methods"], { only: [], why: BOOKS }),
  money_accounts: { only: ["edit"], edit: ["name", "digits"], why: "An account's balance is worked out from its opening balance and every payment since. Change them in the shop, under Accounts." },
  quotations: { only: ["edit"], edit: ["name", "phone", "address", "terms", "note"], why: "A quotation's lines, prices and status belong together. Change them in the shop." },
  challans: { only: ["edit"], edit: ["name", "phone", "address", "vehicle", "driver", "driver_phone", "note"], why: "What went out on a challan counts for the next one. Cancel it in the shop." },
  staff_targets: { only: [], why: "Targets and commission are part of somebody's pay. Change them in the shop, under Staff." },
  ...each(["kisti_plans", "kisti_dues"], { only: [], why: "The khata and the kisti plan are kept in step by the app. Change the plan there." }),
  service_jobs: { only: ["edit"], edit: ["device", "problem", "condition", "accessories", "promised_on"], why: "A job's state, parts and bill move stock and money. Use the shop's Service desk." },
  service_job_parts: { only: [], why: BOOKS },
  service_job_photos: { only: ["delete"], why: "Photos are added in the shop's Service desk." },
  // who may do what
  platform_users: { only: [], why: "Your team's roles and sign-in are changed under Team, which also ends their sessions.", screen: "/team" },
  platform_invites: { only: [], why: "Invitations are sent and taken back under Team.", screen: "/team" },
  support_sessions: { only: [], why: "A shop's permission for support can't be written by hand.", screen: "/support" },
  approvals: { only: [], why: "A manager's approval can't be written by hand." },
  shop_deletions: { only: [], why: "Deleting a shop is planned on the shop's page, with a waiting time.", screen: "/shops" },
  shop_exports: { only: [], why: "These files are made and removed by themselves.", screen: "/shops" },
  platform_settings: { only: [], why: "Use Settings: one wrong character here would stop Super Admin.", screen: "/settings" },
  couriers: { only: [], why: "Use Couriers, which checks the setup and keeps the old versions.", screen: "/couriers" },
  plans: { only: [], why: "Use Plans, which keeps the old versions for shops that bought them.", screen: "/plans" },
  ...each(["auth_sessions", "platform_sessions"], { only: ["delete"], why: SIGN_IN }),
  ...each(["otp_codes", "idempotency_keys", "platform_problems", "export_jobs", "import_jobs", "webhook_events", "courier_words", "store_visits", "application_files", "push_tokens", "notice_reads"], { only: ["delete"], why: "The system writes these rows by itself. You can remove one." }),
  // possible, with care
  tenants: { only: ["edit"], edit: ["name_en", "name_bn", "owner_name", "owner_phone", "district", "vertical", "default_lang"], why: "Plan, status and dates are changed on the shop's page, which also does the billing. Shops start with an application and end with a planned deletion.", screen: "/shops" },
  users: { only: ["edit", "delete"], edit: ["name", "email", "phone", "status"], why: "Accounts are made by signing up.", warning: "People sign in with this phone number or email." },
  tenant_members: { only: ["edit"], edit: ["role_id", "branch_ids", "status"], why: "Staff join by invitation.", warning: "This decides what a person may do in the shop." },
  orders: { only: ["edit"], edit: ["name", "phone", "division", "district", "upazila", "area", "line", "notes", "tags"], why: "An order's status, lines and money move stock and the books. Use the shop's Orders for them.", warning: "A parcel that is booked already keeps its old address at the courier." },
  products: { warning: "Stock isn't changed here. Switching the way a product is tracked can make its stock wrong." },
  roles: { warning: "Everybody with this role can do more or less at once." },
  tenant_settings: { only: ["edit"], why: "A shop has exactly one row for each part of its settings.", warning: "The shop's screens read this directly. Change only what you understand." },
  storefronts: { only: ["edit"], why: "A shop has one website.", warning: "Visitors see a change of \"published\" at once." },
  tenant_addons: { warning: "This changes what the shop can use, but no bill is made. Use the shop's page for a normal sale.", screen: "/shops" },
  tenant_overrides: { warning: "This changes what the shop can use. The shop's page does the same and asks for a reason.", screen: "/shops" },
  addons: { warning: "Shops see the price at once. The Add-ons page does the same with checks.", screen: "/addons" },
  purchase_orders: { only: ["edit"], edit: ["note", "expected_at"], why: BOOKS },
  transfers: { only: ["edit"], edit: ["note"], why: BOOKS },
  stock_counts: { only: ["edit"], edit: ["scope_label"], why: BOOKS },
  payment_gateways: { only: ["delete"], why: "The shop's owner connects the gateway. Deleting the row disconnects it." },
  courier_accounts: { only: ["delete"], why: "The shop's owner connects the courier. Deleting the row disconnects it." },
  domains: { only: ["delete"], why: "A domain is added by the shop and checked by the server. Deleting the row takes it off the website." },
  messages: { only: ["delete"], why: "Messages are written by the app and may have used SMS credit." },
  platform_messages: { only: ["delete"], why: "Messages are written by the app." },
  held_sales: { only: ["delete"], why: "A held sale belongs to the till that made it." },
  product_units: { warning: "Tills use these at once. A wrong number of pieces makes stock and prices wrong." },
  files: { only: [], why: "The picture itself is on the disk. Remove it from the product or page in the shop; the server then cleans up." },
  sms_senders: { only: ["edit"], why: "A shop asks for a sender name itself.", screen: "/settings/sms" },
  shop_applications: { only: ["edit"], edit: ["business_name", "owner_name", "phone", "email", "district", "address"], why: "Approve or reject it under Applications, which also makes the shop.", screen: "/applications" },
  data_imports: { only: [], why: "An import is started and taken back in the shop, under Bring your old data." },
  data_import_rows: { only: [], why: "The system writes these rows by itself: they say what an import changed." },
  api_keys: { only: [], why: "A shop makes and switches off its keys itself, in Settings." },
  webhook_endpoints: { only: ["delete"], why: "The shop's owner adds these addresses. Deleting the row stops what is sent there." },
  webhook_deliveries: { only: ["delete"], why: "The system writes these rows by itself. You can remove one." },
  share_links: { only: ["delete"], why: "A link is made in the shop. Deleting the row stops it from working." },
  // online growth
  store_growth_settings: { only: ["edit"], why: "A shop has one row of these settings.", warning: "The shop's website reads this directly. Change only what you understand." },
  shop_whatsapp_accounts: { only: ["delete"], why: "The shop's owner connects WhatsApp. Deleting the row disconnects it." },
  wallet_payments: { only: [], why: "Money a buyer sent is confirmed or refused in the shop's Orders, which also changes the order." },
  sms_campaigns: { only: [], why: "A campaign is stopped in the shop, so its list and its messages stay in step." },
  ...each(["store_checkout_drafts", "store_tracking_events", "courier_histories"], { only: ["delete"], why: "The system writes these rows by itself." }),
  ...each(["order_notices", "sms_campaign_people"], { only: [], why: "The system writes these rows, so nobody gets the same message twice." }),
};
function each(tables: string[], rule: Rule): Record<string, Rule> {
  return Object.fromEntries(tables.map((t) => [t, rule]));
}
export const ruleOf = (table: string): Rule => RULES[table] ?? {};
/** For the test that every name here is a table. */
export const ruledTables = Object.keys(RULES);

/** Never shown at all: other companies' keys, and the list of changes to the database itself. */
export const CLOSED = new Set(["tenant_secrets", "_prisma_migrations"]);

/** Columns that hold a secret, in any table. The same words as in shop-data.ts, and links that let somebody in. */
const SECRET = /(^|_)(hash|token|tokens|secret|secrets|password|enc|otp|pin|credentials)(_|$)/;
export const isSecret = (table: string, column: string): boolean => SECRET.test(column) || (table === "platform_messages" && column === "link") || (table === "idempotency_keys" && column === "response_body");

/** What somebody did in the log says which columns changed. The values only when they can't be about a person. */
export const PLAIN_KINDS = new Set(["number", "money", "bool", "date", "time"]);

const GROUPS: [string, RegExp][] = [
  ["People and sign-in", /^(users|auth_sessions|otp_codes|platform_(users|sessions|invites)|tenant_members|invitations|devices|roles|approvals|push_tokens)$/],
  ["Billing of shops", /^(subscriptions|subscription_events|platform_(invoices|payments|coupons)|payment_attempts|billing_credit_ledger|coupon_redemptions|sms_(credit_ledger|senders)|tenant_addons|plans|plan_versions|addons)$/],
  ["Shops", /^(tenants|tenant_.*|shop_.*|application_.*|branches|registers|files|import_jobs|data_import.*|api_keys|webhook_(endpoints|deliveries)|export_jobs|idempotency_keys|doc_sequences|notices|notice_reads)$/],
  ["Products and stock", /^(products|categories|brands|units|unit_conversions|price_list.*|bundle_items|product_units|product_images|size_charts|stock_.*|serials|batches|transfers|transfer_lines|promotions|promotion_redemptions|sms_campaign.*)$/],
  ["Suppliers and buying", /^(supplier.*|purchase_orders|po_lines|grns|grn_lines|used_purchases)$/],
  ["Sales and money", /^(sales|held_sales|sale_.*|returns|return_lines|debit_notes|register_sessions|cash_movements|expense.*|gift_card.*|payment_(sessions|gateways)|wallet_payments|loyalty_txns|money_accounts|account_.*|loans|quotation.*|challan.*|kisti_.*|service_.*)$/],
  ["Customers", /^(customer.*|dealer_rules|khata_entries|reminders|messages|share_links)$/],
  ["Orders and delivery", /^(orders|order_.*|shipment.*|courier.*|delivery_zones|disputes|risk_phone_stats|webhook_events)$/],
  ["Website", /^(store.*|theme_versions|wishlists|domains|design_items)$/],
  ["Staff and pay", /^(staff_pay|attendance.*|leave_requests|salary_advances|advance_repayments|payroll.*|staff_targets)$/],
];
export const groupOf = (table: string): string => GROUPS.find(([, r]) => r.test(table))?.[0] ?? "DevEngine";

const COUNTS = new Set(["used", "bytes", "rows", "value", "delta_points"]);
export function kindOf(type: string, column: string): "text" | "number" | "money" | "bool" | "date" | "time" | "json" | "list" | "uuid" {
  if (type.endsWith("[]")) return "list";
  if (type === "bigint") return COUNTS.has(column) ? "number" : "money";
  if (/^(integer|smallint|numeric|double|real)/.test(type)) return "number";
  if (type === "boolean") return "bool";
  if (type === "date") return "date";
  if (type.startsWith("timestamp")) return "time";
  if (type.startsWith("json")) return "json";
  return type === "uuid" ? "uuid" : "text";
}
/** Columns that take one of a few words; the database's own rules know them only for some. */
export const WORD_COLUMN = /^(status|kind|type|mode|tone|visibility|tracking|cycle|source|billing|category|priority|channel|method|vertical|default_lang|role_id|pay_method|scope_kind|key|courier|platform)$/;
