import { Inject, Injectable } from "@nestjs/common";
import type { DeviceCreateInput, DeviceCreated, DeviceView, PinMemberView, PinSwitchInput, PinSwitchResult, SupportSessionView } from "@devengine/contracts/access";
import { ClsService } from "nestjs-cls";
import { ACCESS_TTL_SEC, TokenService } from "../../common/auth/token.service.js";
import type { RequestContext } from "../../common/context/request-context.js";
import { hashSecret, verifySecret } from "../../common/crypto/passwords.js";
import { newOpaqueToken, sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { audit } from "../../db/audit.js";
import { AuthDb } from "../../db/auth-db.js";
import { TenantDb, type Tx } from "../../db/tenant-db.js";
import type { Member } from "../tenancy/tenant.guard.js";
import { SUPPORT_SESSION_MS, supportView } from "./support-view.js";

const PIN_MAX_FAILS = 5;
const PIN_LOCK_MS = 15 * 60_000;

type DeviceRow = { id: string; name: string; branchId: string | null; createdAt: Date; lastSeenAt: Date | null; revokedAt: Date | null };
const deviceView = (d: DeviceRow): DeviceView => ({
  id: d.id, name: d.name, branchId: d.branchId, createdAt: d.createdAt.toISOString(),
  lastSeenAt: d.lastSeenAt?.toISOString() ?? null, revokedAt: d.revokedAt?.toISOString() ?? null,
});

/**
 * Shop-side access (design §7.4): staff PINs, registered tills and switching the signed-in
 * staff member on a till by PIN, and the owner's decisions on DevEngine support sessions.
 */
@Injectable()
export class AccessService {
  constructor(
    @Inject(TenantDb) private readonly db: TenantDb,
    @Inject(AuthDb) private readonly authDb: AuthDb,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  // ── PINs ──────────────────────────────────────────────────────────────────────────────
  async setMyPin(member: Member, pin: string): Promise<void> {
    const pinHash = await hashSecret(pin);
    await this.db.run(async (tx) => {
      await tx.tenantMember.update({ where: { id: member.id }, data: { pinHash, pinFailed: 0, pinLockedUntil: null } });
      await this.audit(tx, "pin.set", `member:${member.id}`);
    });
  }

  async resetPin(memberId: string): Promise<void> {
    await this.db.run(async (tx) => {
      const m = await tx.tenantMember.findFirst({ where: { id: memberId }, select: { id: true } });
      if (!m) throw new AppError("not_found", "Staff member not found.");
      await tx.tenantMember.update({ where: { id: memberId }, data: { pinHash: null, pinFailed: 0, pinLockedUntil: null } });
      await this.audit(tx, "pin.reset", `member:${memberId}`);
    });
  }

  // ── tills ─────────────────────────────────────────────────────────────────────────────
  listDevices(): Promise<DeviceView[]> {
    return this.db.run(async (tx) => (await tx.device.findMany({ orderBy: { createdAt: "asc" } })).map(deviceView));
  }

  createDevice(input: DeviceCreateInput, member: Member): Promise<DeviceCreated> {
    return this.db.run(async (tx) => {
      if (input.branchId && !(await tx.branch.findFirst({ where: { id: input.branchId }, select: { id: true } }))) {
        throw new AppError("validation_failed", "Unknown branch.", [{ path: "branchId", message: "unknown" }]);
      }
      const deviceToken = newOpaqueToken();
      const row = await tx.device.create({
        data: { id: newId(), tenantId: this.tenantId(), branchId: input.branchId ?? null, name: input.name, tokenHash: sha256(deviceToken), createdBy: member.userId },
      });
      await this.audit(tx, "device.register", `device:${row.id}`, { name: input.name });
      return { device: deviceView(row), deviceToken };
    });
  }

  revokeDevice(id: string): Promise<DeviceView> {
    return this.db.run(async (tx) => {
      const d = await tx.device.findFirst({ where: { id } });
      if (!d) throw new AppError("not_found", "Till not found.");
      if (d.revokedAt) return deviceView(d);
      const row = await tx.device.update({ where: { id }, data: { revokedAt: new Date() } });
      await this.audit(tx, "device.revoke", `device:${id}`);
      return deviceView(row);
    });
  }

  /** The PIN pad's list: active staff who have a PIN. */
  async tillMembers(slug: string, deviceToken: string): Promise<PinMemberView[]> {
    const { tenantId } = await this.till(slug, deviceToken);
    const members = await this.db.runAs(tenantId, (tx) =>
      tx.tenantMember.findMany({ where: { status: "active", pinHash: { not: null } }, select: { id: true, userId: true, roleId: true, pinLockedUntil: true } }),
    );
    const names = await this.namesOf(members.map((m) => m.userId));
    const now = Date.now();
    return members
      .map((m) => ({ id: m.id, name: names.get(m.userId) ?? "Staff", roleId: m.roleId, locked: !!m.pinLockedUntil && m.pinLockedUntil.getTime() > now }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Switches the staff member on a registered till: right PIN → a 15-minute shop access
   * token for that member. 5 wrong PINs lock that member's PIN for 15 minutes.
   */
  async pinSwitch(slug: string, deviceToken: string, input: PinSwitchInput): Promise<PinSwitchResult> {
    const { tenantId, deviceId } = await this.till(slug, deviceToken);
    await this.limiter.hit(`pin-device:${deviceId}`, 30, 10 * 60, "Too many PIN attempts on this till. Please wait.");

    const m = await this.db.runAs(tenantId, (tx) => tx.tenantMember.findFirst({ where: { id: input.memberId, status: "active" } }));
    if (!m || !m.pinHash) throw new AppError("unauthenticated", "Wrong PIN.");
    if (m.pinLockedUntil && m.pinLockedUntil.getTime() > Date.now()) {
      throw new AppError("rate_limited", "This PIN is locked after too many wrong tries. Ask the owner, or wait.", {
        retryAfter: Math.ceil((m.pinLockedUntil.getTime() - Date.now()) / 1000),
      });
    }
    const ok = await verifySecret(input.pin, m.pinHash);
    await this.db.runAs(tenantId, async (tx) => {
      if (ok) {
        await tx.tenantMember.update({ where: { id: m.id }, data: { pinFailed: 0, pinLockedUntil: null } });
        await audit(tx, { tenantId, actorKind: "member", actorId: m.userId, action: "pin.switch", target: `device:${deviceId}`, requestId: this.cls.getId() });
        return;
      }
      const fails = m.pinFailed + 1;
      const lock = fails >= PIN_MAX_FAILS;
      await tx.tenantMember.update({ where: { id: m.id }, data: lock ? { pinFailed: 0, pinLockedUntil: new Date(Date.now() + PIN_LOCK_MS) } : { pinFailed: fails } });
      if (lock) await audit(tx, { tenantId, actorKind: "system", action: "pin.locked", target: `member:${m.id}`, details: { deviceId }, requestId: this.cls.getId() });
    });
    if (!ok) throw new AppError("unauthenticated", "Wrong PIN.");

    const accessToken = await this.tokens.sign({ sub: m.userId, aud: "shop" }, ACCESS_TTL_SEC);
    return { accessToken, expiresAt: new Date(Date.now() + ACCESS_TTL_SEC * 1000).toISOString(), memberId: m.id, userId: m.userId };
  }

  // ── support sessions (the owner's side) ───────────────────────────────────────────────
  listSupport(): Promise<SupportSessionView[]> {
    return this.db.run(async (tx) => (await tx.supportSession.findMany({ orderBy: { requestedAt: "desc" }, take: 50 })).map((r) => supportView(r)));
  }

  decideSupport(id: string, decision: "approve" | "decline" | "end", member: Member): Promise<SupportSessionView> {
    return this.db.run(async (tx) => {
      const s = await tx.supportSession.findFirst({ where: { id } });
      if (!s) throw new AppError("not_found", "Support session not found.");
      const current = supportView(s).status;
      const now = new Date();
      let data: Record<string, unknown>;
      if (decision === "end") {
        if (current !== "active" && current !== "requested") throw new AppError("version_conflict", "This session is already closed.");
        data = { status: "ended", endedAt: now, endedBy: `member:${member.userId}` };
      } else {
        if (current !== "requested") throw new AppError("version_conflict", "This request was already answered.");
        data = decision === "approve"
          ? { status: "active", decidedAt: now, decidedBy: member.userId, startsAt: now, endsAt: new Date(now.getTime() + SUPPORT_SESSION_MS) }
          : { status: "declined", decidedAt: now, decidedBy: member.userId };
      }
      const row = await tx.supportSession.update({ where: { id }, data });
      await this.audit(tx, `support.session.${decision}`, `support:${id}`);
      return supportView(row);
    });
  }

  // ── helpers ───────────────────────────────────────────────────────────────────────────
  private async till(slug: string, deviceToken: string): Promise<{ tenantId: string; deviceId: string }> {
    if (!deviceToken) throw new AppError("unauthenticated", "This till isn't registered.");
    const tenant = await this.authDb.run((tx) => tx.tenant.findUnique({ where: { slug: slug.toLowerCase() }, select: { id: true, status: true } }));
    if (!tenant) throw new AppError("unauthenticated", "This till isn't registered.");
    if (tenant.status === "suspended" || tenant.status === "closed") throw new AppError("tenant_locked", "This shop is suspended.", { status: tenant.status });
    const device = await this.db.runAs(tenant.id, async (tx) => {
      const d = await tx.device.findFirst({ where: { tokenHash: sha256(deviceToken), revokedAt: null }, select: { id: true } });
      if (d) await tx.device.update({ where: { id: d.id }, data: { lastSeenAt: new Date() } });
      return d;
    });
    if (!device) throw new AppError("unauthenticated", "This till isn't registered.");
    return { tenantId: tenant.id, deviceId: device.id };
  }

  private async namesOf(userIds: string[]): Promise<Map<string, string>> {
    if (!userIds.length) return new Map();
    const users = await this.authDb.run((tx) => tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }));
    return new Map(users.map((u) => [u.id, u.name]));
  }

  private tenantId(): string {
    const id = this.cls.get("tenantId");
    if (!id) throw new Error("no tenant in context");
    return id;
  }

  private audit(tx: Tx, action: string, target: string, details?: Record<string, string>): Promise<void> {
    const support = this.cls.get("supportSessionId");
    return audit(tx, {
      tenantId: this.tenantId(),
      actorKind: support ? "support" : "member",
      actorId: this.cls.get("userId") ?? null,
      action, target, details, requestId: this.cls.getId(),
    });
  }
}
