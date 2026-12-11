import type { PlatformMemberView } from "@devengine/contracts/settings";

type Row = { id: string; name: string; email: string; role: string; status: string; totpEnabledAt: Date | null; lastLoginAt: Date | null };

export const memberView = (u: Row): PlatformMemberView => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role as PlatformMemberView["role"],
  status: u.status as PlatformMemberView["status"],
  totp: !!u.totpEnabledAt,
  lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
});
