// Staff, roles and permissions (docs/phase-G §5.1). One check everywhere:
// roleAllows(key) && entitlement allows featureFor(key) && the lifecycle allows writes  →  useCan(key).
import { audit, fail, uid, type Ctx } from "./base";
import type { Member, Permission, Role, ShopDb } from "./types";
import { ALL_PERMISSIONS, normPhone, roleAllows, systemRoles } from "@devengine/core/team/permissions";

// The permission catalogue, system roles and phone rules live in @devengine/core (shared with the backend).
export { ALL_PERMISSIONS, PERMISSION_FEATURE, PERM_MODULES, featureFor, normPhone, roleAllows, systemRoles, type PermAction, type PermModule } from "@devengine/core/team/permissions";

export const roleOf = (db: Pick<ShopDb, "roles">, m: Pick<Member, "roleId"> | undefined) => (m ? db.roles.find(r => r.id === m.roleId) : undefined);
export const memberAllows = (db: Pick<ShopDb, "roles">, m: Member | undefined, key: Permission) => !!m && m.status === "active" && (m.owner || roleAllows(roleOf(db, m), key));
/** Branches a member may pick (empty list = all). */
export const memberBranches = (m: Member | undefined, all: string[]) => (!m || m.owner || m.branchIds.length === 0 ? all : all.filter(b => m.branchIds.includes(b)));
export const memberName = (db: Pick<ShopDb, "members">, id: string) => db.members.find(m => m.id === id)?.name ?? (id === "online" ? "Online store" : id);

// ── members ──────────────────────────────────────────────────────────────────────

export type InviteInput = { name: string; phone: string; email?: string; roleId: string; branchIds: string[] };
export function inviteMemberTx(db: ShopDb, input: InviteInput, ctx: Ctx, opts: { maxStaff: number }): ShopDb {
  const name = input.name.trim();
  if (!name) fail("invalid", "Enter the person's name");
  const phone = normPhone(input.phone);
  if (!phone) fail("invalid", "Enter a valid Bangladeshi mobile number (01XXXXXXXXX)");
  if (input.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email.trim())) fail("invalid", "Check the email address");
  if (db.members.some(m => m.phone === phone && m.status !== "deactivated")) fail("duplicate", "Someone with this phone number is already on your team");
  if (!db.roles.some(r => r.id === input.roleId)) fail("invalid", "Choose a role");
  if (input.roleId === "role_owner") fail("invalid", "A shop has one owner. Transfer ownership through support.");
  const seats = db.members.filter(m => m.status !== "deactivated").length;
  if (opts.maxStaff >= 0 && seats + 1 > opts.maxStaff) fail("limit_reached", `Your plan allows ${opts.maxStaff} staff. Upgrade or deactivate someone first.`);
  const m: Member = {
    id: uid("mem"), name, phone: phone!, email: input.email?.trim() || undefined, roleId: input.roleId, branchIds: input.branchIds,
    status: "invited", pin: "", createdAt: ctx.now.toISOString(), invitedBy: ctx.by, lastActiveAt: null,
  };
  const d = { ...db, members: [...db.members, m] };
  audit(d, ctx, "staff.invite", name, { detail: `${phone} · ${roleOf(db, m)?.name ?? m.roleId}` });
  return d;
}

export type MemberPatch = Partial<Pick<Member, "name" | "email" | "roleId" | "branchIds">>;
export function updateMemberTx(db: ShopDb, id: string, patch: MemberPatch, ctx: Ctx): ShopDb {
  const m = db.members.find(x => x.id === id) ?? fail("not_found", "Staff member not found");
  if (m.owner && patch.roleId && patch.roleId !== m.roleId) fail("invalid", "The owner's role can't change");
  if (patch.roleId === "role_owner" && !m.owner) fail("invalid", "A shop has one owner");
  if (patch.roleId && !db.roles.some(r => r.id === patch.roleId)) fail("invalid", "Choose a role");
  const d = { ...db, members: db.members.map(x => (x.id === id ? { ...x, ...patch, name: (patch.name ?? x.name).trim() || x.name } : x)) };
  const changes = [patch.roleId && patch.roleId !== m.roleId ? `role → ${roleOf(db, { roleId: patch.roleId })?.name}` : "", patch.branchIds ? `branches → ${patch.branchIds.length || "all"}` : ""].filter(Boolean).join(", ");
  audit(d, ctx, "staff.update", m.name, { detail: changes || undefined });
  return d;
}

export function setMemberStatusTx(db: ShopDb, id: string, status: "active" | "deactivated", ctx: Ctx, opts: { maxStaff: number }): ShopDb {
  const m = db.members.find(x => x.id === id) ?? fail("not_found", "Staff member not found");
  if (m.owner) fail("invalid", "The owner can't be deactivated");
  if (status === "active" && m.status === "deactivated") {
    const seats = db.members.filter(x => x.status !== "deactivated").length;
    if (opts.maxStaff >= 0 && seats + 1 > opts.maxStaff) fail("limit_reached", `Your plan allows ${opts.maxStaff} staff.`);
  }
  const next: Member["status"] = status === "active" && !m.pin ? "invited" : status;
  const d = { ...db, members: db.members.map(x => (x.id === id ? { ...x, status: next } : x)) };
  audit(d, ctx, status === "active" ? "staff.reactivate" : "staff.deactivate", m.name);
  return d;
}

/** Demo stand-in for the invite link: the person opens it, sets a 4–6 digit PIN and becomes active. */
export function acceptInviteTx(db: ShopDb, id: string, pin: string, ctx: Ctx): ShopDb {
  const m = db.members.find(x => x.id === id) ?? fail("not_found", "Invite not found");
  if (m.status !== "invited") fail("state", "This invite was already used");
  checkPin(db, pin, id);
  const d = { ...db, members: db.members.map(x => (x.id === id ? { ...x, status: "active" as const, pin, lastActiveAt: ctx.now.toISOString() } : x)) };
  audit(d, { ...ctx, by: m.name }, "staff.joined", m.name);
  return d;
}

function checkPin(db: ShopDb, pin: string, selfId: string) {
  if (!/^\d{4,6}$/.test(pin)) fail("invalid", "The PIN must be 4 to 6 digits");
  if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) fail("invalid", "Pick a PIN that's harder to guess");
  if (db.members.some(m => m.id !== selfId && m.status === "active" && m.pin === pin)) fail("duplicate", "Another staff member uses this PIN: choose a different one");
}

export function setPinTx(db: ShopDb, id: string, pin: string, ctx: Ctx): ShopDb {
  const m = db.members.find(x => x.id === id) ?? fail("not_found", "Staff member not found");
  checkPin(db, pin, id);
  const d = { ...db, members: db.members.map(x => (x.id === id ? { ...x, pin } : x)) };
  audit(d, ctx, "staff.pin_reset", m.name);
  return d;
}

// ── roles ────────────────────────────────────────────────────────────────────────
export function saveRoleTx(db: ShopDb, role: Omit<Role, "system" | "id"> & { id?: string }, ctx: Ctx): { db: ShopDb; id: string } {
  const name = role.name.trim();
  if (!name) fail("invalid", "Name the role");
  const existing = role.id ? db.roles.find(r => r.id === role.id) : undefined;
  if (existing?.system) fail("invalid", "System roles can't be edited. Duplicate it instead.");
  if (db.roles.some(r => r.id !== role.id && r.name.trim().toLowerCase() === name.toLowerCase())) fail("duplicate", "A role with this name exists");
  if (role.discountLimitPct < 0 || role.discountLimitPct > 100) fail("invalid", "Discount limit must be 0 to 100%");
  const permissions = [...new Set(role.permissions.filter(p => ALL_PERMISSIONS.includes(p)))];
  const id = existing?.id ?? uid("role");
  const row: Role = { id, name, nameBn: role.nameBn.trim() || name, system: false, permissions, discountLimitPct: role.discountLimitPct };
  const d = { ...db, roles: existing ? db.roles.map(r => (r.id === id ? row : r)) : [...db.roles, row] };
  audit(d, ctx, existing ? "role.update" : "role.create", name, { detail: `${permissions.length} permissions` });
  return { db: d, id };
}

export function deleteRoleTx(db: ShopDb, id: string, ctx: Ctx): ShopDb {
  const r = db.roles.find(x => x.id === id) ?? fail("not_found", "Role not found");
  if (r.system) fail("invalid", "System roles can't be deleted");
  const n = db.members.filter(m => m.roleId === id && m.status !== "deactivated").length;
  if (n) fail("state", `${n} staff ${n === 1 ? "member has" : "members have"} this role. Move them to another role first.`);
  const d = { ...db, roles: db.roles.filter(x => x.id !== id) };
  audit(d, ctx, "role.delete", r.name);
  return d;
}

// ── manager PIN override ─────────────────────────────────────────────────────────
/**
 * A cashier action that needs a higher permission: an active member whose role has `permission` enters their PIN.
 * Grants that one action only. Both people are written to the audit log.
 */
export function pinApprover(db: ShopDb, pin: string, permission: Permission): Member | null {
  return db.members.find(m => m.status === "active" && m.pin && m.pin === pin && memberAllows(db, m, permission)) ?? null;
}
export function logOverrideTx(db: ShopDb, approver: Member, permission: Permission, reason: string, ctx: Ctx): ShopDb {
  const d = { ...db };
  audit(d, ctx, "pin.override", permission, { detail: `${reason} · approved by ${approver.name}` });
  return d;
}

/** Seed / migration: the owner plus the two demo staff the seeded sales are attributed to (s2 cashier, s3 manager). */
export function defaultTeam(owner: { name: string; phone: string }, now: string, invites: ShopDb["invites"] = []): Pick<ShopDb, "members" | "roles"> {
  const ROLE: Record<string, string> = { manager: "role_manager", cashier: "role_cashier", stock: "role_inventory" };
  const members: Member[] = [
    { id: "s1", name: owner.name, phone: owner.phone || "+8801700000000", roleId: "role_owner", branchIds: [], status: "active", pin: "1234", owner: true, createdAt: now, lastActiveAt: now },
    { id: "s2", name: "Arif Hasan", phone: "+8801712345678", roleId: "role_cashier", branchIds: [], status: "active", pin: "2580", createdAt: now, lastActiveAt: now },
    { id: "s3", name: "Shirin Sultana", phone: "+8801812345679", roleId: "role_manager", branchIds: [], status: "active", pin: "1357", createdAt: now, lastActiveAt: now },
    ...invites.map((iv, i) => ({ id: `inv${i + 1}`, name: iv.phone, phone: normPhone(iv.phone) ?? iv.phone, roleId: ROLE[iv.role] ?? "role_cashier", branchIds: [], status: "invited" as const, pin: "", createdAt: iv.at })),
  ];
  return { members, roles: systemRoles() };
}
