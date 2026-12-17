import { Inject, Injectable } from "@nestjs/common";
import type { OtpSendResponse } from "@devengine/contracts/auth";
import { RateLimiter } from "../../common/rate-limit.js";
import { newId } from "../../common/ids.js";
import { newOtp, otpHash, sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { AuthDb } from "../../db/auth-db.js";
import { MAILER, type Mailer } from "../messaging/mail.js";
import { SMS_SENDER, type SmsSender } from "./sms.js";
import { brandShort } from "../../common/brand.js";

/** Codes of one shop's website. A code of one shop never works at another. */
type StorePurpose = `store:${string}`;
export const storePurpose = (tenantId: string, what: string): StorePurpose => `store:${tenantId}:${what}`;
export type OtpPurpose = "signup" | "reset" | StorePurpose;

const TTL_MS = 5 * 60_000;
const RESEND_SEC = 60;
const PER_HOUR = 5;
const MAX_ATTEMPTS = 5;

/** One-time codes by SMS: 6 digits, 5 minutes, one per 60 s and five per hour per number, 20 per hour per IP. */
@Injectable()
export class OtpService {
  constructor(
    @Inject(AuthDb) private readonly db: AuthDb,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
    @Inject(ENV) private readonly env: Env,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {}

  async send(phone: string, purpose: OtpPurpose, ip: string | undefined, via: "sms" | "email" = "sms"): Promise<OtpSendResponse> {
    await this.limiter.hit(`otp-ip:${sha256(ip ?? "unknown")}`, 20, 3600);
    const email = via === "email" ? await this.emailOf(phone, purpose) : null;
    const code = await this.issue(phone, purpose, ip);
    if (email) {
      await this.mailer.send({ to: email, subject: `Your ${brandShort()} code`, text: `Your code to set a new password is ${code}.\nIt is valid for 5 minutes. If you didn't ask for it, ignore this email. Never share it.` });
      return this.sent(code);
    }
    await this.sms.send(phone, `${brandShort()} code: ${code}. Valid for 5 minutes. Never share it.`, "otp");
    return this.sent(code);
  }

  /** A code for a shop's website. The limits per number count over every shop, so nobody can be flooded through many of them. */
  async sendForStore(phone: string, tenantId: string, what: string, shopName: string, ip: string | undefined): Promise<OtpSendResponse> {
    await this.limiter.hit(`otp-store-ip:${sha256(ip ?? "unknown")}`, 20, 3600);
    const code = await this.issue(phone, storePurpose(tenantId, what), ip);
    await this.sms.send(phone, `${shopName}: your code is ${code}. Valid for 5 minutes. Never share it.`, "otp");
    return this.sent(code);
  }

  /** A reset code can go to the email of the account; a new number is always proved by SMS. */
  private async emailOf(phone: string, purpose: OtpPurpose): Promise<string> {
    if (purpose !== "reset") throw new AppError("validation_failed", "This code is only sent by SMS.", [{ path: "via", message: "sms" }]);
    if (!this.mailer.live && !this.env.OTP_DEV_ECHO) throw new AppError("unavailable", "Codes by email aren't available. Use SMS.", { reason: "email_off" });
    const user = await this.db.run((tx) => tx.user.findUnique({ where: { phone }, select: { email: true } }));
    if (!user) throw new AppError("not_found", "No account uses this number.");
    if (!user.email) throw new AppError("validation_failed", "This account has no email address. Use SMS.", [{ path: "via", message: "no_email" }]);
    return user.email;
  }

  private sent(code: string): OtpSendResponse {
    return { sent: true, retryAfter: RESEND_SEC, ...(this.env.OTP_DEV_ECHO ? { devCode: code } : {}) };
  }

  private async issue(phone: string, purpose: OtpPurpose, ip: string | undefined): Promise<string> {
    const code = newOtp();
    await this.db.run(async (tx) => {
      const user = await tx.user.findUnique({ where: { phone }, select: { id: true } });
      if (purpose === "signup" && user) throw new AppError("already_exists", "This number already has an account. Sign in instead.");
      if (purpose === "reset" && !user) throw new AppError("not_found", "No account uses this number.");

      const hourAgo = new Date(Date.now() - 3600_000);
      const recent = await tx.otpCode.findMany({
        where: { phone, purpose: purpose.startsWith("store:") ? { startsWith: "store:" } : purpose, createdAt: { gt: hourAgo } },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      const last = recent[0]?.createdAt.getTime();
      if (last && Date.now() - last < RESEND_SEC * 1000) {
        throw new AppError("rate_limited", "Please wait a minute before asking for another code.", {
          retryAfter: Math.ceil((RESEND_SEC * 1000 - (Date.now() - last)) / 1000),
        });
      }
      if (recent.length >= PER_HOUR) throw new AppError("rate_limited", "Too many codes for this number. Try again in an hour.", { retryAfter: 3600 });

      await tx.otpCode.create({
        data: { id: newId(), phone, purpose, codeHash: otpHash(this.env.JWT_SECRET, phone, purpose, code), expiresAt: new Date(Date.now() + TTL_MS), ip },
      });
    });

    return code;
  }

  /**
   * Checks and consumes the newest unused code. Runs in its own transaction so a wrong
   * guess is counted even though the caller then fails the request.
   */
  async consume(phone: string, purpose: OtpPurpose, code: string): Promise<void> {
    const result = await this.db.run(async (tx) => {
      const row = await tx.otpCode.findFirst({
        where: { phone, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
      });
      if (!row) return "expired" as const;
      if (row.attempts >= MAX_ATTEMPTS) return "locked" as const;
      if (row.codeHash !== otpHash(this.env.JWT_SECRET, phone, purpose, code)) {
        await tx.otpCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
        return row.attempts + 1 >= MAX_ATTEMPTS ? ("locked" as const) : ("wrong" as const);
      }
      await tx.otpCode.update({ where: { id: row.id }, data: { consumedAt: new Date() } });
      return "ok" as const;
    });
    if (result === "ok") return;
    const message =
      result === "expired" ? "The code expired. Ask for a new one." : result === "locked" ? "Too many wrong codes. Ask for a new one." : "That code is not right.";
    throw new AppError("validation_failed", message, [{ path: "code", message }]);
  }
}
