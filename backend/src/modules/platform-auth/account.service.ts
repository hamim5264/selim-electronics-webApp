import { noteProblem } from "../../common/errors/problems.js";
import { Inject, Injectable } from "@nestjs/common";
import type { AccountPasswordInput, AccountView, ForgotResult, TotpStart } from "@devengine/contracts/shop-care";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { hashSecret, verifySecret } from "../../common/crypto/passwords.js";
import { SecretBox } from "../../common/crypto/secretbox.js";
import { newOpaqueToken, sha256 } from "../../common/crypto/tokens.js";
import { newTotpSecret, otpauthUrl, verifyTotp } from "../../common/crypto/totp.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ENV, type Env } from "../../config/env.js";
import { audit } from "../../db/audit.js";
import { AuthDb } from "../../db/auth-db.js";
import type { Tx } from "../../db/tenant-db.js";
import { familyOf, revokeFamily } from "../auth/sessions.js";
import { MAILER, type Mailer } from "../messaging/mail.js";
import { brandShort } from "../../common/brand.js";
import type { AvatarView } from "@devengine/contracts/pictures";
import { mediaUrl } from "../../storage/media-url.js";
import { FileStorage } from "../../storage/storage.js";
import { swapPicture } from "../files/pictures.js";

const TICKET_MS = 10 * 60_000;
export const RESET_LINK_MS = 60 * 60_000;
const ABOUT = "platform-totp-change";

/** The signed-in team member's own account: name, password, authenticator and where they are signed in. */
@Injectable()
export class AccountService {
  private readonly box: SecretBox;
  constructor(
    @Inject(AuthDb) private readonly db: AuthDb, @Inject(RateLimiter) private readonly limiter: RateLimiter, @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
    @Inject(MAILER) private readonly mailer: Mailer, @Inject(FileStorage) private readonly files: FileStorage, @Inject(ENV) private readonly env: Env,
  ) {
    this.box = new SecretBox(env.APP_ENCRYPTION_KEY);
  }

  /** `token`: the refresh cookie, to show which of the sign-ins is this one. */
  view(token: string | undefined): Promise<AccountView> {
    return this.db.run(async (tx) => {
      const u = await this.mine(tx), current = token ? await familyOf(tx, "platform", token) : null;
      const rows = await tx.platformSession.findMany({ where: { platformUserId: u.id, revokedAt: null, replacedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, take: 50 });
      const first = await tx.platformSession.groupBy({ by: ["familyId"], where: { familyId: { in: rows.map((r) => r.familyId) } }, _min: { createdAt: true } });
      const started = new Map(first.map((f) => [f.familyId, f._min.createdAt]));
      return {
        id: u.id, name: u.name, avatar: mediaUrl(u.avatarKey), email: u.email, role: u.role, totpSince: u.totpEnabledAt?.toISOString() ?? null, lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        sessions: rows.map((r) => ({ id: r.familyId, device: r.userAgent ?? "", ip: r.ip ?? "", startedAt: (started.get(r.familyId) ?? r.createdAt).toISOString(), usedAt: r.createdAt.toISOString(), current: r.familyId === current })),
      };
    });
  }

  rename(name: string): Promise<void> {
    return this.db.run(async (tx) => {
      const u = await this.mine(tx);
      await tx.platformUser.update({ where: { id: u.id }, data: { name } });
      await this.log(tx, u.id, "team.rename", "Changed their own name");
    });
  }

  /** Their own photo. `bytes` null removes it. */
  async setAvatar(bytes: Buffer | null): Promise<AvatarView> {
    await this.limiter.hit(`avatar:${this.me()}`, 20, 3600, "Too many pictures in the last hour. Please wait a little.");
    const key = await swapPicture(this.files, "people", bytes, "avatar", (avatarKey) =>
      this.db.run(async (tx) => {
        const u = await this.mine(tx);
        await tx.platformUser.update({ where: { id: u.id }, data: { avatarKey } });
        await this.log(tx, u.id, "team.picture", avatarKey ? "Changed their own picture" : "Removed their own picture");
        return u.avatarKey;
      }));
    return { avatar: mediaUrl(key) };
  }

  /** Every other sign-in ends: whoever knew the old password is out. */
  async password(input: AccountPasswordInput, token: string | undefined): Promise<void> {
    const u = await this.check(input.current);
    if (input.next === input.current) throw new AppError("validation_failed", "Choose a password you don't use now.", [{ path: "next", message: "same" }]);
    const passwordHash = await hashSecret(input.next);
    await this.db.run(async (tx) => {
      await tx.platformUser.update({ where: { id: u.id }, data: { passwordHash } });
      await this.revokeOthers(tx, u.id, token);
      await this.log(tx, u.id, "platform.password_changed", "Changed their password");
    });
  }

  signOutOthers(token: string | undefined): Promise<void> {
    return this.db.run(async (tx) => {
      const u = await this.mine(tx);
      await this.revokeOthers(tx, u.id, token);
      await this.log(tx, u.id, "platform.signed_out_others", "Signed out everywhere else");
    });
  }

  signOut(familyId: string): Promise<void> {
    return this.db.run(async (tx) => {
      const u = await this.mine(tx);
      if (!(await tx.platformSession.count({ where: { platformUserId: u.id, familyId } }))) throw new AppError("not_found", "This sign-in is over already.");
      await revokeFamily(tx, "platform", familyId);
      await this.log(tx, u.id, "platform.signed_out_one", "Ended one of their sign-ins");
    });
  }

  // ── a new phone ───────────────────────────────────────────────────────────────────────
  /** The old authenticator keeps working until a code from the new one is typed. */
  async startTotp(password: string): Promise<TotpStart> {
    const u = await this.check(password), secret = newTotpSecret();
    return { ticket: this.box.seal(JSON.stringify({ sub: u.id, secret, until: Date.now() + TICKET_MS }), ABOUT), secret, otpauthUrl: otpauthUrl(secret, u.email) };
  }

  async confirmTotp(ticket: string, code: string, token: string | undefined): Promise<void> {
    await this.limiter.hit(`ptotp:${this.me()}`, 20, 15 * 60);
    let t: { sub: string; secret: string; until: number };
    try {
      t = JSON.parse(this.box.open(ticket, ABOUT)) as typeof t;
    } catch {
      throw new AppError("validation_failed", "Start again.", [{ path: "ticket", message: "invalid" }]);
    }
    if (t.sub !== this.me() || t.until < Date.now()) throw new AppError("validation_failed", "That took too long. Start again.", [{ path: "ticket", message: "expired" }]);
    const step = verifyTotp(t.secret, code, Date.now(), null);
    if (step === null) throw new AppError("validation_failed", "That code is not right. Use the newest code from your authenticator app.", [{ path: "code", message: "wrong" }]);
    await this.db.run(async (tx) => {
      const u = await this.mine(tx);
      await tx.platformUser.update({ where: { id: u.id }, data: { totpSecretEnc: this.box.seal(t.secret), totpEnabledAt: new Date(), totpLastStep: step } });
      await this.revokeOthers(tx, u.id, token);
      await this.log(tx, u.id, "platform.totp_changed", "Set up a new authenticator");
    });
  }

  // ── "Forgot password?" ────────────────────────────────────────────────────────────────
  /** A link by email, good for an hour. The answer is the same for an address nobody has. */
  async forgot(email: string, ip: string | undefined): Promise<ForgotResult> {
    await this.limiter.hit(`pforgot-ip:${sha256(ip ?? "unknown")}`, 10, 3600);
    await this.limiter.hit(`pforgot:${sha256(email)}`, 3, 3600);
    if (!this.mailer.live) return { emailOn: false };
    const link = await this.db.run(async (tx) => {
      const u = await tx.platformUser.findUnique({ where: { email } });
      if (!u || u.status !== "active") return null;
      await tx.platformInvite.updateMany({ where: { platformUserId: u.id, usedAt: null }, data: { expiresAt: new Date() } });
      const token = newOpaqueToken();
      await tx.platformInvite.create({ data: { id: newId(), platformUserId: u.id, tokenHash: sha256(token), purpose: "reset", expiresAt: new Date(Date.now() + RESET_LINK_MS) } });
      await this.log(tx, u.id, "platform.password_forgot", "Asked for a link to set a new password");
      return `${this.env.WEB_ORIGIN}/workspace/invite#${token}`;
    });
    // Not waited for: how long the answer takes would tell whether the address is known.
    if (link) void this.mailer.send({ to: email, subject: `${brandShort()}: set a new password`, text: `Somebody asked to set a new password for your ${brandShort()} Super Admin account.\nThe link works for one hour. If it wasn't you, ignore this email.`, link: { href: link, label: "Set a new password" } }, sha256(link).slice(0, 40)).catch((err: unknown) => noteProblem({ source: "server", place: "Super Admin: forgot password", err }));
    return { emailOn: true };
  }

  /** Asks for the password again before something dangerous. */
  async confirmPassword(password: string): Promise<void> {
    await this.check(password);
  }

  // ── helpers ───────────────────────────────────────────────────────────────────────────
  private async check(password: string) {
    const u = await this.db.run((tx) => this.mine(tx)), key = `ppass:${u.id}`;
    await this.limiter.check(key, 5, "Too many wrong passwords. Try again in 15 minutes.");
    if (!(await verifySecret(password, u.passwordHash))) {
      await this.limiter.fail(key, 15 * 60);
      throw new AppError("validation_failed", "This isn't your password.", [{ path: "current", message: "wrong" }]);
    }
    await this.limiter.clear(key);
    return u;
  }

  private async revokeOthers(tx: Tx, userId: string, token: string | undefined): Promise<void> {
    const keep = token ? await familyOf(tx, "platform", token) : null;
    await tx.platformSession.updateMany({ where: { platformUserId: userId, revokedAt: null, ...(keep ? { familyId: { not: keep } } : {}) }, data: { revokedAt: new Date() } });
  }

  private async mine(tx: Tx) {
    const u = await tx.platformUser.findUnique({ where: { id: this.me() } });
    if (!u || u.status !== "active") throw new AppError("unauthenticated", "Please sign in again.");
    return u;
  }

  private me(): string {
    const id = this.cls.get("userId");
    if (!id) throw new AppError("unauthenticated", "Please sign in.");
    return id;
  }

  private log(tx: Tx, userId: string, action: string, summary: string): Promise<void> {
    return audit(tx, { actorKind: "platform", actorId: userId, action, target: `platform_user:${userId}`, details: { summary }, requestId: this.cls.getId() });
  }
}
