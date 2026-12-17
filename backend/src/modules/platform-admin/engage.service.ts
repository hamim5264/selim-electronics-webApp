import { noteProblem } from "../../common/errors/problems.js";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { AnnouncementInput, AnnouncementView, FlagInput, FlagView, TicketReplyInput, TicketUpdateInput, TicketView } from "@devengine/contracts/engage";
import { ticketNotice } from "@devengine/core/notices";
import { platformRoleCan, type PlatformPermission } from "@devengine/core/platform/rules";
import { ClsService } from "nestjs-cls";
import type { RequestContext } from "../../common/context/request-context.js";
import { AppError } from "../../common/errors/app-error.js";
import { newId } from "../../common/ids.js";
import { audit } from "../../db/audit.js";
import { PlatformDb } from "../../db/platform-db.js";
import { TenantDb, type JsonInput, type Tx } from "../../db/tenant-db.js";
import { Notices } from "../notices/notices.service.js";
import { WITH_MESSAGES, authorsOf, replyDue, ticketView } from "../support/ticket-view.js";
import { announcementView } from "../tenancy/engage-reader.js";
import { EntitlementsService } from "../tenancy/entitlements.service.js";
import { brandShort, brandText } from "../../common/brand.js";
import { readPhotos } from "../tenancy/people.js";

type FlagRow = { key: string; label: string; description: string; mode: string; percent: number; tenantIds: string[]; updatedAt: Date };
const flagView = (f: FlagRow): FlagView => ({
  key: f.key, label: f.label, description: f.description, mode: f.mode as FlagView["mode"], percent: f.percent, tenantIds: f.tenantIds, updatedAt: f.updatedAt.toISOString(),
});
const MODE_TEXT = (f: FlagInput) =>
  f.mode === "off" ? "off" : f.mode === "all" ? "on for every shop" : f.mode === "tenants" ? `on for ${f.tenantIds.length} chosen shops` : `on for ${f.percent}% of shops`;

/** The part of Super Admin's state that lives here (GET /platform/state). */
export async function readEngage(tx: Tx): Promise<{ flags: FlagView[]; announcements: AnnouncementView[]; tickets: TicketView[] }> {
  const flags = await tx.featureFlag.findMany({ orderBy: { key: "asc" } });
  const announcements = await tx.announcement.findMany({ where: { archivedAt: null }, orderBy: { startsAt: "desc" }, take: 200 });
  // Everything still open, plus the latest solved ones.
  const open = await tx.supportTicket.findMany({ where: { status: { not: "solved" } }, include: WITH_MESSAGES, orderBy: { slaDueAt: "asc" }, take: 500 });
  const solved = await tx.supportTicket.findMany({ where: { status: "solved" }, include: WITH_MESSAGES, orderBy: { updatedAt: "desc" }, take: 100 });
  const tickets = [...open, ...solved], photos = await readPhotos(tx, authorsOf(tickets));
  return { flags: flags.map(flagView), announcements: announcements.map(announcementView), tickets: tickets.map((t) => ticketView(t, photos)) };
}

/** Super Admin: feature flags, announcements and the support desk. Every change is audited. */
@Injectable()
export class EngageService {
  private readonly logger = new Logger("EngageService");
  constructor(
    @Inject(PlatformDb) private readonly db: PlatformDb,
    @Inject(EntitlementsService) private readonly entitlements: EntitlementsService,
    @Inject(ClsService) private readonly cls: ClsService<RequestContext>,
    @Inject(TenantDb) private readonly shops: TenantDb,
    @Inject(Notices) private readonly notices: Notices,
  ) {}

  // ── feature flags ─────────────────────────────────────────────────────────────────────
  /** Creates the flag when the key is new. */
  saveFlag(key: string, input: FlagInput): Promise<FlagView> {
    this.assert("catalogue.edit");
    return this.db.run("flags.save", async (tx) => {
      const data = { ...input, tenantIds: [...new Set(input.tenantIds)], updatedBy: this.me() };
      const row = await tx.featureFlag.upsert({ where: { key }, create: { key, ...data }, update: data });
      await this.log(tx, { action: "flag.save", target: `flag:${key}`, summary: `${input.label}: ${MODE_TEXT(input)}`, extra: { mode: input.mode, percent: input.percent } });
      return flagView(row);
    });
  }

  // ── announcements ─────────────────────────────────────────────────────────────────────
  /** `id` null creates one. */
  saveAnnouncement(id: string | null, input: AnnouncementInput): Promise<AnnouncementView> {
    this.assert("content.edit");
    return this.db.run("announcements.save", async (tx) => {
      const data = { ...input, target: input.target as JsonInput, startsAt: new Date(input.startsAt), endsAt: input.endsAt ? new Date(input.endsAt) : null };
      if (id && !(await tx.announcement.findFirst({ where: { id, archivedAt: null }, select: { id: true } }))) throw new AppError("not_found", "Announcement not found.");
      const row = id
        ? await tx.announcement.update({ where: { id }, data })
        : await tx.announcement.create({ data: { id: newId(), ...data, createdBy: this.me(), createdByName: await this.myName(tx) } });
      await this.log(tx, { action: id ? "announcement.update" : "announcement.create", target: `announcement:${row.id}`, summary: `${id ? "Changed" : "Published"} "${input.titleEn}"` });
      return announcementView(row);
    });
  }

  removeAnnouncement(id: string): Promise<void> {
    this.assert("content.edit");
    return this.db.run("announcements.remove", async (tx) => {
      const row = await tx.announcement.findFirst({ where: { id, archivedAt: null } });
      if (!row) throw new AppError("not_found", "Announcement not found.");
      await tx.announcement.update({ where: { id }, data: { archivedAt: new Date() } });
      await this.log(tx, { action: "announcement.remove", target: `announcement:${id}`, summary: `Removed "${row.titleEn}"` });
    });
  }

  // ── support desk ──────────────────────────────────────────────────────────────────────
  /** An answer moves the ticket to "waiting for the shop" and tells whoever asked; an internal note does neither. */
  async reply(id: string, input: TicketReplyInput): Promise<TicketView> {
    this.assert("support.access");
    const messageId = newId();
    const { ticket, openedBy } = await this.db.run("tickets.reply", async (tx) => {
      const t = await this.ticket(tx, id);
      await tx.supportMessage.create({
        data: { id: messageId, tenantId: t.tenantId, ticketId: id, kind: input.internal ? "note" : "staff", authorId: this.me(), authorName: await this.myName(tx), body: input.body },
      });
      await tx.supportTicket.update({
        where: { id },
        data: input.internal ? { updatedAt: new Date() } : { status: "pending", solvedAt: null, assigneeId: t.assigneeId ?? this.me() },
      });
      await this.log(tx, { tenantId: t.tenantId, action: input.internal ? "ticket.note" : "ticket.reply", target: `ticket:${id}`, summary: `${input.internal ? "Added a note to" : "Answered"} ${t.number}` });
      return { ticket: await this.ticket(tx, id), openedBy: (await tx.supportTicket.findUniqueOrThrow({ where: { id }, select: { openedBy: true } })).openedBy };
    });
    // In the shop's own scope, after the answer is safe: a notice that fails doesn't undo it.
    if (!input.internal) {
      const notice = ticketNotice({ messageId, number: ticket.number, subject: ticket.subject, body: input.body });
      await this.shops.runAs(ticket.tenantId, (tx) => this.notices.raise(tx, ticket.tenantId, { ...notice, title: brandText(notice.title) }, { toUserId: openedBy }))
        .catch((err: unknown) => {
          this.logger.error({ err, ticketId: id }, "the shop could not be told about an answer");
          noteProblem({ source: "server", place: "Support: notice to the shop", err, tenantId: ticket.tenantId });
        });
    }
    return ticket;
  }

  async updateTicket(id: string, input: TicketUpdateInput): Promise<TicketView> {
    this.assert("support.access");
    const before = await this.db.run("tickets.read", (tx) => this.ticket(tx, id));
    const priority = input.priority ?? before.priority;
    const restart = (input.priority && input.priority !== before.priority) || (input.status === "open" && before.status !== "open");
    const fast = restart ? (await this.entitlements.load(before.tenantId)).effective.features.has("support.priority") : false;
    return this.db.run("tickets.update", async (tx) => {
      if (input.assigneeId) {
        const a = await tx.platformUser.findUnique({ where: { id: input.assigneeId }, select: { role: true, status: true } });
        if (!a || a.status !== "active" || !platformRoleCan(a.role, "support.access")) {
          throw new AppError("validation_failed", "This person can't answer tickets.", [{ path: "assigneeId", message: "invalid" }]);
        }
      }
      await tx.supportTicket.update({
        where: { id },
        data: {
          ...(input.status ? { status: input.status, solvedAt: input.status === "solved" ? new Date() : null } : {}),
          ...(input.priority ? { priority } : {}),
          ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
          ...(restart ? { slaDueAt: replyDue(priority, fast) } : {}),
        },
      });
      const parts = [
        input.status && (input.status === "solved" ? "solved" : "reopened"), input.priority && `priority ${input.priority}`,
        input.assigneeId !== undefined && (input.assigneeId ? "assigned" : "unassigned"),
      ].filter(Boolean);
      await this.log(tx, { tenantId: before.tenantId, action: "ticket.update", target: `ticket:${id}`, summary: `${before.number}: ${parts.join(", ") || "no change"}` });
      return this.ticket(tx, id);
    });
  }

  // ── helpers ───────────────────────────────────────────────────────────────────────────
  private async ticket(tx: Tx, id: string): Promise<TicketView> {
    const t = await tx.supportTicket.findUnique({ where: { id }, include: WITH_MESSAGES });
    if (!t) throw new AppError("not_found", "Ticket not found.");
    return ticketView(t, await readPhotos(tx, authorsOf([t])));
  }

  private async myName(tx: Tx): Promise<string> {
    return (await tx.platformUser.findUnique({ where: { id: this.me() }, select: { name: true } }))?.name ?? brandShort();
  }

  private me(): string {
    const id = this.cls.get("userId");
    if (!id) throw new AppError("unauthenticated", "Please sign in.");
    return id;
  }

  private assert(perm: PlatformPermission): void {
    if (!platformRoleCan(this.cls.get("platformRole") ?? "", perm)) throw new AppError("forbidden", "Your role can't do this.");
  }

  private log(tx: Tx, e: { tenantId?: string; action: string; target: string; summary: string; extra?: Record<string, unknown> }): Promise<void> {
    return audit(tx, {
      tenantId: e.tenantId ?? null, actorKind: "platform", actorId: this.me(), action: e.action, target: e.target,
      details: { summary: e.summary, ...e.extra } as JsonInput, requestId: this.cls.getId(),
    });
  }
}
