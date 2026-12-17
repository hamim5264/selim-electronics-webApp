import { Body, Controller, Get, HttpCode, Inject, Injectable, Param, Post, Req, Res } from "@nestjs/common";
import { AcceptInput, type InvitationView } from "@devengine/contracts/staff";
import type { Request, Response } from "express";
import { ClsService } from "nestjs-cls";
import { SHOP_REFRESH_COOKIE, setRefreshCookie } from "../../common/auth/cookies.js";
import { Public } from "../../common/auth/public.decorator.js";
import type { RequestContext } from "../../common/context/request-context.js";
import { sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { RateLimiter } from "../../common/rate-limit.js";
import { ZodPipe } from "../../common/validation/zod.pipe.js";
import { ENV, cookieSecure, type Env } from "../../config/env.js";
import { audit } from "../../db/audit.js";
import { AuthDb } from "../../db/auth-db.js";
import { TenantDb } from "../../db/tenant-db.js";
import { customRoles, roleOf } from "../tenancy/roles.js";
import { AuthService, type SignedIn } from "./auth.service.js";
import { COOKIE_PATH, meta } from "./auth.controller.js";
import { SHOP_REFRESH_TTL_MS } from "./sessions.js";

type Found = { id: string; tenantId: string; phone: string; name: string; email: string | null; roleId: string; expiresAt: Date; slug: string; shop: string; user: { id: string } | null };
const gone = () => new AppError("not_found", "This invitation doesn't work any more. Ask the shop for a new one.", { reason: "invitation_gone" });

/** The other end of an invitation link: what it is for, and joining with a new or an existing account. */
@Injectable()
export class InvitationsService {
  constructor(
    @Inject(AuthDb) private readonly authDb: AuthDb, @Inject(TenantDb) private readonly db: TenantDb, @Inject(AuthService) private readonly auth: AuthService, @Inject(RateLimiter) private readonly limiter: RateLimiter, @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
  ) {}

  async view(token: string, ip: string | undefined): Promise<InvitationView> {
    const i = await this.find(token, ip);
    const role = await this.db.runAs(i.tenantId, async (tx) => roleOf(await customRoles(tx), i.roleId));
    return { shop: i.shop, slug: i.slug, name: i.name, phoneHint: `•••• ${i.phone.slice(-4)}`, role: role?.name ?? "", roleBn: role?.nameBn ?? "", expiresAt: i.expiresAt.toISOString(), hasAccount: !!i.user };
  }

  /** The code goes to the invited number, never to one the visitor types. */
  async sendCode(token: string, ip: string | undefined) {
    const i = await this.find(token, ip);
    return this.auth.sendOtp(i.phone, "signup", ip);
  }

  /** A new person: the code, a name and a password make the account. Somebody with an account: their password. */
  async accept(token: string, input: AcceptInput, m: { userAgent?: string; ip?: string }): Promise<SignedIn & { slug: string }> {
    const i = await this.find(token, m.ip);
    let signed: SignedIn;
    if (i.user) signed = await this.auth.login({ identifier: i.phone, password: input.password }, m);
    else {
      if (!input.code) throw new AppError("validation_failed", "Enter the code we sent to your phone.", [{ path: "code", message: "required" }]);
      signed = await this.auth.signup({ phone: i.phone, code: input.code, name: input.name?.trim() || i.name, password: input.password }, m);
    }
    await this.join(i, signed.body.user.id);
    return { ...signed, slug: i.slug };
  }

  /** Already signed in with the invited number. */
  async joinSignedIn(token: string, ip: string | undefined): Promise<{ slug: string }> {
    const i = await this.find(token, ip), userId = this.cls.get("userId");
    if (!userId || this.cls.get("supportSessionId")) throw new AppError("unauthenticated", "Please sign in.");
    if (i.user?.id !== userId) throw new AppError("forbidden", "This invitation is for another phone number. Sign out first.", { reason: "other_person" });
    await this.join(i, userId);
    return { slug: i.slug };
  }

  /** The invitation's id becomes the membership's: its seat was taken when the person was invited. */
  private join(i: Found, userId: string): Promise<void> {
    return this.db.runAs(i.tenantId, async (tx) => {
      const { count } = await tx.invitation.updateMany({ where: { id: i.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, data: { acceptedAt: new Date() } });
      if (!count) throw gone();
      const row = await tx.invitation.findFirstOrThrow({ where: { id: i.id } });
      if (await tx.tenantMember.count({ where: { userId } })) throw new AppError("already_exists", "You already work at this shop. Just sign in.");
      await tx.tenantMember.create({ data: { id: i.id, tenantId: i.tenantId, userId, roleId: row.roleId, branchIds: row.branchIds } });
      await audit(tx, { tenantId: i.tenantId, actorKind: "member", actorId: userId, action: "staff.joined", target: `member:${i.id}`, requestId: this.cls.getId() });
    });
  }

  private async find(token: string, ip: string | undefined): Promise<Found> {
    await this.limiter.hit(`invitation-ip:${sha256(ip ?? "unknown")}`, 60, 600);
    if (token.length < 20 || token.length > 200) throw gone();
    const found = await this.authDb.run(async (tx) => {
      const i = await tx.invitation.findUnique({ where: { tokenHash: sha256(token) } });
      if (!i || i.acceptedAt || i.revokedAt || i.expiresAt.getTime() <= Date.now()) return null;
      const t = await tx.tenant.findUnique({ where: { id: i.tenantId }, select: { slug: true, nameEn: true, status: true } });
      if (!t || t.status === "suspended" || t.status === "closed") return null;
      return { ...i, slug: t.slug, shop: t.nameEn, user: await tx.user.findUnique({ where: { phone: i.phone }, select: { id: true } }) };
    });
    if (!found) throw gone();
    return found;
  }
}

@Controller("invitations/:token")
export class InvitationsController {
  constructor(@Inject(InvitationsService) private readonly svc: InvitationsService, @Inject(ENV) private readonly env: Env) {}

  @Public()
  @Get()
  view(@Param("token") token: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.set({ "cache-control": "no-store", "referrer-policy": "no-referrer" });
    return this.svc.view(token, req.ip);
  }

  @Public()
  @Post("otp")
  @HttpCode(200)
  otp(@Param("token") token: string, @Req() req: Request) {
    return this.svc.sendCode(token, req.ip);
  }

  @Public()
  @Post("accept")
  @HttpCode(200)
  async accept(@Param("token") token: string, @Body(new ZodPipe(AcceptInput)) body: AcceptInput, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.svc.accept(token, body, meta(req));
    setRefreshCookie(res, SHOP_REFRESH_COOKIE, COOKIE_PATH, r.session.token, SHOP_REFRESH_TTL_MS, cookieSecure(this.env));
    return { ...r.body, slug: r.slug };
  }

  @Post("join")
  @HttpCode(200)
  join(@Param("token") token: string, @Req() req: Request) {
    return this.svc.joinSignedIn(token, req.ip);
  }
}
