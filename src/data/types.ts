// Shared domain types. They mirror the phase-H database rows (snake_case → camelCase).
// Money is always an integer number of paisa (৳1 = 100 paisa).

import type { FeatureKey, LimitKey } from "../entitlements/catalogue";
import type { LifecycleStatus } from "../entitlements/resolver";

export type Paisa = number;
export type ISODate = string;

export type Vertical = "electronics" | "fashion" | "pharmacy" | "grocery" | "wholesale" | "general";

export type PlanVisibility = "public" | "private" | "legacy";

export type Plan = {
  id: string;
  slug: string;
  nameEn: string;
  nameBn: string;
  visibility: PlanVisibility;
  sort: number;
  badge?: string;
  archivedAt?: ISODate | null;
};

export type PlanVersion = {
  id: string;
  planId: string;
  version: number;
  priceMonth: Paisa;
  priceYear: Paisa;
  setupFee: Paisa;
  trialDays: number;
  overageAllowed: boolean;
  features: FeatureKey[];
  limits: Partial<Record<LimitKey, number>>;
  createdAt: ISODate;
};

export type Addon = {
  id: string;
  key: string;
  nameEn: string;
  nameBn: string;
  billing: "month" | "year" | "once";
  price: Paisa;
  grantsFeatures: FeatureKey[];
  limitIncrements: Partial<Record<LimitKey, number>>;
  maxQty: number;
};

export type TenantAddon = { addonId: string; qty: number; startsAt: ISODate; endsAt?: ISODate | null };

export type TenantOverride = {
  id: string;
  kind: "feature" | "limit";
  key: FeatureKey | LimitKey;
  value: boolean | number;
  reason: string;
  expiresAt?: ISODate | null;
  createdBy: string;
  createdAt: ISODate;
  revokedAt?: ISODate | null;
};

export type Branch = {
  id: string;
  nameEn: string;
  nameBn: string;
  kind: "store" | "warehouse";
  district: string;
  isDefault?: boolean;
};

export type Register = { id: string; branchId: string; name: string };

export type Tenant = {
  id: string;
  slug: string;
  name: string;
  nameBn: string;
  vertical: Vertical;
  status: LifecycleStatus;
  planVersionId: string;
  addons: TenantAddon[];
  overrides: TenantOverride[];
  branches: Branch[];
  registers: Register[];
  usage: Partial<Record<LimitKey, number>>;
  ownerName: string;
  ownerPhone: string;
  district: string;
  trialEndsAt?: ISODate | null;
  currentPeriodEnd?: ISODate | null;
  createdAt: ISODate;
  /** demo-only: lightweight tenants exist only to fill Super Admin lists */
  demo?: "full" | "light";
};

export type MockSettings = {
  latencyMs: [number, number];
  errorRate: number; // 0..1
  clockOffsetDays: number;
};

export type MockDb = {
  schema: 2;
  plans: Plan[];
  planVersions: PlanVersion[];
  addons: Addon[];
  tenants: Tenant[];
  settings: MockSettings;
};

export type ListQuery = { q?: string; page?: number; limit?: number; sort?: string; filter?: Record<string, string> };
export type Page<T> = { data: T[]; page: number; limit: number; total: number };

export type ApiErrorCode = "feature_locked" | "limit_reached" | "read_only" | "not_found" | "conflict" | "network" | "server";
export class ApiError extends Error {
  code: ApiErrorCode;
  details?: Record<string, unknown>;
  constructor(code: ApiErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
