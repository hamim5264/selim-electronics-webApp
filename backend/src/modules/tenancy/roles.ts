import type { RoleView } from "@devengine/contracts/staff";
import { systemRole, systemRoles } from "@devengine/core/team/permissions";
import type { Tx } from "../../db/tenant-db.js";

type Row = NonNullable<Awaited<ReturnType<Tx["role"]["findFirst"]>>>;
export const roleView = (r: Row): RoleView => ({ id: r.id, name: r.name, nameBn: r.nameBn, system: false, permissions: r.permissions, discountLimitPct: Number(r.discountLimitPct) });
export const customRoles = async (tx: Tx): Promise<RoleView[]> => (await tx.role.findMany({ where: { archivedAt: null }, orderBy: { id: "asc" } })).map(roleView);

/** A member's role: DevEngine's own ones, or one the shop made. An unknown role allows nothing. */
export const roleOf = (custom: RoleView[], id: string): RoleView | undefined => systemRole(id) ?? custom.find((r) => r.id === id);
export const everyRole = (custom: RoleView[]): RoleView[] => [...systemRoles(), ...custom];
