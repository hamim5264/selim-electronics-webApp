import { Inject, Injectable } from "@nestjs/common";
import type { SupportRequestInput, SupportSessionView, SupportToken } from "@devengine/contracts/access";
import { PlatformSettingsSchema, type InviteCreated, type InviteInput, type MemberUpdateInput, type PlatformMemberView, type SettingsKey } from "@devengine/contracts/settings";
import { platformRoleCan, type PlatformPermission } from "@devengine/core/platform/rules";
import { ClsService } from "nestjs-cls";
import { ACCESS_TTL_SEC, TokenService } from "../../common/auth/token.service.js";
import type { RequestContext } from "../../common/context/request-context.js";
import { newOpaqueToken, sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { ENV, type Env } from "../../config/env.js";
import { audit } from "../../db/audit.js";
import { PlatformDb } from "../../db/platform-db.js";
import { readSettings, writeSetting } from "../../db/settings.js";
import type { JsonInput, Tx } from "../../db/tenant-db.js";
import { SUPPORT_SESSION_MS, supportView } from "../access/support-view.js";
import { revokeAllFor } from "../auth/sessions.js";
import { memberView } from "./team-view.js";

const INVITE_TTL_MS = 7 * 24 * 3600_000;
const SECTION_LABEL: Record<SettingsKey, string> = {
  general: "General", lifecycle: "Lifecycle", tax: "Tax", security: "Security", reservedSlugs: "Reserved slugs",
};

/**
 * Super Admin: support sessions into a shop (design §6.4), platform settings and the
 * DevEngine team (invites, roles, disabling). Every change is audited in the same transaction.
 */
@Injectable()
export class PlatformAccessService {
  constructor(
    @Inject(PlatformDb) private readonly db: PlatformDb,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ── support sessions ──────────────────────────────────────────────────────────────────
  supportFor(tenantId: string): Promise<SupportSessionView[]> {
    return this.db.run("support.list", async (tx) =>
      (await tx.supportSession.findMany({ where: { tenantId }, orderBy: { requestedAt: "desc" }, take: 50 })).map((r) => supportView(r)),
    );
  }

  /**
   * Asks the owner for access. An emergency session (support.emergency) starts at once,
   * without the owner, for 60 minutes and may move money; the owner sees it and can end it.
   */
  requestSupport(tenantId: string, input: SupportRequestInput): Promise<SupportSessionView> {
    this.assert(input.emergency ? "support.emergency" : "support.access");
    return this.db.run("support.request", async (tx) => {
      const t = await tx.tenant.findUnique({ where: { id: tenantId }, select: { id: true, status: true } });
      if (!t) throw new AppError("not_found", "Shop not found.");
      if (t.status === "closed" || t.status === "rejected") throw new AppError("version_conflict", "This shop is closed.");
      const open = (await tx.supportSession.findMany({ where: { tenantId, status: { in: ["requested", "active"] } } }))
        .map((r) => supportView(r))
        .find((v) => v.status !== "ended");
      if (open) throw new AppError("already_exists", "This shop already has an open support session.", { sessionId: open.id });

      const me = await tx.platformUser.findUnique({ where: { id: this.me() }, select: { name: true } });
      const now = new Date();
      const row = await tx.supportSession.create({
        data: {
          id: newId(), tenantId, staffId: this.me(), staffName: me?.name ?? "DevEngine support", reason: input.reason, emergency: input.emergency,
          status: input.emergency ? "active" : "requested",
          ...(input.emergency ? { startsAt: now, endsAt: new Date(now.getTime() + SUPPORT_SESSION_MS), decidedAt: now, decidedBy: this.me() } : {}),
        },
      });
      await this.log(tx, {
        tenantId, action: input.emergency ? "support.session.emergency" : "support.session.request", target: `support:${row.id}`,
        summary: input.emergency ? `Emergency support access (60 min): ${input.reason}` : `Asked the owner for support access: ${input.reason}`,
      });
      return supportView(row);
    });
  }

  endSupport(id: string): Promise<SupportSessionView> {
    this.assert("support.access");
    return this.db.run("support.end", async (tx) => {
      const s = await tx.supportSession.findUnique({ where: { id } });
      if (!s) throw new AppError("not_found", "Support session not found.");
      const status = supportView(s).status;
      if (status !== "active" && status !== "requested") return supportView(s);
      const row = await tx.supportSession.update({ where: { id }, data: { status: "ended", endedAt: new Date(), endedBy: `platform:${this.me()}` } });
      await this.log(tx, { tenantId: s.tenantId, action: "support.session.end", target: `support:${id}`, summary: "Ended the support session" });
      return supportView(row);
    });
  }

  /** A short shop token for the person who opened an active session (at most until it ends). */
  supportToken(id: string): Promise<SupportToken> {
    this.assert("support.access");
    return this.db.run("support.token", async (tx) => {
      const s = await tx.supportSession.findUnique({ where: { id }, include: { tenant: { select: { slug: true } } } });
      if (!s || s.staffId !== this.me()) throw new AppError("not_found", "Support session not found.");
      if (supportView(s).status !== "active" || !s.endsAt) throw new AppError("forbidden", "The owner hasn't allowed this session, or it has ended.");
      const ttl = Math.min(ACCESS_TTL_SEC, Math.floor((s.endsAt.getTime() - Date.now()) / 1000));
      const accessToken = await this.tokens.sign({ sub: this.me(), aud: "support", sid: s.id }, ttl);
      return { accessToken, expiresAt: new Date(Date.now() + ttl * 1000).toISOString(), slug: s.tenant.slug };
    });
  }

  // ── settings ──────────────────────────────────────────────────────────────────────────
  settings() {
    return this.db.run("settings.read", (tx) => readSettings(tx));
  }

  saveSetting(key: SettingsKey, value: unknown): Promise<void> {
    this.assert("settings.edit");
    const schema = PlatformSettingsSchema.shape[key];
    const parsed = schema.parse(value);
    return this.db.run("settings.save", async (tx) => {
      await writeSetting(tx, key, parsed, this.me());
      await this.log(tx, { action: "settings.save", target: `settings:${key}`, summary: `Saved ${SECTION_LABEL[key]} settings`, extra: { section: key } });
    });
  }

  // ── team ──────────────────────────────────────────────────────────────────────────────
  team(): Promise<PlatformMemberView[]> {
    return this.db.run("team.list", async (tx) => (await tx.platformUser.findMany({ orderBy: { createdAt: "asc" } })).map(memberView));
  }

  invite(input: InviteInput): Promise<InviteCreated> {
    this.assert("team.manage");
    return this.db.run("team.invite", async (tx) => {
      if (await tx.platformUser.findUnique({ where: { email: input.email }, select: { id: true } })) {
        throw new AppError("already_exists", "Someone with this email is already on the team.", [{ path: "email", message: "taken" }]);
      }
      // "!" is no valid hash: nobody can sign in until the invite is accepted and a password set.
      const user = await tx.platformUser.create({ data: { id: newId(), email: input.email, name: input.name, role: input.role, status: "invited", passwordHash: "!" } });
      const link = await this.newInvite(tx, user.id);
      await this.log(tx, { action: "team.invite", target: `platform_user:${user.id}`, summary: `Invited ${input.name} as ${input.role}` });
      return { member: memberView(user), ...link };
    });
  }

  /** A fresh link for someone who hasn't accepted yet; older links stop working. */
  reinvite(id: string): Promise<InviteCreated> {
    this.assert("team.manage");
    return this.db.run("team.reinvite", async (tx) => {
      const user = await tx.platformUser.findUnique({ where: { id } });
      if (!user) throw new AppError("not_found", "Team member not found.");
      if (user.status !== "invited") throw new AppError("version_conflict", "This person already accepted the invite.");
      const link = await this.newInvite(tx, user.id);
      await this.log(tx, { action: "team.reinvite", target: `platform_user:${id}`, summary: `New invite link for ${user.name}` });
      return { member: memberView(user), ...link };
    });
  }

  updateMember(id: string, input: MemberUpdateInput): Promise<PlatformMemberView> {
    this.assert("team.manage");
    if (id === this.me()) throw new AppError("forbidden", "You can't change your own role or access.");
    return this.db.run("team.update", async (tx) => {
      const user = await tx.platformUser.findUnique({ where: { id } });
      if (!user) throw new AppError("not_found", "Team member not found.");
      if (user.status === "invited" && input.status === "active") throw new AppError("version_conflict", "They must accept the invite first.");
      const losesOwner = user.role === "owner" && user.status === "active" && ((input.role && input.role !== "owner") || input.status === "disabled");
      if (losesOwner && (await tx.platformUser.count({ where: { role: "owner", status: "active" } })) <= 1) {
        throw new AppError("forbidden", "The platform needs at least one active owner.");
      }
      const row = await tx.platformUser.update({ where: { id }, data: { ...(input.role ? { role: input.role } : {}), ...(input.status ? { status: input.status } : {}) } });
      if (input.status === "disabled") await revokeAllFor(tx, "platform", id);
      const parts = [input.role && `role → ${input.role}`, input.status && (input.status === "disabled" ? "access disabled" : "access restored")].filter(Boolean);
      await this.log(tx, { action: "team.update", target: `platform_user:${id}`, summary: `${user.name}: ${parts.join(", ")}` });
      return memberView(row);
    });
  }

  // ── helpers ───────────────────────────────────────────────────────────────────────────
  private async newInvite(tx: Tx, userId: string): Promise<{ setupUrl: string; expiresAt: string }> {
    await tx.platformInvite.updateMany({ where: { platformUserId: userId, usedAt: null }, data: { expiresAt: new Date() } });
    const token = newOpaqueToken();
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
    await tx.platformInvite.create({ data: { id: newId(), platformUserId: userId, tokenHash: sha256(token), expiresAt, createdBy: this.me() } });
    // The token travels in the fragment, so it never reaches a server log.
    return { setupUrl: `${this.env.WEB_ORIGIN}/workspace/invite#${token}`, expiresAt: expiresAt.toISOString() };
  }

  private me(): string {
    const id = this.cls.get("userId");
    if (!id) throw new AppError("unauthenticated", "Please sign in.");
    return id;
  }

  private assert(perm: PlatformPermission): void {
    if (!platformRoleCan(this.cls.get("platformRole") ?? "", perm)) throw new AppError("forbidden", "Your role can't do this.");
  }

  private log(tx: Tx, e: { tenantId?: string; action: string; target: string; summary: string; extra?: Record<string, unknown> }): Promise<void> {
    return audit(tx, {
      tenantId: e.tenantId ?? null, actorKind: "platform", actorId: this.me(), action: e.action, target: e.target,
      details: { summary: e.summary, ...e.extra } as JsonInput, requestId: this.cls.getId(),
    });
  }
}
