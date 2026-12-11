import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";

/** An opaque random token (refresh tokens): 32 bytes, base64url. Only its hash is stored. */
export const newOpaqueToken = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** 6-digit one-time code. */
export const newOtp = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
/** OTP codes are hashed with a server secret, so a leaked table can't be brute-forced offline. */
export const otpHash = (secret: string, phone: string, purpose: string, code: string) =>
  createHmac("sha256", secret).update(`${phone}|${purpose}|${code}`).digest("hex");
