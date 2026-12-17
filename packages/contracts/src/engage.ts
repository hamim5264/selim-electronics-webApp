import { z } from "zod";

/** Feature flags, announcements and support tickets (H1): Super Admin manages them, shops see the result. */

const When = z.iso.datetime({ offset: true });

// ── feature flags (rollout of unfinished work; separate from what plans sell) ──────────
export const FLAG_MODES = ["off", "tenants", "percent", "all"] as const;
export const FlagView = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string(),
  mode: z.enum(FLAG_MODES),
  percent: z.number().int(),
  tenantIds: z.array(z.string()),
  updatedAt: z.string(),
});
export type FlagView = z.infer<typeof FlagView>;
export const FlagKey = z.string().trim().regex(/^flag\.[a-z0-9_]{2,40}$/, 'starts with "flag." then small letters, digits or _');
export const FlagInput = z.object({
  label: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300),
  mode: z.enum(FLAG_MODES),
  percent: z.number().int().min(0).max(100),
  tenantIds: z.array(z.uuid()).max(5000),
});
export type FlagInput = z.infer<typeof FlagInput>;

// ── announcements ──────────────────────────────────────────────────────────────────────
const Target = z.object({
  plans: z.array(z.string().max(80)).max(100),
  verticals: z.array(z.string().max(40)).max(20),
  statuses: z.array(z.string().max(40)).max(20),
  districts: z.array(z.string().max(80)).max(100),
  tenantIds: z.array(z.uuid()).max(5000),
});
/** An in-app path or an https link: never javascript: or another scheme. */
const Link = z.string().trim().max(300).regex(/^(\/(?!\/)|https:\/\/)/, "start with / or https://");
const announcement = {
  kind: z.enum(["banner", "modal", "inbox"]),
  tone: z.enum(["info", "warning", "success"]),
  titleEn: z.string().trim().min(3).max(120),
  titleBn: z.string().trim().max(120),
  bodyEn: z.string().trim().min(3).max(1000),
  bodyBn: z.string().trim().max(1000),
  ctaLabel: z.string().trim().max(40).nullable(),
  ctaUrl: Link.nullable(),
};
export const AnnouncementInput = z
  .object({ ...announcement, target: Target, startsAt: When, endsAt: When.nullable() })
  .refine((a) => !a.endsAt || new Date(a.endsAt) > new Date(a.startsAt), { path: ["endsAt"], message: "must be after the start" });
export type AnnouncementInput = z.infer<typeof AnnouncementInput>;

/** What a shop receives in /context: never who else was targeted. */
export const ShopAnnouncement = z.object({ id: z.string(), ...announcement, startsAt: z.string(), endsAt: z.string().nullable() });
export type ShopAnnouncement = z.infer<typeof ShopAnnouncement>;
export const AnnouncementView = ShopAnnouncement.extend({ target: Target, createdAt: z.string(), createdBy: z.string() });
export type AnnouncementView = z.infer<typeof AnnouncementView>;

// ── support tickets ────────────────────────────────────────────────────────────────────
export const TICKET_CATEGORIES = ["billing", "technical", "onboarding", "verification", "feature"] as const;
export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export const TICKET_STATUS = ["open", "pending", "solved"] as const;

export const TicketMessageView = z.object({ id: z.string(), from: z.enum(["shop", "staff", "note"]), author: z.string(), /** public address of their photo */ avatar: z.string().nullable(), body: z.string(), at: z.string() });
export const TicketView = z.object({
  id: z.string(),
  /** SUP-1001 */
  number: z.string(),
  tenantId: z.string(),
  subject: z.string(),
  category: z.enum(TICKET_CATEGORIES),
  priority: z.enum(TICKET_PRIORITIES),
  status: z.enum(TICKET_STATUS),
  assigneeId: z.string().nullable(),
  createdAt: z.string(),
  slaDueAt: z.string(),
  /** a shop never receives internal notes (from: "note") */
  messages: z.array(TicketMessageView),
});
export type TicketView = z.infer<typeof TicketView>;

const Body = z.string().trim().min(2).max(5000);
export const TicketCreateInput = z.object({ subject: z.string().trim().min(3).max(150), category: z.enum(TICKET_CATEGORIES), body: Body });
export type TicketCreateInput = z.infer<typeof TicketCreateInput>;
export const TicketMessageInput = z.object({ body: Body });
export type TicketMessageInput = z.infer<typeof TicketMessageInput>;
export const TicketReplyInput = z.object({ body: Body, internal: z.boolean().default(false) });
export type TicketReplyInput = z.infer<typeof TicketReplyInput>;
export const TicketUpdateInput = z.object({
  status: z.enum(["open", "solved"]).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assigneeId: z.uuid().nullable().optional(),
});
export type TicketUpdateInput = z.infer<typeof TicketUpdateInput>;
