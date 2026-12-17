import { Inject, Injectable } from "@nestjs/common";
import type { PlatformAuthResponse, PlatformLoginInput, PlatformLoginResponse, PlatformUserView } from "@devengine/contracts/auth";
import { ClsService } from "nestjs-cls";
import { ACCESS_TTL_SEC, TokenService } from "../../common/auth/token.service.js";
import type { RequestContext } from "../../common/context/request-context.js";
import { dummyHash, hashSecret, verifySecret } from "../../common/crypto/passwords.js";
import { SecretBox } from "../../common/crypto/secretbox.js";
import { sha256 } from "../../common/crypto/tokens.js";
import { newTotpSecret, otpauthUrl, verifyTotp } from "../../common/crypto/totp.js";
import { AppError } from "../../common/errors/app-error.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ENV, type Env } from "../../config/env.js";
import { ipAllowed } from "../../common/ip-allow.js";
import { audit } from "../../db/audit.js";
import { AuthDb } from "../../db/auth-db.js";
import { readSettings } from "../../db/settings.js";
import type { Tx } from "../../db/tenant-db.js";
import { type IssuedSession, familyOf, revokeAllFor, revokeFamily, rotate, startSession } from "../auth/sessions.js";
import { mediaUrl } from "../../storage/media-url.js";

type Meta = { userAgent?: string; ip?: string };
export type PlatformSignedIn = { body: PlatformAuthResponse; session: IssuedSession };
type Account = { id: string; email: string; name: string; role: string; avatarKey: string | null };

const MAX_FAILS = 5;
const LOCK_MS = 15 * 60_000;
const TICKET_TTL_SEC = 5 * 60;

const view = (u: Account): PlatformUserView => ({ id: u.id, email: u.email, name: u.name, role: u.role, avatar: mediaUrl(u.avatarKey) });

/**
 * Super Admin sign-in (design §7.4): email + password gives a 5-minute ticket; the ticket +
 * an authenticator code gives the session. TOTP is always required: on the first sign-in the
 * response carries a new secret to scan. 5 wrong passwords or codes lock the account 15 minutes.
 */
@Injectable()
export class PlatformAuthService {
  private readonly box: SecretBox;

  constructor(
    @Inject(AuthDb) private readonly db: AuthDb,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
    @Inject(ENV) env: Env,
  ) {
    this.box = new SecretBox(env.APP_ENCRYPTION_KEY);
  }

  async login(input: PlatformLoginInput, meta: Meta): Promise<PlatformLoginResponse> {
    await this.limiter.hit(`plogin-ip:${sha256(meta.ip ?? "unknown")}`, 30, 15 * 60);
    await this.policy(meta);
    const email = input.email.toLowerCase();
    const user = await this.db.run((tx) => tx.platformUser.findUnique({ where: { email } }));
    const ok = await verifySecret(input.password, user?.passwordHash ?? (await dummyHash()));
    if (!user || user.status !== "active") throw new AppError("unauthenticated", "Wrong email or password.");
    this.assertNotLocked(user.lockedUntil);
    if (!ok) {
      await this.recordFailure(user.id, user.failedLogins);
      throw new AppError("unauthenticated", "Wrong email or password.");
    }

    const ticket = await this.tokens.sign({ sub: user.id, aud: "platform_mfa" }, TICKET_TTL_SEC);
    if (user.totpEnabledAt && user.totpSecretEnc) return { step: "totp", ticket };

    // First sign-in: create (or re-show) the secret to scan; it's enabled after the first good code.
    const secret = user.totpSecretEnc ? this.box.open(user.totpSecretEnc) : newTotpSecret();
    if (!user.totpSecretEnc) {
      await this.db.run((tx) => tx.platformUser.update({ where: { id: user.id }, data: { totpSecretEnc: this.box.seal(secret) } }));
    }
    return { step: "totp_setup", ticket, secret, otpauthUrl: otpauthUrl(secret, user.email) };
  }

  async verifyTotp(ticket: string, code: string, meta: Meta): Promise<PlatformSignedIn> {
    const { ttlMs } = await this.policy(meta);
    const { sub } = await this.tokens.verify(ticket, "platform_mfa").catch(() => {
      throw new AppError("unauthenticated", "The sign-in took too long. Start again.");
    });
    const user = await this.db.run((tx) => tx.platformUser.findUnique({ where: { id: sub } }));
    if (!user || user.status !== "active" || !user.totpSecretEnc) throw new AppError("unauthenticated", "Start the sign-in again.");
    this.assertNotLocked(user.lockedUntil);

    const step = verifyTotp(this.box.open(user.totpSecretEnc), code, Date.now(), user.totpLastStep);
    if (step === null) {
      await this.recordFailure(user.id, user.failedLogins);
      throw new AppError("validation_failed", "That code is not right. Use the newest code from your authenticator app.", [{ path: "code", message: "wrong" }]);
    }

    return this.db.run(async (tx) => {
      const now = new Date();
      const firstTime = !user.totpEnabledAt;
      await tx.platformUser.update({
        where: { id: user.id },
        data: { totpLastStep: step, failedLogins: 0, lockedUntil: null, lastLoginAt: now, ...(firstTime ? { totpEnabledAt: now } : {}) },
      });
      await audit(tx, {
        actorKind: "platform",
        actorId: user.id,
        action: firstTime ? "platform.totp_enabled" : "platform.login",
        target: `platform_user:${user.id}`,
        requestId: this.cls.getId(),
      });
      const session = await startSession(tx, "platform", user.id, { ...meta, ttlMs });
      return { body: await this.body(user), session };
    });
  }

  async refresh(token: string | undefined, meta: Meta): Promise<PlatformSignedIn> {
    if (!token) throw new AppError("unauthenticated", "Please sign in.");
    const { ttlMs } = await this.policy(meta);
    const result = await this.db.run((tx) => rotate(tx, "platform", token, { ...meta, ttlMs }));
    if (!result.ok) throw new AppError("unauthenticated", "Please sign in again.", { reason: result.reason });
    const user = await this.db.run((tx) => tx.platformUser.findUnique({ where: { id: result.subjectId } }));
    if (!user || user.status !== "active" || !user.totpEnabledAt) throw new AppError("unauthenticated", "Please sign in again.");
    return { body: await this.body(user), session: result.session };
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    await this.db.run(async (tx) => {
      const family = await familyOf(tx, "platform", token);
      if (family) await revokeFamily(tx, "platform", family);
    });
  }

  /** Who an invite link is for (the accept page shows it before the password is chosen). */
  async checkInvite(token: string, meta: Meta): Promise<{ name: string; email: string; purpose: "invite" | "reset" }> {
    await this.limiter.hit(`pinvite-ip:${sha256(meta.ip ?? "unknown")}`, 30, 15 * 60);
    const found = await this.db.run((tx) => this.openInvite(tx, token));
    return { name: found.user.name, email: found.user.email, purpose: found.invite.purpose === "reset" ? "reset" : "invite" };
  }

  /** Accepts an invite: sets the password and activates the account. 2FA is set up at first sign-in, and stays as it is when only the password was lost. */
  async acceptInvite(token: string, password: string, meta: Meta): Promise<void> {
    await this.limiter.hit(`pinvite-ip:${sha256(meta.ip ?? "unknown")}`, 30, 15 * 60);
    const passwordHash = await hashSecret(password);
    await this.db.run(async (tx) => {
      const { invite, user } = await this.openInvite(tx, token);
      const used = await tx.platformInvite.updateMany({ where: { id: invite.id, usedAt: null }, data: { usedAt: new Date() } });
      if (used.count !== 1) throw new AppError("not_found", "This invite link is no longer valid.");
      await tx.platformUser.update({ where: { id: user.id }, data: { passwordHash, status: "active", failedLogins: 0, lockedUntil: null } });
      const reset = invite.purpose === "reset";
      if (reset) await revokeAllFor(tx, "platform", user.id);
      await audit(tx, { actorKind: "platform", actorId: user.id, action: reset ? "platform.password_reset" : "team.invite_accepted", target: `platform_user:${user.id}`, requestId: this.cls.getId() });
    });
  }

  private async openInvite(tx: Tx, token: string) {
    const invite = await tx.platformInvite.findUnique({ where: { tokenHash: sha256(token) } });
    const user = invite ? await tx.platformUser.findUnique({ where: { id: invite.platformUserId } }) : null;
    if (!invite || !user || invite.usedAt || invite.expiresAt.getTime() <= Date.now() || user.status !== (invite.purpose === "reset" ? "active" : "invited")) {
      throw new AppError("not_found", "This link is no longer valid. Ask for a new one.");
    }
    return { invite, user };
  }

  async me(): Promise<PlatformUserView> {
    const id = this.cls.get("userId");
    const user = id ? await this.db.run((tx) => tx.platformUser.findUnique({ where: { id } })) : null;
    if (!user || user.status !== "active") throw new AppError("unauthenticated", "Please sign in again.");
    return view(user);
  }

  private async body(user: Account): Promise<PlatformAuthResponse> {
    return { accessToken: await this.tokens.sign({ sub: user.id, aud: "platform", role: user.role }), expiresIn: ACCESS_TTL_SEC, user: view(user) };
  }

  /** Settings → Security: who may sign in from where, and how long a session lasts. */
  private async policy(meta: Meta): Promise<{ ttlMs: number }> {
    const { security } = await this.db.run((tx) => readSettings(tx));
    if (!ipAllowed(security.ipAllowlist, meta.ip)) throw new AppError("forbidden", "Super Admin can't be opened from this network.", { reason: "ip_not_allowed" });
    return { ttlMs: security.sessionHours * 3600_000 };
  }

  private assertNotLocked(lockedUntil: Date | null): void {
    if (lockedUntil && lockedUntil.getTime() > Date.now()) {
      throw new AppError("rate_limited", "Too many wrong attempts. Try again in 15 minutes.", {
        retryAfter: Math.ceil((lockedUntil.getTime() - Date.now()) / 1000),
      });
    }
  }

  private async recordFailure(id: string, previous: number): Promise<void> {
    const fails = previous + 1;
    await this.db.run((tx) =>
      tx.platformUser.update({
        where: { id },
        data: fails >= MAX_FAILS ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } : { failedLogins: fails },
      }),
    );
  }
}
