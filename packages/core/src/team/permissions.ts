// Staff permissions and system roles (docs/phase-G §5.1), shared by the web app and the backend.
// One check everywhere: role allows the key AND the plan includes featureFor(key) AND the lifecycle allows writes.
import type { FeatureKey } from "../entitlements/catalogue.ts";

export type Permission = string;
export type Role = { id: string; name: string; nameBn: string; system: boolean; permissions: Permission[]; discountLimitPct: number };

// ── permission catalogue ─────────────────────────────────────────────────────────
export type PermAction = "view" | "create" | "edit" | "delete";
export type PermModule = { key: string; en: string; bn: string; actions: PermAction[]; special?: { key: Permission; en: string; bn: string }[] };

export const PERM_MODULES: PermModule[] = [
  { key: "pos", en: "Point of sale", bn: "পয়েন্ট অব সেল", actions: ["view", "create"], special: [
    { key: "sales.discount.above_limit", en: "Discount above the role's limit", bn: "সীমার বেশি ছাড়" },
    { key: "sales.price.below_min", en: "Sell below the minimum price", bn: "সর্বনিম্ন দামের নিচে বিক্রি" },
  ] },
  { key: "sales", en: "Sales and invoices", bn: "বিক্রি ও চালান", actions: ["view"], special: [
    { key: "sales.view_all", en: "See every cashier's sales", bn: "সব ক্যাশিয়ারের বিক্রি দেখা" },
    { key: "sales.credit.above_limit", en: "Sell on credit over a customer's limit", bn: "সীমার বেশি বাকিতে বিক্রি" },
    { key: "sales.void", en: "Void a sale", bn: "বিক্রি বাতিল" },
    { key: "sales.return.after_window", en: "Return after the return window", bn: "সময়সীমার পরে ফেরত" },
  ] },
  { key: "quotations", en: "Quotations", bn: "কোটেশন", actions: ["view", "create", "edit"] },
  { key: "installments", en: "Kisti", bn: "কিস্তি", actions: ["view", "create", "edit"] },
  { key: "service", en: "Repairs and claims", bn: "সার্ভিসিং ও ক্লেইম", actions: ["view", "create", "edit"] },
  { key: "products", en: "Products", bn: "পণ্য", actions: ["view", "create", "edit", "delete"] },
  { key: "stock", en: "Stock", bn: "স্টক", actions: ["view", "edit"], special: [
    { key: "stock.adjust", en: "Adjust stock", bn: "স্টক সমন্বয়" },
    { key: "stock.count.approve", en: "Approve stock counts", bn: "স্টক গণনা অনুমোদন" },
  ] },
  { key: "purchases", en: "Purchases", bn: "ক্রয়", actions: ["view", "create", "edit"], special: [
    { key: "purchases.approve", en: "Approve purchases", bn: "ক্রয় অনুমোদন" },
  ] },
  { key: "customers", en: "Customers", bn: "গ্রাহক", actions: ["view", "create", "edit", "delete"] },
  { key: "khata", en: "Khata", bn: "খাতা", actions: ["view"], special: [
    { key: "khata.write", en: "Write khata entries", bn: "খাতায় লেখা" },
    { key: "khata.reverse", en: "Reverse khata entries", bn: "খাতার এন্ট্রি উল্টানো" },
  ] },
  { key: "suppliers", en: "Suppliers", bn: "সাপ্লায়ার", actions: ["view", "create", "edit"] },
  { key: "orders", en: "Online orders", bn: "অনলাইন অর্ডার", actions: ["view", "create", "edit"], special: [
    { key: "orders.ship", en: "Book couriers", bn: "কুরিয়ার বুক" },
  ] },
  { key: "store", en: "Online store", bn: "অনলাইন স্টোর", actions: ["view", "edit"] },
  { key: "promotions", en: "Promotions", bn: "প্রমোশন", actions: ["view", "create", "edit"] },
  { key: "cash", en: "Cash and registers", bn: "ক্যাশ ও কাউন্টার", actions: ["view"], special: [
    { key: "cash.open_close", en: "Open and close the register", bn: "কাউন্টার খোলা ও বন্ধ" },
    { key: "cash.view_expected", en: "See expected cash (else a blind close)", bn: "প্রত্যাশিত ক্যাশ দেখা" },
  ] },
  { key: "expenses", en: "Expenses", bn: "খরচ", actions: ["view", "create", "edit"] },
  { key: "accounts", en: "Bank and wallet accounts", bn: "ব্যাংক ও ওয়ালেট হিসাব", actions: ["view", "create", "edit"] },
  { key: "reports", en: "Reports", bn: "রিপোর্ট", actions: ["view"], special: [
    { key: "reports.profit.view", en: "See profit and cost", bn: "লাভ ও খরচ দেখা" },
    { key: "export.data", en: "Export data", bn: "ডেটা এক্সপোর্ট" },
  ] },
  { key: "settings", en: "Settings", bn: "সেটিংস", actions: ["view"], special: [
    { key: "settings.manage", en: "Change settings", bn: "সেটিংস বদলানো" },
  ] },
  { key: "staff", en: "Staff", bn: "স্টাফ", actions: ["view"], special: [
    { key: "staff.manage", en: "Manage staff and roles", bn: "স্টাফ ও রোল পরিচালনা" },
  ] },
  { key: "hr", en: "Attendance, leave and payroll", bn: "হাজিরা, ছুটি ও বেতন", actions: ["view"], special: [
    { key: "hr.attendance.manage", en: "Edit attendance and work rules", bn: "হাজিরা ও কাজের নিয়ম সম্পাদনা" },
    { key: "hr.leave.approve", en: "Approve leave", bn: "ছুটি অনুমোদন" },
    { key: "hr.payroll.manage", en: "Salaries, advances and payroll", bn: "বেতন, অগ্রিম ও পেরোল" },
  ] },
  { key: "billing", en: "Plan and billing", bn: "প্ল্যান ও বিল", actions: ["view"], special: [
    { key: "billing.manage", en: "Change the plan and pay", bn: "প্ল্যান বদল ও পেমেন্ট" },
  ] },
];

export const ALL_PERMISSIONS: Permission[] = PERM_MODULES.flatMap(m => [...m.actions.map(a => `${m.key}.${a}`), ...(m.special ?? []).map(s => s.key)]);

/** Permissions that only make sense with a feature: the entitlement half of useCan. */
export const PERMISSION_FEATURE: Partial<Record<string, FeatureKey>> = {
  pos: "pos.core", sales: "pos.core", khata: "khata.core", orders: "orders.inbox", "orders.ship": "delivery.manual", store: "storefront.basic",
  promotions: "promo.discount_rules", cash: "pos.register_sessions", expenses: "expenses.core", reports: "reports.basic",
  purchases: "purchases.orders", "sales.void": "pos.core", "export.data": "reports.basic",
  quotations: "sales.quotations", installments: "sales.installments", service: "service.repairs", accounts: "money.accounts",
  hr: "hr.attendance", "hr.leave.approve": "hr.leave", "hr.payroll.manage": "hr.payroll",
};
export const featureFor = (key: Permission): FeatureKey | undefined => PERMISSION_FEATURE[key] ?? PERMISSION_FEATURE[key.split(".")[0]];

const all = (module: string) => (PERM_MODULES.find(m => m.key === module)?.actions ?? []).map(a => `${module}.${a}`);

/** System roles (read-only; duplicate one to customise). Ids are stable across shops. */
export function systemRoles(): Role[] {
  const everything = ALL_PERMISSIONS;
  return [
    { id: "role_owner", name: "Owner", nameBn: "মালিক", system: true, permissions: everything, discountLimitPct: 100 },
    { id: "role_manager", name: "Manager", nameBn: "ম্যানেজার", system: true, permissions: everything.filter(p => p !== "billing.manage" && p !== "staff.manage" && p !== "hr.payroll.manage"), discountLimitPct: 30 },
    { id: "role_cashier", name: "Cashier", nameBn: "ক্যাশিয়ার", system: true, discountLimitPct: 5, permissions: [
      ...all("pos"), "quotations.view", "quotations.create", "installments.view", "installments.create", "service.view", "service.create", "service.edit", "sales.view", "customers.view", "customers.create", "khata.view", "khata.write", "cash.view", "cash.open_close", "products.view", "stock.view", "orders.view",
    ] },
    { id: "role_inventory", name: "Inventory", nameBn: "ইনভেন্টরি", system: true, discountLimitPct: 0, permissions: [
      ...all("products"), ...all("stock"), "stock.adjust", "stock.count.approve", ...all("purchases"), "suppliers.view",
    ] },
    { id: "role_accountant", name: "Accountant", nameBn: "হিসাবরক্ষক", system: true, discountLimitPct: 0, permissions: [
      "reports.view", "reports.profit.view", "export.data", ...all("accounts"), "installments.view", "quotations.view", ...all("expenses"), ...all("suppliers"), "khata.view", "customers.view", "sales.view", "sales.view_all", "cash.view", "cash.view_expected", "products.view", "stock.view", "purchases.view", "staff.view", "hr.view", "hr.payroll.manage",
    ] },
    { id: "role_delivery", name: "Delivery", nameBn: "ডেলিভারি", system: true, discountLimitPct: 0, permissions: [...all("orders"), "orders.ship", "customers.view", "products.view"] },
  ];
}

export const roleAllows = (role: Role | undefined, key: Permission) => !!role && role.permissions.includes(key);
export const systemRole = (id: string): Role | undefined => systemRoles().find(r => r.id === id);

// Bangladeshi mobile numbers: 01XXXXXXXXX, 8801…, +8801… → +8801XXXXXXXXX (null if invalid).
const PHONE = /^(?:\+?88)?01[3-9]\d{8}$/;
export const normPhone = (p: string) => { const d = p.replace(/[^\d+]/g, ""); return PHONE.test(d) ? `+880${d.replace(/^\+?88/, "").slice(1)}` : null; };
