// Pure Super Admin business rules (docs/phase-B-super-admin.md §5). No React, no store:
// phase H copies these into the Worker so the API and the UI agree.
import { LIMIT_KEYS, UNLIMITED, type LimitKey } from "../entitlements/catalogue";
import type { LifecycleStatus } from "../entitlements/resolver";
import type { Announcement, Coupon, MockDb, Paisa, PlanVersion, PlatformRole, Tenant } from "../data/types";

// ── 5.4 lifecycle state machine (architecture §7.3) + manual moves ─────────────
export const LIFECYCLE: Record<LifecycleStatus, { label: string; tone: "neutral" | "brand" | "success" | "warning" | "danger" | "dark" }> = {
  pending_review: { label: "Pending review", tone: "warning" },
  trialing: { label: "Trial", tone: "brand" },
  active: { label: "Active", tone: "success" },
  past_due: { label: "Past due", tone: "warning" },
  restricted: { label: "Restricted", tone: "danger" },
  suspended: { label: "Suspended", tone: "dark" },
  closed: { label: "Closed", tone: "neutral" },
  rejected: { label: "Rejected", tone: "neutral" },
};

const MACHINE: Record<LifecycleStatus, LifecycleStatus[]> = {
  pending_review: ["trialing", "rejected"],
  trialing: ["active", "restricted"],
  active: ["past_due"],
  past_due: ["active", "restricted"],
  restricted: ["active", "suspended"],
  suspended: ["closed"],
  closed: [],
  rejected: [],
};

/** Allowed targets: the state machine, plus `any → suspended` and `suspended → active`. */
export function allowedTransitions(from: LifecycleStatus): LifecycleStatus[] {
  const set = new Set(MACHINE[from]);
  if (from !== "suspended" && from !== "closed" && from !== "rejected") set.add("suspended");
  if (from === "suspended") set.add("active");
  set.delete(from);
  return [...set];
}

export const TRANSITION_VERB: Partial<Record<LifecycleStatus, string>> = {
  trialing: "Approve & start trial", active: "Reactivate", past_due: "Mark past due", restricted: "Restrict (read-only)",
  suspended: "Suspend", closed: "Close shop", rejected: "Reject",
};

// ── 5.2 proration (day-based) ───────────────────────────────────────────────────
export type Proration = { credit: Paisa; charge: Paisa; dueNow: Paisa; walletCredit: Paisa; daysLeft: number; daysInPeriod: number };
export function prorate(oldPrice: Paisa, newPrice: Paisa, daysLeft: number, daysInPeriod = 30): Proration {
  const d = Math.max(0, Math.min(daysLeft, daysInPeriod));
  const credit = Math.round(oldPrice * (d / daysInPeriod));
  const charge = Math.round(newPrice * (d / daysInPeriod));
  const diff = charge - credit;
  return { credit, charge, dueNow: Math.max(0, diff), walletCredit: Math.max(0, -diff), daysLeft: d, daysInPeriod };
}

// ── 5.1 downgrade check ─────────────────────────────────────────────────────────
export type Blocker = { key: LimitKey; used: number; limit: number };
export function downgradeBlockers(usage: Tenant["usage"], target: PlanVersion["limits"]): Blocker[] {
  const out: Blocker[] = [];
  for (const key of LIMIT_KEYS) {
    const limit = target[key] ?? 0;
    const used = usage[key] ?? 0;
    if (limit !== UNLIMITED && used > limit) out.push({ key, used, limit });
  }
  return out;
}

// ── 5.7 health score ────────────────────────────────────────────────────────────
export function healthScore(input: { activeDays14: number; sales7d: number; setupDone: number; setupTotal: number; paymentOk: boolean; openTickets: number }): number {
  const s =
    30 * Math.min(1, input.activeDays14 / 14) +
    25 * Math.min(1, input.sales7d / 50) +
    15 * (input.setupTotal ? input.setupDone / input.setupTotal : 0) +
    15 * (input.paymentOk ? 1 : 0) +
    15 * (1 - Math.min(1, input.openTickets / 3));
  return Math.round(s);
}
export function healthBand(score: number): "healthy" | "at_risk" | "critical" {
  return score >= 70 ? "healthy" : score >= 40 ? "at_risk" : "critical";
}

// ── 5.9 platform roles ──────────────────────────────────────────────────────────
export type Permission = "catalogue.edit" | "applications.decide" | "billing.manage" | "tenants.control" | "support.access" | "support.emergency" | "team.manage" | "settings.edit" | "content.edit";
const ROLE_PERMS: Record<PlatformRole, Permission[]> = {
  owner: ["catalogue.edit", "applications.decide", "billing.manage", "tenants.control", "support.access", "support.emergency", "team.manage", "settings.edit", "content.edit"],
  finance: ["billing.manage"],
  support: ["support.access"],
  reviewer: ["applications.decide"],
  viewer: [],
};
export function roleCan(role: PlatformRole, perm: Permission): boolean {
  return ROLE_PERMS[role].includes(perm);
}
export const ROLE_LABEL: Record<PlatformRole, string> = { owner: "Owner", finance: "Finance", support: "Support", reviewer: "Reviewer", viewer: "Viewer" };

// ── 5.6 coupons ─────────────────────────────────────────────────────────────────
export function couponProblem(c: Coupon, planId: string, now: Date): string | null {
  if (!c.active) return "Coupon is turned off";
  if (new Date(c.startsAt) > now) return "Coupon has not started yet";
  if (c.endsAt && new Date(c.endsAt) < now) return "Coupon has expired";
  if (c.redeemed >= c.maxRedemptions) return "Redemption limit reached";
  if (c.planIds.length && !c.planIds.includes(planId)) return "Not valid for this plan";
  return null;
}
export function couponDiscount(c: Coupon, amount: Paisa): Paisa {
  return c.kind === "percent" ? Math.round((amount * c.value) / 100) : Math.min(amount, c.value);
}

// ── metrics ─────────────────────────────────────────────────────────────────────
const PAYING: LifecycleStatus[] = ["active", "past_due"];
/** Monthly recurring revenue of one shop (yearly plans count as price/12) plus monthly add-ons. */
export function tenantMrr(t: Tenant, db: Pick<MockDb, "planVersions" | "addons">): Paisa {
  if (!PAYING.includes(t.status)) return 0;
  const pv = db.planVersions.find(v => v.id === t.planVersionId);
  const base = !pv ? 0 : t.billingCycle === "year" ? Math.round(pv.priceYear / 12) : pv.priceMonth;
  const addons = t.addons.reduce((s, a) => {
    const def = db.addons.find(d => d.id === a.addonId);
    if (!def || def.billing === "once") return s;
    return s + (def.billing === "year" ? Math.round(def.price / 12) : def.price) * a.qty;
  }, 0);
  return base + addons;
}

export function tenantHealth(t: Tenant, db: Pick<MockDb, "platform">): number {
  const h = t.health ?? { activeDays14: 0, sales7d: 0, setupDone: 0, setupTotal: 8 };
  const openTickets = db.platform.tickets.filter(x => x.tenantId === t.id && x.status !== "solved").length;
  return healthScore({ ...h, paymentOk: !["past_due", "restricted", "suspended"].includes(t.status), openTickets });
}

export function latestVersion(versions: PlanVersion[], planId: string): PlanVersion | undefined {
  return versions.filter(v => v.planId === planId).sort((a, b) => b.version - a.version)[0];
}

/** Shops on a plan version that would exceed a set of limits. */
export function overLimitShops(tenants: Tenant[], versionIds: string[], limits: PlanVersion["limits"]): Tenant[] {
  return tenants.filter(t => versionIds.includes(t.planVersionId) && downgradeBlockers(t.usage, limits).length > 0);
}

// ── announcements targeting ─────────────────────────────────────────────────────
/** Whether an announcement is live for a shop. Specific shops win over filters; empty filters match everyone. */
export function announcementMatches(a: Announcement, t: Tenant, db: Pick<MockDb, "planVersions">, now: Date): boolean {
  if (new Date(a.startsAt) > now || (a.endsAt && new Date(a.endsAt) < now)) return false;
  const g = a.target;
  if (g.tenantIds.length) return g.tenantIds.includes(t.id);
  const planId = db.planVersions.find(v => v.id === t.planVersionId)?.planId ?? "";
  return (!g.plans.length || g.plans.includes(planId)) && (!g.verticals.length || g.verticals.includes(t.vertical)) &&
    (!g.statuses.length || g.statuses.includes(t.status)) && (!g.districts.length || g.districts.includes(t.district));
}
