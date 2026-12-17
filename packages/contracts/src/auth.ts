import { z } from "zod";

// Shop sign-in (owners and staff). The refresh token travels only in an httpOnly cookie;
// the access token is returned in the body and kept in memory by the client.

/** Bangladeshi mobile number as typed (01XXXXXXXXX, +8801…); the server normalises it. */
export const PhoneInput = z.string().trim().min(10).max(16);
export const Password = z.string().min(8, "at least 8 characters").max(128);
export const OtpCode = z.string().regex(/^\d{6}$/, "6 digits");
export const OtpPurpose = z.enum(["signup", "reset"]);

export const OtpSendInput = z.object({ phone: PhoneInput, purpose: OtpPurpose, /** a reset code to the email of the account */ via: z.enum(["sms", "email"]).default("sms") });
export type OtpSendInput = z.infer<typeof OtpSendInput>;
export const OtpSendResponse = z.object({
  sent: z.literal(true),
  /** seconds before another code may be requested */
  retryAfter: z.number().int(),
  /** development only: the code, because no SMS is sent locally */
  devCode: z.string().optional(),
});
export type OtpSendResponse = z.infer<typeof OtpSendResponse>;

export const SignupInput = z.object({
  phone: PhoneInput,
  code: OtpCode,
  name: z.string().trim().min(2).max(80),
  email: z.email().max(120).optional(),
  password: Password,
});
export type SignupInput = z.infer<typeof SignupInput>;

export const LoginInput = z.object({
  /** phone number or email */
  identifier: z.string().trim().min(3).max(120),
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const PasswordResetInput = z.object({ phone: PhoneInput, code: OtpCode, password: Password });
export type PasswordResetInput = z.infer<typeof PasswordResetInput>;

/** Personal choices that follow the person to every device (PATCH /me/prefs changes only what is sent). */
export const UserPrefs = z.object({
  lang: z.enum(["en", "bn"]).optional(),
  digits: z.enum(["en", "bn"]).optional(),
  /** ids of announcements this person closed */
  dismissed: z.array(z.uuid()).max(200).optional(),
});
export type UserPrefs = z.infer<typeof UserPrefs>;

export const UserView = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  /** public address of their photo */
  avatar: z.string().nullable(),
  prefs: UserPrefs,
});
export type UserView = z.infer<typeof UserView>;

export const AuthResponse = z.object({ accessToken: z.string(), expiresIn: z.number().int(), user: UserView });
export type AuthResponse = z.infer<typeof AuthResponse>;

export const MembershipView = z.object({
  tenantId: z.string(),
  slug: z.string(),
  name: z.string(),
  logo: z.string().nullable(),
  status: z.string(),
  roleId: z.string(),
  isOwner: z.boolean(),
});
export type MembershipView = z.infer<typeof MembershipView>;

// ── Super Admin (platform) sign-in: email + password, then a TOTP code (always required). ──

export const PlatformLoginInput = z.object({ email: z.email(), password: z.string().min(1).max(128) });
export type PlatformLoginInput = z.infer<typeof PlatformLoginInput>;

export const PlatformLoginResponse = z.discriminatedUnion("step", [
  /** first sign-in: scan this secret into an authenticator app, then send a code */
  z.object({ step: z.literal("totp_setup"), ticket: z.string(), secret: z.string(), otpauthUrl: z.string() }),
  z.object({ step: z.literal("totp"), ticket: z.string() }),
]);
export type PlatformLoginResponse = z.infer<typeof PlatformLoginResponse>;

export const PlatformTotpInput = z.object({ ticket: z.string().min(10), code: OtpCode });
export type PlatformTotpInput = z.infer<typeof PlatformTotpInput>;

export const PlatformUserView = z.object({ id: z.string(), email: z.string(), name: z.string(), role: z.string(), avatar: z.string().nullable() });
export type PlatformUserView = z.infer<typeof PlatformUserView>;

export const PlatformAuthResponse = z.object({ accessToken: z.string(), expiresIn: z.number().int(), user: PlatformUserView });
export type PlatformAuthResponse = z.infer<typeof PlatformAuthResponse>;
