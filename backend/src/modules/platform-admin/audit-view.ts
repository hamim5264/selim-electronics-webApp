import type { AuditView } from "@devengine/contracts/platform";
import { isUuid } from "../../common/ids.js";
import type { Tx } from "../../db/tenant-db.js";
import { brandShort } from "../../common/brand.js";

export const ROLE_LABEL: Record<string, string> = { owner: "Owner", finance: "Finance", support: "Support", reviewer: "Reviewer", viewer: "Viewer" };
type Staff = { id: string; name: string; role: string };
/** "Hamim (Owner)" by the team member's id. */
export const staffNames = (staff: Staff[]): Map<string, string> => new Map(staff.map((s) => [s.id, `${s.name} (${ROLE_LABEL[s.role] ?? s.role})`]));

type Row = { id: string; at: Date; tenantId: string | null; actorKind: string; actorId: string | null; action: string; target: string | null; details: unknown };

const APPLICATION = "application:", MEMBER = "platform_user:";
/** Shop names of the applications that these lines are about, by the line's target. */
export async function applicationNames(tx: Tx, rows: { target: string | null }[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.flatMap((r) => (r.target?.startsWith(APPLICATION) ? [r.target.slice(APPLICATION.length)] : [])))].filter(isUuid);
  const apps = ids.length ? await tx.shopApplication.findMany({ where: { id: { in: ids } }, select: { id: true, businessName: true } }) : [];
  return new Map(apps.map((a) => [APPLICATION + a.id, a.businessName]));
}

export const auditView = (a: Row, names: Map<string, string>, apps: Map<string, string>): AuditView => ({
  id: a.id,
  at: a.at.toISOString(),
  tenantId: a.tenantId,
  actorKind: a.actorKind,
  actor:
    a.actorKind === "platform" ? (names.get(a.actorId ?? "") ?? `${brandShort()} staff`)
    : a.actorKind === "support" ? `${names.get(a.actorId ?? "") ?? `${brandShort()} staff`} · support`
    : a.actorKind === "system" ? "System"
    : a.actorKind === "user" ? "Shop owner"
    : a.actorKind === "member" ? "Shop staff"
    : a.actorKind,
  action: a.action,
  target: a.target,
  about: apps.get(a.target ?? "") ?? (a.target?.startsWith(MEMBER) ? names.get(a.target.slice(MEMBER.length)) : undefined) ?? null,
  details: a.details,
});
