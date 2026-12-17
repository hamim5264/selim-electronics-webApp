import { z } from "zod";
import { AuditView } from "./platform.ts";
import { DeliveryView } from "./applications.ts";

/** Super Admin: one shop's people, notes, use, and the end of its data; the whole audit log; the state of the server. */

export const ShopPersonView = z.object({
  memberId: z.string(), name: z.string(), avatar: z.string().nullable(), phone: z.string(), email: z.string().nullable(), role: z.string(), isOwner: z.boolean(), status: z.string(), lastSeenAt: z.string().nullable(),
});
export type ShopPersonView = z.infer<typeof ShopPersonView>;
export const ShopNoteView = z.object({ id: z.string(), body: z.string(), pinned: z.boolean(), author: z.string(), at: z.string() });
export type ShopNoteView = z.infer<typeof ShopNoteView>;
export const ShopExportView = z.object({ id: z.string(), status: z.enum(["queued", "done", "failed"]), size: z.number().nullable(), rows: z.number().nullable(), by: z.string(), createdAt: z.string(), expiresAt: z.string() });
export type ShopExportView = z.infer<typeof ShopExportView>;
export const ShopDeletionView = z.object({ id: z.string(), reason: z.string(), by: z.string(), createdAt: z.string(), dueAt: z.string(), doneAt: z.string().nullable() });
export type ShopDeletionView = z.infer<typeof ShopDeletionView>;

/** GET /platform/tenants/:id/care */
export const ShopCare = z.object({
  people: z.array(ShopPersonView),
  branches: z.array(z.object({ id: z.string(), name: z.string(), kind: z.string(), district: z.string() })),
  notes: z.array(ShopNoteView),
  exports: z.array(ShopExportView),
  /** waiting or done; null: none */
  deletion: ShopDeletionView.nullable(),
  messages: z.array(DeliveryView),
  website: z.string().nullable(),
});
export type ShopCare = z.infer<typeof ShopCare>;

export const NoteInput = z.object({ body: z.string().trim().min(2).max(2000) });
export const NotePatch = z.object({ pinned: z.boolean() });
export const ReasonInput = z.object({ reason: z.string().trim().min(10).max(300) });
/** `confirm`: the shop's address, typed by hand. */
export const DeletionInput = ReasonInput.extend({ confirm: z.string().trim().max(60) });
export type DeletionInput = z.infer<typeof DeletionInput>;
export const DELETION_WAIT_DAYS = 30;

// ── audit log ──────────────────────────────────────────────────────────────────────────
export const AuditQuery = z.object({
  group: z.string().max(30).optional(),
  /** a team member's id, or "system" | "shop" */
  actor: z.string().max(40).optional(),
  tenantId: z.uuid().optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
});
export type AuditQuery = z.infer<typeof AuditQuery>;
/** `total` only with the first page. */
export const AuditPage = z.object({ items: z.array(AuditView), nextCursor: z.string().nullable(), total: z.number().int().nullable() });
export type AuditPage = z.infer<typeof AuditPage>;

// ── the server ─────────────────────────────────────────────────────────────────────────
export const SystemView = z.object({
  version: z.string(),
  startedAt: z.string(),
  database: z.object({ ok: z.boolean(), ms: z.number(), sizeMb: z.number().nullable() }),
  redis: z.object({ ok: z.boolean(), ms: z.number() }),
  /** last sign of life of the background jobs (every minute); in development they run inside the API */
  worker: z.object({ ok: z.boolean(), lastSeenAt: z.string().nullable() }),
  queues: z.array(z.object({ name: z.string(), waiting: z.number().int(), active: z.number().int(), failed: z.number().int() })),
  sms: z.object({ live: z.boolean(), provider: z.string() }),
  email: z.object({ live: z.boolean() }),
  push: z.object({ live: z.boolean() }),
  gateway: z.enum(["live", "test"]).nullable(),
  files: z.string(),
});
export type SystemView = z.infer<typeof SystemView>;
export const TestMessageInput = z.discriminatedUnion("channel", [z.object({ channel: z.literal("sms"), to: z.string().trim().min(8).max(20) }), z.object({ channel: z.literal("email"), to: z.email() })]);
export type TestMessageInput = z.infer<typeof TestMessageInput>;

// ── the signed-in team member ──────────────────────────────────────────────────────────
export const AccountView = z.object({
  id: z.string(), name: z.string(), avatar: z.string().nullable(), email: z.string(), role: z.string(), totpSince: z.string().nullable(), lastLoginAt: z.string().nullable(),
  sessions: z.array(z.object({ id: z.string(), device: z.string(), ip: z.string(), startedAt: z.string(), usedAt: z.string(), current: z.boolean() })),
});
export type AccountView = z.infer<typeof AccountView>;
export const AccountNameInput = z.object({ name: z.string().trim().min(2).max(80) });
export const AccountPasswordInput = z.object({ current: z.string().min(1).max(200), next: z.string().min(12, "Use at least 12 characters").max(200) });
export type AccountPasswordInput = z.infer<typeof AccountPasswordInput>;
/** A new authenticator: the password first gives the key, then a code from it turns it on. */
export const TotpStartInput = z.object({ password: z.string().min(1).max(200) });
export const TotpConfirmInput = z.object({ ticket: z.string().max(4000), code: z.string().regex(/^\d{6}$/) });
export const ForgotInput = z.object({ email: z.email().trim().toLowerCase() });
/** `emailOn` false: this server sends no email, so ask another owner for a new link. Never says whether the account exists. */
export type ForgotResult = { emailOn: boolean };
export type TotpStart = { ticket: string; secret: string; otpauthUrl: string };
