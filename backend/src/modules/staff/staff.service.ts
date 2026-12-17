import { noteProblem } from "../../common/errors/problems.js";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { ActivityPage, ActivityQuery, InviteDone, InviteInput, MemberUpdate, MemberView, RoleInput, RoleView, StaffView } from "@devengine/contracts/staff";
import { ALL_PERMISSIONS, featureFor, normPhone } from "@devengine/core/team/permissions";
import { newOpaqueToken, sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ENV, type Env } from "../../config/env.js";
import { isUniqueClash } from "../../db/errors.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import { setUsage } from "../../db/usage.js";
import { SMS_SENDER, type SmsSender } from "../auth/sms.js";
import { MAILER, type Mailer } from "../messaging/mail.js";
import { cursorId } from "../stock/stock.service.js";
import { People, type Person } from "../tenancy/people.js";
import { customRoles, everyRole, roleOf, roleView } from "../tenancy/roles.js";
import { assertBranches, auditAs, type Who } from "../tenancy/who.js";
import { lockStaff, seatsTaken } from "./seats.js";
import { brandShort } from "../../common/brand.js";

type MemberRow = NonNullable<Awaited<ReturnType<Tx["tenantMember"]["findFirst"]>>>;
type InviteRow = NonNullable<Awaited<ReturnType<Tx["invitation"]["findFirst"]>>>;
export const INVITE_DAYS = 7;

const OPEN = { acceptedAt: null, revokedAt: null };
const memberView = (m: MemberRow, p: Person | undefined): MemberView => ({
  id: m.id, userId: m.userId, name: p?.name ?? "", avatar: p?.avatar ?? null, phone: p?.phone ?? "", email: p?.email ?? null, roleId: m.isOwner ? "role_owner" : m.roleId, branchIds: m.branchIds, status: m.status as MemberView["status"], owner: m.isOwner, hasPin: !!m.pinHash,
  lastActiveAt: m.lastSeenAt?.toISOString() ?? null, createdAt: m.createdAt.toISOString(), invitedBy: null, expiresAt: null,
});
const inviteView = (i: InviteRow): MemberView => ({
  id: i.id, userId: null, name: i.name, avatar: null, phone: i.phone, email: i.email, roleId: i.roleId, branchIds: i.branchIds, status: "invited", owner: false, hasPin: false, lastActiveAt: null, createdAt: i.createdAt.toISOString(), invitedBy: i.byName, expiresAt: i.expiresAt.toISOString(),
});
const bad = (message: string, path: string) => new AppError("validation_failed", message, [{ path, message }]);

/**
 * Who works at a shop and what each may do. Nobody can give more than they have: a person who isn't the owner can't
 * hand out, or change somebody with, rights, a discount limit or branches beyond their own, and can't change themselves.
 */
@Injectable()
export class StaffService {
  private readonly log = new Logger("Staff");
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb, @Inject(People) private readonly people: People, @Inject(SMS_SENDER) private readonly sms: SmsSender, @Inject(MAILER) private readonly mailer: Mailer, @Inject(RateLimiter) private readonly limiter: RateLimiter, @Inject(ENV) private readonly env: Env,
  ) {}

  async list(): Promise<StaffView> {
    const r = await this.db.run(async (tx) => ({
      members: await tx.tenantMember.findMany({ orderBy: [{ isOwner: "desc" }, { createdAt: "asc" }] }), invites: await tx.invitation.findMany({ where: OPEN, orderBy: { createdAt: "asc" } }), roles: everyRole(await customRoles(tx)),
    }));
    const people = await this.people.find(r.members.map((m) => m.userId));
    return { members: [...r.members.map((m) => memberView(m, people.get(m.userId))), ...r.invites.map(inviteView)], roles: r.roles };
  }

  // ── inviting ──────────────────────────────────────────────────────────────────────────
  async invite(who: Who, i: InviteInput): Promise<InviteDone> {
    const phone = normPhone(i.phone);
    if (!phone) throw bad("Enter a valid Bangladeshi mobile number.", "phone");
    await this.slow(who, phone);
    const known = await this.people.byPhone(phone);
    const token = newOpaqueToken();
    try {
      const row = await this.db.run(async (tx) => {
        await lockStaff(tx, who.tenantId);
        const there = known && (await tx.tenantMember.findFirst({ where: { userId: known.id } }));
        if (there) throw new AppError("already_exists", there.status === "deactivated" ? "This person worked here before. Reactivate them in the list instead." : "Someone with this phone number is already on your team.", [{ path: "phone", message: "taken" }]);
        await this.mayGive(tx, who, i.roleId, i.branchIds);
        await this.takeSeat(tx, who);
        const data = await tx.invitation.create({ data: { id: newId(), tenantId: who.tenantId, name: i.name, phone, email: i.email ?? null, roleId: i.roleId, branchIds: i.branchIds, tokenHash: sha256(token), expiresAt: soon(), byId: who.userId, byName: who.name } });
        await auditAs(tx, who, "staff.invite", `member:${data.id}`, { role: i.roleId, branches: i.branchIds.length });
        return data;
      });
      return await this.sendInvite(who, row, token);
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "This number is already invited. Send that invitation again instead.", [{ path: "phone", message: "taken" }]);
      throw e;
    }
  }

  /** A new link; the old one stops working. */
  async resend(who: Who, id: string): Promise<InviteDone> {
    const token = newOpaqueToken();
    const before = await this.db.run((tx) => this.openInvite(tx, id));
    await this.slow(who, before.phone);
    const row = await this.db.run(async (tx) => {
      await lockStaff(tx, who.tenantId);
      const old = await this.openInvite(tx, id);
      await this.mayGive(tx, who, old.roleId, old.branchIds);
      await auditAs(tx, who, "staff.invite_again", `member:${id}`);
      return tx.invitation.update({ where: { id }, data: { tokenHash: sha256(token), expiresAt: soon() } });
    });
    return this.sendInvite(who, row, token);
  }

  revoke(who: Who, id: string): Promise<void> {
    return this.db.run(async (tx) => {
      await lockStaff(tx, who.tenantId);
      await this.openInvite(tx, id);
      await tx.invitation.update({ where: { id }, data: { revokedAt: new Date() } });
      await setUsage(tx, who.tenantId, "limit.staff", await seatsTaken(tx));
      await auditAs(tx, who, "staff.invite_revoke", `member:${id}`);
    });
  }

  private async openInvite(tx: Tx, id: string): Promise<InviteRow> {
    const i = await tx.invitation.findFirst({ where: { id, ...OPEN } });
    if (!i) throw new AppError("not_found", "This invitation isn't open any more.");
    return i;
  }
  private async slow(who: Who, phone: string): Promise<void> {
    await this.limiter.hit(`invite:${who.tenantId}`, 60, 3600, "Too many invitations in an hour. Please wait.");
    await this.limiter.hit(`invite-to:${sha256(phone)}`, 5, 3600, "This person was invited several times in the last hour. Please wait.");
  }

  /** DevEngine's own message: it doesn't cost the shop an SMS. The person who invites also sees the link, to pass it on. */
  private async sendInvite(who: Who, row: InviteRow, token: string): Promise<InviteDone> {
    const shop = (await this.db.run((tx) => tx.tenant.findFirstOrThrow({ where: { id: who.tenantId }, select: { nameEn: true } }))).nameEn;
    const link = `${this.env.WEB_ORIGIN}/invite/${token}`;
    const tried = async (live: boolean, f: () => Promise<unknown>): Promise<"sent" | "failed" | "off"> => {
      try {
        await f();
        return live ? "sent" : "off";
      } catch (err) {
        this.log.warn({ tenantId: who.tenantId, invitation: row.id, err: (err as Error).name }, "an invitation could not be sent");
        noteProblem({ source: "server", place: "Invitation to a team", err, tenantId: who.tenantId });
        return "failed";
      }
    };
    const sms = await tried(this.sms.live, () => this.sms.send(row.phone, `${shop} invited you to join their shop on ${brandShort()}. Open within ${INVITE_DAYS} days: ${link}`, "notice"));
    const to = row.email;
    const email = to ? await tried(this.mailer.live, () => this.mailer.send({ to, subject: `${shop} invited you to join their team`, text: `Hello ${row.name},\n${who.name} invited you to work at ${shop} on ${brandShort()}. The link works for ${INVITE_DAYS} days.`, link: { href: link, label: "Join the team" } }, row.tokenHash)) : "off";
    return { member: inviteView(row), link, sms, email };
  }

  // ── changing people ───────────────────────────────────────────────────────────────────
  async update(who: Who, id: string, i: MemberUpdate): Promise<MemberView> {
    const r = await this.db.run(async (tx) => {
      await lockStaff(tx, who.tenantId);
      await this.mayGive(tx, who, i.roleId, i.branchIds);
      const invited = await tx.invitation.findFirst({ where: { id, ...OPEN } });
      if (invited) {
        await this.mayTouch(tx, who, invited);
        await auditAs(tx, who, "staff.update", `member:${id}`, { from: invited.roleId, to: i.roleId, branches: i.branchIds.length });
        return inviteView(await tx.invitation.update({ where: { id }, data: i }));
      }
      const m = await this.member(tx, who, id);
      await auditAs(tx, who, "staff.update", `member:${id}`, { from: m.roleId, to: i.roleId, branches: i.branchIds.length });
      return tx.tenantMember.update({ where: { id }, data: i });
    });
    return "owner" in r ? r : this.one(r);
  }

  async setStatus(who: Who, id: string, active: boolean): Promise<MemberView> {
    return this.one(await this.db.run(async (tx) => {
      await lockStaff(tx, who.tenantId);
      const m = await this.member(tx, who, id);
      if ((m.status === "active") === active) return m;
      if (active) {
        await this.mayGive(tx, who, m.roleId, m.branchIds); // the role may be gone, or a branch closed meanwhile
        await this.takeSeat(tx, who);
      } else await tx.pushToken.deleteMany({ where: { memberId: id } });
      const row = await tx.tenantMember.update({ where: { id }, data: { status: active ? "active" : "deactivated" } });
      await setUsage(tx, who.tenantId, "limit.staff", await seatsTaken(tx));
      await auditAs(tx, who, active ? "staff.reactivate" : "staff.deactivate", `member:${id}`);
      return row;
    }));
  }

  private async one(m: MemberRow): Promise<MemberView> {
    return memberView(m, (await this.people.find([m.userId])).get(m.userId));
  }
  private async member(tx: Tx, who: Who, id: string): Promise<MemberRow> {
    const m = await tx.tenantMember.findFirst({ where: { id } });
    if (!m) throw new AppError("not_found", "Staff member not found.");
    if (m.isOwner) throw new AppError("forbidden", "The owner can't be changed here. Transfer ownership through support.", { reason: "owner" });
    if (m.userId === who.userId) throw new AppError("forbidden", "You can't change your own role or access. Ask the owner.", { reason: "self" });
    await this.mayTouch(tx, who, m);
    return m;
  }

  // ── what somebody did ─────────────────────────────────────────────────────────────────
  activity(id: string, q: ActivityQuery): Promise<ActivityPage> {
    return this.db.run(async (tx) => {
      const m = await tx.tenantMember.findFirst({ where: { id }, select: { userId: true } });
      if (!m) throw new AppError("not_found", "Staff member not found.");
      const rows = await tx.auditLog.findMany({ where: { actorId: m.userId, actorKind: "member", ...(q.cursor ? { id: { lt: cursorId(q.cursor) } } : {}) }, orderBy: { id: "desc" }, take: q.limit + 1 });
      const page = rows.slice(0, q.limit);
      return { items: page.map((a) => ({ id: a.id, at: a.at.toISOString(), action: a.action, target: a.target, details: a.details as Record<string, unknown> })), nextCursor: rows.length > q.limit ? page[page.length - 1].id : null };
    });
  }

  // ── roles ─────────────────────────────────────────────────────────────────────────────
  async saveRole(who: Who, i: RoleInput, id?: string): Promise<RoleView> {
    const permissions = [...new Set(i.permissions)].filter((p) => ALL_PERMISSIONS.includes(p));
    const data = { name: i.name, nameBn: i.nameBn || i.name, permissions, discountLimitPct: i.discountLimitPct };
    try {
      return await this.db.run(async (tx) => {
        await lockStaff(tx, who.tenantId);
        const old = id ? await this.role(tx, id) : null;
        if (everyRole([]).some((r) => r.name.toLowerCase() === i.name.toLowerCase())) throw new AppError("already_exists", "A role with this name exists.", [{ path: "name", message: "taken" }]);
        // A right that was there before a downgrade may stay; it does nothing without its feature.
        const locked = permissions.find((p) => !old?.permissions.includes(p) && featureFor(p) && !who.has(featureFor(p)!));
        if (locked) throw new AppError("feature_locked", "Your plan doesn't include what this permission is for.", { feature: featureFor(locked), permission: locked });
        if (old) within(who, roleView(old));
        within(who, { ...data, permissions });
        const row = id ? await tx.role.update({ where: { id }, data }) : await tx.role.create({ data: { id: newId(), tenantId: who.tenantId, ...data } });
        await auditAs(tx, who, id ? "role.update" : "role.create", `role:${row.id}`, { name: row.name, permissions, discountLimitPct: i.discountLimitPct });
        return roleView(row);
      });
    } catch (e) {
      if (isUniqueClash(e)) throw new AppError("already_exists", "A role with this name exists.", [{ path: "name", message: "taken" }]);
      throw e;
    }
  }

  deleteRole(who: Who, id: string): Promise<void> {
    return this.db.run(async (tx) => {
      await lockStaff(tx, who.tenantId);
      const r = await this.role(tx, id);
      within(who, roleView(r));
      const n = (await tx.tenantMember.count({ where: { roleId: id, status: { not: "deactivated" } } })) + (await tx.invitation.count({ where: { roleId: id, ...OPEN } }));
      if (n) throw new AppError("validation_failed", `${n} ${n === 1 ? "person has" : "people have"} this role. Give them another role first.`, { reason: "role_in_use", count: n });
      await tx.role.update({ where: { id }, data: { archivedAt: new Date() } });
      await auditAs(tx, who, "role.delete", `role:${id}`, { name: r.name });
    });
  }

  private async role(tx: Tx, id: string) {
    const r = await tx.role.findFirst({ where: { id, archivedAt: null } });
    if (!r) throw new AppError("not_found", "Role not found.");
    return r;
  }

  // ── limits ────────────────────────────────────────────────────────────────────────────
  private async takeSeat(tx: Tx, who: Who): Promise<void> {
    const used = await seatsTaken(tx), max = who.max("limit.staff");
    if (max !== undefined && used + 1 > max) throw new AppError("limit_reached", `Your plan allows ${max} staff. Upgrade, or deactivate someone first.`, { limit: "limit.staff", used, max });
    await setUsage(tx, who.tenantId, "limit.staff", used + 1);
  }
  /** This role at these branches is something `who` may hand out. */
  private async mayGive(tx: Tx, who: Who, roleId: string, branchIds: string[]): Promise<void> {
    if (roleId === "role_owner") throw bad("A shop has one owner. Transfer ownership through support.", "roleId");
    const r = roleOf(await customRoles(tx), roleId);
    if (!r) throw bad("Choose a role.", "roleId");
    within(who, r);
    if (who.branchIds && !branchIds.length) throw new AppError("forbidden", "You don't work at every branch, so pick the branches.", { reason: "branch_scope" });
    if (branchIds.length) await assertBranches(tx, who, branchIds);
  }
  /** Somebody with more rights, or at other branches, isn't theirs to change. */
  private async mayTouch(tx: Tx, who: Who, m: { roleId: string; branchIds: string[] }): Promise<void> {
    const r = roleOf(await customRoles(tx), m.roleId);
    if (r) within(who, r);
    if (who.branchIds && (!m.branchIds.length || m.branchIds.some((b) => !who.branchIds!.includes(b)))) throw new AppError("forbidden", "This person also works at branches you don't.", { reason: "branch_scope" });
  }
}

const soon = () => new Date(Date.now() + INVITE_DAYS * 86_400_000);
/** The role holds nothing that `who` lacks. The owner has everything. */
function within(who: Who, r: Pick<RoleView, "permissions" | "discountLimitPct">): void {
  if (who.isOwner) return;
  const more = r.permissions.filter((p) => !who.can(p));
  if (more.length || r.discountLimitPct > who.discountLimitPct) throw new AppError("forbidden", "This role can do more than yours. Only the owner can give or change it.", { reason: "above_own_role", permissions: more.slice(0, 5) });
}
