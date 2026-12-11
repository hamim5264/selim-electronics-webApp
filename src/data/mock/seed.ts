// Demo seed data for the browser-only prototype (phases A–G).
// Plans and add-ons follow docs/phase-B-super-admin.md §7. Prices are in paisa.

import { FEATURE_KEYS } from "../../entitlements/catalogue";
import type { Addon, MockDb, Plan, PlanVersion, Tenant } from "../types";
import { buildPlatformSeed } from "./platformSeed";
import { DEFAULT_ADDONS, DEFAULT_PLAN_VERSIONS, DEFAULT_PLANS } from "@devengine/core/entitlements/plans";

// Plans and add-ons are the real product configuration, shared with the backend (@devengine/core).
export const SEED_PLANS: Plan[] = DEFAULT_PLANS;
export const SEED_PLAN_VERSIONS: PlanVersion[] = DEFAULT_PLAN_VERSIONS;
export const SEED_ADDONS: Addon[] = DEFAULT_ADDONS;
const T0 = "2026-01-01T00:00:00.000Z";

const fullTenants: Tenant[] = [
  {
    id: "t_selim", slug: "selim-electronics", name: "Selim Electronics", nameBn: "সেলিম ইলেকট্রনিক্স", vertical: "electronics",
    status: "active", planVersionId: "pv_growth_1",
    addons: [{ addonId: "ad_pack_el", qty: 1, startsAt: T0 }],
    overrides: [],
    branches: [
      { id: "br_selim_1", nameEn: "Main Store, Elephant Road", nameBn: "মূল দোকান, এলিফ্যান্ট রোড", kind: "store", district: "Dhaka", isDefault: true },
      { id: "br_selim_2", nameEn: "Chattogram Branch", nameBn: "চট্টগ্রাম শাখা", kind: "store", district: "Chattogram" },
    ],
    registers: [{ id: "rg_selim_1", branchId: "br_selim_1", name: "Counter 1" }, { id: "rg_selim_2", branchId: "br_selim_1", name: "Counter 2" }, { id: "rg_selim_3", branchId: "br_selim_2", name: "Counter 1" }],
    usage: { "limit.products": 1248, "limit.staff": 6, "limit.branches": 2, "limit.registers": 3, "limit.orders_month": 412, "limit.sms_month": 260, "limit.storage_mb": 860 },
    ownerName: "Selim Hossain", ownerPhone: "+8801711000001", district: "Dhaka",
    currentPeriodEnd: "2027-01-05T00:00:00.000Z", createdAt: "2026-03-02T00:00:00.000Z", demo: "full",
  },
  {
    id: "t_rang", slug: "rang-fashion", name: "Rang Fashion", nameBn: "রং ফ্যাশন", vertical: "fashion",
    status: "trialing", planVersionId: "pv_starter_1",
    addons: [{ addonId: "ad_pack_fa", qty: 1, startsAt: T0 }],
    overrides: [],
    branches: [{ id: "br_rang_1", nameEn: "Bashundhara City Shop", nameBn: "বসুন্ধরা সিটি শপ", kind: "store", district: "Dhaka", isDefault: true }],
    registers: [{ id: "rg_rang_1", branchId: "br_rang_1", name: "Counter 1" }],
    usage: { "limit.products": 860, "limit.staff": 3, "limit.branches": 1, "limit.registers": 1, "limit.orders_month": 92, "limit.sms_month": 41, "limit.storage_mb": 540 },
    ownerName: "Nusrat Jahan", ownerPhone: "+8801811000002", district: "Dhaka",
    trialEndsAt: "2026-12-18T00:00:00.000Z", createdAt: "2026-12-04T00:00:00.000Z", demo: "full",
  },
  {
    id: "t_shifa", slug: "shifa-pharmacy", name: "Shifa Pharmacy", nameBn: "শিফা ফার্মেসি", vertical: "pharmacy",
    status: "active", planVersionId: "pv_business_1",
    addons: [],
    overrides: [],
    branches: [
      { id: "br_shifa_1", nameEn: "Mirpur 10", nameBn: "মিরপুর ১০", kind: "store", district: "Dhaka", isDefault: true },
      { id: "br_shifa_2", nameEn: "Uttara Sector 7", nameBn: "উত্তরা সেক্টর ৭", kind: "store", district: "Dhaka" },
      { id: "br_shifa_3", nameEn: "Central Warehouse", nameBn: "কেন্দ্রীয় গুদাম", kind: "warehouse", district: "Gazipur" },
    ],
    registers: [{ id: "rg_shifa_1", branchId: "br_shifa_1", name: "Counter 1" }, { id: "rg_shifa_2", branchId: "br_shifa_2", name: "Counter 1" }],
    usage: { "limit.products": 4210, "limit.staff": 14, "limit.branches": 3, "limit.registers": 2, "limit.orders_month": 1310, "limit.sms_month": 720, "limit.storage_mb": 2400 },
    ownerName: "Dr. Farhana Akter", ownerPhone: "+8801911000003", district: "Dhaka",
    currentPeriodEnd: "2026-12-28T00:00:00.000Z", createdAt: "2026-05-11T00:00:00.000Z", demo: "full",
  },
];

const light: [string, string, string, Tenant["vertical"], Tenant["status"], string, string][] = [
  ["nova-homeware", "Nova Homeware", "নোভা হোমওয়্যার", "general", "pending_review", "pv_growth_1", "Dhaka"],
  ["urban-mart", "Urban Mart", "আরবান মার্ট", "grocery", "active", "pv_growth_1", "Dhaka"],
  ["city-gadgets", "City Gadgets", "সিটি গ্যাজেটস", "electronics", "past_due", "pv_starter_1", "Chattogram"],
  ["bengal-lights", "Bengal Lights", "বেঙ্গল লাইটস", "electronics", "active", "pv_starter_1", "Khulna"],
  ["sylhet-bazaar", "Sylhet Bazaar", "সিলেট বাজার", "grocery", "active", "pv_lite_1", "Sylhet"],
  ["rajshahi-pharma", "Rajshahi Pharma", "রাজশাহী ফার্মা", "pharmacy", "trialing", "pv_growth_1", "Rajshahi"],
  ["dhaka-wholesale", "Dhaka Wholesale Hub", "ঢাকা হোলসেল হাব", "wholesale", "active", "pv_business_1", "Dhaka"],
  ["tara-boutique", "Tara Boutique", "তারা বুটিক", "fashion", "restricted", "pv_starter_1", "Dhaka"],
  ["comilla-mobile", "Comilla Mobile Point", "কুমিল্লা মোবাইল পয়েন্ট", "electronics", "active", "pv_lite_1", "Cumilla"],
  ["barishal-fresh", "Barishal Fresh", "বরিশাল ফ্রেশ", "grocery", "suspended", "pv_starter_1", "Barishal"],
  ["mymensingh-shoes", "Mymensingh Shoes", "ময়মনসিংহ শুজ", "fashion", "active", "pv_growth_1", "Mymensingh"],
  ["gazipur-hardware", "Gazipur Hardware", "গাজীপুর হার্ডওয়্যার", "general", "active", "pv_starter_1", "Gazipur"],
  ["rangpur-medicine", "Rangpur Medicine Corner", "রংপুর মেডিসিন কর্নার", "pharmacy", "pending_review", "pv_starter_1", "Rangpur"],
  ["narayanganj-tex", "Narayanganj Tex", "নারায়ণগঞ্জ টেক্স", "wholesale", "trialing", "pv_business_1", "Narayanganj"],
  ["coxs-souvenir", "Cox's Souvenir", "কক্সের স্যুভেনির", "general", "closed", "pv_lite_1", "Cox's Bazar"],
];

const lightTenants: Tenant[] = light.map(([slug, name, nameBn, vertical, status, pv, district], i) => ({
  id: `t_${slug}`, slug, name, nameBn, vertical, status, planVersionId: pv, addons: [], overrides: [],
  branches: [{ id: `br_${slug}_1`, nameEn: "Main Store", nameBn: "মূল দোকান", kind: "store", district, isDefault: true }],
  registers: [{ id: `rg_${slug}_1`, branchId: `br_${slug}_1`, name: "Counter 1" }],
  usage: { "limit.products": 40 + ((i * 137) % 900), "limit.staff": 1 + (i % 5), "limit.branches": 1, "limit.registers": 1, "limit.orders_month": (i * 53) % 400, "limit.sms_month": (i * 17) % 50 },
  ownerName: "Demo Owner", ownerPhone: `+88017000000${String(i + 10).padStart(2, "0")}`, district,
  createdAt: `2026-${String(1 + (i % 11)).padStart(2, "0")}-15T00:00:00.000Z`, demo: "light",
}));

/** Phase B: subscription + health fields, deterministic per shop. */
function withPlatformFields(t: Tenant, i: number): Tenant {
  const healthy = t.status === "active" || t.status === "trialing";
  const day = 86400000;
  return {
    ...t,
    email: t.email ?? `${t.slug.split("-")[0]}@${t.slug.replace(/-/g, "")}.com.bd`,
    billingCycle: t.billingCycle ?? (i % 4 === 3 ? "year" : "month"),
    autoRenew: t.autoRenew ?? i % 3 === 0,
    lastActiveAt: t.lastActiveAt ?? new Date(Date.now() - (healthy ? (i % 3) * 3600000 * 5 : (6 + i) * day)).toISOString(),
    currentPeriodEnd: t.currentPeriodEnd ?? (t.status === "trialing" ? null : new Date(Date.now() + ((i * 7) % 28 + 1) * day).toISOString()),
    trialEndsAt: t.trialEndsAt ?? (t.status === "trialing" ? new Date(Date.now() + ((i % 10) + 2) * day).toISOString() : null),
    health: t.health ?? (healthy
      ? { activeDays14: 9 + (i % 6), sales7d: 20 + ((i * 37) % 90), setupDone: 5 + (i % 3), setupTotal: 8 }
      : { activeDays14: i % 4, sales7d: (i * 3) % 12, setupDone: 2 + (i % 3), setupTotal: 8 }),
  };
}

export function buildSeed(): MockDb {
  const tenants = [...fullTenants, ...lightTenants].map(withPlatformFields);
  return {
    schema: 3, featureKeysSeen: [...FEATURE_KEYS], langDefaultV: 2,
    plans: SEED_PLANS,
    planVersions: SEED_PLAN_VERSIONS,
    addons: SEED_ADDONS.map(a => ({ ...a, allowedPlanIds: a.key.startsWith("addon.pack_") ? ["plan_starter", "plan_growth"] : [] })),
    tenants,
    settings: { latencyMs: [150, 400], errorRate: 0, clockOffsetDays: 0 },
    platform: buildPlatformSeed(tenants, SEED_PLAN_VERSIONS),
  };
}

/** A shop that signs up in the demo but isn't seeded gets this record. */
export function fallbackTenant(slug: string): Tenant {
  const name = slug === "your-business" ? "Your business" : slug.replace(/-/g, " ").replace(/\b\w/g, l => l.toUpperCase());
  return {
    id: `t_${slug}`, slug, name, nameBn: name, vertical: "general", status: "trialing", planVersionId: "pv_growth_1",
    addons: [], overrides: [],
    branches: [{ id: `br_${slug}_1`, nameEn: "Main Store", nameBn: "মূল দোকান", kind: "store", district: "Dhaka", isDefault: true }],
    registers: [{ id: `rg_${slug}_1`, branchId: `br_${slug}_1`, name: "Counter 1" }],
    usage: { "limit.products": 0, "limit.staff": 1, "limit.branches": 1, "limit.registers": 1 },
    ownerName: "Workspace Owner", ownerPhone: "", district: "Dhaka",
    trialEndsAt: new Date(Date.now() + 14 * 86400000).toISOString(), createdAt: new Date().toISOString(),
  };
}
