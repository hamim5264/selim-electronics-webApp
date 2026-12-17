import type { TicketView } from "@devengine/contracts/engage";
import { slaHours, type TicketPriority } from "@devengine/core/platform/rules";

type MessageRow = { id: string; kind: string; authorId: string; authorName: string; body: string; at: Date };
export type TicketRow = {
  id: string; no: number; tenantId: string; subject: string; category: string; priority: string; status: string;
  assigneeId: string | null; createdAt: Date; slaDueAt: Date; messages: MessageRow[];
};

/** Prisma `include` for a whole ticket. In a shop's scope the database hides internal notes. */
export const WITH_MESSAGES = { messages: { orderBy: { at: "asc" } } } as const;

export const authorsOf = (rows: TicketRow[]): string[] => rows.flatMap((t) => t.messages.map((m) => m.authorId));

/** `photos`: public photos of those who wrote, by the id of their account. */
export const ticketView = (t: TicketRow, photos: Map<string, string>): TicketView => ({
  id: t.id,
  number: `SUP-${t.no}`,
  tenantId: t.tenantId,
  subject: t.subject,
  category: t.category as TicketView["category"],
  priority: t.priority as TicketPriority,
  status: t.status as TicketView["status"],
  assigneeId: t.assigneeId,
  createdAt: t.createdAt.toISOString(),
  slaDueAt: t.slaDueAt.toISOString(),
  messages: t.messages.map((m) => ({ id: m.id, from: m.kind as "shop" | "staff" | "note", author: m.authorName, avatar: photos.get(m.authorId) ?? null, body: m.body, at: m.at.toISOString() })),
});

/** When the next reply is due, counted from now. */
export const replyDue = (priority: string, prioritySupport: boolean): Date =>
  new Date(Date.now() + slaHours(priority as TicketPriority, prioritySupport) * 3600_000);
