import { z } from "zod";

/**
 * Shop-side access (H1 part 3): registered tills, staff PIN switching on a till, and
 * DevEngine support sessions the owner approves.
 */

// ── tills (devices) and PINs ───────────────────────────────────────────────────────────
export const PinInput = z.object({ pin: z.string().regex(/^\d{4,6}$/, "4 to 6 digits") });
export type PinInput = z.infer<typeof PinInput>;

export const DeviceCreateInput = z.object({ name: z.string().trim().min(2).max(60), branchId: z.uuid().optional() });
export type DeviceCreateInput = z.infer<typeof DeviceCreateInput>;

export const DeviceView = z.object({
  id: z.string(),
  name: z.string(),
  branchId: z.string().nullable(),
  createdAt: z.string(),
  lastSeenAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
});
export type DeviceView = z.infer<typeof DeviceView>;

/** Shown once: the till keeps `deviceToken` and sends it as `X-Device-Token`. */
export const DeviceCreated = z.object({ device: DeviceView, deviceToken: z.string() });
export type DeviceCreated = z.infer<typeof DeviceCreated>;

/** Who can sign in on a till: active members with a PIN. */
export const PinMemberView = z.object({ id: z.string(), name: z.string(), avatar: z.string().nullable(), roleId: z.string(), locked: z.boolean() });
export type PinMemberView = z.infer<typeof PinMemberView>;

export const PinSwitchInput = z.object({ memberId: z.uuid(), pin: z.string().regex(/^\d{4,6}$/) });
export type PinSwitchInput = z.infer<typeof PinSwitchInput>;

export const PinSwitchResult = z.object({ accessToken: z.string(), expiresAt: z.string(), memberId: z.string(), userId: z.string() });
export type PinSwitchResult = z.infer<typeof PinSwitchResult>;

// ── support sessions ───────────────────────────────────────────────────────────────────
export const SUPPORT_STATUS = ["requested", "active", "declined", "ended"] as const;

export const SupportSessionView = z.object({
  id: z.string(),
  tenantId: z.string(),
  staffName: z.string(),
  reason: z.string(),
  emergency: z.boolean(),
  status: z.enum(SUPPORT_STATUS),
  requestedAt: z.string(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  endedAt: z.string().nullable(),
});
export type SupportSessionView = z.infer<typeof SupportSessionView>;

export const SupportRequestInput = z.object({ reason: z.string().trim().min(10).max(300), emergency: z.boolean().default(false) });
export type SupportRequestInput = z.infer<typeof SupportRequestInput>;

export const SupportToken = z.object({ accessToken: z.string(), expiresAt: z.string(), slug: z.string() });
export type SupportToken = z.infer<typeof SupportToken>;
