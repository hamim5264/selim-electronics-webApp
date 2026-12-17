import { Inject, Injectable } from "@nestjs/common";
import { SignJWT, errors, jwtVerify } from "jose";
import { ENV, type Env } from "../../config/env.js";
import { AppError } from "../errors/app-error.js";

/** Who a token is for: shop users, DevEngine staff, or a half-finished Super Admin sign-in. */
export type Audience = "shop" | "platform" | "platform_mfa" | "support" | "store_otp";

export type AccessClaims = { sub: string; aud: Audience; sid?: string; role?: string; /** till tokens: the registered device and when the PIN was typed (seconds) */ did?: string; pin?: number };

export const ACCESS_TTL_SEC = 15 * 60;
const ISSUER = "devengine";

/** HS256 JWTs (jose). Short-lived access tokens; refresh tokens are opaque and stored hashed. */
@Injectable()
export class TokenService {
  private readonly key: Uint8Array;

  constructor(@Inject(ENV) env: Env) {
    this.key = new TextEncoder().encode(env.JWT_SECRET);
  }

  sign(claims: AccessClaims, ttlSec = ACCESS_TTL_SEC): Promise<string> {
    const { sub, aud, ...rest } = claims;
    return new SignJWT(rest)
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(sub)
      .setAudience(aud)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSec)
      .sign(this.key);
  }

  /**
   * Accepts any of `aud` (e.g. a shop route takes a shop or a support token); returns which one.
   * `expiredForSec`: also a token that ran out at most this long ago (only to renew a till's sign-in).
   */
  async verify(token: string, aud: Audience | Audience[], expiredForSec = 0): Promise<AccessClaims> {
    const auds = Array.isArray(aud) ? aud : [aud];
    try {
      const { payload } = await jwtVerify(token, this.key, { audience: auds, issuer: ISSUER, algorithms: ["HS256"], clockTolerance: expiredForSec });
      if (typeof payload.sub !== "string") throw new Error("no subject");
      const got = (Array.isArray(payload.aud) ? payload.aud : [payload.aud]).find((a): a is Audience => auds.includes(a as Audience));
      if (!got) throw new Error("audience");
      return {
        sub: payload.sub,
        aud: got,
        sid: typeof payload.sid === "string" ? payload.sid : undefined,
        did: typeof payload.did === "string" ? payload.did : undefined,
        pin: typeof payload.pin === "number" ? payload.pin : undefined,
        role: typeof payload.role === "string" ? payload.role : undefined,
      };
    } catch (e) {
      const expired = e instanceof errors.JWTExpired;
      throw new AppError("unauthenticated", expired ? "Your session expired. Sign in again." : "Please sign in.", expired ? { reason: "expired" } : undefined);
    }
  }
}
