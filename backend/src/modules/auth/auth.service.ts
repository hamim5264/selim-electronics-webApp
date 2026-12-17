import { Inject, Injectable } from "@nestjs/common";
import type { ApplicationView } from "@devengine/contracts/applications";
import type { AuthResponse, LoginInput, MembershipView, PasswordResetInput, SignupInput, UserPrefs, UserView } from "@devengine/contracts/auth";
import { normPhone } from "@devengine/core/team/permissions";
import { ClsService } from "nestjs-cls";
import { ACCESS_TTL_SEC, TokenService } from "../../common/auth/token.service.js";
import type { RequestContext } from "../../common/context/request-context.js";
import { dummyHash, hashSecret, verifySecret } from "../../common/crypto/passwords.js";
import { sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { audit } from "../../db/audit.js";
import { AuthDb } from "../../db/auth-db.js";
import { APPLICATION_PARTS, applicationView } from "../applications/application-view.js";
import { OtpService, type OtpPurpose } from "./otp.service.js";
import { type IssuedSession, familyOf, revokeAllFor, revokeFamily, rotate, startSession } from "./sessions.js";
import type { AvatarView } from "@devengine/contracts/pictures";
import { mediaUrl } from "../../storage/media-url.js";
import { FileStorage } from "../../storage/storage.js";
import { swapPicture } from "../files/pictures.js";

type Meta = { userAgent?: string; ip?: string };
export type SignedIn = { body: AuthResponse; session: IssuedSession };

const LOGIN_FAILS = 10;
const LOGIN_WINDOW_SEC = 15 * 60;

/** Normalises a Bangladeshi mobile number or fails with a field error. */
export function phoneOrFail(raw: string): string {
  const phone = normPhone(raw);
  if (!phone) throw new AppError("validation_failed", "Enter a valid Bangladeshi mobile number.", [{ path: "phone", message: "invalid" }]);
  return phone;
}

type UserRow = { id: string; name: string; phone: string; email: string | null; avatarKey: string | null; prefs: unknown };
const userView = (u: UserRow): UserView => ({
  id: u.id,
  name: u.name,
  phone: u.phone,
  email: u.email,
  avatar: mediaUrl(u.avatarKey),
  prefs: (u.prefs ?? {}) as UserPrefs,
});

@Injectable()
export class AuthService {
  constructor(
    @Inject(AuthDb) private readonly db: AuthDb,
    @Inject(OtpService) private readonly otp: OtpService,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
    @Inject(FileStorage) private readonly files: FileStorage,
  ) {}

  sendOtp(rawPhone: string, purpose: OtpPurpose, ip?: string, via?: "sms" | "email") {
    return this.otp.send(phoneOrFail(rawPhone), purpose, ip, via);
  }

  async signup(input: SignupInput, meta: Meta): Promise<SignedIn> {
    const phone = phoneOrFail(input.phone);
    const email = input.email?.toLowerCase();
    await this.otp.consume(phone, "signup", input.code);
    const passwordHash = await hashSecret(input.password);

    return this.db.run(async (tx) => {
      if (await tx.user.findUnique({ where: { phone }, select: { id: true } })) {
        throw new AppError("already_exists", "This number already has an account. Sign in instead.");
      }
      if (email && (await tx.user.findUnique({ where: { email }, select: { id: true } }))) {
        throw new AppError("already_exists", "This email is already used by another account.", [{ path: "email", message: "taken" }]);
      }
      const now = new Date();
      const user = await tx.user.create({
        data: { id: newId(), phone, email, name: input.name, passwordHash, phoneVerifiedAt: now, lastLoginAt: now },
      });
      await audit(tx, { actorKind: "user", actorId: user.id, action: "user.signup", target: `user:${user.id}`, requestId: this.cls.getId() });
      const session = await startSession(tx, "shop", user.id, meta);
      return { body: await this.authBody(user), session };
    });
  }

  async login(input: LoginInput, meta: Meta): Promise<SignedIn> {
    const id = input.identifier.trim();
    const isEmail = id.includes("@");
    const phone = isEmail ? null : normPhone(id);
    const key = `login:${sha256((isEmail ? id.toLowerCase() : (phone ?? id)) || "")}`;
    await this.limiter.hit(`login-ip:${sha256(meta.ip ?? "unknown")}`, 60, LOGIN_WINDOW_SEC);
    await this.limiter.check(key, LOGIN_FAILS, "Too many wrong passwords. Wait 15 minutes or reset your password.");

    const user = await this.db.run((tx) =>
      isEmail ? tx.user.findUnique({ where: { email: id.toLowerCase() } }) : phone ? tx.user.findUnique({ where: { phone } }) : Promise.resolve(null),
    );
    const ok = await verifySecret(input.password, user?.passwordHash ?? (await dummyHash()));
    if (!user || !ok || user.status !== "active") {
      await this.limiter.fail(key, LOGIN_WINDOW_SEC);
      throw new AppError("unauthenticated", user && ok ? "This account is disabled." : "Wrong phone/email or password.");
    }
    await this.limiter.clear(key);

    return this.db.run(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      const session = await startSession(tx, "shop", user.id, meta);
      return { body: await this.authBody(user), session };
    });
  }

  async refresh(token: string | undefined, meta: Meta): Promise<SignedIn> {
    if (!token) throw new AppError("unauthenticated", "Please sign in.");
    const result = await this.db.run((tx) => rotate(tx, "shop", token, meta));
    if (!result.ok) throw new AppError("unauthenticated", "Please sign in again.", { reason: result.reason });
    const user = await this.db.run((tx) => tx.user.findUnique({ where: { id: result.subjectId } }));
    if (!user || user.status !== "active") throw new AppError("unauthenticated", "Please sign in again.");
    return { body: await this.authBody(user), session: result.session };
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    await this.db.run(async (tx) => {
      const family = await familyOf(tx, "shop", token);
      if (family) await revokeFamily(tx, "shop", family);
    });
  }

  async resetPassword(input: PasswordResetInput): Promise<void> {
    const phone = phoneOrFail(input.phone);
    await this.otp.consume(phone, "reset", input.code);
    const passwordHash = await hashSecret(input.password);
    await this.db.run(async (tx) => {
      const user = await tx.user.update({ where: { phone }, data: { passwordHash } });
      await revokeAllFor(tx, "shop", user.id);
      await audit(tx, { actorKind: "user", actorId: user.id, action: "user.password_reset", target: `user:${user.id}`, requestId: this.cls.getId() });
    });
    await this.limiter.clear(`login:${sha256(phone)}`);
  }

  /** The signed-in person: their shops and their shop applications. */
  async me(): Promise<{ user: UserView; memberships: MembershipView[]; applications: ApplicationView[] }> {
    const userId = this.cls.get("userId");
    if (!userId) throw new AppError("unauthenticated", "Please sign in.");
    return this.db.run(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new AppError("unauthenticated", "Please sign in again.");
      const members = await tx.tenantMember.findMany({
        where: { userId, status: "active" },
        include: { tenant: { select: { id: true, slug: true, nameEn: true, logoKey: true, status: true } } },
        orderBy: { createdAt: "asc" },
      });
      const apps = await tx.shopApplication.findMany({ where: { userId }, include: APPLICATION_PARTS, orderBy: { submittedAt: "desc" } });
      return {
        user: userView(user),
        memberships: members.map((m) => ({
          tenantId: m.tenant.id,
          slug: m.tenant.slug,
          name: m.tenant.nameEn,
          logo: mediaUrl(m.tenant.logoKey),
          status: m.tenant.status,
          roleId: m.roleId,
          isOwner: m.isOwner,
        })),
        applications: apps.map((a) => applicationView(a)),
      };
    });
  }

  /** Changes only the preferences that were sent; closed announcements are added to the list. */
  async savePrefs(input: UserPrefs): Promise<UserPrefs> {
    const userId = this.cls.get("userId");
    if (!userId || this.cls.get("supportSessionId")) throw new AppError("unauthenticated", "Please sign in.");
    return this.db.run(async (tx) => {
      await tx.$queryRaw`select id from users where id = ${userId}::uuid for update`;
      const user = await tx.user.findUnique({ where: { id: userId }, select: { prefs: true } });
      if (!user) throw new AppError("unauthenticated", "Please sign in again.");
      const old = (user.prefs ?? {}) as UserPrefs;
      const prefs: UserPrefs = { ...old, ...input, dismissed: [...new Set([...(old.dismissed ?? []), ...(input.dismissed ?? [])])].slice(-200) };
      await tx.user.update({ where: { id: userId }, data: { prefs } });
      return prefs;
    });
  }

  /** Their own photo, which everybody may see. `bytes` null removes it. */
  async setAvatar(bytes: Buffer | null): Promise<AvatarView> {
    const userId = this.cls.get("userId");
    if (!userId || this.cls.get("supportSessionId")) throw new AppError("unauthenticated", "Please sign in.");
    await this.limiter.hit(`avatar:${userId}`, 20, 3600, "Too many pictures in the last hour. Please wait a little.");
    const key = await swapPicture(this.files, "people", bytes, "avatar", (avatarKey) =>
      this.db.run(async (tx) => {
        await tx.$queryRaw`select id from users where id = ${userId}::uuid for update`;
        const before = await tx.user.findUnique({ where: { id: userId }, select: { avatarKey: true } });
        if (!before) throw new AppError("unauthenticated", "Please sign in again.");
        await tx.user.update({ where: { id: userId }, data: { avatarKey } });
        return before.avatarKey;
      }));
    return { avatar: mediaUrl(key) };
  }

  private async authBody(user: UserRow): Promise<AuthResponse> {
    return { accessToken: await this.tokens.sign({ sub: user.id, aud: "shop" }), expiresIn: ACCESS_TTL_SEC, user: userView(user) };
  }
}
