import type { ApplicationMessageView, ApplicationStatus, ApplicationView, DeliveryView, DocView } from "@devengine/contracts/applications";
import type { Tx } from "../../db/tenant-db.js";
import { brandShort } from "../../common/brand.js";

/** What every view of an application needs with it. */
export const APPLICATION_PARTS = { files: { where: { status: "ready" }, orderBy: { createdAt: "asc" } }, messages: { orderBy: { at: "asc" } } } as const;

type Row = NonNullable<Awaited<ReturnType<typeof findApplication>>>;
export const findApplication = (tx: Tx, id: string) => tx.shopApplication.findUnique({ where: { id }, include: APPLICATION_PARTS });

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** With `review` it is the reviewer's view. The applicant hears from "DevEngine", not from a person by name. */
export const applicationView = (a: Row, review?: { decidedBy: string | null; sent: DeliveryView[] }): ApplicationView => ({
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
  checklist: review ? obj(a.checklist) : {},
  message: a.message,
  submittedAt: a.submittedAt.toISOString(),
  decidedAt: a.decidedAt?.toISOString() ?? null,
  approvedTenantId: a.approvedTenantId,
  docs: a.files.map((f) => ({ id: f.id, kind: f.kind as DocView["kind"], mime: f.mime, size: f.size, at: f.createdAt.toISOString() })),
  thread: a.messages.map((m) => ({ id: m.id, side: m.side as ApplicationMessageView["side"], author: m.side === "staff" && !review ? brandShort() : m.authorName, body: m.body, at: m.at.toISOString() })),
  ...(review ? { review } : {}),
});
