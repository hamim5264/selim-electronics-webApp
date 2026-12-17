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
import { People } from "../tenancy/people.js";
import type { Member } from "../tenancy/tenant.guard.js";
import { SUPPORT_SESSION_MS, supportView } from "./support-view.js";

const PIN_MAX_FAILS = 5;
const PIN_LOCK_MS = 15 * 60_000;
/** A till that stays in use keeps its PIN sign-in this long; then the PIN is typed again. */
const PIN_SESSION_SEC = 12 * 3600;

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
    @Inject(People) private readonly people: People,
  ) {}

  // ── PINs ──────────────────────────────────────────────────────────────────────────────
  async setMyPin(member: Member, pin: string): Promise<void> {
    const pinHash = await hashSecret(pin);
    await this.db.run(async (tx) => {
      await tx.tenantMember.update({ where: { id: member.id }, data: { pinHash, pinFailed: 0, pinLockedUntil: null } });
      await this.audit(tx, "pin.set", `member:${member.id}`);
    });
  }

  async resetPin(by: Member, memberId: string): Promise<void> {
    await this.db.run(async (tx) => {
      const m = await tx.tenantMember.findFirst({ where: { id: memberId }, select: { id: true, isOwner: true } });
      if (!m) throw new AppError("not_found", "Staff member not found.");
      if (m.isOwner && !by.isOwner) throw new AppError("forbidden", "Only the owner can reset their own PIN.", { reason: "owner" });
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
    const people = await this.people.find(members.map((m) => m.userId));
    const now = Date.now();
    return members
      .map((m) => ({ id: m.id, name: people.get(m.userId)?.name ?? "Staff", avatar: people.get(m.userId)?.avatar ?? null, roleId: m.roleId, locked: !!m.pinLockedUntil && m.pinLockedUntil.getTime() > now }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Switches the staff member on a registered till: right PIN → a 15-minute shop access
   * token for that member. 5 wrong PINs lock that member's PIN for 15 minutes.
   */
  async pinSwitch(slug: string, deviceToken: string, input: PinSwitchInput): Promise<PinSwitchResult> {
    const { tenantId, deviceId } = await this.till(slug, deviceToken);
    await this.limiter.hit(`pin-device:${deviceId}`, 30, 10 * 60, "Too many PIN attempts on this till. Please wait.");

    const m = await this.rightPin(tenantId, input.memberId, input.pin, { deviceId });
    await this.db.runAs(tenantId, (tx) => audit(tx, { tenantId, actorKind: "member", actorId: m.userId, action: "pin.switch", target: `device:${deviceId}`, requestId: this.cls.getId() }));
    return this.tillToken(m, deviceId, Math.floor(Date.now() / 1000));
  }

  /** Somebody at a shared screen proves who they are with their PIN, to clock in. `from` keeps one screen from trying them all. */
  async checkPin(tenantId: string, memberId: string, pin: string, from: string): Promise<{ id: string; userId: string }> {
    await this.limiter.hit(`pin-${from}`, 30, 10 * 60, "Too many PIN attempts. Please wait.");
    return this.rightPin(tenantId, memberId, pin, {}).catch((e: unknown) => {
      // Whoever is signed in on this screen stays signed in: "unauthenticated" would mean them.
      throw e instanceof AppError && e.code === "unauthenticated" ? new AppError("validation_failed", "Wrong PIN.", [{ path: "pin", message: "wrong" }]) : e;
    });
  }

  /** 5 wrong PINs lock that member's PIN for 15 minutes, wherever they were typed. */
  private async rightPin(tenantId: string, memberId: string, pin: string, details: Record<string, string>): Promise<{ id: string; userId: string }> {
    const m = await this.db.runAs(tenantId, (tx) => tx.tenantMember.findFirst({ where: { id: memberId, status: "active" } }));
    if (!m || !m.pinHash) throw new AppError("unauthenticated", "Wrong PIN.");
    if (m.pinLockedUntil && m.pinLockedUntil.getTime() > Date.now()) {
      throw new AppError("rate_limited", "This PIN is locked after too many wrong tries. Ask the owner, or wait.", {
        retryAfter: Math.ceil((m.pinLockedUntil.getTime() - Date.now()) / 1000),
      });
    }
    const ok = await verifySecret(pin, m.pinHash);
    await this.db.runSide(tenantId, async (tx) => {
      if (ok) {
        await tx.tenantMember.update({ where: { id: m.id }, data: { pinFailed: 0, pinLockedUntil: null } });
        return;
      }
      const fails = m.pinFailed + 1;
      const lock = fails >= PIN_MAX_FAILS;
      await tx.tenantMember.update({ where: { id: m.id }, data: lock ? { pinFailed: 0, pinLockedUntil: new Date(Date.now() + PIN_LOCK_MS) } : { pinFailed: fails } });
      if (lock) await audit(tx, { tenantId, actorKind: "system", action: "pin.locked", target: `member:${m.id}`, details, requestId: this.cls.getId() });
    });
    if (!ok) throw new AppError("unauthenticated", "Wrong PIN.");
    return m;
  }

  /**
   * A new token for the person already at this till. Only for a token a PIN made on this same device, for at most 12 hours
   * after the PIN was typed, and not after the PIN was reset, the till removed or the person deactivated. The old token
   * may have run out meanwhile: a till that was offline for an hour sends its waiting sales without asking the PIN again.
   */
  async renewTill(slug: string, deviceToken: string, current: string): Promise<PinSwitchResult> {
    const { tenantId, deviceId } = await this.till(slug, deviceToken);
    const claims = await this.tokens.verify(current, "shop", PIN_SESSION_SEC);
    const m = await this.db.runAs(tenantId, (tx) => tx.tenantMember.findFirst({ where: { userId: claims.sub, status: "active", pinHash: { not: null } }, select: { id: true, userId: true } }));
    if (!m || claims.did !== deviceId || !claims.pin || claims.pin + PIN_SESSION_SEC < Date.now() / 1000) throw new AppError("unauthenticated", "Enter your PIN again.");
    return this.tillToken(m, deviceId, claims.pin);
  }

  private async tillToken(m: { id: string; userId: string }, did: string, pin: number): Promise<PinSwitchResult> {
    const accessToken = await this.tokens.sign({ sub: m.userId, aud: "shop", did, pin }, ACCESS_TTL_SEC);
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
