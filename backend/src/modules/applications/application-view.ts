import type { ApplicationStatus, ApplicationView } from "@devengine/contracts/applications";

type Row = {
  id: string;
  businessName: string;
  slug: string;
  ownerName: string;
  phone: string;
  email: string | null;
  vertical: string;
  district: string | null;
  address: string | null;
  requestedPlanId: string;
  status: string;
  details: unknown;
  checklist: unknown;
  message: string | null;
  submittedAt: Date;
  decidedAt: Date | null;
  approvedTenantId: string | null;
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export const applicationView = (a: Row): ApplicationView => ({
  id: a.id,
  businessName: a.businessName,
  slug: a.slug,
  ownerName: a.ownerName,
  phone: a.phone,
  email: a.email,
  vertical: a.vertical,
  district: a.district,
  address: a.address,
  requestedPlanId: a.requestedPlanId,
  status: a.status as ApplicationStatus,
  details: obj(a.details),
  checklist: obj(a.checklist),
  message: a.message,
  submittedAt: a.submittedAt.toISOString(),
  decidedAt: a.decidedAt?.toISOString() ?? null,
  approvedTenantId: a.approvedTenantId,
});
