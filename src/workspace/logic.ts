// Pure Super Admin business rules (docs/phase-B-super-admin.md §5). No React, no store:
// phase H copies these into the Worker so the API and the UI agree.
import { LIMIT_KEYS, UNLIMITED, type LimitKey } from "../entitlements/catalogue";
import type { LifecycleStatus } from "../entitlements/resolver";
import { audienceMatches, allowedTransitions, downgradeBlockers, platformRoleCan, type Blocker, type PlatformPermission } from "@devengine/core/platform/rules";
export { allowedTransitions, downgradeBlockers, type Blocker };
export { couponDiscount, couponProblem, prorate, type Proration } from "@devengine/core/platform/billing";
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

export const TRANSITION_VERB: Partial<Record<LifecycleStatus, string>> = {
  trialing: "Approve & start trial", active: "Reactivate", past_due: "Mark past due", restricted: "Restrict (read-only)",
  suspended: "Suspend", closed: "Close shop", rejected: "Reject",
};

// ── 5.7 health score ────────────────────────────────────────────────────────────
export { healthBand, healthScore } from "@devengine/core/platform/health";
import { healthScore } from "@devengine/core/platform/health";

// ── 5.9 platform roles ──────────────────────────────────────────────────────────
export type Permission = PlatformPermission;
export function roleCan(role: PlatformRole, perm: Permission): boolean {
  return platformRoleCan(role, perm);
}
export const ROLE_LABEL: Record<PlatformRole, string> = { owner: "Owner", finance: "Finance", support: "Support", reviewer: "Reviewer", viewer: "Viewer" };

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

/** Out of 100. In API mode a shop without `health` hasn't been counted yet: the screens show a dash for it. */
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
  return audienceMatches(a.target, { id: t.id, planId: db.planVersions.find(v => v.id === t.planVersionId)?.planId ?? "", vertical: t.vertical, status: t.status, district: t.district });
}
