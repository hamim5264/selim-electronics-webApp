import { z } from "zod";
import { OtpCode, Password } from "./auth.ts";
import { CursorQuery, Id } from "./common.ts";

/** People who work at a shop: invitations, roles and what each person may do (H7). */
const name = (max: number) => z.string().trim().min(1).max(max);
const Email = z.union([z.literal(""), z.email().max(120)]).nullish().transform((v) => v?.toLowerCase() || undefined);
/** A system role ("role_cashier") or the id of one of the shop's own roles. */
const RoleId = z.string().min(1).max(60);

export type RoleView = { id: string; name: string; nameBn: string; system: boolean; permissions: string[]; discountLimitPct: number };
export const RoleInput = z.object({ name: name(60), nameBn: z.string().trim().max(60).default(""), permissions: z.array(z.string().max(60)).max(200), discountLimitPct: z.number().min(0).max(100) });
export type RoleInput = z.infer<typeof RoleInput>;

/** `userId` null: invited, not joined yet. Phone and email only for people who may see the staff list. */
export type MemberView = {
  id: string; userId: string | null; name: string; /** public address of their photo */ avatar: string | null; phone: string; email: string | null; roleId: string; /** empty = every branch */ branchIds: string[];
  status: "invited" | "active" | "deactivated"; owner: boolean; hasPin: boolean; lastActiveAt: string | null; createdAt: string; invitedBy: string | null; /** invited: the link stops working then */ expiresAt: string | null;
};
export type StaffView = { members: MemberView[]; roles: RoleView[] };

export const InviteInput = z.object({ name: name(80), phone: z.string().trim().min(10).max(20), email: Email, roleId: RoleId, branchIds: z.array(Id).max(200).default([]) });
export type InviteInput = z.infer<typeof InviteInput>;
/** The link is shown this once; the server keeps only its fingerprint. */
export type InviteDone = { member: MemberView; link: string; sms: "sent" | "failed" | "off"; email: "sent" | "failed" | "off" };
export const MemberUpdate = z.object({ roleId: RoleId, branchIds: z.array(Id).max(200) });
export type MemberUpdate = z.infer<typeof MemberUpdate>;

export const ActivityQuery = CursorQuery;
export type ActivityQuery = z.infer<typeof ActivityQuery>;
export type ActivityView = { id: string; at: string; action: string; target: string | null; details: Record<string, unknown> };
export type ActivityPage = { items: ActivityView[]; nextCursor: string | null };

/** What the person with the link sees before they join. */
export type InvitationView = { shop: string; slug: string; name: string; /** only the last digits */ phoneHint: string; role: string; roleBn: string; expiresAt: string; /** this number already has an account: its password is enough */ hasAccount: boolean };
export const AcceptInput = z.object({ name: name(80).optional(), password: Password, /** new people prove their phone number with this code */ code: OtpCode.optional() });
export type AcceptInput = z.infer<typeof AcceptInput>;

// ── branches ───────────────────────────────────────────────────────────────────────────
export const BranchInput = z.object({
  nameEn: name(120), nameBn: z.string().trim().max(120).default(""), kind: z.enum(["store", "warehouse"]).default("store"), address: z.string().trim().max(300).default(""), district: z.string().trim().max(60).default(""),
  phone: z.string().trim().regex(/^$|^(?:\+?880|0)1[3-9]\d{8}$/, "Check the phone number").default(""),
});
export type BranchInput = z.infer<typeof BranchInput>;
export type BranchView = { id: string; code: string; nameEn: string; nameBn: string | null; kind: "store" | "warehouse"; address: string; district: string; phone: string; archivedAt: string | null };
