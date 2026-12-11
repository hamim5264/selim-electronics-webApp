// Phase D/E/F defaults and the schema 1 → 2 → 3 → 4 upgrades for shops already saved in the browser.
// Phase H replaces this with versioned SQL migrations (supabase/migrations); the rule is the same:
// existing balances become opening ledger entries, so every cached balance stays explainable.
import { uid } from "./base";
import { DEFAULT_EXPENSE_CATEGORIES } from "./money";
import { defaultZones } from "./couriers";
import { defaultStore } from "./storefront";
import { phaseGSettings } from "./config";
import { defaultTeam, systemRoles } from "./team";
import { seedHr } from "./hr";
import type { KhataEntry, OrderSettings, ShopDb, ShopSettings, SupplierEntry } from "./types";

type PhaseDSettings = Pick<ShopSettings, "khata" | "cash" | "loyalty" | "mdr" | "buyerInfoThreshold">;
export function phaseDSettings(): PhaseDSettings {
  return {
    khata: {
      reminderTemplate: "Dear {customer}, {amount} is due at {shop}. Pay here: {pay_link} Thank you.",
      dndStart: 21, dndEnd: 9, statementDays: 14, overdueDays: 30,
    },
    cash: { varianceReasonOver: 10000 },
    loyalty: { enabled: true, earnPer100: 1, redeemValuePerPoint: 100, minRedeem: 50, expiryMonths: 12, excludePromoItems: false },
    // unverified defaults: confirm each provider's rate before go-live (docs/00-architecture §11)
    mdr: { card: 1.5, bkash: 1.5, nagad: 1.25, rocket: 1.5, upay: 1.5, bangla_qr: 0 },
    buyerInfoThreshold: 2500000,
  };
}

export function phaseDTables(): Pick<ShopDb,
  "khata" | "customerGroups" | "supplierEntries" | "supplierReturns" | "messages" | "reminders" | "shareLinks" | "promotions" | "promoRedemptions" |
  "giftCards" | "giftCardTxns" | "loyaltyTxns" | "sessions" | "cashMovements" | "expenseCategories" | "expenses" | "debitNotes" | "audit" | "turnoverBefore"> {
  return {
    khata: [], customerGroups: [], supplierEntries: [], supplierReturns: [], messages: [], reminders: [], shareLinks: [], promotions: [], promoRedemptions: [],
    giftCards: [], giftCardTxns: [], loyaltyTxns: [], sessions: [], cashMovements: [], expenseCategories: DEFAULT_EXPENSE_CATEGORIES.map(c => ({ ...c })),
    expenses: [], debitNotes: [], audit: [], turnoverBefore: {},
  };
}

export function phaseESettings(): OrderSettings {
  return { branchId: null, autoHoldHigh: false, advanceAbove: 500000, autoCancelDays: 7, networkSharing: true, defaultCourier: null };
}
export function phaseETables(): Pick<ShopDb, "orders" | "courierAccounts" | "zones" | "payouts" | "disputes" | "blocklist"> {
  return { orders: [], courierAccounts: [], zones: defaultZones(), payouts: [], disputes: [], blocklist: [] };
}
type Owner = { name: string; phone: string };
const NO_OWNER: Owner = { name: "Owner", phone: "" };
type G = "members" | "roles" | "notices" | "smsCredits";
type V4 = Omit<ShopDb, "schema" | G> & { schema: 4; settings: Omit<ShopSettings, keyof ReturnType<typeof phaseGSettings>> };
/** Schema 4 → 5: staff and roles, notifications, SMS credits and the phase G settings sections. */
function toV5(v4: V4, owner: Owner): ShopDb {
  const now = new Date().toISOString();
  return toV6({
    ...v4, schema: 5, ...defaultTeam(owner, now, v4.invites), notices: [], smsCredits: [],
    settings: { ...phaseGSettings(v4.settings, owner, now), ...v4.settings },
  } as V5);
}
type V5 = Omit<ShopDb, "schema" | "hr"> & { schema: 5 };
/** Schema 5 → 6: staff management (attendance, leave, payroll), and the system roles gain the HR permissions. */
function toV6(v5: V5): ShopDb {
  const fresh = new Map(systemRoles().map(r => [r.id, r]));
  const notify = v5.settings.notify;
  const settings = notify && !notify.rules.leave_request ? { ...v5.settings, notify: { ...notify, rules: { ...notify.rules, leave_request: { to: ["owner", "manager"], channels: ["in_app"] } } } } : v5.settings;
  return { ...v5, schema: 6, settings, roles: v5.roles.map(r => (r.system && fresh.has(r.id) ? fresh.get(r.id)! : r)), hr: seedHr(v5, new Date()) } as ShopDb;
}
type V3 = Omit<V4, "schema" | "store"> & { schema: 3 };
/** Schema 3 → 4: the storefront (phase F), unpublished until the owner publishes it. */
function toV4(v3: V3, owner: Owner): ShopDb {
  return toV5({ ...v3, schema: 4, store: defaultStore(v3.settings, v3.vertical) } as V4, owner);
}
type V2 = Omit<V3, "schema" | keyof ReturnType<typeof phaseETables>> & { schema: 2; settings: Omit<ShopSettings, "orders"> };
/** Schema 2 → 3: the online-order tables and settings (phase E). */
function toV3(v2: V2, owner: Owner): ShopDb {
  return toV4({ ...v2, ...phaseETables(), schema: 3, settings: { ...v2.settings, orders: phaseESettings() } } as V3, owner);
}

type V1 = Omit<V2, "schema" | keyof ReturnType<typeof phaseDTables>> & { schema: 1; settings: Omit<ShopSettings, keyof PhaseDSettings | "orders"> };

/** Upgrade a stored shop to the current schema. Returns null when the data can't be read. */
export function migrateShop(raw: unknown, owner: Owner = NO_OWNER): ShopDb | null {
  const db = raw as { schema?: number } | null;
  if (!db || typeof db !== "object") return null;
  if (db.schema === 6) return db as ShopDb;
  if (db.schema === 5) return toV6(db as V5);
  if (db.schema === 4) return toV5(db as V4, owner);
  if (db.schema === 3) return toV4(db as V3, owner);
  if (db.schema === 2) return toV3(db as V2, owner);
  if (db.schema !== 1) return null;
  const v1 = db as V1;
  const at = (iso?: string) => iso ?? new Date(0).toISOString();
  // customer dues become opening khata entries
  const khata: KhataEntry[] = [];
  const customers = v1.customers.map(c => {
    const legacy = c as typeof c & { loyaltyPoints?: number; optInSms?: boolean };
    if (c.due) khata.push({ id: uid("kh"), customerId: c.id, kind: c.due > 0 ? "gave" : "got", amount: Math.abs(c.due), refType: "opening", note: "Balance brought forward", at: at(c.createdAt), by: "migration" });
    return { ...c, loyaltyPoints: legacy.loyaltyPoints ?? 0, optInSms: legacy.optInSms ?? true };
  });
  // goods receipts become supplier bills; anything else owed is an opening balance
  const entries: SupplierEntry[] = [];
  for (const s of v1.suppliers) {
    let billed = 0;
    for (const g of v1.grns.filter(x => x.supplierId === s.id && x.total > 0)) {
      entries.push({ id: uid("se"), supplierId: s.id, kind: "bill", amount: g.total, refId: g.id, number: g.number, branchId: g.branchId, at: g.at, by: g.by });
      billed += g.total;
    }
    const rest = s.payable - billed;
    if (rest > 0) entries.push({ id: uid("se"), supplierId: s.id, kind: "opening", amount: rest, note: "Balance brought forward", at: at(s.createdAt), by: "migration" });
    if (rest < 0) entries.push({ id: uid("se"), supplierId: s.id, kind: "payment", amount: -rest, note: "Paid before the ledger started", at: at(s.createdAt), by: "migration" });
  }
  return toV3({
    ...v1,
    ...phaseDTables(),
    schema: 2,
    customers,
    khata,
    supplierEntries: entries,
    settings: { ...phaseDSettings(), ...v1.settings },
  } as V2, owner);
}
