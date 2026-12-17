// The product's plans and add-ons (docs/phase-B-super-admin.md §7). Prices are in paisa.
// This is real platform configuration, not demo data: the backend seeds it into every database
// (scripts/seed-platform.ts) and the prototype's mock store starts from it. Super Admin edits
// later versions; these are version 1.
import { FEATURE_KEYS, UNLIMITED, type FeatureKey, type LimitKey } from "./catalogue.ts";

export type PlanDef = {
  id: string; slug: string; nameEn: string; nameBn: string;
  visibility: "public" | "private" | "legacy"; sort: number; badge?: string; archivedAt?: string | null;
  /** plans a shop on this plan may move to */
  upgradeTo?: string[];
};
export type PlanVersionDef = {
  id: string; planId: string; version: number; note?: string;
  priceMonth: number; priceYear: number; setupFee: number; trialDays: number; overageAllowed: boolean;
  features: FeatureKey[]; limits: Partial<Record<LimitKey, number>>; createdAt: string;
};
export type AddonDef = {
  id: string; key: string; description?: string; allowedPlanIds?: string[]; archived?: boolean;
  nameEn: string; nameBn: string; billing: "month" | "year" | "once"; price: number;
  grantsFeatures: FeatureKey[]; limitIncrements: Partial<Record<LimitKey, number>>; maxQty: number;
};

const tk = (taka: number) => Math.round(taka * 100);
const T0 = "2026-01-01T00:00:00.000Z";

// Names: trade growing up in Bangladesh, from a roadside stall to a great merchant. Ids and slugs never change.
const TONG: FeatureKey[] = [
  "pos.core", "pos.offline", "khata.core", "reports.basic", "expenses.core", "catalog.bulk_import", "inventory.low_stock_alerts",
];
const HAAT: FeatureKey[] = [
  ...TONG,
  "pos.hold_resume", "pos.returns", "pos.split_tender", "catalog.units", "catalog.labels", "catalog.variants", "catalog.gallery",
  "pack.electronics", "pack.pharmacy", "pack.fashion", "storefront.basic", "orders.inbox", "orders.manual_social", "delivery.manual",
  "khata.reminders_sms", "khata.reminders_whatsapp", "purchases.orders", "suppliers.payables", "reports.export", "hr.attendance",
];
const GONJ: FeatureKey[] = [
  ...HAAT,
  "pos.manager_pin", "pos.register_sessions", "catalog.price_lists", "pack.wholesale", "sales.quotations", "sales.installments",
  "service.warranty", "service.repairs", "purchases.used_goods", "purchases.partial_receive", "inventory.multi_branch",
  "inventory.transfers", "inventory.counts", "inventory.adjust_reasons", "inventory.reorder", "branches.multi", "storefront.builder",
  "storefront.custom_domain", "storefront.online_payment", "storefront.customer_accounts", "storefront.server_tracking",
  "orders.incomplete", "orders.status_sms", "delivery.courier_api", "delivery.cod_risk", "delivery.courier_history",
  "delivery.cod_reconcile", "promo.discount_rules", "promo.coupons", "promo.sms_campaigns", "messages.whatsapp_api",
  "money.accounts", "reports.advanced", "reports.vat_mushak", "cash.register_reports", "staff.activity_log", "khata.credit_limits",
  "customers.groups", "hr.leave", "hr.payroll",
];
/** Adds the customer display, scale barcodes, bundles, gift cards, loyalty, own roles, targets, API, fast support, no DevEngine name. */
const BONDOR: FeatureKey[] = [...FEATURE_KEYS];

export const DEFAULT_PLANS: PlanDef[] = [
  { id: "plan_lite", slug: "lite", nameEn: "Tong", nameBn: "টং", visibility: "public", sort: 1, badge: "Free forever", upgradeTo: ["plan_starter", "plan_growth", "plan_business"] },
  { id: "plan_starter", slug: "starter", nameEn: "Haat", nameBn: "হাট", visibility: "public", sort: 2, upgradeTo: ["plan_lite", "plan_growth", "plan_business"] },
  { id: "plan_growth", slug: "growth", nameEn: "Gonj", nameBn: "গঞ্জ", visibility: "public", sort: 3, badge: "Most popular", upgradeTo: ["plan_starter", "plan_business", "plan_enterprise"] },
  { id: "plan_business", slug: "business", nameEn: "Bondor", nameBn: "বন্দর", visibility: "public", sort: 4, upgradeTo: ["plan_growth", "plan_enterprise"] },
  { id: "plan_enterprise", slug: "enterprise", nameEn: "Sodagor", nameBn: "সওদাগর", visibility: "private", sort: 5, upgradeTo: ["plan_business"] },
];
/** One line under each name: who it is for. By plan id. */
export const PLAN_FOR: Record<string, { en: string; bn: string }> = {
  plan_lite: { en: "A small stall with one seller", bn: "একজনের ছোট দোকান" },
  plan_starter: { en: "One shop with a few people", bn: "কয়েকজন নিয়ে একটি দোকান" },
  plan_growth: { en: "A busy shop, electronics, wholesale or online", bn: "ব্যস্ত দোকান, ইলেকট্রনিক্স, পাইকারি বা অনলাইন" },
  plan_business: { en: "Several branches under one roof", bn: "একাধিক শাখা এক ছাদের নিচে" },
  plan_enterprise: { en: "Chains, with work agreed together", bn: "চেইন শপ, আলোচনা করে" },
};

export const DEFAULT_PLAN_VERSIONS: PlanVersionDef[] = [
  {
    id: "pv_lite_1", planId: "plan_lite", version: 1, priceMonth: 0, priceYear: 0, setupFee: 0, trialDays: 0, overageAllowed: false,
    features: TONG,
    limits: { "limit.products": 100, "limit.staff": 1, "limit.branches": 1, "limit.registers": 1, "limit.orders_month": 0, "limit.sms_month": 0, "limit.storage_mb": 100, "limit.custom_domains": 0 },
    createdAt: T0,
  },
  {
    id: "pv_starter_1", planId: "plan_starter", version: 1, priceMonth: tk(499), priceYear: tk(4990), setupFee: 0, trialDays: 30, overageAllowed: false,
    features: HAAT,
    limits: { "limit.products": 2000, "limit.staff": 5, "limit.branches": 1, "limit.registers": 2, "limit.orders_month": 100, "limit.sms_month": 50, "limit.storage_mb": 1000, "limit.custom_domains": 0 },
    createdAt: T0,
  },
  {
    id: "pv_growth_1", planId: "plan_growth", version: 1, priceMonth: tk(999), priceYear: tk(9990), setupFee: 0, trialDays: 30, overageAllowed: true,
    features: GONJ,
    limits: { "limit.products": 10000, "limit.staff": 15, "limit.branches": 2, "limit.registers": 4, "limit.orders_month": 1000, "limit.sms_month": 300, "limit.storage_mb": 5000, "limit.custom_domains": 1 },
    createdAt: T0,
  },
  {
    id: "pv_business_1", planId: "plan_business", version: 1, priceMonth: tk(1999), priceYear: tk(19990), setupFee: 0, trialDays: 30, overageAllowed: true,
    features: BONDOR,
    limits: { "limit.products": UNLIMITED, "limit.staff": UNLIMITED, "limit.branches": 5, "limit.registers": 10, "limit.orders_month": 5000, "limit.sms_month": 1000, "limit.storage_mb": 20000, "limit.custom_domains": 1 },
    createdAt: T0,
  },
  {
    id: "pv_enterprise_1", planId: "plan_enterprise", version: 1, priceMonth: tk(5000), priceYear: tk(50000), setupFee: 0, trialDays: 30, overageAllowed: true,
    features: BONDOR,
    limits: { "limit.products": UNLIMITED, "limit.staff": UNLIMITED, "limit.branches": UNLIMITED, "limit.registers": UNLIMITED, "limit.orders_month": UNLIMITED, "limit.sms_month": 5000, "limit.storage_mb": UNLIMITED, "limit.custom_domains": 5 },
    createdAt: T0,
  },
];

export const DEFAULT_ADDONS: AddonDef[] = [
  { id: "ad_branch", key: "addon.extra_branch", nameEn: "Extra branch", nameBn: "অতিরিক্ত শাখা", billing: "month", price: tk(300), grantsFeatures: ["branches.multi", "inventory.multi_branch", "inventory.transfers"], limitIncrements: { "limit.branches": 1, "limit.registers": 1 }, maxQty: 20 },
  { id: "ad_hr", key: "addon.staff_management", nameEn: "Staff management (leave & payroll)", nameBn: "স্টাফ ব্যবস্থাপনা (ছুটি ও বেতন)", billing: "month", price: tk(249), grantsFeatures: ["hr.attendance", "hr.leave", "hr.payroll"], limitIncrements: {}, maxQty: 1 },
  { id: "ad_staff", key: "addon.extra_staff", nameEn: "3 extra staff", nameBn: "৩ জন অতিরিক্ত স্টাফ", billing: "month", price: tk(199), grantsFeatures: [], limitIncrements: { "limit.staff": 3 }, maxQty: 20 },
  { id: "ad_sms", key: "addon.sms_1000", nameEn: "1,000 SMS (from a number)", nameBn: "১,০০০ এসএমএস (নম্বর থেকে)", billing: "once", price: tk(500), grantsFeatures: [], limitIncrements: { "limit.sms_month": 1000 }, maxQty: 50 },
  { id: "ad_sms_brand", key: "addon.sms_1000_brand", nameEn: "1,000 SMS (with your shop's name)", nameBn: "১,০০০ এসএমএস (দোকানের নামে)", billing: "once", price: tk(800), grantsFeatures: [], limitIncrements: { "limit.sms_month": 1000 }, maxQty: 50 },
  { id: "ad_domain", key: "addon.custom_domain", nameEn: "Custom domain", nameBn: "নিজস্ব ডোমেইন", billing: "month", price: tk(300), grantsFeatures: ["storefront.custom_domain"], limitIncrements: { "limit.custom_domains": 1 }, maxQty: 3 },
  { id: "ad_brand", key: "addon.remove_branding", nameEn: "Remove DevEngine branding", nameBn: "DevEngine ব্র্যান্ডিং সরান", billing: "month", price: tk(500), grantsFeatures: ["branding.remove_devengine"], limitIncrements: {}, maxQty: 1 },
];
