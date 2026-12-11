// The @TenantRoute checks, in pipeline order: entitlement → lifecycle → permission.
import { DEFAULT_PLAN_VERSIONS } from "@devengine/core/entitlements/plans";
import { resolveEntitlements, type LifecycleStatus } from "@devengine/core/entitlements/resolver";
import { describe, expect, it } from "vitest";
import type { TenantState } from "../src/modules/tenancy/entitlements.service.js";
import { check, permissionsOf, supportMayDo } from "../src/modules/tenancy/tenant.guard.js";

const starter = DEFAULT_PLAN_VERSIONS.find((v) => v.id === "pv_starter_1")!;

const state = (status: LifecycleStatus, paused: string[] = [], usage: Record<string, number> = {}) =>
  ({
    usage,
    effective: resolveEntitlements({ planVersion: starter, status, paused: paused as never }),
    catalog: { plans: [], versions: [], addons: [], features: paused.map((key) => ({ key, pausedReason: "maintenance" })) },
  }) as unknown as TenantState;

const code = (fn: () => void) => {
  try {
    fn();
    return "ok";
  } catch (e) {
    return (e as { code: string }).code;
  }
};

describe("tenant route checks", () => {
  it("feature not in the plan → feature_locked", () => {
    expect(code(() => check({ feature: "hr.payroll" }, state("active"), "all"))).toBe("feature_locked");
    expect(code(() => check({ feature: "pos.core" }, state("active"), "all"))).toBe("ok");
  });

  it("globally paused → feature_paused, with the reason", () => {
    expect(code(() => check({ feature: "pos.core" }, state("active", ["pos.core"]), "all"))).toBe("feature_paused");
  });

  it("restricted shop: reads work, writes → tenant_read_only", () => {
    expect(code(() => check({ feature: "pos.core" }, state("restricted"), "all"))).toBe("ok");
    expect(code(() => check({ feature: "pos.core", write: true }, state("restricted"), "all"))).toBe("tenant_read_only");
  });

  it("suspended shop → tenant_locked", () => {
    expect(code(() => check({ feature: "pos.core" }, state("suspended"), "all"))).toBe("tenant_locked");
  });

  it("role without the permission → forbidden; owners have every permission", () => {
    const cashier = permissionsOf({ id: "m", userId: "u", roleId: "role_cashier", isOwner: false, branchIds: null });
    expect(cashier).not.toBe("all");
    expect(code(() => check({ permission: "settings.edit" }, state("active"), cashier))).toBe("forbidden");
    expect(permissionsOf({ id: "m", userId: "u", roleId: "role_cashier", isOwner: true, branchIds: null })).toBe("all");
  });

  it("refuses one more of a counted thing at the plan limit", () => {
    const max = starter.limits["limit.staff"]!;
    expect(code(() => check({ limit: "limit.staff" }, state("active", [], { "limit.staff": max - 1 }), "all"))).toBe("ok");
    expect(code(() => check({ limit: "limit.staff" }, state("active", [], { "limit.staff": max }), "all"))).toBe("limit_reached");
  });

  it("lets support move money only in an emergency session", () => {
    expect(code(() => supportMayDo({ money: true }, false))).toBe("forbidden");
    expect(code(() => supportMayDo({ money: true }, true))).toBe("ok");
    expect(code(() => supportMayDo({ write: true }, false))).toBe("ok");
  });
});
