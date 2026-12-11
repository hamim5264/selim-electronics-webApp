import { Inject, Injectable } from "@nestjs/common";
import type { ApplicationView } from "@devengine/contracts/applications";
import type { AuthResponse, LoginInput, MembershipView, PasswordResetInput, SignupInput, UserView } from "@devengine/contracts/auth";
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
import { applicationView } from "../applications/application-view.js";
import { OtpService, type OtpPurpose } from "./otp.service.js";
import { type IssuedSession, familyOf, revokeAllFor, revokeFamily, rotate, startSession } from "./sessions.js";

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

const userView = (u: { id: string; name: string; phone: string; email: string | null }): UserView => ({
  id: u.id,
  name: u.name,
  phone: u.phone,
  email: u.email,
});

@Injectable()
export class AuthService {
  constructor(
    @Inject(AuthDb) private readonly db: AuthDb,
    @Inject(OtpService) private readonly otp: OtpService,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  sendOtp(rawPhone: string, purpose: OtpPurpose, ip?: string) {
    return this.otp.send(phoneOrFail(rawPhone), purpose, ip);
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
        include: { tenant: { select: { id: true, slug: true, nameEn: true, status: true } } },
        orderBy: { createdAt: "asc" },
      });
      const apps = await tx.shopApplication.findMany({ where: { userId }, orderBy: { submittedAt: "desc" } });
      return {
        user: userView(user),
        memberships: members.map((m) => ({
          tenantId: m.tenant.id,
          slug: m.tenant.slug,
          name: m.tenant.nameEn,
          status: m.tenant.status,
          roleId: m.roleId,
          isOwner: m.isOwner,
        })),
        applications: apps.map(applicationView),
      };
    });
  }

  private async authBody(user: { id: string; name: string; phone: string; email: string | null }): Promise<AuthResponse> {
    return { accessToken: await this.tokens.sign({ sub: user.id, aud: "shop" }), expiresIn: ACCESS_TTL_SEC, user: userView(user) };
  }
}
