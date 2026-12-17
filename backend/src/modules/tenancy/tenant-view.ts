import type { BranchView } from "@devengine/contracts/staff";
import type { TenantView } from "@devengine/contracts/context";
import { mediaUrl } from "../../storage/media-url.js";

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

/** The columns of a `tenants` row this view needs (kept here so modules don't import Prisma types). */
type TenantRow = {
  id: string; slug: string; nameEn: string; nameBn: string | null; status: string; vertical: string; district: string | null;
  ownerName: string | null; ownerPhone: string | null; defaultLang: string; logoKey: string | null; faviconKey: string | null; planVersionId: string | null;
  pendingPlanVersionId: string | null; trialEndsAt: Date | null; currentPeriodEnd: Date | null; createdAt: Date;
};

export function tenantView(t: TenantRow): TenantView {
  return {
    id: t.id,
    slug: t.slug,
    nameEn: t.nameEn,
    nameBn: t.nameBn,
    status: t.status,
    vertical: t.vertical,
    district: t.district,
    ownerName: t.ownerName,
    ownerPhone: t.ownerPhone,
    logo: mediaUrl(t.logoKey),
    favicon: mediaUrl(t.faviconKey),
    defaultLang: t.defaultLang,
    planVersionId: t.planVersionId,
    pendingPlanVersionId: t.pendingPlanVersionId,
    trialEndsAt: iso(t.trialEndsAt),
    currentPeriodEnd: iso(t.currentPeriodEnd),
    createdAt: t.createdAt.toISOString(),
  };
}

type BranchRow = { id: string; code: string; nameEn: string; nameBn: string | null; kind: string; address: string; district: string; phone: string; archivedAt: Date | null };
export const branchView = (b: BranchRow): BranchView => ({ id: b.id, code: b.code, nameEn: b.nameEn, nameBn: b.nameBn, kind: b.kind as BranchView["kind"], address: b.address, district: b.district, phone: b.phone, archivedAt: b.archivedAt?.toISOString() ?? null });
