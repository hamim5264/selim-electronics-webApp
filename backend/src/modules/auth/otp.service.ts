import { Inject, Injectable } from "@nestjs/common";
import type { OtpSendResponse } from "@devengine/contracts/auth";
import { RateLimiter } from "../../common/rate-limit.js";
import { newId } from "../../common/ids.js";
import { newOtp, otpHash, sha256 } from "../../common/crypto/tokens.js";
import { AppError } from "../../common/errors/app-error.js";
import { ENV, type Env } from "../../config/env.js";
import { AuthDb } from "../../db/auth-db.js";
import { SMS_SENDER, type SmsSender } from "./sms.js";

export type OtpPurpose = "signup" | "reset";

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
  ) {}

  async send(phone: string, purpose: OtpPurpose, ip: string | undefined): Promise<OtpSendResponse> {
    await this.limiter.hit(`otp-ip:${sha256(ip ?? "unknown")}`, 20, 3600);
    const code = newOtp();

    await this.db.run(async (tx) => {
      const user = await tx.user.findUnique({ where: { phone }, select: { id: true } });
      if (purpose === "signup" && user) throw new AppError("already_exists", "This number already has an account. Sign in instead.");
      if (purpose === "reset" && !user) throw new AppError("not_found", "No account uses this number.");

      const hourAgo = new Date(Date.now() - 3600_000);
      const recent = await tx.otpCode.findMany({
        where: { phone, purpose, createdAt: { gt: hourAgo } },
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

    await this.sms.send(phone, `DevEngine code: ${code}. Valid for 5 minutes. Never share it.`, "otp");
    return { sent: true, retryAfter: RESEND_SEC, ...(this.env.OTP_DEV_ECHO ? { devCode: code } : {}) };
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
