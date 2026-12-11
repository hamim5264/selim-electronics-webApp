import type { SupportSessionView } from "@devengine/contracts/access";

export type SupportRow = {
  id: string; tenantId: string; staffName: string; reason: string; emergency: boolean; status: string;
  requestedAt: Date; startsAt: Date | null; endsAt: Date | null; endedAt: Date | null;
};

/** An active session past its end time reads as ended (no job needed to close it). */
export function supportView(r: SupportRow, now = Date.now()): SupportSessionView {
  const expired = r.status === "active" && !!r.endsAt && r.endsAt.getTime() <= now;
  return {
    id: r.id,
    tenantId: r.tenantId,
    staffName: r.staffName,
    reason: r.reason,
    emergency: r.emergency,
    status: (expired ? "ended" : r.status) as SupportSessionView["status"],
    requestedAt: r.requestedAt.toISOString(),
    startsAt: r.startsAt?.toISOString() ?? null,
    endsAt: r.endsAt?.toISOString() ?? null,
    endedAt: (expired ? r.endsAt : r.endedAt)?.toISOString() ?? null,
  };
}

/** How long a session lasts once it starts. */
export const SUPPORT_SESSION_MS = 60 * 60_000;
